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

/** Resolver em Atendimentos grava o motivo do encerramento junto com o status. */
class CloseReasonTest extends TestCase
{
    use RefreshDatabase;

    public function test_atendente_resolve_com_motivo(): void
    {
        $tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $tenant, 'name' => 'Loja', 'slug' => 'loja', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $uid = Schema::newId();
        DB::table('users')->insert(['id' => $uid, 'name' => 'Ana', 'email' => 'ana@teste.dev', 'password' => Hash::make('senha12345'), 'is_active' => true, 'email_verified_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $uid, 'tenant_id' => $tenant, 'full_name' => 'Ana']);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $uid, 'tenant_id' => $tenant, 'role' => 'agent']);
        $contact = Schema::newId();
        DB::table('contacts')->insert(['id' => $contact, 'tenant_id' => $tenant, 'name' => 'Cliente', 'created_at' => now(), 'updated_at' => now()]);
        $ticket = Schema::newId();
        DB::table('tickets')->insert(['id' => $ticket, 'tenant_id' => $tenant, 'contact_id' => $contact, 'channel' => 'webchat', 'status' => 'open', 'created_at' => now(), 'updated_at' => now()]);

        $this->actingAs(User::findOrFail($uid))->postJson('/api/data', [
            'table' => 'tickets', 'op' => 'update',
            'values' => ['status' => 'closed', 'closed_at' => now()->toIso8601String(), 'close_reason' => 'Venda feita'],
            'filters' => [['column' => 'id', 'op' => 'eq', 'value' => $ticket]],
        ])->assertOk();

        $row = DB::table('tickets')->where('id', $ticket)->first();
        $this->assertSame('closed', $row->status);
        $this->assertSame('Venda feita', $row->close_reason);
    }
}
