<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Channels;

use App\Data\Schema;
use App\Data\Store;
use App\Services\Channels\Drivers\WabaDriver;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Throwable;

/**
 * Custos do WhatsApp oficial (Cloud API).
 *
 * A Meta cobra por mensagem e informa a categoria e se foi cobrada no status de cada envio
 * (pricing.billable/category). Desde 01/10/2026 as respostas dentro da janela de 24 h
 * (categoria "service") também são cobradas depois de 1.000 por número no mês. Aqui cada
 * mensagem é contada uma vez, o custo do mês é estimado com a tabela de preços do número
 * (editável) e o custo real é buscado na Meta (pricing_analytics). Os administradores da
 * empresa recebem aviso ao chegar em 80% e 100% da franquia e do limite de gastos.
 */
class MetaCosts
{
    /** Preços padrão por mensagem (USD, Brasil). Ajustáveis por número na tela de custos. */
    public const DEFAULT_PRICES = [
        'marketing' => 0.0625,
        'utility' => 0.0068,
        'authentication' => 0.0068,
        'service' => 0.0068,
    ];

    public const CATEGORY_LABELS = [
        'marketing' => 'Marketing',
        'utility' => 'Utilidade',
        'authentication' => 'Autenticação',
        'authentication_international' => 'Autenticação internacional',
        'service' => 'Atendimento (janela 24 h)',
        'referral_conversion' => 'Anúncio clique para WhatsApp (grátis 72 h)',
        'free_entry_point' => 'Entrada gratuita',
    ];

    public const WABA_TYPES = ['waba', 'whatsapp'];

    public function __construct(private readonly WabaDriver $waba) {}

    public static function isWaba(?array $channel): bool
    {
        return $channel !== null && in_array($channel['type'] ?? null, self::WABA_TYPES, true);
    }

    public static function period(?string $period = null): string
    {
        return $period && preg_match('/^\d{4}-\d{2}$/', $period) ? $period : now()->utc()->format('Y-m');
    }

    /** @return array{0: Carbon, 1: Carbon} início e fim (exclusivo) do mês em UTC */
    private static function range(string $period): array
    {
        $start = Carbon::createFromFormat('Y-m-d H:i:s', $period.'-01 00:00:00', 'UTC');

        return [$start, $start->copy()->addMonth()];
    }

    // ------------------------------------------------------------- registro

    /**
     * Guarda a cobrança de uma mensagem. Os status (enviado, entregue, lido) repetem o
     * mesmo pricing: só o primeiro conta. Retorna true quando a mensagem foi contada agora.
     */
    public function record(array $channel, string $externalId, array $pricing): bool
    {
        if ($externalId === '' || ! self::isWaba($channel)) {
            return false;
        }
        $category = strtolower((string) ($pricing['category'] ?? 'unknown')) ?: 'unknown';
        $inserted = DB::table('waba_message_costs')->insertOrIgnore([
            'id' => Schema::newId(),
            'tenant_id' => $channel['tenant_id'],
            'channel_id' => $channel['id'],
            'external_message_id' => $externalId,
            'category' => mb_substr($category, 0, 40),
            'billable' => ! array_key_exists('billable', $pricing) || (bool) $pricing['billable'],
            'pricing_type' => isset($pricing['type']) ? mb_substr((string) $pricing['type'], 0, 40) : null,
            'pricing_model' => isset($pricing['pricing_model']) ? mb_substr((string) $pricing['pricing_model'], 0, 20) : null,
            'created_at' => now()->utc()->format('Y-m-d H:i:s.u'),
        ]);
        if ($inserted > 0) {
            try {
                $this->checkAlerts($channel);
            } catch (Throwable $e) {
                Log::warning('Custos WhatsApp: falha ao conferir avisos', ['channel_id' => $channel['id'], 'error' => $e->getMessage()]);
            }
        }

        return $inserted > 0;
    }

    // ------------------------------------------------------------- configurações

    public function settings(array $channel): array
    {
        $row = DB::table('waba_cost_settings')->where('channel_id', $channel['id'])->first();
        $prices = self::DEFAULT_PRICES;
        if ($row && $row->prices) {
            foreach ((array) json_decode((string) $row->prices, true) as $k => $v) {
                if (is_numeric($v)) {
                    $prices[(string) $k] = max(0.0, (float) $v);
                }
            }
        }

        return [
            'currency' => $row->currency ?? 'USD',
            'prices' => $prices,
            'monthly_budget' => $row && $row->monthly_budget !== null ? (float) $row->monthly_budget : null,
            'free_service_limit' => $row ? (int) $row->free_service_limit : 1000,
            'block_on_budget' => $row ? (bool) $row->block_on_budget : false,
            'alerts' => $row && $row->alerts ? (array) json_decode((string) $row->alerts, true) : [],
            'analytics' => $row && $row->analytics ? (array) json_decode((string) $row->analytics, true) : null,
            'analytics_at' => $row->analytics_at ?? null,
        ];
    }

