<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Flows;

use App\Data\Schema;
use App\Data\Store;
use App\Services\AI\AiAssistant;
use App\Services\Channels\AdReferral;
use App\Services\Channels\InboundMessage;
use App\Services\Channels\InboundMessageService;
use App\Services\Flows\FlowRunner;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/** Gatilhos dos fluxos (anúncio, fora do horário, palavra no meio da frase) e variações da mensagem. */
class FlowTriggersTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private array $channel;

    protected function setUp(): void
    {
        parent::setUp();
        config(['queue.default' => 'sync']);
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Loja', 'slug' => 'loja', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $ch = Store::system()->insert('channels', ['tenant_id' => $this->tenant, 'name' => 'Oficial', 'type' => 'waba', 'status' => 'active',
            'config' => ['phone_number_id' => 'PN1', 'access_token' => 'EAAG', 'business_account_id' => 'WABA1']]);
        $this->channel = Store::system()->find('channels', $ch['id']);
        Http::fake(['graph.facebook.com/*' => Http::response(['messages' => [['id' => 'wamid.OUT']]])]);
    }

    private function flow(string $name, string $trigger, string $value = '', array $options = [], array $extra = []): string
    {
        $nodes = array_merge([
            ['id' => 's', 'type' => 'start', 'data' => []],
            ['id' => 'm', 'type' => 'message', 'data' => ['text' => $name]],
        ], $extra);
        $edges = [['source' => 's', 'target' => 'm']];
        if ($extra) {
            $edges[] = ['source' => 'm', 'target' => $extra[0]['id']];
        }
        $id = Schema::newId();
        DB::table('flows')->insert(['id' => $id, 'tenant_id' => $this->tenant, 'name' => $name, 'is_active' => true, 'trigger_type' => $trigger, 'trigger_value' => $value,
            'trigger_options' => $options ? json_encode($options) : null, 'channel_ids' => json_encode([]), 'nodes' => json_encode($nodes), 'edges' => json_encode($edges),
            'execution_count' => 0, 'priority' => 0, 'created_at' => now(), 'updated_at' => now()]);

        return $id;
    }

    private function inbound(string $id, string $text, array $payload = []): void
    {
        app(InboundMessageService::class)->handle(new InboundMessage($this->channel, $id, '5511999990000', $text, 'Bruno Lima', payload: $payload));
    }

    private function sent(): array
    {
        return DB::table('messages')->where('is_from_contact', false)->orderBy('created_at')->pluck('content')->all();
    }

    private function reset(): void
    {
        foreach (['flow_sessions', 'messages', 'conversation_metadata', 'tickets'] as $t) {
            DB::table($t)->delete();
        }
    }

    public function test_anuncio_inicia_o_fluxo_certo_e_fica_no_atendimento(): void
    {
        $this->flow('Boas-vindas', 'new_ticket');
        $this->flow('Promoção de pizza', 'ad', '120200001, 120200002');
        $this->flow('Qualquer anúncio', 'ad');

        // a WABA manda o "referral" na primeira mensagem vinda do anúncio
        $ad = AdReferral::fromWaba(['referral' => ['source_id' => '120200002', 'source_type' => 'ad', 'source_url' => 'https://fb.me/x', 'headline' => 'Pizza em dobro', 'ctwa_clid' => 'ARA1', 'extra' => ['x']]]);
        $this->assertSame(['source_id' => '120200002', 'source_type' => 'ad', 'source_url' => 'https://fb.me/x', 'headline' => 'Pizza em dobro', 'ctwa_clid' => 'ARA1'], $ad);
        $this->inbound('wamid.1', 'Quero a promoção', ['referral' => $ad]);
        $this->assertSame(['Promoção de pizza'], $this->sent());
        $this->assertSame('120200002', json_decode(DB::table('tickets')->value('ad_referral'), true)['source_id']);

        // anúncio que não está na lista cai no fluxo de "qualquer anúncio"
        $this->reset();
        $this->inbound('wamid.2', 'Oi', ['referral' => ['source_id' => '999']]);
        $this->assertSame(['Qualquer anúncio'], $this->sent());

        // sem anúncio, vale o "todo atendimento novo"
        $this->reset();
        $this->inbound('wamid.3', 'Oi');
        $this->assertSame(['Boas-vindas'], $this->sent());
        $this->assertNull(DB::table('tickets')->value('ad_referral'));
    }

    public function test_fora_do_horario_usa_o_fluxo_no_lugar_do_aviso(): void
    {
        DB::table('channels')->where('id', $this->channel['id'])->update(['business_hours' => json_encode(['enabled' => true])]);
        $this->channel = Store::system()->find('channels', $this->channel['id']);
        $this->flow('Boas-vindas', 'new_ticket');

        // sem fluxo de fora do horário: aviso padrão da conexão
        $this->inbound('wamid.1', 'Oi');
        $this->assertCount(1, $this->sent());
        $this->assertStringNotContainsString('Boas-vindas', $this->sent()[0]);

        // com fluxo: ele responde e continua na próxima mensagem, ainda fora do horário
        $this->reset();
        $this->flow('Estamos fechados. Qual o seu pedido?', 'off_hours', extra: [
            ['id' => 'ask', 'type' => 'question', 'data' => ['text' => 'Pode descrever?', 'variable' => 'pedido']],
        ]);
        $this->inbound('wamid.2', 'Oi');
        $this->assertSame(['Estamos fechados. Qual o seu pedido?', 'Pode descrever?'], $this->sent());
        $this->assertSame('waiting', DB::table('flow_sessions')->value('status'));
        $this->inbound('wamid.3', 'Duas pizzas');
        $this->assertSame('done', DB::table('flow_sessions')->value('status'));
        $this->assertCount(2, $this->sent());

        // um fluxo comum parado esperando resposta não continua fora do horário
        $this->reset();
        DB::table('channels')->where('id', $this->channel['id'])->update(['business_hours' => null]);
        $this->channel = Store::system()->find('channels', $this->channel['id']);
        DB::table('flows')->where('trigger_type', 'new_ticket')->update(['nodes' => json_encode([
            ['id' => 's', 'type' => 'start', 'data' => []], ['id' => 'ask', 'type' => 'question', 'data' => ['text' => 'Seu nome?', 'variable' => 'nome']],
        ]), 'edges' => json_encode([['source' => 's', 'target' => 'ask']])]);
        $this->inbound('wamid.4', 'Oi');
        $this->assertSame(['Seu nome?'], $this->sent());
        DB::table('channels')->where('id', $this->channel['id'])->update(['business_hours' => json_encode(['enabled' => true])]);
        $this->channel = Store::system()->find('channels', $this->channel['id']);
        $this->inbound('wamid.5', 'Bruno');
        $this->assertSame('waiting', DB::table('flow_sessions')->value('status'));
        $sent = $this->sent();
        $this->assertCount(2, $sent);
        $this->assertNotSame('Seu nome?', $sent[1]); // saiu o aviso de fora do horário
    }

    public function test_palavra_no_meio_da_frase_e_variacoes(): void
    {
        $this->assertTrue(FlowRunner::keywordMatches('quero o cupom de natal', 'promoção, cupom', true));
        $this->assertFalse(FlowRunner::keywordMatches('quero o cupom de natal', 'promoção, cupom'));
        $this->assertTrue(FlowRunner::keywordMatches('cupom', 'promoção, cupom'));
        $this->assertFalse(FlowRunner::keywordMatches('cupomzinho', 'cupom', true));
        $this->assertTrue(FlowRunner::keywordMatches('quero a promocao', 'Promoção', true));

        $this->flow('Cupom', 'keyword', 'cupom', ['match' => 'contains']);
        $this->inbound('wamid.1', 'Vocês têm CUPOM hoje?');
        $this->assertSame(['Cupom'], $this->sent());

        $seen = [];
        for ($i = 0; $i < 60; $i++) {
            $seen[FlowRunner::variation(['text' => 'A', 'variations' => ['B', ' ', 'C']])] = true;
        }
        ksort($seen);
        $this->assertSame(['A', 'B', 'C'], array_keys($seen));
        $this->assertSame('', FlowRunner::variation(['text' => '  ']));
    }

    public function test_anuncio_pela_conexao_por_qr_code(): void
    {
        $msg = ['extendedTextMessage' => ['text' => 'Oi', 'contextInfo' => ['externalAdReply' => [
            'title' => 'Pizza em dobro', 'sourceType' => 'ad', 'sourceID' => '120200002', 'sourceURL' => 'https://fb.me/x', 'ctwaClid' => 'ARA1',
        ]]]];
        $this->assertSame(['source_id' => '120200002', 'source_type' => 'ad', 'source_url' => 'https://fb.me/x', 'headline' => 'Pizza em dobro', 'ctwa_clid' => 'ARA1'], AdReferral::fromWhatsmeow($msg));
        // prévia de link comum não é anúncio
        $this->assertSame([], AdReferral::fromWhatsmeow(['extendedTextMessage' => ['contextInfo' => ['externalAdReply' => ['title' => 'Site']]]]));
        $this->assertSame([], AdReferral::fromWhatsmeow(['conversation' => 'Oi']));
    }

    public function test_ia_gera_cinco_variacoes(): void
    {
        DB::table('ai_configs')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'provider' => 'openai', 'api_key_encrypted' => 'sk-empresa', 'is_active' => true]);
        Http::fake(['api.openai.com/*' => Http::response(['choices' => [['message' => ['content' => "1. Oi, {name}!\n2) Olá, {name}!\n- \"E aí, {name}?\"\n\nOi, {name}!\n4. Bom te ver, {name}!\n5. Seja bem-vindo, {name}!\n6. Extra"]]]])]);
        $out = app(AiAssistant::class)->assist($this->tenant, 'variations', [['role' => 'user', 'content' => 'Olá, {name}!']]);
        $this->assertSame(['Oi, {name}!', 'Olá, {name}!', 'E aí, {name}?', 'Bom te ver, {name}!', 'Seja bem-vindo, {name}!'], $out['variations']);
    }
}
