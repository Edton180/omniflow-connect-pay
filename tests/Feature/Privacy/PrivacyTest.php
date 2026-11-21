<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Privacy;

use App\Data\Store;
use App\Data\Viewer;
use App\Functions\PrivacyFunction;
use App\Services\Privacy\PrivacyService;
use App\Support\SuperAdmin;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Privacidade (LGPD/GDPR): consentimento, descadastro, acesso, portabilidade e exclusão. */
class PrivacyTest extends TestCase
{
    use RefreshDatabase;

    private function scenario(): array
    {
        $userId = SuperAdmin::create('root@privacidade.test', 'senha-forte-1', 'Root');
        $tenant = Store::system()->insert('tenants', ['name' => 'Loja', 'slug' => 'loja-privacidade']);
        $contact = Store::system()->insert('contacts', [
            'tenant_id' => $tenant['id'], 'name' => 'Maria', 'phone' => '5511999990000', 'email' => 'maria@cliente.test',
        ]);
        $viewer = new Viewer;
        $viewer->id = $userId;
        $viewer->isSuperAdmin = true;

        return [$tenant, $contact, $viewer];
    }

    public function test_configuracao_tem_padroes_e_grava_por_empresa(): void
    {
        [$tenant, , $viewer] = $this->scenario();
        $privacy = app(PrivacyService::class);

        $defaults = $privacy->settings($tenant['id']);
        $this->assertSame(15, $defaults['request_deadline_days']);
        $this->assertFalse($defaults['configured']);
        $this->assertContains('sair', $defaults['optout_keywords']);

        $saved = $privacy->saveSettings($tenant['id'], [
            'dpo_name' => 'Ana Encarregada',
            'dpo_email' => 'dpo@loja.test',
            'privacy_policy_url' => 'https://loja.test/privacidade',
            'request_deadline_days' => 30,
            'optout_keywords' => ['SAIR', 'me tira daqui', 'sair'],
            'cookie_banner_enabled' => false,
        ], $viewer->id);
        $this->assertTrue($saved['configured']);
        $this->assertSame(30, $saved['request_deadline_days']);
        $this->assertFalse($saved['cookie_banner_enabled']);
        $this->assertSame(['sair', 'me tira daqui'], $saved['optout_keywords']);
        // A gravação fica na auditoria
        $this->assertTrue(DB::table('audit_logs')->where('action', 'privacy.settings_saved')->exists());
    }

    public function test_palavra_de_descadastro_tira_o_contato_da_divulgacao(): void
    {
        [$tenant, $contact] = $this->scenario();
        $privacy = app(PrivacyService::class);
        $settings = $privacy->settings($tenant['id']);

        $this->assertTrue($privacy->isOptOutMessage('SAIR', $settings));
        $this->assertTrue($privacy->isOptOutMessage('  parar!  ', $settings));
        $this->assertFalse($privacy->isOptOutMessage('quero sair do plano atual e ver outro', $settings));
        $this->assertFalse($privacy->isOptOutMessage('', $settings));

        $privacy->setMarketingOptOut($tenant['id'], $contact['id'], true, ['source' => 'whatsapp', 'evidence' => 'SAIR']);
        $row = DB::table('contacts')->where('id', $contact['id'])->first();
        $this->assertTrue((bool) $row->marketing_opt_out);
        $this->assertNotNull($row->opt_out_at);
        $consent = DB::table('consents')->where('contact_id', $contact['id'])->first();
        $this->assertSame('marketing', $consent->purpose);
        $this->assertSame('revoked', $consent->action);
        $this->assertSame('SAIR', $consent->evidence);

        // E volta a aceitar
        $privacy->setMarketingOptOut($tenant['id'], $contact['id'], false, ['source' => 'painel']);
        $this->assertFalse((bool) DB::table('contacts')->where('id', $contact['id'])->value('marketing_opt_out'));
        $this->assertSame(2, DB::table('consents')->where('contact_id', $contact['id'])->count());
    }

