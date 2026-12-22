<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\EvolutionGo;

use App\Data\Store;
use App\Data\Viewer;
use App\Services\Broadcast\BroadcastService;
use App\Services\EvolutionGo\EvolutionGoProvisioner;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

/** Envios iniciados pelo servidor: API externa, mensagens agendadas e disparos em massa. */
class OutboundTest extends EvolutionGoTestCase
{
    private string $tenant;

    private array $channel;

    protected function setUp(): void
    {
        parent::setUp();
        $this->fakeApi(loggedIn: true);
        $this->tenant = $this->tenant();
        app(EvolutionGoProvisioner::class)->run();
        $this->channel = Store::system()->first('channels', ['type' => 'evolution_go']);
    }

    private function token(): string
    {
        $token = 'of_'.Str::random(40);
        DB::table('api_tokens')->insert(['id' => (string) Str::uuid(), 'tenant_id' => $this->tenant, 'name' => 'teste', 'token_hash' => hash('sha256', $token), 'last_four' => substr($token, -4)]);

        return $token;
    }

    public function test_api_envia_mensagem_e_cria_contato_e_ticket(): void
    {
        $h = ['Authorization' => 'Bearer '.$this->token()];
        $this->getJson('/api/v1/canais')->assertUnauthorized();
        $this->getJson('/api/v1/canais', ['Authorization' => 'Bearer of_errado'])->assertUnauthorized();

        $res = $this->postJson('/api/v1/mensagens', ['to' => '+55 (11) 98888-7777', 'message' => 'Seu pedido saiu', 'name' => 'Maria'], $h)->assertCreated();
        $msg = Store::system()->find('messages', $res->json('data.message_id'));
        $this->assertSame('sent', $msg['status']);
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/send/text') && $r['number'] === '5511988887777' && $r['text'] === 'Seu pedido saiu');

        // segunda mensagem usa o mesmo contato e o mesmo ticket aberto
        $again = $this->postJson('/api/v1/mensagens', ['to' => '5511988887777', 'message' => 'Chegou?'], $h)->assertCreated();
        $this->assertSame($res->json('data.ticket_id'), $again->json('data.ticket_id'));
        $this->assertSame(1, DB::table('contacts')->where('tenant_id', $this->tenant)->count());

        $this->getJson('/api/v1/mensagens/'.$res->json('data.message_id'), $h)->assertOk()->assertJsonPath('data.status', 'sent');
        $this->getJson('/api/v1/contatos?busca=Maria', $h)->assertOk()->assertJsonPath('meta.total', 1);
        $this->getJson('/api/v1/tickets?status=open', $h)->assertOk()->assertJsonPath('meta.total', 1);
        $this->patchJson('/api/v1/tickets/'.$res->json('data.ticket_id'), ['status' => 'closed'], $h)->assertOk()->assertJsonPath('data.status', 'closed');
        $this->postJson('/api/v1/mensagens', ['to' => 'abc', 'message' => 'x'], $h)->assertStatus(422);

        // token de outra empresa não vê estes dados
        $other = $this->tenant();
        $t2 = 'of_'.Str::random(40);
        DB::table('api_tokens')->insert(['id' => (string) Str::uuid(), 'tenant_id' => $other, 'name' => 'x', 'token_hash' => hash('sha256', $t2), 'last_four' => 'abcd']);
        $this->getJson('/api/v1/mensagens/'.$res->json('data.message_id'), ['Authorization' => 'Bearer '.$t2])->assertNotFound();
        $this->getJson('/api/v1/contatos', ['Authorization' => 'Bearer '.$t2])->assertJsonPath('meta.total', 0);
    }

    public function test_mensagem_agendada_sai_no_horario(): void
    {
        $contact = Store::system()->insert('contacts', ['tenant_id' => $this->tenant, 'name' => 'Ana', 'phone' => '5511977776666']);
        $later = (string) Str::uuid();
        $due = (string) Str::uuid();
        foreach ([[$later, now()->addHour()], [$due, now()->subMinute()]] as [$id, $at]) {
            DB::table('scheduled_messages')->insert(['id' => $id, 'tenant_id' => $this->tenant, 'contact_id' => $contact['id'], 'channel_id' => $this->channel['id'], 'body' => 'Lembrete', 'send_at' => $at, 'status' => 'pending']);
        }
        $this->artisan('messages:send-scheduled')->assertSuccessful();
        $this->assertSame('sent', DB::table('scheduled_messages')->where('id', $due)->value('status'));
        $this->assertSame('pending', DB::table('scheduled_messages')->where('id', $later)->value('status'));
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/send/text') && $r['number'] === '5511977776666');
    }

