<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Pdv;

use App\Data\Schema;
use App\Data\Viewer;
use App\Services\Pdv\ImportService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Importação por planilha: prévia sem gravar, depois grava produtos, saldo de estoque e clientes. */
class ImportSheetTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private Viewer $viewer;

    private ImportService $s;

    protected function setUp(): void
    {
        parent::setUp();
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Loja', 'slug' => 'loja-'.substr($this->tenant, 0, 6), 'created_at' => now(), 'updated_at' => now()]);
        $this->viewer = new Viewer(Schema::newId());
        $this->viewer->tenantIds = [$this->tenant];
        $this->s = app(ImportService::class);
    }

    public function test_produtos_previa_e_gravacao(): void
    {
        $id = Schema::newId();
        DB::table('products')->insert(['id' => $id, 'tenant_id' => $this->tenant, 'name' => 'Caneta', 'sku' => 'C1', 'unit_price' => 2, 'cost_price' => 1, 'stock_quantity' => 0, 'product_type' => 'product', 'is_active' => true]);
        $rows = [
            ['_line' => 2, 'sku' => 'c1', 'unit_price' => '2,50'],
            ['_line' => 3, 'name' => 'Caderno', 'sku' => 'K1', 'unit_price' => 'R$ 1.234,56', 'category' => 'Papelaria'],
            ['_line' => 4, 'sku' => 'X9'],
            ['_line' => 5, 'name' => 'Lápis', 'unit_price' => 'abc'],
            ['_line' => 6, 'name' => 'Caderno 2', 'sku' => 'K1'],
        ];
        $r = $this->s->run($this->viewer, $this->tenant, 'products', $rows, false);
        $this->assertSame([1, 1, 3], [$r['created'], $r['updated'], $r['errors']]);
        $this->assertSame(1, DB::table('products')->where('tenant_id', $this->tenant)->count(), 'prévia não grava');
        $this->assertStringContainsString('linha 3', $r['lines'][4]['message']);

        $this->s->run($this->viewer, $this->tenant, 'products', $rows, true);
        $this->assertEquals(2.5, DB::table('products')->where('id', $id)->value('unit_price'));
        $this->assertEquals(1234.56, DB::table('products')->where('sku', 'K1')->value('unit_price'));

        $again = $this->s->run($this->viewer, $this->tenant, 'products', array_slice($rows, 0, 2), false);
        $this->assertSame(2, $again['unchanged'], 'segunda vez não muda nada');
        $this->assertNull(DB::table('products')->where('name', 'Caderno 2')->first(), 'linha repetida não grava');
    }

    public function test_estoque_vira_o_saldo_contado(): void
    {
        $id = Schema::newId();
        DB::table('products')->insert(['id' => $id, 'tenant_id' => $this->tenant, 'name' => 'Caneta', 'barcode' => '789', 'unit_price' => 2, 'cost_price' => 1, 'stock_quantity' => 5, 'product_type' => 'product', 'is_active' => true]);
        $rows = [['_line' => 2, 'barcode' => '789', 'quantity' => '12'], ['_line' => 3, 'barcode' => '000', 'quantity' => '1'], ['_line' => 4, 'name' => 'caneta', 'quantity' => '-1']];
        $r = $this->s->run($this->viewer, $this->tenant, 'stock', $rows, true);
        $this->assertSame([1, 2], [$r['updated'], $r['errors']]);
        $this->assertEquals(12, DB::table('products')->where('id', $id)->value('stock_quantity'));
        $m = DB::table('stock_movements')->where('product_id', $id)->first();
        $this->assertSame('import', $m->type);
        $this->assertEquals(7, $m->quantity);
    }

    public function test_clientes_acha_por_cpf_ou_whatsapp(): void
    {
        $id = Schema::newId();
        DB::table('contacts')->insert(['id' => $id, 'tenant_id' => $this->tenant, 'name' => 'Ana', 'phone' => '+5511987654321', 'metadata' => '{}', 'tags' => '[]', 'created_at' => now(), 'updated_at' => now()]);
        $rows = [
            ['_line' => 2, 'name' => 'Ana Souza', 'phone' => '(11) 98765-4321', 'cpf_cnpj' => '123.456.789-09', 'cep' => '01000-000', 'tags' => 'vip'],
            ['_line' => 3, 'name' => 'Bruno', 'phone' => '11 3333-4444', 'birth_date' => '31/12/1990', 'credit_limit' => '500'],
            ['_line' => 4, 'name' => 'Carla', 'cpf_cnpj' => '123'],
        ];
        $r = $this->s->run($this->viewer, $this->tenant, 'customers', $rows, true);
        $this->assertSame([1, 1, 1], [$r['created'], $r['updated'], $r['errors']]);
        $ana = DB::table('contacts')->where('id', $id)->first();
        $this->assertSame('Ana Souza', $ana->name);
        $meta = json_decode($ana->metadata, true);
        $this->assertSame('12345678909', $meta['cpf_cnpj']);
        $this->assertSame('01000-000', $meta['endereco']['cep']);
        $this->assertSame(['vip'], json_decode($ana->tags, true));
        $bruno = DB::table('contacts')->where('name', 'Bruno')->first();
        $this->assertSame('+551133334444', $bruno->phone);
        $this->assertSame('1990-12-31', substr((string) $bruno->birth_date, 0, 10));
    }
}
