<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\EvolutionGo;

use App\Data\Store;
use App\Services\Channels\ChannelCredentials;
use App\Services\Channels\ChannelDriver;
use App\Services\Channels\ChannelException;
use App\Support\MediaStorage;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Throwable;

/**
 * Ciclo de vida das instâncias da Evolution Go ligadas aos canais do OmniFlow:
 * criar, conectar (QR Code ou código de pareamento), status, reconectar,
 * desconectar, sair, apagar, configurar o webhook e enviar mensagens.
 *
 * Cada canal do tipo "evolution_go" guarda:
 *  - config (visível nas telas): instance_name, instance_id, server (local|custom),
 *    server_url, connection_state, phone, profile_name, qr_code...
 *  - credenciais criptografadas: instance_token, webhook_secret e, para servidor
 *    próprio, api_key.
 */
class EvolutionGoService implements ChannelDriver, \App\Services\Channels\MessageActions, \App\Services\Channels\ChannelAdmin
{
    use EvolutionGoAdmin;

    public const TYPE = 'evolution_go';

    /** Arquivo de config, caminho do webhook, nome e prefixo do .env (a API WhatsApp BOB troca estes valores). */
    public const CONFIG = 'evolution-go';

    public const WEBHOOK_PATH = 'evolution-go';

    public const LABEL = 'Evolution Go';

    public const ENV = 'EVOLUTION_GO';

    /** Serviço certo para o tipo do canal (evolution_go ou whatsapp_bob). */
    public static function forChannel(array $channel): self
    {
        return (($channel['type'] ?? null) === \App\Services\WhatsappBob\WhatsappBobService::TYPE)
            ? app(\App\Services\WhatsappBob\WhatsappBobService::class)
            : app(self::class);
    }

    // ------------------------------------------------------------- cliente

    /** Cliente do servidor do canal: o local (do .env) ou um servidor próprio. */
    public function clientFor(array $channel): EvolutionGoClient
    {
        $config = $channel['config'] ?? [];
        if (($config['server'] ?? 'local') === 'custom') {
            $creds = ChannelCredentials::get($channel);
            if (empty($config['server_url']) || empty($creds['api_key'])) {
                throw new ChannelException('Informe a URL e a chave global do seu servidor '.static::LABEL.'.');
            }

            return EvolutionGoClient::custom($config['server_url'], $creds['api_key'], static::CONFIG);
        }
        if (! config(static::CONFIG.'.enabled') || config(static::CONFIG.'.api_key') === '') {
            $env = static::ENV;
            throw new ChannelException('A '.static::LABEL." deste servidor não está configurada ({$env}_ENABLED, {$env}_URL e {$env}_API_KEY no .env).");
        }

        return EvolutionGoClient::fromConfig(static::CONFIG);
    }

    /** URL que a Evolution Go chama a cada evento deste canal. */
    public function webhookUrl(array $channel): string
    {
        $creds = ChannelCredentials::get($channel);
        $base = config(static::CONFIG.'.webhook_base_url') ?: rtrim((string) config('app.url'), '/');
        if (($channel['config']['server'] ?? 'local') === 'custom') {
            // Servidor externo chama o endereço público do OmniFlow
            $base = rtrim((string) config('app.url'), '/');
        }

        return $base.'/api/webhooks/'.static::WEBHOOK_PATH.'/'.$channel['id'].'/'.($creds['webhook_secret'] ?? '');
    }

    // ------------------------------------------------------------- instância

