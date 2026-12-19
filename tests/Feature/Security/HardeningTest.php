<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Security;

use App\Data\Schema;
use App\Models\User;
use App\Services\Events\EventBus;
use App\Support\Settings;
use App\Support\SuperAdmin;
use App\Support\Totp;
use App\Support\TrustedProxies;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

/**
 * Blindagem de dez/2026: verificação em duas etapas, edição de usuário pelo administrador, empresa do
 * assistente inicial com teste grátis, IP real só de proxies confiáveis e webhooks sem rede interna.
 */
class HardeningTest extends TestCase
{
    use RefreshDatabase;

    private string $loja;

    private string $outra;

    protected function setUp(): void
    {
        parent::setUp();
        SuperAdmin::create('root@teste.dev', 'segredo123', 'Root');
        $this->loja = $this->tenant('Loja', 'loja');
        $this->outra = $this->tenant('Outra', 'outra');
    }

    private function tenant(string $name, string $slug): string
    {
        $id = Schema::newId();
        DB::table('tenants')->insert(['id' => $id, 'name' => $name, 'slug' => $slug, 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);

        return $id;
    }

    private function user(string $email, ?string $role = 'agent', ?string $tenant = null): User
    {
        $tenant ??= $this->loja;
        $id = Schema::newId();
        DB::table('users')->insert(['id' => $id, 'name' => $email, 'email' => $email, 'password' => Hash::make('senha12345'), 'is_active' => true, 'email_verified_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $id, 'tenant_id' => $role ? $tenant : null, 'full_name' => $email]);
        if ($role) {
            DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $tenant, 'role' => $role]);
        }

        return User::findOrFail($id);
    }

    /** Liga a verificação pela tela Perfil e devolve [segredo, códigos de recuperação]. */
    private function enableTwoFactor(User $user): array
    {
        $this->actingAs($user);
        $this->postJson('/api/auth/2fa/setup', ['current_password' => 'errada'])->assertStatus(422);
        $secret = $this->postJson('/api/auth/2fa/setup', ['current_password' => 'senha12345'])->assertOk()
            ->assertJsonPath('otpauth_url', fn ($u) => str_starts_with($u, 'otpauth://totp/'))->json('secret');
        $this->postJson('/api/auth/2fa/confirm', ['code' => '000000'])->assertStatus(400);
        $codes = $this->postJson('/api/auth/2fa/confirm', ['code' => Totp::code($secret, intdiv(time(), 30))])
            ->assertOk()->assertJsonPath('enabled', true)->json('recovery_codes');
        $this->assertCount(8, $codes);
        $this->assertTrue($user->fresh()->hasTwoFactor());
        $this->assertNotSame($secret, DB::table('users')->where('id', $user->id)->value('two_factor_secret'), 'o segredo fica cifrado no banco');
        $this->postJson('/api/auth/logout')->assertOk();
        auth()->forgetGuards();

        return [$secret, $codes];
    }

    public function test_totp_segue_a_rfc_6238(): void
    {
        $secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'; // "12345678901234567890"
        $this->assertSame('287082', Totp::code($secret, 1));
        $this->assertSame('081804', Totp::code($secret, intdiv(1111111109, 30)));
        $this->assertNotNull(Totp::verify($secret, '081804', 1111111109));
        $this->assertNull(Totp::verify($secret, '081805', 1111111109));
    }

    public function test_login_com_duas_etapas_pede_o_codigo_do_aplicativo(): void
    {
        $ana = $this->user('ana@teste.dev');
        [$secret] = $this->enableTwoFactor($ana);

        // senha certa ainda não entra
        $this->postJson('/api/auth/login', ['email' => 'ana@teste.dev', 'password' => 'senha12345'])
            ->assertOk()->assertJsonPath('two_factor_required', true)->assertJsonPath('session', null);
        $this->getJson('/api/auth/session')->assertJsonPath('session', null);
        $this->postJson('/api/data', ['table' => 'tickets', 'op' => 'select'])->assertJsonMissingPath('data.0');

        // código errado não entra; o certo entra
        $this->postJson('/api/auth/2fa/challenge', ['code' => '123456'])->assertStatus(400);
        $code = Totp::code($secret, intdiv(time(), 30) + 1);
        $this->postJson('/api/auth/2fa/challenge', ['code' => $code])->assertOk()->assertJsonPath('user.email', 'ana@teste.dev');
        $this->getJson('/api/auth/session')->assertJsonPath('session.user.two_factor_enabled', true);

        // o mesmo código não serve de novo
        $this->postJson('/api/auth/logout')->assertOk();
        $this->postJson('/api/auth/login', ['email' => 'ana@teste.dev', 'password' => 'senha12345'])->assertJsonPath('two_factor_required', true);
        $this->postJson('/api/auth/2fa/challenge', ['code' => $code])->assertStatus(400);
    }

    public function test_sem_senha_nao_ha_segunda_etapa_e_codigos_errados_travam(): void
    {
        $ana = $this->user('ana@teste.dev');
        [, $codes] = $this->enableTwoFactor($ana);

        $this->postJson('/api/auth/2fa/challenge', ['code' => '123456'])->assertStatus(401);

        $this->postJson('/api/auth/login', ['email' => 'ana@teste.dev', 'password' => 'senha12345'])->assertJsonPath('two_factor_required', true);
        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/auth/2fa/challenge', ['code' => '000000'])->assertStatus(400);
        }
        $this->postJson('/api/auth/2fa/challenge', ['recovery_code' => $codes[0]])->assertStatus(429);
        $this->getJson('/api/auth/session')->assertJsonPath('session', null);
    }

