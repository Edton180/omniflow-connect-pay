<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Flows;

use App\Data\Schema;
use App\Services\Flows\FlowRunner;
use App\Services\Flows\MenuToFlow;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** O menu antigo do canal vira um fluxo com o mesmo comportamento, e o menu fica desligado. */
class MenuToFlowTest extends TestCase
{
    use RefreshDatabase;

    public function test_menu_vira_fluxo_e_continua_atendendo(): void
    {
        $tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $tenant, 'name' => 'Loja', 'slug' => 'loja', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $channel = Schema::newId();
        DB::table('channels')->insert(['id' => $channel, 'tenant_id' => $tenant, 'name' => 'Zap', 'type' => 'whatsapp_bob', 'status' => 'active', 'created_at' => now(), 'updated_at' => now()]);
        $queue = Schema::newId();
        DB::table('queues')->insert(['id' => $queue, 'tenant_id' => $tenant, 'name' => 'Vendas', 'is_active' => true, 'routing_message' => 'Indo para {queue_name}', 'created_at' => now(), 'updated_at' => now()]);
        [$root, $sub] = [Schema::newId(), Schema::newId()];
        DB::table('channel_menus')->insert([
            ['id' => $root, 'channel_id' => $channel, 'name' => 'Principal', 'level' => 1, 'parent_menu_id' => null, 'greeting_message' => 'Olá {first_name}!', 'is_active' => true, 'position' => 0],
            ['id' => $sub, 'channel_id' => $channel, 'name' => 'Suporte', 'level' => 2, 'parent_menu_id' => $root, 'greeting_message' => 'Suporte', 'is_active' => true, 'position' => 1],
        ]);
        $item = fn ($menu, $key, $label, $type, $target = null, $data = []) => ['id' => Schema::newId(), 'menu_id' => $menu, 'option_key' => $key, 'option_label' => $label,
            'action_type' => $type, 'target_id' => $target, 'target_data' => json_encode($data), 'position' => (int) $key, 'is_active' => true];
        DB::table('menu_items')->insert([
            $item($root, '1', 'Vendas', 'forward_to_queue', $queue),
            $item($root, '2', 'Suporte', 'submenu', $sub),
            $item($sub, '1', 'Meu e-mail', 'collect_field', null, ['field' => 'email', 'validate' => 'email', 'next_message' => 'Anotado!']),
        ]);

        $this->assertSame(1, MenuToFlow::convertAll());
        $this->assertFalse((bool) DB::table('channel_menus')->where('id', $root)->value('is_active'));
        $this->assertSame([$channel], json_decode(DB::table('flows')->value('channel_ids'), true));

        $contact = ['id' => Schema::newId(), 'tenant_id' => $tenant, 'name' => 'Maria Souza', 'phone' => '5511999990000'];
        DB::table('contacts')->insert($contact + ['created_at' => now(), 'updated_at' => now()]);
        $ticket = ['id' => Schema::newId(), 'tenant_id' => $tenant, 'contact_id' => $contact['id'], 'channel_id' => $channel, 'channel' => 'whatsapp', 'status' => 'open'];
        DB::table('tickets')->insert($ticket + ['created_at' => now(), 'updated_at' => now()]);
        $sent = [];
        $say = function (string $text, bool $new = false) use (&$sent, $channel, $tenant, $ticket, &$contact) {
            app(FlowRunner::class)->handle(['id' => $channel, 'tenant_id' => $tenant], (array) DB::table('tickets')->where('id', $ticket['id'])->first(), $contact, $text, $new, function (string $m) use (&$sent) {
                $sent[] = $m;
            });
        };

        $say('oi', true);
        $this->assertSame('✨ Olá Maria!', $sent[0]);
        $this->assertStringContainsString("1. Vendas\n2. Suporte", $sent[1]);
        $say('2');
        $this->assertSame('📚 Suporte', $sent[2]);
        $say('0');
        $this->assertSame('✨ Olá Maria!', $sent[4]);
        $say('2');
        $say('1');
        $say('não sei');
        $this->assertStringStartsWith('⚠️', end($sent));
        $say('maria@teste.dev');
        $this->assertSame('Anotado!', end($sent));
        $this->assertSame('maria@teste.dev', DB::table('contacts')->where('id', $contact['id'])->value('email'));
    }
}