    /**
     * Garante que a instância existe no servidor (cria se faltar) e que o canal
     * tem token e segredo do webhook. Devolve o canal atualizado.
     */
    public function ensureInstance(array $channel): array
    {
        $client = $this->clientFor($channel);
        $config = $channel['config'] ?? [];
        $creds = ChannelCredentials::get($channel);

        if (empty($creds['webhook_secret'])) {
            $channel = ChannelCredentials::put($channel, ['webhook_secret' => Str::random(48)]);
            $creds = ChannelCredentials::get($channel);
        }

        $instance = null;
        if (! empty($config['instance_id']) && ! empty($creds['instance_token'])) {
            try {
                $instance = $client->instanceInfo($config['instance_id']);
            } catch (EvolutionGoException $e) {
                if ($e->isUnreachable() || $e->isLicenseRequired() || $e->isUnauthorized()) {
                    throw $e;
                }
                $instance = null; // apagada no servidor: recria abaixo
            }
        }

        if (! $instance) {
            $name = $config['instance_name'] ?? null ?: $this->defaultInstanceName($channel);
            // Cada canal tem a sua instância: um nome já usado por outro canal ganha sufixo
            $taken = \Illuminate\Support\Facades\DB::table('channels')->where('type', static::TYPE)->where('id', '!=', $channel['id'])
                ->where('config->instance_name', $name)->exists();
            if ($taken) {
                $name = $name.'-'.Str::lower(Str::random(4));
            }
            $existing = $client->findInstanceByName($name);
            if ($existing && ! empty($existing['token'])) {
                $instance = $existing; // reaproveita (ex.: reinstalação do OmniFlow)
            } else {
                if ($existing) {
                    $name = $name.'-'.Str::lower(Str::random(4));
                }
                $token = Str::random(48);
                $instance = $client->createInstance($name, $token, (array) config(static::CONFIG.'.instance_settings', []));
                $instance['token'] = $instance['token'] ?? $token;
            }
            $channel = ChannelCredentials::put($channel, ['instance_token' => $instance['token']]);
            $channel = $this->mergeConfig($channel, [
                'instance_name' => $instance['name'] ?? $name,
                'instance_id' => $instance['id'] ?? null,
                'server' => $config['server'] ?? 'local',
            ]);
        }

        return $channel;
    }

    /**
     * Inicia a sessão e registra o webhook. Sem sessão salva, a Evolution Go passa a
     * gerar QR Codes (chegam por webhook e por qrCode()).
     */
    public function connect(array $channel): array
    {
        $channel = $this->ensureInstance($channel);
        $client = $this->clientFor($channel);
        $token = $this->token($channel);
        $client->connect($token, $this->webhookUrl($channel), (array) config(static::CONFIG.'.events'));
        $status = $client->status($token);

        return $this->applyStatus($this->mergeConfig($channel, [
            'webhook_configured_at' => now()->toIso8601String(),
            'webhook_base' => config(static::CONFIG.'.webhook_base_url') ?: rtrim((string) config('app.url'), '/'),
        ]), $status);
    }