    public function test_codigo_de_recuperacao_entra_uma_vez_so(): void
    {
        $ana = $this->user('ana@teste.dev');
        [, $codes] = $this->enableTwoFactor($ana);

        $this->postJson('/api/auth/login', ['email' => 'ana@teste.dev', 'password' => 'senha12345']);
        $this->postJson('/api/auth/2fa/challenge', ['recovery_code' => strtolower($codes[0])])->assertOk()->assertJsonPath('recovery_codes_left', 7);
        $this->postJson('/api/auth/logout');
        $this->postJson('/api/auth/login', ['email' => 'ana@teste.dev', 'password' => 'senha12345']);
        $this->postJson('/api/auth/2fa/challenge', ['recovery_code' => $codes[0]])->assertStatus(400);
    }

    public function test_desligar_exige_senha_e_codigo(): void
    {
        $ana = $this->user('ana@teste.dev');
        [, $codes] = $this->enableTwoFactor($ana);
        $this->actingAs($ana->fresh());
        $this->postJson('/api/auth/2fa/disable', ['current_password' => 'senha12345', 'code' => '000000'])->assertStatus(400);
        $this->postJson('/api/auth/2fa/disable', ['current_password' => 'errada', 'code' => $codes[1]])->assertStatus(422);
        $this->postJson('/api/auth/2fa/disable', ['current_password' => 'senha12345', 'code' => $codes[1]])->assertOk()->assertJsonPath('enabled', false);
        $this->assertFalse($ana->fresh()->hasTwoFactor());
    }

    public function test_regra_obriga_administrador_a_ligar_duas_etapas(): void
    {
        Settings::save(['require_admin_two_factor' => true]);
        $admin = $this->user('chefe@teste.dev', 'tenant_admin');
        $agente = $this->user('agente@teste.dev');

        // Atendente não é afetado
        $this->actingAs($agente);
        $this->getJson('/api/auth/session')->assertJsonPath('session.user.two_factor_setup_required', false);
        $this->postJson('/api/functions/dashboard-stats', [])->assertJsonMissing(['code' => 'two_factor_setup_required']);
        auth()->forgetGuards();

        // Administrador sem a verificação: só lê o básico da sessão e liga a verificação
        $this->actingAs($admin);
        $this->getJson('/api/auth/session')->assertJsonPath('session.user.two_factor_setup_required', true);
        $this->postJson('/api/functions/dashboard-stats', [])->assertStatus(403)->assertSee('two_factor_setup_required');
        $this->postJson('/api/data', ['table' => 'contacts', 'op' => 'select'])->assertStatus(403);
        $this->postJson('/api/data', ['table' => 'user_roles', 'op' => 'select'])->assertOk();
        $this->postJson('/api/auth/logout')->assertOk();
        auth()->forgetGuards();

        $this->enableTwoFactor($admin);
        $this->actingAs($admin->fresh());
        $this->getJson('/api/auth/session')->assertJsonPath('session.user.two_factor_setup_required', false);
        $this->postJson('/api/data', ['table' => 'contacts', 'op' => 'select'])->assertOk();
        // Com a regra ligada, o administrador não desliga a verificação
        $this->postJson('/api/auth/2fa/disable', ['current_password' => 'senha12345', 'code' => '000000'])->assertStatus(409);

        // Regra desligada (padrão): nada muda
        Settings::save(['require_admin_two_factor' => false]);
        $this->assertFalse(\App\Http\Controllers\Api\TwoFactorController::setupRequired($this->user('outro@teste.dev', 'tenant_admin')));
    }

