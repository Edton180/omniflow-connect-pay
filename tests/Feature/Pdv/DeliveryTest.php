<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Pdv;

use App\Data\Schema;
use App\Data\Viewer;
use App\Services\Outbound\OutboundService;
use App\Services\Pdv\DeliveryService;
use App\Services\Pdv\PdvService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use Tests\TestCase;

/** Delivery e retirada: pedido vira venda, andamento, avisos pelo canal escolhido e pagamento na entrega. */
class DeliveryTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private string $store;

    private string $pizza;

    private string $bob;

    private string $zapi;

    private Viewer $admin;

    /** @var list<array{channel: string, text: string}> */
    private array $sent = [];

    protected function setUp(): void
    {
        parent::setUp();
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Pizzaria', 'slug' => 'pz-'.substr($this->tenant, 0, 6), 'created_at' => now(), 'updated_at' => now()]);
        $this->store = Schema::newId();
        DB::table('stores')->insert(['id' => $this->store, 'tenant_id' => $this->tenant, 'name' => 'Loja', 'is_active' => true]);
        $this->pizza = Schema::newId();
        DB::table('products')->insert(['id' => $this->pizza, 'tenant_id' => $this->tenant, 'name' => 'Pizza grande', 'unit_price' => 50, 'stock_quantity' => 10, 'is_active' => true, 'product_type' => 'product']);
        $this->bob = Schema::newId();
        $this->zapi = Schema::newId();
        DB::table('channels')->insert([
            ['id' => $this->bob, 'tenant_id' => $this->tenant, 'name' => 'BOB', 'type' => 'whatsapp_bob', 'status' => 'active'],
            ['id' => $this->zapi, 'tenant_id' => $this->tenant, 'name' => 'Z-API', 'type' => 'zapi', 'status' => 'active'],
        ]);
        $this->admin = new Viewer;
        $this->admin->id = Schema::newId();
        $this->admin->tenantIds = [$this->tenant];
        $this->admin->isSuperAdmin = true;
        DB::table('users')->insert(['id' => $this->admin->id, 'name' => 'Op', 'email' => 'op@t.dev', 'password' => 'x']);
        DB::table('profiles')->insert(['id' => $this->admin->id, 'tenant_id' => $this->tenant, 'full_name' => 'Atendente']);
        $this->mock(OutboundService::class, function ($m) {
            $m->shouldReceive('send')->andReturnUsing(function (array $channel, array $contact, string $text) {
                $this->sent[] = ['channel' => $channel['id'], 'text' => $text];

                return ['message' => []];
            });
        });
    }

    public function test_entrega_paga_na_entrega_com_avisos_pelo_canal_escolhido(): void
    {
        $svc = app(DeliveryService::class);
        $zone = $svc->saveZone($this->tenant, ['name' => 'Centro', 'fee' => 7, 'minutes' => 40])[0];
        $svc->saveSettings($this->tenant, ['delivery_channel_id' => $this->zapi, 'delivery_notify' => true]);

        try {
            $svc->create($this->admin, $this->tenant, ['kind' => 'delivery', 'phone' => '(11) 98888-7777', 'items' => [['product_id' => $this->pizza, 'quantity' => 1]]]);
            $this->fail('sem endereço');
        } catch (InvalidArgumentException $e) {
            $this->assertStringContainsString('endereço', $e->getMessage());
        }

        // pago na entrega: não precisa de caixa aberto para registrar o pedido
        $d = $svc->create($this->admin, $this->tenant, [
            'kind' => 'delivery', 'store_id' => $this->store, 'customer_name' => 'Maria Silva', 'phone' => '(11) 98888-7777',
            'address' => 'Rua A, 10', 'zone_id' => $zone['id'], 'pay_on_delivery' => true, 'payment_hint' => 'cash', 'change_for' => 100,
            'items' => [['product_id' => $this->pizza, 'quantity' => 2, 'notes' => 'sem cebola']],
        ]);
        $this->assertSame('received', $d['status']);
        $this->assertSame(107.0, $d['total_value']);
        $this->assertSame('in_progress', $d['sale_status']);
        $this->assertEquals(8, DB::table('products')->where('id', $this->pizza)->value('stock_quantity'));
        $this->assertSame('5511988887777', DB::table('contacts')->where('id', $d['contact_id'])->value('phone'));
        $this->assertSame($this->zapi, $this->sent[0]['channel']); // o canal escolhido, não o primeiro conectado
        $this->assertStringContainsString('cerca de 40 min', $this->sent[0]['text']);
        $this->assertStringContainsString('Maria', $this->sent[0]['text']);

        $svc->setStatus($this->admin, $this->tenant, $d['id'], 'preparing');
        $out = $svc->setStatus($this->admin, $this->tenant, $d['id'], 'out', ['courier_name' => 'João']);
        $this->assertSame('João', $out['courier_name']);
        $this->assertStringContainsString('com João', end($this->sent)['text']);

        try {
            $svc->setStatus($this->admin, $this->tenant, $d['id'], 'delivered', ['payments' => [['method' => 'cash', 'amount' => 100]]]);
            $this->fail('sem caixa');
        } catch (InvalidArgumentException $e) {
            $this->assertStringContainsString('Abra o caixa', $e->getMessage());
        }
        app(PdvService::class)->openRegister($this->admin, $this->tenant, $this->store, 0);
        $done = $svc->setStatus($this->admin, $this->tenant, $d['id'], 'delivered', ['payments' => [['method' => 'cash', 'amount' => 110]]]);
        $this->assertSame('completed', $done['sale_status']);
        $this->assertEquals(8, DB::table('products')->where('id', $this->pizza)->value('stock_quantity')); // estoque não baixa duas vezes
        $this->assertStringContainsString('entregue', end($this->sent)['text']);
        $this->assertSame([], $svc->list($this->tenant, $this->store));
        $this->assertCount(1, $svc->list($this->tenant, $this->store, true));
        try {
            $svc->setStatus($this->admin, $this->tenant, $d['id'], 'cancelled');
            $this->fail('encerrado');
        } catch (InvalidArgumentException) {
        }
    }

    public function test_retirada_paga_na_hora_e_cancelamento_devolve_estoque(): void
    {
        $svc = app(DeliveryService::class);
        app(PdvService::class)->openRegister($this->admin, $this->tenant, $this->store, 0);
        $d = $svc->create($this->admin, $this->tenant, ['kind' => 'pickup', 'store_id' => $this->store,
            'items' => [['product_id' => $this->pizza, 'quantity' => 1]], 'payments' => [['method' => 'pix_manual', 'amount' => 50]]]);
        $this->assertSame('completed', $d['sale_status']);
        $this->assertNull($d['contact_id']); // sem telefone: sem aviso
        $this->assertSame([], $this->sent);
        $svc->setStatus($this->admin, $this->tenant, $d['id'], 'cancelled', ['reason' => 'cliente desistiu']);
        $this->assertEquals(10, DB::table('products')->where('id', $this->pizza)->value('stock_quantity'));
        $this->assertSame('cancelled', DB::table('service_orders')->where('id', $d['service_order_id'])->value('status'));
    }
}