    /**
     * QR Code para escanear. Se já estiver conectado, devolve connected = true.
     *
     * @return array{connected: bool, qrcode: ?string, code: ?string, passkey: ?array, channel: array}
     */
    public function qrCode(array $channel): array
    {
        @set_time_limit(90); // espera o QR e, se preciso, recria a sessão no servidor
        $channel = $this->ensureInstance($channel);
        $client = $this->clientFor($channel);
        $token = $this->token($channel);

        // A tela consulta o QR a cada poucos segundos. Se a sessão já está aberta no servidor
        // (mostrando QR ou com o celular pareando), não chama connect de novo: um segundo
        // connect ou um reconnect nessa hora derruba o pareamento e o celular mostra
        // "não foi possível conectar o dispositivo".
        $status = $this->safeStatus($client, $token);
        if ($status['loggedIn'] && $status['connected']) {
            return ['connected' => true, 'qrcode' => null, 'code' => null, 'passkey' => null, 'channel' => $this->applyStatus($channel, $status)];
        }
        if (! $status['connected']) {
            $channel = $this->connect($channel);
            if (($channel['config']['connection_state'] ?? null) === 'open') {
                return ['connected' => true, 'qrcode' => null, 'code' => null, 'passkey' => null, 'channel' => $channel];
            }
        }
        $qr = $this->pollQr($client, $token, $status['connected'] ? 2 : 4);

        // Sem QR e sem conexão: a sessão ficou presa no servidor (QR expirado ou falha ao abrir
        // o WebSocket). /instance/reconnect recria o cliente do zero, sem reiniciar o contêiner.
        // Só quando o socket está fechado (com ele aberto o celular pode estar pareando) e no
        // máximo uma vez por minuto.
        if (empty($qr['qrcode']) && empty($qr['passkeyStage'])) {
            $status = $this->safeStatus($client, $token);
            if ($status['loggedIn'] && $status['connected']) {
                return ['connected' => true, 'qrcode' => null, 'code' => null, 'passkey' => null, 'channel' => $this->applyStatus($channel, $status)];
            }
            $last = (string) ($channel['config']['qr_reconnect_at'] ?? '');
            $recent = $last !== '' && now()->diffInSeconds(\Illuminate\Support\Carbon::parse($last), true) < 60;
            if (! $status['loggedIn'] && ! $status['connected'] && ! $recent) {
                $channel = $this->mergeConfig($channel, ['qr_reconnect_at' => now()->toIso8601String()]);
                try {
                    $client->reconnect($token);
                } catch (EvolutionGoException $e) {
                    if ($e->isUnreachable() || $e->isLicenseRequired()) {
                        throw $e;
                    }
                }
                $qr = $this->pollQr($client, $token, 6);
            }
        }

        if (! empty($qr['qrcode'])) {
            $channel = $this->mergeConfig($channel, [
                'qr_code' => $qr['qrcode'],
                'qr_updated_at' => now()->toIso8601String(),
                'connection_state' => 'qr',
            ]);
        }

        $hint = null;
        if (empty($qr['qrcode']) && empty($qr['passkeyStage'])) {
            $reason = (string) ($channel['config']['disconnect_reason'] ?? '');
            $hint = str_contains($reason, '405') || stripos($reason, 'outdated') !== false
                ? 'O WhatsApp recusou a versão do motor (cliente desatualizado). Atualize a '.static::LABEL.' em Administração e tente de novo.'
                : 'O servidor ainda não entregou o QR Code. Aguarde alguns segundos e clique em Gerar QR Code de novo. Se continuar, use Reconectar ou o código de pareamento.';
        }

        return [
            'connected' => false,
            'hint' => $hint,
            'qrcode' => $qr['qrcode'],
            'code' => $qr['code'],
            'passkey' => $qr['passkeyStage'] ? ['stage' => $qr['passkeyStage'], 'open_url' => $qr['passkeyOpenUrl'], 'code' => $qr['passkeyCode']] : null,
            'channel' => $channel,
        ];
    }

    /** Pede o QR algumas vezes: o primeiro leva alguns instantes depois do connect. */
    /** @return array{connected: bool, loggedIn: bool, name: ?string} */
    private function safeStatus(EvolutionGoClient $client, string $token): array
    {
        try {
            return $client->status($token);
        } catch (EvolutionGoException $e) {
            if ($e->isUnreachable() || $e->isLicenseRequired()) {
                throw $e;
            }
        }

        return ['connected' => false, 'loggedIn' => false, 'name' => null];
    }

    private function pollQr(EvolutionGoClient $client, string $token, int $tries): array
    {
        $qr = ['qrcode' => null, 'code' => null, 'passkeyStage' => null, 'passkeyOpenUrl' => null, 'passkeyCode' => null];
        for ($i = 0; $i < $tries; $i++) {
            try {
                $qr = $client->qrCode($token);
            } catch (EvolutionGoException $e) {
                if ($e->isUnreachable() || $e->isLicenseRequired()) {
                    throw $e;
                }
            }
            if (! empty($qr['qrcode']) || ! empty($qr['passkeyStage'])) {
                break;
            }
            usleep(700_000);
        }

        return $qr;
    }

