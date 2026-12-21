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

/** Carência pós-atendimento, feriados, pausa desfeita quando o cliente responde e horário da fila. */
class GraceAndHolidaysTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private array $channel;

    protected function setUp(): void
    {
        parent::setUp();
        config(['queue.default' => 'sync']);
        Http::fake(['*' => Http::response(['messages' => [['id' => 'wamid.OUT']]])]);
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Loja', 'slug' => 'loja', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $ch = Store::system()->insert('channels', ['tenant_id' => $this->tenant, 'name' => 'Oficial', 'type' => 'waba', 'status' => 'active',
            'config' => ['phone_number_id' => 'PN1', 'access_token' => 'EAAG', 'business_account_id' => 'WABA1'],
            'chatbot_config' => ['offline_message' => 'Hoje estamos fechados.']]);
        $this->channel = Store::system()->find('channels', $ch['id']);
    }

    private function inbound(string $id, string $text = 'Oi'): void
    {
        app(InboundMessageService::class)->handle(new InboundMessage($this->channel, $id, '5511999990001', $text, 'Bruno'));
    }

    private function tickets(): array
    {
        return DB::table('tickets')->where('tenant_id', $this->tenant)->orderBy('created_at')->get()->all();
    }

    public function test_carencia_reabre_o_mesmo_atendimento_com_quem_atendeu(): void
    {
        DB::table('tenants')->where('id', $this->tenant)->update(['reopen_grace_minutes' => 30]);
        $this->inbound('wamid.1');
        $agent = Schema::newId();
        DB::table('users')->insert(['id' => $agent, 'name' => 'Ana', 'email' => 'ana@loja.dev', 'password' => bcrypt('segredo123'), 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $agent, 'tenant_id' => $this->tenant, 'full_name' => 'Ana']);
        $first = $this->tickets()[0];
        DB::table('tickets')->where('id', $first->id)->update(['status' => 'closed', 'closed_at' => now()->subMinutes(10), 'assigned_to' => $agent, 'close_reason' => 'Resolvido']);

        $this->inbound('wamid.2', 'Esqueci de perguntar');

        $all = $this->tickets();
        $this->assertCount(1, $all);
        $this->assertSame('open', $all[0]->status);
        $this->assertSame($agent, $all[0]->assigned_to);
        $this->assertNull($all[0]->close_reason);
    }

    public function test_sem_carencia_ou_fora_dela_abre_novo(): void
    {
        $this->inbound('wamid.1');
        DB::table('tickets')->update(['status' => 'closed', 'closed_at' => now()->subMinutes(10)]);
        $this->inbound('wamid.2');
        $this->assertCount(2, $this->tickets());

        DB::table('tenants')->where('id', $this->tenant)->update(['reopen_grace_minutes' => 5]);
        DB::table('tickets')->update(['status' => 'closed', 'closed_at' => now()->subMinutes(10)]);
        $this->inbound('wamid.3');
        $this->assertCount(3, $this->tickets());
    }

    public function test_feriado_responde_como_fora_do_horario(): void
    {
        $today = now()->setTimezone((string) config('app.business_timezone', 'America/Sao_Paulo'));
        DB::table('holidays')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'date' => $today->copy()->subYears(3)->toDateString(), 'name' => 'Aniversário da loja', 'every_year' => true]);

        $this->inbound('wamid.1');

        $ticket = $this->tickets()[0];
        $this->assertContains('Hoje estamos fechados.', DB::table('messages')->where('ticket_id', $ticket->id)->where('is_from_contact', false)->pluck('content')->all());
    }

    public function test_cliente_respondendo_tira_a_pausa(): void
    {
        $this->inbound('wamid.1');
        DB::table('tickets')->update(['paused_at' => now()]);
        $this->inbound('wamid.2', 'Voltei');
        $this->assertNull($this->tickets()[0]->paused_at);
    }

    public function test_robo_desligado_para_o_contato_nao_responde(): void
    {
        Store::system()->update('channels', $this->channel['id'], ['chatbot_config' => ['greeting_message' => 'Oi! Sou o robô.']]);
        $this->channel = Store::system()->find('channels', $this->channel['id']);
        $this->inbound('wamid.1');
        $this->assertSame(1, DB::table('messages')->where('is_from_contact', false)->count());

        DB::table('contacts')->update(['bot_disabled' => true]);
        DB::table('tickets')->update(['status' => 'closed', 'closed_at' => now()->subDay()]);
        $this->inbound('wamid.2');
        $this->assertCount(2, $this->tickets());
        $this->assertSame(1, DB::table('messages')->where('is_from_contact', false)->count());
    }
}
