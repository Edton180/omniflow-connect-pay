<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\System;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use InvalidArgumentException;
use RuntimeException;
use Symfony\Component\Process\ExecutableFinder;
use Symfony\Component\Process\Process;
use ZipArchive;

/**
 * Backups em storage/app/private/backups, em qualquer tipo de instalação (Docker, VPS, cPanel,
 * computador): o banco vai para .sql.gz (mysqldump quando existe, senão exportação pelo próprio PHP)
 * e os arquivos enviados (storage/app/public) para .zip.
 */
class BackupService
{
    public const KEEP = 7;

    public function dir(): string
    {
        $dir = storage_path('app/private/backups');
        if (! is_dir($dir)) {
            @mkdir($dir, 0750, true);
        }

        return $dir;
    }

    /** @return list<array{name: string, type: string, size: int, created_at: string}> */
    public function list(): array
    {
        $items = [];
        foreach (glob($this->dir().'/omniflow-*.{sql.gz,zip}', GLOB_BRACE) ?: [] as $file) {
            $items[] = [
                'name' => basename($file),
                'type' => str_ends_with($file, '.zip') ? 'arquivos' : 'banco',
                'size' => (int) filesize($file),
                'created_at' => date(DATE_ATOM, (int) filemtime($file)),
            ];
        }
        usort($items, fn ($a, $b) => strcmp($b['created_at'], $a['created_at']));

        return $items;
    }

    /** Caminho seguro de um backup pelo nome (nunca sai da pasta de backups). */
    public function path(string $name): string
    {
        if (! preg_match('/^omniflow-[a-z]+-\d{8}-\d{6}(-[a-z0-9]{4})?\.(sql\.gz|zip)$/', $name)) {
            throw new InvalidArgumentException('Nome de backup inválido.');
        }
        $path = $this->dir().'/'.$name;
        if (! is_file($path)) {
            throw new InvalidArgumentException('Backup não encontrado.');
        }

        return $path;
    }

    public function delete(string $name): void
    {
        @unlink($this->path($name));
    }

    /** Banco de dados inteiro em .sql.gz. */
    public function database(): string
    {
        @set_time_limit(0);
        $file = $this->dir().'/omniflow-banco-'.date('Ymd-His').'-'.Str::lower(Str::random(4)).'.sql.gz';
        $c = config('database.connections.'.config('database.default'));
        if (($c['driver'] ?? '') !== 'mysql') {
            throw new RuntimeException('O backup automático é para MySQL/MariaDB.');
        }
        if (! $this->mysqldump($c, $file)) {
            $this->phpDump($file);
        }
        if (! is_file($file) || filesize($file) < 20) {
            @unlink($file);
            throw new RuntimeException('O backup do banco ficou vazio. Veja storage/logs/laravel.log.');
        }

        return basename($file);
    }

    /** Arquivos enviados (avatares, logos, mídias das conversas, comprovantes) em .zip. */
    public function files(): string
    {
        if (! class_exists(ZipArchive::class)) {
            throw new RuntimeException('A extensão zip do PHP não está ativa.');
        }
        @set_time_limit(0);
        $file = $this->dir().'/omniflow-arquivos-'.date('Ymd-His').'-'.Str::lower(Str::random(4)).'.zip';
        $zip = new ZipArchive;
        if ($zip->open($file, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
            throw new RuntimeException('Não foi possível criar o arquivo do backup.');
        }
        $root = storage_path('app/public');
        $zip->addEmptyDir('public');
        if (is_dir($root)) {
            $it = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($root, \FilesystemIterator::SKIP_DOTS));
            foreach ($it as $f) {
                if ($f->isFile()) {
                    $zip->addFile($f->getPathname(), 'public/'.ltrim(substr($f->getPathname(), strlen($root)), '/'));
                }
            }
        }
        $zip->close();

        return basename($file);
    }

    /** Apaga os mais antigos, mantendo os últimos $keep de cada tipo. */
    public function prune(int $keep = self::KEEP): int
    {
        $removed = 0;
        foreach (['banco', 'arquivos'] as $type) {
            $list = array_values(array_filter($this->list(), fn ($b) => $b['type'] === $type));
            foreach (array_slice($list, $keep) as $old) {
                @unlink($this->dir().'/'.$old['name']);
                $removed++;
            }
        }

        return $removed;
    }

    /** Restaura um backup do banco (.sql.gz). Antes, faz um backup do estado atual. */
    public function restore(string $name): string
    {
        $path = $this->path($name);
        if (! str_ends_with($path, '.sql.gz')) {
            throw new InvalidArgumentException('Escolha um backup do banco (.sql.gz).');
        }
        $safety = $this->database();
        @set_time_limit(0);
        if (! $this->mysqlClient($path)) {
            $this->phpRestore($path);
        }

        return $safety;
    }

