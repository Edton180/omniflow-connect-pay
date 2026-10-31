<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Channels;

use App\Data\Store;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Support\Facades\Crypt;

/**
 * Segredos de um canal (tokens, chaves) guardados criptografados com a APP_KEY na
 * coluna channels.credentials_encrypted. Nunca vão para a coluna config, que é
 * lida pelas telas.
 */
class ChannelCredentials
{
    public static function get(array $channel): array
    {
        $raw = $channel['credentials_encrypted'] ?? null;
        if (! $raw) {
            return [];
        }
        try {
            $data = json_decode(Crypt::decryptString($raw), true);
        } catch (DecryptException) {
            return [];
        }

        return is_array($data) ? $data : [];
    }

    /** Mescla e grava. Devolve o canal atualizado. */
    public static function put(array $channel, array $values): array
    {
        $current = self::get($channel);
        foreach ($values as $k => $v) {
            if ($v === null) {
                unset($current[$k]);
            } else {
                $current[$k] = $v;
            }
        }
        $encrypted = $current ? Crypt::encryptString(json_encode($current, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)) : null;

        return Store::system()->update('channels', $channel['id'], ['credentials_encrypted' => $encrypted]) ?? $channel;
    }
}
