<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Marketing;

use App\Data\Schema;
use App\Data\Store;
use App\Services\Channels\AdReferral;
use App\Services\Channels\InboundMessage;
use App\Services\Channels\InboundMessageService;
use App\Services\Marketing\Origins;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/** Origem do anúncio no atendimento, no contato e no card; herança de 30 dias; UTM do chat do site. */
class OriginsTest extends TestCase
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
        DB::table('crm_columns')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'name' => 'Novo', 'position' => 0, 'created_at' => now(), 'updated_at' => now()]);
        Http::fake(['graph.facebook.com/*' => Http::response(['messages' => [['id' => 'wamid.OUT']]])]);
    }

    private function inbound(string $id, string $text, array $payload = [], string $from = '5511999990000'): void
    {
        app(InboundMessageService::class)->handle(new InboundMessage($this->channel, $id, $from, $text, 'Bruno Lima', payload: $payload));
    }

    private function origin(string $table, string $id): ?array
    {
        return json_decode((string) DB::table($table)->where('id', $id)->value('origin'), true);
    }

    public function test_anuncio_vira_origem_do_atendimento_contato_e_card_e_e_herdado(): void
    {
        $ad = AdReferral::fromWaba(['referral' => ['source_id' => '120200002', 'source_type' => 'ad', 'source_url' => 'https://www.instagram.com/p/x', 'headline' => 'Pizza em dobro', 'ctwa_clid' => 'ARA1']]);
        $this->inbound('wamid.1', 'Quero a promoção', ['referral' => $ad]);
        $ticket = DB::table('tickets')->first();
        $origin = $this->origin('tickets', $ticket->id);
        $this->assertSame(['ad', 'meta', 'instagram', 'Pizza em dobro', '120200002'], [$origin['type'], $origin['platform'], $origin['source'], $origin['ad'], $origin['ad_id']]);
        $this->assertSame('Pizza em dobro', $this->origin('contacts', $ticket->contact_id)['ad']);
        $lead = DB::table('crm_leads')->where('ticket_id', $ticket->id)->first();
        $this->assertSame('120200002', $this->origin('crm_leads', $lead->id)['ad_id']);

        // outro anúncio no mesmo atendimento não troca a origem
        $other = AdReferral::fromWaba(['referral' => ['source_id' => '999', 'headline' => 'Outro']]);
        $this->inbound('wamid.2', 'oi de novo', ['referral' => $other]);
        $this->assertSame('120200002', $this->origin('tickets', $ticket->id)['ad_id']);

        // encerrado há 10 dias: o atendimento novo herda
        DB::table('tickets')->where('id', $ticket->id)->update(['status' => 'closed', 'closed_at' => now()->subDays(10)]);
        $this->inbound('wamid.3', 'voltei');
        $second = DB::table('tickets')->where('id', '!=', $ticket->id)->first();
        $inh = $this->origin('tickets', $second->id);
        $this->assertTrue($inh['inherited']);
        $this->assertSame($ticket->id, $inh['from_ticket']);
        $this->assertSame('120200002', $inh['ad_id']);

        // encerrado há 40 dias: não herda
        DB::table('tickets')->update(['status' => 'closed', 'closed_at' => now()->subDays(40)]);
        $this->inbound('wamid.4', 'muito tempo depois');
        $third = DB::table('tickets')->whereNotIn('id', [$ticket->id, $second->id])->first();
        $this->assertNull($this->origin('tickets', $third->id));
        $this->assertSame('Pizza em dobro', $this->origin('contacts', $ticket->contact_id)['ad']); // o contato guarda a primeira
    }

    public function test_utm_do_chat_do_site_e_origem_manual(): void
    {
        $this->postJson('/api/webchat', ['type' => 'message', 'sessionId' => 'webchat_1700000000_abc', 'tenantId' => $this->tenant, 'content' => 'Olá',
            'origin' => ['utm_source' => 'google', 'utm_medium' => 'cpc', 'utm_campaign' => 'Black Friday', 'utm_content' => 'banner-1', 'gclid' => 'Cj0K', 'page_url' => 'https://loja.test/promo', 'evil' => 'x']])
            ->assertOk();
        $ticket = DB::table('tickets')->first();
        $o = $this->origin('tickets', $ticket->id);
        $this->assertSame(['utm', 'google', 'cpc', 'Black Friday', 'banner-1', 'Cj0K', 'https://loja.test/promo'], [$o['type'], $o['platform'], $o['medium'], $o['campaign'], $o['ad'], $o['gclid'], $o['url']]);
        $this->assertArrayNotHasKey('evil', $o);

        $this->assertSame('meta', Origins::fromUtm(['utm_source' => 'Instagram'])['platform']);
        $this->assertSame('newsletter', Origins::fromUtm(['utm_source' => 'newsletter', 'utm_campaign' => 'dez'])['platform']);
        $this->assertNull(Origins::fromUtm(['utm_medium' => 'x']));
        $this->assertNull(Origins::manual(['platform' => '']));
        $this->assertSame(['manual', 'google', 'Natal'], array_values(array_intersect_key(Origins::manual(['platform' => 'google', 'campaign' => 'Natal']), array_flip(['type', 'platform', 'campaign']))));
    }

    public function test_origem_informada_no_card_vira_manual_e_a_do_anuncio_fica(): void
    {
        $ad = ['type' => 'ad', 'platform' => 'meta', 'ad_id' => '1', 'at' => '2026-12-01T00:00:00+00:00'];
        $this->assertSame($ad, Origins::fromUser($ad, json_encode($ad)));
        $manual = Origins::fromUser(['type' => 'ad', 'platform' => 'google', 'campaign' => 'Natal', 'ad_id' => 'forjado'], json_encode($ad));
        $this->assertSame(['manual', 'google', 'Natal'], [$manual['type'], $manual['platform'], $manual['campaign']]);
        $this->assertArrayNotHasKey('ad_id', $manual);
        $this->assertNull(Origins::fromUser(null, json_encode($ad)));
        $this->assertNull(Origins::fromUser(['platform' => ''], null));
    }
}
