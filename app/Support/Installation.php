<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 * Desenvolvido por Edton Braz - https://www.linkedin.com/in/edton-braz-8b61732a0
 */

namespace App\Support;

use PDO;
use Throwable;

/**
 * Estado da instalação. O instalador do navegador cria storage/app/installed.json.
 * Docker e VPS são instalados pelo instalar.sh (nunca abrem o instalador do navegador).
 * Uma instalação antiga sem o arquivo, mas com banco e super administrador, é reconhecida
 * e o arquivo é criado na hora.
 */
final class Installation
{
    private static ?bool $complete = null;

    public static function file(): string
    {
        return storage_path('app/installed.json');
    }

    public static function isComplete(): bool
    {
        if (self::$complete !== null) {
            return self::$complete;
        }
        if (app()->environment('testing')) {
            return self::$complete = ! (bool) config('app.testing_not_installed', false);
        }
        if (is_file(self::file()) || in_array(config('app.install_mode'), ['docker', 'vps'], true)) {
            return self::$complete = true;
        }
        if (self::databaseAlreadyInstalled()) {
            self::markComplete(['detected' => true]);

            return true;
        }

        return self::$complete = false;
    }

    /** @param array<string, mixed> $data */
    public static function markComplete(array $data = []): void
    {
        $file = self::file();
        if (! is_dir(dirname($file))) {
            @mkdir(dirname($file), 0775, true);
        }
        @file_put_contents($file, json_encode($data + [
            'version' => config('app.version'),
            'installed_at' => now()->toIso8601String(),
        ], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
        self::$complete = true;
    }

    public static function forget(): void
    {
        self::$complete = null;
    }

    /** Banco configurado, com as tabelas do OmniFlow e um super administrador. */
    private static function databaseAlreadyInstalled(): bool
    {
        $c = config('database.connections.'.config('database.default'));
        if (($c['driver'] ?? '') !== 'mysql' || empty($c['database']) || empty($c['username'])) {
            return false;
        }
        try {
            $pdo = new PDO(
                sprintf('mysql:host=%s;port=%d;dbname=%s', $c['host'], (int) $c['port'], $c['database']),
                $c['username'], (string) $c['password'],
                [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_TIMEOUT => 2],
            );

            return $pdo->query("SELECT 1 FROM user_roles WHERE role = 'super_admin' LIMIT 1")->fetchColumn() !== false;
        } catch (Throwable) {
            return false;
        }
    }
}
