<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Dashboard;

use App\Data\Schema;
use App\Data\Viewer;
use App\Functions\DashboardStats;
use App\Functions\FunctionException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** O painel vem somado do banco numa chamada só e respeita a empresa de quem vê. */
class DashboardStatsTest extends TestCase
{
    use RefreshDatabase;

    public function test_numeros_e_graficos_por_empresa_e_globais(): void
    {
        $a = Schema::newId();
        $b = Schema::newId();
        foreach ([$a => 'a', $b => 'b'] as $id => $slug) {
            DB::table('tenants')->insert(['id' => $id, 'name' => $slug, 'slug' => $slug, 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        }
        $contact = Schema::newId();
        DB::table('contacts')->insert(['id' => $contact, 'tenant_id' => $a, 'name' => 'C', 'created_at' => now()]);
        foreach ([['open', null], ['closed', now()], ['closed', now()->subDays(2)]] as [$status, $closed]) {
            $tk = Schema::newId();
            DB::table('tickets')->insert(['id' => $tk, 'tenant_id' => $a, 'contact_id' => $contact, 'channel' => 'webchat', 'status' => $status, 'closed_at' => $closed, 'created_at' => now()->subDays(2)]);
            DB::table('messages')->insert(['id' => Schema::newId(), 'ticket_id' => $tk, 'content' => 'x', 'is_from_contact' => true, 'status' => 'received', 'created_at' => now()]);
        }
        $cb = Schema::newId();
        DB::table('contacts')->insert(['id' => $cb, 'tenant_id' => $b, 'name' => 'D', 'created_at' => now()]);
        DB::table('tickets')->insert(['id' => Schema::newId(), 'tenant_id' => $b, 'contact_id' => $cb, 'channel' => 'webchat', 'status' => 'open', 'created_at' => now()]);

        $v = new Viewer;
        $v->id = Schema::newId();
        $v->tenantIds = [$a];
        $r = app(DashboardStats::class)->handle(Request::create('/', 'POST', ['tenantId' => $a, 'tz' => 'UTC']), $v);
        $this->assertSame(1, $r['counts']['tickets_open']);
        $this->assertSame(2, $r['counts']['tickets_closed']);
        $this->assertSame(3, $r['counts']['messages_today']);
        $this->assertCount(7, $r['trend']);
        $this->assertSame(3, end($r['trend'])['messages']);
        $this->assertSame(3, $r['trend'][4]['opened']);
        $this->assertSame(1, end($r['trend'])['closed']);

        try {
            app(DashboardStats::class)->handle(Request::create('/', 'POST', ['tenantId' => $b]), $v);
            $this->fail('Não deveria ver outra empresa');
        } catch (FunctionException) {
        }
        $v->isSuperAdmin = true;
        $g = app(DashboardStats::class)->handle(Request::create('/', 'POST', []), $v);
        $this->assertSame(2, $g['counts']['tickets_open']);
        $this->assertSame(2, $g['counts']['tenants']);
    }
}