    public function test_administrador_altera_email_senha_e_desliga_duas_etapas_so_de_quem_e_da_empresa(): void
    {
        $admin = $this->user('admin@teste.dev', 'tenant_admin');
        $ana = $this->user('ana@teste.dev');
        $bia = $this->user('bia@teste.dev', 'agent', $this->outra);
        $root = User::where('email', 'root@teste.dev')->firstOrFail();
        // Duda está nas duas empresas: o admin da Loja não pode tomar a conta dela
        $duda = $this->user('duda@teste.dev');
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $duda->id, 'tenant_id' => $this->outra, 'role' => 'agent']);

        $this->actingAs($admin);
        $call = fn (array $body) => $this->postJson('/api/functions/create-user', $body);
        $call(['action' => 'update_password', 'userId' => $ana->id, 'password' => 'novaSenha123'])->assertOk()->assertJsonPath('success', true);
        $this->assertTrue(Hash::check('novaSenha123', $ana->fresh()->password));
        $call(['action' => 'update_email', 'userId' => $ana->id, 'email' => 'ANA2@teste.dev'])->assertOk();
        $this->assertSame('ana2@teste.dev', $ana->fresh()->email);
        $call(['action' => 'update_email', 'userId' => $ana->id, 'email' => 'bia@teste.dev'])->assertStatus(422);
        $call(['action' => 'update_password', 'userId' => $ana->id, 'password' => 'curta'])->assertStatus(422);
        $call(['action' => 'reset_two_factor', 'userId' => $ana->id])->assertOk();

        foreach ([$bia, $root, $duda] as $target) {
            $call(['action' => 'update_password', 'userId' => $target->id, 'password' => 'invasor123'])->assertStatus(403);
            $this->assertFalse(Hash::check('invasor123', $target->fresh()->password));
        }
        $call(['action' => 'update_email', 'userId' => $admin->id, 'email' => 'x@teste.dev'])->assertStatus(403);

        // atendente comum não mexe em ninguém
        $this->actingAs($ana->fresh());
        $call(['action' => 'update_password', 'userId' => $duda->id, 'password' => 'invasor123'])->assertStatus(403);

        // o administrador do sistema pode tudo
        $this->actingAs($root);
        $call(['action' => 'update_password', 'userId' => $bia->id, 'password' => 'outraSenha1'])->assertOk();
    }

    public function test_empresa_do_assistente_inicial_nasce_em_teste_com_validade(): void
    {
        Settings::save(['trial_days' => 7]);
        $nova = $this->user('nova@teste.dev', null);
        $this->actingAs($nova);
        $id = $this->postJson('/api/rpc/auto_assign_tenant', ['_company_name' => 'Nova'])->assertOk()->json('data');
        $tenant = DB::table('tenants')->where('id', $id)->first();
        $this->assertSame('trial', $tenant->subscription_status);
        $this->assertNotNull($tenant->expiry_date);
        $this->assertTrue(now()->addDays(6)->lt($tenant->expiry_date) && now()->addDays(8)->gt($tenant->expiry_date));
    }

    public function test_ip_real_so_vem_de_proxy_confiavel(): void
    {
        $auto = TrustedProxies::resolve(null);
        $this->assertSame($auto, TrustedProxies::resolve('*'));
        $this->assertContains('172.16.0.0/12', $auto);
        $this->assertContains('173.245.48.0/20', $auto);
        $this->assertSame('*', TrustedProxies::resolve('any'));
        $this->assertSame(['10.0.0.5', '10.1.0.0/16'], TrustedProxies::resolve('10.0.0.5, 10.1.0.0/16'));

        // acesso direto (IP público) não consegue forjar o IP pelo cabeçalho
        $this->withServerVariables(['REMOTE_ADDR' => '203.0.113.9', 'HTTP_X_FORWARDED_FOR' => '1.2.3.4']);
        $this->get('/up');
        $this->assertSame('203.0.113.9', request()->ip());
        // atrás do proxy interno (Docker/Caddy), vale o IP informado
        $this->withServerVariables(['REMOTE_ADDR' => '172.18.0.2', 'HTTP_X_FORWARDED_FOR' => '198.51.100.7']);
        $this->get('/up');
        $this->assertSame('198.51.100.7', request()->ip());
    }

    public function test_webhook_nao_vai_para_a_rede_interna(): void
    {
        config(['omniflow.allow_private_webhooks' => false]);
        $this->app->detectEnvironment(fn () => 'production');
        $this->assertFalse(EventBus::allowedUrl('http://127.0.0.1/x'));
        $this->assertFalse(EventBus::allowedUrl('http://169.254.169.254/latest/meta-data'));
        $this->assertFalse(EventBus::allowedUrl('http://[::1]/x'));
        $this->assertFalse(EventBus::allowedUrl('http://[::ffff:10.0.0.1]/x'));
        $this->assertFalse(EventBus::allowedUrl('ftp://example.com/x'));
        $this->assertTrue(EventBus::allowedUrl('https://93.184.216.34/x'));
        // Figurinha por URL não lê a rede interna
        $read = new \ReflectionMethod(\App\Support\StickerMaker::class, 'read');
        $this->assertNull($read->invoke(null, 'http://169.254.169.254/latest/meta-data'));
    }
}
