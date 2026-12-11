<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Channels;

use App\Data\Schema;
use App\Data\Store;
use App\Data\Viewer;
use App\Functions\WabaCosts;
use App\Jobs\ProcessChannelWebhook;
use App\Services\Broadcast\BroadcastService;
use App\Services\Channels\InboundMessageService;
use App\Services\Channels\MetaCosts;
use App\Services\Channels\WebhookResult;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Http\Request as HttpRequest;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

/** Custos do WhatsApp oficial (cobrança por mensagem da Meta) e janela de 24 h nos disparos. */
class WabaCostsTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private Viewer $admin;

    private array $channel;

    protected function setUp(): void
    {
        parent::setUp();
        config(['queue.default' => 'sync', 'app.url' => 'https://omniflow.test']);
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Empresa', 'slug' => 'empresa', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $this->admin = new Viewer;
        $this->admin->id = Schema::newId();
        $this->admin->tenantIds = [$this->tenant];
        $this->admin->adminTenantIds = [$this->tenant];
        DB::table('users')->insert(['id' => $this->admin->id, 'name' => 'Admin', 'email' => 'admin@empresa.test', 'password' => 'x']);
        DB::table('profiles')->insert(['id' => $this->admin->id, 'tenant_id' => $this->tenant, 'full_name' => 'Admin']);
        $this->channel = Store::system()->insert('channels', ['tenant_id' => $this->tenant, 'name' => 'Oficial', 'type' => 'waba', 'status' => 'active',
            'config' => ['phone_number_id' => 'PN1', 'access_token' => 'EAAG', 'business_account_id' => 'WABA1']]);
        $this->channel = Store::system()->find('channels', $this->channel['id']);
        Http::fake([
            'graph.facebook.com/*/messages' => fn () => Http::response(['messages' => [['id' => 'wamid.OUT'.rand()]]]),
            'graph.facebook.com/v27.0/WABA1*' => Http::response(['pricing_analytics' => ['data' => [['data_points' => [
                ['start' => 1, 'end' => 2, 'pricing_category' => 'MARKETING', 'volume' => 10, 'cost' => 0.62],
                ['start' => 1, 'end' => 2, 'pricing_category' => 'UTILITY', 'volume' => 5, 'cost' => 0.03],
            ]]]]]),
            '*' => Http::response(['ok' => true]),
        ]);
    }

    private function metaStatus(string $wamid, string $status, string $category, bool $billable = true): void
    {
        $r = new WebhookResult;
        $r->status($wamid, $status);
        $r->pricing($wamid, ['billable' => $billable, 'category' => $category, 'pricing_model' => 'PMP', 'type' => $billable ? 'regular' : 'free_customer_service']);
        ProcessChannelWebhook::apply($this->channel, $r, app(InboundMessageService::class));
    }

    private function contact(string $phone, ?int $wroteHoursAgo): array
    {
        $c = Store::system()->insert('contacts', ['tenant_id' => $this->tenant, 'name' => 'Cliente '.$phone, 'phone' => $phone]);
        if ($wroteHoursAgo !== null) {
            $t = Store::system()->insert('tickets', ['tenant_id' => $this->tenant, 'contact_id' => $c['id'], 'channel' => 'waba', 'channel_id' => $this->channel['id'], 'status' => 'open']);
            DB::table('messages')->insert(['id' => Schema::newId(), 'ticket_id' => $t['id'], 'contact_id' => $c['id'], 'content' => 'Oi', 'is_from_contact' => true, 'status' => 'received', 'created_at' => now()->utc()->subHours($wroteHoursAgo)]);
        }

        return $c;
    }

    private function template(string $name = 'promo', string $category = 'MARKETING'): void
    {
        DB::table('waba_templates')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'channel_id' => $this->channel['id'], 'template_id' => 'T1', 'template_name' => $name,
            'language' => 'pt_BR', 'category' => $category, 'status' => 'APPROVED', 'components' => json_encode([['type' => 'BODY', 'text' => 'Olá {{1}}, temos novidades']])]);
    }

    private function runAll(string $campaign): array
    {
        $service = app(BroadcastService::class);
        for ($i = 0; $i < 10 && DB::table('broadcast_campaigns')->where('id', $campaign)->value('status') === 'running'; $i++) {
            $service->run(1);
        }

        return $service->campaign($campaign);
    }

    private function fn(array $body): array
    {
        return app(WabaCosts::class)->handle(HttpRequest::create('/', 'POST', $body), $this->admin);
    }

    public function test_conta_cada_mensagem_uma_vez_e_estima_o_custo(): void
    {
        // A Meta repete o pricing em enviado, entregue e lido: conta só uma vez
        foreach (['sent', 'delivered', 'read'] as $st) {
            $this->metaStatus('wamid.M1', $st, 'marketing');
        }
        $this->metaStatus('wamid.U1', 'sent', 'utility');
        $this->metaStatus('wamid.S1', 'sent', 'service', false); // dentro da franquia: grátis

        $s = $this->fn(['action' => 'summary', 'channel_id' => $this->channel['id']])['summary'];

        $this->assertSame(3, $s['total_messages']);
        $this->assertSame(2, $s['total_billable']);
        $this->assertSame(1, $s['service_used']);
        $this->assertSame(999, $s['service_left']);
        $this->assertEqualsWithDelta(0.0625 + 0.0068, $s['estimated_cost'], 0.0001);
    }

    public function test_avisa_os_administradores_na_franquia_e_no_limite(): void
    {
        Mail::fake();
        $user = Schema::newId();
        DB::table('users')->insert(['id' => $user, 'name' => 'Dono', 'email' => 'dono@empresa.test', 'password' => 'x']);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $user, 'tenant_id' => $this->tenant, 'role' => 'tenant_admin']);
        $this->fn(['action' => 'save', 'channel_id' => $this->channel['id'], 'free_service_limit' => 5, 'monthly_budget' => 0.1]);

        for ($i = 1; $i <= 4; $i++) {
            $this->metaStatus("wamid.S{$i}", 'sent', 'service', false);
        }
        $this->assertSame(['service_80'], $this->fn(['action' => 'summary', 'channel_id' => $this->channel['id']])['summary']['alerts']);

        $this->metaStatus('wamid.S5', 'sent', 'service', false);
        $this->metaStatus('wamid.M1', 'sent', 'marketing');
        $this->metaStatus('wamid.M2', 'sent', 'marketing');
        $alerts = $this->fn(['action' => 'summary', 'channel_id' => $this->channel['id']])['summary']['alerts'];

        $this->assertContains('service_100', $alerts);
        $this->assertContains('budget_100', $alerts);
        // Cada aviso sai uma vez só
        $this->metaStatus('wamid.M3', 'sent', 'marketing');
        $this->assertSame($alerts, $this->fn(['action' => 'summary', 'channel_id' => $this->channel['id']])['summary']['alerts']);
    }

    public function test_busca_o_custo_real_na_meta(): void
    {
        $s = $this->fn(['action' => 'refresh', 'channel_id' => $this->channel['id']])['summary'];

        $this->assertEqualsWithDelta(0.65, $s['analytics']['total_cost'], 0.0001);
        $this->assertSame(15, $s['analytics']['volume']);
        $this->assertEqualsWithDelta(0.65, $s['spent'], 0.0001);
        Http::assertSent(fn (Request $r) => str_contains($r->url(), '/v27.0/WABA1') && str_contains(urldecode($r->url()), 'pricing_analytics.start('));
    }

    public function test_disparo_usa_texto_na_janela_e_modelo_fora(): void
    {
        $this->template();
        $a = $this->contact('5511900000001', 2);   // escreveu há 2 h
        $b = $this->contact('5511900000002', 30);  // há 30 h
        $c = $this->contact('5511900000003', null); // nunca escreveu

        $prev = $this->fn(['action' => 'estimate', 'channel_id' => $this->channel['id'], 'contact_ids' => [$a['id'], $b['id'], $c['id']], 'template_category' => 'MARKETING', 'has_text' => true])['estimate'];
        $this->assertSame(1, $prev['via_text']);
        $this->assertSame(2, $prev['via_template']);
        $this->assertEqualsWithDelta(0.13, $prev['estimated_cost'], 0.001);

        $campaign = app(BroadcastService::class)->create($this->admin, [
            'tenant_id' => $this->tenant, 'channel_id' => $this->channel['id'], 'message' => 'Oi {{primeiro_nome}}',
            'template_name' => 'promo', 'template_params' => ['{{1}}' => '{{primeiro_nome}}'], 'interval_seconds' => 1,
            'contact_ids' => [$a['id'], $b['id'], $c['id']],
        ]);
        $done = $this->runAll($campaign['id']);

        $this->assertSame('completed', $done['status']);
        $this->assertSame(3, (int) $done['sent_count']);
        $modes = DB::table('broadcast_recipients')->where('campaign_id', $campaign['id'])->pluck('send_mode', 'contact_id');
        $this->assertSame('text', $modes[$a['id']]);
        $this->assertSame('template', $modes[$b['id']]);
        $this->assertSame('template', $modes[$c['id']]);
        Http::assertSent(fn (Request $r) => str_contains($r->url(), '/messages') && ($r['type'] ?? '') === 'template'
            && $r['template']['name'] === 'promo' && $r['template']['components'][0]['parameters'][0]['text'] === 'Cliente');
    }

    public function test_sem_modelo_pula_quem_esta_fora_da_janela(): void
    {
        $a = $this->contact('5511900000001', 1);
        $b = $this->contact('5511900000002', 48);

        $campaign = app(BroadcastService::class)->create($this->admin, [
            'tenant_id' => $this->tenant, 'channel_id' => $this->channel['id'], 'message' => 'Novidades', 'interval_seconds' => 1,
            'contact_ids' => [$a['id'], $b['id']],
        ]);
        $done = $this->runAll($campaign['id']);

        $this->assertSame(1, (int) $done['sent_count']);
        $this->assertSame(1, (int) $done['failed_count']);
        $skipped = DB::table('broadcast_recipients')->where('campaign_id', $campaign['id'])->where('contact_id', $b['id'])->first();
        $this->assertSame('skipped', $skipped->status);
        $this->assertStringContainsString('24 h', $skipped->error_message);
    }

    public function test_limite_de_gastos_pausa_o_disparo_de_modelo(): void
    {
        $this->template();
        $this->fn(['action' => 'save', 'channel_id' => $this->channel['id'], 'monthly_budget' => 0.05, 'block_on_budget' => true]);
        $this->metaStatus('wamid.M1', 'sent', 'marketing'); // 0,0625 > 0,05
        $this->assertTrue(app(MetaCosts::class)->blocked($this->channel));

        $b = $this->contact('5511900000002', null);
        $campaign = app(BroadcastService::class)->create($this->admin, [
            'tenant_id' => $this->tenant, 'channel_id' => $this->channel['id'], 'template_name' => 'promo', 'template_params' => ['x'], 'interval_seconds' => 1,
            'contact_ids' => [$b['id']],
        ]);
        $done = $this->runAll($campaign['id']);

        $this->assertSame('paused', $done['status']);
        $this->assertStringContainsString('Limite de gastos', $done['last_error']);
        $this->assertSame(1, $done['pending_count']);
    }

    public function test_modelo_nao_aprovado_e_recusado(): void
    {
        DB::table('waba_templates')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'channel_id' => $this->channel['id'], 'template_id' => 'T2', 'template_name' => 'novo',
            'language' => 'pt_BR', 'category' => 'MARKETING', 'status' => 'PENDING', 'components' => '[]']);
        $c = $this->contact('5511900000009', null);

        $this->expectException(\InvalidArgumentException::class);
        app(BroadcastService::class)->create($this->admin, ['tenant_id' => $this->tenant, 'channel_id' => $this->channel['id'], 'template_name' => 'novo', 'contact_ids' => [$c['id']]]);
    }
}
