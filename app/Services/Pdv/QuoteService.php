<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Pdv;

use App\Data\Schema;
use App\Data\Viewer;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/**
 * Orçamentos do PDV. O vendedor monta a venda na tela e guarda como orçamento (sem caixa aberto, sem mexer
 * no estoque). Cada orçamento tem número por empresa e versões: revisar cria a versão seguinte e a anterior
 * fica como "substituída". Vai ao cliente pelo WhatsApp, pode ser impresso/salvo em PDF e vira venda no caixa
 * (save_sale com quote_id). Vencido = aberto/enviado/aprovado com validade passada. Ver docs/pdv/orcamentos.md.
 */
class QuoteService
{
    /** Situações em que o orçamento ainda vale (pode virar venda ou ganhar versão nova). */
    public const LIVE = ['open', 'sent', 'approved', 'partial'];

    public function __construct(private readonly PdvService $pdv) {}

    public function save(Viewer $viewer, string $tenantId, array $in): array
    {
        $this->mustSell($viewer, $tenantId);
        $state = $in['state'] ?? null;
        if (! is_array($state) || empty($state['items'])) {
            throw new InvalidArgumentException('Lance ao menos um item no orçamento.');
        }
        $json = json_encode($state);
        if (strlen($json) > 200_000) {
            throw new InvalidArgumentException('O orçamento ficou grande demais. Divida em dois.');
        }
        $contactId = ! empty($in['contact_id']) && DB::table('contacts')->where('id', $in['contact_id'])->where('tenant_id', $tenantId)->exists() ? (string) $in['contact_id'] : null;
        $storeId = ! empty($in['store_id']) && DB::table('stores')->where('id', $in['store_id'])->where('tenant_id', $tenantId)->exists() ? (string) $in['store_id'] : null;
        $days = max(1, min(365, (int) ($in['valid_days'] ?? 7)));
        $row = [
            'tenant_id' => $tenantId, 'store_id' => $storeId, 'created_by' => $viewer->id,
            'seller_name' => DB::table('profiles')->where('id', $viewer->id)->value('full_name'),
            'contact_id' => $contactId,
            'contact_name' => $contactId ? DB::table('contacts')->where('id', $contactId)->value('name') : (mb_substr(trim((string) ($in['contact_name'] ?? '')), 0, 255) ?: null),
            'title' => mb_substr(trim((string) ($in['title'] ?? '')) ?: 'Orçamento', 0, 255),
            'total' => round(max(0, (float) ($in['total'] ?? 0)), 2),
            'valid_until' => now()->addDays($days)->toDateString(),
            'notes' => mb_substr(trim((string) ($in['notes'] ?? '')), 0, 2000) ?: null,
            'state' => $json, 'status' => 'open', 'created_at' => now(), 'updated_at' => now(),
        ];

        $id = DB::transaction(function () use ($in, $tenantId, $row) {
            if (! empty($in['id'])) {
                // Revisão: nova versão com o mesmo número; a anterior sai da lista
                $old = DB::table('pdv_quotes')->where('id', $in['id'])->where('tenant_id', $tenantId)->lockForUpdate()->first();
                if (! $old || ! in_array($old->status, self::LIVE, true)) {
                    throw new InvalidArgumentException('Este orçamento já virou venda, foi cancelado ou tem versão mais nova.');
                }
                DB::table('pdv_quotes')->where('id', $old->id)->update(['status' => 'replaced', 'updated_at' => now()]);
                [$number, $version] = [$old->number, $old->version + 1];
                $row['billed_orders'] = $old->billed_orders;
            } else {
                $number = (int) DB::table('pdv_quotes')->where('tenant_id', $tenantId)->lockForUpdate()->max('number') + 1;
                $version = 1;
            }
            $id = Schema::newId();
            DB::table('pdv_quotes')->insert(['id' => $id, 'number' => $number, 'version' => $version] + $row);

            return $id;
        });

        return $this->row(DB::table('pdv_quotes')->where('id', $id)->first());
    }

    /** Orçamentos atuais (a última versão de cada número), do mais novo para o mais velho. */
    public function list(string $tenantId, ?string $status, ?string $search): array
    {
        $today = now()->toDateString();

        return DB::table('pdv_quotes')->where('tenant_id', $tenantId)->where('status', '!=', 'replaced')
            ->when($status === 'expired', fn ($q) => $q->whereIn('status', self::LIVE)->where('valid_until', '<', $today))
            ->when($status && $status !== 'expired', fn ($q) => $q->where('status', $status)
                ->when(in_array($status, self::LIVE, true), fn ($w) => $w->where(fn ($v) => $v->whereNull('valid_until')->orWhere('valid_until', '>=', $today))))
            ->when($search, fn ($q) => $q->where(fn ($w) => $w->where('contact_name', 'like', '%'.$search.'%')->orWhere('title', 'like', '%'.$search.'%')
                ->orWhere('number', (int) $search)))
            ->orderByDesc('number')->limit(200)->get()->map(fn ($r) => $this->row($r))->all();
    }

