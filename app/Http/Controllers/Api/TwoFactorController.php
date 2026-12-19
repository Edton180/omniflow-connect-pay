<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\Audit;
use App\Support\AuthUser;
use App\Support\Settings;
use App\Support\Totp;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;

/**
 * Verificação em duas etapas: além da senha, o código de 6 dígitos de um aplicativo autenticador
 * (Google Authenticator, Microsoft Authenticator, Authy...). Quem descobre a senha sozinha não entra.
 *
 *   POST /api/auth/2fa/challenge  {code} ou {recovery_code}  segunda etapa do login
 *   GET  /api/auth/2fa                                     situação (ligada ou não)
 *   POST /api/auth/2fa/setup      {current_password}         gera o segredo e o QR code
 *   POST /api/auth/2fa/confirm    {code}                     liga e devolve os códigos de recuperação
 *   POST /api/auth/2fa/disable    {current_password, code}   desliga
 *   POST /api/auth/2fa/recovery-codes {current_password}     gera novos códigos de recuperação
 */
class TwoFactorController extends Controller
{
    /** Tempo para digitar o código depois de acertar a senha. */
    private const CHALLENGE_SECONDS = 300;

    /** Códigos errados seguidos antes de exigir a senha de novo (e pausa de 15 minutos). */
    private const MAX_ATTEMPTS = 5;

    private const RECOVERY_CODES = 8;

    /** Senha certa de quem tem a verificação ligada: guarda a etapa pendente na sessão, sem entrar. */
    public static function startChallenge(Request $request, User $user): JsonResponse
    {
        $request->session()->regenerate();
        $request->session()->put('2fa.pending', [
            'user' => (string) $user->id,
            'remember' => (int) Settings::get('session_timeout') === 0,
            'until' => time() + self::CHALLENGE_SECONDS,
        ]);

        return response()->json([
            'two_factor_required' => true,
            'message' => 'Digite o código de 6 dígitos do seu aplicativo autenticador.',
            'user' => null,
            'session' => null,
        ]);
    }

    public function challenge(Request $request): JsonResponse
    {
        $data = $request->validate([
            'code' => ['nullable', 'string', 'max:20'],
            'recovery_code' => ['nullable', 'string', 'max:40'],
        ]);
        $pending = $request->session()->get('2fa.pending');
        if (! is_array($pending) || ($pending['until'] ?? 0) < time()) {
            $request->session()->forget('2fa.pending');

            return DataController::error('O tempo para digitar o código acabou. Entre com e-mail e senha de novo.', 401, 'two_factor_expired');
        }
        $user = User::find($pending['user'] ?? null);
        if (! $user || ! $user->is_active || ! $user->hasTwoFactor()) {
            $request->session()->forget('2fa.pending');

            return DataController::error('Entre com e-mail e senha de novo.', 401, 'two_factor_expired');
        }
        $key = '2fa:'.$user->id;
        if (RateLimiter::tooManyAttempts($key, self::MAX_ATTEMPTS)) {
            $request->session()->forget('2fa.pending');

            return DataController::error('Muitos códigos errados. Aguarde '.max(1, (int) ceil(RateLimiter::availableIn($key) / 60)).' minutos e entre de novo.', 429, 'too_many_requests');
        }

        $ok = false;
        $usedRecovery = false;
        if (! empty($data['recovery_code'])) {
            $ok = self::useRecoveryCode($user, (string) $data['recovery_code']);
            $usedRecovery = $ok;
        } elseif (! empty($data['code'])) {
            $ok = self::checkCode($user, (string) $data['code']);
        }
        if (! $ok) {
            RateLimiter::hit($key, 900);
            Audit::log('auth.two_factor_failed', [], 'auth', (string) $user->id, self::tenantOf($user), (string) $user->id);

            return DataController::error('Código incorreto.', 400, 'invalid_two_factor_code');
        }

        RateLimiter::clear($key);
        $request->session()->forget('2fa.pending');
        Auth::login($user, (bool) ($pending['remember'] ?? false));
        $request->session()->regenerate();
        $user->forceFill(['last_sign_in_at' => now()])->save();
        Audit::log('auth.login', ['email' => $user->email, 'duas_etapas' => $usedRecovery ? 'código de recuperação' : 'aplicativo'], 'auth', (string) $user->id, self::tenantOf($user), (string) $user->id);

        return response()->json([
            'user' => AuthUser::user($user),
            'session' => AuthUser::session($user),
            'recovery_codes_left' => count($user->two_factor_recovery_codes ?? []),
        ]);
    }

