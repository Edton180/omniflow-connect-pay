<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\EvolutionGo;

use App\Data\Store;
use App\Services\Channels\ChannelCredentials;
use App\Services\EvolutionGo\EvolutionGoProvisioner;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;

class WebhookTest extends EvolutionGoTestCase
{
    private array $channel;

    private string $url;

    protected function setUp(): void
    {
        parent::setUp();
        $this->fakeApi(loggedIn: true);
        $this->tenant();
        app(EvolutionGoProvisioner::class)->run();
        $this->channel = Store::system()->first('channels', ['type' => 'evolution_go']);
        $creds = ChannelCredentials::get($this->channel);
        $this->url = '/api/webhooks/evolution-go/'.$this->channel['id'].'/'.$creds['webhook_secret'];
    }

    private function messagePayload(array $overrides = [], array $message = ['conversation' => 'Olá, quero um orçamento']): array
    {
        $creds = ChannelCredentials::get($this->channel);

        return [
            'event' => 'Message',
            'instanceId' => $this->channel['config']['instance_id'],
            'instanceName' => $this->channel['config']['instance_name'],
            'instanceToken' => $creds['instance_token'],
            'data' => [
                'Info' => array_merge([
                    'Chat' => '5511988887777@s.whatsapp.net',
                    'Sender' => '5511988887777@s.whatsapp.net',
                    'IsFromMe' => false,
                    'IsGroup' => false,
                    'ID' => '3EB0C5A277F7F9B6C599',
                    'PushName' => 'Maria Cliente',
                    'Timestamp' => '2026-10-31T12:00:00Z',
                ], $overrides),
                'Message' => $message,
            ],
        ];
    }

    public function test_mensagem_recebida_cria_contato_ticket_e_mensagem(): void
    {
        $this->postJson($this->url, $this->messagePayload())->assertOk()->assertJson(['ok' => true]);

        $contact = Store::system()->first('contacts', ['phone' => '5511988887777']);
        $this->assertSame('Maria Cliente', $contact['name']);
        $this->assertSame('5511988887777@s.whatsapp.net', $contact['metadata']['whatsapp_jid']);

        $ticket = Store::system()->first('tickets', ['contact_id' => $contact['id']]);
        $this->assertSame($this->channel['id'], $ticket['channel_id']);
        $this->assertSame('evolution_go', $ticket['channel']);
        $this->assertSame('open', $ticket['status']);

        $msg = Store::system()->first('messages', ['ticket_id' => $ticket['id'], 'is_from_contact' => true]);
        $this->assertSame('Olá, quero um orçamento', $msg['content']);
        $this->assertSame('3EB0C5A277F7F9B6C599', $msg['external_message_id']);

        // tempo real para as telas
        $this->assertTrue(DB::table('realtime_events')->where('table_name', 'messages')->exists());
        $this->assertSame('processed', DB::table('webhook_logs')->value('status'));

        // repetição do mesmo evento não duplica
        $this->postJson($this->url, $this->messagePayload())->assertOk();
        $this->assertSame(1, DB::table('messages')->where('external_message_id', '3EB0C5A277F7F9B6C599')->count());
    }

