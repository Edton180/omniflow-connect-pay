<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\IpUtils;
use Symfony\Component\HttpFoundation\Response;

/** API externa: Authorization: Bearer <token da empresa>. Guarda a empresa em $request->attributes['tenant_id']. */
class AuthenticateApiToken
{
    public function handle(Request $request, Closure $next): Response
    {
        $token = (string) $request->bearerToken();
        if ($token === '' || ! str_starts_with($token, 'of_')) {
            return response()->json(['error' => 'Informe o token da API no cabeçalho Authorization: Bearer.'], 401);
        }
        $row = DB::table('api_tokens')->where('token_hash', hash('sha256', $token))->whereNull('revoked_at')->first();
        $active = $row ? DB::table('tenants')->where('id', $row->tenant_id)->value('is_active') : false;
        if (! $row || ! $active) {
            return response()->json(['error' => 'Token inválido, revogado ou empresa inativa.'], 401);
        }
        $ips = json_decode((string) ($row->allowed_ips ?? ''), true) ?: [];
        if ($ips && ! IpUtils::checkIp((string) $request->ip(), $ips)) {
            return response()->json(['error' => 'Este token não aceita chamadas deste IP ('.$request->ip().').'], 403);
        }
        if (! $row->last_used_at || now()->diffInMinutes($row->last_used_at, true) >= 1) {
            DB::table('api_tokens')->where('id', $row->id)->update(['last_used_at' => now()]);
        }
        $request->attributes->set('tenant_id', $row->tenant_id);
        $request->attributes->set('api_token_id', $row->id);

        return $next($request);
    }
}
