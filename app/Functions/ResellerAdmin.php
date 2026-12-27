<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Schema;
use App\Data\Store;
use App\Data\Viewer;
use App\Services\Payments\PartnerWallet;
use App\Support\Audit;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Super admin › Revenda: administração dos revendedores (empresas parceiras). Também a equipe da
 * plataforma com a área Revenda liberada.
 *  reseller-admin {action: overview}                                  números de cada revendedor
 *                 {action: detail, partner_id}                        ficha: clientes, carteira, ganhos, histórico e anotações
 *                 {action: save, partner_id, max_clients?, fee_percent?, payout_mode?, grace_days?, low_balance?, allowed_modules?}
 *                 {action: suspend, partner_id, suspend_clients?}     revenda suspensa (e, se pedido, os clientes também)
 *                 {action: reactivate, partner_id}                    volta tudo como estava
 *                 {action: move_client, client_id, to_partner_id|null}  muda o cliente de revendedor (ou para a plataforma)
 *                 {action: add_note, partner_id, body} / {action: delete_note, note_id}
 */
class ResellerAdmin extends ServerFunction
{
    public function handle(Request $request, Viewer $viewer): array
    {
        $this->requirePlatform($viewer, 'revenda');

        return match ((string) $request->input('action', 'overview')) {
            'overview' => $this->overview(),
            'detail' => $this->detail($this->partner($request)),
            'save' => $this->save($this->partner($request), $request, $viewer),
            'suspend' => $this->suspend($this->partner($request), $request, $viewer),
            'reactivate' => $this->reactivate($this->partner($request), $viewer),
            'move_client' => $this->moveClient($request, $viewer),
            'add_note' => $this->addNote($this->partner($request), $request, $viewer),
            'delete_note' => $this->deleteNote($request),
            default => $this->fail('Ação inválida.'),
        };
    }

    private function partner(Request $request): object
    {
        $partner = DB::table('tenants')->where('id', (string) $request->input('partner_id', ''))->where('is_partner', true)->first();
        if (! $partner) {
            $this->fail('Revendedor não encontrado.', 404);
        }

        return $partner;
    }

    /** Números por revendedor: clientes, faturamento mensal da carteira de clientes e faturas vencidas. */
    private function overview(): array
    {
        $partners = DB::table('tenants')->where('is_partner', true)->get();
        $clients = DB::table('tenants')->whereIn('parent_tenant_id', $partners->pluck('id'))->get(['id', 'parent_tenant_id', 'is_active', 'subscription_status', 'plan_id']);
        $plans = DB::table('plans')->whereIn('tenant_id', $partners->pluck('id'))->get(['id', 'tenant_id', 'price', 'billing_period'])->keyBy('id');
        $overdue = $this->overdue($clients->pluck('id'));
        $earnings = PartnerWallet::earnings();
        $admins = $this->admins($partners->pluck('id'));

        $out = [];
        foreach ($partners as $p) {
            $mine = $clients->where('parent_tenant_id', $p->id);
            $out[$p->id] = [
                'clients' => $mine->count(),
                'active_clients' => $mine->filter(fn ($c) => $this->running($c))->count(),
                'mrr' => $this->mrr($mine, $plans, $p->id),
                'overdue' => $mine->sum(fn ($c) => $overdue[$c->id]['count'] ?? 0),
                'overdue_amount' => round($mine->sum(fn ($c) => $overdue[$c->id]['amount'] ?? 0), 2),
                'earned_month' => $earnings[$p->id]['month'] ?? 0.0,
                'earned_total' => $earnings[$p->id]['total'] ?? 0.0,
                'low_balance' => PartnerWallet::applies($p) && (float) $p->partner_wallet_balance < PartnerWallet::lowBalance($p),
                'admin_email' => $admins[$p->id]->email ?? null,
                'admin_name' => $admins[$p->id]->name ?? null,
            ];
        }

        return ['success' => true, 'partners' => (object) $out, 'months' => PartnerWallet::earningsByMonth(null, 12),
            'by_month' => (object) PartnerWallet::earningsByPartnerMonth(12)];
    }