    public function saveSettings(array $channel, array $data): array
    {
        $values = [];
        if (array_key_exists('currency', $data)) {
            $cur = strtoupper(preg_replace('/[^A-Za-z]/', '', (string) $data['currency']));
            $values['currency'] = strlen($cur) === 3 ? $cur : 'USD';
        }
        if (array_key_exists('prices', $data)) {
            $prices = [];
            foreach ((array) $data['prices'] as $k => $v) {
                if (is_numeric($v) && preg_match('/^[a-z_]{3,40}$/', (string) $k)) {
                    $prices[(string) $k] = round(max(0.0, (float) $v), 6);
                }
            }
            $values['prices'] = json_encode($prices);
        }
        if (array_key_exists('monthly_budget', $data)) {
            $b = $data['monthly_budget'];
            $values['monthly_budget'] = is_numeric($b) && (float) $b > 0 ? round((float) $b, 2) : null;
        }
        if (array_key_exists('free_service_limit', $data)) {
            $values['free_service_limit'] = max(0, min(1_000_000, (int) $data['free_service_limit']));
        }
        if (array_key_exists('block_on_budget', $data)) {
            $values['block_on_budget'] = (bool) $data['block_on_budget'];
        }
        $this->upsert($channel, $values);

        return $this->settings($channel);
    }

    private function upsert(array $channel, array $values): void
    {
        $now = now()->utc()->format('Y-m-d H:i:s.u');
        $exists = DB::table('waba_cost_settings')->where('channel_id', $channel['id'])->exists();
        if ($exists) {
            if ($values) {
                DB::table('waba_cost_settings')->where('channel_id', $channel['id'])->update($values + ['updated_at' => $now]);
            }

            return;
        }
        DB::table('waba_cost_settings')->insert($values + [
            'id' => Schema::newId(),
            'tenant_id' => $channel['tenant_id'],
            'channel_id' => $channel['id'],
            'created_at' => $now,
            'updated_at' => $now,
        ]);
    }

    // ------------------------------------------------------------- resumo do mês

    public function summary(array $channel, ?string $period = null): array
    {
        $period = self::period($period);
        [$start, $end] = self::range($period);
        $settings = $this->settings($channel);

        $rows = DB::table('waba_message_costs')
            ->where('channel_id', $channel['id'])
            ->where('created_at', '>=', $start->format('Y-m-d H:i:s'))
            ->where('created_at', '<', $end->format('Y-m-d H:i:s'))
            ->groupBy('category')
            ->selectRaw('category, COUNT(*) as total, SUM(CASE WHEN billable THEN 1 ELSE 0 END) as billable')
            ->get();

        $categories = [];
        $estimated = 0.0;
        $serviceUsed = 0;
        foreach ($rows as $r) {
            $price = (float) ($settings['prices'][$r->category] ?? 0);
            $cost = round((int) $r->billable * $price, 4);
            $estimated += $cost;
            if ($r->category === 'service') {
                $serviceUsed = (int) $r->total;
            }
            $categories[] = [
                'category' => $r->category,
                'label' => self::CATEGORY_LABELS[$r->category] ?? ucfirst(str_replace('_', ' ', $r->category)),
                'messages' => (int) $r->total,
                'billable' => (int) $r->billable,
                'price' => $price,
                'cost' => $cost,
            ];
        }
        usort($categories, fn ($a, $b) => $b['messages'] <=> $a['messages']);

        $analytics = ($settings['analytics']['period'] ?? null) === $period ? $settings['analytics'] : null;
        $spent = $analytics !== null ? max($estimated, (float) ($analytics['total_cost'] ?? 0)) : $estimated;
        $budget = $settings['monthly_budget'];
        $limit = $settings['free_service_limit'];

        return [
            'period' => $period,
            'currency' => $settings['currency'],
            'prices' => $settings['prices'],
            'categories' => $categories,
            'total_messages' => array_sum(array_column($categories, 'messages')),
            'total_billable' => array_sum(array_column($categories, 'billable')),
            'estimated_cost' => round($estimated, 4),
            'spent' => round($spent, 4),
            'free_service_limit' => $limit,
            'service_used' => $serviceUsed,
            'service_left' => max(0, $limit - $serviceUsed),
            'service_pct' => $limit > 0 ? min(100, (int) floor($serviceUsed * 100 / $limit)) : 0,
            'monthly_budget' => $budget,
            'budget_pct' => $budget ? min(999, (int) floor($spent * 100 / $budget)) : null,
            'block_on_budget' => $settings['block_on_budget'],
            'blocked' => $settings['block_on_budget'] && $budget !== null && $spent >= $budget,
            'analytics' => $analytics,
            'analytics_at' => $settings['analytics_at'],
            'alerts' => array_values((array) ($settings['alerts'][$period] ?? [])),
        ];
    }

