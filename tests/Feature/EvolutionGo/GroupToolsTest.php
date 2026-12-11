<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\EvolutionGo;

use App\Data\Schema;
use App\Data\Store;
use App\Data\Viewer;
use App\Functions\ChannelManage;
use App\Functions\ContactPhotosRefresh;
use App\Functions\GroupMembersImport;
use App\Services\Broadcast\BroadcastService;
use App\Services\EvolutionGo\EvolutionGoProvisioner;
use App\Services\WhatsappBob\WhatsappBobProvisioner;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** Extrator de membros, adição em grupo e tarefas em massa feitos pela própria API BOB. */
class GroupToolsTest extends EvolutionGoTestCase
{
    private array $channel;

    private Viewer $admin;

    protected function setUp(): void
    {
        parent::setUp();
        // As ferramentas são da API WhatsApp BOB (canal whatsapp_bob)
        config([
            'evolution-go.enabled' => false,
            'whatsapp-bob.enabled' => true,
            'whatsapp-bob.url' => self::URL,
            'whatsapp-bob.api_key' => self::KEY,
            'whatsapp-bob.webhook_base_url' => '',
        ]);
        $this->fakeApi(loggedIn: true);
        $this->tenant();
        app(WhatsappBobProvisioner::class)->run();
        $this->channel = Store::system()->first('channels', ['type' => 'whatsapp_bob']);
        $this->admin = new Viewer;
        $this->admin->id = Schema::newId();
        $this->admin->tenantIds = [$this->channel['tenant_id']];
        $this->admin->adminTenantIds = [$this->channel['tenant_id']];
        DB::table('users')->insert(['id' => $this->admin->id, 'name' => 'Admin', 'email' => $this->admin->id.'@t.dev', 'password' => 'x']);
        DB::table('profiles')->insert(['id' => $this->admin->id, 'tenant_id' => $this->channel['tenant_id'], 'full_name' => 'Admin']);
    }

    private function agent(): Viewer
    {
        $v = new Viewer;
        $v->id = Schema::newId();
        $v->tenantIds = [$this->channel['tenant_id']];

        return $v;
    }

    private function manage(string $action, array $args = [], ?Viewer $as = null): array
    {
        return app(ChannelManage::class)->handle(Request::create('/', 'POST', ['action' => $action, 'channelId' => $this->channel['id'], 'args' => $args]), $as ?? $this->admin);
    }

    public function test_salva_membros_dos_grupos_como_contatos_sem_duplicar(): void
    {
        $ana = Store::system()->insert('contacts', ['tenant_id' => $this->channel['tenant_id'], 'name' => '5511999990000', 'phone' => '5511999990000']);

        $res = app(GroupMembersImport::class)->handle(Request::create('/', 'POST', [
            'channel_id' => $this->channel['id'], 'groups' => ['120363000@g.us'], 'tag' => 'Grupo Equipe',
        ]), $this->admin);

        $this->assertSame(2, $res['total']);
        $this->assertSame(1, $res['created']);
        $this->assertSame(1, $res['updated']);
        $this->assertSame(1, $res['hidden']);
        $this->assertContains($ana['id'], $res['contact_ids']);
        $this->assertSame(['5511977776666', '5511999990000'], $res['phones']);
        $this->assertSame(1, DB::table('contacts')->where('phone', '5511999990000')->count());
        $carla = Store::system()->first('contacts', ['phone' => '5511977776666']);
        $this->assertSame('Carla', $carla['name']);
        $this->assertSame(['Grupo Equipe'], $carla['tags']);
        $this->assertSame(['Equipe'], $carla['metadata']['groups']);
        $this->assertSame('Ana', Store::system()->find('contacts', $ana['id'])['name']);

        $call = collect($this->calls)->firstWhere(0, '/tools/group/members');
        $this->assertSame(['120363000@g.us'], $call[1]['groups']);
        $this->assertDatabaseHas('audit_logs', ['action' => 'contacts.group_import']);
    }

    public function test_atendente_nao_extrai_membros(): void
    {
        $this->expectExceptionMessage('Apenas administradores');
        app(GroupMembersImport::class)->handle(Request::create('/', 'POST', ['channel_id' => $this->channel['id']]), $this->agent());
    }

    public function test_atendente_nao_extrai_pela_gestao_do_canal(): void
    {
        $this->expectExceptionMessage('Apenas administradores');
        $this->manage('group_members', [], $this->agent());
    }

    public function test_tarefas_em_massa_vao_para_a_api_bob(): void
    {
        $caps = $this->manage('capabilities')['actions'];
        foreach (['group_members', 'group_add', 'number_filter', 'invite_check', 'bulk_start', 'bulk_list', 'bulk_job', 'bulk_control'] as $a) {
            $this->assertContains($a, $caps);
        }

        $job = $this->manage('bulk_start', ['kind' => 'group_add', 'group_id' => '120363000@g.us', 'numbers' => ['+55 11 98888-7777', '5511977776666'],
            'interval_seconds' => 20, 'invite_fallback' => true, 'label' => 'Clientes'])['result'];
        $this->assertSame('abc123', $job['id']);
        $byPath = array_column($this->calls, 1, 0);
        $this->assertSame(['groupJid' => '120363000@g.us', 'numbers' => ['5511988887777', '5511977776666'], 'intervalSeconds' => 20,
            'inviteFallback' => true, 'inviteText' => '', 'label' => 'Clientes'], $byPath['/bulk/group/add']);

        $this->manage('bulk_start', ['kind' => 'send', 'numbers' => ['5511988887777'], 'text' => 'Oi {{numero}}']);
        $this->assertSame('Oi {{numero}}', array_column($this->calls, 1, 0)['/bulk/send']['text']);

        $this->assertSame('paused', $this->manage('bulk_control', ['job_id' => 'abc123', 'op' => 'pause'])['result']['status']);
        $this->assertContains('/bulk/abc123/pause', array_column($this->calls, 0));
        $this->assertDatabaseHas('audit_logs', ['action' => 'channel.bulk_start']);
    }

