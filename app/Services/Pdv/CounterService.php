<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Pdv;

use App\Data\Schema;
use App\Data\Viewer;
use App\Services\Outbound\OutboundService;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/**
 * Balcão do caixa (PDV):
 * - pré-venda: o vendedor monta a venda (até no celular, sem caixa aberto) e manda ao caixa, que retoma e recebe;
 * - aprovação de desconto: acima do limite do operador, o gerente aprova (no PDV ou pelo link do WhatsApp)
 *   e o operador fecha a venda com aquele desconto, uma vez só. Ver docs/pdv/caixa-rapido.md.
 */
class CounterService
{
    /** Minutos que a aprovação vale depois de dada. */
    private const APPROVAL_MINUTES = 30;

    public function __construct(private readonly PdvService $pdv) {}

    // ------------------------------------------------------------------ pré-venda

    public function presaleSend(Viewer $viewer, string $tenantId, array $in): array
    {
        if (! $this->pdv->permissions($viewer, $tenantId)['can_create_sale']) {
            throw new InvalidArgumentException('Você não tem permissão para criar vendas.');
        }
        $state = $in['state'] ?? null;
        if (! is_array($state) || empty($state['items'])) {
            throw new InvalidArgumentException('Lance ao menos um item antes de mandar ao caixa.');
        }
        $json = json_encode($state);
        if (strlen($json) > 200_000) {
            throw new InvalidArgumentException('A pré-venda ficou grande demais. Divida em duas.');
        }
        $storeId = ! empty($in['store_id']) && DB::table('stores')->where('id', $in['store_id'])->where('tenant_id', $tenantId)->exists() ? (string) $in['store_id'] : null;
        $id = Schema::newId();
        DB::table('pdv_presales')->insert([
            'id' => $id, 'tenant_id' => $tenantId, 'store_id' => $storeId, 'created_by' => $viewer->id,
            'seller_name' => DB::table('profiles')->where('id', $viewer->id)->value('full_name'),
            'title' => mb_substr(trim((string) ($in['title'] ?? '')) ?: 'Pré-venda', 0, 255),
            'contact_name' => mb_substr((string) ($in['contact_name'] ?? ''), 0, 255) ?: null,
            'total' => round(max(0, (float) ($in['total'] ?? 0)), 2),
            'state' => $json, 'status' => 'open', 'created_at' => now(), 'updated_at' => now(),
        ]);

        return $this->presaleRow(DB::table('pdv_presales')->where('id', $id)->first());
    }

    /**
     * Pré-vendas esperando o caixa (das últimas 48 h), da loja escolhida ou sem loja. As que este caixa
     * recebeu e ainda não fechou continuam na lista dele (a página pode ter sido recarregada no meio).
     */
    public function presales(Viewer $viewer, string $tenantId, ?string $storeId): array
    {
        return DB::table('pdv_presales')->where('tenant_id', $tenantId)
            ->where(fn ($q) => $q->where('status', 'open')->orWhere(fn ($t) => $t->where('status', 'taken')->where('taken_by', $viewer->id)))
            ->where('created_at', '>=', now()->subHours(48))
            ->when($storeId, fn ($q) => $q->where(fn ($w) => $w->where('store_id', $storeId)->orWhereNull('store_id')))
            ->orderBy('created_at')->limit(100)->get()->map(fn ($r) => $this->presaleRow($r))->all();
    }

    /** O caixa pega a pré-venda: só um caixa consegue (a segunda tentativa recebe erro). */
    public function presaleTake(Viewer $viewer, string $tenantId, string $id): array
    {
        if (! $this->pdv->permissions($viewer, $tenantId)['can_create_sale']) {
            throw new InvalidArgumentException('Você não tem permissão para criar vendas.');
        }
        // Aberta, ou já recebida por este mesmo caixa e ainda não fechada
        $took = DB::table('pdv_presales')->where('id', $id)->where('tenant_id', $tenantId)
            ->where(fn ($q) => $q->where('status', 'open')->orWhere(fn ($t) => $t->where('status', 'taken')->where('taken_by', $viewer->id)))
            ->update(['status' => 'taken', 'taken_by' => $viewer->id, 'taken_at' => now(), 'updated_at' => now()]);
        $row = DB::table('pdv_presales')->where('id', $id)->where('tenant_id', $tenantId)->first();
        // O MySQL conta 0 linhas quando o mesmo caixa pega de novo no mesmo segundo: confere pelo dono
        if (! $took && ! ($row && $row->status === 'taken' && $row->taken_by === $viewer->id)) {
            throw new InvalidArgumentException('Esta pré-venda já foi aberta em outro caixa ou cancelada.');
        }

        return $this->presaleRow($row) + ['state' => json_decode((string) $row->state, true) ?: []];
    }