    /** Busca na Meta o custo real do mês (pricing_analytics) e guarda para a tela. */
    public function refresh(array $channel, ?string $period = null): array
    {
        $period = self::period($period);
        [$start, $end] = self::range($period);
        $until = $end->isFuture() ? now()->utc() : $end;
        $points = $this->waba->pricingAnalytics($channel, $start->getTimestamp(), max($start->getTimestamp() + 1, $until->getTimestamp()));

        // Na mesma conta podem existir vários números: fica só o deste canal quando a Meta informa
        $phone = preg_replace('/\D/', '', (string) (($channel['config']['display_phone_number'] ?? null) ?? ''));
        $byCategory = [];
        $total = 0.0;
        $volume = 0;
        foreach ($points as $p) {
            if ($phone !== '' && $p['phone'] !== null && preg_replace('/\D/', '', $p['phone']) !== $phone) {
                continue;
            }
            $c = $p['category'];
            $byCategory[$c] ??= ['category' => $c, 'label' => self::CATEGORY_LABELS[$c] ?? ucfirst(str_replace('_', ' ', $c)), 'volume' => 0, 'cost' => 0.0];
            $byCategory[$c]['volume'] += $p['volume'];
            $byCategory[$c]['cost'] = round($byCategory[$c]['cost'] + $p['cost'], 4);
            $total += $p['cost'];
            $volume += $p['volume'];
        }

        $analytics = ['period' => $period, 'total_cost' => round($total, 4), 'volume' => $volume, 'categories' => array_values($byCategory)];
        $this->upsert($channel, ['analytics' => json_encode($analytics), 'analytics_at' => now()->utc()->format('Y-m-d H:i:s.u')]);
        $this->checkAlerts($channel);

        return $this->summary($channel, $period);
    }

    // ------------------------------------------------------------- avisos

    /** Limite de gastos atingido e bloqueio ligado: disparos de modelo param. */
    public function blocked(array $channel): bool
    {
        return self::isWaba($channel) && $this->summary($channel)['blocked'];
    }

    /** @return list<string> avisos novos enviados agora */
    public function checkAlerts(array $channel): array
    {
        $s = $this->summary($channel);
        $wanted = [];
        if ($s['free_service_limit'] > 0) {
            if ($s['service_used'] >= $s['free_service_limit']) {
                $wanted['service_100'] = "Acabaram as {$s['free_service_limit']} respostas grátis do mês no número. A partir de agora as respostas dentro da janela de 24 h também são cobradas pela Meta.";
            } elseif ($s['service_used'] >= (int) ceil($s['free_service_limit'] * 0.8)) {
                $wanted['service_80'] = "O número já usou {$s['service_used']} das {$s['free_service_limit']} respostas grátis do mês (80%). Depois disso a Meta cobra cada resposta.";
            }
        }
        if ($s['monthly_budget']) {
            $value = number_format($s['spent'], 2, ',', '.').' '.$s['currency'];
            $limit = number_format($s['monthly_budget'], 2, ',', '.').' '.$s['currency'];
            if ($s['spent'] >= $s['monthly_budget']) {
                $wanted['budget_100'] = "O limite de gastos do mês com a Meta foi atingido ({$value} de {$limit}).".($s['block_on_budget'] ? ' Os disparos com modelo foram pausados até o próximo mês ou até aumentar o limite.' : '');
            } elseif ($s['spent'] >= $s['monthly_budget'] * 0.8) {
                $wanted['budget_80'] = "Os gastos do mês com a Meta chegaram a 80% do limite ({$value} de {$limit}).";
            }
        }

        $settings = $this->settings($channel);
        $done = (array) ($settings['alerts'][$s['period']] ?? []);
        $new = array_diff_key($wanted, array_flip($done));
        if ($new === []) {
            return [];
        }
        $alerts = $settings['alerts'];
        // Guarda só os últimos 6 meses de avisos
        $alerts[$s['period']] = array_values(array_unique(array_merge($done, array_keys($new))));
        krsort($alerts);
        $this->upsert($channel, ['alerts' => json_encode(array_slice($alerts, 0, 6, true))]);

        foreach ($new as $text) {
            $this->notify($channel, $text);
        }

        return array_keys($new);
    }