    /** Código de pareamento (alternativa ao QR): digitado no celular em Aparelhos conectados. */
    public function pairingCode(array $channel, string $phone): array
    {
        $phone = self::digits($phone);
        if (strlen($phone) < 10) {
            throw new ChannelException('Informe o número com DDI e DDD, ex.: 5511999998888.');
        }
        $channel = $this->connect($channel);
        $client = $this->clientFor($channel);
        $token = $this->token($channel);
        // O código só pode ser pedido com o WebSocket aberto: logo depois do connect ele ainda
        // está abrindo e o WhatsApp responde "websocket disconnected before info query returned".
        for ($i = 0; $i < 12 && ! $this->safeStatus($client, $token)['connected']; $i++) {
            usleep(750_000);
        }
        $code = $client->pairingCode($token, $phone, (array) config(static::CONFIG.'.events'));
        $channel = $this->mergeConfig($channel, ['connection_state' => 'pairing', 'pairing_phone' => $phone]);

        return ['code' => $code, 'channel' => $channel];
    }

    /** Lê o status no servidor e atualiza o canal. */
    public function refreshStatus(array $channel): array
    {
        if (empty($channel['config']['instance_id']) || empty(ChannelCredentials::get($channel)['instance_token'])) {
            return $this->mergeConfig($channel, ['connection_state' => 'not_created'], 'inactive');
        }
        $status = $this->clientFor($channel)->status($this->token($channel));

        return $this->applyStatus($channel, $status);
    }

    public function disconnect(array $channel): array
    {
        $this->clientFor($channel)->disconnect($this->token($channel));

        return $this->mergeConfig($channel, ['connection_state' => 'close'], 'inactive');
    }

    /** Reconecta; se a instância travou, força a reconexão pelo servidor. */
    public function reconnect(array $channel): array
    {
        $client = $this->clientFor($channel);
        try {
            $client->reconnect($this->token($channel));
        } catch (EvolutionGoException $e) {
            if ($e->isUnreachable() || $e->isLicenseRequired()) {
                throw $e;
            }
            $client->forceReconnect((string) $channel['config']['instance_id'], (string) ($channel['config']['phone'] ?? ''));
        }
        sleep(2);

        return $this->refreshStatus($channel);
    }

    /** Sai da conta no celular (será preciso ler um novo QR Code). */
    public function logout(array $channel): array
    {
        $this->clientFor($channel)->logout($this->token($channel));

        return $this->mergeConfig($channel, [
            'connection_state' => 'logged_out', 'qr_code' => null, 'phone' => null, 'profile_name' => null,
        ], 'inactive');
    }

    /** Apaga a instância no servidor e limpa o canal. */
    public function deleteInstance(array $channel): array
    {
        if (! empty($channel['config']['instance_id'])) {
            try {
                $this->clientFor($channel)->deleteInstance($channel['config']['instance_id']);
            } catch (EvolutionGoException $e) {
                if ($e->status !== 404 && $e->status !== 500) {
                    throw $e;
                }
            }
        }
        $channel = ChannelCredentials::put($channel, ['instance_token' => null]);

        return $this->mergeConfig($channel, [
            'instance_id' => null, 'connection_state' => 'not_created', 'qr_code' => null, 'phone' => null, 'profile_name' => null,
        ], 'inactive');
    }

    /** Canal apagado na tela: remove a instância do servidor (melhor esforço). */
    public function onChannelDeleted(array $channel): void
    {
        try {
            if (! empty($channel['config']['instance_id'])) {
                $this->clientFor($channel)->deleteInstance($channel['config']['instance_id']);
            }
        } catch (Throwable $e) {
            Log::info('Instância da Evolution Go não foi apagada junto com o canal', ['channel_id' => $channel['id'] ?? null, 'error' => $e->getMessage()]);
        }
    }