    public function presaleCancel(Viewer $viewer, string $tenantId, string $id): bool
    {
        $row = DB::table('pdv_presales')->where('id', $id)->where('tenant_id', $tenantId)->first();
        $mine = $row && $row->status === 'taken' && $row->taken_by === $viewer->id;
        if (! $row || ($row->status !== 'open' && ! $mine)) {
            throw new InvalidArgumentException('Pré-venda não encontrada.');
        }
        if (! $mine && $row->created_by !== $viewer->id && ! $viewer->isAdminOf($tenantId) && ! $this->pdv->permissions($viewer, $tenantId)['can_cancel_sale']) {
            throw new InvalidArgumentException('Só quem fez a pré-venda ou quem pode cancelar vendas apaga esta pré-venda.');
        }
        DB::table('pdv_presales')->where('id', $id)->update(['status' => 'cancelled', 'updated_at' => now()]);

        return true;
    }

    private function presaleRow(object $r): array
    {
        return ['id' => $r->id, 'status' => $r->status, 'store_id' => $r->store_id, 'seller_name' => $r->seller_name, 'title' => $r->title,
            'contact_name' => $r->contact_name, 'total' => (float) $r->total, 'created_at' => $r->created_at, 'created_by' => $r->created_by];
    }

    // ------------------------------------------------------------------ aprovação de desconto

    /** Quem aprova: administrador da empresa ou quem dá desconto sem limite. */
    public function canApprove(Viewer $viewer, string $tenantId): bool
    {
        $p = $this->pdv->permissions($viewer, $tenantId);

        return $viewer->isAdminOf($tenantId) || ($p['can_give_discount'] && ($p['max_discount_percent'] ?? null) === null);
    }

    public function discountRequest(Viewer $viewer, string $tenantId, array $in): array
    {
        [$gross, $given] = $this->pdv->discountRequest($viewer, $tenantId, (array) ($in['items'] ?? []), (float) ($in['discount'] ?? 0), $in['contact_id'] ?? null);
        $name = (string) DB::table('profiles')->where('id', $viewer->id)->value('full_name') ?: 'Operador';
        // Um pedido aberto por operador: o novo substitui o anterior
        DB::table('pdv_discount_approvals')->where('tenant_id', $tenantId)->where('requested_by', $viewer->id)->where('status', 'pending')
            ->update(['status' => 'replaced', 'updated_at' => now()]);
        $id = Schema::newId();
        DB::table('pdv_discount_approvals')->insert([
            'id' => $id, 'tenant_id' => $tenantId, 'requested_by' => $viewer->id, 'requester_name' => $name,
            'gross' => $gross, 'amount' => $given, 'percent' => round($given / $gross * 100, 2),
            'note' => mb_substr(trim((string) ($in['note'] ?? '')), 0, 500) ?: null,
            'status' => 'pending', 'expires_at' => now()->addMinutes(self::APPROVAL_MINUTES), 'created_at' => now(), 'updated_at' => now(),
        ]);
        $row = DB::table('pdv_discount_approvals')->where('id', $id)->first();
        $out = $this->approvalRow($row);
        $out['notified'] = $this->notifyApprovers($viewer, $tenantId, $out);

        return $out;
    }

    /** O operador acompanha o próprio pedido. */
    public function discountApproval(Viewer $viewer, string $tenantId, string $id): array
    {
        $row = DB::table('pdv_discount_approvals')->where('id', $id)->where('tenant_id', $tenantId)->first();
        if (! $row || ($row->requested_by !== $viewer->id && ! $this->canApprove($viewer, $tenantId))) {
            throw new InvalidArgumentException('Pedido de desconto não encontrado.');
        }

        return $this->approvalRow($row);
    }