    private function detail(object $p): array
    {
        $clients = DB::table('tenants')->where('parent_tenant_id', $p->id)->orderBy('name')
            ->get(['id', 'name', 'is_active', 'subscription_status', 'expiry_date', 'plan_id', 'created_at', 'partner_hold_status', 'wallet_suspended_status']);
        $plans = DB::table('plans')->where('tenant_id', $p->id)->get(['id', 'name', 'price', 'billing_period', 'is_active'])->keyBy('id');
        $overdue = $this->overdue($clients->pluck('id'));
        $users = DB::table('user_roles')->whereIn('tenant_id', $clients->pluck('id'))->selectRaw('tenant_id, COUNT(DISTINCT user_id) AS n')->groupBy('tenant_id')->pluck('n', 'tenant_id');
        $admin = $this->admins(collect([$p->id]))[$p->id] ?? null;
        $history = DB::table('audit_logs')->leftJoin('users', 'users.id', '=', 'audit_logs.user_id')
            ->where(fn ($q) => $q->where('audit_logs.tenant_id', $p->id)->orWhere('audit_logs.entity_id', $p->id))
            ->where(fn ($q) => $q->where('audit_logs.action', 'like', 'partner.%')->orWhere('audit_logs.action', 'like', 'reseller.%'))
            ->orderByDesc('audit_logs.created_at')->limit(100)
            ->get(['audit_logs.action', 'audit_logs.new_data', 'audit_logs.created_at', 'users.name as user_name']);
        $notes = DB::table('reseller_notes')->leftJoin('users', 'users.id', '=', 'reseller_notes.created_by')->where('reseller_notes.tenant_id', $p->id)
            ->orderByDesc('reseller_notes.created_at')->get(['reseller_notes.id', 'reseller_notes.body', 'reseller_notes.created_at', 'users.name as user_name']);
        $entries = DB::table('partner_wallet_entries')->where('tenant_id', $p->id)->orderByDesc('created_at')->limit(50)
            ->get(['kind', 'amount', 'balance_after', 'description', 'created_at']);

        return [
            'success' => true,
            'partner' => [
                'id' => $p->id, 'name' => $p->name, 'is_active' => (bool) $p->is_active, 'created_at' => $p->created_at,
                'whatsapp' => $p->whatsapp, 'cnpj_cpf' => $p->cnpj_cpf, 'city' => $p->city, 'state' => $p->state, 'custom_domain' => $p->custom_domain,
                'admin_name' => $admin->name ?? null, 'admin_email' => $admin->email ?? null,
                'max_clients' => $p->partner_max_clients !== null ? (int) $p->partner_max_clients : null,
                'fee_percent' => $p->partner_fee_percent !== null ? (float) $p->partner_fee_percent : null,
                'payout_mode' => $p->partner_payout_mode ?: 'own_gateway',
                'grace_days' => $p->partner_grace_days !== null ? (int) $p->partner_grace_days : null,
                'low_balance' => $p->partner_low_balance !== null ? (float) $p->partner_low_balance : null,
                'default_grace_days' => PartnerWallet::GRACE_DAYS, 'default_low_balance' => PartnerWallet::LOW_BALANCE,
                'allowed_modules' => PartnerClientsFunction::allowedModules($p),
                'suspended_at' => $p->partner_suspended_at,
                'wallet' => ['applies' => PartnerWallet::applies($p), 'balance' => (float) $p->partner_wallet_balance, 'empty_since' => $p->partner_wallet_empty_since],
            ],
            'optional_modules' => array_map(fn ($k, $label) => ['key' => $k, 'label' => $label], array_keys(PartnerClientsFunction::OPTIONAL_MODULES), PartnerClientsFunction::OPTIONAL_MODULES),
            'mrr' => $this->mrr($clients, $plans, $p->id),
            'clients' => $clients->map(fn ($c) => [
                'id' => $c->id, 'name' => $c->name, 'is_active' => (bool) $c->is_active, 'subscription_status' => $c->subscription_status,
                'expiry_date' => $c->expiry_date, 'created_at' => $c->created_at, 'users' => (int) ($users[$c->id] ?? 0),
                'plan_name' => $plans[$c->plan_id]->name ?? null, 'plan_price' => isset($plans[$c->plan_id]) ? (float) $plans[$c->plan_id]->price : null,
                'plan_period' => $plans[$c->plan_id]->billing_period ?? null,
                'held' => $c->partner_hold_status !== null, 'wallet_held' => $c->wallet_suspended_status !== null,
                'overdue' => $overdue[$c->id]['count'] ?? 0, 'overdue_amount' => round($overdue[$c->id]['amount'] ?? 0, 2),
            ])->values()->all(),
            'months' => PartnerWallet::earningsByMonth($p->id, 12),
            'wallet_entries' => $entries->map(fn ($e) => ['amount' => (float) $e->amount, 'balance_after' => (float) $e->balance_after] + (array) $e)->all(),
            'history' => $history->map(fn ($h) => ['action' => $h->action, 'data' => json_decode((string) $h->new_data, true), 'created_at' => $h->created_at, 'user_name' => $h->user_name])->all(),
            'notes' => $notes->all(),
        ];
    }

