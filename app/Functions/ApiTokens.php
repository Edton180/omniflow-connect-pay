<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Tokens da API externa: api-tokens {action: list|create|revoke|update, tenant_id, name?, id?, allowed_ips?, allow_login?}.
 * Só administradores da empresa. O token aparece uma única vez, na criação. allowed_ips (IPs ou faixas
 * CIDR, até 20) restringe de onde o token é aceito; allow_login libera o login integrado (POST /login-link).
 */
class ApiTokens extends ServerFunction
{
    public function handle(Request $request, Viewer $viewer): array
    {
        $tenant = (string) ($request->input('tenant_id') ?: $viewer->primaryTenantId());
        if (! $viewer->isAdminOf($tenant)) {
            $this->fail('Só o administrador da empresa gerencia os tokens da API.', 403);
        }
        switch ((string) $request->input('action', 'list')) {
            case 'create':
                $name = trim((string) $request->input('name', ''));
                if ($name === '' || mb_strlen($name) > 100) {
                    $this->fail('Dê um nome ao token (até 100 caracteres), ex.: N8N.');
                }
                if (DB::table('api_tokens')->where('tenant_id', $tenant)->whereNull('revoked_at')->count() >= 20) {
                    $this->fail('Limite de 20 tokens ativos. Revogue os que não usa mais.');
                }
                $ips = $this->ips($request->input('allowed_ips'));
                $token = 'of_'.Str::random(40);
                DB::table('api_tokens')->insert([
                    'id' => (string) Str::uuid(),
                    'tenant_id' => $tenant,
                    'name' => $name,
                    'token_hash' => hash('sha256', $token),
                    'last_four' => substr($token, -4),
                    'created_by' => $viewer->id,
                    'allowed_ips' => $ips ? json_encode($ips) : null,
                    'allow_login' => (bool) $request->boolean('allow_login'),
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);

                return ['success' => true, 'token' => $token, 'tokens' => $this->list($tenant)];
            case 'update':
                $ips = $this->ips($request->input('allowed_ips'));
                DB::table('api_tokens')->where('tenant_id', $tenant)->where('id', (string) $request->input('id'))->whereNull('revoked_at')
                    ->update(['allowed_ips' => $ips ? json_encode($ips) : null, 'allow_login' => (bool) $request->boolean('allow_login'), 'updated_at' => now()]);

                return ['success' => true, 'tokens' => $this->list($tenant)];
            case 'revoke':
                DB::table('api_tokens')->where('tenant_id', $tenant)->where('id', (string) $request->input('id'))->update(['revoked_at' => now(), 'updated_at' => now()]);

                return ['success' => true, 'tokens' => $this->list($tenant)];
            default:
                return ['success' => true, 'tokens' => $this->list($tenant), 'base_url' => rtrim((string) config('app.url'), '/').'/api/v1'];
        }
    }

    private function list(string $tenant): array
    {
        return DB::table('api_tokens')->where('tenant_id', $tenant)->whereNull('revoked_at')->orderByDesc('created_at')
            ->get(['id', 'name', 'last_four', 'last_used_at', 'created_at', 'allowed_ips', 'allow_login'])
            ->map(fn ($t) => ['allowed_ips' => json_decode((string) $t->allowed_ips, true) ?: [], 'allow_login' => (bool) $t->allow_login] + (array) $t)->all();
    }

    /** IPs ou faixas (CIDR) separados por vírgula, espaço ou linha; inválido recusa. */
    private function ips(mixed $value): array
    {
        $list = is_array($value) ? $value : preg_split('/[\s,;]+/', (string) $value, -1, PREG_SPLIT_NO_EMPTY);
        $out = [];
        foreach ($list as $ip) {
            $ip = trim((string) $ip);
            [$addr, $bits] = array_pad(explode('/', $ip, 2), 2, null);
            $max = str_contains((string) $addr, ':') ? 128 : 32;
            if (! filter_var($addr, FILTER_VALIDATE_IP) || ($bits !== null && (! ctype_digit($bits) || (int) $bits > $max))) {
                $this->fail("IP inválido: {$ip}. Use um IP (ex.: 200.150.10.5) ou uma faixa (ex.: 200.150.10.0/24).");
            }
            $out[] = $ip;
        }
        if (count($out) > 20) {
            $this->fail('Até 20 IPs ou faixas por token.');
        }

        return array_values(array_unique($out));
    }
}
