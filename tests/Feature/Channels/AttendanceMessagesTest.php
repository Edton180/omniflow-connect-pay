<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Channels;

use App\Data\Schema;
use App\Data\Store;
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

    private function inbound(string $id, string $from, string $name): array
    {
        app(InboundMessageService::class)->handle(new InboundMessage($this->channel, $id, $from, 'Oi, quero pedir uma pizza', $name));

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
}