    private function save(object $p, Request $request, Viewer $viewer): array
    {
        $changes = [];
        $num = function (string $key, float $min, float $max, bool $int) use ($request) {
            $v = $request->input($key);
            if ($v === null || $v === '') {
                return null;
            }
            if (! is_numeric($v) || $v < $min || $v > $max || ($int && (float) $v != (int) $v)) {
                $this->fail('Valor inválido em '.['max_clients' => 'limite de clientes', 'fee_percent' => 'taxa', 'grace_days' => 'prazo', 'low_balance' => 'aviso de saldo'][$key].'.');
            }

            return $int ? (int) $v : round((float) $v, 2);
        };
        foreach (['max_clients' => [0, 100000, true, 'partner_max_clients'], 'fee_percent' => [0, 100, false, 'partner_fee_percent'],
            'grace_days' => [0, 90, true, 'partner_grace_days'], 'low_balance' => [0, 1000000, false, 'partner_low_balance']] as $key => [$min, $max, $int, $col]) {
            if ($request->exists($key)) {
                $changes[$col] = $num($key, $min, $max, $int);
            }
        }
        if ($request->filled('payout_mode')) {
            $mode = (string) $request->input('payout_mode');
            if (! in_array($mode, ['own_gateway', 'split'], true)) {
                $this->fail('Modo de recebimento inválido.');
            }
            if ($mode === 'split' && ! (json_decode((string) $p->partner_split_accounts, true) ?: [])) {
                $this->fail('Na divisão automática o revendedor precisa informar a conta dele no gateway (Revenda › Planos e preços › Como você recebe).');
            }
            $changes['partner_payout_mode'] = $mode;
        }
        if ($request->exists('allowed_modules')) {
            $mods = array_values(array_intersect(array_keys(PartnerClientsFunction::OPTIONAL_MODULES), (array) $request->input('allowed_modules', [])));
            $changes['partner_allowed_modules'] = json_encode($mods);
            $this->revokeModules($p->id, $mods);
        }
        if (! $changes) {
            $this->fail('Nada para salvar.');
        }
        Store::system()->update('tenants', $p->id, $changes);
        Audit::log('reseller.settings_saved', $changes, 'tenants', $p->id, $p->id, $viewer->id);

        return ['success' => true, 'message' => 'Revendedor atualizado.'];
    }

    /** Módulo opcional retirado do revendedor sai também dos planos dele (os clientes perdem o acesso). */
    private function revokeModules(string $partnerId, array $allowed): void
    {
        foreach (DB::table('plans')->where('tenant_id', $partnerId)->get(['id', 'features']) as $plan) {
            $features = json_decode((string) $plan->features, true) ?: [];
            $changed = false;
            foreach (array_keys(PartnerClientsFunction::OPTIONAL_MODULES) as $key) {
                if (! empty($features['modules'][$key]) && ! in_array($key, $allowed, true)) {
                    $features['modules'][$key] = false;
                    $changed = true;
                }
            }
            if ($changed) {
                DB::table('plans')->where('id', $plan->id)->update(['features' => json_encode($features, JSON_UNESCAPED_UNICODE), 'updated_at' => now()]);
            }
        }
    }

