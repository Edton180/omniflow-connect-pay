<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\System;

use App\Data\Store;
use App\Data\Viewer;
use App\Functions\AuditLogs;
use App\Support\SuperAdmin;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Auditoria: acessos, alterações só do que mudou, sem segredos, filtros e exportação. */
class AuditTest extends TestCase
{
    use RefreshDatabase;

    public function test_registra_acessos_e_alteracoes_e_consulta(): void
    {
        $id = SuperAdmin::create('root@audit.test', 'senha-forte-1', 'Root');
        $this->postJson('/api/auth/login', ['email' => 'root@audit.test', 'password' => 'errada'])->assertStatus(400);
        $this->postJson('/api/auth/login', ['email' => 'root@audit.test', 'password' => 'senha-forte-1'])->assertOk();
        $this->assertTrue(DB::table('audit_logs')->where('action', 'auth.login_failed')->where('user_id', $id)->exists());
        $this->assertTrue(DB::table('audit_logs')->where('action', 'auth.login')->where('user_id', $id)->exists());

        $tenant = Store::system()->insert('tenants', ['name' => 'Loja', 'slug' => 'loja']);
        $ch = Store::system()->insert('channels', ['tenant_id' => $tenant['id'], 'name' => 'Zap', 'type' => 'telegram', 'status' => 'active', 'config' => ['bot_token' => '123:SEGREDO']]);
        Store::system()->update('channels', $ch['id'], ['name' => 'Zap Vendas']);
        Store::system()->update('channels', $ch['id'], ['updated_at' => now()]); // só data: não entra

        $logs = DB::table('audit_logs')->where('entity_type', 'channels')->orderBy('created_at')->get();
        // criação, guarda das credenciais cifradas e a troca de nome (a mudança só de data não entra)
        $this->assertCount(3, $logs);
        $this->assertStringNotContainsString('SEGREDO', $logs->implode('new_data', ' '));
        $this->assertSame(['name' => 'Zap Vendas'], json_decode($logs[2]->new_data, true));
        $this->assertSame(['name' => 'Zap'], json_decode($logs[2]->old_data, true));

        $v = new Viewer;
        $v->id = $id;
        $v->isSuperAdmin = true;
        $r = app(AuditLogs::class)->handle(Request::create('/', 'POST', ['action_filter' => 'auth.*']), $v);
        $this->assertSame(2, $r['total']);
        $this->assertSame(1, $r['summary']['failed_logins_24h']);
        $this->assertSame('Root', $r['logs'][0]->user_name);
        $csv = app(AuditLogs::class)->handle(Request::create('/', 'POST', ['action' => 'export', 'entity' => 'channels']), $v);
        $this->assertSame(3, $csv['rows']);
        $this->assertStringContainsString('Zap Vendas', $csv['csv']);

        // administrador de outra empresa não vê
        $other = new Viewer;
        $other->id = $id;
        $other->adminTenantIds = ['00000000-0000-0000-0000-000000000000'];
        $other->tenantIds = $other->adminTenantIds;
        $this->assertSame(0, app(AuditLogs::class)->handle(Request::create('/', 'POST', []), $other)['total']);
    }
}
