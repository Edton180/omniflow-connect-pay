<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Controllers\Public;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\Integrations\Integrations;
use App\Support\Audit;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

/** GET /entrar/link/{token}: login integrado de uso único criado pela API (POST /api/v1/login-link). */
class LoginLinkController extends Controller
{
    public function __invoke(Request $request, string $token): RedirectResponse
    {
        $link = preg_match('/^[A-Za-z0-9]{48}$/', $token) ? Integrations::consumeLogin($token) : null;
        $user = $link ? User::find($link['user_id']) : null;
        if (! $user || ! $user->is_active || $user->hasTwoFactor()) {
            return redirect('/auth?erro=link');
        }
        Auth::login($user);
        $request->session()->regenerate();
        $user->forceFill(['last_sign_in_at' => now()])->save();
        Audit::log('auth.login_link', [], 'auth', $user->id, $link['tenant_id'], $user->id);

        return redirect($link['redirect']);
    }
}
