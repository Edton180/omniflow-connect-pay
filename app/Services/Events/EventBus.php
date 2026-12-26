<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Events;

use App\Jobs\DeliverEvent;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

/**
 * Eventos do sistema enviados para fora: gatilhos do n8n (Integração n8n) e
 * webhooks de saída da empresa (Config. Webhooks). Cada envio leva o cabeçalho
 * X-OmniFlow-Signature = sha256=HMAC(corpo, token) quando há token.
 */
class EventBus
{
    /** Evento → chave do gatilho na tela do n8n. */
    public const EVENTS = [
        'ticket.created' => 'new_ticket',
        'message.received' => 'new_message',
        'ticket.status_changed' => 'status_change',
        'ticket.closed' => 'ticket_closed',
        'ticket.assigned' => 'ticket_assigned',
        'evaluation.received' => 'evaluation_received',
        'contact.created' => 'new_contact',
        'invoice.paid' => 'invoice_paid',
        'ticket.transferred' => 'queue_transfer',
        'task.created' => null,
        'sale.completed' => null,
        'sale.returned' => null,
        'order.status_changed' => null,
        'note.created' => null,
        'contact.tags_changed' => null,
        'lead.created' => null,
        'lead.stage_changed' => null,
        'lead.won' => null,
        'lead.lost' => null,
        'template.created' => null,
    ];

    /** Agenda o envio só quando a empresa tem algum destino ativo. */
    public static function emit(?string $tenantId, string $event, array $data): void
    {
        if (! $tenantId || ! array_key_exists($event, self::EVENTS)) {
            return;
        }
        $has = DB::table('n8n_configs')->where('tenant_id', $tenantId)->where('is_active', true)->exists()
            || DB::table('webhook_configs')->where('tenant_id', $tenantId)->where('is_active', true)->whereNotNull('events')->exists();
        if ($has) {
            DeliverEvent::dispatch($tenantId, $event, $data);
        }
    }

    /** Entrega o evento a cada destino inscrito. Retorna quantos receberam. */
    public function deliver(string $tenantId, string $event, array $data): int
    {
        $body = [
            'event' => $event,
            'tenant_id' => $tenantId,
            'occurred_at' => now()->utc()->toIso8601String(),
            'data' => $data,
        ];
        $sent = 0;

        $n8n = DB::table('n8n_configs')->where('tenant_id', $tenantId)->where('is_active', true)->first();
        if ($n8n && $n8n->webhook_url) {
            $triggers = json_decode((string) $n8n->triggers, true) ?: [];
            $key = self::EVENTS[$event];
            $channels = array_filter((array) ($triggers['linked_channels'] ?? []));
            $channelOk = ! $channels || empty($data['channel_id']) || in_array($data['channel_id'], $channels, true);
            if ($key && ! empty($triggers[$key]) && $channelOk) {
                $sent += (int) ($this->post($n8n->webhook_url, $body, (string) $n8n->api_key)['ok']);
            }
        }

        $hooks = DB::table('webhook_configs')->where('tenant_id', $tenantId)->where('is_active', true)->whereNotNull('events')->get();
        foreach ($hooks as $hook) {
            $events = json_decode((string) $hook->events, true) ?: [];
            if ((! in_array($event, $events, true) && ! in_array('*', $events, true)) || ! self::passes($hook->filters ?? null, $data)) {
                continue;
            }
            $r = $this->post($hook->webhook_url, $body, (string) $hook->webhook_token);
            DB::table('webhook_configs')->where('id', $hook->id)->update([
                'last_status' => $r['status'],
                'last_error' => $r['error'],
                'last_sent_at' => now()->utc()->format('Y-m-d H:i:s.u'),
            ]);
            $sent += (int) $r['ok'];
        }

        return $sent;
    }

    /**
     * Filtros do webhook: {channel_ids: [...], queue_ids: [...]}. Evento sem canal ou fila (ex.: venda, card)
     * passa; com canal ou fila, só passa quando está na lista.
     */
    public static function passes(?string $filters, array $data): bool
    {
        $f = json_decode((string) $filters, true) ?: [];
        foreach (['channel_ids' => 'channel_id', 'queue_ids' => 'queue_id'] as $list => $key) {
            $allowed = array_filter((array) ($f[$list] ?? []));
            if ($allowed && ! empty($data[$key]) && ! in_array($data[$key], $allowed, true)) {
                return false;
            }
        }

        return true;
    }

    /** @return array{ok: bool, status: ?int, error: ?string} */
    public function post(string $url, array $body, string $token = ''): array
    {
        if (! self::allowedUrl($url)) {
            return ['ok' => false, 'status' => null, 'error' => 'Endereço não permitido (use http(s) público).'];
        }
        $json = json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $headers = ['X-OmniFlow-Event' => $body['event'], 'User-Agent' => 'OmniFlow-Webhooks/1.0'];
        if ($token !== '') {
            $headers['X-OmniFlow-Signature'] = 'sha256='.hash_hmac('sha256', $json, $token);
            $headers['X-OmniFlow-Key'] = $token;
        }
        try {
            // Sem seguir redirecionamento: um endereço público que redireciona para a rede interna não passa
            $res = Http::timeout(10)->withOptions(['allow_redirects' => false])->withHeaders($headers)->withBody($json, 'application/json')->post($url);

            return ['ok' => $res->successful(), 'status' => $res->status(), 'error' => $res->successful() ? null : mb_substr($res->body(), 0, 500), 'body' => mb_substr($res->body(), 0, 4000)];
        } catch (\Throwable $e) {
            return ['ok' => false, 'status' => null, 'error' => mb_substr($e->getMessage(), 0, 500)];
        }
    }

    /** Bloqueia destinos internos (localhost, rede privada) para evitar uso do servidor como ponte. */
    public static function allowedUrl(string $url): bool
    {
        $parts = parse_url($url);
        if (! in_array($parts['scheme'] ?? '', ['http', 'https'], true) || empty($parts['host'])) {
            return false;
        }
        if (app()->environment('testing', 'local') || config('omniflow.allow_private_webhooks')) {
            return true;
        }
        $host = trim($parts['host'], '[]');
        if (filter_var($host, FILTER_VALIDATE_IP)) {
            $ips = [$host];
        } else {
            $ips = gethostbynamel($host) ?: [];
            foreach (@dns_get_record($host, DNS_AAAA) ?: [] as $r) {
                if (! empty($r['ipv6'])) {
                    $ips[] = $r['ipv6'];
                }
            }
        }
        foreach ($ips as $ip) {
            // IPv6 que embute um IPv4 (::ffff:10.0.0.1) é conferido pelo IPv4
            if (preg_match('/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i', $ip, $m)) {
                $ip = $m[1];
            }
            if (! filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) {
                return false;
            }
        }

        return $ips !== [];
    }
}