    /** Um orçamento com a venda da tela (state) e as versões anteriores. */
    public function get(string $tenantId, string $id): array
    {
        $r = $this->find($tenantId, $id);
        $versions = DB::table('pdv_quotes')->where('tenant_id', $tenantId)->where('number', $r->number)->orderByDesc('version')
            ->get(['id', 'version', 'total', 'status', 'created_at', 'seller_name'])->map(fn ($v) => (array) $v + ['total' => (float) $v->total])->all();

        return $this->row($r) + ['state' => json_decode((string) $r->state, true) ?: [], 'versions' => $versions,
            'company' => DB::table('tenants')->where('id', $tenantId)->value('name')];
    }

    /** Manda o orçamento ao cliente pelo WhatsApp (ou outro canal ativo). */
    public function send(Viewer $viewer, string $tenantId, string $id): array
    {
        $this->mustSell($viewer, $tenantId);
        $q = $this->get($tenantId, $id);
        if (! in_array($q['status'], self::LIVE, true)) {
            throw new InvalidArgumentException('Só dá para enviar um orçamento que ainda vale.');
        }
        if (! $q['contact_id']) {
            throw new InvalidArgumentException('Escolha o cliente do orçamento para enviar.');
        }
        if (! $this->pdv->notifyContact($tenantId, $q['contact_id'], $this->text($q))) {
            throw new InvalidArgumentException('Não foi possível enviar: o cliente precisa de telefone e a empresa de um canal de WhatsApp ativo.');
        }
        DB::table('pdv_quotes')->where('id', $id)->update(['sent_at' => now(), 'updated_at' => now()]
            + ($q['status'] === 'open' ? ['status' => 'sent'] : []));

        return $this->row($this->find($tenantId, $id));
    }

    /** Cliente aprovou, recusou, ou o orçamento foi cancelado. */
    public function setStatus(Viewer $viewer, string $tenantId, string $id, string $status): array
    {
        $this->mustSell($viewer, $tenantId);
        if (! in_array($status, ['approved', 'rejected', 'cancelled'], true)) {
            throw new InvalidArgumentException('Situação inválida.');
        }
        $r = $this->find($tenantId, $id);
        if (! in_array($r->status, self::LIVE, true)) {
            throw new InvalidArgumentException('Este orçamento já virou venda, foi cancelado ou tem versão mais nova.');
        }
        if ($r->status === 'partial' && $status !== 'cancelled') {
            throw new InvalidArgumentException('Este orçamento já foi faturado em parte: só dá para cancelar o que falta.');
        }
        if ($status === 'cancelled' && $r->created_by !== $viewer->id && ! $viewer->isAdminOf($tenantId) && ! $this->pdv->permissions($viewer, $tenantId)['can_cancel_sale']) {
            throw new InvalidArgumentException('Só quem fez o orçamento ou quem pode cancelar vendas cancela este orçamento.');
        }
        DB::table('pdv_quotes')->where('id', $id)->update(['status' => $status, 'updated_at' => now()]);

        return $this->row($this->find($tenantId, $id));
    }

    /**
     * Chamado pelo save_sale dentro da transação da venda: só um caixa consegue faturar o orçamento por vez.
     * Venda com menos itens ou quantidades fatura em parte: o orçamento fica com o que falta e pode virar outra venda.
     */
    public function claim(string $tenantId, string $id, array $items, float $saleDiscount = 0): bool
    {
        $q = DB::table('pdv_quotes')->where('id', $id)->where('tenant_id', $tenantId)->whereIn('status', self::LIVE)->lockForUpdate()->first();
        if (! $q) {
            return false;
        }
        $state = json_decode((string) $q->state, true) ?: [];
        [$rest, $total, $took] = self::remaining($state, $items);
        if ($took <= 0) {
            throw new InvalidArgumentException('Esta venda não leva nenhum item do orçamento.');
        }
        if (! $rest) {
            DB::table('pdv_quotes')->where('id', $id)->update(['status' => 'converted', 'updated_at' => now()]);

            return true;
        }
        // O desconto geral do orçamento é um só: o que esta venda já deu sai do que fica para as próximas
        $state['discount'] = max(0, round((float) ($state['discount'] ?? 0) - $saleDiscount, 2));
        $state['items'] = $rest;
        DB::table('pdv_quotes')->where('id', $id)->update(['status' => 'partial', 'state' => json_encode($state),
            'total' => max(0, round($total - $state['discount'], 2)), 'updated_at' => now()]);

        return true;
    }

