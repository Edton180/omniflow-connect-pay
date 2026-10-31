<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Payments;

use Illuminate\Support\Facades\Crypt;
use Throwable;

/**
 * Credenciais dos gateways: os campos secretos ficam cifrados no JSON
 * "config" (prefixo enc:) e nunca voltam para o navegador.
 */
final class GatewayConfig
{
    public const SECRETS = [
        'api_key', 'secret_key', 'access_token', 'client_secret', 'token', 'webhook_secret',
        'webhook_token', 'certificate', 'certificate_password', 'api_secret',
    ];

    private const PREFIX = 'enc:';

    /** Cifra os segredos novos; segredo vazio mantém o valor já salvo. */
    public static function protect(array $new, array $old = []): array
    {
        foreach (self::SECRETS as $key) {
            if (! array_key_exists($key, $new)) {
                if (isset($old[$key])) {
                    $new[$key] = $old[$key];
                }

                continue;
            }
            $value = is_string($new[$key]) ? trim($new[$key]) : $new[$key];
            if ($value === '' || $value === null) {
                if (isset($old[$key])) {
                    $new[$key] = $old[$key];
                } else {
                    unset($new[$key]);
                }

                continue;
            }
            if (is_string($value) && ! str_starts_with($value, self::PREFIX)) {
                $new[$key] = self::PREFIX.Crypt::encryptString($value);
            }
        }

        return $new;
    }

    /** Configuração em texto claro (só no servidor). */
    public static function reveal(array $config): array
    {
        foreach ($config as $key => $value) {
            if (is_string($value) && str_starts_with($value, self::PREFIX)) {
                try {
                    $config[$key] = Crypt::decryptString(substr($value, strlen(self::PREFIX)));
                } catch (Throwable) {
                    $config[$key] = null;
                }
            }
        }

        return $config;
    }

    /** Para a tela: segredos viram "configurado" sem expor o valor. */
    public static function mask(array $config): array
    {
        $set = [];
        foreach (self::SECRETS as $key) {
            if (! empty($config[$key])) {
                $set[] = $key;
            }
            unset($config[$key]);
        }
        $config['_secrets_set'] = $set;

        return $config;
    }

    public static function decode(mixed $config): array
    {
        if (is_array($config)) {
            return $config;
        }

        return is_string($config) ? (json_decode($config, true) ?: []) : [];
    }
}
