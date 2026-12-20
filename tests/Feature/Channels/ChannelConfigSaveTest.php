<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Channels;

use App\Data\Schema;
use App\Data\Store;
use App\Models\User;
use App\Services\Channels\BusinessHours;
use App\Support\SuperAdmin;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * Canais › Configurar: o que a tela grava (pelos mesmos pedidos que ela faz em /api/data) fica salvo,
 * inclusive mensagens em branco e o horário ligado, e uma aba não apaga o que a outra salvou.
 */
class ChannelConfigSaveTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    private string $channel;

    protected function setUp(): void
    {
        parent::setUp();
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Loja', 'slug' => 'loja', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $this->channel = Store::system()->insert('channels', ['tenant_id' => $this->tenant, 'name' => 'teste', 'type' => 'whatsapp_bob', 'status' => 'active', 'config' => ['server' => 'local']])['id'];
    }

    private function admin(): User
    {
        $id = Schema::newId();
        DB::table('users')->insert(['id' => $id, 'name' => 'Admin', 'email' => 'adm@loja.dev', 'password' => Hash::make('senha12345'), 'is_active' => true, 'email_verified_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $id, 'tenant_id' => $this->tenant, 'full_name' => 'Admin']);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $this->tenant, 'role' => 'tenant_admin']);

        return User::findOrFail($id);
    }

    private function update(string $table, array $values, string $id)
    {
        return $this->postJson('/api/data', ['table' => $table, 'op' => 'update', 'values' => $values, 'select' => 'id',
            'filters' => [['column' => 'id', 'op' => 'eq', 'value' => $id]]]);
    }

    private function saved(): array
    {
        return Store::system()->find('channels', $this->channel);
    }

    /** @return array<string, array{0: callable}> */
    public static function quem(): array
    {
        return [
            'administrador da empresa' => [fn (self $t) => $t->admin()],
            'super admin' => [fn () => User::where('email', 'root@teste.dev')->firstOrFail()],
        ];
    }

    #[DataProvider('quem')]
    public function test_comportamento_horarios_e_menus_ficam_salvos(callable $who): void
    {
        SuperAdmin::create('root@teste.dev', 'segredo123', 'Root');
        $this->actingAs($who($this));

        $hours = ['enabled' => true, 'monday' => ['enabled' => true, 'start' => '08:00', 'end' => '18:00'], 'sunday' => ['enabled' => false, 'start' => '08:00', 'end' => '12:00']];
        $this->update('channels', ['business_hours' => $hours], $this->channel)->assertOk()->assertJsonCount(1, 'data');

        $cfg = ['greeting_message' => '', 'offline_message' => '', 'is_active' => false, 'accept_message' => 'Sou {atendente}.'];
        $this->update('channels', ['chatbot_config' => $cfg], $this->channel)->assertOk()->assertJsonCount(1, 'data');

        $ch = $this->saved();
        // Texto em branco chega como null (o Laravel troca "" por null): a tela mostra vazio e não envia
        // MySQL guarda JSON com as chaves em outra ordem: compara sem ordem
        $this->assertEquals($cfg, array_map(fn ($v) => $v ?? '', $ch['chatbot_config']));
        $this->assertEquals($hours, $ch['business_hours']);

        $menu = $this->postJson('/api/data', ['table' => 'channel_menus', 'op' => 'insert', 'select' => '*', 'single' => true,
            'values' => ['channel_id' => $this->channel, 'name' => 'Principal', 'level' => 1, 'is_active' => true, 'position' => 0]])->assertOk()->json('data.id');
        $this->update('channel_menus', ['is_active' => false, 'greeting_message' => 'Escolha:'], $menu)->assertOk();
        $item = $this->postJson('/api/data', ['table' => 'menu_items', 'op' => 'insert', 'select' => '*', 'single' => true,
            'values' => ['menu_id' => $menu, 'option_key' => '1', 'option_label' => 'Vendas', 'action_type' => 'send_message', 'position' => 0, 'is_active' => true, 'target_data' => ['message' => 'Oi']]])->assertOk()->json('data.id');
        $this->update('menu_items', ['option_label' => 'Suporte'], $item)->assertOk();

        $this->assertFalse((bool) DB::table('channel_menus')->where('id', $menu)->value('is_active'));
        $this->assertSame('Suporte', DB::table('menu_items')->where('id', $item)->value('option_label'));
    }

    public function test_horario_ligado_responde_fora_do_horario_e_desligado_atende_sempre(): void
    {
        $closed = ['enabled' => true];
        foreach (['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as $d) {
            $closed[$d] = ['enabled' => false, 'start' => '08:00', 'end' => '18:00'];
        }
        $this->assertFalse(BusinessHours::isOpen(['business_hours' => $closed]));
        $this->assertTrue(BusinessHours::isOpen(['business_hours' => ['enabled' => false] + $closed]));
    }
}
