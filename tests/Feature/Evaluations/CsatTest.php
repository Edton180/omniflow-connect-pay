<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Evaluations;

use App\Data\Schema;
use App\Data\Store;
use App\Data\Viewer;
use App\Functions\CsatReport;
use App\Functions\FunctionException;
use App\Services\Channels\EvaluationService;
use App\Services\Channels\InboundMessage;
use App\Services\Channels\InboundMessageService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/** Pesquisa de satisfação: estilos, pesquisa por canal/equipe, regra de envio, comentário e relatório. */
class CsatTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private array $channel;

    private string $agent;

    private string $queue;

    protected function setUp(): void
    {
        parent::setUp();
        config(['queue.default' => 'sync']);
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Loja', 'slug' => 'loja', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $ch = Store::system()->insert('channels', ['tenant_id' => $this->tenant, 'name' => 'Oficial', 'type' => 'waba', 'status' => 'active',
            'config' => ['phone_number_id' => 'PN1', 'access_token' => 'EAAG', 'business_account_id' => 'WABA1']]);
        $this->channel = Store::system()->find('channels', $ch['id']);
        $this->agent = Schema::newId();
        DB::table('users')->insert(['id' => $this->agent, 'name' => 'Ana', 'email' => 'ana@loja.test', 'password' => bcrypt('x'), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $this->agent, 'tenant_id' => $this->tenant, 'full_name' => 'Ana', 'created_at' => now(), 'updated_at' => now()]);
        $this->queue = Store::system()->insert('queues', ['tenant_id' => $this->tenant, 'name' => 'Vendas'])['id'];
        Store::system()->insert('evaluation_settings', ['tenant_id' => $this->tenant, 'enabled' => true, 'rating_scale' => 5, 'style' => 'stars',
            'message_template' => 'Como foi?', 'thank_you_message' => 'Valeu!', 'auto_send_on_close' => true, 'send_rule' => 'interaction']);
        Http::fake(['graph.facebook.com/*' => Http::response(['messages' => [['id' => 'wamid.OUT']]])]);
    }

    private function inbound(string $id, string $text): void
    {
        app(InboundMessageService::class)->handle(new InboundMessage($this->channel, $id, '5511999990000', $text, 'Bruno Lima'));
    }

    private function ticket(): array
    {
        return Store::system()->find('tickets', DB::table('tickets')->orderByDesc('created_at')->value('id'));
    }

    private function close(array $ticket): void
    {
        Store::system()->update('tickets', $ticket['id'], ['status' => 'closed', 'closed_at' => now()]);
    }

    private function lastOut(): object
    {
        return DB::table('messages')->where('is_from_contact', false)->orderByDesc('created_at')->orderByDesc('id')->first();
    }

    public function test_somente_com_interacao_e_nota_pela_lista_de_estrelas(): void
    {
        $this->inbound('wamid.1', 'Oi');
        $ticket = $this->ticket();
        Store::system()->update('tickets', $ticket['id'], ['assigned_to' => $this->agent, 'queue_id' => $this->queue]);

        // fechado sem o atendente responder: não pergunta
        $this->close($this->ticket());
        $this->assertNull($this->ticket()['csat_sent_at']);

        Store::system()->update('tickets', $ticket['id'], ['status' => 'open']);
        Store::system()->insert('messages', ['ticket_id' => $ticket['id'], 'contact_id' => $ticket['contact_id'], 'content' => 'Já resolvo', 'is_from_contact' => false, 'sender_id' => $this->agent, 'status' => 'sent']);
        $this->close($this->ticket());
        $this->assertNotNull($this->ticket()['csat_sent_at']);
        $ask = $this->lastOut();
        $rich = json_decode($ask->payload, true)['rich'];
        $this->assertSame('list', $rich['type']);
        $this->assertSame('⭐⭐⭐⭐', $rich['listSections'][0]['rows'][3]['title']);

        // o cliente escolhe na lista: chega o texto da opção
        $this->inbound('wamid.2', '⭐⭐⭐⭐');
        $e = DB::table('evaluations')->first();
        $this->assertSame([4, 5], [(int) $e->score, (int) $e->scale]);
        $this->assertSame($this->queue, $e->queue_id);
        $this->assertSame($this->channel['id'], $e->channel_id);
        $this->assertSame($this->agent, $e->agent_id);
        $this->assertSame(4, (int) $this->ticket()['evaluation_score']);
        $this->assertSame('Valeu!', $this->lastOut()->content);
    }

    public function test_pesquisa_da_equipe_com_carinhas_e_comentario(): void
    {
        Store::system()->insert('csat_surveys', ['tenant_id' => $this->tenant, 'name' => 'Vendas', 'active' => true, 'channel_ids' => [], 'queue_ids' => [$this->queue],
            'style' => 'humor', 'message' => 'Gostou do atendimento de vendas?', 'thank_you_message' => 'Obrigado, equipe de vendas agradece', 'ask_comment' => true]);
        Store::system()->insert('csat_surveys', ['tenant_id' => $this->tenant, 'name' => 'Outra equipe', 'active' => true, 'queue_ids' => [Schema::newId()], 'style' => 'nps']);
        $this->inbound('wamid.1', 'Oi');
        $ticket = $this->ticket();
        Store::system()->update('tickets', $ticket['id'], ['assigned_to' => $this->agent, 'queue_id' => $this->queue]);

        $svc = app(EvaluationService::class);
        $this->assertTrue($svc->send($this->ticket()));
        $rich = json_decode($this->lastOut()->payload, true)['rich'];
        $this->assertSame('buttons', $rich['type']);
        $this->assertSame(['Ruim 😞', 'Regular 😐', 'Ótimo 😄'], array_column($rich['buttons'], 'title'));
        $this->assertSame('Gostou do atendimento de vendas?', $this->lastOut()->content);

        $this->inbound('wamid.2', 'Ótimo 😄');
        $this->assertStringContainsString('comentário', $this->lastOut()->content);
        $this->inbound('wamid.3', 'A Ana foi muito atenciosa');
        $e = DB::table('evaluations')->first();
        $this->assertSame([3, 3], [(int) $e->score, (int) $e->scale]);
        $this->assertSame('A Ana foi muito atenciosa', $e->feedback);
        $this->assertNotNull($e->survey_id);
        $this->assertSame('Obrigado, equipe de vendas agradece', $this->lastOut()->content);
        $this->assertSame(1, DB::table('tickets')->count()); // nota e comentário não abrem atendimento novo

        // satisfação pela escala de cada estilo
        $this->assertTrue(EvaluationService::satisfied(3, 3));
        $this->assertFalse(EvaluationService::satisfied(2, 3));
        $this->assertTrue(EvaluationService::satisfied(9, 10));
        $this->assertFalse(EvaluationService::satisfied(8, 10));
        $this->assertTrue(EvaluationService::satisfied(4, null));

        // ranking em 0–5 com escalas misturadas: 3/3 vale 5
        $rank = DB::table('evaluation_rankings')->where('agent_id', $this->agent)->first();
        $this->assertEquals(5.0, (float) $rank->average_score);
        $this->assertEquals(100.0, (float) $rank->satisfaction_rate);

        // relatório: uma nota antiga (escala 5) ruim na mesma equipe
        DB::table('evaluations')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'ticket_id' => $ticket['id'], 'contact_id' => $ticket['contact_id'], 'agent_id' => $this->agent,
            'queue_id' => $this->queue, 'score' => 2, 'created_at' => now()->subDays(40), 'updated_at' => now()]);
        $v = new Viewer;
        $v->id = $this->agent;
        $v->tenantIds = [$this->tenant];
        $v->adminTenantIds = [$this->tenant];
        $r = app(CsatReport::class)->handle(Request::create('/', 'POST', ['tenantId' => $this->tenant, 'days' => 30, 'tz' => 'UTC']), $v);
        $this->assertSame(['responses' => 1, 'csat' => 100.0], array_intersect_key($r['total'], ['responses' => 1, 'csat' => 1]));
        $this->assertSame(100.0, $r['total']['response_rate']);
        $r = app(CsatReport::class)->handle(Request::create('/', 'POST', ['tenantId' => $this->tenant, 'days' => 90, 'tz' => 'UTC']), $v);
        $this->assertSame(2, $r['total']['responses']);
        $this->assertSame(50.0, $r['total']['csat']);
        $this->assertSame(1, $r['total']['unhappy']);
        $this->assertSame(3.5, $r['total']['average']);
        $this->assertSame('Vendas', $r['queues'][0]['name']);
        $this->assertSame(2, $r['queues'][0]['responses']);
        $this->assertSame('Ana', $r['agents'][0]['name']);
        $this->assertCount(12, $r['months']);
        $this->assertSame(1, end($r['months'])['responses']);
        $this->assertSame('A Ana foi muito atenciosa', $r['comments'][0]['feedback']);

        $v->adminTenantIds = [];
        $this->expectException(FunctionException::class);
        app(CsatReport::class)->handle(Request::create('/', 'POST', ['tenantId' => $this->tenant]), $v);
    }

    public function test_nota_de_zero_a_dez_e_comentario_recusado(): void
    {
        DB::table('evaluation_settings')->update(['style' => 'nps', 'ask_comment' => true, 'send_rule' => 'always']);
        $this->inbound('wamid.1', 'Oi');
        $this->close($this->ticket());
        $this->assertStringContainsString('0 (nada provável) a 10', $this->lastOut()->content);
        $this->inbound('wamid.2', 'nota 11'); // não é nota: segue como mensagem comum
        $this->assertSame(0, DB::table('evaluations')->count());
        $this->inbound('wamid.3', '10');
        $this->inbound('wamid.4', 'não');
        $e = DB::table('evaluations')->first();
        $this->assertSame([10, 10], [(int) $e->score, (int) $e->scale]);
        $this->assertNull($e->feedback);
        $this->assertSame(5, (int) DB::table('tickets')->where('id', $e->ticket_id)->value('evaluation_score')); // no ticket, na faixa de 1 a 5
        $this->assertSame('Valeu!', $this->lastOut()->content);
    }
}
