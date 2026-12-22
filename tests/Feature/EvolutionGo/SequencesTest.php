<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\EvolutionGo;

use App\Data\Schema;
use App\Data\Store;
use App\Models\User;
use App\Services\EvolutionGo\EvolutionGoProvisioner;
use App\Services\Flows\FlowRunner;
use App\Services\Outbound\OutboundService;
use App\Services\Sequences\SequenceService;
use Carbon\Carbon;
use Carbon\CarbonImmutable;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;

/** Sequências: etapas em ordem, janela de horário, saída na resposta e recomeço. */
class SequencesTest extends EvolutionGoTestCase
{
    private string $tenant;

    private array $channel;

    protected function setUp(): void
    {
        parent::setUp();
        config(['app.business_timezone' => 'America/Sao_Paulo']);
        $this->fakeApi(loggedIn: true);
        $this->tenant = $this->tenant();
        app(EvolutionGoProvisioner::class)->run();
        $this->channel = Store::system()->first('channels', ['type' => 'evolution_go']);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        CarbonImmutable::setTestNow();
        parent::tearDown();
    }

    private function at(string $local): void
    {
        $t = CarbonImmutable::parse($local, 'America/Sao_Paulo')->utc();
        Carbon::setTestNow($t);
        CarbonImmutable::setTestNow($t);
    }

    private function sequence(array $steps, array $extra = []): string
    {
        $id = Schema::newId();
        DB::table('sequences')->insert($extra + ['id' => $id, 'tenant_id' => $this->tenant, 'channel_id' => $this->channel['id'], 'name' => 'Pós-venda', 'is_active' => true, 'exit_on_reply' => true, 'on_finish' => 'finish', 'window_start' => '08:00', 'window_end' => '18:00', 'created_at' => now(), 'updated_at' => now()]);
        foreach ($steps as $i => [$delay, $message]) {
            DB::table('sequence_steps')->insert(['id' => Schema::newId(), 'sequence_id' => $id, 'position' => $i, 'delay_minutes' => $delay, 'message' => $message, 'sent_count' => 0, 'created_at' => now(), 'updated_at' => now()]);
        }

        return $id;
    }

    private function contact(string $name, string $phone, ?string $tenant = null): string
    {
        return Store::system()->insert('contacts', ['tenant_id' => $tenant ?? $this->tenant, 'name' => $name, 'phone' => $phone])['id'];
    }

    private function enrollment(string $seq, string $contact): ?object
    {
        return DB::table('sequence_enrollments')->where('sequence_id', $seq)->where('contact_id', $contact)->first();
    }

    private function sentTexts(): array
    {
        return collect(Http::recorded())->map(fn ($p) => $p[0])->filter(fn (Request $r) => str_ends_with($r->url(), '/send/text'))->map(fn (Request $r) => $r['text'])->values()->all();
    }

    public function test_etapas_saem_em_ordem_no_intervalo(): void
    {
        $this->at('2026-12-21 10:00'); // segunda
        $seq = $this->sequence([[0, 'Oi {{primeiro_nome}}, obrigado pela compra!'], [60, 'Chegou tudo certo?']]);
        $ana = $this->contact('Ana Lima', '5511977776666');
        $outro = $this->contact('Bruno', '5511966665555', $this->tenant());

        $this->assertSame(1, app(SequenceService::class)->enroll($seq, [$ana, $outro]));
        $this->assertNull(DB::table('sequence_enrollments')->where('contact_id', $outro)->first(), 'contato de outra empresa fica de fora');
        $this->assertSame(0, app(SequenceService::class)->enroll($seq, [$ana]), 'quem já está ativo não recomeça');

        $this->artisan('sequences:run')->assertSuccessful();
        $this->assertSame(['Oi Ana, obrigado pela compra!'], $this->sentTexts());
        $row = $this->enrollment($seq, $ana);
        $this->assertSame(1, (int) $row->step);
        $this->assertSame('2026-12-21 14:00:00', (string) $row->next_at);

        $this->artisan('sequences:run')->assertSuccessful();
        $this->assertCount(1, $this->sentTexts(), 'segunda etapa espera o intervalo');

        $this->at('2026-12-21 11:01');
        $this->artisan('sequences:run')->assertSuccessful();
        $this->assertSame('Chegou tudo certo?', $this->sentTexts()[1]);
        $this->assertSame('finished', $this->enrollment($seq, $ana)->status);

        $stats = app(SequenceService::class)->stats($seq);
        $this->assertSame(['finished' => 1], $stats['enrollments']);
        $this->assertSame([1, 1], array_map(fn ($s) => (int) $s['sent_count'], $stats['steps']));
    }

