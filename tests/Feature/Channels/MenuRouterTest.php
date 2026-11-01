<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Channels;

use App\Data\Schema;
use App\Data\Store;
use App\Services\Channels\MenuRouter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/** Menu automático do canal: navegação, ações, coleta de dados e quando parar de interceptar. */
class MenuRouterTest extends TestCase
{
    use RefreshDatabase;

    private array $channel;

    private array $contact;

    private string $tenant;

    private array $replies = [];

    protected function setUp(): void
    {
        parent::setUp();
        config(['queue.default' => 'sync']);
        $db = Store::system();
        $this->tenant = $db->insert('tenants', ['name' => 'Loja', 'slug' => 'loja'])['id'];
        $this->channel = $db->insert('channels', ['tenant_id' => $this->tenant, 'name' => 'Web', 'type' => 'webchat', 'status' => 'active']);
        $this->contact = $db->insert('contacts', ['tenant_id' => $this->tenant, 'name' => 'Maria Souza']);
    }

    private function ticket(): array
    {
        return Store::system()->insert('tickets', ['tenant_id' => $this->tenant, 'contact_id' => $this->contact['id'], 'channel' => 'webchat', 'channel_id' => $this->channel['id'], 'status' => 'open']);
    }

    private function say(array $ticket, string $text, bool $new = false): bool
    {
        $this->replies = [];
        $ticket = Store::system()->find('tickets', $ticket['id']);
        $contact = Store::system()->find('contacts', $this->contact['id']);

        return app(MenuRouter::class)->handle($this->channel, $ticket, $contact, $text, $new, function (string $t) {
            $this->replies[] = $t;
        });
    }

    private function menu(string $name, int $level, array $items): array
    {
        $db = Store::system();
        $menu = $db->insert('channel_menus', ['channel_id' => $this->channel['id'], 'name' => $name, 'level' => $level, 'is_active' => true, 'greeting_message' => $level === 0 ? 'Olá {first_name}!' : null]);
        foreach ($items as $i => $it) {
            $db->insert('menu_items', ['menu_id' => $menu['id'], 'option_key' => (string) ($i + 1), 'position' => $i] + $it + ['is_active' => true]);
        }

        return $menu;
    }

    public function test_fluxo_completo(): void
    {
        $db = Store::system();
        $queue = $db->insert('queues', ['tenant_id' => $this->tenant, 'name' => 'Financeiro', 'is_active' => true]);
        $agent = Schema::newId();
        DB::table('users')->insert(['id' => $agent, 'name' => 'Ana', 'email' => 'ana@t.dev', 'password' => 'x']);
        DB::table('profiles')->insert(['id' => $agent, 'tenant_id' => $this->tenant, 'full_name' => 'Ana Lima']);
        $sub = $this->menu('Suporte', 1, [['option_label' => 'Falar com a Ana', 'action_type' => 'forward_to_agent', 'target_id' => $agent]]);
        $this->menu('Principal', 0, [
            ['option_label' => 'Financeiro', 'action_type' => 'forward_to_queue', 'target_id' => $queue['id']],
            ['option_label' => 'Suporte', 'action_type' => 'submenu', 'target_id' => $sub['id']],
            ['option_label' => 'Cadastro', 'action_type' => 'collect_field', 'target_data' => ['field' => 'email', 'label' => 'e-mail', 'validate' => 'email', 'next_message' => 'Obrigado, {first_name}! Anotamos {email}.']],
            ['option_label' => 'VIP', 'action_type' => 'add_tag', 'target_data' => ['tags' => 'vip, promo', 'message' => 'Você agora é VIP!']],
            ['option_label' => 'Retorno', 'action_type' => 'create_task', 'target_data' => ['title' => 'Ligar para {name}']],
        ]);

        // novo ticket: saudação personalizada e menu
        $t = $this->ticket();
        $this->assertTrue($this->say($t, 'oi', true));
        $this->assertSame('✨ Olá Maria!', $this->replies[0]);
        $this->assertStringContainsString('1. Financeiro', $this->replies[1]);

        // opção inválida: avisa e mostra de novo
        $this->assertTrue($this->say($t, 'banana'));
        $this->assertStringContainsString('Não entendi', $this->replies[0]);

        // coleta com validação, grava no contato e responde com variáveis
        $this->say($t, '3');
        $this->say($t, 'nao-e-email');
        $this->assertStringContainsString('válido', $this->replies[0]);
        $this->say($t, 'maria@loja.test');
        $this->assertSame('maria@loja.test', $db->find('contacts', $this->contact['id'])['email']);
        $this->assertSame('Obrigado, Maria! Anotamos maria@loja.test.', $this->replies[0]);

        // etiquetas e tarefa
        $this->say($t, '4');
        $this->assertSame(['vip', 'promo'], $db->find('contacts', $this->contact['id'])['tags']);
        $this->say($t, '5');
        $this->assertSame('Ligar para Maria Souza', DB::table('tasks')->value('title'));

        // submenu → atendente escolhido: atribui e para de interceptar
        $this->say($t, '2');
        $this->assertStringContainsString('1. Falar com a Ana', implode("\n", $this->replies));
        $this->say($t, '1');
        $this->assertSame($agent, $db->find('tickets', $t['id'])['assigned_to']);
        $this->assertStringContainsString('Ana Lima', $this->replies[0]);
        $this->assertFalse($this->say($t, '1'), 'depois de encaminhar, a conversa é do atendente');
        $this->assertFalse($this->say($t, 'menu'), 'com atendente, "menu" não reinicia');

        // fila em outro ticket e "menu" reinicia antes de alguém assumir
        $t2 = $this->ticket();
        $this->say($t2, 'oi', true);
        $this->say($t2, 'financeiro');
        $this->assertSame($queue['id'], $db->find('tickets', $t2['id'])['queue_id']);
        $this->assertFalse($this->say($t2, '3'));
        $this->assertTrue($this->say($t2, 'menu'));
        $this->assertStringContainsString('1. Financeiro', $this->replies[0]);
    }

    public function test_webhook_e_arquivo(): void
    {
        Http::fake(['hooks.test/*' => Http::response(['reply' => 'Seu saldo é R$ 10'])]);
        $this->menu('Principal', 0, [
            ['option_label' => 'Saldo', 'action_type' => 'call_webhook', 'target_data' => ['url' => 'https://hooks.test/saldo']],
            ['option_label' => 'Catálogo', 'action_type' => 'send_file', 'target_data' => ['media_url' => 'https://cdn.test/catalogo.pdf', 'media_type' => 'document', 'message' => 'Nosso catálogo']],
        ]);
        $t = $this->ticket();
        $this->say($t, 'oi', true);
        $this->say($t, '1');
        $this->assertSame('Seu saldo é R$ 10', $this->replies[0]);
        Http::assertSent(fn ($r) => $r['event'] === 'menu.option' && $r['data']['option'] === 'Saldo');
        $this->say($t, '2');
        $this->assertSame('https://cdn.test/catalogo.pdf', DB::table('messages')->where('ticket_id', $t['id'])->value('media_url'));
    }
}