    public function status(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        return response()->json([
            'enabled' => $user->hasTwoFactor(),
            'confirmed_at' => $user->two_factor_confirmed_at?->toIso8601String(),
            'recovery_codes_left' => $user->hasTwoFactor() ? count($user->two_factor_recovery_codes ?? []) : 0,
        ]);
    }

    public function setup(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $this->requirePassword($request, $user);
        if ($user->hasTwoFactor()) {
            return DataController::error('A verificação em duas etapas já está ligada. Desligue antes de trocar o aplicativo.', 409, 'two_factor_enabled');
        }
        $secret = Totp::newSecret();
        $user->forceFill(['two_factor_secret' => $secret, 'two_factor_confirmed_at' => null, 'two_factor_recovery_codes' => null])->save();
        $issuer = (string) (Settings::get('system_name') ?: config('app.name', 'OmniFlow'));

        return response()->json([
            'secret' => $secret,
            'otpauth_url' => Totp::uri($secret, (string) $user->email, $issuer),
        ]);
    }

    public function confirm(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $data = $request->validate(['code' => ['required', 'string', 'max:20']]);
        if ($user->hasTwoFactor() || (string) $user->two_factor_secret === '') {
            return DataController::error('Comece pela leitura do QR code.', 409, 'two_factor_not_started');
        }
        $key = '2fa-confirm:'.$user->id;
        if (RateLimiter::tooManyAttempts($key, 10)) {
            return DataController::error('Muitas tentativas. Tente de novo em alguns minutos.', 429, 'too_many_requests');
        }
        if (! self::checkCode($user, (string) $data['code'])) {
            RateLimiter::hit($key, 600);

            return DataController::error('Código incorreto. Confira se o relógio do celular está certo e digite o código atual.', 400, 'invalid_two_factor_code');
        }
        RateLimiter::clear($key);
        $codes = self::newRecoveryCodes();
        $user->forceFill([
            'two_factor_confirmed_at' => now(),
            'two_factor_recovery_codes' => array_map(fn ($c) => hash('sha256', $c), $codes),
        ])->save();
        $this->endOtherSessions($request, $user);
        Audit::log('auth.two_factor_enabled', [], 'auth', (string) $user->id, self::tenantOf($user), (string) $user->id);

        return response()->json(['enabled' => true, 'recovery_codes' => $codes, 'user' => AuthUser::user($user)]);
    }

    public function disable(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        if (self::requiredFor($user)) {
            return DataController::error('A verificação em duas etapas é obrigatória para administradores neste sistema.', 409, 'two_factor_mandatory');
        }
        $this->requirePassword($request, $user);
        if ($user->hasTwoFactor()) {
            $code = (string) $request->input('code', '');
            $ok = self::checkCode($user, $code) || self::useRecoveryCode($user, $code);
            if (! $ok) {
                return DataController::error('Código incorreto.', 400, 'invalid_two_factor_code');
            }
        }
        self::clear($user);
        Audit::log('auth.two_factor_disabled', [], 'auth', (string) $user->id, self::tenantOf($user), (string) $user->id);

        return response()->json(['enabled' => false, 'user' => AuthUser::user($user)]);
    }

