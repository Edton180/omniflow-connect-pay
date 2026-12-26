<?php

namespace Tests\Feature\Broadcast;

use App\Data\DataException;
use App\Data\Schema;
use App\Data\Store;
use App\Data\Viewer;
use App\Functions\Broadcast;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Modelos de mensagem: campos novos e níveis de permissão (completo, só os próprios, só usar). */
class MessageTemplatesTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private Viewer $admin;

    private Viewer $agent;

    protected function setUp(): void
    {
        parent::setUp();
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Empresa', 'slug' => 'empresa', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $this->admin = $this->user('Gestora', true);
        $this->agent = $this->user('Atendente', false);
    }

    private function user(string $name, bool $admin): Viewer
    {
        $v = new Viewer(Schema::newId());
        $v->tenantIds = [$this->tenant];
        $v->adminTenantIds = $admin ? [$this->tenant] : [];
        DB::table('users')->insert(['id' => $v->id, 'name' => $name, 'email' => strtolower($name).'@empresa.test', 'password' => 'x']);
        DB::table('profiles')->insert(['id' => $v->id, 'tenant_id' => $this->tenant, 'full_name' => $name]);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $v->id, 'tenant_id' => $this->tenant, 'role' => $admin ? 'tenant_admin' : 'agent', 'created_at' => now()]);

        return $v;
    }

    private function template(Viewer $v, string $shortcut, array $extra = []): array
    {
        return Store::as($v)->insert('quick_replies', ['tenant_id' => $this->tenant, 'shortcut' => $shortcut, 'message' => 'Oi {{nome}}'] + $extra);
    }

    private function denied(callable $fn, string $msg): void
    {
        try {
            $fn();
            $this->fail($msg);
        } catch (DataException $e) {
            $this->assertSame(403, $e->status);
        }
    }

    public function test_campos_novos_e_nivel_padrao_completo(): void
    {
        $t = $this->template($this->agent, 'boasvindas', ['title' => 'Boas-vindas', 'uses' => ['campaign', 'xx', 'service', 'campaign'],
            'queue_ids' => [], 'media_url' => 'https://x.test/a.jpg', 'media_type' => 'image', 'created_by' => $this->admin->id]);
        $this->assertSame(['campaign', 'service'], $t['uses']);
        $this->assertNull($t['queue_ids']);
        $this->assertSame($this->agent->id, $t['created_by'], 'autor vem de quem gravou');

        // Sem nível definido: completo (como antes), mexe no modelo da gestora também
        $g = $this->template($this->admin, 'gestora');
        Store::as($this->agent)->update('quick_replies', $g['id'], ['message' => 'Alterado']);
        $this->assertSame('Alterado', DB::table('quick_replies')->where('id', $g['id'])->value('message'));
    }

    public function test_so_proprios_e_so_usar(): void
    {
        $g = $this->template($this->admin, 'gestora');
        $this->assertSame('full', app(Broadcast::class)->handle(Request::create('/', 'POST', ['action' => 'access', 'tenant_id' => $this->tenant]), $this->admin)['templates']);
        app(Broadcast::class)->handle(Request::create('/', 'POST', ['action' => 'permissions', 'tenant_id' => $this->tenant,
            'users' => [['id' => $this->agent->id, 'templates' => 'own'], ['id' => $this->admin->id, 'templates' => 'use']]]), $this->admin);
        $this->assertSame('full', DB::table('profiles')->where('id', $this->admin->id)->value('template_access') ?? 'full', 'administrador não perde acesso');

        $mine = $this->template($this->agent, 'meu');
        Store::as($this->agent)->update('quick_replies', $mine['id'], ['message' => 'Novo']);
        $this->denied(fn () => Store::as($this->agent)->update('quick_replies', $g['id'], ['message' => 'x']), 'editou modelo de outro');
        $this->denied(fn () => Store::as($this->agent)->delete('quick_replies', $g['id']), 'apagou modelo de outro');
        Store::as($this->agent)->delete('quick_replies', $mine['id']);

        DB::table('profiles')->where('id', $this->agent->id)->update(['template_access' => 'use']);
        $this->denied(fn () => $this->template($this->agent, 'outro'), 'criou só podendo usar');

        // O atendente não muda o próprio nível
        Store::as($this->agent)->update('profiles', $this->agent->id, ['template_access' => 'full']);
        $this->assertSame('use', DB::table('profiles')->where('id', $this->agent->id)->value('template_access'));
    }
}
