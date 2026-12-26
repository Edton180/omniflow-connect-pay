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

/** Filial com CNPJ próprio: a nota da loja sai com o CNPJ e o token dela; as outras lojas usam a matriz. */
class FiscalBranchTest extends TestCase
{
    use RefreshDatabase;

    public function test_loja_com_cnpj_proprio_emite_como_filial(): void
    {
        $tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $tenant, 'name' => 'Loja', 'slug' => 'loja-'.substr($tenant, 0, 6), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('fiscal_config')->insert(['id' => Schema::newId(), 'tenant_id' => $tenant, 'cnpj' => '12.345.678/0001-23', 'nfe_provider' => 'focus_nfe',
            'nfe_api_key' => 'tok-matriz', 'ambiente' => 'homologacao', 'is_active' => true, 'endereco' => json_encode(['state' => 'SP'])]);
        [$matriz, $filial] = [Schema::newId(), Schema::newId()];
        DB::table('stores')->insert([['id' => $matriz, 'tenant_id' => $tenant, 'name' => 'Centro', 'is_active' => true], ['id' => $filial, 'tenant_id' => $tenant, 'name' => 'Rio', 'is_active' => true]]);
        $product = Schema::newId();
        DB::table('products')->insert(['id' => $product, 'tenant_id' => $tenant, 'name' => 'Peça', 'unit_price' => 10, 'stock_quantity' => 5, 'is_active' => true, 'ncm' => '84672100']);

        $fiscal = app(FiscalService::class);
        try {
            $fiscal->saveBranch($tenant, $filial, ['cnpj' => '123']);
            $this->fail('CNPJ curto deveria ser recusado');
        } catch (InvalidArgumentException) {
        }
        $branch = $fiscal->saveBranch($tenant, $filial, ['cnpj' => '12.345.678/0002-04', 'inscricao_estadual' => '999', 'nfe_api_key' => 'tok-filial',
            'endereco' => ['street' => 'Rua B', 'number' => '1', 'neighborhood' => 'Centro', 'city' => 'Rio de Janeiro', 'state' => 'RJ', 'zip_code' => '20000-000']]);
        $this->assertSame('12345678000204', $branch['branch']['cnpj']);
        $this->assertArrayNotHasKey('nfe_api_key', $branch['branch'], 'token não volta para a tela');
        $this->assertTrue($branch['branch']['has_own_token']);
        $this->assertNull(collect($fiscal->branches($tenant))->firstWhere('store_id', $matriz)['branch']);

        // Sem loja ou loja sem CNPJ próprio: matriz. Com a filial: dados e token dela, o resto da matriz.
        $this->assertSame('12.345.678/0001-23', $fiscal->config($tenant, $matriz)->cnpj);
        $c = $fiscal->config($tenant, $filial);
        $this->assertSame(['12345678000204', 'tok-filial', 'focus_nfe', 'homologacao'], [$c->cnpj, $c->nfe_api_key, $c->nfe_provider, $c->ambiente]);

        $sent = [];
        Http::fake(function (Request $r) use (&$sent) {
            $sent[] = [$r->data()['cnpj_emitente'] ?? null, $r->header('Authorization')[0] ?? ''];

            return Http::response(['status' => 'autorizado', 'chave_nfe' => str_repeat('3', 44)]);
        });
        $notes = app(FiscalNoteService::class);
        $op = collect($notes->operations($tenant))->firstWhere('name', 'Outra saída');
        $to = ['nome' => 'Cliente', 'documento' => '11222333000181', 'logradouro' => 'Rua', 'numero' => '1', 'bairro' => 'B', 'municipio' => 'Rio', 'codigo_municipio' => '3304557', 'uf' => 'RJ', 'cep' => '20000000'];
        foreach ([$filial, $matriz] as $store) {
            $n = $notes->save(new Viewer, $tenant, ['operation_id' => $op['id'], 'store_id' => $store, 'recipient' => $to, 'items' => [['product_id' => $product, 'quantity' => 1, 'unit_price' => 10]]]);
            $notes->issue(new Viewer, $tenant, $n['id']);
        }
        $this->assertSame('12345678000204', $sent[0][0]);
        $this->assertSame('Basic '.base64_encode('tok-filial:'), $sent[0][1]);
        $this->assertSame('12345678000123', $sent[1][0]);

        // Desligada, a loja volta a emitir pela matriz.
        $fiscal->saveBranch($tenant, $filial, ['cnpj' => '12345678000204', 'is_active' => false] + ['endereco' => ['street' => 'Rua B', 'number' => '1', 'neighborhood' => 'C', 'city' => 'Rio', 'state' => 'RJ', 'zip_code' => '1']]);
        $this->assertSame('12.345.678/0001-23', $fiscal->config($tenant, $filial)->cnpj);
    }
}
