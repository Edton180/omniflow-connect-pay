<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Channels\Drivers;

use App\Services\Channels\ChannelCredentials;
use App\Services\Channels\ChannelDriver;
use App\Services\Channels\ChannelException;
use App\Services\Channels\ReceivesWebhooks;
use App\Support\MediaStorage;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response as HttpResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use Symfony\Component\HttpFoundation\Response;

/**
 * Base dos drivers de canal: lê a configuração (tela + segredos criptografados),
 * faz as chamadas HTTP com tempo limite e transforma erros do provedor em
 * mensagens legíveis.
 */
abstract class Driver implements ChannelDriver, ReceivesWebhooks
{
    /** Nome mostrado nas mensagens de erro. */
    protected string $label = 'Canal';

    /** Configuração do canal: campos da tela + credenciais criptografadas. */
    protected function settings(array $channel): array
    {
        $config = is_array($channel['config'] ?? null) ? $channel['config'] : [];

        return array_filter(array_replace($config, ChannelCredentials::get($channel)), fn ($v) => $v !== null && $v !== '');
    }

    /** Exige os campos e devolve a configuração. */
    protected function required(array $channel, array $fields): array
    {
        $s = $this->settings($channel);
        $missing = array_keys(array_filter($fields, fn ($label, $key) => empty($s[$key]), ARRAY_FILTER_USE_BOTH));
        if ($missing) {
            $names = implode(', ', array_map(fn ($k) => $fields[$k], $missing));
            throw new ChannelException("{$this->label}: preencha {$names} na configuração do canal.");
        }

        return $s;
    }

    protected function http(int $timeout = 30): PendingRequest
    {
        return Http::timeout($timeout)->connectTimeout(10)->acceptJson();
    }

    /** Executa a chamada e devolve o JSON; lança ChannelException com o erro do provedor. */
    protected function call(callable $request): array
    {
        try {
            /** @var HttpResponse $res */
            $res = $request();
        } catch (ConnectionException $e) {
            // Sem a URL na mensagem: ela pode conter o token (ex.: Telegram, Z-API)
            $reason = preg_replace(['#\s*\(see https?://[^)]*\)#', '#\s*for https?://\S+#', '#https?://\S+#'], ['', '', '[url]'], $e->getMessage());
            throw new ChannelException("{$this->label}: não foi possível conectar ao provedor ({$reason}).");
        }
        if ($res->failed()) {
            throw new ChannelException("{$this->label} [{$res->status()}]: ".$this->errorMessage($res));
        }

        return $res->json() ?? [];
    }

    protected function errorMessage(HttpResponse $res): string
    {
        $json = $res->json();
        $msg = is_array($json)
            ? ($json['error']['message'] ?? $json['error']['error_user_msg'] ?? $json['description'] ?? $json['message'] ?? $json['error'] ?? $json['response']['message'] ?? null)
            : null;
        if (is_array($msg)) {
            $msg = json_encode($msg, JSON_UNESCAPED_UNICODE);
        }

        return mb_substr((string) ($msg ?: $res->body() ?: 'erro desconhecido'), 0, 300);
    }

    /** Só dígitos (telefone internacional sem +). */
    protected static function digits(?string $value): string
    {
        return \App\Support\Digits::only($value);
    }

    /** Valor de metadados do contato ou, sem ele, o telefone. */
    protected function recipientFrom(array $contact, array $metadataKeys, bool $phoneFallback = true): string
    {
        $meta = is_array($contact['metadata'] ?? null) ? $contact['metadata'] : [];
        foreach ($metadataKeys as $key) {
            if (! empty($meta[$key])) {
                return (string) $meta[$key];
            }
        }
        if ($phoneFallback && ! empty($contact['phone'])) {
            return (string) $contact['phone'];
        }
        throw new ChannelException("{$this->label}: o contato não tem identificador neste canal.");
    }

