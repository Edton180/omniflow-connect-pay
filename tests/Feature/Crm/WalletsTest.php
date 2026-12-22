<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Crm;

use App\Data\Schema;
use App\Models\User;
use App\Services\Crm\ContactWallets;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

/** Carteiras de clientes (única e múltipla), carteirização automática, contatos do dono e junção de duplicados. */
class WalletsTest extends TestCase
{
    use RefreshDatabase;

    private function tenant(array $extra = []): string
    {
        $id = Schema::newId();
        DB::table('tenants')->insert(['id' => $id, 'name' => 'Loja', 'slug' => 'loja'.substr($id, 0, 6), 'is_active' => true, 'created_at' => now(), 'updated_at' => now()] + $extra);

        return $id;
    }

    private function user(string $tenant, string $name, string $role = 'agent'): User
    {
        $id = Schema::newId();
        DB::table('users')->insert(['id' => $id, 'name' => $name, 'email' => strtolower($name).'@teste.dev', 'password' => Hash::make('senha12345'), 'is_active' => true, 'email_verified_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $id, 'tenant_id' => $tenant, 'full_name' => $name]);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $tenant, 'role' => $role]);

        return User::findOrFail($id);
    }

    private function contact(string $tenant, string $name, array $extra = []): string
    {
        $id = Schema::newId();
        DB::table('contacts')->insert(['id' => $id, 'tenant_id' => $tenant, 'name' => $name, 'created_at' => now(), 'updated_at' => now()] + $extra);

        return $id;
    }

    private function data(User $u, string $op, string $table, array $body)
    {
        return $this->actingAs($u)->postJson('/api/data', ['table' => $table, 'op' => $op, 'select' => '*'] + $body);
    }

    private function eq(string $id): array
    {
        return ['filters' => [['column' => 'id', 'op' => 'eq', 'value' => $id]]];
    }

    public function test_carteira_unica_com_prazo_e_restricao(): void
    {
        $t = $this->tenant(['wallet_auto' => 'first_ticket', 'wallet_months' => 3]);
        $admin = $this->user($t, 'Gerente', 'tenant_admin');
        $ana = $this->user($t, 'Ana');
        $bia = $this->user($t, 'Bia');

        $this->data($admin, 'update', 'tenants', ['values' => ['wallet_months' => 13]] + $this->eq($t))->assertStatus(422);
        $this->data($admin, 'update', 'tenants', ['values' => ['wallet_auto' => 'sempre']] + $this->eq($t))->assertStatus(422);

        // Quem assume o primeiro atendimento vira dono, com o prazo da empresa
        $c = $this->contact($t, 'Cliente');
        $ticket = Schema::newId();
        DB::table('tickets')->insert(['id' => $ticket, 'tenant_id' => $t, 'contact_id' => $c, 'channel' => 'whatsapp', 'status' => 'open', 'created_at' => now(), 'updated_at' => now()]);
        $this->data($ana, 'update', 'tickets', ['values' => ['assigned_to' => $ana->id]] + $this->eq($ticket))->assertOk();
        $row = DB::table('contacts')->where('id', $c)->first();
        $this->assertSame($ana->id, $row->owner_id);
        $this->assertEqualsWithDelta(now()->addMonths(3)->timestamp, strtotime($row->owner_until), 120);

        // Outro atendimento não tira o contato de quem já é dono
        $this->data($bia, 'update', 'tickets', ['values' => ['assigned_to' => $bia->id]] + $this->eq($ticket))->assertOk();
        $this->assertSame($ana->id, DB::table('contacts')->where('id', $c)->value('owner_id'));
        $this->assertSame($ana->id, ContactWallets::ownerFor($c, null));

        // Restrição: Bia não vê o contato de Ana (depois que o atendimento volta para Ana); gerente vê
        DB::table('tickets')->where('id', $ticket)->update(['assigned_to' => $ana->id]);
        $free = $this->contact($t, 'Sem dono');
        $ids = fn (User $u) => collect($this->data($u, 'select', 'contacts', [])->assertOk()->json('data'))->pluck('id')->sort()->values()->all();
        $this->assertCount(2, $ids($bia), 'sem restrição vê todos');
        DB::table('tenants')->where('id', $t)->update(['wallet_restrict' => true]);
        $this->assertSame([$free], $ids($bia));
        $this->assertCount(2, $ids($ana));
        $this->assertCount(2, $ids($admin));

        // Atendente não se põe como dono do contato de outro
        $this->data($bia, 'update', 'contacts', ['values' => ['owner_id' => $bia->id]] + $this->eq($free))->assertOk();
        $this->assertNull(DB::table('contacts')->where('id', $free)->value('owner_id'));

        // Atendimento esperando na fila: só quem enxerga a fila vê o contato
        $vendas = Schema::newId();
        DB::table('queues')->insert(['id' => $vendas, 'tenant_id' => $t, 'name' => 'Vendas']);
        DB::table('queue_members')->insert(['id' => Schema::newId(), 'queue_id' => $vendas, 'user_id' => $ana->id, 'tenant_id' => $t]);
        DB::table('tenants')->where('id', $t)->update(['ticket_visibility' => 'queues']);
        DB::table('tickets')->insert(['id' => Schema::newId(), 'tenant_id' => $t, 'contact_id' => $c, 'queue_id' => $vendas, 'channel' => 'whatsapp', 'status' => 'open', 'created_at' => now(), 'updated_at' => now()]);
        DB::table('tickets')->where('id', $ticket)->update(['assigned_to' => null, 'status' => 'closed']);
        $this->assertSame([$free], $ids($bia), 'Bia não está na fila Vendas');
        DB::table('queue_members')->insert(['id' => Schema::newId(), 'queue_id' => $vendas, 'user_id' => $bia->id, 'tenant_id' => $t]);
        $this->assertCount(2, $ids($bia));
        DB::table('queue_members')->where('user_id', $bia->id)->delete();

        // Prazo vencido: contato volta a ficar sem dono
        DB::table('contacts')->where('id', $c)->update(['owner_until' => now()->subMinute()]);
        $this->assertNull(ContactWallets::ownerFor($c, null));
        $this->assertCount(2, $ids($bia), 'carteira vencida libera o contato antes da limpeza');
        $this->assertSame(1, ContactWallets::expire());
        $this->assertNull(DB::table('contacts')->where('id', $c)->value('owner_id'));
    }

    public function test_carteira_multipla_e_negocio_ganho(): void
    {
        $t = $this->tenant(['wallet_mode' => 'multiple', 'wallet_auto' => 'won']);
        $ana = $this->user($t, 'Ana');
        $bia = $this->user($t, 'Bia');
        $vendas = Schema::newId();
        $suporte = Schema::newId();
        DB::table('queues')->insert([['id' => $vendas, 'tenant_id' => $t, 'name' => 'Vendas'], ['id' => $suporte, 'tenant_id' => $t, 'name' => 'Suporte']]);
        $c = $this->contact($t, 'Cliente');
        $ticket = Schema::newId();
        DB::table('tickets')->insert(['id' => $ticket, 'tenant_id' => $t, 'contact_id' => $c, 'queue_id' => $vendas, 'assigned_to' => $ana->id, 'channel' => 'whatsapp', 'status' => 'open', 'created_at' => now(), 'updated_at' => now()]);
        $col = $this->data($ana, 'insert', 'crm_columns', ['values' => ['tenant_id' => $t, 'name' => 'Novo', 'position' => 0]])->json('data.0.id');
        $lead = $this->data($ana, 'insert', 'crm_leads', ['values' => ['tenant_id' => $t, 'column_id' => $col, 'contact_id' => $c, 'ticket_id' => $ticket, 'name' => 'Cliente']])->json('data.0.id');
        $this->assertSame(0, DB::table('contact_wallets')->count());

        $this->data($ana, 'update', 'crm_leads', ['values' => ['status' => 'won']] + $this->eq($lead))->assertOk();
        $this->assertSame($ana->id, DB::table('contact_wallets')->where('contact_id', $c)->where('queue_id', $vendas)->value('user_id'));
        $this->assertNull(DB::table('contacts')->where('id', $c)->value('owner_id'), 'na múltipla a carteira é por fila');

        // Cada fila tem o seu dono; só administrador ou supervisor mexe na carteira
        $sup = $this->user($t, 'Sup', 'supervisor');
        $this->data($bia, 'insert', 'contact_wallets', ['values' => ['tenant_id' => $t, 'contact_id' => $c, 'queue_id' => $suporte, 'user_id' => $bia->id]])->assertStatus(403);
        $this->data($sup, 'insert', 'contact_wallets', ['values' => ['tenant_id' => $t, 'contact_id' => $c, 'queue_id' => $suporte, 'user_id' => $bia->id]])->assertOk();
        $this->assertSame($ana->id, ContactWallets::ownerFor($c, $vendas));
        $this->assertSame($bia->id, ContactWallets::ownerFor($c, $suporte));
    }

    public function test_juntar_contatos_duplicados(): void
    {
        $t = $this->tenant();
        $u = $this->user($t, 'Ana');
        $keep = $this->contact($t, 'Maria', ['phone' => '5511999990000', 'tags' => json_encode(['vip']), 'custom_fields' => json_encode(['cpf' => '1'])]);
        $dup = $this->contact($t, 'Maria Silva', ['phone' => '551199990000', 'email' => 'maria@x.dev', 'tags' => json_encode(['loja', 'vip']), 'custom_fields' => json_encode(['cpf' => '2', 'cidade' => 'SP'])]);
        $this->contact($t, 'Outra', ['phone' => '5521988887777']);
        $channel = Schema::newId();
        DB::table('channels')->insert(['id' => $channel, 'tenant_id' => $t, 'name' => 'Zap', 'type' => 'zapi', 'status' => 'active', 'created_at' => now(), 'updated_at' => now()]);
        $ticket = Schema::newId();
        DB::table('tickets')->insert(['id' => $ticket, 'tenant_id' => $t, 'contact_id' => $dup, 'channel' => 'whatsapp', 'status' => 'closed', 'created_at' => now(), 'updated_at' => now()]);
        DB::table('conversations')->insert([['id' => Schema::newId(), 'tenant_id' => $t, 'channel_id' => $channel, 'contact_id' => $keep], ['id' => Schema::newId(), 'tenant_id' => $t, 'channel_id' => $channel, 'contact_id' => $dup]]);

        // Nono dígito: os dois números são o mesmo cliente
        $groups = $this->actingAs($u)->postJson('/api/functions/contacts-merge', ['find' => true])->assertOk()->json('groups');
        $this->assertCount(1, $groups);
        $this->assertEqualsCanonicalizing([$keep, $dup], array_column($groups[0], 'id'));

        $this->actingAs($u)->postJson('/api/functions/contacts-merge', ['keep_id' => $keep, 'merge_id' => $keep])->assertJsonPath('error', 'Escolha dois contatos diferentes.');
        $this->actingAs($u)->postJson('/api/functions/contacts-merge', ['keep_id' => $keep, 'merge_id' => $dup])->assertOk()->assertJsonPath('success', true);

        $this->assertNull(DB::table('contacts')->where('id', $dup)->first());
        $this->assertSame($keep, DB::table('tickets')->where('id', $ticket)->value('contact_id'));
        $this->assertSame(1, DB::table('conversations')->where('contact_id', $keep)->count(), 'conversa repetida do mesmo canal fica uma só');
        $row = DB::table('contacts')->where('id', $keep)->first();
        $this->assertSame('Maria', $row->name);
        $this->assertSame('maria@x.dev', $row->email);
        $this->assertSame(['vip', 'loja'], json_decode($row->tags, true));
        $this->assertSame(['cpf' => '1', 'cidade' => 'SP'], json_decode($row->custom_fields, true));
    }
}