    /** Pedidos esperando o gerente (só para quem aprova). */
    public function discountPending(Viewer $viewer, string $tenantId): array
    {
        if (! $this->canApprove($viewer, $tenantId)) {
            return [];
        }

        return DB::table('pdv_discount_approvals')->where('tenant_id', $tenantId)->where('status', 'pending')
            ->where('created_at', '>=', now()->subMinutes(self::APPROVAL_MINUTES))
            ->orderBy('created_at')->get()->map(fn ($r) => $this->approvalRow($r))->all();
    }

    public function discountDecide(Viewer $viewer, string $tenantId, string $id, bool $approve): array
    {
        if (! $this->canApprove($viewer, $tenantId)) {
            throw new InvalidArgumentException('Só o gerente (quem dá desconto sem limite) aprova descontos.');
        }
        $done = DB::table('pdv_discount_approvals')->where('id', $id)->where('tenant_id', $tenantId)->where('status', 'pending')->update([
            'status' => $approve ? 'approved' : 'rejected', 'decided_by' => $viewer->id,
            'decided_name' => DB::table('profiles')->where('id', $viewer->id)->value('full_name'),
            'decided_at' => now(), 'expires_at' => now()->addMinutes(self::APPROVAL_MINUTES), 'updated_at' => now(),
        ]);
        if (! $done) {
            throw new InvalidArgumentException('Este pedido já foi respondido ou foi trocado por outro.');
        }

        return $this->approvalRow(DB::table('pdv_discount_approvals')->where('id', $id)->first());
    }

    private function approvalRow(object $r): array
    {
        return ['id' => $r->id, 'requester_name' => $r->requester_name, 'gross' => (float) $r->gross, 'amount' => (float) $r->amount,
            'percent' => (float) $r->percent, 'note' => $r->note, 'status' => $r->status, 'decided_name' => $r->decided_name,
            'created_at' => $r->created_at, 'expires_at' => $r->expires_at];
    }

    /**
     * Avisa os gerentes com telefone no perfil pelo WhatsApp da empresa, com o link para aprovar no sistema.
     * shortcut: a mensagem sai pelo canal de atendimento, então o gerente vira um contato com conversa aberta;
     * trocar por aviso dentro do sistema (push) se isso incomodar a equipe.
     */
    private function notifyApprovers(Viewer $requester, string $tenantId, array $a): int
    {
        $admins = DB::table('user_roles')->where('tenant_id', $tenantId)->where('role', 'tenant_admin')->pluck('user_id')->all();
        $unlimited = DB::table('pdv_permissions')->where('tenant_id', $tenantId)->where('can_give_discount', true)->whereNull('max_discount_percent')->pluck('user_id')->all();
        $people = DB::table('profiles')->whereIn('id', array_diff(array_unique(array_merge($admins, $unlimited)), [$requester->id]))
            ->get(['id', 'full_name', 'phone']);
        $brl = fn ($v) => 'R$ '.number_format((float) $v, 2, ',', '.');
        $text = "Pedido de desconto no caixa: {$a['requester_name']} quer dar ".$brl($a['amount']).' ('.number_format($a['percent'], 1, ',', '').'%) numa venda de '.$brl($a['gross']).'.'
            .($a['note'] ? "\nMotivo: {$a['note']}" : '')."\nAprove ou recuse em: ".rtrim((string) config('app.url'), '/').'/service-orders?aprovar=1';
        $sent = 0;
        foreach ($people as $p) {
            $phone = preg_replace('/\D/', '', (string) $p->phone);
            if (strlen($phone) < 10) {
                continue;
            }
            try {
                $contact = app(OutboundService::class)->contact($tenantId, $phone, $p->full_name ?: null);
                $sent += $this->pdv->notifyContact($tenantId, (string) $contact['id'], $text) ? 1 : 0;
            } catch (\Throwable $e) {
                report($e);
            }
        }

        return $sent;
    }
}
