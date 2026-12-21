<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Tickets;

use App\Data\DataException;
use App\Data\Hooks;
use App\Data\Schema;
use App\Data\Viewer;
use App\Models\User;
use App\Services\Tickets\TicketDistributor;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

/** Distribuição automática por fila: rodízio e menor carga só entre atendentes online da fila. */
class TicketDistributionTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private string $queue;

    private string $contact;

    protected function setUp(): void
    {
        parent::setUp();
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Loja', 'slug' => 'loja', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $this->queue = Schema::newId();
        DB::table('queues')->insert(['id' => $this->queue, 'tenant_id' => $this->tenant, 'name' => 'Vendas', 'is_active' => true, 'distribution_mode' => 'round_robin', 'created_at' => now(), 'updated_at' => now()]);
        $this->contact = Schema::newId();
        DB::table('contacts')->insert(['id' => $this->contact, 'tenant_id' => $this->tenant, 'name' => 'Cliente', 'created_at' => now(), 'updated_at' => now()]);
    }

    private function agent(string $name, bool $online = true, bool $member = true): string
    {
        $id = Schema::newId();
        DB::table('users')->insert(['id' => $id, 'name' => $name, 'email' => strtolower($name).'@teste.dev', 'password' => Hash::make('senha12345'), 'is_active' => true, 'email_verified_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $id, 'tenant_id' => $this->tenant, 'full_name' => $name]);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $this->tenant, 'role' => 'agent']);
        if ($member) {
            DB::table('queue_members')->insert(['id' => Schema::newId(), 'queue_id' => $this->queue, 'user_id' => $id, 'tenant_id' => $this->tenant, 'created_at' => now()]);
        }
        DB::table('user_presence')->insert(['user_id' => $id, 'tenant_id' => $this->tenant, 'is_online' => $online, 'last_seen' => now()]);

        return $id;
    }

    private function ticket(?string $assigned = null, ?string $queue = 'default'): array
    {
        $id = Schema::newId();
        $row = ['id' => $id, 'tenant_id' => $this->tenant, 'contact_id' => $this->contact, 'channel' => 'webchat', 'status' => 'open',
            'queue_id' => $queue === 'default' ? $this->queue : $queue, 'assigned_to' => $assigned, 'created_at' => now(), 'updated_at' => now()];
        DB::table('tickets')->insert($row);

        return $row;
    }

    public function test_rodizio_alterna_entre_online_da_fila(): void
    {
        $a = $this->agent('Ana');
        $b = $this->agent('Bia');
        $this->agent('Caio', online: false);
        $this->agent('Duda', member: false);
        $svc = app(TicketDistributor::class);

        $got = [$svc->assign($this->ticket()), $svc->assign($this->ticket()), $svc->assign($this->ticket())];
        $order = [$a, $b];
        sort($order);
        $this->assertSame([$order[0], $order[1], $order[0]], $got);
        $this->assertSame(3, DB::table('tickets')->whereIn('assigned_to', [$a, $b])->count());
    }

    public function test_menor_carga_e_limite_por_atendente(): void
    {
        DB::table('queues')->where('id', $this->queue)->update(['distribution_mode' => 'least_busy', 'max_tickets_per_agent' => 2]);
        $a = $this->agent('Ana');
        $b = $this->agent('Bia');
        $this->ticket($a);
        $this->ticket($a);
        $svc = app(TicketDistributor::class);

        $this->assertSame($b, $svc->assign($this->ticket()));
        $this->assertSame($b, $svc->assign($this->ticket()));
        // Os dois no limite: fica na fila
        $this->assertNull($svc->assign($this->ticket()));
    }

    public function test_carteira_entrega_ao_dono_do_contato(): void
    {
        $a = $this->agent('Ana');
        $b = $this->agent('Bia');
        $owner = max($a, $b); // o rodízio daria o primeiro id; a carteira manda para o outro
        $ticket = $this->ticket();
        DB::table('contacts')->where('id', $ticket['contact_id'])->update(['owner_id' => $owner]);
        $this->assertSame($owner, app(TicketDistributor::class)->assign($ticket));

        // Dono em pausa: segue o rodízio normal
        DB::table('user_presence')->where('user_id', $owner)->update(['status' => 'paused']);
        $ticket = $this->ticket();
        DB::table('contacts')->where('id', $ticket['contact_id'])->update(['owner_id' => $owner]);
        $this->assertSame(min($a, $b), app(TicketDistributor::class)->assign($ticket));
    }

    public function test_atendente_em_pausa_nao_recebe(): void
    {
        $a = $this->agent('Ana');
        $b = $this->agent('Bia');
        DB::table('user_presence')->where('user_id', $a)->update(['status' => 'paused']);
        $svc = app(TicketDistributor::class);

        $this->assertSame($b, $svc->assign($this->ticket()));
        $this->assertSame($b, $svc->assign($this->ticket()));
        DB::table('user_presence')->where('user_id', $b)->update(['status' => 'paused']);
        $this->assertNull($svc->assign($this->ticket()));
    }

    public function test_manual_e_presenca_antiga_nao_distribuem(): void
    {
        $a = $this->agent('Ana');
        DB::table('user_presence')->where('user_id', $a)->update(['last_seen' => now()->subMinutes(10)]);
        $this->assertNull(app(TicketDistributor::class)->assign($this->ticket()));

        DB::table('user_presence')->where('user_id', $a)->update(['last_seen' => now()]);
        DB::table('queues')->where('id', $this->queue)->update(['distribution_mode' => 'manual']);
        $this->assertNull(app(TicketDistributor::class)->assign($this->ticket()));
    }

    public function test_transferir_para_fila_distribui(): void
    {
        $a = $this->agent('Ana');
        $ticket = $this->ticket(queue: null);

        $this->actingAs(User::findOrFail($a))->postJson('/api/data', [
            'table' => 'tickets', 'op' => 'update', 'values' => ['queue_id' => $this->queue],
            'filters' => [['column' => 'id', 'op' => 'eq', 'value' => $ticket['id']]],
        ])->assertOk();

        $this->assertSame($a, DB::table('tickets')->where('id', $ticket['id'])->value('assigned_to'));
    }

    public function test_transbordo_passa_para_online_quando_dono_offline_e_cliente_espera(): void
    {
        DB::table('queues')->where('id', $this->queue)->update(['overflow_minutes' => 5]);
        $ana = $this->agent('Ana');
        $bia = $this->agent('Bia');
        DB::table('user_presence')->where('user_id', $ana)->update(['last_seen' => now()->subMinutes(10)]);
        $esperando = $this->ticket($ana);
        DB::table('messages')->insert(['id' => Schema::newId(), 'ticket_id' => $esperando['id'], 'content' => 'Oi?', 'is_from_contact' => true, 'created_at' => now()]);
        $respondido = $this->ticket($ana);
        DB::table('messages')->insert(['id' => Schema::newId(), 'ticket_id' => $respondido['id'], 'content' => 'Já já', 'is_from_contact' => false, 'created_at' => now()]);

        $this->artisan('tickets:overflow')->assertSuccessful();

        $this->assertSame($bia, DB::table('tickets')->where('id', $esperando['id'])->value('assigned_to'));
        $this->assertSame($ana, DB::table('tickets')->where('id', $respondido['id'])->value('assigned_to'));
        $nota = DB::table('messages')->where('ticket_id', $esperando['id'])->where('is_private', true)->value('content');
        $this->assertStringContainsString('Transbordo', (string) $nota);
    }

    public function test_transbordo_desligado_ou_dono_online_nao_mexe(): void
    {
        $ana = $this->agent('Ana');
        $this->agent('Bia');
        $t = $this->ticket($ana);
        DB::table('messages')->insert(['id' => Schema::newId(), 'ticket_id' => $t['id'], 'content' => 'Oi?', 'is_from_contact' => true, 'created_at' => now()]);

        $this->artisan('tickets:overflow')->assertSuccessful(); // fila sem transbordo
        DB::table('queues')->where('id', $this->queue)->update(['overflow_minutes' => 5]);
        $this->artisan('tickets:overflow')->assertSuccessful(); // Ana online

        $this->assertSame($ana, DB::table('tickets')->where('id', $t['id'])->value('assigned_to'));
    }

    public function test_transbordo_espera_o_tempo_depois_que_o_dono_sai(): void
    {
        DB::table('queues')->where('id', $this->queue)->update(['overflow_minutes' => 5]);
        $ana = $this->agent('Ana');
        $this->agent('Bia');
        // Acabou de sair: offline, mas há menos de 5 minutos
        DB::table('user_presence')->where('user_id', $ana)->update(['is_online' => false, 'last_seen' => now()->subMinute()]);
        $t = $this->ticket($ana);
        DB::table('messages')->insert(['id' => Schema::newId(), 'ticket_id' => $t['id'], 'content' => 'Oi?', 'is_from_contact' => true, 'created_at' => now()]);

        $this->artisan('tickets:overflow')->assertSuccessful();

        $this->assertSame($ana, DB::table('tickets')->where('id', $t['id'])->value('assigned_to'));
    }

    public function test_pausado_nao_transborda(): void
    {
        DB::table('queues')->where('id', $this->queue)->update(['overflow_minutes' => 5]);
        $ana = $this->agent('Ana');
        $this->agent('Bia');
        DB::table('user_presence')->where('user_id', $ana)->update(['last_seen' => now()->subMinutes(10)]);
        $t = $this->ticket($ana);
        DB::table('tickets')->where('id', $t['id'])->update(['paused_at' => now()]);
        DB::table('messages')->insert(['id' => Schema::newId(), 'ticket_id' => $t['id'], 'content' => 'Oi?', 'is_from_contact' => true, 'created_at' => now()]);

        $this->artisan('tickets:overflow')->assertSuccessful();

        $this->assertSame($ana, DB::table('tickets')->where('id', $t['id'])->value('assigned_to'));
    }

    public function test_fila_fora_do_horario_nao_distribui(): void
    {
        $days = array_fill_keys(['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'], ['enabled' => false]);
        DB::table('queues')->where('id', $this->queue)->update(['business_hours' => json_encode(['enabled' => true] + $days)]);
        $this->agent('Ana');

        $this->assertNull(app(TicketDistributor::class)->assign($this->ticket()));
    }

    public function test_motivo_obrigatorio_vale_no_servidor(): void
    {
        DB::table('tenants')->where('id', $this->tenant)->update(['require_close_reason' => true]);
        $old = $this->ticket();
        $viewer = new Viewer($this->agent('Ana'));

        try {
            Hooks::beforeUpdate('tickets', ['status' => 'closed', 'close_reason' => null], $old, $viewer);
            $this->fail('Encerrou sem motivo');
        } catch (DataException $e) {
            $this->assertSame('close_reason_required', $e->codeName);
        }
        $ok = Hooks::beforeUpdate('tickets', ['status' => 'closed', 'close_reason' => 'Venda feita'], $old, $viewer);
        $this->assertSame('closed', $ok['status']);
    }
}
