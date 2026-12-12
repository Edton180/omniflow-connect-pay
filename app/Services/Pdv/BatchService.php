<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Pdv;

use App\Data\Schema;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/**
 * Lotes do produto. Cada lote tem número, validade e saldo. Quem não usa lote não
 * percebe nada: sem lote cadastrado, o estoque funciona como sempre.
 *
 * - Entrada com lote (nota de compra, ajuste) soma no lote informado (cria se não existir).
 * - Saída sem lote escolhido baixa do lote que vence primeiro (PVPS / FEFO).
 * - Devolução de venda volta para os lotes de onde aquela venda saiu.
 * - O lote e a validade do cadastro do produto acompanham o próximo lote a vencer.
 *
 * Chamado só por PdvService::moveStock, dentro da mesma transação.
 */
class BatchService
{
    /**
     * @param  array{batch?:?string, expiry_date?:?string, manufactured_at?:?string}|null  $info
     */
    public function apply(string $tenantId, string $productId, string $movementId, float $delta, string $type, ?string $orderId, ?array $info, ?float $unitCost): void
    {
        $batch = trim((string) ($info['batch'] ?? ''));
        if ($delta > 0) {
            if ($batch !== '') {
                $row = $this->upsert($tenantId, $productId, $batch, $info ?? [], $unitCost);
                $this->link($movementId, $row->id, $orderId, $delta);
                $this->add($row->id, $delta);
            } elseif ($orderId && $type === 'return') {
                $this->restore($productId, $movementId, $orderId, $delta);
            }
        } elseif ($delta < 0) {
            if ($batch !== '') {
                $row = DB::table('product_batches')->where('product_id', $productId)->where('batch', $batch)->lockForUpdate()->first();
                if (! $row) {
                    throw new InvalidArgumentException('Lote "'.$batch.'" não encontrado neste produto.');
                }
                $take = min(-$delta, max(0.0, (float) $row->quantity));
                if ($take + 0.0005 < -$delta) {
                    throw new InvalidArgumentException('O lote "'.$batch.'" tem só '.$this->fmt((float) $row->quantity).'.');
                }
                $this->link($movementId, $row->id, $orderId, -$take);
                $this->add($row->id, -$take);
            } else {
                $this->consume($productId, $movementId, $orderId, -$delta);
            }
        }
        $this->syncProduct($productId);
    }

    /** Lotes do produto, do que vence primeiro ao último; com $open só os que têm saldo. */
    public function list(string $tenantId, string $productId, bool $open = false): array
    {
        $q = DB::table('product_batches')->where('tenant_id', $tenantId)->where('product_id', $productId);
        if ($open) {
            $q->where('quantity', '>', 0);
        }

        return $q->orderByRaw('expiry_date is null')->orderBy('expiry_date')->orderBy('created_at')->get()
            ->map(fn ($r) => (array) $r + ['days_left' => $r->expiry_date ? (int) Carbon::today()->diffInDays(Carbon::parse($r->expiry_date), false) : null])
            ->all();
    }

    /** Lotes com saldo que vencem até $days dias (inclui os vencidos). */
    public function expiring(string $tenantId, int $days): array
    {
        $limit = Carbon::today()->addDays(max(0, $days))->toDateString();

        return DB::table('product_batches as b')->join('products as p', 'p.id', '=', 'b.product_id')
            ->where('b.tenant_id', $tenantId)->where('b.quantity', '>', 0)->whereNotNull('b.expiry_date')->where('b.expiry_date', '<=', $limit)
            ->orderBy('b.expiry_date')
            ->get(['b.id', 'b.product_id', 'p.name', 'p.sku', 'b.batch', 'b.expiry_date', 'b.quantity'])
            ->map(fn ($r) => (array) $r + ['days_left' => (int) Carbon::today()->diffInDays(Carbon::parse($r->expiry_date), false)])
            ->all();
    }

    /** Quantos lotes com saldo cada produto tem. */
    public function openCounts(string $tenantId): array
    {
        return DB::table('product_batches')->where('tenant_id', $tenantId)->where('quantity', '>', 0)
            ->groupBy('product_id')->selectRaw('product_id, count(*) as n')->pluck('n', 'product_id')->map(fn ($n) => (int) $n)->all();
    }