    /** Restaura com o cliente mysql quando existe (mais robusto). */
    private function mysqlClient(string $path): bool
    {
        $c = config('database.connections.'.config('database.default'));
        $bin = (new ExecutableFinder)->find('mysql') ?? (new ExecutableFinder)->find('mariadb');
        if ($bin === null || ! function_exists('proc_open')) {
            return false;
        }
        $process = new Process([$bin, '--default-character-set=utf8mb4', '-h', (string) $c['host'], '-P', (string) $c['port'], '-u', (string) $c['username'], (string) $c['database']],
            null, ['MYSQL_PWD' => (string) $c['password']], null, 3600);
        $gz = gzopen($path, 'rb');
        $input = new \Symfony\Component\Process\InputStream;
        $process->setInput($input);
        $process->start();
        while (! gzeof($gz)) {
            $input->write((string) gzread($gz, 1024 * 1024));
        }
        gzclose($gz);
        $input->close();
        $process->wait();
        if (! $process->isSuccessful()) {
            throw new RuntimeException('O mysql recusou o backup: '.mb_substr(trim($process->getErrorOutput()), 0, 300));
        }

        return true;
    }

    /** Restauração pelo PHP (hospedagens sem o cliente mysql), com suporte a DELIMITER. */
    private function phpRestore(string $path): void
    {
        $pdo = DB::connection()->getPdo();
        $pdo->exec('SET FOREIGN_KEY_CHECKS=0');
        $delimiter = ';';
        $sql = '';
        try {
            $gz = gzopen($path, 'rb');
            while (! gzeof($gz)) {
                $line = gzgets($gz, 16 * 1024 * 1024);
                if ($line === false) {
                    break;
                }
                $trim = trim($line);
                if ($sql === '' && ($trim === '' || str_starts_with($trim, '-- ') || $trim === '--')) {
                    continue;
                }
                if ($sql === '' && preg_match('/^DELIMITER\s+(\S+)/i', $trim, $m)) {
                    $delimiter = $m[1];

                    continue;
                }
                $sql .= $line;
                if (str_ends_with(rtrim($line), $delimiter)) {
                    $statement = substr(rtrim($sql), 0, -strlen($delimiter));
                    if (trim($statement) !== '') {
                        $pdo->exec($statement);
                    }
                    $sql = '';
                }
            }
            gzclose($gz);
        } finally {
            $pdo->exec('SET FOREIGN_KEY_CHECKS=1');
        }
    }

    private function mysqldump(array $c, string $file): bool
    {
        $bin = (new ExecutableFinder)->find('mysqldump') ?? (new ExecutableFinder)->find('mariadb-dump');
        if ($bin === null || ! function_exists('proc_open')) {
            return false;
        }
        $args = [$bin, '--single-transaction', '--quick', '--no-tablespaces', '--default-character-set=utf8mb4',
            '-h', (string) $c['host'], '-P', (string) $c['port'], '-u', (string) $c['username'], (string) $c['database']];
        $process = new Process($args, null, ['MYSQL_PWD' => (string) $c['password']], null, 3600);
        $gz = gzopen($file, 'wb6');
        $process->run(function ($type, $buffer) use ($gz) {
            if ($type === Process::OUT) {
                gzwrite($gz, $buffer);
            }
        });
        gzclose($gz);
        if (! $process->isSuccessful()) {
            report(new RuntimeException('mysqldump falhou: '.mb_substr($process->getErrorOutput(), 0, 300)));
            @unlink($file);

            return false;
        }

        return true;
    }

    /** Exportação pelo PHP (hospedagens sem mysqldump). */
    private function phpDump(string $file): void
    {
        $pdo = DB::connection()->getPdo();
        $gz = gzopen($file, 'wb6');
        gzwrite($gz, "-- OmniFlow backup ".date(DATE_ATOM)."\nSET NAMES utf8mb4;\nSET FOREIGN_KEY_CHECKS=0;\n");
        $tables = $pdo->query("SHOW FULL TABLES WHERE Table_type = 'BASE TABLE'")->fetchAll(\PDO::FETCH_NUM);
        foreach ($tables as [$table]) {
            $q = '`'.str_replace('`', '``', $table).'`';
            $create = $pdo->query("SHOW CREATE TABLE {$q}")->fetch(\PDO::FETCH_NUM)[1];
            gzwrite($gz, "\nDROP TABLE IF EXISTS {$q};\n{$create};\n");
            $stmt = $pdo->query("SELECT * FROM {$q}", \PDO::FETCH_NUM);
            $stmt->setFetchMode(\PDO::FETCH_NUM);
            $rows = [];
            foreach ($stmt as $row) {
                $rows[] = '('.implode(',', array_map(fn ($v) => $v === null ? 'NULL' : $pdo->quote((string) $v), $row)).')';
                if (count($rows) >= 200) {
                    gzwrite($gz, "INSERT INTO {$q} VALUES\n".implode(",\n", $rows).";\n");
                    $rows = [];
                }
            }
            if ($rows) {
                gzwrite($gz, "INSERT INTO {$q} VALUES\n".implode(",\n", $rows).";\n");
            }
        }
        foreach ($pdo->query("SHOW FULL TABLES WHERE Table_type = 'VIEW'")->fetchAll(\PDO::FETCH_NUM) as [$view]) {
            $q = '`'.str_replace('`', '``', $view).'`';
            $create = (string) $pdo->query("SHOW CREATE VIEW {$q}")->fetch(\PDO::FETCH_NUM)[1];
            // Sem DEFINER: a hospedagem pode não ter o mesmo usuário
            $create = (string) preg_replace('/DEFINER=`[^`]*`@`[^`]*`\s*/', '', $create);
            gzwrite($gz, "\nDROP VIEW IF EXISTS {$q};\n{$create};\n");
        }
        gzwrite($gz, "SET FOREIGN_KEY_CHECKS=1;\n");
        gzclose($gz);
    }
}