    public function test_fora_da_janela_espera_proximo_horario_permitido(): void
    {
        $this->at('2026-12-25 17:30'); // sexta
        $seq = $this->sequence([[60, 'Promoção da semana']], ['days' => json_encode([1, 2, 3, 4, 5])]);
        $ana = $this->contact('Ana', '5511977776666');
        app(SequenceService::class)->enroll($seq, [$ana]);
        // 18:30 de sexta passa da janela; sábado e domingo estão fora: segunda 08:00 (11:00 UTC)
        $this->assertSame('2026-12-28 11:00:00', (string) $this->enrollment($seq, $ana)->next_at);

        // janela mudou depois da inscrição: na hora de enviar ainda respeita o horário
        DB::table('sequence_enrollments')->update(['next_at' => '2026-12-26 12:00:00']);
        $this->at('2026-12-26 09:30'); // sábado
        $this->artisan('sequences:run')->assertSuccessful();
        $this->assertSame([], $this->sentTexts());
        $this->assertSame('2026-12-28 11:00:00', (string) $this->enrollment($seq, $ana)->next_at);
    }

    public function test_resposta_do_cliente_tira_da_sequencia(): void
    {
        $this->at('2026-12-21 10:00');
        $seq = $this->sequence([[0, 'Olá'], [30, 'Ainda tem interesse?']]);
        $keep = $this->sequence([[0, 'Novidades'], [30, 'Mais novidades']], ['exit_on_reply' => false]);
        $ana = $this->contact('Ana', '5511977776666');
        $svc = app(SequenceService::class);
        $svc->enroll($seq, [$ana]);
        $svc->enroll($keep, [$ana]);
        $this->artisan('sequences:run')->assertSuccessful();

        $ticket = Store::system()->first('tickets', ['contact_id' => $ana]);
        Store::system()->insert('messages', ['ticket_id' => $ticket['id'], 'content' => 'Tenho sim', 'is_from_contact' => true]);

        $this->assertSame('replied', $this->enrollment($seq, $ana)->status);
        $this->assertSame('active', $this->enrollment($keep, $ana)->status);

        // inscrever de novo depois de responder recomeça do início
        $this->assertSame(1, $svc->enroll($seq, [$ana], 'flow'));
        $this->assertSame(0, (int) $this->enrollment($seq, $ana)->step);
    }

    public function test_recomecar_espera_um_dia_e_pausada_nao_envia(): void
    {
        $this->at('2026-12-21 10:00');
        $seq = $this->sequence([[0, 'Lembrete semanal']], ['on_finish' => 'restart']);
        $ana = $this->contact('Ana', '5511977776666');
        app(SequenceService::class)->enroll($seq, [$ana]);
        $this->artisan('sequences:run')->assertSuccessful();
        $row = $this->enrollment($seq, $ana);
        $this->assertSame('active', $row->status);
        $this->assertSame(0, (int) $row->step);
        $this->assertSame('2026-12-22 13:00:00', (string) $row->next_at);

        DB::table('sequences')->where('id', $seq)->update(['is_active' => false]);
        $this->at('2026-12-22 10:01');
        $this->artisan('sequences:run')->assertSuccessful();
        $this->assertCount(1, $this->sentTexts());
        $this->assertSame('active', $this->enrollment($seq, $ana)->status);
    }

    public function test_funcao_inscreve_por_etiqueta_so_na_propria_empresa(): void
    {
        $this->at('2026-12-21 10:00');
        $seq = $this->sequence([[0, 'Oi']]);
        $vip = Store::system()->insert('contacts', ['tenant_id' => $this->tenant, 'name' => 'Ana', 'phone' => '5511977776666', 'tags' => ['vip']])['id'];
        $this->contact('Carlos', '5511955554444');

        $admin = $this->user($this->tenant);
        $this->actingAs($admin)->postJson('/api/functions/sequences', ['action' => 'enroll', 'id' => $seq, 'tag' => 'vip'])
            ->assertOk()->assertJsonPath('enrolled', 1);
        $this->assertSame('tag', $this->enrollment($seq, $vip)->source);
        $this->postJson('/api/functions/sequences', ['action' => 'stats', 'id' => $seq])->assertOk()->assertJsonPath('enrollments.active', 1);

        $this->actingAs($this->user($this->tenant()))->postJson('/api/functions/sequences', ['action' => 'stats', 'id' => $seq])->assertNotFound();
    }

