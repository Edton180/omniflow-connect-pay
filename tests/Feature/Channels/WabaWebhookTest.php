<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Channels;

use App\Services\Channels\Drivers\WabaDriver;
use Illuminate\Http\Request;
use Tests\TestCase;

/** WhatsApp oficial: mudanças da Meta em 2026 (cobrança por mensagem, Flows e usernames). */
class WabaWebhookTest extends TestCase
{
    private function parse(array $value): \App\Services\Channels\WebhookResult
    {
        $channel = ['id' => 'c1', 'tenant_id' => 't1', 'type' => 'waba', 'config' => ['phone_number_id' => 'PN1']];
        $req = Request::create('/', 'POST', ['entry' => [['changes' => [['field' => 'messages', 'value' => ['metadata' => ['phone_number_id' => 'PN1']] + $value]]]]]);

        return app(WabaDriver::class)->parseWebhook($req, $channel);
    }

    public function test_guarda_a_cobranca_informada_no_status(): void
    {
        $r = $this->parse(['statuses' => [['id' => 'wamid.1', 'status' => 'delivered', 'pricing' => ['billable' => true, 'pricing_model' => 'PMP', 'category' => 'service', 'type' => 'regular']]]]);

        $this->assertSame('delivered', $r->statuses['wamid.1']);
        $this->assertSame('service', $r->pricing['wamid.1']['category']);
        $this->assertTrue($r->pricing['wamid.1']['billable']);
    }

    public function test_resposta_de_flow_vira_texto_legivel(): void
    {
        $r = $this->parse([
            'contacts' => [['wa_id' => '5511999990000', 'profile' => ['name' => 'Ana']]],
            'messages' => [['id' => 'wamid.2', 'from' => '5511999990000', 'type' => 'interactive', 'interactive' => ['type' => 'nfm_reply', 'nfm_reply' => ['name' => 'flow', 'body' => 'Enviado', 'response_json' => '{"flow_token":"x","servico":"Corte","horario":"10:00"}']]]],
        ]);

        $text = $r->messages[0]->text;
        $this->assertStringContainsString('servico: Corte', $text);
        $this->assertStringContainsString('horario: 10:00', $text);
        $this->assertStringNotContainsString('flow_token', $text);
    }

    public function test_cliente_por_username_guarda_o_bsuid(): void
    {
        $r = $this->parse([
            'contacts' => [['user_id' => 'BR.123abc', 'profile' => ['name' => 'Bia']]],
            'messages' => [['id' => 'wamid.3', 'from' => '5511988887777', 'from_user_id' => 'BR.123abc', 'type' => 'text', 'text' => ['body' => 'Oi']]],
        ]);

        $this->assertSame('BR.123abc', $r->messages[0]->contactMetadata['bsuid']);
        $this->assertSame('Bia', $r->messages[0]->contactName);
    }

    public function test_envia_whatsapp_flow(): void
    {
        \Illuminate\Support\Facades\Http::fake(['graph.facebook.com/*' => \Illuminate\Support\Facades\Http::response(['messages' => [['id' => 'wamid.F1']]])]);
        $channel = ['id' => 'c1', 'tenant_id' => 't1', 'type' => 'waba', 'config' => ['phone_number_id' => 'PN1', 'access_token' => 'EAAG']];

        $id = app(WabaDriver::class)->sendRich($channel, ['id' => 'k1', 'phone' => '5511999990000'], ['type' => 'flow', 'message' => 'Agende seu horário', 'flow' => ['id' => '123', 'cta' => 'Agendar', 'screen' => 'INICIO']]);

        $this->assertSame('wamid.F1', $id);
        \Illuminate\Support\Facades\Http::assertSent(fn ($r) => str_contains($r->url(), '/v27.0/PN1/messages')
            && $r['interactive']['type'] === 'flow'
            && $r['interactive']['action']['parameters']['flow_id'] === '123'
            && $r['interactive']['action']['parameters']['flow_action_payload']['screen'] === 'INICIO');
    }

    public function test_cliente_so_com_nome_de_usuario_vira_contato_pelo_bsuid(): void
    {
        $r = $this->parse([
            'contacts' => [['user_id' => 'BR.13491208655302741918', 'profile' => ['username' => 'bia.lojas']]],
            'messages' => [['id' => 'wamid.4', 'from_user_id' => 'BR.13491208655302741918', 'type' => 'text', 'text' => ['body' => 'Oi']]],
        ]);

        $m = $r->messages[0];
        $this->assertSame('BR.13491208655302741918', $m->from);
        $this->assertSame('bsuid', $m->identityKey);
        $this->assertSame('bia.lojas', $m->contactName);
        $this->assertSame('bia.lojas', $m->contactMetadata['whatsapp_username']);
        $this->assertArrayNotHasKey('wa_id', $m->contactMetadata);
    }

    public function test_envia_pelo_bsuid_quando_nao_ha_telefone(): void
    {
        \Illuminate\Support\Facades\Http::fake(['graph.facebook.com/*' => \Illuminate\Support\Facades\Http::response(['messages' => [['id' => 'wamid.B1']]])]);
        $channel = ['id' => 'c1', 'tenant_id' => 't1', 'type' => 'waba', 'config' => ['phone_number_id' => 'PN1', 'access_token' => 'EAAG']];
        $driver = app(WabaDriver::class);

        $driver->sendText($channel, ['id' => 'k1', 'phone' => null, 'metadata' => ['bsuid' => 'BR.13491208655302741918']], 'Olá');
        $driver->sendText($channel, ['id' => 'k2', 'phone' => '5511999990000', 'metadata' => ['bsuid' => 'BR.999']], 'Olá');

        \Illuminate\Support\Facades\Http::assertSent(fn ($r) => ($r['recipient'] ?? null) === 'BR.13491208655302741918' && ! isset($r['to']));
        \Illuminate\Support\Facades\Http::assertSent(fn ($r) => ($r['to'] ?? null) === '5511999990000' && ! isset($r['recipient']));
    }

    public function test_aviso_de_sistema_nao_vira_mensagem(): void
    {
        $r = $this->parse([
            'messages' => [['id' => 'wamid.5', 'type' => 'system', 'system' => ['type' => 'user_changed_user_id', 'user_id' => 'BR.2', 'previous_user_id' => 'BR.1']]],
        ]);

        $this->assertCount(0, $r->messages);
    }

    public function test_reconhece_o_formato_do_bsuid(): void
    {
        $this->assertTrue(WabaDriver::isBsuid('US.13491208655302741918'));
        $this->assertTrue(WabaDriver::isBsuid('US.ENT.11815799212886844830'));
        $this->assertFalse(WabaDriver::isBsuid('5511999990000'));
        $this->assertFalse(WabaDriver::isBsuid(''));
    }
}
