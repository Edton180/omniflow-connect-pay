<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Pdv;

use App\Data\Schema;
use App\Services\Fiscal\AccountantService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;
use ZipArchive;

/** Espaço do contador: link só de leitura e pacote do mês com XMLs e planilhas. */
class AccountantTest extends TestCase
{
    use RefreshDatabase;

    public function test_link_do_contador_baixa_o_pacote_do_mes_e_pode_ser_revogado(): void
    {
        $tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $tenant, 'name' => 'Loja Azul', 'slug' => 'azul-'.substr($tenant, 0, 6), 'created_at' => now(), 'updated_at' => now()]);
        $month = now('America/Sao_Paulo')->format('Y-m');
        $key = str_repeat('3', 44);
        DB::table('service_orders')->insert(['id' => Schema::newId(), 'tenant_id' => $tenant, 'title' => 'Venda', 'order_number' => 7, 'status' => 'completed',
            'total_value' => 50, 'created_at' => now()->utc(),
            'fiscal_data' => json_encode(['status' => 'autorizado', 'modelo' => 'nfce', 'numero' => '15', 'serie' => '1', 'chave' => $key, 'xml_url' => 'https://api.exemplo.com.br/xml/15.xml'])]);
        DB::table('service_orders')->insert(['id' => Schema::newId(), 'tenant_id' => $tenant, 'title' => 'Venda', 'order_number' => 8, 'status' => 'completed',
            'total_value' => 20, 'created_at' => now()->utc(), 'fiscal_data' => json_encode(['status' => 'erro_autorizacao', 'modelo' => 'nfce'])]);
        Http::fake(['api.exemplo.com.br/*' => Http::response('<nfeProc>ok</nfeProc>')]);

        $svc = app(AccountantService::class);
        $link = $svc->createLink($tenant, null, ['name' => 'Escritório Contábil', 'email' => 'contador@exemplo.com', 'days' => 30]);
        $token = substr($link['url'], strrpos($link['url'], '/') + 1);
        $this->assertSame(48, strlen($token));
        $this->assertFalse(DB::table('accountant_links')->where('token_hash', $token)->exists(), 'guarda só o hash');

        $page = $this->getJson('/api/contador/'.$token)->assertOk()->json();
        $this->assertSame('Loja Azul', $page['company']);
        $this->assertSame(1, $page['months'][0]['notes'], 'só a nota autorizada conta');

        $res = $this->get('/api/contador/'.$token.'/pacote/'.$month)->assertOk();
        $zip = new ZipArchive;
        $zip->open($res->baseResponse->getFile()->getPathname());
        $this->assertSame('<nfeProc>ok</nfeProc>', $zip->getFromName('nfce/autorizadas/'.$key.'.xml'));
        $this->assertStringContainsString($key, (string) $zip->getFromName('notas.csv'));
        $this->assertNotFalse($zip->getFromName('resumo.csv'));
        $zip->close();
        $this->assertSame(1, (int) DB::table('accountant_links')->value('downloads'));

        $svc->revokeLink($tenant, $link['id']);
        $this->getJson('/api/contador/'.$token)->assertNotFound();
        $this->getJson('/api/contador/'.str_repeat('a', 48))->assertNotFound();
    }
}
