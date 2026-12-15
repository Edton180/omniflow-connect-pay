<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\AI;

use App\Data\Schema;
use App\Data\Viewer;
use App\Functions\AiSetupFunction;
use App\Functions\FunctionException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Http\Request as HttpRequest;
use Illuminate\Routing\Route;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/** Assistente de configuração: a IA da empresa monta o plano e o administrador aplica. */
class SetupAssistantTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private Viewer $admin;

    protected function setUp(): void
    {
        parent::setUp();
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Pizzaria', 'slug' => 'pizzaria', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $this->admin = new Viewer(Schema::newId());
        DB::table('users')->insert(['id' => $this->admin->id, 'name' => 'Dono', 'email' => 'dono@pizzaria.test', 'password' => 'x', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $this->admin->tenantIds = [$this->tenant];
        $this->admin->adminTenantIds = [$this->tenant];
        DB::table('ai_configs')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'provider' => 'anthropic', 'api_key_encrypted' => 'sk-ant-empresa', 'is_active' => true]);
        DB::table('queues')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'name' => 'Vendas']);
    }

    private function fn(array $body, ?Viewer $viewer = null): array
    {
        $req = HttpRequest::create('/', 'POST', $body + ['tenant_id' => $this->tenant]);
        $route = (new Route('POST', '/api/functions/{name}', []))->bind($req);
        $route->setParameter('name', 'ai-setup');
        $req->setRouteResolver(fn () => $route);

        return app(AiSetupFunction::class)->handle($req, $viewer ?? $this->admin);
    }

    private function fakeAi(array $answer): void
    {
        Http::fake(['api.anthropic.com/*' => Http::response(['content' => [['type' => 'text', 'text' => "```json\n".json_encode($answer, JSON_UNESCAPED_UNICODE)."\n```"]]])]);
    }

    public function test_plano_nao_aplica_nada_e_aplicar_cria_tudo_sem_duplicar(): void
    {
        DB::table('contacts')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'name' => 'Maria Souza', 'phone' => '5511988887777']);
        $this->fakeAi(['reply' => 'Montei o atendimento da pizzaria. Confira e aplique.', 'actions' => [
            ['type' => 'create_queue', 'params' => ['name' => 'Vendas']],
            ['type' => 'create_queue', 'params' => ['name' => 'Entregas', 'sla_minutes' => 15]],
            ['type' => 'create_crm_column', 'params' => ['name' => 'Novo pedido', 'color' => '#22c55e']],
            ['type' => 'create_crm_column', 'params' => ['name' => 'Saiu para entrega']],
            ['type' => 'create_crm_lead', 'params' => ['name' => 'Festa da Maria', 'phone' => '+55 (11) 98888-7777', 'value' => 450, 'column' => 'saiu para entrega']],
            ['type' => 'create_quick_reply', 'params' => ['shortcut' => '/pix', 'message' => 'Nossa chave Pix é o CNPJ.']],
            ['type' => 'create_knowledge', 'params' => ['type' => 'faq', 'question' => 'Qual o horário?', 'answer' => 'Das 18h às 23h.']],
            ['type' => 'create_intent', 'params' => ['name' => 'cardapio', 'examples' => ['qual o cardápio'], 'response' => 'Segue o cardápio.', 'action' => 'respond']],
            ['type' => 'update_chatbot', 'params' => ['welcome_message' => 'Olá! Bem-vindo à Pizzaria.']],
            ['type' => 'create_ai_agent', 'params' => ['name' => 'Luna', 'instructions' => 'Atenda pedidos.', 'handoff_queue' => 'vendas']],
            ['type' => 'create_contact_field', 'params' => ['label' => 'Bairro de entrega', 'type' => 'text']],
            ['type' => 'create_contact', 'params' => ['name' => 'João', 'phone' => '5511977776666', 'tags' => ['VIP']]],
            ['type' => 'create_product', 'params' => ['name' => 'Pizza grande', 'unit_price' => 59.9]],
            ['type' => 'create_task', 'params' => ['title' => 'Revisar cardápio', 'priority' => 'high']],
            ['type' => 'delete_everything', 'params' => []],
            ['type' => 'find_contact', 'params' => ['query' => 'maria']],
        ]]);

        $plan = $this->fn(['action' => 'plan', 'message' => 'Configure minha pizzaria']);

        $this->assertSame('Montei o atendimento da pizzaria. Confira e aplique.', $plan['reply']);
        $this->assertCount(14, $plan['actions']);
        $this->assertSame(['Ação desconhecida ignorada: delete_everything.'], $plan['rejected']);
        $this->assertSame('Maria Souza', $plan['lookups'][0]['results'][0]['name']);
        $this->assertSame(1, DB::table('queues')->count(), 'o plano não pode aplicar nada');
        $this->assertSame(0, DB::table('crm_columns')->count());
        Http::assertSent(fn (Request $r) => $r->hasHeader('x-api-key', 'sk-ant-empresa')
            && str_contains($r['system'], 'Filas: Vendas') && str_contains($r['system'], 'create_crm_column')
            && str_contains($r['messages'][0]['content'], 'Configure minha pizzaria'));

        $results = $this->fn(['action' => 'apply', 'actions' => $plan['actions'], 'request' => 'Configure minha pizzaria'])['results'];
        $status = array_column($results, 'status');
        $this->assertSame('skipped', $status[0], 'a fila Vendas já existia');
        $this->assertSame(array_fill(0, 13, 'done'), array_slice($status, 1), json_encode($results, JSON_UNESCAPED_UNICODE));

        $this->assertSame(['Entregas', 'Vendas'], DB::table('queues')->orderBy('name')->pluck('name')->all());
        $this->assertSame(['Novo pedido', 'Saiu para entrega'], DB::table('crm_columns')->orderBy('position')->pluck('name')->all());
        $lead = DB::table('crm_leads')->first();
        $this->assertSame('5511988887777', $lead->phone);
        $this->assertSame(DB::table('contacts')->where('phone', '5511988887777')->value('id'), $lead->contact_id);
        $this->assertSame(DB::table('crm_columns')->where('name', 'Saiu para entrega')->value('id'), $lead->column_id);
        $this->assertSame('pix', DB::table('quick_replies')->value('shortcut'));
        $this->assertSame('Olá! Bem-vindo à Pizzaria.', DB::table('chatbot_settings')->where('tenant_id', $this->tenant)->value('welcome_message'));
        $agent = DB::table('ai_agents')->first();
        $this->assertFalse((bool) $agent->is_active, 'agente criado desligado');
        $this->assertSame(DB::table('queues')->where('name', 'Vendas')->value('id'), $agent->handoff_queue_id);
        $this->assertSame('bairro_de_entrega', DB::table('contact_fields')->value('key'));
        $this->assertSame(1, DB::table('products')->where('name', 'Pizza grande')->count());
        $this->assertSame('high', DB::table('tasks')->value('priority'));
        $this->assertSame(1, DB::table('audit_logs')->where('action', 'AI_SETUP')->where('user_id', $this->admin->id)->count());

        // Aplicar de novo não duplica
        $again = $this->fn(['action' => 'apply', 'actions' => array_slice($plan['actions'], 0, 4)])['results'];
        $this->assertSame(['skipped', 'skipped', 'skipped', 'skipped'], array_column($again, 'status'));
        $this->assertSame(2, DB::table('crm_columns')->count());
    }

    public function test_aplicar_revalida_as_acoes(): void
    {
        $results = $this->fn(['action' => 'apply', 'actions' => [
            ['type' => 'create_queue', 'params' => ['name' => '   ']],
            ['type' => 'drop_table', 'params' => ['name' => 'tenants']],
            ['type' => 'create_crm_lead', 'params' => ['name' => 'Sem etapa']],
        ]])['results'];

        $this->assertSame(['error', 'error', 'error'], array_column($results, 'status'));
        $this->assertStringContainsString('sem nome', $results[0]['message']);
        $this->assertStringContainsString('crie as etapas', $results[2]['message']);
        $this->assertSame(1, DB::table('queues')->count());
    }

    public function test_resposta_sem_json_vira_so_texto(): void
    {
        Http::fake(['api.anthropic.com/*' => Http::response(['content' => [['type' => 'text', 'text' => 'Para conectar o WhatsApp, vá em Canais.']]])]);

        $plan = $this->fn(['action' => 'plan', 'message' => 'Como conecto o WhatsApp?']);

        $this->assertSame('Para conectar o WhatsApp, vá em Canais.', $plan['reply']);
        $this->assertSame([], $plan['actions']);
    }

    public function test_so_administrador_da_empresa_usa(): void
    {
        $atendente = new Viewer(Schema::newId());
        $atendente->tenantIds = [$this->tenant];
        try {
            $this->fn(['action' => 'plan', 'message' => 'Crie uma fila'], $atendente);
            $this->fail('atendente não pode usar');
        } catch (FunctionException $e) {
            $this->assertSame(403, $e->status);
        }

        $outra = new Viewer(Schema::newId());
        $outra->tenantIds = [Schema::newId()];
        $outra->adminTenantIds = $outra->tenantIds;
        $this->expectException(FunctionException::class);
        $this->fn(['action' => 'plan', 'message' => 'Crie uma fila'], $outra);
    }
}
