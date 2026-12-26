<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Reports;

use App\Data\Schema;
use App\Data\Viewer;
use App\Functions\FunctionException;
use App\Functions\ServiceReport;
use App\Functions\UniqueContacts;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Relatórios do atendimento: capacidade, medianas, qualidade por equipe/atendente, consumo do oficial e contatos únicos. */
class ServiceReportTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private function row(string $table, array $values): string
    {
        $id = Schema::newId();
        DB::table($table)->insert(['id' => $id] + $values);

        return $id;
    }

    public function test_capacidade_medianas_qualidade_e_consumo(): void
    {
        $this->tenant = $t = Schema::newId();
        DB::table('tenants')->insert(['id' => $t, 'name' => 'Loja', 'slug' => 'loja', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $ana = Schema::newId();
        DB::table('users')->insert(['id' => $ana, 'name' => 'Ana', 'email' => 'ana@l.test', 'password' => 'x', 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $ana, 'tenant_id' => $t, 'full_name' => 'Ana', 'created_at' => now(), 'updated_at' => now()]);
        $vendas = $this->row('queues', ['tenant_id' => $t, 'name' => 'Vendas', 'created_at' => now(), 'updated_at' => now()]);
        $ch = $this->row('channels', ['tenant_id' => $t, 'name' => 'Oficial', 'type' => 'waba', 'status' => 'active', 'config' => '{}', 'created_at' => now(), 'updated_at' => now()]);
        $contact = $this->row('contacts', ['tenant_id' => $t, 'name' => 'Bruno', 'created_at' => now()]);

        // 3 atendimentos da Ana em Vendas: respostas em 60 s, 120 s e 3600 s (mediana 120 s, média seria 1260 s)
        $base = now()->subDay()->startOfHour();
        foreach ([60, 120, 3600] as $i => $wait) {
            $created = $base->copy()->addMinutes($i);
            $tk = $this->row('tickets', ['tenant_id' => $t, 'contact_id' => $contact, 'channel' => 'whatsapp', 'channel_id' => $ch, 'queue_id' => $vendas, 'assigned_to' => $ana,
                'status' => $i < 2 ? 'closed' : 'open', 'created_at' => $created, 'closed_at' => $i < 2 ? $created->copy()->addMinutes(30) : null]);
            $this->row('messages', ['ticket_id' => $tk, 'content' => 'oi', 'is_from_contact' => true, 'status' => 'received', 'created_at' => $created]);
            $this->row('messages', ['ticket_id' => $tk, 'content' => 'nota', 'is_from_contact' => false, 'sender_id' => $ana, 'is_private' => true, 'status' => 'sent', 'created_at' => $created->copy()->addSeconds(5)]);
            $this->row('messages', ['ticket_id' => $tk, 'content' => 'olá', 'is_from_contact' => false, 'sender_id' => $ana, 'status' => 'sent', 'external_message_id' => "wamid.$i", 'created_at' => $created->copy()->addSeconds($wait)]);
            DB::table('waba_message_costs')->insert(['id' => Schema::newId(), 'tenant_id' => $t, 'channel_id' => $ch, 'external_message_id' => "wamid.$i",
                'category' => $i ? 'service' : 'marketing', 'billable' => true, 'created_at' => now()]);
        }
        // um sem atendente, sem resposta, e um disparo automático (sem autor)
        $this->row('tickets', ['tenant_id' => $t, 'contact_id' => $contact, 'channel' => 'whatsapp', 'status' => 'open', 'created_at' => now()]);
        DB::table('waba_message_costs')->insert(['id' => Schema::newId(), 'tenant_id' => $t, 'channel_id' => $ch, 'external_message_id' => 'wamid.camp', 'category' => 'marketing', 'billable' => true, 'created_at' => now()]);
        DB::table('evaluations')->insert(['id' => Schema::newId(), 'tenant_id' => $t, 'ticket_id' => DB::table('tickets')->value('id'), 'contact_id' => $contact,
            'agent_id' => $ana, 'queue_id' => $vendas, 'score' => 5, 'scale' => 5, 'created_at' => now(), 'updated_at' => now()]);

        $v = new Viewer;
        $v->id = $ana;
        $v->tenantIds = [$t];
        $v->adminTenantIds = [$t];
        $r = app(ServiceReport::class)->handle(Request::create('/', 'POST', ['tenantId' => $t, 'days' => 7, 'tz' => 'UTC']), $v);

        $this->assertCount(7, $r['capacity']);
        $this->assertSame(4, array_sum(array_column($r['capacity'], 'opened')));
        $this->assertSame(2, array_sum(array_column($r['capacity'], 'closed')));
        $this->assertSame(['tickets' => 4, 'closed' => 2, 'answered' => 3, 'median_wait' => 120, 'median_duration' => 1800, 'csat' => 100.0, 'evaluations' => 1],
            array_diff_key($r['totals'], ['truncated' => 1]));
        $this->assertSame(['Vendas', null], array_column($r['queues'], 'name'));
        $this->assertSame(3, $r['queues'][0]['tickets']);
        $this->assertSame('Ana', $r['agents'][0]['name']);
        $this->assertSame(100.0, $r['agents'][0]['csat']);

        $this->assertSame(4, $r['waba']['total']['messages']);
        $this->assertEqualsWithDelta(0.0625 * 2 + 0.0068 * 2, $r['waba']['total']['cost'], 0.01); // preço padrão de cada categoria
        $this->assertSame(['Marketing', 2], [$r['waba']['categories'][0]['name'], $r['waba']['categories'][0]['messages']]);
        $authors = array_column($r['waba']['authors'], 'messages', 'name');
        $this->assertSame(3, $authors['Ana']);
        $this->assertSame(1, $authors['']);
        $this->assertSame(3, array_column($r['waba']['queues'], 'messages', 'name')['Vendas']);

        $this->assertSame(120, ServiceReport::median([3600, 60, 120]));
        $this->assertSame(90, ServiceReport::median([60, 120]));
        $this->assertNull(ServiceReport::median([]));

        // contatos únicos: só o super admin
        try {
            app(UniqueContacts::class)->handle(Request::create('/', 'POST', []), $v);
            $this->fail('Só o super admin');
        } catch (FunctionException) {
        }
        $v->isSuperAdmin = true;
        $u = app(UniqueContacts::class)->handle(Request::create('/', 'POST', ['months' => 3, 'tz' => 'UTC']), $v);
        $this->assertCount(3, $u['months']);
        $month = now('UTC')->format('Y-m');
        $this->assertSame(1, $u['totals'][$month]); // o mesmo contato em vários atendimentos conta uma vez
        $this->assertSame('Loja', $u['tenants'][0]['name']);
        $this->assertSame(1, $u['tenants'][0]['months'][$month]);
    }
}