    public function test_bloco_do_fluxo_e_api_inscrevem(): void
    {
        $this->at('2026-12-21 10:00');
        $seq = $this->sequence([[60, 'Oi']]);
        $alien = $this->sequence([[60, 'Oi']], ['tenant_id' => $this->tenant(), 'channel_id' => null]);
        $ana = $this->contact('Ana', '5511977776666');
        $flow = Schema::newId();
        DB::table('flows')->insert(['id' => $flow, 'tenant_id' => $this->tenant, 'name' => 'Boas-vindas', 'is_active' => true, 'trigger_type' => 'keyword', 'trigger_value' => 'x',
            'channel_ids' => '[]', 'execution_count' => 0, 'priority' => 0,
            'nodes' => json_encode([['id' => 's', 'type' => 'start', 'data' => []], ['id' => 'q', 'type' => 'sequence', 'data' => ['sequence_id' => $seq]],
                ['id' => 'x', 'type' => 'sequence', 'data' => ['sequence_id' => $alien]], ['id' => 'm', 'type' => 'message', 'data' => ['text' => 'Pronto']]]),
            'edges' => json_encode([['source' => 's', 'target' => 'q'], ['source' => 'q', 'target' => 'x'], ['source' => 'x', 'target' => 'm']])]);
        $contact = Store::system()->find('contacts', $ana);
        $this->assertTrue(app(FlowRunner::class)->start($flow, $this->channel, app(OutboundService::class)->ticket($this->channel, $contact), $contact));
        $this->assertSame('flow', $this->enrollment($seq, $ana)->source);
        $this->assertNull($this->enrollment($alien, $ana), 'sequência de outra empresa é ignorada');
        $this->assertContains('Pronto', $this->sentTexts(), 'o fluxo segue depois do bloco');

        $token = 'of_'.str_repeat('a', 40);
        DB::table('api_tokens')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'name' => 'teste', 'token_hash' => hash('sha256', $token), 'last_four' => 'aaaa']);
        $h = ['Authorization' => 'Bearer '.$token];
        $this->getJson('/api/v1/sequencias', $h)->assertOk()->assertJsonPath('meta.total', 1);
        $res = $this->postJson("/api/v1/sequencias/{$seq}/inscrever", ['to' => '+55 11 96666-5555', 'name' => 'Bruno'], $h)->assertCreated()->assertJsonPath('data.enrolled', true);
        $this->assertSame('api', $this->enrollment($seq, $res->json('data.contact_id'))->source);
        $this->postJson("/api/v1/sequencias/{$alien}/inscrever", ['contact_id' => $ana], $h)->assertNotFound();
        $other = $this->contact('Carla', '5511955554444', $this->tenant());
        $this->postJson("/api/v1/sequencias/{$seq}/inscrever", ['contact_id' => $other], $h)->assertNotFound();
    }

    public function test_whatsapp_oficial_fora_da_janela_usa_modelo_ou_falha_sem_contar(): void
    {
        $this->at('2026-12-21 10:00');
        Http::fake(['graph.facebook.com/*' => Http::response(['messages' => [['id' => 'wamid.X']]])]);
        $waba = Store::system()->insert('channels', ['tenant_id' => $this->tenant, 'name' => 'Oficial', 'type' => 'waba', 'status' => 'active',
            'config' => ['phone_number_id' => 'PN1', 'access_token' => 'EAAG', 'business_account_id' => 'WABA1']]);
        $seq = $this->sequence([[0, 'Oi {{primeiro_nome}}']], ['channel_id' => $waba['id']]);
        $ana = $this->contact('Ana Lima', '5511977776666');
        $svc = app(SequenceService::class);
        $svc->enroll($seq, [$ana]);
        $this->artisan('sequences:run')->assertSuccessful();
        $row = $this->enrollment($seq, $ana);
        $this->assertSame('failed', $row->status);
        $this->assertStringContainsString('janela de 24 h', (string) $row->last_error);
        $this->assertSame(0, (int) DB::table('sequence_steps')->where('sequence_id', $seq)->value('sent_count'), 'nada enviado, nada contado');

        DB::table('sequence_steps')->where('sequence_id', $seq)->update(['template_name' => 'pos_venda', 'template_language' => 'pt_BR', 'template_params' => json_encode(['1' => '{{primeiro_nome}}'])]);
        $svc->enroll($seq, [$ana]);
        $this->artisan('sequences:run')->assertSuccessful();
        $this->assertSame('finished', $this->enrollment($seq, $ana)->status);
        Http::assertSent(fn (Request $r) => str_contains($r->url(), '/PN1/messages') && $r['type'] === 'template'
            && $r['template']['name'] === 'pos_venda' && $r['template']['components'][0]['parameters'][0]['text'] === 'Ana');
    }

    private function user(string $tenant): User
    {
        $id = Schema::newId();
        DB::table('users')->insert(['id' => $id, 'name' => 'Gerente', 'email' => $id.'@teste.dev', 'password' => Hash::make('senha12345'), 'is_active' => true, 'email_verified_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $id, 'tenant_id' => $tenant, 'full_name' => 'Gerente']);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $tenant, 'role' => 'agent']);

        return User::findOrFail($id);
    }
}
