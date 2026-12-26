<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Pdv;

use App\Data\Schema;
use App\Data\Viewer;
use App\Services\Fiscal\FiscalNoteService;
use App\Services\Pdv\FiscalService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use InvalidArgumentException;
use Tests\TestCase;

/** Notas avulsas: naturezas de operação, emissão pela Focus NFe, estoque e cancelamento. */
class FiscalNoteTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private string $product;

    private FiscalNoteService $notes;

    private array $address = ['nome' => 'Assistência Técnica Ltda', 'documento' => '11.222.333/0001-81', 'ie' => '123456', 'logradouro' => 'Rua A',
        'numero' => '10', 'bairro' => 'Centro', 'municipio' => 'Campinas', 'codigo_municipio' => '3509502', 'uf' => 'RJ', 'cep' => '13010-000'];

    protected function setUp(): void
    {
        parent::setUp();
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Loja', 'slug' => 'loja-'.substr($this->tenant, 0, 6), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('fiscal_config')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'cnpj' => '12.345.678/0001-23', 'nfe_provider' => 'focus_nfe',
            'nfe_api_key' => 'tok', 'ambiente' => 'homologacao', 'is_active' => true, 'endereco' => json_encode(['state' => 'SP'])]);
        $this->product = Schema::newId();
        DB::table('products')->insert(['id' => $this->product, 'tenant_id' => $this->tenant, 'name' => 'Furadeira', 'unit_price' => 300, 'cost_price' => 180,
            'stock_quantity' => 5, 'is_active' => true, 'ncm' => '8467.21.00', 'sku' => 'FUR1']);
        $this->notes = app(FiscalNoteService::class);
    }

    private function op(string $name): array
    {
        return collect($this->notes->operations($this->tenant))->firstWhere('name', $name);
    }

    public function test_naturezas_padrao_e_validacao_do_cfop(): void
    {
        $ops = $this->notes->operations($this->tenant);
        $this->assertCount(count(FiscalNoteService::DEFAULTS), $ops);
        $this->assertCount(count(FiscalNoteService::DEFAULTS), $this->notes->operations($this->tenant), 'não duplica na segunda leitura');

        try {
            $this->notes->saveOperation($this->tenant, ['name' => 'Errada', 'direction' => '1', 'cfop_internal' => '1949']);
            $this->fail('CFOP de entrada numa saída deveria ser recusado');
        } catch (InvalidArgumentException) {
        }
        $new = $this->notes->saveOperation($this->tenant, ['name' => 'Amostra grátis', 'direction' => '1', 'cfop_internal' => '5911', 'cfop_interstate' => '6911', 'stock' => 'out']);
        $this->assertSame('5911', $new['cfop_internal']);
    }

    public function test_remessa_para_conserto_emite_baixa_estoque_e_cancela_devolvendo(): void
    {
        $viewer = new Viewer;
        $op = $this->op('Remessa para conserto');
        $note = $this->notes->save($viewer, $this->tenant, ['operation_id' => $op['id'], 'recipient' => $this->address, 'info' => 'Garantia',
            'items' => [['product_id' => $this->product, 'quantity' => 2, 'unit_price' => 180]]]);
        $this->assertSame('draft', $note['status']);
        $this->assertSame(1, (int) $note['number']);
        $this->assertEquals(360, $note['total']);

        $sent = null;
        Http::fake(function (Request $r) use (&$sent) {
            if ($r->method() === 'POST') {
                $sent = $r->data();

                return Http::response(['status' => 'autorizado', 'chave_nfe' => str_repeat('3', 44), 'numero' => '77']);
            }
            if ($r->method() === 'DELETE') {
                return Http::response(['status' => 'cancelado']);
            }

            return Http::response(['status' => 'autorizado', 'chave_nfe' => str_repeat('3', 44)]);
        });
        $note = $this->notes->issue($viewer, $this->tenant, $note['id']);
        $this->assertSame('issued', $note['status']);
        $this->assertTrue($note['stock_moved']);
        $this->assertEquals(3, DB::table('products')->where('id', $this->product)->value('stock_quantity'));
        // Destinatário em outro estado: CFOP de fora do estado e natureza da remessa.
        $this->assertSame('6915', $sent['items'][0]['cfop']);
        $this->assertSame('REMESSA PARA CONSERTO', $sent['natureza_operacao']);
        $this->assertStringContainsString('Garantia', $sent['informacoes_adicionais_contribuinte']);

        // Emitir de novo não baixa outra vez.
        $this->notes->issue($viewer, $this->tenant, $note['id']);
        $this->assertEquals(3, DB::table('products')->where('id', $this->product)->value('stock_quantity'));

        // Aviso do provedor encontra a nota avulsa.
        $hook = app(FiscalService::class)->webhook($this->tenant, FiscalService::webhookSecret($this->tenant), ['chave' => str_repeat('3', 44)]);
        $this->assertTrue($hook['ok']);

        try {
            $this->notes->delete($this->tenant, $note['id']);
            $this->fail('nota emitida não pode ser apagada');
        } catch (InvalidArgumentException) {
        }
        $note = $this->notes->cancel($viewer, $this->tenant, $note['id'], 'Remessa emitida com quantidade errada');
        $this->assertSame('cancelled', $note['status']);
        $this->assertEquals(5, DB::table('products')->where('id', $this->product)->value('stock_quantity'));
        $this->assertSame(4, DB::table('stock_movements')->where('product_id', $this->product)->where('type', 'fiscal_note')->count() * 2);
    }

    public function test_devolucao_de_compra_puxa_dados_e_nao_baixa_estoque_de_novo(): void
    {
        $viewer = new Viewer;
        $key = str_repeat('5', 44);
        $returnId = Schema::newId();
        DB::table('supplier_returns')->insert(['id' => $returnId, 'tenant_id' => $this->tenant, 'number' => 1, 'supplier_name' => 'Distribuidora',
            'supplier_document' => '11222333000181', 'nf_key' => $key, 'nf_number' => '123', 'total' => 180, 'reason' => 'Defeito de fábrica',
            'items' => json_encode([['product_id' => $this->product, 'name' => 'Furadeira', 'quantity' => 1, 'unit_cost' => 180]])]);

        $note = $this->notes->fromSupplierReturn($viewer, $this->tenant, $returnId);
        $this->assertSame([$key], $note['refs']);
        $this->assertSame('Distribuidora', $note['recipient']['nome']);
        $this->assertStringContainsString('Defeito de fábrica', $note['info']);
        $this->assertSame($note['id'], $this->notes->fromSupplierReturn($viewer, $this->tenant, $returnId)['id'], 'não cria duas notas para a mesma devolução');

        $sent = null;
        Http::fake(function (Request $r) use (&$sent) {
            $sent = $r->data();

            return Http::response(['status' => 'autorizado', 'chave_nfe' => str_repeat('4', 44)]);
        });
        $this->notes->save($viewer, $this->tenant, ['id' => $note['id'], 'operation_id' => $note['operation_id'], 'supplier_return_id' => $returnId,
            'recipient' => ['nome' => 'Distribuidora'] + $this->address, 'refs' => [$key], 'items' => [['product_id' => $this->product, 'quantity' => 1, 'unit_price' => 180]]]);
        $note = $this->notes->issue($viewer, $this->tenant, $note['id']);
        $this->assertSame('issued', $note['status']);
        $this->assertSame('4', (string) $sent['finalidade_emissao']);
        $this->assertSame($key, $sent['notas_referenciadas'][0]['chave_nfe']);
        $this->assertEquals(5, DB::table('products')->where('id', $this->product)->value('stock_quantity'), 'a devolução já tinha baixado o estoque');
    }
}
