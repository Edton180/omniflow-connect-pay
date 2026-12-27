<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Hooks;
use App\Data\Schema;
use App\Data\Store;
use App\Data\Viewer;
use App\Support\Accounts;
use App\Services\Payments\PartnerWallet;
use App\Services\Payments\PaymentManager;
use App\Support\Audit;
use App\Support\Billing;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Revenda (Parceiro › Meus clientes): a empresa parceira cria e administra as empresas-clientes.
 *  partner-clients {action: list,        tenant_id}
 *                  {action: create,      tenant_id, name, admin_name, admin_email, admin_password, whatsapp?}
 *                  {action: set_active,  tenant_id, client_id, is_active}
 *                  {action: apply_brand, tenant_id, client_id?}   (sem client_id: todos os clientes)
 *                  {action: plans,       tenant_id}                 planos e preços do parceiro
 *                  {action: save_plan,   tenant_id, id?, name, price, billing_period, max_users?, max_tickets?, description?, is_active?}
 *                  {action: set_plan,    tenant_id, client_id, plan_id|null, trial_days?}
 *                  {action: invoices,    tenant_id, client_id?}     faturas dos clientes
 *                  {action: mark_paid,   tenant_id, invoice_id}     recebido por fora do gateway
 *                  {action: save_payout, tenant_id, mode: own_gateway|split, accounts?: {gateway: conta}}
 *                  {action: wallet,      tenant_id}                 saldo e extrato da carteira pré-paga
 *                  {action: wallet_topup, tenant_id, amount}        fatura de recarga (gateway da plataforma)
 *                  {action: wallet_adjust, tenant_id, amount, reason}  ajuste do super admin
 * tenant_id é a empresa parceira. Só o administrador dela (ou o super admin) usa.
 */
class PartnerClientsFunction extends ServerFunction
{
    /** Marca do parceiro copiada para os clientes. */
    public const BRAND = ['logo_url', 'primary_color', 'secondary_color', 'accent_color', 'login_bg_color', 'login_welcome_text', 'font_family', 'slogan'];

    /** Módulos vendidos à parte: o parceiro só os coloca nos planos dele quando o super admin libera. */
    public const OPTIONAL_MODULES = ['sst' => 'Segurança do Trabalho'];

    /** Com a revenda suspensa, o parceiro só consulta (e recarrega a carteira). */
    private const READ_ONLY = ['list', 'plans', 'invoices', 'wallet', 'wallet_topup', 'wallet_adjust'];

    public function handle(Request $request, Viewer $viewer): array
    {
        $partnerId = (string) $request->input('tenant_id', '');
        $partner = $partnerId !== '' ? DB::table('tenants')->where('id', $partnerId)->first() : null;
        if (! $partner || ! $partner->is_partner || ! $viewer->isPartnerAdminOf($partnerId)) {
            $this->fail('Esta empresa não é parceira ou você não a administra.', 403);
        }

        $action = (string) $request->input('action', 'list');
        if ($partner->partner_suspended_at && ! $viewer->canPlatform('revenda') && ! in_array($action, self::READ_ONLY, true)) {
            $this->fail('A sua revenda está suspensa pelo administrador do sistema. Você pode consultar clientes, faturas e a carteira, mas não pode fazer alterações.', 403);
        }

        return match ($action) {
            'list' => $this->list($partner),
            'create' => $this->create($partner, $request, $viewer),
            'set_active' => $this->setActive($partner, $request, $viewer),
            'apply_brand' => $this->applyBrand($partner, $request, $viewer),
            'plans' => $this->plans($partner),
            'save_plan' => $this->savePlan($partner, $request, $viewer),
            'set_plan' => $this->setPlan($partner, $request, $viewer),
            'invoices' => $this->invoices($partner, $request),
            'mark_paid' => $this->markPaid($partner, $request, $viewer),
            'save_payout' => $this->savePayout($partner, $request, $viewer),
            'wallet' => $this->wallet($partner),
            'wallet_topup' => $this->walletTopup($partner, $request, $viewer),
            'wallet_adjust' => $this->walletAdjust($partner, $request, $viewer),
            default => $this->fail('Ação inválida.'),
        };
    }