    /** Reaplica o webhook (ex.: depois de trocar o domínio do OmniFlow). */
    public function syncWebhook(array $channel): array
    {
        return $this->connect($channel);
    }

    // ------------------------------------------------------------- envio (ChannelDriver)

    public function sendText(array $channel, array $contact, string $text, array $options = []): ?string
    {
        if (! empty($options['reply_to'])) {
            $options['quoted_id'] = $options['reply_to'];
        }
        $res = $this->clientFor($channel)->sendText($this->token($channel), $this->recipient($contact), $text, $options);

        return self::messageId($res);
    }

    public function sendMedia(array $channel, array $contact, string $mediaUrl, string $mediaType, ?string $caption = null, ?string $filename = null): ?string
    {
        $client = $this->clientFor($channel);
        $token = $this->token($channel);
        $to = $this->recipient($contact);
        if ($mediaType === 'sticker') {
            // POST /send/sticker só aceita URL (a Evolution Go converte para WebP): arquivo deste
            // servidor vai pelo endereço interno que a Evolution Go alcança (o mesmo dos webhooks)
            $local = MediaStorage::localPath($mediaUrl);
            $url = $local ? rtrim((string) (config(static::CONFIG.'.webhook_base_url') ?: config('app.url')), '/').'/files/'.implode('/', array_map('rawurlencode', explode('/', $local))) : $mediaUrl;

            return self::messageId($client->sendKind($token, 'sticker', ['number' => $to, 'sticker' => $url]));
        }
        $type = in_array($mediaType, ['image', 'video', 'audio', 'document'], true) ? $mediaType : 'document';

        // Arquivo deste servidor: envia o conteúdo (a Evolution Go pode não alcançar a URL)
        $local = MediaStorage::localPath($mediaUrl);
        if ($local) {
            $contents = MediaStorage::disk()->get($local);
            $res = $client->sendMediaFile($token, $to, $contents, $filename ?: basename($local), $type, (string) $caption);
        } else {
            $res = $client->sendMediaUrl($token, $to, $mediaUrl, $type, (string) $caption, (string) $filename);
        }

        return self::messageId($res);
    }

    public function test(array $channel): array
    {
        $channel = $this->refreshStatus($channel);
        $config = $channel['config'] ?? [];

        return [
            'connected' => ($config['connection_state'] ?? '') === 'open',
            'state' => $config['connection_state'] ?? 'unknown',
            'phone' => $config['phone'] ?? null,
            'name' => $config['profile_name'] ?? null,
        ];
    }

    public function sendAudio(array $channel, array $contact, string $mediaUrl): ?string
    {
        return $this->sendMedia($channel, $contact, $mediaUrl, 'audio');
    }

    // ------------------------------------------------------------- apoio

    public function applyStatus(array $channel, array $status): array
    {
        $open = $status['loggedIn'] && $status['connected'];
        $state = $open ? 'open' : ($status['loggedIn'] ? 'reconnecting' : (in_array($channel['config']['connection_state'] ?? '', ['qr', 'pairing'], true) ? $channel['config']['connection_state'] : 'close'));
        $patch = ['connection_state' => $state, 'last_status_at' => now()->toIso8601String()];
        if ($open) {
            $patch['qr_code'] = null;
            if (! empty($status['name'])) {
                $patch['profile_name'] = $status['name'];
            }
        }

        return $this->mergeConfig($channel, $patch, $open ? 'active' : ($state === 'qr' || $state === 'pairing' ? 'pending' : 'inactive'));
    }

