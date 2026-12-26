<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Marketing;

use App\Data\Schema;
use App\Services\Channels\Drivers\WabaDriver;
use Carbon\CarbonImmutable;
use Illuminate\Http\Client\RequestException;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use RuntimeException;
use Throwable;

/**
 * Contas de anúncio da empresa e o investimento diário por anúncio.
 *
 *  - Meta Ads: token de acesso (usuário do sistema do Gerenciador de Negócios com ads_read) e a
 *    conta act_…; insights por anúncio e por dia na Graph API.
 *  - Google Ads: token de desenvolvedor, OAuth (client id/secret + refresh token) e o ID do
 *    cliente; custo por anúncio e por dia pela consulta GAQL (searchStream).
 *
 * Os tokens ficam criptografados e nunca voltam para a tela.
 */
final class AdAccounts
{
    public const PLATFORMS = ['meta', 'google'];

    /** Dias trazidos em cada sincronização (a plataforma ainda ajusta os últimos dias). */
    public const SYNC_DAYS = 30;

    public const MAX = 20;

    public static function list(string $tenantId): array
    {
        return DB::table('ad_accounts')->where('tenant_id', $tenantId)->orderBy('platform')->orderBy('name')
            ->get(['id', 'platform', 'name', 'external_id', 'currency', 'status', 'last_error', 'synced_at', 'created_at'])
            ->map(fn ($r) => (array) $r)->all();
    }

    /** Conecta (ou atualiza) uma conta, confere as credenciais e traz os últimos 30 dias. */
    public function save(string $tenantId, array $data): array
    {
        $platform = (string) ($data['platform'] ?? '');
        if (! in_array($platform, self::PLATFORMS, true)) {
            throw new RuntimeException('Escolha Meta Ads ou Google Ads.');
        }
        [$externalId, $credentials] = $platform === 'meta' ? self::metaInput($data) : self::googleInput($data);
        $existing = DB::table('ad_accounts')->where(['tenant_id' => $tenantId, 'platform' => $platform, 'external_id' => $externalId])->first();
        if (! $existing && DB::table('ad_accounts')->where('tenant_id', $tenantId)->count() >= self::MAX) {
            throw new RuntimeException('Limite de '.self::MAX.' contas de anúncio por empresa.');
        }
        if ($existing) {
            // campos em branco mantêm o que já estava salvo
            $credentials = array_replace(self::secrets($existing), array_filter($credentials, fn ($v) => $v !== ''));
        }
        foreach ($credentials as $k => $v) {
            if ($v === '' && ! ($platform === 'google' && $k === 'login_customer_id')) {
                throw new RuntimeException('Preencha todos os campos da conexão.');
            }
        }
        $account = ['id' => $existing->id ?? Schema::newId(), 'tenant_id' => $tenantId, 'platform' => $platform, 'external_id' => $externalId];
        try {
            $info = $platform === 'meta' ? $this->metaAccount($externalId, $credentials) : ['name' => null, 'currency' => null];
        } catch (RequestException $e) {
            throw new RuntimeException(self::message($e));
        }
        $row = [
            'name' => mb_substr(trim((string) ($data['name'] ?? '')) ?: ($info['name'] ?? '') ?: ($platform === 'meta' ? 'Meta Ads' : 'Google Ads')." $externalId", 0, 120),
            'currency' => $info['currency'] ?? ($existing->currency ?? null),
            'credentials' => Crypt::encryptString(json_encode($credentials)),
            'status' => 'active',
            'last_error' => null,
            'updated_at' => now(),
        ];
        if ($existing) {
            DB::table('ad_accounts')->where('id', $existing->id)->update($row);
        } else {
            DB::table('ad_accounts')->insert($account + $row + ['created_at' => now()]);
        }
        $this->sync(DB::table('ad_accounts')->where('id', $account['id'])->first());

        return (array) DB::table('ad_accounts')->where('id', $account['id'])->first(['id', 'platform', 'name', 'external_id', 'currency', 'status', 'last_error', 'synced_at']);
    }

    public static function remove(string $tenantId, string $id): void
    {
        DB::table('ad_accounts')->where('tenant_id', $tenantId)->where('id', $id)->delete();
    }

