<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Pdv;

use App\Data\Schema;
use App\Data\Store;
use App\Data\Viewer;
use App\Services\Pdv\PdvService;
use App\Services\Pdv\ProductStructureService;
use App\Services\Pdv\ReservationService;
use App\Services\Pdv\StockService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use Tests\TestCase;

/** Lotes, kit, variações, reserva de estoque e devolução de compra. */
class AdvancedStockTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private Viewer $admin;

    private PdvService $pdv;

    private StockService $stock;

    protected function setUp(): void
    {
        parent::setUp();
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Loja', 'slug' => 'loja-'.substr($this->tenant, 0, 6), 'created_at' => now(), 'updated_at' => now()]);
        $this->admin = new Viewer;
        $this->admin->id = Schema::newId();
        $this->admin->tenantIds = [$this->tenant];
        $this->admin->isSuperAdmin = true;
        $this->pdv = app(PdvService::class);
        $this->stock = app(StockService::class);
    }

    private function product(string $name, float $stock = 0, array $extra = []): string
    {
        $id = Schema::newId();
        DB::table('products')->insert($extra + ['id' => $id, 'tenant_id' => $this->tenant, 'name' => $name, 'unit_price' => 10, 'cost_price' => 4,
            'stock_quantity' => $stock, 'is_active' => true, 'product_type' => 'product']);

        return $id;
    }

    private function sell(string $productId, float $qty, array $extra = []): array
    {
        return $this->pdv->saveSale($this->admin, $extra + ['tenant_id' => $this->tenant,
            'items' => [['product_id' => $productId, 'quantity' => $qty, 'unit_price' => 10]],
            'payments' => [['method' => 'cash', 'amount' => 10 * $qty]]]);
    }

    private function qty(string $id): float
    {
        return (float) DB::table('products')->where('id', $id)->value('stock_quantity');
    }

    private function batchQty(string $productId, string $batch): float
    {
        return (float) DB::table('product_batches')->where('product_id', $productId)->where('batch', $batch)->value('quantity');
    }

    public function test_lotes_entram_pela_nota_e_a_venda_baixa_o_que_vence_primeiro(): void
    {
        $leite = $this->product('Leite');
        $this->stock->purchaseEntry($this->admin, $this->tenant, ['supplier_name' => 'Laticínio', 'items' => [
            ['product_id' => $leite, 'quantity' => 5, 'unit_cost' => 3, 'batch' => 'L-B', 'expiry_date' => '2099-03-01'],
            ['product_id' => $leite, 'quantity' => 4, 'unit_cost' => 3, 'batch' => 'L-A', 'expiry_date' => '2099-01-01'],
        ]]);
        $this->assertEquals(9, $this->qty($leite));
        // O cadastro mostra o próximo lote a vencer
        $this->assertSame('L-A', DB::table('products')->where('id', $leite)->value('batch'));

        $contact = Store::system()->insert('contacts', ['tenant_id' => $this->tenant, 'name' => 'Ana', 'phone' => '5511900002222']);
        $sale = $this->sell($leite, 6, ['contact_id' => $contact['id']]);
        $this->assertEquals(0, $this->batchQty($leite, 'L-A'));
        $this->assertEquals(3, $this->batchQty($leite, 'L-B'));
        $this->assertSame('L-B', DB::table('products')->where('id', $leite)->value('batch'));

        // Devolução volta para os lotes de onde saiu
        $itemId = $sale['items'][0]['id'];
        $this->pdv->returnSale($this->admin, $sale['id'], [['item_id' => $itemId, 'quantity' => 2]], 'store_credit', null, null);
        $this->assertEquals(5, $this->batchQty($leite, 'L-B') + $this->batchQty($leite, 'L-A'));
        $this->assertEquals(5, $this->qty($leite));

        // Cancelar a venda devolve o resto aos lotes
        $other = $this->sell($leite, 1);
        $this->pdv->cancelSale($this->admin, $other['id'], 'teste');
        $this->assertEquals(5, $this->qty($leite));
        $this->assertEquals(5, $this->batchQty($leite, 'L-B') + $this->batchQty($leite, 'L-A'));

        // Saída de um lote escolhido não passa do saldo dele
        $this->expectExceptionMessage('tem só');
        $this->pdv->adjustStock($this->admin, $leite, 'exit', 50, 'perda', null, ['batch' => 'L-B']);
    }

    public function test_kit_baixa_e_devolve_os_componentes(): void
    {
        $caneca = $this->product('Caneca', 10);
        $cafe = $this->product('Café 250g', 7);
        $kit = $this->product('Kit café');
        $s = app(ProductStructureService::class);
        $k = $s->saveKit($this->tenant, $kit, [['product_id' => $caneca, 'quantity' => 1], ['product_id' => $cafe, 'quantity' => 2]]);
        $this->assertTrue($k['is_kit']);
        $this->assertEquals(3, $k['available']);
        $this->assertEquals(3, $s->kitsAvailability($this->tenant)[$kit]);

        $sale = $this->sell($kit, 2);
        $this->assertEquals(8, $this->qty($caneca));
        $this->assertEquals(3, $this->qty($cafe));
        $this->assertEquals(0, $this->qty($kit));

        $this->pdv->cancelSale($this->admin, $sale['id'], 'desistiu');
        $this->assertEquals(10, $this->qty($caneca));
        $this->assertEquals(7, $this->qty($cafe));

        try {
            $s->saveKit($this->tenant, $caneca, [['product_id' => $kit, 'quantity' => 1]]);
            $this->fail('kit dentro de kit');
        } catch (InvalidArgumentException) {
        }
        $this->expectExceptionMessage('é kit');
        $this->pdv->adjustStock($this->admin, $kit, 'entry', 5, null);
    }

    public function test_variacoes_criam_filhos_e_o_pai_nao_e_vendido(): void
    {
        $pai = $this->product('Camiseta', 0, ['sku' => 'CAM']);
        $s = app(ProductStructureService::class);
        $v = $s->generateVariations($this->tenant, $pai, ['Tamanho' => ['P', 'M'], 'Cor' => ['Azul', 'Preto']]);
        $this->assertSame(4, $v['created']);
        $this->assertCount(4, $v['children']);
        $this->assertSame('variable', DB::table('products')->where('id', $pai)->value('product_type'));
        $this->assertContains('CAM-M-AZUL', array_column($v['children'], 'sku'));

        // Repetir só cria o que falta
        $v = $s->generateVariations($this->tenant, $pai, ['Tamanho' => ['G'], 'Cor' => ['Azul']]);
        $this->assertSame(1, $v['created']);
        $this->assertCount(5, $v['children']);

        $filho = $v['children'][0]['id'];
        $this->pdv->adjustStock($this->admin, $filho, 'entry', 3, null);
        $this->sell($filho, 1);
        $this->assertEquals(2, $this->qty($filho));

        $this->expectExceptionMessage('variações');
        $this->sell($pai, 1);
    }

    public function test_reserva_segura_o_disponivel_e_vira_venda(): void
    {
        $bolsa = $this->product('Bolsa', 3);
        $contact = Store::system()->insert('contacts', ['tenant_id' => $this->tenant, 'name' => 'Rita', 'phone' => '5511900001111']);
        $r = app(ReservationService::class);
        $res = $r->create($this->admin, $this->tenant, ['product_id' => $bolsa, 'quantity' => 2, 'contact_id' => $contact['id']]);
        $this->assertSame('active', $res['status']);
        $this->assertEquals(2, $r->reservedByProduct($this->tenant)[$bolsa]);
        try {
            $r->create($this->admin, $this->tenant, ['product_id' => $bolsa, 'quantity' => 2]);
            $this->fail('passou do disponível');
        } catch (InvalidArgumentException $e) {
            $this->assertStringContainsString('só 1', $e->getMessage());
        }

        $sale = $this->sell($bolsa, 2, ['contact_id' => $contact['id'], 'reservation_ids' => [$res['id']]]);
        $row = DB::table('stock_reservations')->where('id', $res['id'])->first();
        $this->assertSame('converted', $row->status);
        $this->assertSame($sale['id'], $row->service_order_id);
        $this->assertSame([], $r->reservedByProduct($this->tenant));

        // Reserva vencida expira sozinha
        $old = $r->create($this->admin, $this->tenant, ['product_id' => $bolsa, 'quantity' => 1]);
        DB::table('stock_reservations')->where('id', $old['id'])->update(['expires_at' => '2020-01-01']);
        $this->assertSame([], $r->reservedByProduct($this->tenant));
        $this->assertSame('expired', DB::table('stock_reservations')->where('id', $old['id'])->value('status'));
    }

    public function test_devolucao_de_compra_respeita_o_que_entrou_pela_nota(): void
    {
        $tinta = $this->product('Tinta', 0);
        $entry = $this->stock->purchaseEntry($this->admin, $this->tenant, ['supplier_name' => 'Tintas SA', 'nf_number' => '123',
            'nf_key' => str_repeat('1', 44), 'items' => [['product_id' => $tinta, 'quantity' => 10, 'unit_cost' => 20]]]);

        $ret = $this->stock->supplierReturn($this->admin, $this->tenant, ['stock_entry_id' => $entry['id'], 'reason' => 'Lata amassada',
            'items' => [['product_id' => $tinta, 'quantity' => 3]]]);
        $this->assertSame(1, (int) $ret['number']);
        $this->assertEquals(60, $ret['total']);
        $this->assertSame('Tintas SA', $ret['supplier_name']);
        $this->assertSame(str_repeat('1', 44), $ret['invoice_hint']['referenced_key']);
        $this->assertEquals(7, $this->qty($tinta));
        $this->assertSame('supplier_return', DB::table('stock_movements')->where('product_id', $tinta)->orderByDesc('created_at')->value('type'));

        $this->expectExceptionMessage('só 7 pode ser devolvido');
        $this->stock->supplierReturn($this->admin, $this->tenant, ['stock_entry_id' => $entry['id'], 'reason' => 'Mais latas',
            'items' => [['product_id' => $tinta, 'quantity' => 8]]]);
    }
}