    private function list(object $partner): array
    {
        $clients = DB::table('tenants')->where('parent_tenant_id', $partner->id)->orderBy('name')
            ->get(['id', 'name', 'slug', 'is_active', 'subscription_status', 'expiry_date', 'whatsapp', 'created_at', 'plan_id']);
        $planNames = DB::table('plans')->where('tenant_id', $partner->id)->pluck('name', 'id');
        $ids = $clients->pluck('id')->all();
        $users = DB::table('user_roles')->whereIn('tenant_id', $ids)->selectRaw('tenant_id, COUNT(DISTINCT user_id) AS n')->groupBy('tenant_id')->pluck('n', 'tenant_id');
        $channels = DB::table('channels')->whereIn('tenant_id', $ids)->selectRaw('tenant_id, COUNT(*) AS n')->groupBy('tenant_id')->pluck('n', 'tenant_id');
        $admins = DB::table('user_roles')->join('users', 'users.id', '=', 'user_roles.user_id')->whereIn('user_roles.tenant_id', $ids)
            ->where('user_roles.role', 'tenant_admin')->orderBy('user_roles.created_at')->get(['user_roles.tenant_id', 'users.email'])->groupBy('tenant_id');

        return [
            'success' => true,
            'partner' => ['id' => $partner->id, 'name' => $partner->name, 'max_clients' => $partner->partner_max_clients !== null ? (int) $partner->partner_max_clients : null,
                'suspended' => (bool) $partner->partner_suspended_at],
            'clients' => $clients->map(fn ($c) => [
                'id' => $c->id, 'name' => $c->name, 'slug' => $c->slug, 'is_active' => (bool) $c->is_active,
                'subscription_status' => $c->subscription_status, 'expiry_date' => $c->expiry_date, 'whatsapp' => $c->whatsapp, 'created_at' => $c->created_at,
                'users' => (int) ($users[$c->id] ?? 0), 'channels' => (int) ($channels[$c->id] ?? 0),
                'admin_email' => optional(($admins[$c->id] ?? collect())->first())->email,
                'plan_id' => $c->plan_id && isset($planNames[$c->plan_id]) ? $c->plan_id : null,
                'plan_name' => $planNames[$c->plan_id] ?? null,
            ])->values()->all(),
        ];
    }

