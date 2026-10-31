<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 * Desenvolvido por Edton Braz - https://www.linkedin.com/in/edton-braz-8b61732a0
 */

namespace App\Support;

use RuntimeException;

/** Atualiza chaves do arquivo .env preservando o restante do conteúdo. */
final class EnvironmentFile
{
    /** @param array<string, string|int|bool|null> $values */
    public static function set(array $values, ?string $path = null): void
    {
        $path ??= base_path('.env');
        if (! is_file($path) && is_file(base_path('.env.example'))) {
            copy(base_path('.env.example'), $path);
        }
        if (! is_writable($path)) {
            throw new RuntimeException(__('O arquivo .env não pode ser gravado. Ajuste as permissões e tente de novo.'));
        }
        $content = (string) file_get_contents($path);
        foreach ($values as $key => $value) {
            if (preg_match('/^[A-Z][A-Z0-9_]*$/', $key) !== 1) {
                throw new RuntimeException('Chave inválida: '.$key);
            }
            $line = $key.'='.self::encode($value);
            $pattern = '/^'.preg_quote($key, '/').'=.*$/m';
            $content = preg_match($pattern, $content) === 1
                ? (string) preg_replace_callback($pattern, static fn (): string => $line, $content)
                : rtrim($content, "\n")."\n".$line."\n";
        }
        file_put_contents($path, $content, LOCK_EX);
    }

    private static function encode(string|int|bool|null $value): string
    {
        if ($value === null) {
            return '';
        }
        if (is_bool($value)) {
            return $value ? 'true' : 'false';
        }
        $value = str_replace(["\r", "\n"], '', (string) $value);
        if ($value === '' || preg_match('/^[A-Za-z0-9_.\/:@-]+$/', $value) === 1) {
            return $value;
        }

        return '"'.addcslashes($value, '"\\$').'"';
    }
}
