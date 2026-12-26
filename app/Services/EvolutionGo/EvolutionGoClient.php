<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\EvolutionGo;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;

/**
 * Cliente HTTP da Evolution Go.
 *
 * Rotas e formatos conferidos no código-fonte oficial (pkg/routes/routes.go e
 * structs dos serviços) da versão fixada em infra/evolution-go/VERSION.
 *
 * Autenticação (header "apikey"):
 *  - chave global (GLOBAL_API_KEY): criar, listar, consultar e apagar instâncias;
 *  - token da instância: conectar, QR Code, pareamento, status e envios.
 */
class EvolutionGoClient
{
    public function __construct(
        private readonly string $baseUrl,
        private readonly string $globalKey,
        private readonly int $timeout = 30,
        private readonly int $connectTimeout = 5,
        private readonly string $profile = 'evolution-go',
    ) {}

    /** @param  string  $profile  arquivo de config: evolution-go ou whatsapp-bob (mesma API) */
    public static function fromConfig(string $profile = 'evolution-go'): self
    {
        return new self(
            (string) config($profile.'.url'),
            (string) config($profile.'.api_key'),
            (int) config($profile.'.timeout', 30),
            (int) config($profile.'.connect_timeout', 5),
            $profile,
        );
    }

    /** Cliente para um servidor próprio do canal (URL e chave informadas na tela). */
    public static function custom(string $url, string $globalKey, string $profile = 'evolution-go'): self
    {
        return new self(rtrim($url, '/'), $globalKey, (int) config('evolution-go.timeout', 30), (int) config('evolution-go.connect_timeout', 5), $profile);
    }

    public function baseUrl(): string
    {
        return $this->baseUrl;
    }

    public function hasGlobalKey(): bool
    {
        return $this->globalKey !== '';
    }

    // ------------------------------------------------------------- servidor

    /** GET /server/ok — true quando a API responde. Não lança exceção. */
    public function isOnline(): bool
    {
        try {
            $res = $this->http(null)->timeout(5)->get('/server/ok');

            return $res->successful() && ($res->json('status') === 'ok');
        } catch (ConnectionException) {
            return false;
        }
    }

    /** GET /license/status — {status: active|inactive, instance_id, api_key?} */
    public function licenseStatus(): array
    {
        return $this->call(null, 'get', '/license/status');
    }

    public function licenseIsActive(): bool
    {
        try {
            return ($this->licenseStatus()['status'] ?? null) === 'active';
        } catch (EvolutionGoException) {
            return false;
        }
    }

    /**
     * GET /license/register — inicia o cadastro da licença.
     * Devolve {status: pending|active, register_url?}. O licenciamento redireciona
     * para $redirectUri com ?code=..., que deve ser enviado a activateLicense().
     */
    public function registerLicense(?string $redirectUri = null): array
    {
        return $this->call(null, 'get', '/license/register', $redirectUri ? ['redirect_uri' => $redirectUri] : []);
    }

    /** GET /license/activate?code= — conclui a ativação. */
    public function activateLicense(string $code): array
    {
        return $this->call(null, 'get', '/license/activate', ['code' => $code]);
    }

    // ------------------------------------------------------------- instâncias (chave global)

    /**
     * POST /instance/create
     *
     * @return array Instância criada {id, name, token, ...}
     */
    public function createInstance(string $name, string $token, array $advancedSettings = [], ?array $proxy = null, ?string $instanceId = null): array
    {
        $body = ['name' => $name, 'token' => $token];
        if ($instanceId) {
            $body['instanceId'] = $instanceId;
        }
        if ($advancedSettings) {
            $body['advancedSettings'] = $advancedSettings;
        }
        if ($proxy) {
            $body['proxy'] = $proxy;
        }

        return $this->call($this->globalKey, 'post', '/instance/create', $body)['data'] ?? [];
    }

    /** GET /instance/all */
    public function listInstances(): array
    {
        return $this->call($this->globalKey, 'get', '/instance/all')['data'] ?? [];
    }

    public function findInstanceByName(string $name): ?array
    {
        foreach ($this->listInstances() as $instance) {
            if (($instance['name'] ?? null) === $name) {
                return $instance;
            }
        }

        return null;
    }

    /** GET /instance/info/{id} */
    public function instanceInfo(string $instanceId): array
    {
        return $this->call($this->globalKey, 'get', '/instance/info/'.rawurlencode($instanceId))['data'] ?? [];
    }