    private function suspend(object $p, Request $request, Viewer $viewer): array
    {
        if ($p->partner_suspended_at) {
            $this->fail('Esta revenda já está suspensa.');
        }
        $withClients = filter_var($request->input('suspend_clients'), FILTER_VALIDATE_BOOLEAN);
        $n = 0;
        DB::transaction(function () use ($p, $withClients, &$n) {
            $now = now()->utc()->format('Y-m-d H:i:s.u');
            DB::table('tenants')->where('id', $p->id)->update(['partner_suspended_at' => $now, 'updated_at' => $now]);
            if ($withClients) {
                // Guarda a situação de cada cliente para devolver igual ao reativar
                $clients = DB::table('tenants')->where('parent_tenant_id', $p->id)->whereNull('partner_hold_status')->get(['id', 'subscription_status']);
                foreach ($clients as $c) {
                    DB::table('tenants')->where('id', $c->id)->update(['partner_hold_status' => $c->subscription_status ?: 'active', 'subscription_status' => 'suspended', 'updated_at' => $now]);
                    $n++;
                }
            }
        });
        Audit::log('reseller.suspended', ['clients' => $n], 'tenants', $p->id, $p->id, $viewer->id);

        return ['success' => true, 'message' => $withClients
            ? "Revenda suspensa e {$n} cliente(s) bloqueado(s) até você reativar."
            : 'Revenda suspensa: o revendedor só consulta o painel e os clientes dele continuam funcionando.'];
    }

    private function reactivate(object $p, Viewer $viewer): array
    {
        $n = 0;
        DB::transaction(function () use ($p, &$n) {
            $now = now()->utc()->format('Y-m-d H:i:s.u');
            DB::table('tenants')->where('id', $p->id)->update(['partner_suspended_at' => null, 'updated_at' => $now]);
            foreach (DB::table('tenants')->where('parent_tenant_id', $p->id)->whereNotNull('partner_hold_status')->get(['id', 'partner_hold_status', 'wallet_suspended_status']) as $c) {
                // Quem também está preso pela carteira continua suspenso até a recarga
                $back = ['partner_hold_status' => null, 'updated_at' => $now] + ($c->wallet_suspended_status === null ? ['subscription_status' => $c->partner_hold_status] : []);
                DB::table('tenants')->where('id', $c->id)->update($back);
                $n++;
            }
        });
        Audit::log('reseller.reactivated', ['clients' => $n], 'tenants', $p->id, $p->id, $viewer->id);

        return ['success' => true, 'message' => $n ? "Revenda reativada e {$n} cliente(s) liberado(s)." : 'Revenda reativada.'];
    }

    /**
     * Move uma empresa para outro revendedor (ou para a plataforma, sem revendedor). O plano do
     * revendedor antigo não vale para o novo: o cliente fica sem plano e as faturas abertas dele são canceladas.
     */
    private function moveClient(Request $request, Viewer $viewer): array
    {
        $client = DB::table('tenants')->where('id', (string) $request->input('client_id', ''))->first();
        if (! $client) {
            $this->fail('Empresa não encontrada.', 404);
        }
        if ($client->is_partner) {
            $this->fail('Um revendedor não pode ser cliente de outro revendedor.');
        }
        $toId = $request->filled('to_partner_id') ? (string) $request->input('to_partner_id') : null;
        if ($toId === $client->parent_tenant_id) {
            $this->fail('A empresa já está com este revendedor.');
        }
        $to = $toId ? DB::table('tenants')->where('id', $toId)->where('is_partner', true)->first() : null;
        if ($toId && ! $to) {
            $this->fail('Revendedor de destino não encontrado.', 404);
        }
        if ($to && $to->partner_max_clients !== null && DB::table('tenants')->where('parent_tenant_id', $to->id)->count() >= (int) $to->partner_max_clients) {
            $this->fail("{$to->name} já chegou ao limite de {$to->partner_max_clients} cliente(s). Aumente o limite antes de mover.");
        }
        $oldPlan = $client->plan_id ? DB::table('plans')->where('id', $client->plan_id)->value('tenant_id') : null;
        $cancelled = 0;
        DB::transaction(function () use ($client, $to, $oldPlan, &$cancelled) {
            $now = now()->utc()->format('Y-m-d H:i:s.u');
            $changes = ['parent_tenant_id' => $to?->id, 'partner_hold_status' => null, 'wallet_suspended_status' => null, 'updated_at' => $now];
            // Volta à situação de antes se estava presa pela revenda antiga
            $held = $client->partner_hold_status ?? $client->wallet_suspended_status;
            if ($held !== null && $client->subscription_status === 'suspended') {
                $changes['subscription_status'] = $held;
            }
            if ($oldPlan !== null && $oldPlan === $client->parent_tenant_id) {
                $changes['plan_id'] = null;
                $changes['subscription_status'] = 'active';
                $changes['expiry_date'] = null;
            }
            DB::table('tenants')->where('id', $client->id)->update($changes);
            if ($client->parent_tenant_id) {
                $cancelled = DB::table('invoices')->where('tenant_id', $client->id)->where('billed_by_tenant_id', $client->parent_tenant_id)
                    ->whereIn('status', ['pending', 'overdue'])->update(['status' => 'cancelled', 'updated_at' => $now]);
            }
        });
        Audit::log('reseller.client_moved', ['client' => $client->name, 'from' => $client->parent_tenant_id, 'to' => $to?->id], 'tenants', $client->id, $to?->id ?? $client->parent_tenant_id, $viewer->id);
        if ($client->parent_tenant_id && $to) {
            Audit::log('reseller.client_moved', ['client' => $client->name, 'to_name' => $to->name], 'tenants', $client->id, $client->parent_tenant_id, $viewer->id);
        }

        return ['success' => true, 'cancelled_invoices' => $cancelled, 'message' => ($to ? "{$client->name} agora é cliente de {$to->name}." : "{$client->name} agora é atendida direto pela plataforma.")
            .($oldPlan !== null && $oldPlan === $client->parent_tenant_id ? ' O plano do revendedor anterior foi retirado: defina o novo plano.' : '')];
    }