    /** Traz o investimento dos últimos dias. Erro fica na conta (status error) para a tela mostrar. */
    public function sync(object $account): bool
    {
        $until = CarbonImmutable::now('UTC')->startOfDay();
        $since = $until->subDays(self::SYNC_DAYS - 1);
        try {
            $creds = self::secrets($account);
            $rows = $account->platform === 'meta'
                ? $this->metaInsights($account->external_id, $creds, $since, $until)
                : $this->googleCosts($account, $creds, $since, $until);
            DB::transaction(function () use ($account, $rows, $since) {
                DB::table('ad_spend')->where('account_id', $account->id)->where('date', '>=', $since->format('Y-m-d'))->delete();
                foreach (array_chunk($rows, 500) as $chunk) {
                    DB::table('ad_spend')->insert(array_map(fn ($r) => $r + [
                        'id' => Schema::newId(), 'tenant_id' => $account->tenant_id, 'account_id' => $account->id, 'platform' => $account->platform,
                    ], $chunk));
                }
            });
            DB::table('ad_accounts')->where('id', $account->id)->update(['status' => 'active', 'last_error' => null, 'synced_at' => now()]);

            return true;
        } catch (Throwable $e) {
            DB::table('ad_accounts')->where('id', $account->id)->update(['status' => 'error', 'last_error' => mb_substr(self::message($e), 0, 500), 'updated_at' => now()]);

            return false;
        }
    }

    // ------------------------------------------------------------------ Meta Ads

    private static function metaInput(array $data): array
    {
        $id = preg_replace('/\D+/', '', (string) ($data['external_id'] ?? ''));
        if ($id === '') {
            throw new RuntimeException('Informe o ID da conta de anúncios (act_…).');
        }

        return ['act_'.$id, ['access_token' => trim((string) ($data['access_token'] ?? ''))]];
    }

    private function metaAccount(string $act, array $creds): array
    {
        $r = Http::timeout(20)->get(WabaDriver::graph()."/$act", ['fields' => 'name,currency', 'access_token' => $creds['access_token']]);
        $r->throw();

        return ['name' => $r->json('name'), 'currency' => $r->json('currency')];
    }

    private function metaInsights(string $act, array $creds, CarbonImmutable $since, CarbonImmutable $until): array
    {
        $url = WabaDriver::graph()."/$act/insights";
        $query = [
            'level' => 'ad', 'time_increment' => 1, 'limit' => 500, 'access_token' => $creds['access_token'],
            'fields' => 'campaign_id,campaign_name,adset_id,adset_name,ad_id,ad_name,spend,impressions,clicks',
            'time_range' => json_encode(['since' => $since->format('Y-m-d'), 'until' => $until->format('Y-m-d')]),
        ];
        $rows = [];
        for ($page = 0; $url && $page < 100; $page++) {
            $r = Http::timeout(30)->get($url, $query);
            $r->throw();
            foreach ((array) $r->json('data') as $d) {
                if (empty($d['ad_id']) || empty($d['date_start'])) {
                    continue;
                }
                $rows[] = [
                    'date' => $d['date_start'], 'campaign_id' => $d['campaign_id'] ?? null, 'campaign' => self::cut($d['campaign_name'] ?? null),
                    'adset_id' => $d['adset_id'] ?? null, 'adset' => self::cut($d['adset_name'] ?? null), 'ad_id' => (string) $d['ad_id'], 'ad' => self::cut($d['ad_name'] ?? null),
                    'spend' => round((float) ($d['spend'] ?? 0), 2), 'impressions' => (int) ($d['impressions'] ?? 0), 'clicks' => (int) ($d['clicks'] ?? 0),
                ];
            }
            $url = $r->json('paging.next');
            $query = []; // o "next" já traz todos os parâmetros
        }

        return $rows;
    }

    // ------------------------------------------------------------------ Google Ads

