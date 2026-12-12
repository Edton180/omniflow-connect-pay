<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Pdv;

use App\Data\Schema;
use App\Data\Viewer;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/**
 * Reserva de estoque: separa uma quantidade para um cliente (ex.: pedido combinado
 * pelo WhatsApp e ainda não pago) até uma data. O saldo do produto não muda; o que
 * muda é o "disponível" (estoque menos reservas ativas), que o PDV e o catálogo mostram.
 * Ao vender para o cliente, a reserva vira venda; vencida a data, ela expira sozinha.
 */
class ReservationService
{
    public function list(string $tenantId, ?string $status = 'active', ?string $contactId = null, ?string $productId = null): array
    {
        $this->expire($tenantId);
        $q = DB::table('stock_reservations as r')->join('products as p', 'p.id', '=', 'r.product_id')
            ->leftJoin('contacts as c', 'c.id', '=', 'r.contact_id')
            ->where('r.tenant_id', $tenantId);
        if ($status && $status !== 'all') {
            $q->where('r.status', $status);
        }
        if ($contactId) {
            $q->where('r.contact_id', $contactId);
        }
        if ($productId) {
            $q->where('r.product_id', $productId);
        }

        return $q->orderByRaw("r.status = 'active' desc")->orderBy('r.expires_at')->orderByDesc('r.created_at')->limit(500)
            ->get(['r.*', 'p.name as product_name', 'p.sku', 'p.unit_price', 'p.stock_quantity', 'c.name as contact_name', 'c.phone as contact_phone'])
            ->map(fn ($r) => (array) $r)->all();
    }

    /** Total reservado (ativo) por produto. */
    public function reservedByProduct(string $tenantId): array
    {
        $this->expire($tenantId);

        return DB::table('stock_reservations')->where('tenant_id', $tenantId)->where('status', 'active')
            ->groupBy('product_id')->selectRaw('product_id, sum(quantity) as qty')->pluck('qty', 'product_id')
            ->map(fn ($q) => round((float) $q, 3))->all();
    }

    /**
     * @param  array{product_id:string, quantity:float|int|string, contact_id?:?string, store_id?:?string, expires_at?:?string, notes?:?string}  $d
     */
    public function create(Viewer $viewer, string $tenantId, array $d): array
    {
        $qty = round((float) ($d['quantity'] ?? 0), 3);
        if ($qty <= 0) {
            throw new InvalidArgumentException('Informe a quantidade a reservar.');
        }
        $contactId = ($d['contact_id'] ?? null) ?: null;
        if ($contactId && ! DB::table('contacts')->where('tenant_id', $tenantId)->where('id', $contactId)->exists()) {
            throw new InvalidArgumentException('Cliente não encontrado.');
        }
        $expires = ! empty($d['expires_at']) ? Carbon::parse($d['expires_at'])->toDateString() : Carbon::today()->addDays(3)->toDateString();
        if ($expires < Carbon::today()->toDateString()) {
            throw new InvalidArgumentException('A data limite da reserva já passou.');
        }

        return DB::transaction(function () use ($viewer, $tenantId, $d, $qty, $contactId, $expires) {
            $p = DB::table('products')->where('tenant_id', $tenantId)->where('id', (string) ($d['product_id'] ?? ''))->lockForUpdate()->first();
            if (! $p) {
                throw new InvalidArgumentException('Produto não encontrado.');
            }
            if (in_array($p->product_type, ['service', 'kit', 'variable'], true)) {
                throw new InvalidArgumentException($p->product_type === 'variable'
                    ? 'Escolha a variação (tamanho/cor) para reservar.'
                    : ($p->product_type === 'kit' ? 'Reserve os componentes do kit.' : 'Serviço não tem estoque para reservar.'));
            }
            $reserved = (float) DB::table('stock_reservations')->where('product_id', $p->id)->where('status', 'active')->sum('quantity');
            $available = round((float) $p->stock_quantity - $reserved, 3);
            if ($qty > $available + 0.0005) {
                throw new InvalidArgumentException('"'.$p->name.'" tem só '.$this->fmt(max(0, $available)).' disponível para reservar.');
            }
            $id = Schema::newId();
            DB::table('stock_reservations')->insert([
                'id' => $id, 'tenant_id' => $tenantId, 'product_id' => $p->id, 'store_id' => ($d['store_id'] ?? null) ?: null,
                'contact_id' => $contactId, 'quantity' => $qty, 'status' => 'active', 'expires_at' => $expires,
                'notes' => mb_substr(trim((string) ($d['notes'] ?? '')), 0, 500) ?: null,
                'created_by' => $viewer->id ?: null, 'created_at' => now()->utc(), 'updated_at' => now()->utc(),
            ]);

            return (array) DB::table('stock_reservations')->where('id', $id)->first();
        });
    }

    public function cancel(string $tenantId, string $id): array
    {
        $r = $this->find($tenantId, $id);
        if ($r->status !== 'active') {
            throw new InvalidArgumentException('Esta reserva não está ativa.');
        }
        DB::table('stock_reservations')->where('id', $r->id)->update(['status' => 'cancelled', 'updated_at' => now()->utc()]);

        return (array) DB::table('stock_reservations')->where('id', $r->id)->first();
    }

    /** Marca as reservas como vendidas (chamado ao gravar a venda, dentro da transação). */
    public function convert(string $tenantId, array $ids, string $orderId): int
    {
        $ids = array_values(array_filter(array_map('strval', $ids)));
        if (! $ids) {
            return 0;
        }

        return DB::table('stock_reservations')->where('tenant_id', $tenantId)->whereIn('id', $ids)->where('status', 'active')
            ->update(['status' => 'converted', 'service_order_id' => $orderId, 'updated_at' => now()->utc()]);
    }

    private function expire(string $tenantId): void
    {
        DB::table('stock_reservations')->where('tenant_id', $tenantId)->where('status', 'active')
            ->whereNotNull('expires_at')->where('expires_at', '<', Carbon::today()->toDateString())
            ->update(['status' => 'expired', 'updated_at' => now()->utc()]);
    }

    private function find(string $tenantId, string $id): object
    {
        $r = DB::table('stock_reservations')->where('tenant_id', $tenantId)->where('id', $id)->first();
        if (! $r) {
            throw new InvalidArgumentException('Reserva não encontrada.');
        }

        return $r;
    }

    private function fmt(float $n): string
    {
        return rtrim(rtrim(number_format($n, 3, ',', ''), '0'), ',');
    }
}
