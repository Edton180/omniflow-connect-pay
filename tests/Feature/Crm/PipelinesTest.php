<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Crm;

use App\Data\Hooks;
use App\Data\Schema;
use App\Models\User;
use App\Services\Crm\CrmRules;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

/** CRM: vários painéis, ganho e perda com motivo, perda automática e lixeira de 30 dias. */
class PipelinesTest extends TestCase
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

    public function test_paineis_ganho_perda_e_regras_da_empresa(): void
    {
        $t = $this->tenant('Loja');
        $u = $this->user($t, 'Vendedor');
        $other = $this->tenant('Outra');
        $alien = Schema::newId();
        DB::table('crm_pipelines')->insert(['id' => $alien, 'tenant_id' => $other, 'name' => 'Alheio', 'created_at' => now(), 'updated_at' => now()]);

        // Etapa sem painel cai no painel padrão (criado na hora)
        $col = $this->data($u, 'insert', 'crm_columns', ['values' => ['tenant_id' => $t, 'name' => 'Novo', 'position' => 0]])->assertOk()->json('data.0');
        $default = DB::table('crm_pipelines')->where('tenant_id', $t)->value('id');
        $this->assertSame($default, $col['pipeline_id']);
        $this->data($u, 'insert', 'crm_columns', ['values' => ['tenant_id' => $t, 'pipeline_id' => $alien, 'name' => 'X', 'position' => 1]])->assertStatus(422);

        // Mesma posição em painéis diferentes é permitida
        $p2 = $this->data($u, 'insert', 'crm_pipelines', ['values' => ['tenant_id' => $t, 'name' => 'Pós-venda', 'kind' => 'management']])->assertOk()->json('data.0.id');
        $this->data($u, 'insert', 'crm_columns', ['values' => ['tenant_id' => $t, 'pipeline_id' => $p2, 'name' => 'Entrega', 'position' => 0]])->assertOk();

        $lead = $this->data($u, 'insert', 'crm_leads', ['values' => ['tenant_id' => $t, 'column_id' => $col['id'], 'name' => 'Ana', 'value' => 500]])->assertOk()->json('data.0');
        $this->assertSame('open', $lead['status']);
        $reason = $this->data($u, 'insert', 'crm_loss_reasons', ['values' => ['tenant_id' => $t, 'name' => 'Preço']])->assertOk()->json('data.0.id');

        $lost = $this->data($u, 'update', 'crm_leads', ['filters' => [['column' => 'id', 'op' => 'eq', 'value' => $lead['id']]], 'values' => ['status' => 'lost', 'lost_reason_id' => $reason, 'lost_note' => 'Achou caro']])->assertOk()->json('data.0');
        $this->assertNotNull($lost['closed_at']);
        $won = $this->data($u, 'update', 'crm_leads', ['filters' => [['column' => 'id', 'op' => 'eq', 'value' => $lead['id']]], 'values' => ['status' => 'won']])->assertOk()->json('data.0');
        $this->assertNull($won['lost_reason_id'], 'ganhar limpa o motivo de perda');
        $this->data($u, 'update', 'crm_leads', ['filters' => [['column' => 'id', 'op' => 'eq', 'value' => $lead['id']]], 'values' => ['status' => 'talvez']])->assertStatus(422);
        $reopen = $this->data($u, 'update', 'crm_leads', ['filters' => [['column' => 'id', 'op' => 'eq', 'value' => $lead['id']]], 'values' => ['status' => 'open']])->assertOk()->json('data.0');
        $this->assertNull($reopen['closed_at']);
    }

    public function test_perda_automatica_e_lixeira(): void
    {
        $t = $this->tenant('Loja');
        $p = Schema::newId();
        DB::table('crm_pipelines')->insert(['id' => $p, 'tenant_id' => $t, 'name' => 'Vendas', 'kind' => 'sales', 'auto_lose_days' => 7, 'created_at' => now(), 'updated_at' => now()]);
        $col = Schema::newId();
        DB::table('crm_columns')->insert(['id' => $col, 'tenant_id' => $t, 'pipeline_id' => $p, 'name' => 'Proposta', 'position' => 0]);
        $lead = fn (string $name, $updated, array $extra = []) => tap(Schema::newId(), fn ($id) => DB::table('crm_leads')->insert($extra + ['id' => $id, 'tenant_id' => $t, 'column_id' => $col, 'name' => $name, 'updated_at' => $updated, 'created_at' => $updated]));
        $parado = $lead('Parado', now()->subDays(8));
        $recente = $lead('Recente', now()->subDays(2));
        $ganho = $lead('Ganho', now()->subDays(30), ['status' => 'won']);
        $velho = $lead('Lixo velho', now()->subDays(40), ['deleted_at' => now()->subDays(31)]);
        $novo = $lead('Lixo novo', now()->subDays(40), ['deleted_at' => now()->subDays(3)]);

        $this->artisan('crm:housekeeping')->assertSuccessful();

        $this->assertSame('lost', DB::table('crm_leads')->where('id', $parado)->value('status'));
        $this->assertStringContainsString('7 dias', (string) DB::table('crm_leads')->where('id', $parado)->value('lost_note'));
        $this->assertSame('open', DB::table('crm_leads')->where('id', $recente)->value('status'));
        $this->assertSame('won', DB::table('crm_leads')->where('id', $ganho)->value('status'));
        $this->assertFalse(DB::table('crm_leads')->where('id', $velho)->exists());
        $this->assertTrue(DB::table('crm_leads')->where('id', $novo)->exists());

        // Painel na lixeira há mais de 30 dias leva etapas e cards junto
        DB::table('crm_pipelines')->where('id', $p)->update(['deleted_at' => now()->subDays(31)]);
        CrmRules::housekeeping();
        $this->assertFalse(DB::table('crm_columns')->where('id', $col)->exists());
        $this->assertFalse(DB::table('crm_leads')->where('id', $recente)->exists());
    }

    public function test_card_automatico_do_atendimento_vai_para_o_primeiro_painel_de_vendas(): void
    {
        $t = $this->tenant('Loja');
        $gestao = Schema::newId();
        $vendas = Schema::newId();
        DB::table('crm_pipelines')->insert([
            ['id' => $gestao, 'tenant_id' => $t, 'name' => 'Gestão', 'kind' => 'management', 'position' => 0, 'created_at' => now(), 'updated_at' => now()],
            ['id' => $vendas, 'tenant_id' => $t, 'name' => 'Vendas', 'kind' => 'sales', 'position' => 1, 'created_at' => now(), 'updated_at' => now()],
        ]);
        $g = Schema::newId();
        $v = Schema::newId();
        DB::table('crm_columns')->insert([
            ['id' => $g, 'tenant_id' => $t, 'pipeline_id' => $gestao, 'name' => 'Tarefa', 'position' => 0],
            ['id' => $v, 'tenant_id' => $t, 'pipeline_id' => $vendas, 'name' => 'Novo', 'position' => 0],
        ]);
        $method = new \ReflectionMethod(Hooks::class, 'createCrmLead');
        $contact = Schema::newId();
        DB::table('contacts')->insert(['id' => $contact, 'tenant_id' => $t, 'name' => 'Bia', 'phone' => '5511999990000']);
        $ticket = Schema::newId();
        DB::table('tickets')->insert(['id' => $ticket, 'tenant_id' => $t, 'contact_id' => $contact, 'channel' => 'whatsapp', 'status' => 'open', 'created_at' => now(), 'updated_at' => now()]);
        $method->invoke(null, ['id' => $ticket, 'tenant_id' => $t, 'contact_id' => $contact]);
        $this->assertSame($v, DB::table('crm_leads')->where('contact_id', $contact)->value('column_id'));
    }

    public function test_campos_personalizados_e_prazo_do_card(): void
    {
        $t = $this->tenant('Loja');
        $u = $this->user($t, 'Vendedor');

        $this->data($u, 'insert', 'crm_fields', ['values' => ['tenant_id' => $t, 'label' => 'Origem', 'type' => 'select', 'options' => []]])->assertStatus(422);
        $this->data($u, 'insert', 'crm_fields', ['values' => ['tenant_id' => $t, 'label' => 'X', 'type' => 'arquivo']])->assertStatus(422);
        $field = $this->data($u, 'insert', 'crm_fields', ['values' => ['tenant_id' => $t, 'label' => 'Origem', 'type' => 'select', 'options' => [' Site ', '', 'Indicação']]])->assertOk()->json('data.0');
        $this->assertSame(['Site', 'Indicação'], $field['options']);
        // Renomear sem mandar as opções mantém as que já existem
        $this->data($u, 'update', 'crm_fields', ['values' => ['label' => 'Origem do lead'], 'filters' => [['column' => 'id', 'op' => 'eq', 'value' => $field['id']]]])->assertOk();

        $col = $this->data($u, 'insert', 'crm_columns', ['values' => ['tenant_id' => $t, 'name' => 'Novo', 'position' => 0]])->json('data.0');
        $lead = $this->data($u, 'insert', 'crm_leads', ['values' => ['tenant_id' => $t, 'column_id' => $col['id'], 'name' => 'Ana', 'position' => 0,
            'due_date' => '2026-12-30', 'custom' => [$field['id'] => 'Site']]])->assertOk()->json('data.0');
        $this->assertSame('Site', $lead['custom'][$field['id']]);
        $this->assertStringStartsWith('2026-12-30', (string) $lead['due_date']);
        $this->data($u, 'update', 'crm_leads', ['values' => ['custom' => 'texto'], 'filters' => [['column' => 'id', 'op' => 'eq', 'value' => $lead['id']]]])->assertStatus(422);
    }
}