    public function mergeConfig(array $channel, array $patch, ?string $status = null): array
    {
        // Lê a configuração atual do banco: o $channel pode ter sido lido antes de outra requisição
        // gravar (ex.: a tela consulta o status a cada 4 s enquanto o administrador liga as chamadas).
        // Mesclar sobre a cópia antiga apagava o que a outra requisição acabou de salvar.
        $fresh = ! empty($channel['id']) ? Store::system()->find('channels', $channel['id']) : null;
        $current = $fresh['config'] ?? $channel['config'] ?? [];
        $config = array_replace(is_array($current) ? $current : [], $patch);
        $values = ['config' => $config];
        if ($status !== null) {
            $values['status'] = $status;
        }

        return Store::system()->update('channels', $channel['id'], $values) ?? array_replace($channel, $values);
    }

    public function token(array $channel): string
    {
        $token = ChannelCredentials::get($channel)['instance_token'] ?? '';
        if ($token === '') {
            throw new ChannelException('Este canal ainda não tem instância na Evolution Go. Clique em Conectar.');
        }

        return $token;
    }

    private function recipient(array $contact): string
    {
        $jid = $contact['metadata']['whatsapp_jid'] ?? null;
        if (is_string($jid) && str_ends_with($jid, '@s.whatsapp.net')) {
            return explode('@', $jid)[0];
        }
        $phone = self::digits((string) ($contact['phone'] ?? ''));
        if ($phone === '') {
            // Contato que o WhatsApp entregou só com o identificador oculto (LID)
            $lid = $contact['metadata']['whatsapp_lid'] ?? null;
            if (is_string($lid) && ctype_digit($lid)) {
                return $lid.'@lid';
            }
            throw new ChannelException('O contato não tem número de WhatsApp.');
        }

        return $phone;
    }

    private function defaultInstanceName(array $channel): string
    {
        $slug = Str::slug((string) ($channel['name'] ?? 'whatsapp'));

        return 'omniflow-'.substr($slug !== '' ? $slug : 'whatsapp', 0, 24).'-'.substr(str_replace('-', '', (string) $channel['id']), 0, 8);
    }

    public static function digits(string $v): string
    {
        return preg_replace('/\D+/', '', $v) ?? '';
    }

