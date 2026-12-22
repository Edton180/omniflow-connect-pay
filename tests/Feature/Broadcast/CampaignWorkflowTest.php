<?php

namespace Tests\Feature\Broadcast;

use App\Data\Schema;
use App\Data\Store;
use App\Data\Viewer;
use App\Functions\Broadcast;
use App\Functions\FunctionException;
use App\Services\Broadcast\BroadcastService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Fase 6 dos disparos: permissões, aprovação, rascunho, dias e horários, prazo, planilha e funil. */
class CampaignWorkflowTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private string $channel;

    private Viewer $admin;

    private Viewer $agent;

    protected function setUp(): void
    {
        parent::setUp();
        config(['app.business_timezone' => 'America/Sao_Paulo']);
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Empresa', 'slug' => 'empresa', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $this->admin = $this->user('Gestora', true);
        $this->agent = $this->user('Atendente', false);
        $this->channel = Schema::newId();
        DB::table('channels')->insert(['id' => $this->channel, 'tenant_id' => $this->tenant, 'name' => 'Site', 'type' => 'webchat', 'status' => 'active', 'created_at' => now(), 'updated_at' => now()]);
    }

    private function user(string $name, bool $admin): Viewer
    {
        $v = new Viewer(Schema::newId());
        $v->tenantIds = [$this->tenant];
        $v->adminTenantIds = $admin ? [$this->tenant] : [];
        DB::table('users')->insert(['id' => $v->id, 'name' => $name, 'email' => strtolower($name).'@empresa.test', 'password' => 'x']);
        DB::table('profiles')->insert(['id' => $v->id, 'tenant_id' => $this->tenant, 'full_name' => $name]);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $v->id, 'tenant_id' => $this->tenant, 'role' => $admin ? 'tenant_admin' : 'agent', 'created_at' => now()]);

        return $v;
    }

    private function contact(string $name, string $phone): string
    {
        return Store::system()->insert('contacts', ['tenant_id' => $this->tenant, 'name' => $name, 'phone' => $phone])['id'];
    }

    private function fn(Viewer $viewer, array $body): array
    {
        return app(Broadcast::class)->handle(Request::create('/', 'POST', $body), $viewer);
    }

    private function create(Viewer $viewer, array $extra = []): array
    {
        return app(BroadcastService::class)->create($viewer, ['tenant_id' => $this->tenant, 'channel_id' => $this->channel, 'message' => 'Oi {{nome}}',
            'contact_ids' => [$this->contact('Ana', '5511988887777')]] + $extra);
    }

    public function test_criador_precisa_de_aprovacao_e_so_gestor_aprova(): void
    {
        // Sem permissão: não cria
        try {
            $this->create($this->agent);
            $this->fail('Atendente sem acesso criou campanha');
        } catch (\InvalidArgumentException $e) {
            $this->assertStringContainsString('não tem acesso', $e->getMessage());
        }

        $this->fn($this->admin, ['action' => 'permissions', 'tenant_id' => $this->tenant, 'approval' => true, 'users' => [['id' => $this->agent->id, 'level' => 'creator']]]);
        $this->assertSame('creator', $this->fn($this->agent, ['action' => 'access', 'tenant_id' => $this->tenant])['level']);

        $c = $this->create($this->agent);
        $this->assertSame('pending_approval', $c['status']);
        $this->assertSame(0, app(BroadcastService::class)->run(1));

        try {
            $this->fn($this->agent, ['action' => 'approve', 'id' => $c['id']]);
            $this->fail('Criador aprovou a própria campanha');
        } catch (FunctionException $e) {
            $this->assertStringContainsString('gestão completa', $e->getMessage());
        }
        $approved = $this->fn($this->admin, ['action' => 'approve', 'id' => $c['id']])['campaign'];
        $this->assertSame('running', $approved['status']);
        $this->assertSame($this->admin->id, $approved['approved_by']);

        // Criador só mexe no que criou
        $mine = $this->create($this->admin, ['save_as' => 'draft']);
        $this->expectException(FunctionException::class);
        $this->fn($this->agent, ['action' => 'cancel', 'id' => $mine['id']]);
    }

    public function test_recusa_cancela_os_envios_e_permite_arquivar(): void
    {
        DB::table('tenants')->where('id', $this->tenant)->update(['broadcast_approval' => true]);
        DB::table('profiles')->where('id', $this->agent->id)->update(['campaign_access' => 'creator']);
        $c = $this->create($this->agent);
        $rejected = $this->fn($this->admin, ['action' => 'reject', 'id' => $c['id'], 'note' => 'Texto fora do padrão'])['campaign'];
        $this->assertSame('rejected', $rejected['status']);
        $this->assertSame('Texto fora do padrão', $rejected['review_note']);
        $this->assertSame(0, DB::table('broadcast_recipients')->where('campaign_id', $c['id'])->where('status', 'pending')->count());

        $this->assertNotNull($this->fn($this->agent, ['action' => 'archive', 'id' => $c['id']])['campaign']['archived_at']);
        $this->assertNull($this->fn($this->agent, ['action' => 'unarchive', 'id' => $c['id']])['campaign']['archived_at']);

        $running = $this->create($this->admin);
        $this->expectException(FunctionException::class);
        $this->fn($this->admin, ['action' => 'archive', 'id' => $running['id']]);
    }

    public function test_rascunho_e_disparado_depois(): void
    {
        $c = $this->create($this->admin, ['save_as' => 'draft']);
        $this->assertSame('draft', $c['status']);
        $this->assertSame(0, app(BroadcastService::class)->run(1));
        $this->assertSame('running', $this->fn($this->admin, ['action' => 'launch', 'id' => $c['id']])['campaign']['status']);
        $this->assertSame(1, app(BroadcastService::class)->run(5));
        app(BroadcastService::class)->step($c['id']); // a fila vazia encerra a campanha (se o run ainda não encerrou)
        $this->assertSame('completed', DB::table('broadcast_campaigns')->where('id', $c['id'])->value('status'));
    }

    public function test_espera_o_dia_e_o_horario_e_respeita_o_prazo(): void
    {
        // Quarta-feira, 10h em São Paulo
        Carbon::setTestNow(Carbon::parse('2026-12-23 10:00', 'America/Sao_Paulo'));
        $svc = app(BroadcastService::class);
        $c = $this->create($this->admin, ['send_days' => [1, 2], 'send_from' => '08:00', 'send_until' => '18:00', 'ends_at' => '2026-12-30 18:00']);
        $this->assertSame(['state' => 'stopped', 'wait' => 0], $svc->step($c['id']));
        $this->assertSame('waiting_window', DB::table('broadcast_campaigns')->where('id', $c['id'])->value('status'));
        $this->assertSame([], $svc->active());

        // Segunda às 7h ainda não; às 8h volta a enviar
        Carbon::setTestNow(Carbon::parse('2026-12-28 07:00', 'America/Sao_Paulo'));
        $this->assertSame([], $svc->active());
        Carbon::setTestNow(Carbon::parse('2026-12-28 08:00', 'America/Sao_Paulo'));
        $this->assertSame($c['id'], $svc->active()[0]['id'] ?? null);

        // Pausada e retomada depois do prazo: termina sem enviar
        $svc->setStatus($c['id'], 'pause');
        Carbon::setTestNow(Carbon::parse('2026-12-31 09:00', 'America/Sao_Paulo'));
        $svc->setStatus($c['id'], 'resume');
        $this->assertSame('done', $svc->step($c['id'])['state']);
        $this->assertSame('completed', DB::table('broadcast_campaigns')->where('id', $c['id'])->value('status'));
        $this->assertSame('expired', DB::table('broadcast_recipients')->where('campaign_id', $c['id'])->value('status'));

        try {
            $this->create($this->admin, ['send_from' => '18:00', 'send_until' => '08:00']);
            $this->fail('Aceitou horário invertido');
        } catch (\InvalidArgumentException $e) {
            $this->assertStringContainsString('horário final', $e->getMessage());
        }
        Carbon::setTestNow();
    }

    public function test_planilha_acha_contatos_cria_novos_e_guarda_variaveis(): void
    {
        $ana = $this->contact('Ana', '(11) 98888-7777');
        $out = $this->contact('Sai', '5511977776666');
        DB::table('contacts')->where('id', $out)->update(['marketing_opt_out' => true]);

        $c = app(BroadcastService::class)->create($this->admin, ['tenant_id' => $this->tenant, 'channel_id' => $this->channel, 'message' => 'Pedido {{numero_do_pedido}}', 'save_as' => 'draft', 'rows' => [
            ['phone' => '5511988887777', 'name' => 'Ana Paula', 'vars' => ['Número do pedido' => '123']],
            ['phone' => '21 3333-4444', 'name' => 'Bruno', 'vars' => ['Número do pedido' => '456']],
            ['phone' => '11977776666', 'vars' => ['Número do pedido' => '789']],
            ['phone' => '12', 'name' => 'inválido'],
        ]]);
        $this->assertSame(2, $c['total_contacts']);
        $this->assertSame('sheet', $c['source']);
        $bruno = DB::table('contacts')->where('tenant_id', $this->tenant)->where('name', 'Bruno')->first();
        $this->assertSame('552133334444', $bruno->phone);
        $vars = DB::table('broadcast_recipients')->where('campaign_id', $c['id'])->pluck('variables', 'contact_id')->map(fn ($v) => json_decode($v, true));
        $this->assertSame(['numero_do_pedido' => '123'], $vars[$ana]);
        $this->assertSame(['numero_do_pedido' => '456'], $vars[$bruno->id]);
        $this->assertSame('Pedido 456 para Bruno', BroadcastService::personalize('Pedido {{numero_do_pedido}} para {{nome}}', ['name' => 'Bruno'], $vars[$bruno->id]));
    }

    public function test_funil_conta_entregues_lidas_e_respostas(): void
    {
        $svc = app(BroadcastService::class);
        $c = $this->create($this->admin);
        $svc->run(5);
        $r = DB::table('broadcast_recipients')->where('campaign_id', $c['id'])->first();
        DB::table('broadcast_recipients')->where('id', $r->id)->update(['waba_message_id' => 'wamid.X']);

        BroadcastService::receipts(['wamid.X' => 'delivered']);
        BroadcastService::receipts(['wamid.X' => 'read', 'outra' => 'read']);
        BroadcastService::receipts(['wamid.X' => 'read']); // recibo repetido não conta de novo
        BroadcastService::replied($r->contact_id);

        $report = $this->fn($this->admin, ['action' => 'report', 'id' => $c['id']]);
        $this->assertSame(['total' => 1, 'sent' => 1, 'delivered' => 1, 'read' => 1, 'replied' => 1], array_intersect_key($report['funnel'], array_flip(['total', 'sent', 'delivered', 'read', 'replied'])));
        $this->assertSame('Ana', $report['recipients'][0]['name']);
        $campaign = DB::table('broadcast_campaigns')->where('id', $c['id'])->first();
        $this->assertSame([1, 1], [(int) $campaign->delivered_count, (int) $campaign->read_count]);
        $this->assertCount(1, $this->fn($this->admin, ['action' => 'report', 'id' => $c['id'], 'status' => 'replied', 'search' => 'An'])['recipients']);
        $this->assertCount(0, $this->fn($this->admin, ['action' => 'report', 'id' => $c['id'], 'status' => 'failed'])['recipients']);
        $this->assertCount(1, $this->fn($this->admin, ['action' => 'export', 'id' => $c['id']])['rows']);
    }

    public function test_atendente_nao_se_promove_e_administrador_nao_perde_acesso(): void
    {
        Store::as($this->agent)->update('profiles', $this->agent->id, ['campaign_access' => 'full', 'full_name' => 'Atendente 2']);
        $this->assertNull(DB::table('profiles')->where('id', $this->agent->id)->value('campaign_access'));

        $this->expectException(FunctionException::class);
        $this->fn($this->agent, ['action' => 'permissions', 'tenant_id' => $this->tenant]);
    }

    public function test_administrador_sempre_tem_gestao_completa(): void
    {
        $res = $this->fn($this->admin, ['action' => 'permissions', 'tenant_id' => $this->tenant, 'users' => [['id' => $this->admin->id, 'level' => 'none']]]);
        $me = collect($res['users'])->firstWhere('id', $this->admin->id);
        $this->assertSame(['admin' => true, 'level' => 'full'], ['admin' => $me['admin'], 'level' => $me['level']]);
    }
}
