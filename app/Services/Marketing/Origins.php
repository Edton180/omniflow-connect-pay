<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Marketing;

use App\Data\Store;
use Illuminate\Support\Facades\DB;

/**
 * Origem do atendimento, do contato e do card: de qual anúncio ou campanha o cliente veio.
 *
 *  - anúncio clique para WhatsApp (Facebook/Instagram): "referral" da mensagem (type ad)
 *  - link com parâmetros UTM no site, pelo chat do site (utm_source, utm_campaign, gclid...) (type utm)
 *  - escolhida à mão no card do CRM (type manual)
 *
 * Atendimento novo sem origem própria herda a do atendimento do mesmo contato em andamento ou
 * encerrado há até 30 dias. O contato guarda a primeira origem; o card, a do atendimento dos
 * últimos 30 dias do contato quando é criado.
 */
final class Origins
{
    public const INHERIT_DAYS = 30;

    private const FIELDS = ['type', 'platform', 'source', 'medium', 'campaign', 'adset', 'ad', 'ad_id', 'url', 'ctwa_clid', 'gclid', 'fbclid', 'at'];

    /** Anúncio clique para WhatsApp (formato de AdReferral). */
    public static function fromReferral(array $ref): ?array
    {
        if (empty($ref['source_id']) && empty($ref['ctwa_clid'])) {
            return null;
        }
        $url = (string) ($ref['source_url'] ?? '');

        return self::clean([
            'type' => 'ad',
            'platform' => 'meta',
            'source' => str_contains($url, 'instagram') ? 'instagram' : 'facebook',
            'ad' => $ref['headline'] ?? null,
            'ad_id' => $ref['source_id'] ?? null,
            'url' => $url ?: null,
            'ctwa_clid' => $ref['ctwa_clid'] ?? null,
        ]);
    }

    /** Parâmetros UTM (e gclid/fbclid) da página onde o visitante abriu o chat do site. */
    public static function fromUtm(array $utm): ?array
    {
        $get = fn (string $k) => isset($utm[$k]) && is_scalar($utm[$k]) ? trim((string) $utm[$k]) : '';
        $source = mb_strtolower($get('utm_source'));
        if ($source === '' && $get('gclid') === '' && $get('fbclid') === '' && $get('utm_campaign') === '') {
            return null;
        }
        $platform = match (true) {
            $get('gclid') !== '' || in_array($source, ['google', 'googleads', 'google_ads', 'adwords', 'youtube'], true) => 'google',
            $get('fbclid') !== '' || in_array($source, ['facebook', 'fb', 'instagram', 'ig', 'meta'], true) => 'meta',
            default => $source ?: 'site',
        };
        $url = filter_var($get('page_url'), FILTER_VALIDATE_URL) ?: null;

        return self::clean([
            'type' => 'utm',
            'platform' => $platform,
            'source' => $source ?: null,
            'medium' => $get('utm_medium') ?: null,
            'campaign' => $get('utm_campaign') ?: null,
            'adset' => $get('utm_term') ?: null,
            'ad' => $get('utm_content') ?: null,
            'url' => $url,
            'gclid' => $get('gclid') ?: null,
            'fbclid' => $get('fbclid') ?: null,
        ]);
    }

    /** Origem trazida pela própria mensagem (anúncio ou UTM do chat do site). */
    public static function fromPayload(array $payload): ?array
    {
        if (! empty($payload['referral']) && is_array($payload['referral'])) {
            return self::fromReferral($payload['referral']);
        }

        return ! empty($payload['utm']) && is_array($payload['utm']) ? self::fromUtm($payload['utm']) : null;
    }

