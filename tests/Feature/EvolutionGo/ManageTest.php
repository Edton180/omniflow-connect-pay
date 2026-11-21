<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\EvolutionGo;

use App\Data\Schema;
use App\Data\Store;
use App\Data\Viewer;
use App\Functions\ChannelManage;
use App\Services\EvolutionGo\EvolutionGoProvisioner;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** Funções de gestão da Evolution Go pela tela: checar número, bloquear, etiquetas, grupos e perfil. */
class ManageTest extends EvolutionGoTestCase
{
    private array $ticket;

    private array $channel;

    private Viewer $admin;

    protected function setUp(): void
    {
        parent::setUp();
        $this->fakeApi(loggedIn: true);
        $tenant = $this->tenant();
        app(EvolutionGoProvisioner::class)->run();
        $this->channel = Store::system()->first('channels', ['type' => 'evolution_go']);
        $db = Store::system();
        $c = $db->insert('contacts', ['tenant_id' => $this->channel['tenant_id'], 'name' => 'Ana', 'phone' => '5511999990000']);
        $this->ticket = $db->insert('tickets', ['tenant_id' => $this->channel['tenant_id'], 'contact_id' => $c['id'], 'channel' => 'evolution_go', 'channel_id' => $this->channel['id'], 'status' => 'open']);
        $this->admin = new Viewer;
        $this->admin->id = Schema::newId();
        $this->admin->tenantIds = [$this->channel['tenant_id']];
        $this->admin->adminTenantIds = [$this->channel['tenant_id']];
        DB::table('users')->insert(['id' => $this->admin->id, 'name' => 'Admin', 'email' => $this->admin->id.'@t.dev', 'password' => 'x']);
    }

    private function run_(string $action, array $args = [], ?Viewer $as = null): array
    {
        return app(ChannelManage::class)->handle(Request::create('/', 'POST', ['action' => $action, 'ticketId' => $this->ticket['id'], 'args' => $args]), $as ?? $this->admin);
    }

    public function test_funcoes_de_contato_conversa_etiqueta_grupo_e_perfil(): void
    {
        $caps = $this->run_('capabilities');
        $this->assertContains('block', $caps['actions']);
        $this->assertContains('group_participants', $caps['actions']);

        $this->assertTrue($this->run_('check_number')['result']['exists']);
        $this->run_('block');
        $contact = Store::system()->find('contacts', $this->ticket['contact_id']);
        $this->assertTrue($contact['metadata']['blocked']);
        $this->run_('archive');
        $this->assertSame('VIP', $this->run_('labels')['result']['items'][0]['name']);
        $this->run_('label_add', ['label_id' => '3', 'label_name' => 'VIP']);
        $this->assertContains('VIP', Store::system()->find('contacts', $this->ticket['contact_id'])['tags']);
        $groups = $this->run_('groups')['result']['items'];
        $this->assertSame(['id' => '120363000@g.us', 'name' => 'Equipe', 'participants' => 2, 'is_community' => false, 'community_id' => null], $groups[0]);
        $this->run_('group_participants', ['group_id' => '120363000@g.us', 'op' => 'promote', 'phones' => ['+55 11 98888-7777']]);
        $this->run_('profile_update', ['name' => 'Loja', 'status' => 'Atendemos 24h']);

        $paths = array_column($this->calls, 0);
        foreach (['/user/check', '/user/block', '/chat/archive', '/label/chat', '/group/participant', '/user/profileName', '/user/profileStatus'] as $p) {
            $this->assertContains($p, $paths);
        }
        $byPath = array_column($this->calls, 1, 0);
        $this->assertSame(['chat' => '5511999990000@s.whatsapp.net'], $byPath['/chat/archive']);
        $this->assertSame(['groupJid' => '120363000@g.us', 'action' => 'promote', 'participants' => ['5511988887777']], $byPath['/group/participant']);
        $this->assertDatabaseHas('audit_logs', ['action' => 'channel.block']);
    }

    public function test_atendente_nao_altera_a_conta(): void
    {
        $agent = new Viewer;
        $agent->id = Schema::newId();
        $agent->tenantIds = [$this->channel['tenant_id']];
        $this->run_('block', [], $agent); // atendente pode bloquear o contato da conversa
        $this->expectExceptionMessage('Apenas administradores');
        $this->run_('profile_update', ['name' => 'X'], $agent);
    }
}
