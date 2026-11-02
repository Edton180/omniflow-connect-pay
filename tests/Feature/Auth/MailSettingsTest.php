<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Auth;

use App\Models\User;
use App\Support\MailSettings;
use App\Support\SuperAdmin;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

/** E-mail de saída configurado pelo Super Admin (Configurações › E-mail) para o "Esqueceu a senha". */
class MailSettingsTest extends TestCase
{
    use RefreshDatabase;

    public function test_super_admin_configura_smtp_e_senha_fica_criptografada(): void
    {
        $root = SuperAdmin::create('root@teste.dev', 'segredo123', 'Root');
        $this->actingAs(User::find($root));

        $this->postJson('/api/functions/mail-settings', ['action' => 'save', 'settings' => [
            'host' => 'smtp.gmail.com', 'port' => 587, 'encryption' => 'tls', 'username' => 'loja@gmail.com', 'password' => 'senha-de-app', 'from_name' => 'Loja',
        ]])->assertOk()->assertJsonPath('settings.has_password', true)->assertJsonPath('settings.password', '')->assertJsonPath('settings.source', 'painel');

        $raw = (string) DB::table('system_settings')->where('key', MailSettings::KEY)->value('value');
        $this->assertStringNotContainsString('senha-de-app', $raw);
        $this->assertSame('smtp.gmail.com', config('mail.mailers.smtp.host'));
        $this->assertSame('senha-de-app', config('mail.mailers.smtp.password'));
        $this->assertSame('loja@gmail.com', config('mail.from.address'));

        // Salvar de novo com a senha em branco mantém a senha
        $this->postJson('/api/functions/mail-settings', ['action' => 'save', 'settings' => ['host' => 'smtp.gmail.com', 'port' => 465, 'encryption' => 'ssl', 'username' => 'loja@gmail.com', 'password' => '']])->assertOk();
        $this->assertSame('senha-de-app', MailSettings::stored()['password']);
        $this->assertSame('smtps', config('mail.mailers.smtp.scheme'));

        // Teste de envio
        config(['mail.default' => 'array']);
        Mail::fake();
        $this->postJson('/api/functions/mail-settings', ['action' => 'test', 'to' => 'dono@teste.dev'])->assertOk()->assertJsonPath('success', true);
    }

    public function test_somente_super_admin(): void
    {
        $id = \App\Data\Schema::newId();
        DB::table('users')->insert(['id' => $id, 'name' => 'a', 'email' => 'a@teste.dev', 'password' => bcrypt('x12345678'), 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $this->actingAs(User::find($id));
        $res = $this->postJson('/api/functions/mail-settings', ['action' => 'get']);
        $this->assertTrue($res->status() === 403 || $res->json('success') === false);
    }

    public function test_esqueceu_a_senha_avisa_quando_nao_ha_email_configurado(): void
    {
        config(['mail.default' => 'log']);
        $this->postJson('/api/auth/forgot', ['email' => 'qualquer@teste.dev'])
            ->assertStatus(503)
            ->assertJsonPath('error.code', 'mail_not_configured');
    }
}
