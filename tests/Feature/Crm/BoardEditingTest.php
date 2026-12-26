<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Crm;

use App\Data\Schema;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

/** CRM: etapas renomeadas, criadas e excluídas sem perder cards; abas do painel editáveis. */
class BoardEditingTest extends TestCase
{
    use RefreshDatabase;

    private function tenant(string $name): string
    {
        $id = Schema::newId();
        DB::table('tenants')->insert(['id' => $id, 'name' => $name, 'slug' => strtolower($name), 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);

        return $id;
    }

    private function user(string $tenant, string $name): User
    {
        $id = Schema::newId();
        DB::table('users')->insert(['id' => $id, 'name' => $name, 'email' => strtolower($name).'@teste.dev', 'password' => Hash::make('senha12345'), 'is_active' => true, 'email_verified_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $id, 'tenant_id' => $tenant, 'full_name' => $name]);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $tenant, 'role' => 'agent']);

        return User::findOrFail($id);
    }

    private function data(User $u, string $op, string $table, array $body)
    {
        return $this->actingAs($u)->postJson('/api/data', ['table' => $table, 'op' => $op, 'select' => '*'] + $body);
    }

    private function byId(string $id): array
    {
        return ['filters' => [['column' => 'id', 'op' => 'eq', 'value' => $id]]];
    }

    public function test_renomear_criar_e_excluir_etapa_movendo_os_cards(): void
    {
        $t = $this->tenant('Loja');
        $u = $this->user($t, 'Vendedor');
        $a = $this->data($u, 'insert', 'crm_columns', ['values' => ['tenant_id' => $t, 'name' => 'Em aberto', 'position' => 0]])->assertOk()->json('data.0.id');
        $b = $this->data($u, 'insert', 'crm_columns', ['values' => ['tenant_id' => $t, 'name' => 'Pedidos', 'position' => 1]])->assertOk()->json('data.0.id');

        $this->data($u, 'update', 'crm_columns', $this->byId($a) + ['values' => ['name' => 'Novos contatos']])->assertOk()->assertJsonPath('data.0.name', 'Novos contatos');

        $lead = $this->data($u, 'insert', 'crm_leads', ['values' => ['tenant_id' => $t, 'column_id' => $a, 'name' => 'Ana', 'value' => 100]])->assertOk()->json('data.0.id');
        $trashed = $this->data($u, 'insert', 'crm_leads', ['values' => ['tenant_id' => $t, 'column_id' => $a, 'name' => 'Bia']])->assertOk()->json('data.0.id');
        DB::table('crm_leads')->where('id', $trashed)->update(['deleted_at' => now()]);

        // Excluir direto uma etapa com cards é recusado (nada some por engano)
        $this->data($u, 'delete', 'crm_columns', $this->byId($a))->assertStatus(409);
        $this->assertSame(2, DB::table('crm_leads')->where('column_id', $a)->count());

        // Sem destino, a ação pede para onde os cards vão
        $this->actingAs($u)->postJson('/api/functions/crm-column-delete', ['column_id' => $a])
            ->assertJsonPath('success', false)->assertJsonPath('cards', 2);

        // Destino de outra empresa é recusado
        $other = $this->tenant('Outra');
        $alien = Schema::newId();
        DB::table('crm_columns')->insert(['id' => $alien, 'tenant_id' => $other, 'name' => 'X', 'position' => 0, 'created_at' => now(), 'updated_at' => now()]);
        $this->actingAs($u)->postJson('/api/functions/crm-column-delete', ['column_id' => $a, 'move_to' => $alien])->assertJsonPath('success', false);

        $this->actingAs($u)->postJson('/api/functions/crm-column-delete', ['column_id' => $a, 'move_to' => $b])
            ->assertOk()->assertJsonPath('success', true)->assertJsonPath('moved', 2);
        $this->assertFalse(DB::table('crm_columns')->where('id', $a)->exists());
        $this->assertSame($b, DB::table('crm_leads')->where('id', $lead)->value('column_id'));
        $this->assertSame($b, DB::table('crm_leads')->where('id', $trashed)->value('column_id'), 'card da lixeira também vai junto');

        // Etapa vazia sai direto; etapa de outra empresa não
        $c = $this->data($u, 'insert', 'crm_columns', ['values' => ['tenant_id' => $t, 'name' => 'Ganhos', 'position' => 2]])->assertOk()->json('data.0.id');
        $this->actingAs($u)->postJson('/api/functions/crm-column-delete', ['column_id' => $c])->assertJsonPath('success', true);
        $this->actingAs($u)->postJson('/api/functions/crm-column-delete', ['column_id' => $alien])->assertJsonPath('success', false);
        $this->assertTrue(DB::table('crm_columns')->where('id', $alien)->exists());
    }

    public function test_abas_do_painel_editaveis(): void
    {
        $t = $this->tenant('Loja');
        $u = $this->user($t, 'Vendedor');
        $p = $this->data($u, 'insert', 'crm_pipelines', ['values' => ['tenant_id' => $t, 'name' => 'Vendas', 'kind' => 'sales']])->assertOk()->json('data.0.id');
        $col = $this->data($u, 'insert', 'crm_columns', ['values' => ['tenant_id' => $t, 'pipeline_id' => $p, 'name' => 'Pedidos', 'position' => 0]])->assertOk()->json('data.0.id');

        $tabs = [
            ['key' => 'open', 'label' => 'Abertos'],
            ['key' => 'c_pedidos', 'label' => 'Pedidos', 'column_ids' => [$col]],
            ['key' => 'won', 'label' => 'Vendidos'],
            ['key' => 'lost', 'label' => 'Perdidos', 'hidden' => true],
        ];
        $saved = $this->data($u, 'update', 'crm_pipelines', $this->byId($p) + ['values' => ['status_tabs' => $tabs]])->assertOk()->json('data.0.status_tabs');
        $saved = is_string($saved) ? json_decode($saved, true) : $saved;
        $this->assertSame(['open', 'c_pedidos', 'won', 'lost', 'all'], array_column($saved, 'key'));
        $this->assertSame('Abertos', $saved[0]['label']);
        $this->assertSame([$col], $saved[1]['column_ids']);
        $this->assertTrue($saved[4]['hidden'], 'aba pronta que sumiu da lista fica escondida');

        $bad = fn (array $tabs) => $this->data($u, 'update', 'crm_pipelines', $this->byId($p) + ['values' => ['status_tabs' => $tabs]])->assertStatus(422);
        $bad([['key' => 'open', 'label' => '']]);
        $bad([['key' => 'pedidos', 'label' => 'X']]);
        $bad([['key' => 'c_x', 'label' => 'X', 'column_ids' => []]]);
        $bad([['key' => 'c_x', 'label' => 'X', 'column_ids' => [Schema::newId()]]]);
        $bad([['key' => 'open', 'label' => 'A', 'hidden' => true], ['key' => 'won', 'label' => 'B', 'hidden' => true], ['key' => 'lost', 'label' => 'C', 'hidden' => true], ['key' => 'all', 'label' => 'D', 'hidden' => true]]);

        // null volta ao padrão
        $this->data($u, 'update', 'crm_pipelines', $this->byId($p) + ['values' => ['status_tabs' => null]])->assertOk()->assertJsonPath('data.0.status_tabs', null);
    }
}
