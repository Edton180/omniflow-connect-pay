<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Tickets;

use App\Data\Schema;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

/** Quem vê o quê: regra da empresa (todos, filas, só os seus) e conexões por usuário, aplicadas no servidor. */
class TicketVisibilityTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private array $t = [];

    private string $ana;

    private string $bia;

    private string $admin;

    protected function setUp(): void
    {
        parent::setUp();
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Loja', 'slug' => 'loja', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $vendas = $this->row('queues', ['name' => 'Vendas']);
        $suporte = $this->row('queues', ['name' => 'Suporte']);
        $whats = $this->row('channels', ['name' => 'Whats', 'type' => 'webchat']);
        $insta = $this->row('channels', ['name' => 'Insta', 'type' => 'webchat']);
        $this->ana = $this->user('Ana', 'agent');
        $this->bia = $this->user('Bia', 'agent');
        $this->admin = $this->user('Chefe', 'tenant_admin');
        DB::table('queue_members')->insert(['id' => Schema::newId(), 'queue_id' => $vendas, 'user_id' => $this->ana, 'tenant_id' => $this->tenant, 'created_at' => now()]);
        $contact = $this->row('contacts', ['name' => 'Cliente']);
        $mk = fn (?string $queue, ?string $who, ?string $channel = null) => $this->row('tickets', ['contact_id' => $contact, 'channel' => 'webchat', 'status' => 'open', 'queue_id' => $queue, 'assigned_to' => $who, 'channel_id' => $channel]);
        $this->t = [
            'minha' => $mk($suporte, $this->ana),
            'vendas_livre' => $mk($vendas, null, $whats),
            'vendas_bia' => $mk($vendas, $this->bia, $insta),
            'suporte_livre' => $mk($suporte, null),
            'sem_fila' => $mk(null, null),
        ];
    }

    private function row(string $table, array $values): string
    {
        $id = Schema::newId();
        DB::table($table)->insert(['id' => $id, 'tenant_id' => $this->tenant, 'created_at' => now()] + ($table === 'queues' || $table === 'channels' || $table === 'contacts' || $table === 'tickets' ? ['updated_at' => now()] : []) + $values);

        return $id;
    }

    private function user(string $name, string $role): string
    {
        $id = Schema::newId();
        DB::table('users')->insert(['id' => $id, 'name' => $name, 'email' => strtolower($name).'@teste.dev', 'password' => Hash::make('senha12345'), 'is_active' => true, 'email_verified_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $id, 'tenant_id' => $this->tenant, 'full_name' => $name]);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $this->tenant, 'role' => $role]);

        return $id;
    }

    private function seen(string $userId): array
    {
        $ids = collect($this->actingAs(User::findOrFail($userId))->postJson('/api/data', ['table' => 'tickets', 'op' => 'select', 'select' => 'id'])
            ->assertOk()->json('data'))->pluck('id')->all();
        $names = array_keys(array_filter($this->t, fn ($id) => in_array($id, $ids, true)));
        sort($names);

        return $names;
    }

    private function mode(string $m): void
    {
        DB::table('tenants')->where('id', $this->tenant)->update(['ticket_visibility' => $m]);
    }

    public function test_todos_e_o_padrao(): void
    {
        $this->assertCount(5, $this->seen($this->ana));
    }

    public function test_filas_mostra_seus_das_filas_e_sem_fila(): void
    {
        $this->mode('queues');
        $this->assertSame(['minha', 'sem_fila', 'vendas_bia', 'vendas_livre'], $this->seen($this->ana));
        $this->assertCount(5, $this->seen($this->admin));
    }

    public function test_so_os_seus_mais_os_que_esperam_nas_suas_filas(): void
    {
        $this->mode('own');
        $this->assertSame(['minha', 'sem_fila', 'vendas_livre'], $this->seen($this->ana));
        $this->assertSame(['sem_fila', 'vendas_bia'], $this->seen($this->bia));
    }

    public function test_conexoes_do_usuario_limitam_e_mensagens_seguem_o_atendimento(): void
    {
        $whats = DB::table('channels')->where('name', 'Whats')->value('id');
        DB::table('user_channels')->insert(['id' => Schema::newId(), 'tenant_id' => $this->tenant, 'user_id' => $this->ana, 'channel_id' => $whats]);
        // Sem canal gravado continua visível; o do Insta some; o atribuído a ela continua
        $this->assertSame(['minha', 'sem_fila', 'suporte_livre', 'vendas_livre'], $this->seen($this->ana));

        DB::table('messages')->insert(['id' => Schema::newId(), 'ticket_id' => $this->t['vendas_bia'], 'content' => 'segredo', 'is_from_contact' => true, 'created_at' => now()]);
        $msgs = $this->actingAs(User::findOrFail($this->ana))->postJson('/api/data', ['table' => 'messages', 'op' => 'select', 'select' => 'id'])->assertOk()->json('data');
        $this->assertSame([], $msgs);
    }
}