    /** DELETE /instance/delete/{id} */
    public function deleteInstance(string $instanceId): void
    {
        $this->call($this->globalKey, 'delete', '/instance/delete/'.rawurlencode($instanceId));
    }

    /** POST /instance/forcereconnect/{id} — reconexão forçada de instância travada. */
    public function forceReconnect(string $instanceId, string $number = ''): void
    {
        $this->call($this->globalKey, 'post', '/instance/forcereconnect/'.rawurlencode($instanceId), ['number' => $number]);
    }

    /** POST /instance/proxy/{id} */
    public function setProxy(string $instanceId, string $host, string $port, string $username = '', string $password = '', string $protocol = ''): void
    {
        $this->call($this->globalKey, 'post', '/instance/proxy/'.rawurlencode($instanceId), array_filter([
            'host' => $host, 'port' => $port, 'username' => $username, 'password' => $password, 'protocol' => $protocol,
        ], fn ($v) => $v !== ''));
    }

    /** DELETE /instance/proxy/{id} */
    public function deleteProxy(string $instanceId): void
    {
        $this->call($this->globalKey, 'delete', '/instance/proxy/'.rawurlencode($instanceId));
    }

    /** GET /instance/logs/{id} */
    public function instanceLogs(string $instanceId): array
    {
        return $this->call($this->globalKey, 'get', '/instance/logs/'.rawurlencode($instanceId))['data'] ?? [];
    }

    // ------------------------------------------------------------- conexão (token da instância)

    /**
     * POST /instance/connect — inicia a sessão e registra o webhook da instância.
     *
     * @param  string[]  $events  MESSAGE, SEND_MESSAGE, READ_RECEIPT, CONNECTION, QRCODE...
     * @return array {jid, webhookUrl, eventString}
     */
    public function connect(string $token, string $webhookUrl, array $events, bool $immediate = true, string $phone = ''): array
    {
        return $this->call($token, 'post', '/instance/connect', [
            'webhookUrl' => $webhookUrl,
            'subscribe' => array_values($events),
            'immediate' => $immediate,
            'phone' => $phone,
        ])['data'] ?? [];
    }

    /**
     * GET /instance/status
     *
     * @return array{connected: bool, loggedIn: bool, name: ?string}
     */
    public function status(string $token): array
    {
        $data = $this->call($token, 'get', '/instance/status')['data'] ?? [];

        return [
            'connected' => (bool) ($data['Connected'] ?? $data['connected'] ?? false),
            'loggedIn' => (bool) ($data['LoggedIn'] ?? $data['loggedIn'] ?? false),
            'name' => $data['Name'] ?? $data['name'] ?? null,
        ];
    }

    /**
     * GET /instance/qr
     *
     * @return array{qrcode: ?string, code: ?string, passkeyStage: ?string, passkeyOpenUrl: ?string, passkeyCode: ?string}
     *                                                                                                                      qrcode = imagem PNG em data URI
     */
    public function qrCode(string $token): array
    {
        $data = $this->call($token, 'get', '/instance/qr')['data'] ?? [];

        return [
            'qrcode' => $data['qrcode'] ?? $data['Qrcode'] ?? null,
            'code' => $data['code'] ?? $data['Code'] ?? null,
            'passkeyStage' => $data['passkeyStage'] ?? null,
            'passkeyOpenUrl' => $data['passkeyOpenUrl'] ?? null,
            'passkeyCode' => $data['passkeyCode'] ?? null,
        ];
    }

    /** POST /instance/pair — código de pareamento de 8 caracteres para digitar no celular. */
    public function pairingCode(string $token, string $phone, array $events = []): string
    {
        $data = $this->call($token, 'post', '/instance/pair', ['phone' => $phone, 'subscribe' => array_values($events)])['data'] ?? [];

        return (string) ($data['PairingCode'] ?? $data['pairingCode'] ?? '');
    }

    /** POST /instance/disconnect — desconecta mantendo a sessão (reconecta sem novo QR). */
    public function disconnect(string $token): void
    {
        $this->call($token, 'post', '/instance/disconnect');
    }

    /** POST /instance/reconnect */
    public function reconnect(string $token): void
    {
        $this->call($token, 'post', '/instance/reconnect');
    }

    /** DELETE /instance/logout — encerra a sessão no celular (exige novo QR). */
    public function logout(string $token): void
    {
        $this->call($token, 'delete', '/instance/logout');
    }

    /** GET /instance/{id}/advanced-settings */
    public function advancedSettings(string $token, string $instanceId): array
    {
        return $this->call($token, 'get', '/instance/'.rawurlencode($instanceId).'/advanced-settings')['data'] ?? [];
    }

