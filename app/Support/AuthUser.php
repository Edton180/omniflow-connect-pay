<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Support;

use App\Data\Schema;
use App\Models\User;

/**
 * Formato do usuário e da sessão entregue à interface (o mesmo que as telas
 * já esperavam: id, email, user_metadata...).
 */
class AuthUser
{
    public static function user(User $u): array
    {
        $meta = is_array($u->meta) ? $u->meta : (json_decode((string) $u->meta, true) ?: []);
        $meta['full_name'] = $meta['full_name'] ?? $u->name;
        // "Entrar como" do super admin: a tela mostra a faixa para voltar e não pede a verificação em duas etapas
        $by = \App\Http\Controllers\Api\ImpersonationController::impersonator();

        return [
            'id' => (string) $u->id,
            'aud' => 'authenticated',
            'role' => 'authenticated',
            'email' => $u->email,
            'email_confirmed_at' => Schema::isoDate($u->email_verified_at),
            'last_sign_in_at' => Schema::isoDate($u->last_sign_in_at),
            'created_at' => Schema::isoDate($u->created_at),
            'updated_at' => Schema::isoDate($u->updated_at),
            'app_metadata' => ['provider' => 'email', 'providers' => ['email'], 'two_factor' => $u->hasTwoFactor()],
            'two_factor_enabled' => $u->hasTwoFactor(),
            'two_factor_setup_required' => ! $by && \App\Http\Controllers\Api\TwoFactorController::setupRequired($u),
            'impersonated_by' => $by ? ['id' => (string) $by->id, 'name' => $by->name, 'email' => $by->email] : null,
            'user_metadata' => $meta,
        ];
    }

    public static function session(?User $u): ?array
    {
        if (! $u) {
            return null;
        }
        $lifetime = (int) config('session.lifetime', 720) * 60;

        return [
            // O login é por cookie de sessão (HttpOnly). Este valor só existe
            // para as telas que conferem se há sessão.
            'access_token' => 'session',
            'token_type' => 'cookie',
            'expires_in' => $lifetime,
            'expires_at' => time() + $lifetime,
            'user' => self::user($u),
        ];
    }
}
