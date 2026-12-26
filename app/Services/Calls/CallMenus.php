<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Calls;

use App\Data\Store;
use App\Jobs\CallMenuTimeout;
use App\Services\AI\AiProviders;
use App\Services\Channels\BusinessHours;
use App\Services\Channels\ChannelManager;
use App\Services\WhatsappBob\WhatsappBobService;
use App\Support\MediaStorage;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use RuntimeException;

/**
 * Menu de voz das ligações recebidas pela API WhatsApp BOB: a BOB atende e toca a saudação
 * enquanto a equipe não atende. Fora do horário, sem atendente disponível ou passado o tempo de
 * espera, toca a mensagem de indisponível, desliga e manda a mensagem na conversa.
 * O WhatsApp não tem teclas nas ligações: as opções ficam na mensagem da conversa.
 */
class CallMenus
{
    public const MAX = 10;

    /** Voz e modelo da OpenAI para "criar o áudio com IA". */
    public const TTS_MODEL = 'gpt-4o-mini-tts';

    public const TTS_VOICES = ['coral', 'alloy', 'ash', 'ballad', 'echo', 'sage', 'shimmer', 'verse'];

    public function __construct(private readonly WhatsappBobService $bob) {}

    /** Menu ligado no canal (config.call_menu_id), se existir. */
    public static function forChannel(array $channel): ?array
    {
        $id = $channel['config']['call_menu_id'] ?? null;

        return $id ? Store::system()->first('call_menus', ['id' => $id, 'tenant_id' => $channel['tenant_id']]) : null;
    }

    /** Ligação recebida começou a tocar. */
    public function onRinging(array $channel, array $call): void
    {
        if ($call['direction'] !== 'inbound' || CallService::isMeta($channel) || ! ($menu = self::forChannel($channel))) {
            return;
        }
        if (! BusinessHours::isOpen($channel) || BusinessHours::isHoliday($channel['tenant_id']) || ! $this->anyoneOnline($channel)) {
            $this->unavailable($channel, $call, $menu);

            return;
        }
        if (! empty($menu['greeting_audio_url']) && $this->play($channel, $call, $menu['greeting_audio_url'], false)) {
            Store::system()->update('calls', $call['id'], ['menu_state' => 'greeting']);
        }
        // Sem fila (sync) não dá para esperar: a BOB desliga sozinha depois de 10 min sem atendente
        if (config('queue.default') !== 'sync') {
            CallMenuTimeout::dispatch($call['id'])->delay(now()->addSeconds(max(10, min(300, (int) ($menu['wait_seconds'] ?? 45)))));
        }
    }

    /** Passou o tempo de espera: se ninguém atendeu, encerra com a mensagem de indisponível. */
    public function timeout(string $callId): void
    {
        $call = Store::system()->find('calls', $callId);
        if (! $call || $call['status'] !== 'ringing') {
            return;
        }
        $channel = Store::system()->find('channels', $call['channel_id']);
        if ($channel && ($menu = self::forChannel($channel))) {
            $this->unavailable($channel, $call, $menu);
        }
    }

    /** Toca o indisponível e desliga (sem áudio: recusa a ligação). */
    private function unavailable(array $channel, array $call, array $menu): void
    {
        Store::system()->update('calls', $call['id'], ['menu_state' => 'unavailable']);
        if (empty($menu['unavailable_audio_url']) || ! $this->play($channel, $call, $menu['unavailable_audio_url'], true)) {
            try {
                $this->bob->clientFor($channel)->request($this->bob->token($channel), 'post', '/call/reject', ['callId' => $call['external_call_id']]);
            } catch (\Throwable $e) {
                Log::info('Ligação não recusada pelo menu de voz', ['call' => $call['id'], 'error' => $e->getMessage()]);
            }
        }
    }

    /** Ligação encerrada sem atendente depois do menu: manda a mensagem na conversa. */
    public static function afterMissed(array $call, ?array $ticket): void
    {
        if (($call['menu_state'] ?? null) !== 'unavailable' || ! $ticket || ! empty($call['answered_at'])) {
            return;
        }
        $channel = Store::system()->find('channels', $call['channel_id']);
        $menu = $channel ? self::forChannel($channel) : null;
        if ($menu && trim((string) $menu['chat_message']) !== '') {
            app(ChannelManager::class)->reply($ticket, (string) $menu['chat_message']);
        }
    }

    private function play(array $channel, array $call, string $url, bool $hangup): bool
    {
        // Vai o próprio arquivo (base64): a BOB pode não alcançar o endereço público deste servidor
        $path = MediaStorage::localPath($url);
        $audio = $path ? 'data:audio/mpeg;base64,'.base64_encode(MediaStorage::disk()->get($path)) : $url;
        try {
            $this->bob->clientFor($channel)->request($this->bob->token($channel), 'post', '/call/play',
                ['callId' => $call['external_call_id'], 'audio' => $audio, 'hangup' => $hangup]);

            return true;
        } catch (\Throwable $e) {
            Log::warning('Menu de voz não tocou', ['call' => $call['id'], 'error' => $e->getMessage()]);

            return false;
        }
    }

    /** Algum atendente que recebe ligações do canal está on-line agora? */
    private function anyoneOnline(array $channel): bool
    {
        $q = DB::table('user_presence')->where('tenant_id', $channel['tenant_id'])->where('is_online', true)
            ->where(fn ($w) => $w->whereNull('status')->orWhere('status', '!=', 'paused'))
            ->where('last_seen', '>=', now()->subMinutes(2));
        if ($agents = CallService::agents($channel)) {
            $q->whereIn('user_id', $agents);
        }

        return $q->exists();
    }

    /** Cria o áudio do texto com a chave da OpenAI da empresa e devolve o endereço do arquivo. */
    public function speech(string $tenantId, string $text, string $voice = 'coral'): string
    {
        $text = trim($text);
        if ($text === '' || mb_strlen($text) > 500) {
            throw new RuntimeException('Escreva o texto do áudio (até 500 caracteres).');
        }
        $stored = DB::table('ai_configs')->where('tenant_id', $tenantId)->where('provider', 'openai')->where('is_active', true)->value('api_key_encrypted');
        $key = AiProviders::key($stored) ?? throw new RuntimeException('Para criar o áudio com IA, cadastre uma chave da OpenAI em Configurações › IA. Ou envie um arquivo de áudio.');
        try {
            $res = Http::timeout(60)->withToken($key)->post('https://api.openai.com/v1/audio/speech', [
                'model' => self::TTS_MODEL, 'voice' => in_array($voice, self::TTS_VOICES, true) ? $voice : 'coral',
                'input' => $text, 'response_format' => 'mp3',
                'instructions' => 'Fale em português do Brasil, com tom cordial e calmo de atendimento por telefone.',
            ]);
        } catch (ConnectionException) {
            throw new RuntimeException('A IA demorou para responder. Tente de novo.');
        }
        if (! $res->successful() || $res->body() === '') {
            throw new RuntimeException('A IA não conseguiu criar o áudio: '.mb_substr((string) ($res->json('error.message') ?? $res->status()), 0, 200));
        }
        [, $url] = MediaStorage::put('ticket-media', $tenantId, $res->body(), 'audio/mpeg', 'menu-de-voz.mp3');

        return $url;
    }
}
