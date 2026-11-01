<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Api;

use App\Support\Audit;
use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\Accounts;
use App\Support\AuthUser;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Login por sessão (cookie HttpOnly + CSRF). Respostas no formato que as telas
 * usam: {session: {user, ...}} e {user}.
 */
class AuthController extends Controller
{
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

        $user = User::where('email', $email)->first();
        if (! $user || ! Hash::check($data['password'], $user->password)) {
            RateLimiter::hit($key, 300);
            Audit::log('auth.login_failed', ['email' => $email], 'auth', $user?->id, $user ? self::tenantOf($user->id) : null, $user?->id);

            return DataController::error('E-mail ou senha incorretos.', 400, 'invalid_credentials');
        }
        if (! $user->is_active) {
            return DataController::error('Esta conta está desativada. Fale com o administrador.', 403, 'user_banned');
        }

        RateLimiter::clear($key);
        Auth::login($user, true);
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

    /** Cadastro público (tela de criar conta). */
    public function signup(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email', 'max:190'],
            'password' => ['required', 'string', 'min:8', 'max:200'],
            'full_name' => ['nullable', 'string', 'max:190'],
        ]);
        $key = 'signup:'.$request->ip();
        if (RateLimiter::tooManyAttempts($key, 10)) {
            return DataController::error('Muitos cadastros seguidos. Tente mais tarde.', 429, 'too_many_requests');
        }
        RateLimiter::hit($key, 3600);

        $result = Accounts::register($data['email'], $data['password'], $data['full_name'] ?? null);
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

        if (isset($data['email'])) {
            $email = mb_strtolower(trim($data['email']));
            if ($email !== $user->email && User::where('email', $email)->where('id', '<>', $user->id)->exists()) {
                throw ValidationException::withMessages(['email' => 'Já existe uma conta com este e-mail.']);
            }
            $user->email = $email;
        }
        if (isset($data['password'])) {
            if (! empty($data['current_password']) && ! Hash::check($data['current_password'], $user->password)) {
                throw ValidationException::withMessages(['current_password' => 'Senha atual incorreta.']);
            }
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
