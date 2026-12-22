<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Channels;

use App\Data\DataException;
use App\Data\Schema;
use App\Data\Store;
use App\Data\Viewer;
use App\Services\Channels\InboundMessage;
use App\Services\Channels\InboundMessageService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/**
 * Mensagens do atendimento por canal: saudação de quem assume, transferência, posição na fila,
 * despedida e encerramento automático das conversas paradas.
 */
class AttendanceMessagesTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private array $channel;

    private string $agent;

    private string $other;

    private string $sales;

    private string $support;

    protected function setUp(): void
    {
        parent::setUp();
        config(['queue.default' => 'sync']);
        Http::fake(['*' => Http::response(['messages' => [['id' => 'wamid.OUT']]])]);

        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Pizzaria', 'slug' => 'pizzaria', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $this->agent = $this->profile('Carla');
        $this->other = $this->profile('Diego');
        $this->sales = Schema::newId();
        $this->support = Schema::newId();
        DB::table('queues')->insert([
            ['id' => $this->sales, 'tenant_id' => $this->tenant, 'name' => 'Vendas'],
            ['id' => $this->support, 'tenant_id' => $this->tenant, 'name' => 'Suporte'],
        ]);
        $ch = Store::system()->insert('channels', ['tenant_id' => $this->tenant, 'name' => 'Oficial', 'type' => 'waba', 'status' => 'active',
            'config' => ['phone_number_id' => 'PN1', 'access_token' => 'EAAG', 'business_account_id' => 'WABA1'],
            'chatbot_config' => [
                'accept_message' => 'Olá, {nome}! Sou {atendente} e vou te atender.',
                'transfer_message' => '{nome}, você foi transferido para {fila}.',
                'queue_position_message' => 'Você é o {posicao}º da fila.',
                'close_message' => 'Obrigado pelo contato, {nome}!',
                'auto_close_minutes' => 30,
                'auto_close_message' => 'Encerramos por falta de resposta.',
            ]]);
        $this->channel = Store::system()->find('channels', $ch['id']);
    }

    private function profile(string $name): string
    {
        $id = Schema::newId();
        DB::table('users')->insert(['id' => $id, 'name' => $name, 'email' => strtolower($name).'@pizzaria.dev', 'password' => bcrypt('segredo123'), 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $id, 'tenant_id' => $this->tenant, 'full_name' => $name, 'created_at' => now(), 'updated_at' => now()]);

        return $id;
    }

    private function inbound(string $id, string $from, string $name, string $text = 'Oi, quero pedir uma pizza', ?string $media = null): array
    {
        app(InboundMessageService::class)->handle(new InboundMessage($this->channel, $id, $from, $text, $name, $media, $media ? 'image' : null));

        return Store::system()->first('tickets', ['contact_id' => DB::table('contacts')->where('phone', $from)->value('id')]);
    }

    private function sent(string $ticketId): array
    {
        return DB::table('messages')->where('ticket_id', $ticketId)->where('is_from_contact', false)->orderBy('created_at')->pluck('content')->all();
    }

    public function test_posicao_na_fila_ao_abrir_a_conversa(): void
    {
        $first = $this->inbound('wamid.1', '5511999990001', 'Bruno');
        $second = $this->inbound('wamid.2', '5511999990002', 'Ana');

        $this->assertContains('Você é o 1º da fila.', $this->sent($first['id']));
        $this->assertContains('Você é o 2º da fila.', $this->sent($second['id']));
    }

    public function test_saudacao_ao_assumir_e_aviso_de_transferencia(): void
    {
        $ticket = $this->inbound('wamid.1', '5511999990001', 'Bruno');
        $db = Store::system();

        $db->update('tickets', $ticket['id'], ['assigned_to' => $this->agent, 'status' => 'in_progress']);
        $this->assertContains('Olá, Bruno! Sou Carla e vou te atender.', $this->sent($ticket['id']));

        // Outro atendente assume: transferência + saudação do novo
        $db->update('tickets', $ticket['id'], ['assigned_to' => $this->other]);
        $sent = $this->sent($ticket['id']);
        $this->assertContains('Olá, Bruno! Sou Diego e vou te atender.', $sent);

        // Troca de fila
        $db->update('tickets', $ticket['id'], ['queue_id' => $this->sales]);
        $db->update('tickets', $ticket['id'], ['queue_id' => $this->support]);
        $this->assertContains('Bruno, você foi transferido para Suporte.', $this->sent($ticket['id']));
    }

    public function test_despedida_ao_encerrar(): void
    {
        $ticket = $this->inbound('wamid.1', '5511999990001', 'Bruno');
        Store::system()->update('tickets', $ticket['id'], ['status' => 'closed']);

        $this->assertSame('Obrigado pelo contato, Bruno!', last($this->sent($ticket['id'])));
    }

    public function test_atendimento_oculto_encerra_sem_despedida_e_o_proximo_encerramento_volta_a_ter(): void
    {
        $ticket = $this->inbound('wamid.1', '5511999990001', 'Bruno');
        $db = Store::system();
        $db->update('tickets', $ticket['id'], ['status' => 'closed', 'bot_state' => ['hidden_at' => '2026-12-22T10:00:00Z']]);
        $this->assertNotContains('Obrigado pelo contato, Bruno!', $this->sent($ticket['id']));

        // Reaberto e encerrado de novo do jeito normal: despedida volta
        $db->update('tickets', $ticket['id'], ['status' => 'open']);
        $db->update('tickets', $ticket['id'], ['status' => 'closed']);
        $this->assertSame('Obrigado pelo contato, Bruno!', last($this->sent($ticket['id'])));
    }

    public function test_nota_interna_nao_assume_a_conversa(): void
    {
        $ticket = $this->inbound('wamid.1', '5511999990001', 'Bruno');
        $db = Store::system();
        $db->update('tickets', $ticket['id'], ['assigned_to' => null]);
        $db->insert('messages', ['ticket_id' => $ticket['id'], 'sender_id' => $this->agent, 'content' => 'Cliente VIP', 'is_private' => true, 'is_from_contact' => false, 'status' => 'sent']);
        $this->assertNull(DB::table('tickets')->where('id', $ticket['id'])->value('assigned_to'));

        $db->insert('messages', ['ticket_id' => $ticket['id'], 'sender_id' => $this->agent, 'content' => 'Oi!', 'is_from_contact' => false, 'status' => 'sent']);
        $this->assertSame($this->agent, DB::table('tickets')->where('id', $ticket['id'])->value('assigned_to'));
    }

    public function test_encerra_sozinho_a_conversa_parada_uma_vez_so(): void
    {
        $stale = $this->inbound('wamid.1', '5511999990001', 'Bruno');
        $fresh = $this->inbound('wamid.2', '5511999990002', 'Ana');
        $old = now()->utc()->subHour()->format('Y-m-d H:i:s.u');
        DB::table('tickets')->where('id', $stale['id'])->update(['updated_at' => $old]);
        DB::table('messages')->where('ticket_id', $stale['id'])->update(['created_at' => $old]);

        $this->artisan('tickets:auto-close')->assertSuccessful();
        $this->artisan('tickets:auto-close')->assertSuccessful();

        $this->assertSame('closed', DB::table('tickets')->where('id', $stale['id'])->value('status'));
        $this->assertNotSame('closed', DB::table('tickets')->where('id', $fresh['id'])->value('status'));
        $sent = $this->sent($stale['id']);
        $this->assertSame(1, count(array_keys($sent, 'Encerramos por falta de resposta.', true)));
        $this->assertNotContains('Obrigado pelo contato, Bruno!', $sent);
    }

    public function test_canal_sem_mensagens_configuradas_nao_envia_nada_novo(): void
    {
        Store::system()->update('channels', $this->channel['id'], ['chatbot_config' => ['greeting_message' => 'Oi!']]);
        $this->channel = Store::system()->find('channels', $this->channel['id']);

        $ticket = $this->inbound('wamid.1', '5511999990001', 'Bruno');
        Store::system()->update('tickets', $ticket['id'], ['assigned_to' => $this->agent]);
        Store::system()->update('tickets', $ticket['id'], ['status' => 'closed']);

        $this->assertSame(['Oi!'], $this->sent($ticket['id']));
    }

    public function test_respostas_automaticas_desligadas_nao_mandam_nada_ao_contato(): void
    {
        $this->configure(['is_active' => false, 'greeting_message' => 'Oi!', 'queue_position_message' => 'Você é o {posicao}º.',
            'default_reply_message' => 'Já te respondemos.', 'accept_message' => 'Sou {atendente}.']);

        $ticket = $this->inbound('wamid.1', '5511999990001', 'Bruno');
        $this->inbound('wamid.2', '5511999990001', 'Bruno', 'Alguém aí?');
        $this->assertSame([], $this->sent($ticket['id']));

        // O que o atendente faz continua valendo
        Store::system()->update('tickets', $ticket['id'], ['assigned_to' => $this->agent]);
        $this->assertNotSame([], $this->sent($ticket['id']));
    }

    public function test_saudacao_em_branco_nao_e_enviada(): void
    {
        $this->configure(['greeting_message' => '   ', 'is_active' => true]);
        $ticket = $this->inbound('wamid.1', '5511999990001', 'Bruno');
        $this->assertSame(['Você é o 1º da fila.'], $this->sent($ticket['id']));
    }

    private function configure(array $extra): void
    {
        $cfg = array_merge((array) $this->channel['chatbot_config'], $extra);
        Store::system()->update('channels', $this->channel['id'], ['chatbot_config' => $cfg]);
        $this->channel = Store::system()->find('channels', $this->channel['id']);
    }

    public function test_resposta_padrao_sem_repetir_e_com_texto_proprio_para_arquivo(): void
    {
        $this->configure(['default_reply_message' => 'Já te respondemos, {nome}.', 'default_media_reply_message' => 'Recebemos seu arquivo.']);

        $ticket = $this->inbound('wamid.1', '5511999990001', 'Bruno');
        $this->assertNotContains('Já te respondemos, Bruno.', $this->sent($ticket['id']), 'A primeira mensagem recebe a saudação, não a resposta padrão.');

        $this->inbound('wamid.2', '5511999990001', 'Bruno', 'Alguém aí?');
        $this->inbound('wamid.3', '5511999990001', 'Bruno', 'Oi?');
        $sent = $this->sent($ticket['id']);
        $this->assertSame(1, count(array_keys($sent, 'Já te respondemos, Bruno.', true)));

        // Passou o intervalo: o arquivo recebe a resposta própria
        DB::table('tickets')->where('id', $ticket['id'])->update(['bot_state' => json_encode(['default_reply_at' => time() - 3600])]);
        $this->inbound('wamid.4', '5511999990001', 'Bruno', '', 'https://cdn.test/foto.jpg');
        $this->assertSame('Recebemos seu arquivo.', last($this->sent($ticket['id'])));

        // Com atendente, nada de resposta padrão
        DB::table('tickets')->where('id', $ticket['id'])->update(['bot_state' => null]);
        Store::system()->update('tickets', $ticket['id'], ['assigned_to' => $this->agent, 'status' => 'in_progress']);
        $before = count($this->sent($ticket['id']));
        $this->inbound('wamid.5', '5511999990001', 'Bruno', 'Obrigado');
        $this->assertCount($before, $this->sent($ticket['id']));
    }

    public function test_canal_exige_etiqueta_para_o_atendente_encerrar(): void
    {
        $this->configure(['require_tag_to_close' => true]);
        $ticket = $this->inbound('wamid.1', '5511999990001', 'Bruno');
        Store::system()->update('tickets', $ticket['id'], ['assigned_to' => $this->agent, 'status' => 'in_progress']);
        $agent = Store::as(new Viewer($this->agent));

        try {
            $agent->update('tickets', $ticket['id'], ['status' => 'closed']);
            $this->fail('Encerrou sem etiqueta.');
        } catch (DataException $e) {
            $this->assertSame(422, $e->status);
        }
        $this->assertSame('in_progress', DB::table('tickets')->where('id', $ticket['id'])->value('status'));

        DB::table('contacts')->where('id', $ticket['contact_id'])->update(['tags' => json_encode(['pedido'])]);
        $agent->update('tickets', $ticket['id'], ['status' => 'closed']);
        $this->assertSame('closed', DB::table('tickets')->where('id', $ticket['id'])->value('status'));
    }

    public function test_parabens_no_aniversario_uma_vez_por_ano(): void
    {
        $this->configure(['birthday_message' => 'Feliz aniversário, {primeiro_nome}! {idade} anos!']);
        $ticket = $this->inbound('wamid.1', '5511999990001', 'Bruno Lima');
        $this->inbound('wamid.2', '5511999990002', 'Ana');
        $today = now()->setTimezone((string) config('app.business_timezone'));
        DB::table('contacts')->where('id', $ticket['contact_id'])->update(['birth_date' => $today->copy()->subYears(30)->format('Y-m-d')]);
        DB::table('contacts')->where('phone', '5511999990002')->update(['birth_date' => $today->copy()->subYears(20)->addDays(2)->format('Y-m-d')]);

        $this->artisan('contacts:birthdays')->assertSuccessful();
        $this->artisan('contacts:birthdays')->assertSuccessful();

        $all = DB::table('messages')->where('is_from_contact', false)->pluck('content')->all();
        $this->assertSame(1, count(array_keys($all, 'Feliz aniversário, Bruno! 30 anos!', true)));
        $this->assertCount(1, array_filter($all, fn ($m) => str_starts_with((string) $m, 'Feliz aniversário')));

        // O envio falhou (canal fora do ar): a rodada seguinte tenta de novo, até o limite de tentativas
        DB::table('messages')->where('content', 'Feliz aniversário, Bruno! 30 anos!')->update(['status' => 'failed']);
        $this->artisan('contacts:birthdays')->assertSuccessful();
        $this->assertSame(2, DB::table('messages')->where('content', 'Feliz aniversário, Bruno! 30 anos!')->count());
    }

    public function test_aniversarios_alem_do_limite_saem_na_rodada_seguinte(): void
    {
        $this->configure(['birthday_message' => 'Parabéns, {nome}!']);
        $today = now()->setTimezone((string) config('app.business_timezone'))->subYears(25)->format('Y-m-d');
        foreach (['Ana', 'Bia', 'Caio'] as $i => $name) {
            $t = $this->inbound('wamid.'.$i, '551199999000'.$i, $name);
            DB::table('contacts')->where('id', $t['contact_id'])->update(['birth_date' => $today]);
        }

        $this->artisan('contacts:birthdays', ['--limite' => 2])->assertSuccessful();
        $this->artisan('contacts:birthdays', ['--limite' => 2])->assertSuccessful();

        $sent = DB::table('messages')->where('content', 'like', 'Parabéns, %')->pluck('content')->sort()->values()->all();
        $this->assertSame(['Parabéns, Ana!', 'Parabéns, Bia!', 'Parabéns, Caio!'], $sent);
    }
}