    public function test_agendada_personaliza_e_comeca_fluxo(): void
    {
        $contact = Store::system()->insert('contacts', ['tenant_id' => $this->tenant, 'name' => 'Ana Souza', 'phone' => '5511977776666']);
        $flow = (string) Str::uuid();
        DB::table('flows')->insert(['id' => $flow, 'tenant_id' => $this->tenant, 'name' => 'Retorno', 'is_active' => false, 'trigger_type' => 'keyword', 'trigger_value' => 'x',
            'channel_ids' => json_encode([]), 'execution_count' => 0, 'priority' => 0,
            'nodes' => json_encode([['id' => 's', 'type' => 'start', 'data' => []], ['id' => 'm', 'type' => 'message', 'data' => ['text' => 'Voltou, {first_name}?']]]),
            'edges' => json_encode([['source' => 's', 'target' => 'm']])]);
        $other = $this->tenant();
        $alien = (string) Str::uuid();
        DB::table('flows')->insert(['id' => $alien, 'tenant_id' => $other, 'name' => 'Outra', 'is_active' => true, 'trigger_type' => 'new_ticket', 'channel_ids' => '[]', 'execution_count' => 0, 'priority' => 0,
            'nodes' => json_encode([['id' => 's', 'type' => 'start', 'data' => []]]), 'edges' => '[]']);
        $agent = (string) Str::uuid();
        DB::table('users')->insert(['id' => $agent, 'name' => 'Agente', 'email' => 'agente@loja.test', 'password' => 'x']);
        $rows = ['text' => ['body' => 'Oi {{primeiro_nome}}!'], 'flow' => ['flow_id' => $flow, 'created_by' => $agent], 'alien' => ['flow_id' => $alien]];
        foreach ($rows as $id => $extra) {
            DB::table('scheduled_messages')->insert($extra + ['id' => $ids[$id] = (string) Str::uuid(), 'tenant_id' => $this->tenant, 'contact_id' => $contact['id'], 'channel_id' => $this->channel['id'], 'send_at' => now()->subMinute(), 'status' => 'pending']);
        }

        $this->artisan('messages:send-scheduled')->assertSuccessful();

        $this->assertSame('sent', DB::table('scheduled_messages')->where('id', $ids['text'])->value('status'));
        $this->assertSame('sent', DB::table('scheduled_messages')->where('id', $ids['flow'])->value('status'));
        $this->assertSame('failed', DB::table('scheduled_messages')->where('id', $ids['alien'])->value('status'));
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/send/text') && $r['text'] === 'Oi Ana!');
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/send/text') && $r['text'] === 'Voltou, Ana?');
        $this->assertSame(1, (int) DB::table('flows')->where('id', $flow)->value('execution_count'));
        // o fluxo roda numa conversa sem dono: a resposta do cliente volta para o robô
        $ticket = DB::table('scheduled_messages')->where('id', $ids['flow'])->value('ticket_id');
        $this->assertNull(DB::table('tickets')->where('id', $ticket)->value('assigned_to'));
    }

    public function test_disparo_em_massa_personaliza_e_respeita_pausa(): void
    {
        $ids = [];
        foreach (['Ana Souza' => '5511911110000', 'Bruno Lima' => '5511922220000'] as $name => $phone) {
            $ids[] = Store::system()->insert('contacts', ['tenant_id' => $this->tenant, 'name' => $name, 'phone' => $phone])['id'];
        }
        $viewer = Viewer::service();
        $svc = app(BroadcastService::class);
        $c = $svc->create($viewer, ['tenant_id' => $this->tenant, 'channel_id' => $this->channel['id'], 'message' => 'Oi {{primeiro_nome}}!', 'interval_seconds' => 1, 'contact_ids' => $ids]);
        $this->assertSame('running', $c['status']);

        $svc->setStatus($c['id'], 'pause');
        $this->assertSame(0, $svc->run(5));

        $svc->setStatus($c['id'], 'resume');
        $svc->run(10);
        $done = $svc->campaign($c['id']);
        $this->assertSame('completed', $done['status']);
        $this->assertSame(2, (int) $done['sent_count']);
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/send/text') && $r['text'] === 'Oi Ana!');
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/send/text') && $r['text'] === 'Oi Bruno!');
    }
}
