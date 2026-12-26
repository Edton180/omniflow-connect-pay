<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Finance;

use App\Data\Schema;
use App\Services\Channels\InboundMessage;
use App\Services\Channels\InboundMessageService;
use App\Services\Finance\FinanceService;
use App\Services\Finance\OwnerAssistant;
use App\Services\Outbound\OutboundService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Assistente do dono: #comando do telefone do administrador responde sem abrir atendimento; resumo do dia. */
class OwnerAssistantTest extends TestCase
{
    use RefreshDatabase;

    private array $sent = [];

    public function test_comando_do_dono_e_resumo_do_dia(): void
    {
        $tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $tenant, 'name' => 'Loja', 'slug' => 'loja-'.substr($tenant, 0, 6), 'created_at' => now(), 'updated_at' => now()]);
        $owner = Schema::newId();
        DB::table('users')->insert(['id' => $owner, 'name' => 'Dono', 'email' => 'dono@t.dev', 'password' => 'x']);
        DB::table('profiles')->insert(['id' => $owner, 'tenant_id' => $tenant, 'full_name' => 'Dono', 'phone' => '(11) 98888-7777']);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $owner, 'tenant_id' => $tenant, 'role' => 'tenant_admin']);
        $channel = Schema::newId();
        DB::table('channels')->insert(['id' => $channel, 'tenant_id' => $tenant, 'name' => 'Zap', 'type' => 'zapi', 'status' => 'active', 'created_at' => now(), 'updated_at' => now()]);
        $this->mock(OutboundService::class, function ($m) use ($tenant) {
            $m->shouldReceive('contact')->andReturnUsing(function (string $t, string $to) use ($tenant) {
                $id = DB::table('contacts')->where('tenant_id', $tenant)->where('phone', $to)->value('id') ?? Schema::newId();
                DB::table('contacts')->updateOrInsert(['id' => $id], ['tenant_id' => $tenant, 'name' => 'Dono', 'phone' => $to, 'created_at' => now(), 'updated_at' => now()]);

                return ['id' => $id];
            });
            $m->shouldReceive('send')->andReturnUsing(function (array $ch, array $contact, string $text) {
                $this->sent[] = ['channel' => $ch['id'], 'text' => $text, 'to' => DB::table('contacts')->where('id', $contact['id'])->value('phone')];
                // Como o envio real: abre um atendimento se o contato não tiver um aberto.
                if (! DB::table('tickets')->where('contact_id', $contact['id'])->where('status', 'open')->exists()) {
                    DB::table('tickets')->insert(['id' => Schema::newId(), 'tenant_id' => $ch['tenant_id'], 'contact_id' => $contact['id'], 'channel_id' => $ch['id'], 'channel' => $ch['type'], 'status' => 'open', 'created_at' => now(), 'updated_at' => now()]);
                }

                return ['message' => []];
            });
        });
        $ch = (array) DB::table('channels')->where('id', $channel)->first();
        $msg = fn (string $from, string $text) => new InboundMessage($ch, Schema::newId(), $from, $text);

        // Do dono (sem o 9, com 55): responde no mesmo canal e não abre atendimento.
        $r = app(InboundMessageService::class)->handle($msg('551188887777', '#saldo'));
        $this->assertNull($r['ticket']);
        $this->assertSame(1, DB::table('tickets')->count(), 'o envio guarda a mensagem num atendimento');
        $this->assertSame(0, DB::table('tickets')->whereIn('status', ['open', 'in_progress', 'pending'])->count(), 'a resposta não deixa atendimento aberto');
        $this->assertSame($channel, $this->sent[0]['channel']);
        $this->assertStringContainsString('Saldo nas contas', $this->sent[0]['text']);
        $this->assertSame('551188887777', $this->sent[0]['to'], 'responde no número que escreveu');
        app(OwnerAssistant::class)->handle($msg('5511988887777', '# xyz'));
        $this->assertStringContainsString('#resumo', $this->sent[1]['text'], 'comando desconhecido mostra a ajuda');

        // De outra pessoa, ou desligado: segue como mensagem normal.
        $this->assertFalse(app(OwnerAssistant::class)->handle($msg('5521999990000', '#saldo')));
        app(FinanceService::class)->saveSettings($tenant, ['assistant_whatsapp' => false]);
        $this->assertFalse(app(OwnerAssistant::class)->handle($msg('5511988887777', '#saldo')));

        // Resumo do dia: só depois da hora escolhida e uma vez por dia.
        app(FinanceService::class)->saveSettings($tenant, ['daily_summary' => true, 'daily_summary_hour' => 19]);
        $a = app(OwnerAssistant::class);
        $this->assertSame(0, $a->dailySummaries(CarbonImmutable::parse('2026-12-22 18:00', 'America/Sao_Paulo')));
        DB::table('channels')->where('id', $channel)->update(['status' => 'inactive']);
        DB::table('tickets')->update(['channel_id' => null]);
        $this->assertSame(0, $a->dailySummaries(CarbonImmutable::parse('2026-12-22 19:01', 'America/Sao_Paulo')), 'sem canal não envia');
        DB::table('channels')->where('id', $channel)->update(['status' => 'active']);
        $this->assertSame(1, $a->dailySummaries(CarbonImmutable::parse('2026-12-22 19:05', 'America/Sao_Paulo')));
        $this->assertSame(0, $a->dailySummaries(CarbonImmutable::parse('2026-12-22 20:05', 'America/Sao_Paulo')));
        $this->assertStringStartsWith('Resumo do dia', end($this->sent)['text']);
        $this->assertSame('5511988887777', end($this->sent)['to'], 'perfil sem DDI recebe com o 55');
    }
}
