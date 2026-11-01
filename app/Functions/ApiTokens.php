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
 * Tokens da API externa: api-tokens {action: list|create|revoke, tenant_id, name?, id?}.
 * Só administradores da empresa. O token aparece uma única vez, na criação.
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
                $token = 'of_'.Str::random(40);
                DB::table('api_tokens')->insert([
                    'id' => (string) Str::uuid(),
                    'tenant_id' => $tenant,
                    'name' => $name,
                    'token_hash' => hash('sha256', $token),
                    'last_four' => substr($token, -4),
                    'created_by' => $viewer->id,
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);

                return ['success' => true, 'token' => $token, 'tokens' => $this->list($tenant)];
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
            ->get(['id', 'name', 'last_four', 'last_used_at', 'created_at'])->all();
    }
}
