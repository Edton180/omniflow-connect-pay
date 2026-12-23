<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Sst;

use App\Data\Schema;
use App\Models\User;
use App\Services\Sst\SstPpe;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

/** Segurança do Trabalho, fase 5: EPI com CA, entrega com baixa no estoque, assinatura, troca e EPC. */
class SstPpeTest extends TestCase
{
    use RefreshDatabase;

    public function test_entrega_de_epi_baixa_estoque_e_trava_depois_de_assinada(): void
    {
        $t = Schema::newId();
        DB::table('tenants')->insert(['id' => $t, 'name' => 'Clinica', 'slug' => 'clinica', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $id = Schema::newId();
        DB::table('users')->insert(['id' => $id, 'name' => 'Tec', 'email' => 'tec@teste.dev', 'password' => Hash::make('senha12345'), 'is_active' => true, 'email_verified_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $id, 'tenant_id' => $t, 'full_name' => 'Tec']);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $t, 'role' => 'admin']);
        $u = User::findOrFail($id);
        $call = function (string $op, string $table, array $values = [], ?string $rid = null) use ($u) {
            $body = ['table' => $table, 'op' => $op, 'select' => '*'] + ($values ? ['values' => $values] : []) + ($rid ? ['filters' => [['column' => 'id', 'op' => 'eq', 'value' => $rid]]] : []);

            return $this->actingAs($u)->postJson('/api/data', $body);
        };
        $company = $call('insert', 'sst_companies', ['tenant_id' => $t, 'name' => 'Metalúrgica', 'document' => '11222333000181'])->assertOk()->json('data.0.id');
        $emp = $call('insert', 'sst_employees', ['tenant_id' => $t, 'company_id' => $company, 'name' => 'João Silva', 'cpf' => '52998224725', 'status' => 'active'])->assertOk()->json('data.0.id');
        $product = Schema::newId();
        DB::table('products')->insert(['id' => $product, 'tenant_id' => $t, 'name' => 'Luva de vaqueta', 'stock_quantity' => 10, 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);

        $ppe = $call('insert', 'sst_ppe', ['tenant_id' => $t, 'name' => 'Luva de vaqueta', 'category' => 'membros_superiores', 'ca_number' => '0012345', 'ca_expires_on' => now()->addYear()->toDateString(), 'product_id' => $product, 'replace_days' => 30])->assertOk()->json('data.0.id');
        $this->assertSame('12345', DB::table('sst_ppe')->where('id', $ppe)->value('ca_number'));
        $call('insert', 'sst_ppe', ['tenant_id' => $t, 'name' => 'X', 'category' => 'pes'])->assertStatus(422);

        // Entrega: CA guardado, próxima troca em 30 dias e baixa de 2 no estoque
        $d1 = $call('insert', 'sst_ppe_deliveries', ['tenant_id' => $t, 'company_id' => $company, 'employee_id' => $emp, 'ppe_id' => $ppe, 'quantity' => 2, 'delivered_at' => '2026-12-01 10:00:00'])->assertOk()->json('data.0.id');
        $row = DB::table('sst_ppe_deliveries')->where('id', $d1)->first();
        $this->assertSame('12345', $row->ca_number);
        $this->assertSame('2026-12-31', substr((string) $row->next_change_on, 0, 10));
        $this->assertEquals(8, (float) DB::table('products')->where('id', $product)->value('stock_quantity'));
        $this->assertTrue((bool) $row->stock_moved);

        // Assinatura: data do servidor e entrega travada
        $call('update', 'sst_ppe_deliveries', ['signature_url' => 'javascript:alert(1)'], $d1)->assertStatus(422);
        $call('update', 'sst_ppe_deliveries', ['signature_url' => '/files/sst-docs/'.$t.'/a.png', 'geo' => '-23.5,-46.6'], $d1)->assertOk();
        $this->assertNotNull(DB::table('sst_ppe_deliveries')->where('id', $d1)->value('signed_at'));
        $call('update', 'sst_ppe_deliveries', ['quantity' => 5], $d1)->assertStatus(422);
        $call('delete', 'sst_ppe_deliveries', [], $d1)->assertStatus(409);

        // Troca: a entrega anterior é dada como devolvida
        $d2 = $call('insert', 'sst_ppe_deliveries', ['tenant_id' => $t, 'company_id' => $company, 'employee_id' => $emp, 'ppe_id' => $ppe, 'reason' => 'troca', 'delivered_at' => '2026-12-20 09:00:00'])->assertOk()->json('data.0.id');
        $this->assertSame('troca', DB::table('sst_ppe_deliveries')->where('id', $d1)->value('return_reason'));
        $this->assertEquals(7, (float) DB::table('products')->where('id', $product)->value('stock_quantity'));

        // Devolução para o estoque volta o produto; entrega não assinada excluída também devolve
        $call('update', 'sst_ppe_deliveries', ['returned_at' => '2026-12-21 09:00:00', 'return_reason' => 'desligamento', 'returned_to_stock' => true], $d2)->assertOk();
        $this->assertEquals(8, (float) DB::table('products')->where('id', $product)->value('stock_quantity'));
        $d3 = $call('insert', 'sst_ppe_deliveries', ['tenant_id' => $t, 'company_id' => $company, 'employee_id' => $emp, 'ppe_id' => $ppe])->assertOk()->json('data.0.id');
        $this->assertEquals(7, (float) DB::table('products')->where('id', $product)->value('stock_quantity'));
        $call('delete', 'sst_ppe_deliveries', [], $d3)->assertOk();
        $this->assertEquals(8, (float) DB::table('products')->where('id', $product)->value('stock_quantity'));

        // EPI ligado a outro produto depois da entrega: a devolução volta para o produto que saiu
        $other = Schema::newId();
        DB::table('products')->insert(['id' => $other, 'tenant_id' => $t, 'name' => 'Luva nova', 'stock_quantity' => 0, 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $d4 = $call('insert', 'sst_ppe_deliveries', ['tenant_id' => $t, 'company_id' => $company, 'employee_id' => $emp, 'ppe_id' => $ppe])->assertOk()->json('data.0.id');
        $this->assertEquals(7, (float) DB::table('products')->where('id', $product)->value('stock_quantity'));
        $call('update', 'sst_ppe', ['product_id' => $other], $ppe)->assertOk();
        $call('update', 'sst_ppe_deliveries', ['returned_at' => now()->addHour()->toDateTimeString(), 'return_reason' => 'outros', 'returned_to_stock' => true], $d4)->assertOk();
        $this->assertEquals(8, (float) DB::table('products')->where('id', $product)->value('stock_quantity'));
        $this->assertEquals(0, (float) DB::table('products')->where('id', $other)->value('stock_quantity'));

        // CA vencido não é entregue
        $call('update', 'sst_ppe', ['ca_expires_on' => '2026-01-01'], $ppe)->assertOk();
        $call('insert', 'sst_ppe_deliveries', ['tenant_id' => $t, 'company_id' => $company, 'employee_id' => $emp, 'ppe_id' => $ppe])->assertStatus(422);
        $call('delete', 'sst_ppe', [], $ppe)->assertStatus(409);
        $call('delete', 'sst_employees', [], $emp)->assertStatus(409);

        // Base pública de CA: atualiza validade e situação pelo número
        $found = SstPpe::parseCaepi([
            "NR Registro CA|DATA DE VALIDADE|SITUACAO|NR DO PROCESSO|CNPJ|RAZAO SOCIAL|NATUREZA|NOME EQUIPAMENTO\n",
            "12345|15/08/2029|VÁLIDO|1|11222333000181|LUVAS BRASIL LTDA|Nacional|LUVA\n",
            "12345|15/08/2027|VENCIDO|1|11222333000181|LUVAS BRASIL LTDA|Nacional|LUVA\n",
            "99999|15/08/2030|VÁLIDO|1|1|OUTRA|Nacional|BOTA\n",
        ], ['12345' => true]);
        $this->assertSame(['12345'], array_map('strval', array_keys($found)));
        $this->assertSame('2029-08-15', $found['12345']['expires']);
        $this->assertSame(1, SstPpe::applyCaepi($found, $t));
        $p = DB::table('sst_ppe')->where('id', $ppe)->first();
        $this->assertSame('2029-08-15', substr((string) $p->ca_expires_on, 0, 10));
        $this->assertSame('LUVAS BRASIL LTDA', $p->manufacturer);
    }

    public function test_epc_tem_tarefa_de_manutencao_que_se_renova(): void
    {
        $t = Schema::newId();
        DB::table('tenants')->insert(['id' => $t, 'name' => 'Clinica', 'slug' => 'clinica', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $id = Schema::newId();
        DB::table('users')->insert(['id' => $id, 'name' => 'Tec', 'email' => 'tec@teste.dev', 'password' => Hash::make('senha12345'), 'is_active' => true, 'email_verified_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $id, 'tenant_id' => $t, 'full_name' => 'Tec']);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $t, 'role' => 'admin']);
        $u = User::findOrFail($id);
        $call = function (string $op, string $table, array $values = [], ?string $rid = null) use ($u) {
            $body = ['table' => $table, 'op' => $op, 'select' => '*'] + ($values ? ['values' => $values] : []) + ($rid ? ['filters' => [['column' => 'id', 'op' => 'eq', 'value' => $rid]]] : []);

            return $this->actingAs($u)->postJson('/api/data', $body);
        };
        $company = $call('insert', 'sst_companies', ['tenant_id' => $t, 'name' => 'Metalúrgica', 'document' => '11222333000181'])->assertOk()->json('data.0.id');
        $epc = $call('insert', 'sst_epcs', ['tenant_id' => $t, 'company_id' => $company, 'name' => 'Exaustor da cabine de pintura', 'every_days' => 90, 'last_done_on' => '2026-11-01'])->assertOk()->json('data.0.id');
        $row = DB::table('sst_epcs')->where('id', $epc)->first();
        $this->assertSame('2027-01-30', substr((string) $row->next_due_on, 0, 10));
        $task = DB::table('tasks')->where('id', $row->task_id)->first();
        $this->assertStringStartsWith('Manutenção do EPC: Exaustor', $task->title);
        $this->assertSame($id, $task->assigned_to);

        // Tarefa excluída em Tarefas: o EPC ganha outra
        $call('delete', 'tasks', [], $task->id)->assertOk();
        $row = DB::table('sst_epcs')->where('id', $epc)->first();
        $this->assertNotNull($row->task_id);
        $this->assertNotSame($task->id, $row->task_id);
        $task = DB::table('tasks')->where('id', $row->task_id)->first();

        // Concluir a tarefa registra a manutenção de hoje e abre a próxima
        $call('update', 'tasks', ['status' => 'done'], $task->id)->assertOk();
        $row = DB::table('sst_epcs')->where('id', $epc)->first();
        $this->assertSame(now('America/Sao_Paulo')->toDateString(), substr((string) $row->last_done_on, 0, 10));
        $this->assertNotSame($task->id, $row->task_id);
        $this->assertSame('pending', DB::table('tasks')->where('id', $row->task_id)->value('status'));

        // Inativo: a tarefa aberta sai
        $call('update', 'sst_epcs', ['active' => false], $epc)->assertOk();
        $this->assertNull(DB::table('sst_epcs')->where('id', $epc)->value('task_id'));
        $this->assertSame(1, DB::table('tasks')->where('tenant_id', $t)->count());
    }
}