    public function test_cria_grupo_com_as_regras_do_whatsapp(): void
    {
        $this->assertContains('group_rules', $this->manage('capabilities')['actions']);

        $this->manage('group_create', ['name' => 'VIP', 'phones' => ['5511988887777'],
            'rules' => ['announce' => true, 'admins_add' => true, 'admins_share_history' => false, 'approval' => true]]);
        $body = array_column($this->calls, 1, 0)['/group/create'];
        $this->assertSame('VIP', $body['groupName']);
        $this->assertTrue($body['announce']);
        $this->assertTrue($body['approval']);
        $this->assertSame('admin_add', $body['memberAddMode']);
        $this->assertSame('all_member_share', $body['shareHistoryMode']);
        $this->assertArrayNotHasKey('locked', $body);
    }

    public function test_tarefa_recusa_tipo_e_acao_invalidos(): void
    {
        try {
            $this->manage('bulk_start', ['kind' => 'xyz', 'numbers' => ['1']]);
            $this->fail('tipo inválido deveria ser recusado');
        } catch (\Throwable $e) {
            $this->assertStringContainsString('Tipo de tarefa inválido', $e->getMessage());
        }
        $this->expectExceptionMessage('pause, resume ou cancel');
        $this->manage('bulk_control', ['job_id' => 'abc123', 'op' => 'apagar']);
    }

    public function test_campanha_de_adicionar_ao_grupo_usa_a_rota_nativa(): void
    {
        $tenant = $this->channel['tenant_id'];
        $ok = Store::system()->insert('contacts', ['tenant_id' => $tenant, 'name' => 'Ana', 'phone' => '5511999990000']);
        $no = Store::system()->insert('contacts', ['tenant_id' => $tenant, 'name' => 'Bruno', 'phone' => '5511933334444']);

        $svc = app(BroadcastService::class);
        $campaign = $svc->createGroupAdd($this->admin, ['tenant_id' => $tenant, 'channel_id' => $this->channel['id'], 'group_id' => '120363000@g.us',
            'group_name' => 'Equipe', 'contact_ids' => [$ok['id'], $no['id']], 'interval_seconds' => 10, 'invite_fallback' => true]);
        DB::table('broadcast_campaigns')->where('id', $campaign['id'])->update(['interval_seconds' => 0]);
        $this->artisan('broadcasts:run')->assertSuccessful();

        $adds = collect($this->calls)->where(0, '/tools/group/add')->values();
        $this->assertCount(2, $adds);
        $this->assertTrue($adds[0][1]['inviteFallback']);
        $this->assertStringContainsString('Equipe', $adds[0][1]['inviteText']);
        $this->assertNotContains('/group/participant', array_column($this->calls, 0));

        $rows = DB::table('broadcast_recipients')->where('campaign_id', $campaign['id'])->get()->keyBy('contact_id');
        $this->assertSame('sent', $rows[$ok['id']]->status);
        $this->assertSame('added', $rows[$ok['id']]->send_mode);
        $this->assertSame('failed', $rows[$no['id']]->status);
        $this->assertStringContainsString('não aceita ser adicionada', $rows[$no['id']]->error_message);
    }

    public function test_busca_a_foto_de_quem_ainda_nao_mandou_mensagem(): void
    {
        $tenant = $this->channel['tenant_id'];
        $sem = Store::system()->insert('contacts', ['tenant_id' => $tenant, 'name' => 'Importado', 'phone' => '5511977776666']);
        $com = Store::system()->insert('contacts', ['tenant_id' => $tenant, 'name' => 'Com foto', 'phone' => '5511966665555', 'avatar_url' => 'https://omniflow.test/files/a.jpg']);

        $res = app(ContactPhotosRefresh::class)->handle(Request::create('/', 'POST', ['tenant_id' => $tenant]), $this->agent());

        $this->assertSame(1, $res['queued']);
        $this->assertStringStartsWith('https://omniflow.test/files/avatars/contatos/', (string) Store::system()->find('contacts', $sem['id'])['avatar_url']);
        $this->assertSame('https://omniflow.test/files/a.jpg', Store::system()->find('contacts', $com['id'])['avatar_url']);
        $this->assertSame('5511977776666', collect($this->calls)->firstWhere(0, '/user/avatar')[1]['number']);
    }

    public function test_evolution_go_nao_oferece_as_ferramentas_da_bob(): void
    {
        config(['evolution-go.enabled' => true]);
        app(EvolutionGoProvisioner::class)->run();
        $evo = Store::system()->first('channels', ['type' => 'evolution_go']);
        $this->assertNotNull($evo);
        $caps = app(ChannelManage::class)->handle(Request::create('/', 'POST', ['action' => 'capabilities', 'channelId' => $evo['id']]), $this->admin)['actions'];
        $this->assertContains('group_participants', $caps);
        $this->assertNotContains('bulk_start', $caps);
        $this->assertNotContains('group_members', $caps);
    }

    public function test_atendente_nao_ve_o_relatorio_das_tarefas(): void
    {
        $this->expectExceptionMessage('Apenas administradores');
        $this->manage('bulk_job', ['job_id' => 'abc123'], $this->agent());
    }
}