    private function addNote(object $p, Request $request, Viewer $viewer): array
    {
        $body = trim((string) $request->input('body', ''));
        if ($body === '' || mb_strlen($body) > 5000) {
            $this->fail('Escreva a anotação (até 5.000 caracteres).');
        }
        $id = Schema::newId();
        DB::table('reseller_notes')->insert(['id' => $id, 'tenant_id' => $p->id, 'body' => $body, 'created_by' => $viewer->id, 'created_at' => now()->utc()->format('Y-m-d H:i:s.u')]);

        return ['success' => true, 'id' => $id, 'message' => 'Anotação salva.'];
    }

    private function deleteNote(Request $request): array
    {
        DB::table('reseller_notes')->where('id', (string) $request->input('note_id', ''))->delete();

        return ['success' => true, 'message' => 'Anotação apagada.'];
    }

    /** Cliente funcionando (não suspenso nem inativo). */
    private function running(object $c): bool
    {
        return (bool) $c->is_active && $c->subscription_status !== 'suspended';
    }

    /** Faturamento mensal dos clientes ativos com plano do revendedor (plano anual dividido por 12). */
    private function mrr(Collection $clients, Collection $plans, string $partnerId): float
    {
        return round($clients->sum(function ($c) use ($plans, $partnerId) {
            $plan = $plans[$c->plan_id] ?? null;
            if (! $plan || ($plan->tenant_id ?? $partnerId) !== $partnerId || ! $this->running($c)) {
                return 0;
            }

            return $plan->billing_period === 'yearly' ? (float) $plan->price / 12 : (float) $plan->price;
        }), 2);
    }

    /** @return array<string, array{count: int, amount: float}> faturas vencidas por empresa */
    private function overdue(Collection $ids): array
    {
        if ($ids->isEmpty()) {
            return [];
        }
        $now = now()->utc()->format('Y-m-d H:i:s.u');
        $rows = DB::table('invoices')->whereIn('tenant_id', $ids)
            ->where(fn ($q) => $q->where('status', 'overdue')->orWhere(fn ($q) => $q->where('status', 'pending')->where('due_date', '<', $now)))
            ->selectRaw('tenant_id, COUNT(*) AS n, SUM(amount) AS total')->groupBy('tenant_id')->get();

        return $rows->mapWithKeys(fn ($r) => [$r->tenant_id => ['count' => (int) $r->n, 'amount' => (float) $r->total]])->all();
    }

    /** Administrador mais antigo de cada empresa. */
    private function admins(Collection $ids): array
    {
        return DB::table('user_roles')->join('users', 'users.id', '=', 'user_roles.user_id')->whereIn('user_roles.tenant_id', $ids)
            ->where('user_roles.role', 'tenant_admin')->orderBy('user_roles.created_at')
            ->get(['user_roles.tenant_id', 'users.name', 'users.email'])->groupBy('tenant_id')->map(fn ($g) => $g->first())->all();
    }
}