    private function create(object $partner, Request $request, Viewer $viewer): array
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:190'],
            'admin_name' => ['required', 'string', 'max:190'],
            'admin_email' => ['required', 'email', 'max:190'],
            'admin_password' => ['required', 'string', 'min:8', 'max:190'],
            'whatsapp' => ['nullable', 'string', 'max:40'],
            'plan_id' => ['nullable', 'uuid'],
            'trial_days' => ['nullable', 'integer', 'min:0', 'max:90'],
        ]);
        $plan = ! empty($data['plan_id']) ? $this->plan($partner, $data['plan_id']) : null;
        if (PartnerWallet::empty($partner)) {
            $this->fail('Sua carteira de revenda está sem saldo. Recarregue em Meus clientes › Carteira para criar clientes novos.');
        }
        if ($partner->partner_max_clients !== null && DB::table('tenants')->where('parent_tenant_id', $partner->id)->count() >= (int) $partner->partner_max_clients) {
            $this->fail("Você chegou ao limite de {$partner->partner_max_clients} clientes. Fale com o administrador do sistema para aumentar.");
        }
        $email = mb_strtolower(trim($data['admin_email']));
        // Conta nova sempre: o parceiro não pode puxar para a empresa dele o login de outra pessoa
        if (DB::table('users')->where('email', $email)->exists()) {
            $this->fail('Já existe uma conta com este e-mail. Use outro e-mail para o administrador do cliente.');
        }
        $slug = Str::slug($data['name']) ?: 'cliente';
        if (DB::table('tenants')->where('slug', $slug)->exists()) {
            $slug .= '-'.Str::lower(Str::random(4));
        }

        try {
            $tenant = DB::transaction(function () use ($partner, $data, $slug, $email, $plan) {
                $brand = array_filter(array_intersect_key((array) $partner, array_flip(self::BRAND)), fn ($v) => $v !== null && $v !== '');
                $tenant = Store::system()->insert('tenants', $brand + [
                    'name' => $data['name'],
                    'slug' => $slug,
                    'parent_tenant_id' => $partner->id,
                    'is_active' => true,
                    'subscription_status' => 'active',
                    'max_users' => $plan?->max_users ?? $partner->max_users,
                    'whatsapp' => ! empty($data['whatsapp']) ? preg_replace('/\D/', '', $data['whatsapp']) : null,
                ]);
                $userId = Accounts::register($email, $data['admin_password'], $data['admin_name'], $tenant['id'])['user']->id;
                DB::table('user_roles')->insertOrIgnore(['id' => Schema::newId(), 'user_id' => $userId, 'tenant_id' => $tenant['id'], 'role' => 'tenant_admin', 'created_at' => now()]);
                Hooks::afterUpdate('profiles', (array) DB::table('profiles')->where('id', $userId)->first(), [], Viewer::service());

                return $tenant;
            });
        } catch (ValidationException $e) {
            $this->fail(collect($e->errors())->flatten()->first() ?? 'Dados inválidos.');
        }
        if ($plan) {
            $this->assignPlan($tenant['id'], $plan, (int) ($data['trial_days'] ?? 0));
        }
        Audit::log('partner.client_created', ['client' => $tenant['name'], 'admin_email' => $email], 'tenants', $tenant['id'], $partner->id, $viewer->id);

        return ['success' => true, 'message' => 'Cliente criado. Passe o e-mail e a senha para o administrador dele.', 'client' => ['id' => $tenant['id'], 'name' => $tenant['name']]];
    }

    private function client(object $partner, Request $request): object
    {
        $client = DB::table('tenants')->where('id', (string) $request->input('client_id', ''))->where('parent_tenant_id', $partner->id)->first();
        if (! $client) {
            $this->fail('Cliente não encontrado.', 404);
        }

        return $client;
    }

    private function setActive(object $partner, Request $request, Viewer $viewer): array
    {
        $client = $this->client($partner, $request);
        $active = filter_var($request->input('is_active'), FILTER_VALIDATE_BOOLEAN);
        if ($active && $client->wallet_suspended_status !== null) {
            $this->fail('Este cliente foi suspenso porque a sua carteira está sem saldo. Ele volta sozinho quando você recarregar.');
        }
        // "suspended" usa o mesmo bloqueio da cobrança (SubscriptionGate): a empresa do cliente para até reativar
        Store::system()->update('tenants', $client->id, ['is_active' => $active, 'subscription_status' => $active ? 'active' : 'suspended']);
        Audit::log($active ? 'partner.client_activated' : 'partner.client_suspended', ['client' => $client->name], 'tenants', $client->id, $partner->id, $viewer->id);

        return ['success' => true, 'message' => $active ? 'Cliente reativado.' : 'Cliente suspenso: ninguém da empresa dele consegue entrar até você reativar.'];
    }

    private function applyBrand(object $partner, Request $request, Viewer $viewer): array
    {
        $ids = $request->filled('client_id') ? [$this->client($partner, $request)->id] : DB::table('tenants')->where('parent_tenant_id', $partner->id)->pluck('id')->all();
        $brand = array_intersect_key((array) $partner, array_flip(self::BRAND));
        foreach ($ids as $id) {
            Store::system()->update('tenants', $id, $brand);
        }
        Audit::log('partner.brand_applied', ['clients' => count($ids)], 'tenants', null, $partner->id, $viewer->id);

        return ['success' => true, 'message' => count($ids) === 1 ? 'Marca aplicada ao cliente.' : 'Marca aplicada a '.count($ids).' clientes.', 'count' => count($ids)];
    }

    private function plan(object $partner, string $planId): object
    {
        $plan = DB::table('plans')->where('id', $planId)->where('tenant_id', $partner->id)->first();
        if (! $plan) {
            $this->fail('Plano não encontrado.', 404);
        }

        return $plan;
    }

    private function plans(object $partner): array
    {
        $plans = DB::table('plans')->where('tenant_id', $partner->id)->orderBy('price')
            ->get(['id', 'name', 'description', 'price', 'currency', 'billing_period', 'max_users', 'max_tickets', 'features', 'is_active']);
        $using = DB::table('tenants')->where('parent_tenant_id', $partner->id)->whereNotNull('plan_id')
            ->selectRaw('plan_id, COUNT(*) AS n')->groupBy('plan_id')->pluck('n', 'plan_id');

        return [
            'success' => true,
            'plans' => $plans->map(fn ($p) => [
                'id' => $p->id, 'name' => $p->name, 'description' => $p->description, 'price' => (float) $p->price,
                'currency' => $p->currency ?: 'BRL', 'billing_period' => $p->billing_period,
                'max_users' => $p->max_users !== null ? (int) $p->max_users : null,
                'max_tickets' => $p->max_tickets !== null ? (int) $p->max_tickets : null,
                'is_active' => (bool) $p->is_active, 'clients' => (int) ($using[$p->id] ?? 0),
                'modules' => (object) ((json_decode((string) $p->features, true) ?: [])['modules'] ?? []),
            ])->values()->all(),
            // Módulos opcionais que o super admin liberou para este parceiro vender
            'optional_modules' => array_map(fn ($key) => ['key' => $key, 'label' => self::OPTIONAL_MODULES[$key]], self::allowedModules($partner)),
            // Sem gateway ativo o cliente não consegue pagar pelo sistema
            'gateways' => array_column(app(PaymentManager::class)->available($partner->id), 'name'),
            'payout' => $this->payout($partner),
        ];
    }

    private function savePlan(object $partner, Request $request, Viewer $viewer): array
    {
        try {
            $data = $request->validate([
                'id' => ['nullable', 'uuid'],
                'name' => ['required', 'string', 'max:120'],
                'description' => ['nullable', 'string', 'max:500'],
                'price' => ['required', 'numeric', 'min:0', 'max:1000000'],
                'billing_period' => ['required', 'in:monthly,yearly'],
                'max_users' => ['nullable', 'integer', 'min:1', 'max:100000'],
                'max_tickets' => ['nullable', 'integer', 'min:1', 'max:100000000'],
                'is_active' => ['nullable', 'boolean'],
                'modules' => ['nullable', 'array'],
                'modules.*' => ['boolean'],
            ]);
        } catch (ValidationException $e) {
            $this->fail(collect($e->errors())->flatten()->first() ?? 'Dados inválidos.');
        }
        $values = [
            'name' => trim($data['name']),
            'description' => $data['description'] ?? null,
            'price' => round((float) $data['price'], 2),
            'currency' => 'BRL',
            'billing_period' => $data['billing_period'],
            'max_users' => $data['max_users'] ?? null,
            'max_tickets' => $data['max_tickets'] ?? null,
            'is_active' => array_key_exists('is_active', $data) && $data['is_active'] !== null ? (bool) $data['is_active'] : true,
        ];
        $existing = ! empty($data['id']) ? $this->plan($partner, $data['id']) : null;
        if (isset($data['modules'])) {
            $values['features'] = ['modules' => self::planModules($partner, $data['modules'])] + (json_decode((string) ($existing->features ?? ''), true) ?: []);
        }
        $db = Store::system();
        if ($existing) {
            $id = $existing->id;
            $db->update('plans', $id, $values);
        } else {
            $id = $db->insert('plans', $values + ['tenant_id' => $partner->id])['id'];
        }
        Audit::log('partner.plan_saved', ['plan' => $values['name'], 'price' => $values['price']], 'plans', $id, $partner->id, $viewer->id);

        return ['success' => true, 'message' => 'Plano salvo.', 'id' => $id];
    }

    /** Módulos opcionais liberados para o parceiro (partner_allowed_modules). */
    public static function allowedModules(object $partner): array
    {
        $allowed = json_decode((string) ($partner->partner_allowed_modules ?? ''), true);

        return array_values(array_intersect(array_keys(self::OPTIONAL_MODULES), is_array($allowed) ? $allowed : []));
    }

    /**
     * Módulos do plano do parceiro: os comuns ele liga e desliga à vontade; os opcionais só valem
     * quando liberados pelo super admin. O mapa completo evita que módulos não citados fiquem desligados.
     */
    private static function planModules(object $partner, array $modules): array
    {
        $allowed = self::allowedModules($partner);
        $out = [];
        foreach ($modules as $key => $on) {
            if (is_string($key) && preg_match('/^[a-z_]{2,40}$/', $key)) {
                $out[$key] = (bool) $on && (! isset(self::OPTIONAL_MODULES[$key]) || in_array($key, $allowed, true));
            }
        }

        return $out;
    }

    private function setPlan(object $partner, Request $request, Viewer $viewer): array
    {
        $client = $this->client($partner, $request);
        $planId = (string) $request->input('plan_id', '');
        if ($planId === '') {
            // Sem plano: o cliente fica liberado sem cobrança
            Store::system()->update('tenants', $client->id, ['plan_id' => null, 'subscription_status' => 'active', 'expiry_date' => null]);
            Audit::log('partner.client_plan', ['client' => $client->name, 'plan' => null], 'tenants', $client->id, $partner->id, $viewer->id);

            return ['success' => true, 'message' => 'Cliente sem plano: liberado e sem cobrança.'];
        }
        $plan = $this->plan($partner, $planId);
        if (! $plan->is_active) {
            $this->fail('Este plano está desativado.');
        }
        $trial = max(0, min(90, (int) $request->input('trial_days', 0)));
        $invoiceId = $this->assignPlan($client->id, $plan, $trial);
        Audit::log('partner.client_plan', ['client' => $client->name, 'plan' => $plan->name], 'tenants', $client->id, $partner->id, $viewer->id);

        return ['success' => true, 'invoice_id' => $invoiceId, 'message' => $invoiceId
            ? 'Plano definido. A fatura foi gerada e aparece para o cliente em Faturas.'
            : 'Plano definido.'];
    }

    /**
     * Liga o cliente ao plano do parceiro (limites do plano) e, quando já precisa pagar,
     * gera a fatura de renovação (a rotina de cobrança cuida das próximas).
     */
    private function assignPlan(string $clientId, object $plan, int $trialDays): ?string
    {
        $tenant = DB::table('tenants')->where('id', $clientId)->first(['expiry_date', 'plan_id']);
        $values = ['plan_id' => $plan->id];
        foreach (['max_users', 'max_tickets'] as $col) {
            if ($plan->{$col} !== null) {
                $values[$col] = (int) $plan->{$col};
            }
        }
        $current = $tenant?->expiry_date && strtotime($tenant->expiry_date.' UTC') > time();
        if ($trialDays > 0) {
            $values['subscription_status'] = 'trial';
            $values['expiry_date'] = now()->utc()->addDays($trialDays)->format('Y-m-d H:i:s.u');
        } elseif (! $current) {
            // Já começa pagando: vence em 3 dias (com a tolerância do sistema)
            $values['subscription_status'] = 'active';
            $values['expiry_date'] = now()->utc()->addDays(3)->format('Y-m-d H:i:s.u');
        }
        Store::system()->update('tenants', $clientId, $values);

        // Troca de plano: a fatura aberta do plano antigo é cancelada
        foreach (DB::table('invoices')->where('tenant_id', $clientId)->whereIn('status', ['pending', 'overdue'])->get(['id', 'metadata']) as $open) {
            $meta = json_decode((string) $open->metadata, true) ?: [];
            if (($meta['plan_id'] ?? null) !== $plan->id) {
                Store::system()->update('invoices', $open->id, ['status' => 'cancelled', 'metadata' => $meta + ['cancelled_reason' => 'Plano trocado pelo fornecedor']]);
            }
        }

        return $trialDays > 0 || (float) $plan->price <= 0 ? null : Billing::ensureRenewalInvoice($clientId, $plan->id);
    }

    private function invoices(object $partner, Request $request): array
    {
        $ids = $request->filled('client_id') ? [$this->client($partner, $request)->id] : DB::table('tenants')->where('parent_tenant_id', $partner->id)->pluck('id')->all();
        $names = DB::table('tenants')->whereIn('id', $ids)->pluck('name', 'id');
        $rows = DB::table('invoices')->whereIn('tenant_id', $ids)->where('billed_by_tenant_id', $partner->id)
            ->orderByDesc('created_at')->limit(200)
            ->get(['id', 'tenant_id', 'amount', 'currency', 'status', 'due_date', 'paid_at', 'description', 'metadata']);

        return [
            'success' => true,
            'invoices' => $rows->map(function ($i) use ($names) {
                $meta = json_decode((string) $i->metadata, true) ?: [];

                return [
                    'id' => $i->id, 'client_id' => $i->tenant_id, 'client_name' => $names[$i->tenant_id] ?? null,
                    'amount' => (float) $i->amount, 'currency' => $i->currency ?: 'BRL', 'status' => $i->status,
                    'due_date' => $i->due_date, 'paid_at' => $i->paid_at, 'description' => $i->description,
                    'gateway' => $meta['gateway'] ?? null,
                ];
            })->values()->all(),
        ];
    }

    private function markPaid(object $partner, Request $request, Viewer $viewer): array
    {
        $invoice = DB::table('invoices')->where('id', (string) $request->input('invoice_id', ''))->where('billed_by_tenant_id', $partner->id)->first();
        if (! $invoice || ! DB::table('tenants')->where('id', $invoice->tenant_id)->where('parent_tenant_id', $partner->id)->exists()) {
            $this->fail('Fatura não encontrada.', 404);
        }
        if ($invoice->status === 'paid') {
            return ['success' => true, 'message' => 'A fatura já estava paga.'];
        }
        if ($invoice->status === 'cancelled') {
            $this->fail('Esta fatura foi cancelada.');
        }
        app(PaymentManager::class)->markPaid($invoice->id, 'manual', null, 'manual', ['approved_by' => $viewer->id, 'by_partner' => $partner->id]);
        Audit::log('partner.invoice_paid', ['invoice' => $invoice->id, 'amount' => (float) $invoice->amount], 'invoices', $invoice->id, $partner->id, $viewer->id);

        return ['success' => true, 'message' => 'Fatura marcada como paga e o cliente renovado.'];
    }

    /** Como o parceiro recebe e quais gateways da plataforma fazem a divisão automática. */
    private function payout(object $partner): array
    {
        $split = array_values(array_filter(app(PaymentManager::class)->available(), fn ($g) => in_array($g['gateway_name'], PaymentManager::SPLIT_GATEWAYS, true)));

        return [
            'mode' => $partner->partner_payout_mode ?: 'own_gateway',
            'accounts' => (object) (json_decode((string) $partner->partner_split_accounts, true) ?: []),
            'fee_percent' => $partner->partner_fee_percent !== null ? (float) $partner->partner_fee_percent : null,
            'split_gateways' => array_map(fn ($g) => ['gateway_name' => $g['gateway_name'], 'name' => $g['name']], $split),
        ];
    }

    private function savePayout(object $partner, Request $request, Viewer $viewer): array
    {
        $mode = (string) $request->input('mode', '');
        if (! in_array($mode, ['own_gateway', 'split'], true)) {
            $this->fail('Escolha como você recebe.');
        }
        $accounts = [];
        foreach ((array) $request->input('accounts', []) as $gateway => $account) {
            $account = trim((string) $account);
            if (in_array($gateway, PaymentManager::SPLIT_GATEWAYS, true) && $account !== '') {
                if (mb_strlen($account) > 120) {
                    $this->fail('Código de conta muito longo.');
                }
                $accounts[$gateway] = $account;
            }
        }
        if ($mode === 'split' && ! $accounts) {
            $this->fail('Na divisão automática, informe a sua conta em pelo menos um gateway.');
        }
        Store::system()->update('tenants', $partner->id, ['partner_payout_mode' => $mode, 'partner_split_accounts' => $accounts ?: null]);
        Audit::log('partner.payout_saved', ['mode' => $mode, 'gateways' => array_keys($accounts)], 'tenants', $partner->id, $partner->id, $viewer->id);

        return ['success' => true, 'message' => $mode === 'split' ? 'Pronto: os clientes pagam no gateway da plataforma e a sua parte cai na sua conta na hora.' : 'Pronto: os clientes pagam no seu próprio gateway.'];
    }

    private function wallet(object $partner): array
    {
        $entries = DB::table('partner_wallet_entries')->where('tenant_id', $partner->id)->orderByDesc('created_at')->limit(100)
            ->get(['id', 'kind', 'amount', 'balance_after', 'description', 'created_at'])
            ->map(fn ($e) => ['amount' => (float) $e->amount, 'balance_after' => (float) $e->balance_after] + (array) $e)->all();
        $balance = (float) $partner->partner_wallet_balance;
        $graceEnds = $partner->partner_wallet_empty_since ? \Illuminate\Support\Carbon::parse($partner->partner_wallet_empty_since)->addDays(PartnerWallet::graceDays($partner))->toIso8601String() : null;
        $pending = DB::table('invoices')->where('tenant_id', $partner->id)->whereIn('status', ['pending', 'overdue'])
            ->where('metadata', 'like', '%'.PartnerWallet::TOPUP.'%')->orderByDesc('created_at')->first(['id', 'amount']);

        return [
            'applies' => PartnerWallet::applies($partner),
            'balance' => $balance,
            'fee_percent' => (float) ($partner->partner_fee_percent ?? 0),
            'low' => PartnerWallet::applies($partner) && $balance < PartnerWallet::lowBalance($partner),
            'empty' => PartnerWallet::empty($partner),
            'grace_ends_at' => PartnerWallet::empty($partner) ? $graceEnds : null,
            'suspended_clients' => DB::table('tenants')->where('parent_tenant_id', $partner->id)->whereNotNull('wallet_suspended_status')->count(),
            'min_topup' => PartnerWallet::MIN_TOPUP,
            'pending_topup' => $pending ? ['id' => $pending->id, 'amount' => (float) $pending->amount] : null,
            'entries' => $entries,
        ];
    }

    private function walletTopup(object $partner, Request $request, Viewer $viewer): array
    {
        $amount = round((float) $request->input('amount', 0), 2);
        if ($amount < PartnerWallet::MIN_TOPUP || $amount > 100000) {
            $this->fail('Informe um valor de recarga entre R$ '.number_format(PartnerWallet::MIN_TOPUP, 2, ',', '.').' e R$ 100.000,00.');
        }
        // Uma recarga em aberto por vez: a antiga é trocada pela nova
        DB::table('invoices')->where('tenant_id', $partner->id)->whereIn('status', ['pending', 'overdue'])
            ->where('metadata', 'like', '%'.PartnerWallet::TOPUP.'%')->update(['status' => 'cancelled', 'updated_at' => now()]);
        $invoice = PartnerWallet::topupInvoice($partner->id, $amount);
        Audit::log('partner.wallet_topup_requested', ['amount' => $amount], 'invoices', $invoice['id'], $partner->id, $viewer->id);

        return ['invoice_id' => $invoice['id']];
    }

    private function walletAdjust(object $partner, Request $request, Viewer $viewer): array
    {
        if (! $viewer->isSuperAdmin) {
            $this->fail('Só o administrador do sistema ajusta o saldo.', 403);
        }
        $amount = round((float) $request->input('amount', 0), 2);
        $reason = trim((string) $request->input('reason', ''));
        if ($amount == 0 || abs($amount) > 100000 || $reason === '') {
            $this->fail('Informe o valor (positivo para crédito, negativo para débito) e o motivo.');
        }

        return ['balance' => PartnerWallet::adjust($partner->id, $amount, $reason, $viewer->id)];
    }
}
