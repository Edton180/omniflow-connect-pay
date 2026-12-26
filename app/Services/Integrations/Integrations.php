<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Integrations;

use App\Data\Schema;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

/**
 * Integrações da fase 10a:
 *  - Ações personalizadas: o botão (na conversa) ou item de menu abre o sistema do cliente com
 *    `omniflow_token`, um JWT HS256 assinado com o segredo da empresa, válido por 5 minutos, com a
 *    empresa, o usuário, o atendimento e o contato. O sistema do cliente confere a assinatura.
 *  - Login integrado: o sistema do parceiro pede um link de uso único (2 minutos) pela API e manda a
 *    pessoa para ele; ela entra no Omniflow sem digitar senha.
 */
final class Integrations
{
    public const TOKEN_TTL = 300;

    public const LOGIN_TTL = 120;

    public const MAX_ACTIONS = 30;

    /** Segredo das ações da empresa (criado na primeira vez). */
    public static function secret(string $tenantId, bool $rotate = false): string
    {
        $secret = $rotate ? null : DB::table('tenants')->where('id', $tenantId)->value('actions_secret');
        if (! $secret) {
            $secret = Str::random(48);
            DB::table('tenants')->where('id', $tenantId)->update(['actions_secret' => $secret]);
        }

        return $secret;
    }

    public static function jwt(array $claims, string $secret): string
    {
        $b64 = fn (string $s) => rtrim(strtr(base64_encode($s), '+/', '-_'), '=');
        $head = $b64(json_encode(['alg' => 'HS256', 'typ' => 'JWT']));
        $body = $b64(json_encode($claims, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));

        return "$head.$body.".$b64(hash_hmac('sha256', "$head.$body", $secret, true));
    }

    /** Endereço da ação com o token assinado. */
    public static function actionUrl(object $action, object $user, ?string $ticketId): string
    {
        $ticket = $ticketId ? DB::table('tickets')->where('id', $ticketId)->where('tenant_id', $action->tenant_id)->first(['id', 'contact_id', 'queue_id', 'channel_id', 'status']) : null;
        $contact = $ticket?->contact_id ? DB::table('contacts')->where('id', $ticket->contact_id)->first(['id', 'name', 'phone', 'email']) : null;
        $now = time();
        $token = self::jwt([
            'iss' => 'omniflow',
            'aud' => $action->id,
            'iat' => $now,
            'exp' => $now + self::TOKEN_TTL,
            'tenant_id' => $action->tenant_id,
            'user' => ['id' => $user->id, 'name' => $user->name ?? null, 'email' => $user->email ?? null],
            'ticket' => $ticket ? (array) $ticket : null,
            'contact' => $contact ? (array) $contact : null,
        ], self::secret($action->tenant_id));

        return $action->url.(str_contains($action->url, '?') ? '&' : '?').'omniflow_token='.$token;
    }

    /** Cria o link de login de uso único para uma pessoa da empresa. */
    public static function loginLink(string $tenantId, string $email, ?string $redirect): array
    {
        $user = DB::table('users')->where('email', mb_strtolower(trim($email)))->first(['id', 'is_active']);
        $inTenant = $user && (DB::table('profiles')->where('id', $user->id)->where('tenant_id', $tenantId)->exists()
            || DB::table('user_roles')->where('user_id', $user->id)->where('tenant_id', $tenantId)->exists());
        if (! $inTenant || ! $user->is_active) {
            throw new RuntimeException('Nenhuma pessoa ativa da empresa com este e-mail.');
        }
        if (DB::table('user_roles')->where('user_id', $user->id)->where('role', 'super_admin')->exists()
            || DB::table('users')->where('id', $user->id)->whereNotNull('two_factor_confirmed_at')->exists()) {
            throw new RuntimeException('Quem usa verificação em duas etapas entra com senha e código, não por link.');
        }
        $redirect = is_string($redirect) && preg_match('#^/[A-Za-z0-9/_\-?=&.%]*$#', $redirect) && ! str_starts_with($redirect, '//') ? $redirect : null;
        $token = Str::random(48);
        DB::table('login_links')->insert([
            'id' => Schema::newId(), 'tenant_id' => $tenantId, 'user_id' => $user->id, 'token_hash' => hash('sha256', $token),
            'redirect' => $redirect, 'expires_at' => now()->addSeconds(self::LOGIN_TTL), 'created_at' => now(),
        ]);
        DB::table('login_links')->where('expires_at', '<', now()->subDay())->delete();

        return ['url' => rtrim((string) config('app.url'), '/').'/entrar/link/'.$token, 'expires_at' => now()->addSeconds(self::LOGIN_TTL)->toIso8601String()];
    }

    /** Usa o link (uma vez só). Devolve o usuário e para onde ir. */
    public static function consumeLogin(string $token): ?array
    {
        $hash = hash('sha256', $token);

        return DB::transaction(function () use ($hash) {
            $link = DB::table('login_links')->where('token_hash', $hash)->lockForUpdate()->first();
            if (! $link || $link->used_at || now()->greaterThan($link->expires_at)) {
                return null;
            }
            DB::table('login_links')->where('id', $link->id)->update(['used_at' => now()]);

            return ['user_id' => $link->user_id, 'tenant_id' => $link->tenant_id, 'redirect' => $link->redirect ?: '/dashboard'];
        });
    }
}