    private function upsert(string $tenantId, string $productId, string $batch, array $info, ?float $unitCost): object
    {
        $batch = mb_substr($batch, 0, 60);
        $expiry = ! empty($info['expiry_date']) ? Carbon::parse($info['expiry_date'])->toDateString() : null;
        $made = ! empty($info['manufactured_at']) ? Carbon::parse($info['manufactured_at'])->toDateString() : null;
        $row = DB::table('product_batches')->where('product_id', $productId)->where('batch', $batch)->lockForUpdate()->first();
        if ($row) {
            $upd = ['updated_at' => now()->utc()];
            if ($expiry) {
                $upd['expiry_date'] = $expiry;
            }
            if ($made) {
                $upd['manufactured_at'] = $made;
            }
            if ($unitCost !== null) {
                $upd['unit_cost'] = round($unitCost, 4);
            }
            DB::table('product_batches')->where('id', $row->id)->update($upd);

            return $row;
        }
        $id = Schema::newId();
        DB::table('product_batches')->insert([
            'id' => $id, 'tenant_id' => $tenantId, 'product_id' => $productId, 'batch' => $batch,
            'expiry_date' => $expiry, 'manufactured_at' => $made, 'quantity' => 0,
            'unit_cost' => $unitCost !== null ? round($unitCost, 4) : null,
            'stock_entry_id' => $info['stock_entry_id'] ?? null,
            'created_at' => now()->utc(), 'updated_at' => now()->utc(),
        ]);

        return DB::table('product_batches')->where('id', $id)->first();
    }

    /** Baixa do lote que vence primeiro. O que passar do saldo dos lotes sai "sem lote". */
    private function consume(string $productId, string $movementId, ?string $orderId, float $qty): void
    {
        $rows = DB::table('product_batches')->where('product_id', $productId)->where('quantity', '>', 0)
            ->orderByRaw('expiry_date is null')->orderBy('expiry_date')->orderBy('created_at')->lockForUpdate()->get();
        foreach ($rows as $r) {
            if ($qty <= 0.0005) {
                break;
            }
            $take = min($qty, (float) $r->quantity);
            $this->link($movementId, $r->id, $orderId, -$take);
            $this->add($r->id, -$take);
            $qty -= $take;
        }
    }

    /** Devolução: volta para os lotes de onde a venda saiu, até o que saiu de cada um. */
    private function restore(string $productId, string $movementId, string $orderId, float $qty): void
    {
        $net = DB::table('stock_movement_batches as m')->join('product_batches as b', 'b.id', '=', 'm.batch_id')
            ->where('m.service_order_id', $orderId)->where('b.product_id', $productId)
            ->groupBy('m.batch_id', 'b.expiry_date')->orderBy('b.expiry_date')
            ->selectRaw('m.batch_id, b.expiry_date, -sum(m.quantity) as out_qty')->get();
        foreach ($net as $n) {
            if ($qty <= 0.0005) {
                break;
            }
            $back = min($qty, (float) $n->out_qty);
            if ($back <= 0) {
                continue;
            }
            $this->link($movementId, $n->batch_id, $orderId, $back);
            $this->add($n->batch_id, $back);
            $qty -= $back;
        }
    }

    private function link(string $movementId, string $batchId, ?string $orderId, float $qty): void
    {
        DB::table('stock_movement_batches')->insert([
            'id' => Schema::newId(), 'movement_id' => $movementId, 'batch_id' => $batchId,
            'service_order_id' => $orderId, 'quantity' => round($qty, 3),
        ]);
    }

    private function add(string $batchId, float $qty): void
    {
        DB::table('product_batches')->where('id', $batchId)->update([
            'quantity' => DB::raw('quantity + ('.round($qty, 3).')'), 'updated_at' => now()->utc(),
        ]);
    }

    /** O cadastro do produto mostra o próximo lote a vencer (as telas antigas continuam certas). */
    private function syncProduct(string $productId): void
    {
        $next = DB::table('product_batches')->where('product_id', $productId)->where('quantity', '>', 0)
            ->orderByRaw('expiry_date is null')->orderBy('expiry_date')->orderBy('created_at')->first();
        if ($next) {
            DB::table('products')->where('id', $productId)->update(['batch' => $next->batch, 'expiry_date' => $next->expiry_date]);
        } elseif (DB::table('product_batches')->where('product_id', $productId)->exists()) {
            DB::table('products')->where('id', $productId)->update(['batch' => null, 'expiry_date' => null]);
        }
    }

    private function fmt(float $n): string
    {
        return rtrim(rtrim(number_format($n, 3, ',', ''), '0'), ',');
    }
}