    public function recoveryCodes(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $this->requirePassword($request, $user);
        if (! $user->hasTwoFactor()) {
            return DataController::error('A verificação em duas etapas está desligada.', 409, 'two_factor_disabled');
        }
        $codes = self::newRecoveryCodes();
        $user->forceFill(['two_factor_recovery_codes' => array_map(fn ($c) => hash('sha256', $c), $codes)])->save();
        Audit::log('auth.two_factor_recovery_codes', [], 'auth', (string) $user->id, self::tenantOf($user), (string) $user->id);

        return response()->json(['recovery_codes' => $codes]);
    }

    /** Desliga a verificação (o próprio usuário ou um administrador, quando a pessoa perdeu o celular). */
    /** A regra "obrigar para administradores" (Configurações do sistema) vale para este usuário? */
    public static function requiredFor(User $user): bool
    {
        return Settings::get('require_admin_two_factor')
            && DB::table('user_roles')->where('user_id', $user->id)->whereIn('role', ['super_admin', 'tenant_admin'])->exists();
    }

    /** Administrador que ainda precisa ligar a verificação para usar o sistema. */
    public static function setupRequired(User $user): bool
    {
        return ! $user->hasTwoFactor() && self::requiredFor($user);
    }

    public static function clear(User $user): void
    {
        $user->forceFill(['two_factor_secret' => null, 'two_factor_recovery_codes' => null, 'two_factor_confirmed_at' => null])->save();
    }

    private static function checkCode(User $user, string $code): bool
    {
        $step = Totp::verify((string) $user->two_factor_secret, $code);
        if ($step === null) {
            return false;
        }
        // O mesmo código não serve duas vezes (quem o viu na tela não reaproveita)
        $usedKey = '2fa-used:'.$user->id;
        if ((int) Cache::get($usedKey, -1) >= $step) {
            return false;
        }
        Cache::put($usedKey, $step, 120);

        return true;
    }

    private static function useRecoveryCode(User $user, string $code): bool
    {
        $hash = hash('sha256', strtoupper(preg_replace('/[^A-Za-z0-9]/', '', $code) ?? ''));
        $codes = $user->two_factor_recovery_codes ?? [];
        foreach ($codes as $i => $stored) {
            if (hash_equals((string) $stored, $hash)) {
                unset($codes[$i]);
                $user->forceFill(['two_factor_recovery_codes' => array_values($codes)])->save();

                return true;
            }
        }

        return false;
    }

    /** @return array<int, string> */
    private static function newRecoveryCodes(): array
    {
        $codes = [];
        for ($i = 0; $i < self::RECOVERY_CODES; $i++) {
            $codes[] = strtoupper(Str::random(5).Str::random(5));
        }

        return array_map(fn ($c) => strtoupper(preg_replace('/[^A-Za-z0-9]/', '', $c)), $codes);
    }

    private function requirePassword(Request $request, User $user): void
    {
        $key = 'account-change:'.$user->id;
        if (RateLimiter::tooManyAttempts($key, 8)) {
            abort(DataController::error('Muitas tentativas. Tente de novo em alguns minutos.', 429, 'too_many_requests'));
        }
        $password = (string) $request->input('current_password', '');
        if ($password === '' || ! Hash::check($password, $user->password)) {
            RateLimiter::hit($key, 600);
            abort(DataController::error($password === '' ? 'Informe a senha atual para confirmar.' : 'Senha atual incorreta.', 422, 'invalid_password'));
        }
        RateLimiter::clear($key);
    }

    private function endOtherSessions(Request $request, User $user): void
    {
        if (config('session.driver') === 'database') {
            DB::table(config('session.table', 'sessions'))->where('user_id', $user->id)->where('id', '<>', $request->session()->getId())->delete();
        }
        $user->setRememberToken(Str::random(60));
        $user->save();
    }

    private static function tenantOf(User $user): ?string
    {
        return DB::table('profiles')->where('id', $user->id)->value('tenant_id');
    }
}