    public function test_acesso_portabilidade_e_exclusao_dos_dados_do_titular(): void
    {
        [$tenant, $contact, $viewer] = $this->scenario();
        $db = Store::system();
        $ticket = $db->insert('tickets', ['tenant_id' => $tenant['id'], 'contact_id' => $contact['id'], 'status' => 'open', 'priority' => 'medium', 'channel' => 'whatsapp']);
        $db->insert('messages', ['ticket_id' => $ticket['id'], 'contact_id' => $contact['id'], 'content' => 'Meu CPF é 000.000.000-00', 'is_from_contact' => true, 'status' => 'received']);
        $db->insert('contact_notes', ['tenant_id' => $tenant['id'], 'contact_id' => $contact['id'], 'created_by' => $viewer->id, 'content' => 'Mora na rua tal']);

        $export = app(PrivacyFunction::class)->handle(
            Request::create('/', 'POST', ['action' => 'export-contact', 'tenant_id' => $tenant['id'], 'contact_id' => $contact['id']]),
            $viewer
        );
        $this->assertTrue($export['success']);
        $this->assertSame('Maria', $export['data']['contato']['name']);
        $this->assertStringContainsString('000.000.000-00', json_encode($export['data']['messages']));
        $this->assertCount(1, $export['data']['contact_notes']);

        $result = app(PrivacyFunction::class)->handle(
            Request::create('/', 'POST', ['action' => 'erase-contact', 'tenant_id' => $tenant['id'], 'contact_id' => $contact['id']]),
            $viewer
        );
        $this->assertTrue($result['success']);

        $row = DB::table('contacts')->where('id', $contact['id'])->first();
        $this->assertSame('Titular removido', $row->name);
        $this->assertNull($row->phone);
        $this->assertNull($row->email);
        $this->assertNotNull($row->anonymized_at);
        $this->assertTrue((bool) $row->marketing_opt_out);
        // O atendimento continua contando nos relatórios, sem o conteúdo
        $this->assertSame(1, DB::table('tickets')->where('contact_id', $contact['id'])->count());
        $this->assertSame('[conteúdo apagado a pedido do titular]', DB::table('messages')->where('ticket_id', $ticket['id'])->value('content'));
        $this->assertSame(0, DB::table('contact_notes')->where('contact_id', $contact['id'])->count());
        $this->assertTrue(DB::table('audit_logs')->where('action', 'privacy.contact_erased')->exists());
    }

    public function test_pedidos_do_titular_tem_prazo_e_encerramento(): void
    {
        [$tenant, $contact, $viewer] = $this->scenario();
        app(PrivacyService::class)->saveSettings($tenant['id'], ['request_deadline_days' => 10], $viewer->id);

        $opened = app(PrivacyFunction::class)->handle(
            Request::create('/', 'POST', ['action' => 'open-request', 'tenant_id' => $tenant['id'], 'type' => 'exclusao', 'contact_id' => $contact['id'], 'notes' => 'Pediu por WhatsApp']),
            $viewer
        );
        $request = $opened['request'];
        $this->assertSame('aberto', $request['status']);
        $this->assertSame(10, (int) round((strtotime($request['due_at']) - time()) / 86400));

        $list = app(PrivacyFunction::class)->handle(
            Request::create('/', 'POST', ['action' => 'requests', 'tenant_id' => $tenant['id']]),
            $viewer
        );
        $this->assertCount(1, $list['requests']);
        $this->assertSame('Maria', $list['requests'][0]->contact_name);
        $this->assertFalse($list['requests'][0]->overdue);

        $done = app(PrivacyFunction::class)->handle(
            Request::create('/', 'POST', ['action' => 'update-request', 'tenant_id' => $tenant['id'], 'id' => $request['id'], 'status' => 'concluido', 'response_notes' => 'Dados apagados']),
            $viewer
        );
        $this->assertSame('concluido', $done['request']['status']);
        $this->assertNotNull($done['request']['completed_at']);
    }

    public function test_uma_empresa_nao_alcanca_o_titular_de_outra(): void
    {
        [$tenant, $contact] = $this->scenario();
        $outro = Store::system()->insert('tenants', ['name' => 'Outra', 'slug' => 'outra-privacidade']);
        $viewer = new Viewer;
        $viewer->id = SuperAdmin::create('admin@outra.test', 'senha-forte-1', 'Admin');
        $viewer->isSuperAdmin = false;
        $viewer->adminTenantIds = [$outro['id']];
        $viewer->tenantIds = $viewer->adminTenantIds;

        $this->expectExceptionMessage('Contato não encontrado nesta empresa.');
        app(PrivacyFunction::class)->handle(
            Request::create('/', 'POST', ['action' => 'erase-contact', 'tenant_id' => $outro['id'], 'contact_id' => $contact['id']]),
            $viewer
        );
        $this->assertSame('Maria', DB::table('contacts')->where('id', $contact['id'])->value('name'));
        $this->assertSame($tenant['id'], DB::table('contacts')->where('id', $contact['id'])->value('tenant_id'));
    }

    public function test_usuario_baixa_os_proprios_dados_e_pede_exclusao_da_conta(): void
    {
        [$tenant, , $viewer] = $this->scenario();
        $viewer->tenantIds = [$tenant['id']];

        $mine = app(PrivacyFunction::class)->handle(Request::create('/', 'POST', ['action' => 'my-data']), $viewer);
        $this->assertSame('root@privacidade.test', $mine['data']['conta']['email']);
        $this->assertArrayHasKey('acessos_registrados', $mine['data']);

        $asked = app(PrivacyFunction::class)->handle(Request::create('/', 'POST', ['action' => 'delete-my-account']), $viewer);
        $this->assertCount(1, $asked['requests']);
        $this->assertSame('exclusao', $asked['requests'][0]['type']);
        $this->assertSame($viewer->id, $asked['requests'][0]['user_id']);
    }

