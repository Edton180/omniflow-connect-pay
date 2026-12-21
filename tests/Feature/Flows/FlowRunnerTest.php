<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Flows;

use App\Data\Schema;
use App\Services\AI\AiProviders;
use App\Services\Flows\FlowRunner;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/** Fluxos do robô: o grafo desenhado conduz a conversa (menu, pergunta, condição, fila, encerrar). */
class FlowRunnerTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private string $queue;

    private array $contact;

    private array $sent = [];

    protected function setUp(): void
    {
        parent::setUp();
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Loja', 'slug' => 'loja', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $this->queue = Schema::newId();
        DB::table('queues')->insert(['id' => $this->queue, 'tenant_id' => $this->tenant, 'name' => 'Vendas', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $this->contact = ['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'name' => 'Maria Souza', 'phone' => '5511999990000'];
        DB::table('contacts')->insert($this->contact + ['created_at' => now(), 'updated_at' => now()]);
    }

    private function flow(array $start = [], string $trigger = 'new_ticket', string $value = ''): string
    {
        $nodes = [
            ['id' => 's', 'type' => 'start', 'data' => $start],
            ['id' => 'm', 'type' => 'message', 'data' => ['text' => 'Olá {first_name}!']],
            ['id' => 'menu', 'type' => 'menu', 'data' => ['text' => 'Escolha:', 'variable' => 'setor', 'options' => [['id' => 'o1', 'label' => 'Vendas'], ['id' => 'o2', 'label' => 'Outro']]]],
            ['id' => 'q', 'type' => 'queue', 'data' => ['queue_id' => $this->queue, 'text' => 'Indo para {queue_name}']],
            ['id' => 'ask', 'type' => 'question', 'data' => ['text' => 'Qual seu e-mail?', 'variable' => 'mail', 'save_to' => 'email']],
            ['id' => 'if', 'type' => 'condition', 'data' => ['variable' => 'mail', 'op' => 'contains', 'value' => '@']],
            ['id' => 'end', 'type' => 'end', 'data' => ['text' => 'Obrigado, {mail}', 'reason' => 'Dúvida resolvida']],
            ['id' => 'bad', 'type' => 'message', 'data' => ['text' => 'E-mail inválido']],
        ];
        $edges = [
            ['source' => 's', 'target' => 'm'], ['source' => 'm', 'target' => 'menu'],
            ['source' => 'menu', 'sourceHandle' => 'o1', 'target' => 'q'], ['source' => 'menu', 'sourceHandle' => 'o2', 'target' => 'ask'],
            ['source' => 'ask', 'target' => 'if'], ['source' => 'if', 'sourceHandle' => 'yes', 'target' => 'end'], ['source' => 'if', 'sourceHandle' => 'no', 'target' => 'bad'],
        ];
        $id = Schema::newId();
        DB::table('flows')->insert(['id' => $id, 'tenant_id' => $this->tenant, 'name' => 'Boas-vindas', 'is_active' => true, 'trigger_type' => $trigger, 'trigger_value' => $value,
            'channel_ids' => json_encode([]), 'nodes' => json_encode($nodes), 'edges' => json_encode($edges), 'execution_count' => 0, 'priority' => 0, 'created_at' => now(), 'updated_at' => now()]);

        return $id;
    }

    private function ticket(): array
    {
        $t = ['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'contact_id' => $this->contact['id'], 'channel' => 'whatsapp', 'status' => 'open'];
        DB::table('tickets')->insert($t + ['created_at' => now(), 'updated_at' => now()]);

        return $t;
    }

    private function say(array $ticket, string $text, bool $new = false): ?bool
    {
        $fresh = (array) DB::table('tickets')->where('id', $ticket['id'])->first();

        return app(FlowRunner::class)->handle(['id' => Schema::newId(), 'tenant_id' => $this->tenant], $fresh, $this->contact, $text, $new, function (string $t) {
            $this->sent[] = $t;
        });
    }

    public function test_menu_leva_para_a_fila(): void
    {
        $this->flow();
        $t = $this->ticket();
        $this->assertTrue($this->say($t, 'oi', true));
        $this->assertSame('Olá Maria!', $this->sent[0]);
        $this->assertStringContainsString("1. Vendas\n2. Outro", $this->sent[1]);

        $this->say($t, 'xyz');
        $this->assertStringStartsWith('❓', end($this->sent));

        $this->say($t, '1');
        $this->assertSame('Indo para Vendas', end($this->sent));
        $this->assertSame($this->queue, DB::table('tickets')->where('id', $t['id'])->value('queue_id'));
        $this->assertSame('done', DB::table('flow_sessions')->where('ticket_id', $t['id'])->value('status'));
        $this->assertNull($this->say($t, 'oi de novo'));
    }

    public function test_pergunta_condicao_e_encerrar(): void
    {
        $this->flow();
        $t = $this->ticket();
        $this->say($t, 'oi', true);
        $this->say($t, 'outro');
        $this->assertSame('Qual seu e-mail?', end($this->sent));
        $this->say($t, 'maria@teste.dev');
        $this->assertSame('Obrigado, maria@teste.dev', end($this->sent));
        $row = DB::table('tickets')->where('id', $t['id'])->first();
        $this->assertSame('closed', $row->status);
        $this->assertSame('Dúvida resolvida', $row->close_reason);
        $this->assertSame('maria@teste.dev', DB::table('contacts')->where('id', $this->contact['id'])->value('email'));
    }

    public function test_numero_de_teste_e_palavra_chave(): void
    {
        $this->flow(['test_phone' => '11888887777']);
        $this->assertNull($this->say($this->ticket(), 'oi', true));

        $this->flow([], 'keyword', 'promo, cupom');
        $t = $this->ticket();
        $this->assertNull($this->say($t, 'oi'));
        $this->assertTrue($this->say($t, 'Cupom'));
    }

    public function test_atendente_assume_e_robo_sai(): void
    {
        $this->flow();
        $t = $this->ticket();
        $this->say($t, 'oi', true);
        $agent = Schema::newId();
        DB::table('users')->insert(['id' => $agent, 'name' => 'Ana', 'email' => 'ana@teste.dev', 'password' => 'x', 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $agent, 'tenant_id' => $this->tenant, 'full_name' => 'Ana']);
        DB::table('tickets')->where('id', $t['id'])->update(['assigned_to' => $agent]);
        $this->assertNull($this->say($t, '1'));
        $this->assertSame('stopped', DB::table('flow_sessions')->where('ticket_id', $t['id'])->value('status'));
    }

    public function test_fila_desativada_nao_recebe(): void
    {
        $this->flow();
        DB::table('queues')->where('id', $this->queue)->update(['is_active' => false]);
        $t = $this->ticket();
        $this->say($t, 'oi', true);
        $this->say($t, '1');
        $this->assertSame('⚠️ Fila indisponível no momento.', end($this->sent));
        $this->assertNull(DB::table('tickets')->where('id', $t['id'])->value('queue_id'));
    }

    private function custom(array $nodes, array $edges): void
    {
        DB::table('flows')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'name' => 'X', 'is_active' => true, 'trigger_type' => 'new_ticket',
            'channel_ids' => '[]', 'nodes' => json_encode($nodes), 'edges' => json_encode($edges), 'execution_count' => 0, 'priority' => 0, 'created_at' => now(), 'updated_at' => now()]);
    }

    public function test_escolha_pelo_titulo_cortado_do_botao(): void
    {
        $opts = [['id' => 'a', 'label' => 'Segunda via do boleto bancário'], ['id' => 'b', 'label' => 'Falar com atendente']];
        $this->assertSame('a', FlowRunner::choose($opts, mb_substr('Segunda via do boleto bancário', 0, 20))['id']);
        $this->assertSame('a', FlowRunner::choose($opts, mb_substr('Segunda via do boleto bancário', 0, 24))['id']);
        $this->assertSame('b', FlowRunner::choose($opts, 'Falar com atendente')['id']);
        $this->assertNull(FlowRunner::choose($opts, 'Segunda'));
    }

    public function test_menu_com_botoes_e_pix(): void
    {
        $this->custom([
            ['id' => 's', 'type' => 'start', 'data' => []],
            ['id' => 'menu', 'type' => 'menu', 'data' => ['style' => 'buttons', 'text' => 'Pagar?', 'options' => [['id' => 'ok', 'label' => 'Quero pagar']]]],
            ['id' => 'pix', 'type' => 'pix', 'data' => ['key' => 'loja@pix.dev', 'key_type' => 'EMAIL', 'text' => 'Chave para {first_name}']],
        ], [['source' => 's', 'target' => 'menu'], ['source' => 'menu', 'sourceHandle' => 'ok', 'target' => 'pix']]);
        $t = $this->ticket();
        $this->say($t, 'oi', true);
        $rich = json_decode((string) DB::table('messages')->where('ticket_id', $t['id'])->orderBy('created_at')->value('payload'), true)['rich'];
        $this->assertSame('ok', $rich['buttons'][0]['id']);

        $this->say($t, 'ok'); // clique no botão chega com o id
        $pix = DB::table('messages')->where('ticket_id', $t['id'])->where('content', 'Chave para Maria')->first();
        $this->assertNotNull($pix);
        $this->assertSame('loja@pix.dev', json_decode((string) $pix->payload, true)['rich']['pix']['key']);
    }

    public function test_esperar_continua_depois_do_tempo(): void
    {
        $channel = Schema::newId();
        DB::table('channels')->insert(['id' => $channel, 'tenant_id' => $this->tenant, 'name' => 'Site', 'type' => 'webchat', 'status' => 'active', 'created_at' => now(), 'updated_at' => now()]);
        $this->custom([
            ['id' => 's', 'type' => 'start', 'data' => []],
            ['id' => 'w', 'type' => 'wait', 'data' => ['minutes' => 5]],
            ['id' => 'm', 'type' => 'message', 'data' => ['text' => 'Ainda está aí?']],
        ], [['source' => 's', 'target' => 'w'], ['source' => 'w', 'target' => 'm']]);
        $t = ['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'contact_id' => $this->contact['id'], 'channel_id' => $channel, 'channel' => 'webchat', 'status' => 'open'];
        DB::table('tickets')->insert($t + ['created_at' => now(), 'updated_at' => now()]);
        $this->say($t, 'oi', true);
        $this->assertSame('delayed', DB::table('flow_sessions')->where('ticket_id', $t['id'])->value('status'));

        $runner = app(FlowRunner::class);
        $this->assertSame(0, $runner->resumeDue());
        $this->travel(6)->minutes();
        $this->assertSame(1, $runner->resumeDue());
        $this->assertTrue(DB::table('messages')->where('ticket_id', $t['id'])->where('content', 'Ainda está aí?')->exists());
        $this->assertSame('done', DB::table('flow_sessions')->where('ticket_id', $t['id'])->value('status'));
    }

    private function graph(array $nodes, array $edges, bool $active = true): string
    {
        $id = Schema::newId();
        DB::table('flows')->insert(['id' => $id, 'tenant_id' => $this->tenant, 'name' => 'Fluxo '.substr($id, 0, 4), 'is_active' => $active, 'trigger_type' => 'new_ticket', 'trigger_value' => '',
            'channel_ids' => json_encode([]), 'nodes' => json_encode($nodes), 'edges' => json_encode($edges), 'execution_count' => 0, 'priority' => $active ? 1 : 0, 'created_at' => now(), 'updated_at' => now()]);

        return $id;
    }

    public function test_horario_etiqueta_desligar_robo_outro_fluxo_e_ia(): void
    {
        $agent = Schema::newId();
        DB::table('ai_agents')->insert(['id' => $agent, 'tenant_id' => $this->tenant, 'name' => 'Vendedora', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $second = $this->graph([
            ['id' => 's2', 'type' => 'start', 'data' => []],
            ['id' => 'hi', 'type' => 'message', 'data' => ['text' => 'Segundo fluxo']],
            ['id' => 'ai', 'type' => 'ai', 'data' => ['ai_agent_id' => $agent, 'text' => 'A IA continua']],
        ], [['source' => 's2', 'target' => 'hi'], ['source' => 'hi', 'target' => 'ai']], false);
        DB::table('contacts')->where('id', $this->contact['id'])->update(['tags' => json_encode(['VIP'])]);
        $this->contact['tags'] = ['VIP'];
        $this->graph([
            ['id' => 's', 'type' => 'start', 'data' => []],
            ['id' => 'h', 'type' => 'hours', 'data' => ['days' => [0, 1, 2, 3, 4, 5, 6], 'start' => '00:00', 'end' => '23:59']],
            ['id' => 'closed', 'type' => 'message', 'data' => ['text' => 'Fechado']],
            ['id' => 'tag', 'type' => 'condition', 'data' => ['op' => 'has_tag', 'value' => 'vip']],
            ['id' => 'off', 'type' => 'stop_bot', 'data' => []],
            ['id' => 'go', 'type' => 'subflow', 'data' => ['flow_id' => $second]],
        ], [
            ['source' => 's', 'target' => 'h'], ['source' => 'h', 'sourceHandle' => 'open', 'target' => 'tag'], ['source' => 'h', 'sourceHandle' => 'closed', 'target' => 'closed'],
            ['source' => 'tag', 'sourceHandle' => 'yes', 'target' => 'go'], ['source' => 'tag', 'sourceHandle' => 'no', 'target' => 'off'],
        ]);
        $t = $this->ticket();
        $this->say($t, 'oi', true);
        $this->assertSame(['Segundo fluxo', 'A IA continua'], $this->sent);
        $ai = DB::table('ticket_ai_sessions')->where('ticket_id', $t['id'])->first();
        $this->assertSame($agent, $ai->agent_id);
        $this->assertTrue((bool) $ai->is_ai_active);
        $this->assertSame($second, DB::table('flow_sessions')->where('ticket_id', $t['id'])->value('flow_id'));

        // Sem a etiqueta: o robô é desligado para o contato
        $this->contact['tags'] = [];
        $this->say($this->ticket(), 'oi', true);
        $this->assertTrue((bool) DB::table('contacts')->where('id', $this->contact['id'])->value('bot_disabled'));
    }

    public function test_bloco_horario_respeita_dias_e_feriados(): void
    {
        $data = ['days' => [1, 2, 3, 4, 5], 'start' => '08:00', 'end' => '18:00'];
        $monday = CarbonImmutable::parse('2026-12-14 10:00', 'America/Sao_Paulo');
        $this->assertTrue(FlowRunner::withinHours($data, $this->tenant, $monday));
        $this->assertFalse(FlowRunner::withinHours($data, $this->tenant, $monday->setTime(19, 0)));
        $this->assertFalse(FlowRunner::withinHours($data, $this->tenant, $monday->subDay()));
        DB::table('holidays')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'date' => '2026-12-14', 'name' => 'Teste', 'every_year' => false]);
        $this->assertFalse(FlowRunner::withinHours($data, $this->tenant, $monday));
    }

    public function test_webhook_ia_crm_anotacao_e_agendamento(): void
    {
        Http::fake(['https://hooks.exemplo.com/*' => Http::response(['data' => ['status' => 'pago']])]);
        $ai = $this->createMock(AiProviders::class);
        $ai->method('chain')->willReturn([]);
        $ai->method('withFallback')->willReturn(['text' => 'Cliente quer trocar o tamanho', 'provider' => 'x', 'model' => 'y']);
        $this->app->instance(AiProviders::class, $ai);
        $admin = Schema::newId();
        DB::table('users')->insert(['id' => $admin, 'name' => 'Chefe', 'email' => 'chefe@loja.dev', 'password' => 'x', 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $admin, 'tenant_id' => $this->tenant, 'full_name' => 'Chefe']);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $admin, 'tenant_id' => $this->tenant, 'role' => 'tenant_admin']);
        $col = Schema::newId();
        DB::table('crm_columns')->insert(['id' => $col, 'tenant_id' => $this->tenant, 'name' => 'Proposta', 'position' => 1]);
        $channel = Schema::newId();
        DB::table('channels')->insert(['id' => $channel, 'tenant_id' => $this->tenant, 'name' => 'Zap', 'type' => 'whatsapp_bob', 'status' => 'active', 'created_at' => now(), 'updated_at' => now()]);
        $this->graph([
            ['id' => 's', 'type' => 'start', 'data' => []],
            ['id' => 'w', 'type' => 'webhook', 'data' => ['url' => 'https://hooks.exemplo.com/pedido', 'variable' => 'pagamento', 'path' => 'data.status']],
            ['id' => 'ok', 'type' => 'message', 'data' => ['text' => 'Pagamento {pagamento}']],
            ['id' => 'ai', 'type' => 'ai_reply', 'data' => ['text' => 'Resuma', 'variable' => 'resumo', 'send' => true]],
            ['id' => 'crm', 'type' => 'crm', 'data' => ['column_id' => $col, 'value' => '150']],
            ['id' => 'n', 'type' => 'note', 'data' => ['text' => 'Resumo: {resumo}']],
            ['id' => 'sc', 'type' => 'schedule', 'data' => ['text' => 'Oi {first_name}, deu certo?', 'minutes' => 60]],
        ], [
            ['source' => 's', 'target' => 'w'], ['source' => 'w', 'sourceHandle' => 'ok', 'target' => 'ok'], ['source' => 'ok', 'target' => 'ai'],
            ['source' => 'ai', 'target' => 'crm'], ['source' => 'crm', 'target' => 'n'], ['source' => 'n', 'target' => 'sc'],
        ]);
        $t = $this->ticket();
        $other = Schema::newId();
        DB::table('crm_columns')->insert(['id' => $other, 'tenant_id' => $this->tenant, 'name' => 'Antigo', 'position' => 0]);
        $old = Schema::newId();
        DB::table('crm_leads')->insert(['id' => $old, 'tenant_id' => $this->tenant, 'column_id' => $other, 'contact_id' => $this->contact['id'], 'name' => 'Antigo', 'value' => 0, 'position' => 0, 'created_at' => now()->subDay(), 'updated_at' => now()->subDay()]);
        DB::table('crm_leads')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'column_id' => $other, 'contact_id' => $this->contact['id'], 'ticket_id' => $t['id'], 'name' => 'Maria', 'value' => 0, 'position' => 0, 'created_at' => now()->subDays(2), 'updated_at' => now()->subDays(2)]);
        $fresh = (array) DB::table('tickets')->where('id', $t['id'])->first();
        app(FlowRunner::class)->handle(['id' => $channel, 'tenant_id' => $this->tenant], $fresh, $this->contact, 'oi', true, function (string $m) {
            $this->sent[] = $m;
        });

        $this->assertSame(['Pagamento pago', 'Cliente quer trocar o tamanho'], $this->sent);
        // O lead de outro atendimento fica onde estava
        $this->assertSame($other, DB::table('crm_leads')->where('id', $old)->value('column_id'));
        Http::assertSent(fn ($r) => $r['contact']['phone'] === '5511999990000' && $r['event'] === 'flow.webhook');
        $lead = DB::table('crm_leads')->where('ticket_id', $t['id'])->first();
        $this->assertSame([$col, 150.0], [$lead->column_id, (float) $lead->value]);
        $this->assertSame('🤖 Resumo: Cliente quer trocar o tamanho', DB::table('contact_notes')->where('contact_id', $this->contact['id'])->value('content'));
        $msg = DB::table('scheduled_messages')->first();
        $this->assertSame(['Oi Maria, deu certo?', 'pending', $channel], [$msg->body, $msg->status, $msg->channel_id]);
    }
}