    /** PUT /instance/{id}/advanced-settings */
    public function updateAdvancedSettings(string $token, string $instanceId, array $settings): void
    {
        $this->call($token, 'put', '/instance/'.rawurlencode($instanceId).'/advanced-settings', $settings);
    }

    // ------------------------------------------------------------- envio

    /**
     * POST /send/text
     *
     * @return array Mensagem enviada {Info: {ID, ...}, Message: {...}}
     */
    public function sendText(string $token, string $number, string $text, array $options = []): array
    {
        return $this->call($token, 'post', '/send/text', array_merge([
            'number' => $number,
            'text' => $text,
        ], self::sendOptions($options)))['data'] ?? [];
    }

    /** POST /send/{tipo}: location, contact, poll, button, list, sticker, link. */
    public function sendKind(string $token, string $kind, array $payload): array
    {
        if (! in_array($kind, ['location', 'contact', 'poll', 'button', 'list', 'sticker', 'link'], true)) {
            throw new EvolutionGoException('Tipo de envio inválido: '.$kind, 422);
        }

        return $this->call($token, 'post', '/send/'.$kind, $payload)['data'] ?? [];
    }

    /**
     * POST /send/media por URL pública.
     *
     * @param  string  $type  image | video | audio | document
     */
    public function sendMediaUrl(string $token, string $number, string $url, string $type, string $caption = '', string $filename = '', array $options = []): array
    {
        return $this->call($token, 'post', '/send/media', array_merge([
            'number' => $number,
            'url' => $url,
            'type' => $type,
            'caption' => $caption,
            'filename' => $filename,
        ], self::sendOptions($options)))['data'] ?? [];
    }

    /**
     * POST /send/media enviando o arquivo (multipart). Use quando o arquivo está no
     * servidor do OmniFlow e não tem URL pública alcançável pela Evolution Go.
     */
    public function sendMediaFile(string $token, string $number, string $contents, string $filename, string $type, string $caption = '', array $options = []): array
    {
        $fields = array_merge([
            'number' => $number,
            'type' => $type,
            'caption' => $caption,
            'filename' => $filename,
        ], array_map(fn ($v) => is_bool($v) ? ($v ? 'true' : 'false') : (string) $v, self::sendOptions($options, true)));

        try {
            $res = $this->http($token)
                ->attach('file', $contents, $filename)
                ->post('/send/media', $fields);
        } catch (ConnectionException $e) {
            throw new EvolutionGoException($e->getMessage(), 0, profile: $this->profile);
        }

        return $this->decode($res)['data'] ?? [];
    }

    /** Áudio: a Evolution Go converte para nota de voz (ogg/opus) com o ffmpeg interno. */
    public function sendAudio(string $token, string $number, string $urlOrContents, bool $isFileContents = false, string $filename = 'audio.ogg'): array
    {
        return $isFileContents
            ? $this->sendMediaFile($token, $number, $urlOrContents, $filename, 'audio')
            : $this->sendMediaUrl($token, $number, $urlOrContents, 'audio');
    }

    /** POST /send/location */
    public function sendLocation(string $token, string $number, float $latitude, float $longitude, string $name = '', string $address = ''): array
    {
        return $this->call($token, 'post', '/send/location', [
            'number' => $number, 'latitude' => $latitude, 'longitude' => $longitude, 'name' => $name, 'address' => $address,
        ])['data'] ?? [];
    }

    // ------------------------------------------------------------- contatos e mensagens

    /** POST /user/check — quais números têm WhatsApp. */
    public function checkNumbers(string $token, array $numbers): array
    {
        return $this->call($token, 'post', '/user/check', ['number' => array_values($numbers)])['data'] ?? [];
    }

    /** POST /user/avatar — URL da foto de perfil (ou null). */
    /** GET /user/contacts: agenda do aparelho conectado. */
    public function contacts(string $token): array
    {
        return $this->call($token, 'get', '/user/contacts')['data'] ?? [];
    }

    public function avatarUrl(string $token, string $number): ?string
    {
        try {
            $data = $this->call($token, 'post', '/user/avatar', ['number' => $number, 'preview' => false])['data'] ?? [];
        } catch (EvolutionGoException) {
            return null;
        }

        return $data['url'] ?? $data['URL'] ?? null;
    }

    /** POST /message/markread */
    public function markRead(string $token, string $number, array $messageIds): void
    {
        $this->call($token, 'post', '/message/markread', ['number' => $number, 'id' => array_values($messageIds)]);
    }