    public function test_anonimiza_contatos_parados_pelo_prazo_da_empresa(): void
    {
        [$tenant, $contact, $viewer] = $this->scenario();
        app(PrivacyService::class)->saveSettings($tenant['id'], ['anonymize_inactive_days' => 30], $viewer->id);
        DB::table('contacts')->where('id', $contact['id'])->update(['updated_at' => now()->subDays(90)]);
        $recente = Store::system()->insert('contacts', ['tenant_id' => $tenant['id'], 'name' => 'João', 'phone' => '5511888880000']);

        $out = app(PrivacyService::class)->anonymizeInactive();
        $this->assertSame(1, $out['contatos']);
        $this->assertSame('Titular removido', DB::table('contacts')->where('id', $contact['id'])->value('name'));
        $this->assertSame('João', DB::table('contacts')->where('id', $recente['id'])->value('name'));
    }

    public function test_cadastro_publico_guarda_o_aceite_dos_termos(): void
    {
        SuperAdmin::create('root@sistema.test', 'senha-forte-1', 'Root');
        $this->postJson('/api/auth/signup', [
            'email' => 'novo@empresa.test',
            'password' => 'senha-forte-1',
            'full_name' => 'Novo Dono',
            'company_name' => 'Empresa Nova',
            'accepted_terms' => true,
            'policy_version' => '2026-11',
        ])->assertOk();

        $consent = DB::table('consents')->where('purpose', 'termos')->first();
        $this->assertNotNull($consent);
        $this->assertSame('granted', $consent->action);
        $this->assertSame('contrato', $consent->legal_basis);
        $this->assertSame('cadastro', $consent->source);
        $this->assertSame('2026-11', $consent->policy_version);
        $this->assertNotNull($consent->tenant_id);
    }

    public function test_cadastro_sem_aceite_e_recusado_e_nao_gera_prova(): void
    {
        SuperAdmin::create('root@sistema.test', 'senha-forte-1', 'Root');
        $this->postJson('/api/auth/signup', [
            'email' => 'semaceite@empresa.test',
            'password' => 'senha-forte-1',
            'company_name' => 'Sem Aceite',
        ])->assertStatus(422)->assertJsonPath('error.code', 'terms_not_accepted');
        $this->postJson('/api/auth/signup', [
            'email' => 'recusou@empresa.test',
            'password' => 'senha-forte-1',
            'accepted_terms' => false,
        ])->assertStatus(422);

        $this->assertFalse(DB::table('users')->where('email', 'semaceite@empresa.test')->exists());
        $this->assertSame(0, DB::table('consents')->where('purpose', 'termos')->count());
    }

    public function test_atendente_nao_ve_pedidos_nem_provas_e_nao_reativa_divulgacao(): void
    {
        [$tenant, $contact] = $this->scenario();
        $privacy = app(PrivacyService::class);
        $privacy->setMarketingOptOut($tenant['id'], $contact['id'], true, ['source' => 'whatsapp']);
        $agent = new Viewer;
        $agent->id = SuperAdmin::create('agente@loja.test', 'senha-forte-1', 'Agente');
        $agent->isSuperAdmin = false;
        $agent->tenantIds = [$tenant['id']];
        $agent->adminTenantIds = [];

        foreach (['requests', 'consents', 'opt-in'] as $action) {
            try {
                app(PrivacyFunction::class)->handle(
                    Request::create('/', 'POST', ['action' => $action, 'tenant_id' => $tenant['id'], 'contact_id' => $contact['id']]),
                    $agent
                );
                $this->fail("A ação {$action} deveria exigir administrador.");
            } catch (\Throwable $e) {
                $this->assertStringContainsString('administradores', $e->getMessage(), $action);
            }
        }
        $this->assertTrue((bool) DB::table('contacts')->where('id', $contact['id'])->value('marketing_opt_out'));

        // O atendente ainda pode registrar um descadastro
        app(PrivacyFunction::class)->handle(
            Request::create('/', 'POST', ['action' => 'opt-out', 'tenant_id' => $tenant['id'], 'contact_id' => $contact['id']]),
            $agent
        );
        $this->assertTrue((bool) DB::table('contacts')->where('id', $contact['id'])->value('marketing_opt_out'));
    }

    public function test_exclusao_limpa_a_previa_da_ultima_mensagem(): void
    {
        [$tenant, $contact] = $this->scenario();
        $ticket = Store::system()->insert('tickets', [
            'tenant_id' => $tenant['id'], 'contact_id' => $contact['id'], 'status' => 'open', 'priority' => 'medium',
            'channel' => 'whatsapp', 'last_message' => 'Meu CPF é 123.456.789-00',
        ]);
        app(PrivacyService::class)->eraseContact($tenant['id'], $contact['id'], null, 'pedido do titular');

        $this->assertNull(DB::table('tickets')->where('id', $ticket['id'])->value('last_message'));
    }
}
