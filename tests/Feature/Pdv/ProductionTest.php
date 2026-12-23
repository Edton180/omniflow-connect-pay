<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Pdv;

use App\Data\Schema;
use App\Data\Viewer;
use App\Services\Pdv\ProductionService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use Tests\TestCase;

/** Ficha técnica, ordem de produção (baixa insumos, entra o pronto com custo) e formação/reajuste de preço. */
class ProductionTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private Viewer $viewer;

    private ProductionService $s;

    protected function setUp(): void
    {
        parent::setUp();
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Doceria', 'slug' => 'doce-'.substr($this->tenant, 0, 6), 'created_at' => now(), 'updated_at' => now()]);
        $this->viewer = new Viewer(Schema::newId());
        $this->viewer->tenantIds = [$this->tenant];
        $this->s = app(ProductionService::class);
    }

    private function product(string $name, float $cost, float $stock, float $price = 0, ?string $category = null): string
    {
        $id = Schema::newId();
        DB::table('products')->insert(['id' => $id, 'tenant_id' => $this->tenant, 'name' => $name, 'cost_price' => $cost, 'unit_price' => $price,
            'stock_quantity' => $stock, 'product_type' => 'product', 'is_active' => true, 'category' => $category]);

        return $id;
    }

    public function test_producao_baixa_insumos_e_entra_o_produto_com_custo(): void
    {
        $flour = $this->product('Farinha (kg)', 5, 10);
        $egg = $this->product('Ovo', 0.5, 30);
        $cake = $this->product('Bolo', 0, 2, 40);

        $r = $this->s->saveRecipe($this->tenant, $cake, [['product_id' => $flour, 'quantity' => 0.5], ['product_id' => $egg, 'quantity' => 4]]);
        $this->assertSame(4.5, $r['cost'], '0,5 × 5 + 4 × 0,5');
        $this->assertCount(1, $this->s->producible($this->tenant));

        $o = $this->s->create($this->viewer, $this->tenant, ['product_id' => $cake, 'quantity' => 4]);
        $this->assertSame(1, (int) $o['number']);
        $o = $this->s->finish($this->viewer, $this->tenant, $o['id']);
        $this->assertSame('done', $o['status']);
        $this->assertEquals(4.5, (float) $o['unit_cost']);
        $this->assertEquals(8, (float) DB::table('products')->where('id', $flour)->value('stock_quantity'));
        $this->assertEquals(14, (float) DB::table('products')->where('id', $egg)->value('stock_quantity'));
        $this->assertEquals(6, (float) DB::table('products')->where('id', $cake)->value('stock_quantity'));
        // custo médio: (2 × 0 + 4 × 4,5) / 6 = 3
        $this->assertEquals(3, (float) DB::table('products')->where('id', $cake)->value('cost_price'));
        $this->assertSame(3, DB::table('stock_movements')->where('type', 'production')->count());

        $this->expectException(InvalidArgumentException::class);
        $this->s->finish($this->viewer, $this->tenant, $o['id']);
    }

    public function test_formacao_de_preco_e_reajuste_em_lote(): void
    {
        $p = $this->s->savePricing($this->tenant, ['freight' => 10, 'taxes' => 10, 'card_fee' => 5, 'commission' => 5, 'expenses' => 10, 'margin' => 20]);
        $this->assertSame(10.0, $p['freight']);
        // 100 × 1,10 / (1 − 0,50) = 220
        $this->assertSame(220.0, ProductionService::suggestedPrice(100, $p));
        try {
            $this->s->savePricing($this->tenant, ['taxes' => 50, 'margin' => 50]);
            $this->fail('soma de 100% não forma preço');
        } catch (InvalidArgumentException) {
        }

        $a = $this->product('Camiseta', 20, 0, 50, 'Roupas');
        $this->product('Caneca', 10, 0, 30, 'Casa');
        $prev = $this->s->reprice($this->tenant, ['mode' => 'percent', 'percent' => 10, 'category' => 'Roupas', 'round' => '90'], false);
        $this->assertSame(1, $prev['count']);
        $this->assertSame(55.9, $prev['products'][0]['new_price']);
        $this->assertEquals(50, (float) DB::table('products')->where('id', $a)->value('unit_price'), 'prévia não muda');

        $this->s->reprice($this->tenant, ['mode' => 'pricing', 'ids' => [$a]], true);
        $this->assertEquals(44, (float) DB::table('products')->where('id', $a)->value('unit_price'), '20 × 1,1 / 0,5');
    }
}