    /** ID da mensagem na resposta de /send/* ({Info: {ID}}). */
    /**
     * Mensagens especiais pela Evolution Go: localização, contato, enquete, botões, lista
     * e "digitando". Formato do corpo igual ao das outras APIs (Driver::sendRich).
     */
    public function sendRich(array $channel, array $contact, array $body): ?string
    {
        $client = $this->clientFor($channel);
        $token = $this->token($channel);
        $to = $this->recipient($contact);
        $type = $body['type'] ?? 'text';
        $message = (string) ($body['message'] ?? '');
        $res = null;
        if ($type === 'action') {
            $client->presence($token, $to, ($body['action'] ?? '') === 'recording' ? 'recording' : 'composing', 3000);

            return null;
        }
        if ($type === 'location' && isset($body['location']['latitude'])) {
            $l = $body['location'];
            $res = $client->sendKind($token, 'location', ['number' => $to, 'latitude' => (float) $l['latitude'], 'longitude' => (float) $l['longitude'], 'name' => (string) ($l['name'] ?? ''), 'address' => (string) ($l['address'] ?? '')]);
        } elseif ($type === 'contact' && ! empty($body['contact']['phone'])) {
            $c = $body['contact'];
            $res = $client->sendKind($token, 'contact', ['number' => $to, 'vcard' => ['fullName' => (string) ($c['name'] ?? $c['phone']), 'phone' => self::digits((string) $c['phone']), 'organization' => (string) ($c['organization'] ?? '')]]);
        } elseif ($type === 'poll' && ! empty($body['poll']['question'])) {
            $opts = array_values(array_filter(array_map('strval', (array) ($body['poll']['options'] ?? []))));
            $res = $client->sendKind($token, 'poll', ['number' => $to, 'question' => (string) $body['poll']['question'], 'options' => array_slice($opts, 0, 12), 'maxAnswer' => (int) ($body['poll']['max_answers'] ?? 1)]);
        } elseif ($type === 'pix' && ! empty($body['pix']['key'])) {
            $p = $body['pix'];
            $res = $client->sendKind($token, 'button', ['number' => $to, 'title' => (string) ($body['title'] ?? 'Pagamento PIX'), 'description' => $message ?: 'Realize o pagamento via PIX:', 'footer' => ' ', 'buttons' => [[
                'type' => 'pix', 'currency' => 'BRL', 'name' => (string) ($p['name'] ?? ''), 'keyType' => strtoupper((string) ($p['key_type'] ?? 'EVP')), 'key' => (string) $p['key'],
            ]]]);
        } elseif (! empty($body['buttons'])) {
            $buttons = array_map(fn ($b, $i) => ! empty($b['url'])
                ? ['type' => 'url', 'displayText' => (string) ($b['title'] ?? 'Abrir'), 'url' => (string) $b['url']]
                : (! empty($b['phone']) ? ['type' => 'call', 'displayText' => (string) ($b['title'] ?? 'Ligar'), 'phoneNumber' => (string) $b['phone']]
                : (! empty($b['copy']) ? ['type' => 'copy', 'displayText' => (string) ($b['title'] ?? 'Copiar'), 'copyCode' => (string) $b['copy']]
                    : ['type' => 'reply', 'displayText' => (string) ($b['title'] ?? $b['text'] ?? ''), 'id' => (string) ($b['id'] ?? $b['payload'] ?? 'btn_'.$i)])),
                array_values((array) $body['buttons']), array_keys(array_values((array) $body['buttons'])));
            $res = $client->sendKind($token, 'button', ['number' => $to, 'title' => (string) ($body['title'] ?? ''), 'description' => $message ?: ' ', 'footer' => (string) ($body['footer'] ?? ' '), 'buttons' => $buttons]);
        } elseif (! empty($body['listSections'])) {
            $res = $client->sendKind($token, 'list', [
                'number' => $to, 'description' => $message ?: ' ', 'footerText' => (string) ($body['footer'] ?? ' '),
                'buttonText' => (string) ($body['listButtonText'] ?? 'Ver opções'), 'title' => (string) ($body['title'] ?? ''),
                'sections' => array_map(fn ($s) => ['title' => (string) ($s['title'] ?? ''), 'rows' => array_map(fn ($r) => ['rowId' => (string) ($r['id'] ?? ''), 'title' => (string) ($r['title'] ?? ''), 'description' => (string) ($r['description'] ?? '')], (array) ($s['rows'] ?? []))], (array) $body['listSections']),
            ]);
        } else {
            $text = \App\Services\Channels\Drivers\Driver::richAsText($body);

            return $text === null ? null : $this->sendText($channel, $contact, $text);
        }

        return self::messageId($res ?? []);
    }

    private static function messageId(array $res): ?string
    {
        return $res['Info']['ID'] ?? $res['info']['id'] ?? $res['key']['id'] ?? $res['messageId'] ?? null;
    }

    // ------------------------------------------------------------- ações na mensagem

    public function canPerform(string $action, array $channel): bool
    {
        return in_array($action, ['react', 'read', 'delete', 'edit'], true);
    }

    public function sendReaction(array $channel, array $contact, string $externalId, string $emoji, bool $fromMe = false): void
    {
        $this->clientFor($channel)->react($this->token($channel), $this->recipient($contact), $externalId, $emoji, $fromMe);
    }

    public function markRead(array $channel, array $contact, string $externalId): void
    {
        $this->clientFor($channel)->markRead($this->token($channel), $this->recipient($contact), [$externalId]);
    }

    public function deleteMessage(array $channel, array $contact, string $externalId): void
    {
        $this->clientFor($channel)->deleteMessage($this->token($channel), $this->recipient($contact), $externalId);
    }

    public function editMessage(array $channel, array $contact, string $externalId, string $text): void
    {
        $this->clientFor($channel)->editMessage($this->token($channel), $this->recipient($contact), $externalId, $text);
    }
}