    private static function googleInput(array $data): array
    {
        $id = preg_replace('/\D+/', '', (string) ($data['external_id'] ?? ''));
        if (strlen($id) !== 10) {
            throw new RuntimeException('Informe o ID do cliente do Google Ads (10 dígitos, ex.: 123-456-7890).');
        }

        return [$id, [
            'developer_token' => trim((string) ($data['developer_token'] ?? '')),
            'client_id' => trim((string) ($data['client_id'] ?? '')),
            'client_secret' => trim((string) ($data['client_secret'] ?? '')),
            'refresh_token' => trim((string) ($data['refresh_token'] ?? '')),
            'login_customer_id' => preg_replace('/\D+/', '', (string) ($data['login_customer_id'] ?? '')),
        ]];
    }

    private function googleCosts(object $account, array $creds, CarbonImmutable $since, CarbonImmutable $until): array
    {
        $token = Http::asForm()->timeout(20)->post('https://oauth2.googleapis.com/token', [
            'grant_type' => 'refresh_token', 'client_id' => $creds['client_id'], 'client_secret' => $creds['client_secret'], 'refresh_token' => $creds['refresh_token'],
        ])->throw()->json('access_token');
        $headers = ['developer-token' => $creds['developer_token']] + ($creds['login_customer_id'] ? ['login-customer-id' => $creds['login_customer_id']] : []);
        $base = 'https://googleads.googleapis.com/'.config('services.google_ads.version', 'v26')."/customers/{$account->external_id}";
        if (! $account->currency) {
            $cur = Http::withToken($token)->withHeaders($headers)->timeout(20)->post("$base/googleAds:search", ['query' => 'SELECT customer.currency_code, customer.descriptive_name FROM customer'])->throw();
            DB::table('ad_accounts')->where('id', $account->id)->update(['currency' => $cur->json('results.0.customer.currencyCode')]);
        }
        $query = 'SELECT segments.date, campaign.id, campaign.name, ad_group.id, ad_group.name, ad_group_ad.ad.id, ad_group_ad.ad.name, '
            .'metrics.cost_micros, metrics.impressions, metrics.clicks FROM ad_group_ad '
            ."WHERE segments.date BETWEEN '{$since->format('Y-m-d')}' AND '{$until->format('Y-m-d')}' AND metrics.impressions > 0";
        $r = Http::withToken($token)->withHeaders($headers)->timeout(60)->post("$base/googleAds:searchStream", ['query' => $query])->throw();
        $rows = [];
        foreach ((array) $r->json() as $batch) {
            foreach ((array) ($batch['results'] ?? []) as $x) {
                $adId = (string) ($x['adGroupAd']['ad']['id'] ?? '');
                if ($adId === '' || empty($x['segments']['date'])) {
                    continue;
                }
                $rows[] = [
                    'date' => $x['segments']['date'], 'campaign_id' => (string) ($x['campaign']['id'] ?? '') ?: null, 'campaign' => self::cut($x['campaign']['name'] ?? null),
                    'adset_id' => (string) ($x['adGroup']['id'] ?? '') ?: null, 'adset' => self::cut($x['adGroup']['name'] ?? null), 'ad_id' => $adId,
                    'ad' => self::cut($x['adGroupAd']['ad']['name'] ?? null),
                    'spend' => round(((int) ($x['metrics']['costMicros'] ?? 0)) / 1_000_000, 2),
                    'impressions' => (int) ($x['metrics']['impressions'] ?? 0), 'clicks' => (int) ($x['metrics']['clicks'] ?? 0),
                ];
            }
        }

        return $rows;
    }

    // ------------------------------------------------------------------ apoio

    private static function secrets(object $account): array
    {
        return (array) json_decode(Crypt::decryptString($account->credentials), true);
    }

    private static function cut(?string $v): ?string
    {
        return $v === null || $v === '' ? null : mb_substr($v, 0, 190);
    }

    /** Mensagem de erro da plataforma, sem expor o token. */
    private static function message(Throwable $e): string
    {
        if ($e instanceof RequestException) {
            $j = $e->response->json();
            $msg = $j['error']['message'] ?? $j['error_description'] ?? $j[0]['error']['message'] ?? null;

            return 'A plataforma recusou: '.($msg ?: 'HTTP '.$e->response->status());
        }

        return $e->getMessage();
    }
}
