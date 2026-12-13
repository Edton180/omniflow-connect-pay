<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Support;

/**
 * Quais endereços podem informar o IP real do visitante (X-Forwarded-For) e o https.
 *
 *   auto (padrão, e também o antigo "*")  própria máquina, redes internas (Docker, Caddy, Nginx) e Cloudflare
 *   cloudflare                            só a Cloudflare (mais a própria máquina)
 *   any                                   qualquer endereço (só quando o servidor aceita conexões apenas do proxy)
 *   lista separada por vírgula            endereços ou faixas (ex.: 10.0.0.5,172.18.0.0/16)
 */
final class TrustedProxies
{
    public const LOCAL = ['127.0.0.1', '::1', '10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', 'fc00::/7'];

    /** Faixas publicadas em https://www.cloudflare.com/ips/ */
    public const CLOUDFLARE = [
        '173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18',
        '108.162.192.0/18', '190.93.240.0/20', '188.114.96.0/20', '197.234.240.0/22', '198.41.128.0/17',
        '162.158.0.0/15', '104.16.0.0/13', '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22',
        '2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32', '2405:8100::/32',
        '2a06:98c0::/29', '2c0f:f248::/32',
    ];

    /** @return string|array<int, string> */
    public static function resolve(mixed $value): string|array
    {
        $value = strtolower(trim((string) $value));

        return match ($value) {
            '', '*', 'auto' => array_merge(self::LOCAL, self::CLOUDFLARE),
            'cloudflare' => array_merge(['127.0.0.1', '::1'], self::CLOUDFLARE),
            'any', '**' => '*',
            default => array_values(array_filter(array_map('trim', explode(',', $value)))),
        };
    }
}
