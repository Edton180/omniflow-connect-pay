<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Api;

use App\Data\Schema;
use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\Privacy\PrivacyService;
use App\Support\Accounts;
use App\Support\Audit;
use App\Support\AuthUser;
use App\Support\MailSettings;
use App\Support\Settings;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Login por sessão (cookie HttpOnly + CSRF). Respostas no formato que as telas
 * usam: {session: {user, ...}} e {user}.
 */
class AuthController extends Controller
{
    /** Senhas erradas seguidas na mesma conta (de qualquer endereço) antes da pausa de 15 minutos. */
    private const ACCOUNT_ATTEMPTS = 20;

    private static ?string $dummyHash = null;

    private static function dummyHash(): string
    {
        return self::$dummyHash ??= Hash::make(Str::random(32));
    }

    public function session(Request $request): JsonResponse
    {
        /** @var User|null $user */
        $user = $request->user();
        if ($user && ! $user->is_active) {
            $this->endSession($request);
            $user = null;
        }

        return response()->json(['session' => AuthUser::session($user)]);
    }

    public function login(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
        ]);
        $email = mb_strtolower(trim($data['email']));
        $key = 'login:'.$email.'|'.$request->ip();

        if (RateLimiter::tooManyAttempts($key, 8)) {
            $wait = RateLimiter::availableIn($key);
            Audit::log('auth.login_blocked', ['email' => $email], 'auth', null, null, null);

            return DataController::error("Muitas tentativas. Tente de novo em {$wait} segundos.", 429, 'too_many_requests');
        }

        // Trava por conta, somando todos os endereços: segura a tentativa de senha vinda de muitos IPs
        $accountKey = 'login-account:'.sha1($email);
        if (RateLimiter::tooManyAttempts($accountKey, self::ACCOUNT_ATTEMPTS)) {
            $wait = RateLimiter::availableIn($accountKey);
            Audit::log('auth.login_blocked', ['email' => $email, 'motivo' => 'conta'], 'auth', null, null, null);

            return DataController::error('Muitas tentativas nesta conta. Tente de novo em '.max(1, (int) ceil($wait / 60)).' minutos ou use "Esqueci minha senha".', 429, 'too_many_requests');
        }

        $user = User::where('email', $email)->first();
        // Sem conta, confere a senha contra um hash qualquer: a resposta leva o mesmo tempo e não revela
        // quais e-mails estão cadastrados
        $valid = Hash::check($data['password'], $user?->password ?: self::dummyHash());
        if (! $user || ! $valid) {
            RateLimiter::hit($key, 300);
            RateLimiter::hit($accountKey, 900);
            Audit::log('auth.login_failed', ['email' => $email], 'auth', $user?->id, $user ? self::tenantOf($user->id) : null, $user?->id);

            return DataController::error('E-mail ou senha incorretos.', 400, 'invalid_credentials');
        }
        if (! $user->is_active) {
            return DataController::error('Esta conta está desativada. Fale com o administrador.', 403, 'user_banned');
        }
        $isSuper = DB::table('user_roles')->where('user_id', $user->id)->where('role', 'super_admin')->exists();
        if (! $isSuper && Settings::get('maintenance_mode')) {
            return DataController::error((string) Settings::get('maintenance_message'), 503, 'maintenance');
        }
        if (! $isSuper && ! $user->email_verified_at && Settings::get('require_email_verification')) {
            return DataController::error('Confirme seu e-mail pelo link que enviamos antes de entrar.', 403, 'email_not_verified');
        }

        RateLimiter::clear($key);
        RateLimiter::clear($accountKey);
        // Verificação em duas etapas: a senha certa ainda não entra; falta o código do aplicativo
        if ($user->hasTwoFactor()) {
            return TwoFactorController::startChallenge($request, $user);
        }
        // Com tempo de sessão definido, a sessão termina após o tempo sem uso (sem "lembrar login")
        Auth::login($user, (int) Settings::get('session_timeout') === 0);
        $request->session()->regenerate();
        $user->forceFill(['last_sign_in_at' => now()])->save();
        Audit::log('auth.login', ['email' => $email], 'auth', $user->id, self::tenantOf($user->id), $user->id);

        return response()->json(['user' => AuthUser::user($user), 'session' => AuthUser::session($user)]);
    }

    public function logout(Request $request): JsonResponse
    {
        if ($id = Auth::id()) {
            Audit::log('auth.logout', [], 'auth', (string) $id, self::tenantOf((string) $id), (string) $id);
        }
        $this->endSession($request);

        return response()->json(['ok' => true]);
    }

    /**
     * Esqueci minha senha: envia o link de redefinição por e-mail. A resposta é sempre a mesma,
     * exista ou não a conta, para não revelar quais e-mails estão cadastrados.
     */
    public function forgot(Request $request): JsonResponse
    {
        $data = $request->validate(['email' => ['required', 'email', 'max:190']]);
        $email = mb_strtolower(trim($data['email']));
        $user = User::where('email', $email)->first();
        if (! MailSettings::configured()) {
            return DataController::error('O envio de e-mails ainda não foi configurado. Peça ao administrador do sistema para configurar em Configurações › E-mail (SMTP).', 503, 'mail_not_configured');
        }
        if ($user && $user->is_active) {
            try {
                Password::broker()->sendResetLink(['email' => $email]);
            } catch (\Throwable $e) {
                report($e);

                return DataController::error('Não foi possível enviar o e-mail agora. Confira o e-mail de saída em Configurações do sistema ou fale com o administrador.', 503, 'mail_failed');
            }
            Audit::log('auth.password_reset_requested', ['email' => $email], 'auth', $user->id, self::tenantOf($user->id), $user->id);
        }

        return response()->json(['ok' => true, 'message' => 'Se o e-mail estiver cadastrado, você vai receber o link para criar uma nova senha.']);
    }

    /** Nova senha pelo link recebido por e-mail. */
    public function reset(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email'],
            'token' => ['required', 'string'],
            'password' => ['required', 'string', 'min:8', 'max:190'],
        ]);
        $data['email'] = mb_strtolower(trim($data['email']));
        $status = Password::broker()->reset(
            ['email' => $data['email'], 'token' => $data['token'], 'password' => $data['password'], 'password_confirmation' => $data['password']],
            function (User $user, string $password) {
                $user->forceFill(['password' => Hash::make($password), 'remember_token' => Str::random(60)])->save();
                // encerra as outras sessões abertas com a senha antiga
                if (config('session.driver') === 'database') {
                    DB::table(config('session.table', 'sessions'))->where('user_id', $user->id)->delete();
                }
                Audit::log('auth.password_reset', [], 'auth', $user->id, self::tenantOf($user->id), $user->id);
            }
        );
        if ($status !== Password::PASSWORD_RESET) {
            return DataController::error('Link inválido ou vencido. Peça um novo em "Esqueci minha senha".', 400, 'invalid_token');
        }

        return response()->json(['ok' => true, 'message' => 'Senha alterada. Entre com a nova senha.']);
    }

    /** Link de confirmação do e-mail (assinado, vale 3 dias). */
    public function verify(Request $request, string $id, string $hash): RedirectResponse
    {
        $user = User::find($id);
        if (! $request->hasValidSignature() || ! $user || ! hash_equals(sha1($user->email), $hash)) {
            return redirect('/auth?verified=invalid');
        }
        if (! $user->email_verified_at) {
            $user->forceFill(['email_verified_at' => now()])->save();
            Audit::log('auth.email_verified', [], 'auth', $user->id, self::tenantOf($user->id), $user->id);
        }

        return redirect('/auth?verified=1');
    }

    /** Reenvia o link de confirmação (tela de login). */
    public function resendVerification(Request $request): JsonResponse
    {
        $data = $request->validate(['email' => ['required', 'email', 'max:190']]);
        $user = User::where('email', mb_strtolower(trim($data['email'])))->first();
        if ($user && $user->is_active && ! $user->email_verified_at) {
            $this->sendVerification($user);
        }

        return response()->json(['ok' => true, 'message' => 'Se a conta existir e ainda não estiver confirmada, enviamos um novo link.']);
    }

    /** Empresa do cadastro público: em teste pelos dias definidos em Configurações do sistema. */
    private function createCompany(User $user, array $data): void
    {
        $now = now();
        $slug = Str::slug($data['company_name']) ?: 'empresa';
        if (DB::table('tenants')->where('slug', $slug)->exists()) {
            $slug .= '-'.Str::lower(Str::random(4));
        }
        $planId = ! empty($data['plan_id']) && DB::table('plans')->where('id', $data['plan_id'])->where('is_active', true)->whereNull('tenant_id')
            ->where(fn ($q) => $q->whereNull('features->custom')->orWhere('features->custom', false))->exists() ? $data['plan_id'] : null;
        $plan = $planId ? DB::table('plans')->where('id', $planId)->first(['max_users', 'max_tickets']) : null;
        $digits = fn ($v) => ($v = preg_replace('/\D/', '', (string) $v)) !== '' ? $v : null;
        $tenant = array_filter([
            'id' => Schema::newId(),
            'name' => trim($data['company_name']),
            'slug' => $slug,
            'cnpj_cpf' => $digits($data['cnpj_cpf'] ?? null),
            'whatsapp' => $digits($data['phone'] ?? null),
            'address' => $data['address'] ?? null,
            'city' => $data['city'] ?? null,
            'state' => isset($data['state']) ? mb_strtoupper($data['state']) : null,
            'zip_code' => $digits($data['zip_code'] ?? null),
            'plan_id' => $planId,
            'max_users' => $plan->max_users ?? null,
            'max_tickets' => $plan->max_tickets ?? null,
            'subscription_status' => 'trial',
            'is_active' => true,
            'expiry_date' => $now->copy()->utc()->addDays(max(1, (int) Settings::get('trial_days')))->format('Y-m-d H:i:s.u'),
            'created_at' => $now,
            'updated_at' => $now,
        ], fn ($v, $k) => $v !== null && Schema::hasColumn('tenants', $k), ARRAY_FILTER_USE_BOTH);
        DB::table('tenants')->insert($tenant);
        DB::table('profiles')->where('id', $user->id)->update(['tenant_id' => $tenant['id'], 'updated_at' => $now]);
        DB::table('user_roles')->insertOrIgnore([
            'id' => Schema::newId(), 'user_id' => $user->id, 'tenant_id' => $tenant['id'], 'role' => 'tenant_admin', 'created_at' => $now,
        ]);
        Audit::log('tenant.signup', ['name' => $tenant['name']], 'tenants', $tenant['id'], $tenant['id'], $user->id);
    }

    private function sendVerification(User $user): bool
    {
        $url = URL::temporarySignedRoute('auth.verify', now()->addDays(3), ['id' => $user->id, 'hash' => sha1($user->email)]);
        try {
            Mail::raw(
                "Olá!\n\nConfirme seu e-mail para começar a usar o ".config('app.name').":\n\n{$url}\n\nO link vale por 3 dias. Se não foi você, ignore este e-mail.",
                fn ($m) => $m->to($user->email)->subject('Confirme seu e-mail - '.config('app.name'))
            );

            return true;
        } catch (\Throwable $e) {
            report($e);

            return false;
        }
    }

    /** Cadastro público (tela de criar conta). */
    public function signup(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email', 'max:190'],
            'password' => ['required', 'string', 'min:8', 'max:200'],
            'full_name' => ['nullable', 'string', 'max:190'],
            // Cadastro completo (tela Criar conta): a empresa nasce junto, em período de teste
            'company_name' => ['nullable', 'string', 'max:190'],
            'cnpj_cpf' => ['nullable', 'string', 'max:20'],
            'phone' => ['nullable', 'string', 'max:40'],
            'address' => ['nullable', 'string', 'max:200'],
            'city' => ['nullable', 'string', 'max:100'],
            'state' => ['nullable', 'string', 'max:2'],
            'zip_code' => ['nullable', 'string', 'max:10'],
            'plan_id' => ['nullable', 'uuid'],
            // Aceite dos termos e da política de privacidade (LGPD art. 8º; GDPR art. 7º)
            'accepted_terms' => ['sometimes', 'boolean'],
            'policy_version' => ['nullable', 'string', 'max:40'],
        ]);
        $first = ! DB::table('user_roles')->where('role', 'super_admin')->exists();
        $accepted = filter_var($data['accepted_terms'] ?? false, FILTER_VALIDATE_BOOLEAN);
        if (! $first && ! Settings::get('allow_signups')) {
            return DataController::error('O cadastro de novas contas está fechado. Fale com o administrador.', 403, 'signup_disabled');
        }
        if (! $first && Settings::get('maintenance_mode')) {
            return DataController::error((string) Settings::get('maintenance_message'), 503, 'maintenance');
        }
        // Sem o aceite expresso não há conta (o primeiro acesso é a instalação do dono do sistema)
        if (! $first && ! $accepted) {
            return DataController::error('Para criar a conta, aceite os Termos de Uso e a Política de Privacidade.', 422, 'terms_not_accepted');
        }
        $key = 'signup:'.$request->ip();
        if (RateLimiter::tooManyAttempts($key, 10)) {
            return DataController::error('Muitos cadastros seguidos. Tente mais tarde.', 429, 'too_many_requests');
        }
        RateLimiter::hit($key, 3600);

        $result = DB::transaction(function () use ($data, $first) {
            $result = Accounts::register($data['email'], $data['password'], $data['full_name'] ?? null);
            if (! $first && ! empty($data['company_name'])) {
                $this->createCompany($result['user'], $data);
            }

            return $result;
        });
        // Prova do aceite dos termos e da política, com IP, navegador e versão da política
        if ($accepted) {
            app(PrivacyService::class)->recordConsent('termos', 'granted', [
                'tenant_id' => DB::table('profiles')->where('id', $result['user']->id)->value('tenant_id'),
                'user_id' => $result['user']->id,
                'subject_label' => $data['email'],
                'legal_basis' => 'contrato',
                'source' => 'cadastro',
                'evidence' => 'Aceite dos Termos de Uso e da Política de Privacidade no cadastro.',
                'policy_version' => $data['policy_version'] ?? null,
            ]);
        }
        if (! $result['is_super_admin'] && Settings::get('require_email_verification')) {
            $result['user']->forceFill(['email_verified_at' => null])->save();
            $sent = $this->sendVerification($result['user']);

            return response()->json([
                'success' => true,
                'verification_required' => true,
                'user_id' => $result['user']->id,
                'message' => $sent ? 'Conta criada. Enviamos um link para o seu e-mail: confirme para entrar.' : 'Conta criada, mas o e-mail de confirmação não pôde ser enviado. Fale com o administrador.',
                'user' => null,
                'session' => null,
            ]);
        }
        Auth::login($result['user'], true);
        $request->session()->regenerate();
        $result['user']->forceFill(['last_sign_in_at' => now()])->save();

        return response()->json([
            'success' => true,
            'user_id' => $result['user']->id,
            'is_super_admin' => $result['is_super_admin'],
            'master_tenant_id' => $result['master_tenant_id'],
            'user' => AuthUser::user($result['user']),
            'session' => AuthUser::session($result['user']),
        ]);
    }

    /** Alteração do próprio e-mail, senha ou dados (tela Perfil). */
    public function update(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $data = $request->validate([
            'email' => ['sometimes', 'email', 'max:190'],
            'password' => ['sometimes', 'string', 'min:8', 'max:200'],
            'current_password' => ['sometimes', 'nullable', 'string'],
            'data' => ['sometimes', 'array'],
        ]);

        $newEmail = isset($data['email']) ? mb_strtolower(trim($data['email'])) : null;
        $changesLogin = isset($data['password']) || ($newEmail !== null && $newEmail !== $user->email);
        // Trocar e-mail ou senha exige a senha atual: uma sessão esquecida aberta não basta para tomar a conta
        if ($changesLogin) {
            $key = 'account-change:'.$user->id;
            if (RateLimiter::tooManyAttempts($key, 8)) {
                return DataController::error('Muitas tentativas. Tente de novo em alguns minutos.', 429, 'too_many_requests');
            }
            // No "Entrar como", quem confirma é o super admin, com a senha dele
            $confirmer = ImpersonationController::impersonator() ?? $user;
            if (empty($data['current_password']) || ! Hash::check($data['current_password'], $confirmer->password)) {
                RateLimiter::hit($key, 600);
                throw ValidationException::withMessages(['current_password' => empty($data['current_password']) ? 'Informe a senha atual para confirmar.' : 'Senha atual incorreta.']);
            }
            RateLimiter::clear($key);
        }
        if ($newEmail !== null) {
            if ($newEmail !== $user->email && User::where('email', $newEmail)->where('id', '<>', $user->id)->exists()) {
                throw ValidationException::withMessages(['email' => 'Já existe uma conta com este e-mail.']);
            }
            $user->email = $newEmail;
        }
        if (isset($data['password'])) {
            $user->password = $data['password'];
            $user->setRememberToken(Str::random(60));
        }
        if (isset($data['data'])) {
            $meta = array_merge($user->meta ?? [], $data['data']);
            $user->meta = $meta;
            if (! empty($meta['full_name'])) {
                $user->name = (string) $meta['full_name'];
            }
        }
        $changed = array_values(array_filter([isset($data['email']) && $user->isDirty('email') ? 'email' : null, isset($data['password']) ? 'senha' : null, isset($data['data']) ? 'perfil' : null]));
        $user->save();
        if ($changesLogin) {
            // Encerra as sessões abertas em outros aparelhos; esta continua
            if (config('session.driver') === 'database') {
                DB::table(config('session.table', 'sessions'))->where('user_id', $user->id)->where('id', '<>', $request->session()->getId())->delete();
            }
            Auth::login($user, ! $request->session()->has(ImpersonationController::KEY) && (int) Settings::get('session_timeout') === 0);
            $request->session()->regenerate();
        }
        if (array_intersect($changed, ['email', 'senha'])) {
            Audit::log('auth.account_changed', ['campos' => $changed], 'auth', (string) $user->id, self::tenantOf((string) $user->id), (string) $user->id);
        }

        return response()->json(['user' => AuthUser::user($user)]);
    }

    private static function tenantOf(string $userId): ?string
    {
        return DB::table('profiles')->where('id', $userId)->value('tenant_id');
    }

    private function endSession(Request $request): void
    {
        Auth::guard('web')->logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();
    }
}
