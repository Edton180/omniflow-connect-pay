<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Jobs;

use App\Data\Store;
use App\Services\Channels\ChannelAdmin;
use App\Services\Channels\ChannelManager;
use App\Support\MediaStorage;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Busca a foto de perfil do contato pela API do canal e guarda uma cópia neste servidor (os
 * endereços do WhatsApp e da Meta expiram em poucos dias).
 *
 * - Evolution Go: POST /user/avatar. Z-API: GET /profile-picture. Telegram: getUserProfilePhotos.
 *   Facebook/Instagram: campo profile_pic do perfil.
 * - WhatsApp oficial (Cloud API) e Twilio não têm API de foto de perfil: o contato fica com as
 *   iniciais.
 *
 * Roda na primeira mensagem do contato e depois no máximo uma vez a cada REFRESH_DAYS.
 */
class RefreshContactAvatar implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public const REFRESH_DAYS = 7;

    public int $tries = 1;

    public int $timeout = 60;

    public function __construct(public readonly string $channelId, public readonly string $contactId)
    {
        $this->afterCommit();
    }

    /** Agenda a busca se o contato não tem foto ou se a última conferência já passou do prazo. */
    public static function maybeQueue(array $channel, array $contact): void
    {
        if (! self::channelHasPhotos($channel)) {
            return;
        }
        $meta = is_array($contact['metadata'] ?? null) ? $contact['metadata'] : [];
        $checked = $meta['avatar_checked_at'] ?? null;
        $fresh = $checked && Carbon::parse($checked)->gt(now()->subDays(self::REFRESH_DAYS));
        if ($fresh && ! empty($contact['avatar_url'])) {
            return;
        }
        // Sem foto: tenta de novo no máximo uma vez por dia (o contato pode ter foto só para contatos)
        if ($fresh && Carbon::parse($checked)->gt(now()->subDay())) {
            return;
        }
        if (! Cache::add('avatar-check:'.$contact['id'], 1, 600)) {
            return;
        }
        $job = new self($channel['id'], $contact['id']);
        config('queue.default') === 'sync' && ! app()->runningInConsole() ? dispatch($job)->afterResponse() : dispatch($job);
    }

    public static function channelHasPhotos(array $channel): bool
    {
        return in_array($channel['type'] ?? '', ['evolution_go', 'whatsapp_bob', 'zapi', 'telegram', 'facebook', 'instagram'], true);
    }

    public function handle(ChannelManager $channels): void
    {
        $db = Store::system();
        $channel = $db->find('channels', $this->channelId);
        $contact = $db->find('contacts', $this->contactId);
        if (! $channel || ! $contact || ! ChannelManager::supports($channel['type'])) {
            return;
        }
        $driver = $channels->driver($channel['type']);
        if (! $driver instanceof ChannelAdmin || ! in_array('contact_photo', $driver->adminActions($channel), true)) {
            return;
        }
        $meta = is_array($contact['metadata'] ?? null) ? $contact['metadata'] : [];
        $patch = [];
        try {
            $url = $driver->admin($channel, 'contact_photo', [], $contact)['url'] ?? null;
            if ($url) {
                $stored = $this->store((string) $url, $contact);
                if ($stored) {
                    $patch['avatar_url'] = $stored;
                    $patch['profile_picture_url'] = $stored;
                }
            }
        } catch (Throwable $e) {
            Log::info('Foto de perfil indisponível', ['contact_id' => $contact['id'], 'channel' => $channel['type'], 'error' => $e->getMessage()]);
        }
        $patch['metadata'] = array_merge($meta, ['avatar_checked_at' => now()->utc()->toIso8601String()]);
        $db->update('contacts', $contact['id'], $patch);
    }

    /** Copia a foto para /files/avatars (o arquivo deste servidor já está guardado). */
    private function store(string $url, array $contact): ?string
    {
        if (MediaStorage::localPath($url)) {
            return $url;
        }
        if (! preg_match('#^https?://#i', $url)) {
            return null;
        }
        $res = Http::timeout(20)->get($url);
        $mime = strtolower(trim(explode(';', (string) $res->header('Content-Type'))[0]));
        if (! $res->successful() || ! str_starts_with($mime, 'image/') || strlen($res->body()) > 5 * 1024 * 1024) {
            return null;
        }
        $old = $contact['avatar_url'] ?? null;
        if ($old && ($oldPath = MediaStorage::localPath($old)) && sha1(MediaStorage::disk()->get($oldPath)) === sha1($res->body())) {
            return $old; // mesma foto: não duplica o arquivo
        }
        [, $public] = MediaStorage::put('avatars', 'contatos/'.$contact['tenant_id'], $res->body(), $mime);
        if ($old && ($oldPath = MediaStorage::localPath($old)) && str_starts_with($oldPath, 'avatars/contatos/')) {
            MediaStorage::disk()->delete($oldPath);
        }

        return $public;
    }
}