    public function test_saudacao_automatica_sai_pela_evolution_go(): void
    {
        Store::system()->update('channels', $this->channel['id'], ['chatbot_config' => ['greeting_message' => 'Oi {name}, já vamos te atender!']]);
        $this->postJson($this->url, $this->messagePayload())->assertOk();

        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/send/text')
            && $r->data()['number'] === '5511988887777'
            && $r->data()['text'] === 'Oi Maria Cliente, já vamos te atender!');
        $bot = DB::table('messages')->where('is_from_contact', false)->first();
        $this->assertSame('sent', $bot->status);
        $this->assertStringStartsWith('3EB0SENT', $bot->external_message_id);
    }

    public function test_resposta_do_atendente_e_enviada_e_recibo_atualiza_status(): void
    {
        $this->postJson($this->url, $this->messagePayload())->assertOk();
        $ticket = Store::system()->first('tickets', []);

        // a tela grava a mensagem com status "sending"; o servidor envia
        $sent = Store::system()->insert('messages', [
            'ticket_id' => $ticket['id'], 'content' => 'Claro! Qual produto?', 'is_from_contact' => false, 'status' => 'sending',
        ]);
        $sent = Store::system()->find('messages', $sent['id']);
        $this->assertSame('sent', $sent['status']);
        $this->assertSame('evolution_go', $sent['external_channel']);

        $creds = ChannelCredentials::get($this->channel);
        $this->postJson($this->url, [
            'event' => 'Receipt', 'instanceToken' => $creds['instance_token'],
            'data' => ['Chat' => '5511988887777@s.whatsapp.net', 'IsGroup' => false, 'MessageIDs' => [$sent['external_message_id']], 'Type' => 'read'],
        ])->assertOk();
        $this->assertSame('read', Store::system()->find('messages', $sent['id'])['status']);

        // recibo de "entregue" depois de "lida" não rebaixa
        $this->postJson($this->url, [
            'event' => 'Receipt', 'data' => ['MessageIDs' => [$sent['external_message_id']], 'Type' => ''],
        ])->assertOk();
        $this->assertSame('read', Store::system()->find('messages', $sent['id'])['status']);

        // nota privada não sai para o WhatsApp
        $note = Store::system()->insert('messages', ['ticket_id' => $ticket['id'], 'content' => 'nota', 'is_from_contact' => false, 'is_private' => true, 'status' => 'sending']);
        $this->assertSame('sending', Store::system()->find('messages', $note['id'])['status']);
    }

    public function test_recursos_especiais_e_acoes_pela_evolution_go(): void
    {
        $this->postJson($this->url, $this->messagePayload())->assertOk();
        $ticket = Store::system()->first('tickets', []);
        $db = Store::system();
        $send = function (array $rich) use ($db, $ticket) {
            $m = $db->insert('messages', ['ticket_id' => $ticket['id'], 'content' => 'x', 'is_from_contact' => false, 'status' => 'sending', 'payload' => ['rich' => $rich]]);

            return $db->find('messages', $m['id']);
        };
        $this->assertSame('sent', $send(['type' => 'location', 'location' => ['latitude' => -23.5, 'longitude' => -46.6, 'name' => 'Loja']])['status']);
        $this->assertSame('sent', $send(['type' => 'contact', 'contact' => ['name' => 'Suporte', 'phone' => '5511900001111']])['status']);
        $this->assertSame('sent', $send(['type' => 'poll', 'poll' => ['question' => 'Gostou?', 'options' => ['Sim', 'Não']]])['status']);
        $this->assertSame('sent', $send(['type' => 'buttons', 'message' => 'Escolha', 'buttons' => [['title' => 'Comprar', 'id' => 'b1'], ['title' => 'Site', 'url' => 'https://loja.test']]])['status']);
        $this->assertSame('sent', $send(['type' => 'list', 'message' => 'Menu', 'listSections' => [['title' => 'Opções', 'rows' => [['id' => '1', 'title' => 'Pedidos']]]]])['status']);
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/send/location') && $r['latitude'] === -23.5);
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/send/contact') && $r['vcard']['phone'] === '5511900001111');
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/send/poll') && $r['options'] === ['Sim', 'Não']);
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/send/button') && $r['buttons'][0]['type'] === 'reply' && $r['buttons'][1]['type'] === 'url');
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/send/list') && $r['sections'][0]['rows'][0]['rowId'] === '1');
        // depois de responder, marca como lida a mensagem do cliente
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/message/markread'));

        // reação do cliente chega na mensagem
        $sent = DB::table('messages')->where('is_from_contact', false)->whereNotNull('external_message_id')->first();
        $this->postJson($this->url, $this->messagePayload(['ID' => 'REACT1'], ['reactionMessage' => ['key' => ['ID' => $sent->external_message_id], 'text' => '❤️']]))->assertOk();
        $this->assertSame('❤️', json_decode(DB::table('messages')->where('id', $sent->id)->value('payload'), true)['contact_reaction']);
    }

    public function test_midia_em_base64_e_salva_e_mensagem_do_celular_entra_como_enviada(): void
    {
        $png = base64_encode('fake-image-bytes');
        $this->postJson($this->url, $this->messagePayload(['ID' => 'IMG1'], [
            'imageMessage' => ['caption' => 'Foto do produto', 'mimetype' => 'image/jpeg'],
            'base64' => $png,
        ]))->assertOk();
        $msg = DB::table('messages')->where('external_message_id', 'IMG1')->first();
        $this->assertSame('image', $msg->media_type);
        $this->assertSame('Foto do produto', $msg->content);
        $this->assertStringStartsWith('https://omniflow.test/files/ticket-media/', $msg->media_url);
        $path = 'ticket-media/'.explode('/files/ticket-media/', $msg->media_url)[1];
        Storage::disk('public')->assertExists($path);

        $this->postJson($this->url, $this->messagePayload(['ID' => 'ME1', 'IsFromMe' => true], ['conversation' => 'respondi pelo celular']))->assertOk();
        $mine = DB::table('messages')->where('external_message_id', 'ME1')->first();
        $this->assertSame(0, (int) $mine->is_from_contact);
        $this->assertSame('Maria Cliente', Store::system()->first('contacts', ['phone' => '5511988887777'])['name']);
    }

    public function test_grupos_sao_ignorados(): void
    {
        $this->postJson($this->url, $this->messagePayload(['Chat' => '1203630@g.us', 'IsGroup' => true]))->assertOk();
        $this->assertSame(0, DB::table('messages')->count());
    }

    public function test_eventos_de_conexao_e_qr_code(): void
    {
        $this->postJson($this->url, ['event' => 'QRCode', 'data' => ['qrcode' => 'data:image/png;base64,QR', 'code' => '2@x', 'count' => 1, 'maxCount' => 5]])->assertOk();
        $ch = Store::system()->find('channels', $this->channel['id']);
        $this->assertSame('pending', $ch['status']);
        $this->assertSame('data:image/png;base64,QR', $ch['config']['qr_code']);

        $this->postJson($this->url, ['event' => 'Connected', 'data' => ['status' => 'open', 'jid' => '5511900001111:12@s.whatsapp.net', 'pushName' => 'Loja Centro']])->assertOk();
        $ch = Store::system()->find('channels', $this->channel['id']);
        $this->assertSame('active', $ch['status']);
        $this->assertSame('5511900001111', $ch['config']['phone']);
        $this->assertNull($ch['config']['qr_code']);

        $this->postJson($this->url, ['event' => 'LoggedOut', 'data' => ['reason' => 'Logged out']])->assertOk();
        $ch = Store::system()->find('channels', $this->channel['id']);
        $this->assertSame('inactive', $ch['status']);
        $this->assertSame('logged_out', $ch['config']['connection_state']);
    }

    public function test_recusa_segredo_ou_token_errado(): void
    {
        $this->postJson('/api/webhooks/evolution-go/'.$this->channel['id'].'/'.str_repeat('x', 48), $this->messagePayload())->assertForbidden();
        $payload = $this->messagePayload();
        $payload['instanceToken'] = 'outro-token';
        $this->postJson($this->url, $payload)->assertForbidden();
        $this->assertSame(0, DB::table('messages')->count());
    }

    public function test_webhook_global_acha_o_canal_pela_instancia(): void
    {
        $this->postJson('/api/webhooks/evolution-go', $this->messagePayload())->assertOk();
        $this->assertSame(1, DB::table('messages')->where('is_from_contact', true)->count());
    }

    public function test_webhook_global_exige_o_token_da_instancia(): void
    {
        $payload = $this->messagePayload();
        unset($payload['instanceToken']);
        $this->postJson('/api/webhooks/evolution-go', $payload)->assertForbidden();
        $payload['instanceToken'] = 'outro-token';
        $this->postJson('/api/webhooks/evolution-go', $payload)->assertForbidden();
        $this->assertSame(0, DB::table('messages')->count());
    }

    public function test_foto_de_perfil_e_buscada_e_guardada_no_servidor(): void
    {
        $this->postJson($this->url, $this->messagePayload())->assertOk();

        $contact = Store::system()->first('contacts', ['phone' => '5511988887777']);
        $this->assertStringStartsWith('https://omniflow.test/files/avatars/contatos/', (string) $contact['avatar_url']);
        $this->assertNotEmpty($contact['metadata']['avatar_checked_at'] ?? null);
        Storage::disk('public')->assertExists(substr(parse_url($contact['avatar_url'], PHP_URL_PATH), strlen('/files/')));

        // Nova mensagem logo depois: não consulta a foto de novo
        $before = collect($this->calls)->where(0, '/user/avatar')->count();
        $this->postJson($this->url, $this->messagePayload(['ID' => '3EB0OUTRA']))->assertOk();
        $this->assertSame($before, collect($this->calls)->where(0, '/user/avatar')->count());
    }

    public function test_cada_numero_conectado_tem_seu_atendimento(): void
    {
        $this->postJson($this->url, $this->messagePayload())->assertOk();
        $db = Store::system();
        $outro = $db->insert('channels', ['tenant_id' => $this->channel['tenant_id'], 'name' => 'Suporte', 'type' => 'zapi', 'status' => 'active', 'config' => ['instance_id' => 'I', 'token' => 'T']]);

        app(\App\Services\Channels\InboundMessageService::class)->handle(new \App\Services\Channels\InboundMessage(
            channel: $db->find('channels', $outro['id']), externalId: 'ZIN1', from: '5511988887777', text: 'Oi pelo suporte', contactName: 'Maria Cliente', phone: '5511988887777',
        ));

        $tickets = DB::table('tickets')->orderBy('created_at')->get();
        $this->assertCount(2, $tickets, 'o mesmo cliente em outro número abre outro atendimento');
        $this->assertSame([$this->channel['id'], $outro['id']], $tickets->pluck('channel_id')->all());
        $this->assertSame(1, DB::table('contacts')->count(), 'o contato continua um só');
    }

    public function test_reconhece_contato_salvo_com_mascara_ou_sem_o_nono_digito(): void
    {
        $tenant = $this->channel['tenant_id'];
        $maria = Store::system()->insert('contacts', ['tenant_id' => $tenant, 'name' => 'Maria da Loja', 'phone' => '+55 (11) 98888-7777']);
        $jose = Store::system()->insert('contacts', ['tenant_id' => $tenant, 'name' => 'José Antigo', 'phone' => '31988776655']);

        // Mesmo número, só com dígitos
        $this->postJson($this->url, $this->messagePayload())->assertOk();
        // Conta antiga do WhatsApp: chega sem o nono dígito e com o 55
        $this->postJson($this->url, $this->messagePayload(['Chat' => '553188776655@s.whatsapp.net', 'Sender' => '553188776655@s.whatsapp.net', 'ID' => 'SEM9', 'PushName' => 'Zé']))->assertOk();

        $this->assertSame(2, DB::table('contacts')->count(), 'não pode criar contato duplicado');
        $this->assertSame($maria['id'], DB::table('messages')->where('external_message_id', '3EB0C5A277F7F9B6C599')->value('contact_id'));
        $this->assertSame($jose['id'], DB::table('messages')->where('external_message_id', 'SEM9')->value('contact_id'));
        // O nome e o telefone cadastrados ficam; a resposta sai para o número que o WhatsApp usa
        $jose = Store::system()->find('contacts', $jose['id']);
        $this->assertSame('José Antigo', $jose['name']);
        $this->assertSame('31988776655', $jose['phone']);
        $this->assertSame('553188776655@s.whatsapp.net', $jose['metadata']['whatsapp_jid']);

        // Número parecido de outra pessoa não é confundido
        $this->postJson($this->url, $this->messagePayload(['Chat' => '5521988887777@s.whatsapp.net', 'Sender' => '5521988887777@s.whatsapp.net', 'ID' => 'OUTRO']))->assertOk();
        $this->assertSame(3, DB::table('contacts')->count());
    }

    public function test_numero_oculto_lid_cria_contato_e_depois_junta_com_o_numero(): void
    {
        // O WhatsApp entregou só o identificador oculto: antes a mensagem era descartada
        $this->postJson($this->url, $this->messagePayload(['Chat' => '98765432101234@lid', 'Sender' => '98765432101234@lid', 'ID' => 'LID1', 'PushName' => 'Cliente Oculto']))->assertOk();
        $contact = Store::system()->first('contacts', ['name' => 'Cliente Oculto']);
        $this->assertNotNull($contact);
        $this->assertNull($contact['phone']);
        $this->assertSame('98765432101234', $contact['metadata']['whatsapp_lid']);
        $this->assertSame(1, DB::table('tickets')->where('contact_id', $contact['id'])->count());

        // Segunda mensagem do mesmo LID: mesmo contato e mesmo atendimento
        $this->postJson($this->url, $this->messagePayload(['Chat' => '98765432101234@lid', 'Sender' => '98765432101234@lid', 'ID' => 'LID2', 'PushName' => 'Cliente Oculto']))->assertOk();
        $this->assertSame(1, DB::table('contacts')->count());
        $this->assertSame(1, DB::table('tickets')->count());

        // Depois o número chega junto (campo alternativo ou ChatPN da BOB): o contato ganha o telefone
        $this->postJson($this->url, $this->messagePayload(['Chat' => '98765432101234@lid', 'Sender' => '98765432101234@lid', 'ChatPN' => '5511955554444@s.whatsapp.net', 'ID' => 'LID3', 'PushName' => 'Cliente Oculto']))->assertOk();
        $this->assertSame(1, DB::table('contacts')->count());
        $contact = Store::system()->find('contacts', $contact['id']);
        $this->assertSame('5511955554444', $contact['phone']);
        $this->assertSame('5511955554444@s.whatsapp.net', $contact['metadata']['whatsapp_jid']);
        $this->assertSame(3, DB::table('messages')->where('contact_id', $contact['id'])->where('is_from_contact', true)->count());
    }
}