    /** POST /message/react — reação com emoji (vazio remove). */
    public function react(string $token, string $number, string $messageId, string $emoji, bool $fromMe = false): void
    {
        $this->call($token, 'post', '/message/react', ['number' => $number, 'id' => $messageId, 'reaction' => $emoji, 'fromMe' => $fromMe]);
    }

    /** POST /message/delete — apaga para todos (só mensagens enviadas pela instância). */
    public function deleteMessage(string $token, string $chat, string $messageId): void
    {
        $this->call($token, 'post', '/message/delete', ['chat' => $chat, 'messageId' => $messageId]);
    }

    /** POST /message/edit — edita o texto de uma mensagem enviada. */
    public function editMessage(string $token, string $chat, string $messageId, string $text): void
    {
        $this->call($token, 'post', '/message/edit', ['chat' => $chat, 'messageId' => $messageId, 'message' => $text]);
    }

    /** POST /message/presence — "composing", "recording" ou "paused". */
    public function presence(string $token, string $number, string $state = 'composing', int $delayMs = 0): void
    {
        $this->call($token, 'post', '/message/presence', [
            'number' => $number,
            'state' => $state === 'recording' ? 'composing' : $state,
            'isAudio' => $state === 'recording',
            'delay' => $delayMs,
        ]);
    }

    /** Chamada direta a qualquer rota da instância (funções de gestão). */
    public function request(string $token, string $method, string $path, array $payload = []): array
    {
        return $this->call($token, $method, $path, $payload);
    }

    /** Baixa um arquivo da API (ex.: gravação de chamada); null quando não existe. */
    public function download(string $token, string $path, int $maxBytes = 64 * 1024 * 1024): ?string
    {
        try {
            $res = $this->http($token)->timeout(120)->withHeaders(['Accept' => '*/*'])->get($path);
        } catch (ConnectionException $e) {
            throw new EvolutionGoException($e->getMessage(), 0, profile: $this->profile);
        }
        if ($res->status() === 404) {
            return null;
        }
        if ($res->failed()) {
            $this->decode($res);
        }
        $body = $res->body();

        return $body !== '' && strlen($body) <= $maxBytes ? $body : null;
    }

    // ------------------------------------------------------------- base

    private static function sendOptions(array $o, bool $flat = false): array
    {
        $out = [];
        if (! empty($o['id'])) {
            $out['id'] = (string) $o['id'];
        }
        if (! empty($o['delay'])) {
            $out['delay'] = (int) $o['delay'];
        }
        if (! empty($o['quoted_id'])) {
            if ($flat) {
                $out['quoted.messageId'] = (string) $o['quoted_id'];
                $out['quoted.participant'] = (string) ($o['quoted_participant'] ?? '');
            } else {
                $out['quoted'] = ['messageId' => (string) $o['quoted_id'], 'participant' => (string) ($o['quoted_participant'] ?? '')];
            }
        }

        return $out;
    }

    private function http(?string $key): PendingRequest
    {
        $req = Http::baseUrl($this->baseUrl)
            ->acceptJson()
            ->timeout($this->timeout)
            ->connectTimeout($this->connectTimeout)
            ->withUserAgent('OmniFlow/'.config('app.version', '1.0'));

        return $key !== null ? $req->withHeaders(['apikey' => $key]) : $req;
    }

    private function call(?string $key, string $method, string $path, array $payload = []): array
    {
        if ($key === '') {
            throw new EvolutionGoException('Chave da API não configurada', 401, profile: $this->profile);
        }
        try {
            $req = $this->http($key);
            $res = match ($method) {
                'get' => $req->get($path, $payload ?: null),
                'delete' => $payload ? $req->delete($path, $payload) : $req->delete($path),
                'put' => $req->asJson()->put($path, $payload),
                default => $req->asJson()->post($path, $payload ?: (object) []),
            };
        } catch (ConnectionException $e) {
            throw new EvolutionGoException($e->getMessage(), 0, profile: $this->profile);
        }

        return $this->decode($res);
    }

    private function decode(Response $res): array
    {
        $body = $res->json();
        if (! is_array($body)) {
            $body = ['raw' => $res->body()];
        }
        if ($res->failed()) {
            $message = (string) ($body['message'] ?? $body['error'] ?? ('HTTP '.$res->status()));
            if (isset($body['error'], $body['message']) && $body['error'] !== $body['message']) {
                $message = $body['error'].': '.$body['message'];
            }

            throw new EvolutionGoException($message, $res->status(), $body['code'] ?? null, $body, $this->profile);
        }

        return $body;
    }
}