    /** Origem herdada: atendimento do contato em andamento ou encerrado há até 30 dias. */
    public static function inherited(string $tenantId, ?string $contactId, ?string $exceptTicket = null): ?array
    {
        if (! $contactId) {
            return null;
        }
        $row = DB::table('tickets')->where('tenant_id', $tenantId)->where('contact_id', $contactId)->whereNotNull('origin')
            ->when($exceptTicket, fn ($q) => $q->where('id', '!=', $exceptTicket))
            ->where(fn ($q) => $q->where('status', '!=', 'closed')->orWhere('closed_at', '>=', now()->subDays(self::INHERIT_DAYS)))
            ->orderByDesc('created_at')->first(['id', 'origin']);
        $origin = $row ? json_decode((string) $row->origin, true) : null;
        if (! is_array($origin)) {
            return null;
        }

        return ['inherited' => true, 'from_ticket' => $origin['from_ticket'] ?? $row->id] + $origin;
    }

    /** Origem do atendimento que vai ser aberto. */
    public static function forNewTicket(string $tenantId, ?string $contactId, array $payload): ?array
    {
        return self::fromPayload($payload) ?? self::inherited($tenantId, $contactId);
    }

    /** O contato guarda a primeira origem que tiver. */
    public static function rememberOnContact(?string $contactId, ?array $origin): void
    {
        if (! $contactId || ! $origin) {
            return;
        }
        DB::table('contacts')->where('id', $contactId)->whereNull('origin')->update(['origin' => json_encode(array_diff_key($origin, ['inherited' => 1, 'from_ticket' => 1]))]);
    }

    /** Card novo com contato: a origem do atendimento mais recente do contato nos últimos 30 dias. */
    public static function forLead(array $lead): void
    {
        if (! empty($lead['origin']) || empty($lead['contact_id']) || empty($lead['id'])) {
            return;
        }
        $row = DB::table('tickets')->where('contact_id', $lead['contact_id'])->whereNotNull('origin')
            ->where('created_at', '>=', now()->subDays(self::INHERIT_DAYS))->orderByDesc('created_at')->first(['id', 'origin']);
        $origin = $row ? json_decode((string) $row->origin, true) : null;
        if (is_array($origin)) {
            DB::table('crm_leads')->where('id', $lead['id'])->whereNull('origin')
                ->update(['origin' => json_encode(['from_ticket' => $origin['from_ticket'] ?? $row->id] + array_diff_key($origin, ['inherited' => 1]))]);
        }
    }

    /** Origem escolhida à mão no card (vazio remove). */
    public static function manual(array $data): ?array
    {
        $o = self::clean([
            'type' => 'manual',
            'platform' => $data['platform'] ?? null,
            'campaign' => $data['campaign'] ?? null,
            'adset' => $data['adset'] ?? null,
            'ad' => $data['ad'] ?? null,
        ]);

        return isset($o['platform']) || isset($o['campaign']) || isset($o['ad']) ? $o : null;
    }

    /**
     * Origem gravada pela tela do card: a mesma de antes fica como está (anúncio, UTM); qualquer outra
     * vira origem manual limpa; vazio remove.
     */
    public static function fromUser(mixed $value, mixed $old): ?array
    {
        $decode = fn ($v) => is_string($v) ? json_decode($v, true) : $v;
        $value = $decode($value);
        if (! is_array($value) || $value === []) {
            return null;
        }
        $old = $decode($old);
        if (is_array($old) && $old == $value) {
            return $old;
        }

        return self::manual($value);
    }

    /** Chave do relatório: plataforma › campanha › anúncio. */
    public static function key(array $origin): string
    {
        return implode('|', [$origin['platform'] ?? '', $origin['campaign'] ?? '', $origin['ad_id'] ?? $origin['ad'] ?? '']);
    }

    private static function clean(array $o): array
    {
        $out = [];
        foreach (self::FIELDS as $k) {
            $v = $o[$k] ?? null;
            if (is_scalar($v) && trim((string) $v) !== '') {
                $out[$k] = mb_substr(trim((string) $v), 0, $k === 'url' ? 500 : 150);
            }
        }
        $out['at'] ??= now()->toIso8601String();

        return $out;
    }
}