    private function notify(array $channel, string $text): void
    {
        Log::info('Custos WhatsApp: aviso', ['channel_id' => $channel['id'], 'text' => $text]);
        $emails = DB::table('user_roles')->join('users', 'users.id', '=', 'user_roles.user_id')
            ->where('user_roles.tenant_id', $channel['tenant_id'])->where('user_roles.role', 'tenant_admin')
            ->pluck('users.email')->filter(fn ($e) => filter_var($e, FILTER_VALIDATE_EMAIL))->unique()->values()->all();
        if ($emails === []) {
            return;
        }
        $link = rtrim((string) config('app.url'), '/').'/whatsapp-costs';
        $name = (string) ($channel['name'] ?? 'WhatsApp oficial');
        try {
            Mail::raw("{$text}\n\nNúmero: {$name}\nAcompanhe em: {$link}", fn ($m) => $m->to($emails)->subject('Custos do WhatsApp oficial - '.$name));
        } catch (Throwable $e) {
            report($e);
        }
    }

    // ------------------------------------------------------------- janela de 24 h

    /** Hora da última mensagem do contato (UTC) ou null. */
    public static function lastInboundAt(string $contactId): ?Carbon
    {
        $at = DB::table('messages')->where('contact_id', $contactId)->where('is_from_contact', true)->max('created_at');

        return $at ? Carbon::parse($at, 'UTC') : null;
    }

    public static function inWindow(string $contactId): bool
    {
        $last = self::lastInboundAt($contactId);

        return $last !== null && $last->gt(now()->utc()->subHours(24));
    }

    /**
     * Prévia de um disparo no WhatsApp oficial: quantos contatos estão dentro da janela de 24 h
     * (vão por mensagem livre) e quantos precisam de modelo, e quanto deve custar.
     *
     * @param  list<string>  $contactIds
     */
    public function estimate(array $channel, array $contactIds, ?string $templateCategory, bool $hasText): array
    {
        $since = now()->utc()->subHours(24)->format('Y-m-d H:i:s');
        $inside = 0;
        foreach (array_chunk(array_values(array_unique($contactIds)), 1000) as $chunk) {
            $inside += DB::table('messages')->whereIn('contact_id', $chunk)->where('is_from_contact', true)
                ->where('created_at', '>=', $since)->distinct()->count('contact_id');
        }
        $total = count(array_unique($contactIds));
        $outside = $total - $inside;
        $s = $this->summary($channel);
        $category = $templateCategory ? strtolower($templateCategory) : null;

        // Dentro da janela: mensagem livre (categoria atendimento) se houver texto; senão, o modelo
        $viaText = $hasText ? $inside : 0;
        $viaTemplate = $category ? ($hasText ? $outside : $total) : 0;
        $skipped = $total - $viaText - $viaTemplate;

        $freeLeft = $s['service_left'];
        $paidService = max(0, $viaText - $freeLeft);
        // Modelo de utilidade dentro da janela é grátis
        $templateInside = $hasText ? 0 : $inside;
        $billableTemplates = $category === 'utility' ? max(0, $viaTemplate - $templateInside) : $viaTemplate;
        $cost = $paidService * (float) ($s['prices']['service'] ?? 0) + $billableTemplates * (float) ($category ? ($s['prices'][$category] ?? 0) : 0);

        return [
            'total' => $total,
            'inside_window' => $inside,
            'outside_window' => $outside,
            'via_text' => $viaText,
            'via_template' => $viaTemplate,
            'skipped' => $skipped,
            'free_service_left' => $freeLeft,
            'estimated_cost' => round($cost, 2),
            'currency' => $s['currency'],
            'blocked' => $s['blocked'],
        ];
    }

    /** Canais do WhatsApp oficial da empresa. */
    public static function channels(string $tenantId): array
    {
        return Store::system()->all('channels', ['tenant_id' => $tenantId, 'type' => self::WABA_TYPES], ['name' => 'asc'], null, 'id,tenant_id,name,type,status');
    }
}
