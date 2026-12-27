<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Marketing;

use App\Data\Schema;
use App\Data\Viewer;
use App\Functions\AdAccountsFunction;
use App\Functions\AdsReport;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/** Contas de anúncio (Meta Ads e Google Ads), sincronização do investimento e relatório com CPL e ROAS. */
class AdsReportTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private Viewer $admin;

    protected function setUp(): void
    {
        parent::setUp();
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Loja', 'slug' => 'loja', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $this->admin = new Viewer;
        $this->admin->id = Schema::newId();
        $this->admin->tenantIds = [$this->tenant];
        $this->admin->adminTenantIds = [$this->tenant];
    }

    private function accounts(array $input): array
    {
        return app(AdAccountsFunction::class)->handle(Request::create('/', 'POST', ['tenantId' => $this->tenant] + $input), $this->admin);
    }

    public function test_conecta_meta_e_google_guarda_token_criptografado_e_traz_investimento(): void
    {
        $today = now('UTC')->format('Y-m-d');
        Http::fake([
            'graph.facebook.com/*/act_123/insights*' => Http::response(['data' => [
                ['date_start' => $today, 'campaign_id' => 'C1', 'campaign_name' => 'Pizza', 'adset_id' => 'S1', 'adset_name' => 'Zona Sul', 'ad_id' => '120200002', 'ad_name' => 'Pizza em dobro', 'spend' => '50.00', 'impressions' => '1000', 'clicks' => '40'],
            ]]),
            'graph.facebook.com/*/act_123*' => Http::response(['name' => 'Loja Meta', 'currency' => 'BRL']),
            'oauth2.googleapis.com/token' => Http::response(['access_token' => 'ya29']),
            'googleads.googleapis.com/*/customers/1234567890/googleAds:search' => Http::response(['results' => [['customer' => ['currencyCode' => 'BRL']]]]),
            'googleads.googleapis.com/*/customers/1234567890/googleAds:searchStream' => Http::response([['results' => [
                ['segments' => ['date' => $today], 'campaign' => ['id' => '9', 'name' => 'Pesquisa'], 'adGroup' => ['id' => '8', 'name' => 'Grupo'], 'adGroupAd' => ['ad' => ['id' => '77', 'name' => 'Anúncio texto']],
                    'metrics' => ['costMicros' => '30000000', 'impressions' => '500', 'clicks' => '25']],
            ]]]),
        ]);

        $r = $this->accounts(['action' => 'save', 'account' => ['platform' => 'meta', 'external_id' => 'act_123', 'access_token' => 'EAAG-segredo']]);
        $this->assertSame('Loja Meta', $r['accounts'][0]['name']);
        $this->assertSame('active', $r['accounts'][0]['status']);
        $this->assertArrayNotHasKey('credentials', $r['accounts'][0]);
        $this->assertStringNotContainsString('EAAG-segredo', (string) DB::table('ad_accounts')->value('credentials'));

        $r = $this->accounts(['action' => 'save', 'account' => ['platform' => 'google', 'external_id' => '123-456-7890', 'developer_token' => 'dev', 'client_id' => 'cid', 'client_secret' => 'sec', 'refresh_token' => 'ref']]);
        $this->assertCount(2, $r['accounts']);
        Http::assertSent(fn ($req) => str_contains($req->url(), 'googleAds:searchStream') && $req->header('developer-token')[0] === 'dev' && $req->header('Authorization')[0] === 'Bearer ya29');
        $this->assertEquals([30.0, 50.0], DB::table('ad_spend')->orderBy('spend')->pluck('spend')->map(fn ($v) => (float) $v)->all());

        // atendimento e card vindos do anúncio do Meta (o anúncio manda só o id: campanha vem do investimento)
        $contact = Schema::newId();
        DB::table('contacts')->insert(['id' => $contact, 'tenant_id' => $this->tenant, 'name' => 'Bruno', 'created_at' => now()]);
        $origin = json_encode(['type' => 'ad', 'platform' => 'meta', 'source' => 'instagram', 'ad_id' => '120200002', 'ad' => 'Pizza em dobro']);
        foreach ([1, 2] as $i) {
            DB::table('tickets')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'contact_id' => $contact, 'channel' => 'whatsapp', 'status' => 'open', 'origin' => $origin, 'created_at' => now()]);
        }
        DB::table('tickets')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'contact_id' => $contact, 'channel' => 'whatsapp', 'status' => 'open', 'created_at' => now()]);
        $column = Schema::newId();
        DB::table('crm_columns')->insert(['id' => $column, 'tenant_id' => $this->tenant, 'name' => 'Novo', 'position' => 0, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('crm_leads')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'column_id' => $column, 'name' => 'Bruno', 'status' => 'won', 'value' => 200, 'origin' => $origin, 'created_at' => now()]);

        $rep = app(AdsReport::class)->handle(Request::create('/', 'POST', ['tenantId' => $this->tenant, 'days' => 7, 'tz' => 'UTC']), $this->admin);
        $this->assertSame(3, $rep['tickets_total']);
        $this->assertSame(2, $rep['tickets_with_origin']);
        $meta = collect($rep['campaigns'])->firstWhere('platform', 'meta');
        $this->assertSame(['Pizza', 2, 1, 1, 200.0, 50.0, 25.0, 50.0, 4.0], [$meta['campaign'], $meta['tickets'], $meta['leads'], $meta['won'], $meta['revenue'], $meta['spend'], $meta['cost_per_ticket'], $meta['cpl'], $meta['roas']]);
        $google = collect($rep['campaigns'])->firstWhere('platform', 'google');
        $this->assertSame(['Pesquisa', 0, 30.0, 0.0], [$google['campaign'], $google['tickets'], $google['spend'], $google['roas']]);
        $this->assertEquals(80.0, $rep['totals']['spend']);
        $this->assertSame(2.5, $rep['totals']['roas']);

        // filtro por plataforma
        $rep = app(AdsReport::class)->handle(Request::create('/', 'POST', ['tenantId' => $this->tenant, 'platform' => 'google', 'tz' => 'UTC']), $this->admin);
        $this->assertSame(['google'], array_column($rep['campaigns'], 'platform'));
    }

    public function test_token_recusado_marca_erro_sem_expor_o_token_e_so_admin_acessa(): void
    {
        Http::fake(['graph.facebook.com/*' => Http::response(['error' => ['message' => 'Invalid OAuth access token.']], 400)]);
        try {
            $this->accounts(['action' => 'save', 'account' => ['platform' => 'meta', 'external_id' => '999', 'access_token' => 'ruim']]);
            $this->fail('deveria recusar');
        } catch (\App\Functions\FunctionException $e) {
            $this->assertStringContainsString('Invalid OAuth access token', $e->getMessage());
            $this->assertStringNotContainsString('ruim', $e->getMessage());
        }
        $this->assertSame(0, DB::table('ad_accounts')->count());

        $agent = new Viewer;
        $agent->id = Schema::newId();
        $agent->tenantIds = [$this->tenant];
        $this->expectException(\Throwable::class);
        app(AdsReport::class)->handle(Request::create('/', 'POST', ['tenantId' => $this->tenant]), $agent);
    }
}
