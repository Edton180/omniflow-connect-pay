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

/** Segurança do Trabalho, fase 11: modalidade das turmas pela NR-35 (só presencial) e pela nova NR-10. */
class SstNormsTest extends TestCase
{
    use RefreshDatabase;

    public function test_modalidade_da_turma_segue_a_norma(): void
    {
        $t = Schema::newId();
        DB::table('tenants')->insert(['id' => $t, 'name' => 'Clinica', 'slug' => 'clinica', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $id = Schema::newId();
        DB::table('users')->insert(['id' => $id, 'name' => 'Ana', 'email' => 'ana@teste.dev', 'password' => Hash::make('senha12345'), 'is_active' => true, 'email_verified_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $id, 'tenant_id' => $t, 'full_name' => 'Ana']);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $t, 'role' => 'tenant_admin']);
        $u = User::findOrFail($id);
        $course = fn (string $nr) => tap(Schema::newId(), fn ($c) => DB::table('sst_courses')->insert(['id' => $c, 'tenant_id' => $t, 'name' => "Curso {$nr}", 'nr' => $nr, 'hours' => 8]));
        $nr35 = $course('NR-35');
        $nr10 = $course('NR 10');
        $save = fn (string $c, string $mod, string $start) => $this->actingAs($u)->postJson('/api/data', ['table' => 'sst_trainings', 'op' => 'insert', 'select' => 'id',
            'values' => ['tenant_id' => $t, 'kind' => 'training', 'course_id' => $c, 'modality' => $mod, 'starts_at' => $start, 'remind' => false]]);

        $save($nr35, 'ead', '2026-08-03T11:00:00Z')->assertStatus(422)->assertJsonPath('error.message', fn ($m) => str_contains((string) $m, 'NR-35 exige treinamento presencial'));
        $save($nr35, 'semipresencial', '2026-08-03T11:00:00Z')->assertStatus(422);
        $save($nr35, 'presencial', '2026-08-03T11:00:00Z')->assertSuccessful();
        $save($nr35, 'ead', '2026-07-10T11:00:00Z')->assertSuccessful(); // antes da portaria
        $save($nr10, 'ead', '2027-06-01T11:00:00Z')->assertStatus(422);
        $save($nr10, 'semipresencial', '2027-06-01T11:00:00Z')->assertSuccessful();
        $save($nr10, 'ead', '2027-05-31T11:00:00Z')->assertSuccessful();
        $save($nr35, 'online', '2026-05-01T11:00:00Z')->assertStatus(422);
        // Mudar a modalidade depois também passa pela regra
        $ok = DB::table('sst_trainings')->where('course_id', $nr35)->where('modality', 'presencial')->value('id');
        $this->actingAs($u)->postJson('/api/data', ['table' => 'sst_trainings', 'op' => 'update', 'values' => ['modality' => 'ead'],
            'filters' => [['column' => 'id', 'op' => 'eq', 'value' => $ok]]])->assertStatus(422);
    }
}
