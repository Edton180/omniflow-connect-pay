<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Sst;

use App\Data\Schema;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

/** Segurança do Trabalho, fase 2b: documento emitido congela riscos e ações, não muda e renova em nova versão. */
class SstProgramsTest extends TestCase
{
    use RefreshDatabase;

    public function test_emitir_congela_o_inventario_e_renovar_cria_nova_versao(): void
    {
        $t = Schema::newId();
        DB::table('tenants')->insert(['id' => $t, 'name' => 'Clinica', 'slug' => 'clinica', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $id = Schema::newId();
        DB::table('users')->insert(['id' => $id, 'name' => 'Tec', 'email' => 'tec@teste.dev', 'password' => Hash::make('senha12345'), 'is_active' => true, 'email_verified_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $id, 'tenant_id' => $t, 'full_name' => 'Tec']);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $t, 'role' => 'agent']);
        $u = User::findOrFail($id);
        $call = function (string $op, string $table, array $values = [], ?string $rid = null) use ($u) {
            $body = ['table' => $table, 'op' => $op, 'select' => '*'] + ($values ? ['values' => $values] : []) + ($rid ? ['filters' => [['column' => 'id', 'op' => 'eq', 'value' => $rid]]] : []);

            return $this->actingAs($u)->postJson('/api/data', $body);
        };

        $company = $call('insert', 'sst_companies', ['tenant_id' => $t, 'name' => 'Metalúrgica', 'document' => '11222333000181'])->json('data.0.id');
        $pro = Schema::newId();
        DB::table('sst_professionals')->insert(['id' => $pro, 'tenant_id' => $t, 'name' => 'Eng. Lins', 'kind' => 'engenheiro', 'council' => 'CREA', 'council_number' => '123']);
        $call('insert', 'sst_risks', ['tenant_id' => $t, 'company_id' => $company, 'hazard_type' => 'fisico', 'hazard' => 'Ruído', 'probability' => 4, 'severity' => 4])->assertOk();

        $pgr = $call('insert', 'sst_programs', ['tenant_id' => $t, 'company_id' => $company, 'kind' => 'pgr', 'title' => 'PGR', 'status' => 'issued', 'version' => 9, 'snapshot' => ['x' => 1], 'sections' => [['title' => 'Introdução', 'body' => 'Texto']]])->assertOk()->json('data.0');
        $this->assertSame('draft', $pgr['status']);
        $this->assertSame(1, $pgr['version']);
        $this->assertNull($pgr['snapshot']);

        // Emitir pede responsável; depois congela riscos, empresa e validade de 2 anos
        $call('update', 'sst_programs', ['status' => 'issued'], $pgr['id'])->assertStatus(422);
        $issued = $call('update', 'sst_programs', ['status' => 'issued', 'responsible_id' => $pro, 'valid_from' => '2026-12-01'], $pgr['id'])->assertOk()->json('data.0');
        $this->assertSame('2028-12-01', $issued['valid_until']);
        $this->assertSame('Ruído', $issued['snapshot']['risks'][0]['hazard']);
        $this->assertSame('Alto', $issued['snapshot']['risks'][0]['level']);
        $this->assertSame('Eng. Lins', $issued['snapshot']['responsible']['name']);
        $this->assertSame($id, $issued['issued_by']);
        $this->assertMatchesRegularExpression('/^[2-9A-F]{10}$/', $issued['auth_code']);

        // Laudo de insalubridade: grau validado e conclusão por risco no retrato emitido
        $call('insert', 'sst_risks', ['tenant_id' => $t, 'company_id' => $company, 'hazard_type' => 'fisico', 'hazard' => 'Calor', 'insalubrity' => 'alto'])->assertStatus(422);
        $call('insert', 'sst_risks', ['tenant_id' => $t, 'company_id' => $company, 'hazard_type' => 'fisico', 'hazard' => 'Calor', 'insalubrity' => 'medio', 'insalubrity_annex' => '3 - Calor', 'danger_annex' => '4 - Energia elétrica'])->assertOk();
        $ltip = $call('insert', 'sst_programs', ['tenant_id' => $t, 'company_id' => $company, 'kind' => 'ltip', 'title' => 'Laudo', 'responsible_id' => $pro, 'auth_code' => 'XXXX'])->assertOk()->json('data.0');
        $this->assertNull($ltip['auth_code']);
        $l = $call('update', 'sst_programs', ['status' => 'issued'], $ltip['id'])->assertOk()->json('data.0');
        $this->assertNull($l['valid_until']);
        $this->assertNotSame($issued['auth_code'], $l['auth_code']);
        $calor = collect($l['snapshot']['risks'])->firstWhere('hazard', 'Calor');
        $this->assertSame(['medio', '3 - Calor', '4 - Energia elétrica'], [$calor['insalubrity'], $calor['insalubrity_annex'], $calor['danger_annex']]);
        $call('delete', 'sst_risks', [], DB::table('sst_risks')->where('hazard', 'Calor')->value('id'));

        // Mudar o inventário depois não muda o documento emitido; o emitido não aceita edição nem exclusão
        $call('insert', 'sst_risks', ['tenant_id' => $t, 'company_id' => $company, 'hazard_type' => 'quimico', 'hazard' => 'Fumos'])->assertOk();
        $call('update', 'sst_programs', ['title' => 'Outro'], $pgr['id'])->assertStatus(409);
        $call('delete', 'sst_programs', [], $pgr['id'])->assertStatus(409);
        $this->assertCount(1, json_decode(DB::table('sst_programs')->where('id', $pgr['id'])->value('snapshot'), true)['risks']);

        // Renovar: nova versão com os textos da anterior
        $v2 = $call('insert', 'sst_programs', ['tenant_id' => $t, 'company_id' => $company, 'previous_id' => $pgr['id']])->assertOk()->json('data.0');
        $this->assertSame(2, $v2['version']);
        $this->assertSame('pgr', $v2['kind']);
        $this->assertSame('Introdução', $v2['sections'][0]['title']);
        $this->assertSame($pro, $v2['responsible_id']);
        $call('delete', 'sst_programs', [], $v2['id'])->assertOk();

        // Empresa troca de matriz: o documento novo mostra o critério de cada matriz usada
        $mx = Schema::newId();
        DB::table('sst_risk_matrices')->insert(['id' => $mx, 'tenant_id' => $t, 'name' => 'Matriz 3 x 3', 'probability_labels' => json_encode(['B', 'M', 'A']), 'severity_labels' => json_encode(['B', 'M', 'A']), 'formula' => 'sum', 'bands' => json_encode([['max' => 6, 'label' => 'Único', 'color' => '#000000']]), 'is_default' => false]);
        DB::table('sst_companies')->where('id', $company)->update(['risk_matrix_id' => $mx]);
        $call('insert', 'sst_risks', ['tenant_id' => $t, 'company_id' => $company, 'hazard_type' => 'fisico', 'hazard' => 'Calor', 'probability' => 1, 'severity' => 1])->assertOk();
        $pre = $call('insert', 'sst_programs', ['tenant_id' => $t, 'company_id' => $company, 'kind' => 'preliminar', 'title' => 'Levantamento', 'responsible_id' => $pro])->json('data.0.id');
        $snap = $call('update', 'sst_programs', ['status' => 'issued'], $pre)->assertOk()->json('data.0.snapshot');
        $this->assertSame(['Matriz padrão do sistema', 'Matriz 3 x 3'], array_column($snap['matrices'], 'name'));
        $byHazard = array_column($snap['risks'], 'matrix', 'hazard');
        $this->assertSame(0, $byHazard['Ruído']);
        $this->assertSame(1, $byHazard['Calor']);
        $this->assertSame('sum', $snap['matrix']['formula']);

        // Cancelar o emitido é permitido; depois disso nada muda
        $call('update', 'sst_programs', ['status' => 'canceled'], $pgr['id'])->assertOk();
        $call('update', 'sst_programs', ['status' => 'issued'], $pgr['id'])->assertStatus(409);
    }
}
