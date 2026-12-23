<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Pdv;

use App\Data\Viewer;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/**
 * Separação de pedidos. A venda (ou OS) com produtos vai para a fila (pending); quem separa
 * abre o pedido (picking), bipa os itens e conclui (done). O que foi bipado, quem separou e
 * quando ficam no pedido. Ao concluir, o cliente pode ser avisado no WhatsApp.
 */
class PickingService
{
    public const STATUSES = ['pending', 'picking', 'done'];

    public function __construct(private readonly PdvService $pdv) {}

    /** Fila: pedidos a separar e em separação; com $done, os separados nos últimos 2 dias. */
    public function list(string $tenantId, ?string $storeId = null, bool $done = false): array
    {
        $orders = DB::table('service_orders as o')->leftJoin('contacts as c', 'c.id', '=', 'o.contact_id')
            ->leftJoin('profiles as p', 'p.id', '=', 'o.picked_by')
            ->where('o.tenant_id', $tenantId)->where('o.status', '!=', 'cancelled')
            ->when($storeId, fn ($q) => $q->where('o.store_id', $storeId))
            ->when($done, fn ($q) => $q->where('o.picking_status', 'done')->where('o.picked_at', '>=', now()->utc()->subDays(2)),
                fn ($q) => $q->whereIn('o.picking_status', ['pending', 'picking']))
            ->orderBy($done ? 'o.picked_at' : 'o.picking_requested_at', $done ? 'desc' : 'asc')->limit(200)
            ->get(['o.id', 'o.order_number', 'o.title', 'o.status', 'o.store_id', 'o.contact_id', 'o.picking_status', 'o.picking_requested_at', 'o.picked_at',
                'o.picking', 'c.name as contact_name', 'p.full_name as picked_by_name']);
        $items = $this->items($orders->pluck('id')->all());

        return $orders->map(fn ($o) => ['picking' => json_decode((string) ($o->picking ?? ''), true), 'items' => $items[$o->id] ?? []] + (array) $o)->all();
    }

    /** Manda a venda para a fila de separação (ou de volta, para separar de novo). */
    public function request(string $tenantId, string $orderId): array
    {
        $o = $this->order($tenantId, $orderId);
        if ($o->status === 'cancelled') {
            throw new InvalidArgumentException('Venda cancelada não vai para separação.');
        }
        if (! ($this->items([$o->id])[$o->id] ?? [])) {
            throw new InvalidArgumentException('A venda não tem produtos para separar.');
        }
        // Já na fila: nada muda. Já separado: volta para a fila do zero (separar de novo).
        if (! in_array($o->picking_status, ['pending', 'picking'], true)) {
            DB::table('service_orders')->where('id', $o->id)->update(['picking_status' => 'pending', 'picking_requested_at' => now()->utc(),
                'picked_at' => null, 'picked_by' => null, 'picking' => null, 'updated_at' => now()->utc()]);
        }

        return $this->one($tenantId, $o->id);
    }

    /** Quem vai separar abre o pedido: ele passa a "em separação". */
    public function start(Viewer $viewer, string $tenantId, string $orderId): array
    {
        $o = $this->order($tenantId, $orderId);
        if ($o->status === 'cancelled' || ! in_array($o->picking_status, ['pending', 'picking'], true)) {
            throw new InvalidArgumentException('Este pedido não está na fila de separação.');
        }
        DB::table('service_orders')->where('id', $o->id)->update(['picking_status' => 'picking', 'picked_by' => $viewer->id ?: null, 'updated_at' => now()->utc()]);

        return $this->one($tenantId, $o->id);
    }

    /**
     * Conclui a separação. $counts = [item_id => quantidade bipada]. Faltando item, só conclui
     * com $partial (fica registrado o que faltou). $notify avisa o cliente no WhatsApp.
     */
    public function finish(Viewer $viewer, string $tenantId, string $orderId, array $counts, bool $partial = false, bool $notify = false): array
    {
        $o = $this->order($tenantId, $orderId);
        if ($o->status === 'cancelled' || ! in_array($o->picking_status, ['pending', 'picking'], true)) {
            throw new InvalidArgumentException('Este pedido não está na fila de separação.');
        }
        $lines = [];
        $missing = 0;
        foreach ($this->items([$o->id])[$o->id] ?? [] as $i) {
            $counted = round((float) ($counts[$i['id']] ?? 0), 3);
            if ($counted + 0.0005 < (float) $i['quantity']) {
                $missing++;
            }
            $lines[] = ['item_id' => $i['id'], 'product_id' => $i['product_id'], 'name' => $i['description'], 'expected' => (float) $i['quantity'], 'counted' => $counted];
        }
        if ($missing && ! $partial) {
            throw new InvalidArgumentException($missing === 1 ? 'Falta 1 item para separar.' : "Faltam {$missing} itens para separar.");
        }
        DB::table('service_orders')->where('id', $o->id)->update([
            'picking_status' => 'done', 'picked_at' => now()->utc(), 'picked_by' => $viewer->id ?: null, 'updated_at' => now()->utc(),
            'picking' => json_encode(['missing' => $missing, 'lines' => $lines], JSON_UNESCAPED_UNICODE),
        ]);
        $notified = false;
        if ($notify && $o->contact_id) {
            $text = "Olá, {first}! Seu pedido nº {$o->order_number} foi separado e está pronto.".($missing ? ' Alguns itens ficaram em falta; vamos falar com você sobre eles.' : '');
            $notified = $this->pdv->notifyContact($tenantId, $o->contact_id, $text);
        }

        return $this->one($tenantId, $o->id) + ['notified' => $notified];
    }

    /** Tira da fila (ou desfaz a separação). */
    public function cancel(string $tenantId, string $orderId): array
    {
        $o = $this->order($tenantId, $orderId);
        DB::table('service_orders')->where('id', $o->id)->update(['picking_status' => null, 'picking_requested_at' => null, 'picked_at' => null, 'picked_by' => null, 'picking' => null, 'updated_at' => now()->utc()]);

        return $this->one($tenantId, $o->id);
    }

    private function one(string $tenantId, string $id): array
    {
        $o = $this->order($tenantId, $id);

        return ['picking' => json_decode((string) ($o->picking ?? ''), true), 'items' => $this->items([$id])[$id] ?? []] + (array) $o;
    }

    private function order(string $tenantId, string $id): object
    {
        $o = $id !== '' ? DB::table('service_orders')->where('tenant_id', $tenantId)->where('id', $id)->first() : null;
        if (! $o) {
            throw new InvalidArgumentException('Venda não encontrada.');
        }

        return $o;
    }

    /** Itens com produto (serviço não se separa), com os códigos para bipar. */
    private function items(array $orderIds): array
    {
        if (! $orderIds) {
            return [];
        }

        return DB::table('service_order_items as i')->join('products as p', 'p.id', '=', 'i.product_id')
            ->whereIn('i.service_order_id', $orderIds)->where(fn ($q) => $q->whereNull('p.product_type')->orWhere('p.product_type', '!=', 'service'))
            ->orderBy('i.description')
            ->get(['i.id', 'i.service_order_id', 'i.product_id', 'i.description', 'i.quantity', 'p.barcode', 'p.gtin', 'p.sku'])
            ->groupBy('service_order_id')->map(fn ($g) => $g->map(fn ($r) => (array) $r)->values()->all())->all();
    }
}