    /**
     * Baixa uma mídia recebida e guarda em ticket-media. Devolve a URL pública
     * ou null (a mensagem é gravada mesmo sem a mídia).
     */
    protected function storeRemoteMedia(array $channel, string $url, array $headers = [], ?string $filename = null, ?array $basicAuth = null): ?string
    {
        // A URL vem do webhook do canal: nunca busca na rede interna do servidor
        if (! \App\Services\Events\EventBus::allowedUrl($url)) {
            return null;
        }
        try {
            $req = Http::timeout(60)->withHeaders($headers);
            if ($basicAuth) {
                $req = $req->withBasicAuth($basicAuth[0], $basicAuth[1]);
            }
            $res = $req->get($url);
            if ($res->failed() || $res->body() === '') {
                return null;
            }
            if (strlen($res->body()) > 64 * 1024 * 1024) {
                return null;
            }
            [, $public] = MediaStorage::put('ticket-media', (string) $channel['tenant_id'], $res->body(), $res->header('Content-Type'), $filename);

            return $public;
        } catch (\Throwable) {
            return null;
        }
    }

    protected function storeMediaContents(array $channel, string $contents, ?string $mime, ?string $filename = null): ?string
    {
        if ($contents === '') {
            return null;
        }
        [, $public] = MediaStorage::put('ticket-media', (string) $channel['tenant_id'], $contents, $mime, $filename);

        return $public;
    }

    // ------------------------------------------------------------- mensagens especiais

    /**
     * Localização, enquete, botões, lista ou "digitando". Canais sem suporte
     * nativo recebem o equivalente em texto.
     *
     * @param  array  $body  {type: action|location|poll|buttons|list, ...} como enviado pela tela
     */
    public function sendRich(array $channel, array $contact, array $body): ?string
    {
        $text = self::richAsText($body);

        return $text === null ? null : $this->sendText($channel, $contact, $text);
    }

    /** Texto equivalente (null para "digitando", que não tem equivalente). */
    public static function richAsText(array $body): ?string
    {
        $type = $body['type'] ?? 'text';
        if ($type === 'action') {
            return null;
        }
        if ($type === 'location' && isset($body['location']['latitude'])) {
            $l = $body['location'];

            return trim(($l['name'] ?? '')."\nhttps://maps.google.com/?q={$l['latitude']},{$l['longitude']}");
        }
        if ($type === 'poll' && ! empty($body['poll']['question'])) {
            $opts = array_values(array_filter((array) ($body['poll']['options'] ?? [])));

            return "📊 {$body['poll']['question']}\n".implode("\n", array_map(fn ($o, $i) => ($i + 1).'. '.$o, $opts, array_keys($opts)));
        }
        if ($type === 'pix' && ! empty($body['pix']['key'])) {
            $p = $body['pix'];

            return trim(($body['message'] ?? '')."\n\n💠 PIX".(! empty($p['name']) ? " — {$p['name']}" : '')."\nChave (".strtoupper((string) ($p['key_type'] ?? 'EVP'))."): {$p['key']}");
        }
        if ($type === 'contact' && ! empty($body['contact']['phone'])) {
            return '👤 '.trim(($body['contact']['name'] ?? '')."\n".$body['contact']['phone']);
        }
        $message = (string) ($body['message'] ?? $body['text'] ?? '');
        if (! empty($body['buttons'])) {
            $titles = array_map(fn ($b) => $b['title'] ?? $b['text'] ?? '', (array) $body['buttons']);

            return $message."\n\n".implode("\n", array_map(fn ($t, $i) => ($i + 1).'. '.$t, $titles, array_keys($titles)));
        }
        if (! empty($body['listSections'])) {
            $lines = [];
            $n = 1;
            foreach ((array) $body['listSections'] as $section) {
                foreach ((array) ($section['rows'] ?? []) as $row) {
                    $lines[] = ($n++).'. '.($row['title'] ?? '').(! empty($row['description']) ? ' — '.$row['description'] : '');
                }
            }

            return $message."\n\n".implode("\n", $lines);
        }

        return $message !== '' ? $message : null;
    }

    // ------------------------------------------------------------- webhooks (padrões)

    public function verifyWebhook(Request $request, array $channel): ?Response
    {
        return null;
    }

    public function authenticate(Request $request, array $channel): bool
    {
        return true;
    }

    public function registerWebhook(array $channel, string $url): ?string
    {
        return null;
    }
}
