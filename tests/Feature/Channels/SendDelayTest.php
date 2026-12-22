<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Channels;

use App\Data\Schema;
use App\Data\Store;
use App\Data\Viewer;
use App\Functions\FunctionException;
use App\Functions\MessageAction;
use App\Services\Channels\ChannelManager;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Http\Request as HttpRequest;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/** Tempo de segurança no envio (cancelar e juntar mensagens) e encaminhar mensagem. */
class SendDelayTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private string $ticket;

    private Viewer $agent;

    protected function setUp(): void
    {
        parent::setUp();
        config(['queue.default' => 'database']);
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Empresa', 'slug' => 'empresa', 'is_active' => true,
            'send_delay_seconds' => 10, 'send_delay_group' => true, 'created_at' => now(), 'updated_at' => now()]);
        $db = Store::system();
        $db->insert('channels', ['tenant_id' => $this->tenant, 'name' => 'Z', 'type' => 'zapi', 'status' => 'active',
            'config' => ['instance_id' => 'INST', 'token' => 'TOK', 'client_token' => 'CT']]);
        $c = $db->insert('contacts', ['tenant_id' => $this->tenant, 'name' => 'Cliente', 'phone' => '5511988887777']);
        $this->ticket = $db->insert('tickets', ['tenant_id' => $this->tenant, 'contact_id' => $c['id'], 'channel' => 'zapi', 'status' => 'open'])['id'];
        $this->agent = new Viewer;
        $this->agent->id = Schema::newId();
        DB::table('users')->insert(['id' => $this->agent->id, 'name' => 'Ana', 'email' => 'ana@empresa.test', 'password' => 'x', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $this->agent->tenantIds = [$this->tenant];
        Http::fake(['*' => Http::response(['zaapId' => 'Z0', 'messageId' => 'ZOUT1'])]);
    }

    private function type(string $text): array
    {
        return Store::system()->insert('messages', ['ticket_id' => $this->ticket, 'sender_id' => $this->agent->id,
            'content' => $text, 'is_from_contact' => false, 'status' => 'sending']);
    }

    private function act(array $body): array
    {
        return app(MessageAction::class)->handle(HttpRequest::create('/', 'POST', $body), $this->agent);
    }

    /** Faz o tempo de segurança acabar já. */
    private function expire(string $id): void
    {
        $row = Store::system()->find('messages', $id);
        DB::table('messages')->where('id', $id)->update(['payload' => json_encode(['hold_until' => now()->utc()->subSecond()->format('Y-m-d\TH:i:s\Z')] + $row['payload'])]);
    }

    public function test_mensagem_espera_e_pode_ser_cancelada(): void
    {
        $m = $this->type('Oi');
        $this->assertNotEmpty($m['payload']['hold_until']);

        $this->act(['action' => 'cancel_send', 'messageId' => $m['id']]);
        $this->expire($m['id']);
        app(ChannelManager::class)->deliver($m['id']);

        $row = Store::system()->find('messages', $m['id']);
        $this->assertSame('cancelled', $row['status']);
        $this->assertSame('cancelled', $row['payload']['deleted_scope']);
        Http::assertNothingSent();
    }

    public function test_nao_cancela_depois_de_enviada(): void
    {
        $m = $this->type('Oi');
        $this->expire($m['id']);
        app(ChannelManager::class)->deliver($m['id']);
        $this->assertSame('sent', Store::system()->find('messages', $m['id'])['status']);

        $this->expectException(FunctionException::class);
        $this->act(['action' => 'cancel_send', 'messageId' => $m['id']]);
    }

    public function test_textos_seguidos_saem_numa_mensagem(): void
    {
        $a = $this->type('Bom dia');
        $b = $this->type('Tudo bem?');
        $this->expire($a['id']);
        $this->expire($b['id']);
        app(ChannelManager::class)->deliver($b['id']); // não é a primeira: espera a primeira
        Http::assertNothingSent();
        app(ChannelManager::class)->deliver($a['id']);

        Http::assertSentCount(1);
        Http::assertSent(fn (Request $r) => ($r['message'] ?? '') === "Bom dia\nTudo bem?");
        $this->assertSame('sent', Store::system()->find('messages', $b['id'])['status']);
    }

    public function test_cancelar_a_primeira_do_grupo_nao_trava_as_outras(): void
    {
        $a = $this->type('Errado');
        $b = $this->type('Certo');
        $this->act(['action' => 'cancel_send', 'messageId' => $a['id']]);
        $this->expire($b['id']);
        app(ChannelManager::class)->deliver($b['id']);

        Http::assertSent(fn (Request $r) => ($r['message'] ?? '') === 'Certo');
    }

    public function test_dois_jobs_da_mesma_mensagem_enviam_uma_vez(): void
    {
        $m = $this->type('Oi');
        $this->expire($m['id']);
        $stale = Store::system()->find('messages', $m['id']);
        app(ChannelManager::class)->deliver($m['id']);
        DB::table('messages')->where('id', $m['id'])->update(['status' => 'sending']); // segundo job leu antes do envio
        $this->assertNull(\App\Services\Channels\SendDelay::group($stale));
        $this->assertNull(\App\Services\Channels\SendDelay::group(Store::system()->find('messages', $m['id'])));
        Http::assertSentCount(1);
    }

    public function test_encaminhar_copia_para_outra_conversa(): void
    {
        $db = Store::system();
        $m = $db->insert('messages', ['ticket_id' => $this->ticket, 'content' => 'Segue o boleto', 'is_from_contact' => true, 'status' => 'received']);
        $c2 = $db->insert('contacts', ['tenant_id' => $this->tenant, 'name' => 'Outro', 'phone' => '5511977776666']);
        $t2 = $db->insert('tickets', ['tenant_id' => $this->tenant, 'contact_id' => $c2['id'], 'channel' => 'zapi', 'status' => 'open']);

        $this->act(['action' => 'forward', 'messageId' => $m['id'], 'ticketId' => $t2['id']]);

        $copy = DB::table('messages')->where('ticket_id', $t2['id'])->first();
        $this->assertSame('Segue o boleto', $copy->content);
        $this->assertSame($this->agent->id, $copy->sender_id);
        $this->assertSame($m['id'], json_decode($copy->payload, true)['forwarded_from']);
    }

    public function test_nao_encaminha_para_conversa_que_o_atendente_nao_ve(): void
    {
        $db = Store::system();
        DB::table('tenants')->where('id', $this->tenant)->update(['ticket_visibility' => 'own']);
        DB::table('profiles')->insert(['id' => $this->agent->id, 'tenant_id' => $this->tenant, 'full_name' => 'Ana']);
        DB::table('tickets')->where('id', $this->ticket)->update(['assigned_to' => $this->agent->id]);
        $m = $db->insert('messages', ['ticket_id' => $this->ticket, 'content' => 'Oi', 'is_from_contact' => true, 'status' => 'received']);
        $c2 = $db->insert('contacts', ['tenant_id' => $this->tenant, 'name' => 'De outro', 'phone' => '5511966665555']);
        $hidden = $db->insert('tickets', ['tenant_id' => $this->tenant, 'contact_id' => $c2['id'], 'channel' => 'zapi', 'status' => 'open']);

        try {
            $this->act(['action' => 'forward', 'messageId' => $m['id'], 'ticketId' => $hidden['id']]);
            $this->fail('Encaminhou para conversa escondida');
        } catch (FunctionException) {
        }
        $this->assertSame(0, DB::table('messages')->where('ticket_id', $hidden['id'])->count());
    }
}
