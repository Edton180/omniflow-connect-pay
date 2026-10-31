<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Schema;
use App\Data\Viewer;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

/**
 * Google Agenda do usuário (credenciais OAuth salvas em Agenda › Integração):
 * get_auth_url, exchange_code, sync_events (importa o mês atual e o próximo) e
 * disconnect. O refresh token fica criptografado com a APP_KEY.
 */
class GoogleCalendarSync extends ServerFunction
{
    public function handle(Request $request, Viewer $viewer): array
    {
        $integration = DB::table('calendar_integrations')->where('user_id', $viewer->id)->first();
        if (! $integration) {
            $this->fail('Salve primeiro o Client ID e o Client Secret do Google em Agenda › Integração.');
        }
        $clientId = (string) $integration->calendar_id;
        $sync = json_decode((string) $integration->sync_token, true) ?: [];
        $secret = (string) ($sync['client_secret'] ?? '');
        if ($clientId === '' || $secret === '') {
            $this->fail('Credenciais OAuth do Google incompletas. Configure novamente.');
        }
        $redirect = (string) ($request->input('redirect_uri') ?: url('/calendar'));

        switch ((string) $request->input('action')) {
            case 'get_auth_url':
                return ['success' => true, 'auth_url' => 'https://accounts.google.com/o/oauth2/v2/auth?'.http_build_query([
                    'client_id' => $clientId, 'redirect_uri' => $redirect, 'response_type' => 'code',
                    'scope' => 'https://www.googleapis.com/auth/calendar', 'access_type' => 'offline', 'prompt' => 'consent',
                ])];

            case 'exchange_code':
                $tokens = $this->token(['code' => (string) $request->input('code'), 'client_id' => $clientId, 'client_secret' => $secret, 'redirect_uri' => $redirect, 'grant_type' => 'authorization_code']);
                if (empty($tokens['refresh_token'])) {
                    $this->fail('O Google não devolveu o token de acesso contínuo. Remova o acesso do app na sua conta Google e conecte de novo.');
                }
                DB::table('calendar_integrations')->where('id', $integration->id)->update([
                    'google_refresh_token_encrypted' => Crypt::encryptString($tokens['refresh_token']),
                    'sync_enabled' => true,
                ]);

                return ['success' => true, 'message' => 'Google Agenda conectada!'];

            case 'sync_events':
                $refresh = $this->refreshToken($integration->google_refresh_token_encrypted);
                if (! $refresh) {
                    $this->fail('Conecte a Google Agenda novamente.', 200);
                }
                $tokens = $this->token(['refresh_token' => $refresh, 'client_id' => $clientId, 'client_secret' => $secret, 'grant_type' => 'refresh_token']);
                $res = Http::timeout(30)->withToken($tokens['access_token'])->get('https://www.googleapis.com/calendar/v3/calendars/primary/events', [
                    'timeMin' => now()->startOfMonth()->toIso8601String(),
                    'timeMax' => now()->addMonthNoOverflow()->endOfMonth()->toIso8601String(),
                    'maxResults' => 250, 'singleEvents' => 'true', 'orderBy' => 'startTime',
                ]);
                if ($res->failed()) {
                    $this->fail('Google Agenda: '.($res->json('error.message') ?? 'falha ao buscar eventos'));
                }
                $tenant = $request->input('tenant_id') && $viewer->canAccessTenant($request->input('tenant_id')) ? $request->input('tenant_id') : ($integration->tenant_id ?? $viewer->primaryTenantId());
                $synced = 0;
                foreach ((array) $res->json('items', []) as $e) {
                    $start = $e['start']['dateTime'] ?? (isset($e['start']['date']) ? $e['start']['date'].'T00:00:00' : null);
                    if (! $start) {
                        continue;
                    }
                    $values = [
                        'tenant_id' => $tenant, 'user_id' => $viewer->id, 'title' => mb_substr($e['summary'] ?? 'Sem título', 0, 250),
                        'description' => $e['description'] ?? null,
                        'start_time' => \Carbon\Carbon::parse($start)->utc()->format('Y-m-d H:i:s'),
                        'end_time' => \Carbon\Carbon::parse($e['end']['dateTime'] ?? $e['end']['date'] ?? $start)->utc()->format('Y-m-d H:i:s'),
                        'location' => $e['location'] ?? null,
                        'status' => ($e['status'] ?? '') === 'cancelled' ? 'cancelled' : 'scheduled',
                        'updated_at' => now()->utc()->format('Y-m-d H:i:s'),
                    ];
                    $existing = DB::table('appointments')->where('google_event_id', $e['id'])->where('user_id', $viewer->id)->value('id');
                    $existing
                        ? DB::table('appointments')->where('id', $existing)->update($values)
                        : DB::table('appointments')->insert($values + ['id' => Schema::newId(), 'google_event_id' => $e['id'], 'created_at' => now()->utc()->format('Y-m-d H:i:s')]);
                    $synced++;
                }

                return ['success' => true, 'synced' => $synced, 'total' => count((array) $res->json('items', []))];

            case 'disconnect':
                DB::table('calendar_integrations')->where('id', $integration->id)->update(['google_refresh_token_encrypted' => null, 'sync_enabled' => false]);

                return ['success' => true];
        }
        $this->fail('Ação inválida.');
    }

    private function refreshToken(?string $stored): ?string
    {
        if (! $stored) {
            return null;
        }
        try {
            return Crypt::decryptString($stored);
        } catch (\Throwable) {
            return $stored; // salvo antes da criptografia
        }
    }

    private function token(array $params): array
    {
        try {
            $res = Http::asForm()->timeout(20)->post('https://oauth2.googleapis.com/token', $params);
        } catch (\Throwable $e) {
            $this->fail('Não foi possível falar com o Google: '.$e->getMessage());
        }
        if ($res->failed() || $res->json('error')) {
            $this->fail('Google: '.($res->json('error_description') ?? $res->json('error') ?? 'falha na autorização'));
        }

        return $res->json();
    }
}
