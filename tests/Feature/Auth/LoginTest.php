<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Auth;

use App\Data\Schema;
use App\Models\User;
use App\Support\Settings;
use App\Support\SuperAdmin;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\URL;
use Tests\TestCase;

/** Login de cada perfil, bloqueios, cadastro com empresa, confirmação de e-mail e nova senha. */
class LoginTest extends TestCase
{
    use RefreshDatabase;

    private string $tenant;

    protected function setUp(): void
    {
        parent::setUp();
        SuperAdmin::create('root@teste.dev', 'segredo123', 'Root');
        $this->tenant = Schema::newId();
        DB::table('tenants')->insert(['id' => $this->tenant, 'name' => 'Loja', 'slug' => 'loja', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
    }

    private function user(string $email, string $role, bool $active = true): string
    {
        $id = Schema::newId();
        DB::table('users')->insert(['id' => $id, 'name' => $role, 'email' => $email, 'password' => Hash::make('senha12345'), 'is_active' => $active, 'email_verified_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $id, 'tenant_id' => $this->tenant, 'full_name' => $role]);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $this->tenant, 'role' => $role]);

        return $id;
    }

    private function login(string $email, string $password = 'senha12345')
    {
        return $this->postJson('/api/auth/login', ['email' => $email, 'password' => $password]);
    }

    public function test_every_role_can_log_in_and_out(): void
    {
        $this->login('root@teste.dev', 'segredo123')->assertOk()->assertJsonPath('user.email', 'root@teste.dev');
        $this->postJson('/api/auth/logout')->assertOk();
        foreach (['tenant_admin', 'manager', 'supervisor', 'agent'] as $role) {
            $this->user($role.'@teste.dev', $role);
            $this->login($role.'@teste.dev')->assertOk();
            $this->getJson('/api/auth/session')->assertOk()->assertJsonPath('session.user.email', $role.'@teste.dev');
            $this->postJson('/api/auth/logout')->assertOk();
            $this->assertGuest();
        }
    }

    public function test_wrong_password_and_inactive_user_are_refused(): void
    {
        $this->user('ana@teste.dev', 'agent');
        $this->login('ana@teste.dev', 'errada')->assertStatus(400)->assertJsonPath('error.code', 'invalid_credentials');
        $this->login('ninguem@teste.dev')->assertStatus(400);
        $this->user('off@teste.dev', 'agent', false);
        $this->login('off@teste.dev')->assertStatus(403)->assertJsonPath('error.code', 'user_banned');
        $this->assertGuest();
    }

    public function test_maintenance_blocks_companies_but_not_super_admin(): void
    {
        $this->user('ana@teste.dev', 'agent');
        Settings::save(['maintenance_mode' => true, 'maintenance_message' => 'Volto já']);
        $this->login('ana@teste.dev')->assertStatus(503)->assertJsonPath('error.message', 'Volto já');
        $this->login('root@teste.dev', 'segredo123')->assertOk();
        $this->postJson('/api/data', ['table' => 'tenants', 'op' => 'select', 'select' => 'id'])->assertOk();

        // quem já estava dentro passa a ver o aviso
        Settings::save(['maintenance_mode' => false]);
        $this->postJson('/api/auth/logout');
        $this->login('ana@teste.dev')->assertOk();
        Settings::save(['maintenance_mode' => true]);
        $this->postJson('/api/data', ['table' => 'tickets', 'op' => 'select', 'select' => 'id'])->assertStatus(503)->assertJsonPath('error.code', 'maintenance');
        $this->postJson('/api/functions/app-settings')->assertOk()->assertJsonPath('maintenance_mode', true);
    }

    public function test_public_signup_creates_company_in_trial_and_can_be_closed(): void
    {
        Settings::save(['trial_days' => 10]);
        $plan = Schema::newId();
        DB::table('plans')->insert(['id' => $plan, 'name' => 'Pro', 'price' => 99, 'billing_period' => 'monthly', 'max_users' => 4, 'is_active' => true]);
        $this->postJson('/api/functions/public-plans')->assertOk()->assertJsonPath('plans.0.name', 'Pro');

        $res = $this->postJson('/api/functions/signup-user', ['email' => 'nova@teste.dev', 'password' => 'senha12345', 'full_name' => 'Nova',
            'company_name' => 'Padaria Boa', 'cnpj_cpf' => '11.222.333/0001-81', 'state' => 'sp', 'plan_id' => $plan, 'accepted_terms' => true])->assertOk();
        $user = $res->json('user_id');
        $tenant = DB::table('tenants')->where('name', 'Padaria Boa')->first();
        $this->assertSame('trial', $tenant->subscription_status);
        $this->assertSame($plan, $tenant->plan_id);
        $this->assertSame(4, (int) $tenant->max_users);
        $this->assertSame('SP', $tenant->state);
        $this->assertEqualsWithDelta(now()->addDays(10)->timestamp, strtotime($tenant->expiry_date.' UTC'), 120);
        $this->assertSame($tenant->id, DB::table('profiles')->where('id', $user)->value('tenant_id'));
        $this->assertTrue(DB::table('user_roles')->where('user_id', $user)->where('tenant_id', $tenant->id)->where('role', 'tenant_admin')->exists());

        $this->postJson('/api/auth/logout');
        Settings::save(['allow_signups' => false]);
        $this->postJson('/api/auth/signup', ['email' => 'outra@teste.dev', 'password' => 'senha12345'])->assertStatus(403)->assertJsonPath('error.code', 'signup_disabled');
    }

    public function test_email_verification_when_required(): void
    {
        Mail::fake();
        Settings::save(['require_email_verification' => true]);
        $res = $this->postJson('/api/auth/signup', ['email' => 'conf@teste.dev', 'password' => 'senha12345', 'company_name' => 'Conf', 'accepted_terms' => true])->assertOk();
        $this->assertTrue($res->json('verification_required'));
        $this->assertGuest();
        $this->login('conf@teste.dev')->assertStatus(403)->assertJsonPath('error.code', 'email_not_verified');

        $user = User::where('email', 'conf@teste.dev')->first();
        $this->get('/api/auth/verify/'.$user->id.'/'.sha1('x'))->assertRedirect('/auth?verified=invalid');
        $url = URL::temporarySignedRoute('auth.verify', now()->addDay(), ['id' => $user->id, 'hash' => sha1($user->email)]);
        $this->get($url)->assertRedirect('/auth?verified=1');
        $this->login('conf@teste.dev')->assertOk();
    }

    public function test_forgot_and_reset_password(): void
    {
        Notification::fake();
        $this->user('ana@teste.dev', 'agent');
        $this->postJson('/api/auth/forgot', ['email' => 'ana@teste.dev'])->assertOk();
        $this->postJson('/api/auth/forgot', ['email' => 'ninguem@teste.dev'])->assertOk(); // mesma resposta
        $token = null;
        Notification::assertSentTo(User::where('email', 'ana@teste.dev')->first(), ResetPassword::class, function ($n, $channels, $notifiable) use (&$token) {
            $token = $n->token;
            $this->assertStringContainsString('/reset-password?token=', $n->toMail($notifiable)->actionUrl);

            return true;
        });

        $this->postJson('/api/auth/reset', ['email' => 'ana@teste.dev', 'token' => 'errado', 'password' => 'novaSenha123'])->assertStatus(400);
        $this->postJson('/api/auth/reset', ['email' => 'ana@teste.dev', 'token' => $token, 'password' => 'novaSenha123'])->assertOk();
        $this->login('ana@teste.dev')->assertStatus(400);
        $this->login('ana@teste.dev', 'novaSenha123')->assertOk();
    }
}
