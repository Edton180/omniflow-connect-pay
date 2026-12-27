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

/** Segurança do Trabalho, fase 10b: centros de custo, contratos, pré-faturamento e proposta aceita pelo link. */
class SstBillingTest extends TestCase
{
    use RefreshDatabase;

    public function test_contrato_prefaturamento_e_proposta(): void
    {
        $t = Schema::newId();
        DB::table('tenants')->insert(['id' => $t, 'name' => 'Clinica Vida', 'slug' => 'clinica', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $make = function (string $email, string $role) use ($t) {
            $id = Schema::newId();
            DB::table('users')->insert(['id' => $id, 'name' => $email, 'email' => $email, 'password' => Hash::make('senha12345'), 'is_active' => true, 'email_verified_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
            DB::table('profiles')->insert(['id' => $id, 'tenant_id' => $t, 'full_name' => $email]);
            DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $t, 'role' => $role]);

            return User::findOrFail($id);
        };
        $admin = $make('adm@teste.dev', 'tenant_admin');
        $agent = $make('agente@teste.dev', 'agent');
        $fn = fn (array $body, ?User $as = null) => $this->actingAs($as ?? $admin)->postJson('/api/functions/sst-billing', $body + ['tenant_id' => $t]);
        $fin = fn (array $body) => $this->actingAs($admin)->postJson('/api/functions/finance', $body + ['tenant_id' => $t]);
        $row = function (string $table, array $v) use ($t) {
            $id = Schema::newId();
            DB::table($table)->insert(['id' => $id, 'tenant_id' => $t] + $v);

            return $id;
        };

        // Centros de custo no Financeiro
        $cc = $fin(['action' => 'cost_center_save', 'name' => 'Segurança do Trabalho'])->assertOk()->json('cost_center.id');
        $other = $fin(['action' => 'cost_center_save', 'name' => 'Loja'])->json('cost_center.id');
        $cat = DB::table('finance_categories')->where('tenant_id', $t)->where('kind', 'income')->value('id') ?? $fin(['action' => 'categories'])->json('categories.0.id');
        $cat = DB::table('finance_categories')->where('tenant_id', $t)->where('kind', 'income')->value('id');
        $fin(['action' => 'payable_save', 'description' => 'Aluguel da clínica', 'amount' => 1000, 'due_date' => now()->startOfMonth()->addDays(9)->toDateString(), 'cost_center_id' => $cc])->assertOk();
        $fin(['action' => 'payable_save', 'description' => 'Mercadoria da loja', 'amount' => 300, 'due_date' => now()->startOfMonth()->addDays(9)->toDateString(), 'cost_center_id' => $other])->assertOk();
        $fin(['action' => 'payable_save', 'description' => 'X', 'amount' => 1, 'due_date' => now()->toDateString(), 'cost_center_id' => Schema::newId()])->assertJsonPath('error', 'Centro de custo não encontrado.');
        $this->assertCount(1, $fin(['action' => 'payables', 'status' => 'all', 'cost_center_id' => $cc])->json('payables'));

        $company = $row('sst_companies', ['name' => 'Metalúrgica Teste', 'document' => '11222333000181', 'phone' => '11988887777', 'contact_name' => 'Ana']);
        $audio = $row('sst_exams', ['name' => 'Audiometria', 'kind' => 'complementar', 'is_active' => true]);
        $clin = $row('sst_exams', ['name' => 'Exame clínico', 'kind' => 'clinico', 'is_active' => true]);
        $course = $row('sst_courses', ['name' => 'NR-35 Trabalho em altura']);
        $start = now()->startOfMonth();
        $period = $start->format('Y-m');
        $e1 = $row('sst_employees', ['company_id' => $company, 'name' => 'A', 'cpf' => '39053344705', 'status' => 'active', 'admission_date' => $start->copy()->subYear()->toDateString()]);
        $row('sst_employees', ['company_id' => $company, 'name' => 'B', 'cpf' => '52998224725', 'status' => 'active']);
        $row('sst_employees', ['company_id' => $company, 'name' => 'C', 'cpf' => '11144477735', 'status' => 'dismissed', 'dismissal_date' => $start->copy()->subMonth()->toDateString()]);
        $row('sst_employee_exams', ['company_id' => $company, 'employee_id' => $e1, 'exam_id' => $audio, 'performed_at' => $start->toDateString(), 'next_due' => $start->copy()->addYear()->toDateString()]);
        $row('sst_employee_exams', ['company_id' => $company, 'employee_id' => $e1, 'exam_id' => $clin, 'performed_at' => $start->toDateString(), 'next_due' => $start->copy()->addYear()->toDateString()]);
        $training = $row('sst_trainings', ['kind' => 'training', 'course_id' => $course, 'company_id' => $company, 'title' => 'NR-35 turma 1', 'starts_at' => $start->copy()->addDay()->setTime(8, 0), 'status' => 'done', 'billed' => false]);
        $row('sst_training_participants', ['training_id' => $training, 'employee_id' => $e1, 'company_id' => $company, 'status' => 'present']);

        // Contrato: só gestores; preços validados
        $fn(['action' => 'contracts'], $agent)->assertStatus(403);
        $fn(['action' => 'contract_save', 'company_id' => $company, 'starts_on' => $start->toDateString(), 'prices' => [['kind' => 'exam', 'exam_id' => Schema::newId(), 'price' => 10]]])->assertStatus(422);
        $k = $fn(['action' => 'contract_save', 'company_id' => $company, 'title' => 'Contrato 2026', 'starts_on' => $start->copy()->subYear()->toDateString(), 'monthly_fee' => 200,
            'price_per_life' => 15, 'min_lives' => 3, 'billing_day' => 5, 'due_days' => 10, 'category_id' => $cat, 'cost_center_id' => $cc, 'prices' => [
                ['kind' => 'exam', 'exam_id' => $audio, 'price' => 40], ['kind' => 'exam', 'exam_id' => $audio, 'price' => 99],
                ['kind' => 'training', 'course_id' => $course, 'price' => 120], ['kind' => 'program', 'program_kind' => 'pgr', 'price' => 800], ['kind' => 'other', 'description' => '', 'price' => 5],
            ]])->assertOk()->json('contract');
        $this->assertCount(3, $k['prices']);
        $this->assertSame('Segurança do Trabalho', $k['cost_center_name']);

        // Prévia: mensalidade + 3 vidas (2 ativas, mínimo 3) + audiometria + treinamento; exame clínico sem preço fica de fora
        $rows = $fn(['action' => 'billings', 'period' => $period])->assertOk()->json('rows');
        $prev = $rows[0]['preview'];
        $this->assertSame(['fee', 'lives', 'exam', 'training'], array_column($prev['items'], 'kind'));
        $this->assertEquals(200 + 45 + 40 + 120, $prev['total']);
        $this->assertSame($start->copy()->addDays(4)->addDays(10)->toDateString(), $prev['due_date']);
        $fn(['action' => 'generate', 'period' => $period])->assertOk()->assertJsonPath('generated', 1);
        $bill = $fn(['action' => 'billings', 'period' => $period])->json('rows.0.billing');
        // Ajuste: tira a mensalidade e põe uma visita técnica
        $items = array_slice($bill['items'], 1);
        $items[] = ['kind' => 'other', 'description' => 'Visita técnica extra', 'quantity' => 1, 'unit_price' => 150];
        $items[] = ['kind' => 'xyz', 'description' => 'inválido', 'quantity' => 1, 'unit_price' => 1];
        $saved = $fn(['action' => 'billing_save', 'id' => $bill['id'], 'items' => $items])->assertOk()->json('billing');
        $this->assertEquals(45 + 40 + 120 + 150, $saved['total']);
        // Gerar de novo mantém a linha avulsa e recalcula as demais
        $fn(['action' => 'generate', 'period' => $period])->assertOk();
        $again = $fn(['action' => 'billings', 'period' => $period])->json('rows.0.billing');
        $this->assertContains('Visita técnica extra', array_column($again['items'], 'description'));
        $this->assertEquals(200 + 45 + 40 + 120 + 150, $again['total']);

        // Lançar: conta a receber com categoria e centro de custo; turma marcada como cobrada
        $r = $fn(['action' => 'bill', 'id' => $again['id']])->assertOk()->json();
        $ar = DB::table('accounts_receivable')->where('id', $r['receivable_id'])->first();
        $this->assertEquals(555, $ar->amount);
        $this->assertSame([$cat, $cc], [$ar->category_id, $ar->cost_center_id]);
        $this->assertNotNull($ar->contact_id);
        $this->assertTrue((bool) DB::table('sst_trainings')->where('id', $training)->value('billed'));
        $fn(['action' => 'bill', 'id' => $again['id']])->assertStatus(409);
        $fn(['action' => 'billing_save', 'id' => $again['id'], 'items' => []])->assertStatus(409);
        // NFS-e sem configuração fiscal: a ordem de serviço é montada uma vez só e o erro fiscal volta para a tela
        $fn(['action' => 'nfse', 'id' => $again['id']])->assertStatus(422);
        $fn(['action' => 'nfse', 'id' => $again['id']])->assertStatus(422);
        $os = DB::table('sst_billings')->where('id', $again['id'])->value('service_order_id');
        $this->assertNotNull($os);
        $this->assertSame(1, DB::table('service_orders')->where('tenant_id', $t)->count());
        $this->assertEquals(555, DB::table('service_order_items')->where('service_order_id', $os)->sum('total'));
        $this->assertSame('ended', $fn(['action' => 'contract_delete', 'id' => $k['id']])->json('result'));

        // DRE por centro de custo: só o que foi lançado nele
        $dre = $fin(['action' => 'dre', 'from' => $start->toDateString(), 'to' => $start->toDateString(), 'cost_center_id' => $cc])->assertOk()->json('total');
        $this->assertEquals(1000, $dre['expenses']);
        $this->assertEquals(555, $dre['other_income']);
        $this->assertEquals(1300, $fin(['action' => 'dre', 'from' => $start->toDateString(), 'to' => $start->toDateString()])->json('total.expenses'));
        $this->assertSame('disabled', $fin(['action' => 'cost_center_delete', 'id' => $cc])->json('result'));

        // Proposta: link, aceite público cria a empresa e o contrato com os preços
        $fn(['action' => 'quote_save', 'prospect_name' => 'Padaria Nova', 'prospect_document' => '11222333000100'])->assertStatus(422);
        $q = $fn(['action' => 'quote_save', 'prospect_name' => 'Padaria Nova', 'prospect_document' => '11.444.777/0001-61', 'contact_name' => 'João', 'phone' => '11977776666',
            'lives' => 10, 'monthly_fee' => 150, 'price_per_life' => 12, 'items' => [['kind' => 'exam', 'exam_id' => $audio, 'price' => 35]]])->assertOk()->json('quote');
        $this->assertEquals(270, $q['monthly_total']);
        $this->assertArrayNotHasKey('public_hash', $q);
        $send = $fn(['action' => 'quote_send', 'id' => $q['id'], 'whatsapp' => true])->assertOk()->json();
        $this->assertFalse($send['sent']); // sem canal de WhatsApp
        $key = basename($send['url']);
        $this->getJson('/api/proposta-sst/'.str_repeat('a', 40))->assertNotFound();
        $pub = $this->getJson('/api/proposta-sst/'.$key)->assertOk()->json();
        $this->assertSame('Clinica Vida', $pub['clinic']['name']);
        $this->assertSame('sent', $pub['quote']['status']);
        $this->assertArrayNotHasKey('exam_id', $pub['quote']['items'][0]);
        $this->postJson('/api/proposta-sst/'.$key.'/aceitar', ['name' => 'Jo'])->assertStatus(422);
        $this->postJson('/api/proposta-sst/'.$key.'/aceitar', ['name' => 'João Pereira'])->assertOk()->assertJsonPath('status', 'accepted');
        $this->postJson('/api/proposta-sst/'.$key.'/recusar', ['name' => 'João Pereira'])->assertStatus(409);
        $newCompany = DB::table('sst_companies')->where('tenant_id', $t)->where('document', '11444777000161')->first();
        $this->assertSame('Padaria Nova', $newCompany->name);
        $contract = DB::table('sst_contracts')->where('quote_id', $q['id'])->first();
        $this->assertEquals(12, $contract->price_per_life);
        $this->assertSame(1, DB::table('sst_contract_prices')->where('contract_id', $contract->id)->where('exam_id', $audio)->count());
        $this->assertTrue(DB::table('tasks')->where('tenant_id', $t)->where('title', 'like', 'Proposta%aceita%')->exists());
        $fn(['action' => 'quote_delete', 'id' => $q['id']])->assertStatus(409);

        // Proposta vencida não é aceita; recusa guarda o motivo
        $q2 = $fn(['action' => 'quote_save', 'company_id' => $company, 'valid_until' => now()->subDay()->toDateString()])->json('quote');
        $key2 = basename($fn(['action' => 'quote_send', 'id' => $q2['id']])->json('url'));
        $this->assertSame('expired', $this->getJson('/api/proposta-sst/'.$key2)->json('quote.status'));
        $this->postJson('/api/proposta-sst/'.$key2.'/aceitar', ['name' => 'Ana Lima'])->assertStatus(410);
        $q3 = $fn(['action' => 'quote_save', 'company_id' => $company])->json('quote');
        $key3 = basename($fn(['action' => 'quote_send', 'id' => $q3['id']])->json('url'));
        $this->postJson('/api/proposta-sst/'.$key3.'/recusar', ['name' => 'Ana Lima', 'reason' => 'Preço acima do orçamento'])->assertOk();
        $this->assertSame('Preço acima do orçamento', DB::table('sst_quotes')->where('id', $q3['id'])->value('reject_reason'));
    }
}