    /**
     * Itens do orçamento que a venda ainda não levou (mesmo produto, ou mesma descrição quando é item avulso;
     * com o mesmo produto em linhas de preços diferentes, vale primeiro a linha do mesmo preço), com o desconto
     * de cada item proporcional ao que sobrou. Devolve [itens, soma dos itens, quantidade levada do orçamento].
     */
    public static function remaining(array $state, array $sold): array
    {
        $key = fn (array $i) => ! empty($i['product_id']) ? 'p:'.$i['product_id'] : 'd:'.mb_strtolower(trim((string) ($i['description'] ?? '')));
        $pool = array_map(fn ($i) => ['key' => $key($i), 'price' => round((float) ($i['unit_price'] ?? 0), 2), 'qty' => (float) ($i['quantity'] ?? 0)], $sold);
        $lines = array_values((array) ($state['items'] ?? []));
        $left = array_map(fn ($i) => (float) ($i['quantity'] ?? 1), $lines);
        $tookAll = 0.0;
        foreach ([true, false] as $samePrice) {
            foreach ($lines as $n => $i) {
                foreach ($pool as &$p) {
                    if ($left[$n] <= 0 || $p['qty'] <= 0 || $p['key'] !== $key($i)
                        || ($samePrice && abs($p['price'] - round((float) ($i['unit_price'] ?? 0), 2)) > 0.001)) {
                        continue;
                    }
                    $took = min($left[$n], $p['qty']);
                    $left[$n] -= $took;
                    $p['qty'] -= $took;
                    $tookAll += $took;
                }
                unset($p);
            }
        }
        $rest = [];
        $total = 0.0;
        foreach ($lines as $n => $i) {
            $qty = (float) ($i['quantity'] ?? 1);
            $rem = round($left[$n], 3);
            if ($rem <= 0.0005) {
                continue;
            }
            $i['discount'] = round((float) ($i['discount'] ?? 0) * $rem / $qty, 2);
            $i['quantity'] = $rem;
            $rest[] = $i;
            $total += round($rem * (float) ($i['unit_price'] ?? 0) - $i['discount'], 2);
        }

        return [$rest, round($total, 2), $tookAll];
    }

    /** Liga a venda gravada ao orçamento (a última fica em order_id; todas em billed_orders). */
    public function link(string $tenantId, string $id, string $orderId): void
    {
        DB::transaction(function () use ($tenantId, $id, $orderId) {
            $q = DB::table('pdv_quotes')->where('id', $id)->where('tenant_id', $tenantId)->whereIn('status', ['converted', 'partial'])->lockForUpdate()->first();
            if (! $q) {
                return;
            }
            $billed = json_decode((string) $q->billed_orders, true) ?: [];
            if (! in_array($orderId, $billed, true)) {
                $billed[] = $orderId;
            }
            DB::table('pdv_quotes')->where('id', $id)->update(['order_id' => $orderId, 'billed_orders' => json_encode($billed), 'updated_at' => now()]);
        });
    }

    private function text(array $q): string
    {
        $brl = fn ($v) => 'R$ '.number_format((float) $v, 2, ',', '.');
        $lines = ['Olá, {first}! Segue o seu orçamento'.($q['company'] ? " da {$q['company']}" : '').'.', '', '*Orçamento nº '.$q['number'].($q['version'] > 1 ? " (versão {$q['version']})" : '').'*'];
        foreach ((array) ($q['state']['items'] ?? []) as $i) {
            $qty = (float) ($i['quantity'] ?? 1);
            $line = round($qty * (float) ($i['unit_price'] ?? 0) - (float) ($i['discount'] ?? 0), 2);
            $lines[] = rtrim(rtrim(number_format($qty, 3, ',', ''), '0'), ',').' x '.($i['description'] ?? 'Item').': '.$brl($line);
        }
        if ((float) ($q['state']['discount'] ?? 0) > 0) {
            $lines[] = 'Desconto: '.$brl($q['state']['discount']);
        }
        $lines[] = '*Total: '.$brl($q['total']).'*';
        if ($q['valid_until']) {
            $lines[] = 'Válido até '.Carbon::parse($q['valid_until'])->format('d/m/Y').'.';
        }
        if ($q['notes']) {
            $lines[] = '';
            $lines[] = $q['notes'];
        }
        $lines[] = '';
        $lines[] = 'Para fechar, é só responder esta mensagem.';

        return implode("\n", $lines);
    }

    private function find(string $tenantId, string $id): object
    {
        return DB::table('pdv_quotes')->where('id', $id)->where('tenant_id', $tenantId)->first()
            ?? throw new InvalidArgumentException('Orçamento não encontrado.');
    }

    private function mustSell(Viewer $viewer, string $tenantId): void
    {
        if (! $this->pdv->permissions($viewer, $tenantId)['can_create_sale']) {
            throw new InvalidArgumentException('Você não tem permissão para criar vendas.');
        }
    }

    private function row(object $r): array
    {
        $valid = $r->valid_until ? substr((string) $r->valid_until, 0, 10) : null;

        return ['id' => $r->id, 'number' => (int) $r->number, 'version' => (int) $r->version, 'status' => $r->status,
            'expired' => in_array($r->status, self::LIVE, true) && $valid && $valid < now()->toDateString(),
            'store_id' => $r->store_id, 'seller_name' => $r->seller_name, 'created_by' => $r->created_by,
            'contact_id' => $r->contact_id, 'contact_name' => $r->contact_name, 'title' => $r->title, 'total' => (float) $r->total,
            'valid_until' => $valid, 'notes' => $r->notes, 'order_id' => $r->order_id,
            'billed_orders' => json_decode((string) ($r->billed_orders ?? ''), true) ?: [], 'sent_at' => $r->sent_at, 'created_at' => $r->created_at];
    }
}
