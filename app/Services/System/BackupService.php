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
    public const KEEP = 7; // padrão; o painel mostra config('omniflow.backup_keep')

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
            $name = basename($file);
            $sum = is_file($file.'.sha256') ? trim((string) file_get_contents($file.'.sha256')) : null;
            $items[] = [
                'name' => $name,
                'type' => self::typeOf($name),
                'size' => (int) filesize($file),
                'created_at' => date(DATE_ATOM, (int) filemtime($file)),
                'sha256' => $sum ?: null,
                'uploaded' => str_contains($name, '-enviado-'),
            ];
        }
        usort($items, fn ($a, $b) => strcmp($b['created_at'], $a['created_at']));

        return $items;
    }

    /** banco | arquivos | completo | codigo, pelo nome do arquivo. */
    public static function typeOf(string $name): string
    {
        if (preg_match('/^omniflow-(completo|codigo|arquivos)-/', $name, $m)) {
            return $m[1];
        }
        if (str_ends_with($name, '.sql.gz')) {
            return 'banco';
        }
        // enviado pelo painel: .zip com manifest = completo, sem = arquivos
        return str_contains($name, '-enviado-completo-') ? 'completo' : 'arquivos';
    }

    /** Grava o SHA-256 ao lado do backup (conferido antes de restaurar). */
    private function seal(string $file): string
    {
        $sum = hash_file('sha256', $file);
        file_put_contents($file.'.sha256', $sum);

        return $sum;
    }

    /** Confere se o backup está íntegro (checksum e conteúdo). @return array{ok: bool, message: string} */
    public function verify(string $name): array
    {
        $path = $this->path($name);
        if (is_file($path.'.sha256') && trim((string) file_get_contents($path.'.sha256')) !== hash_file('sha256', $path)) {
            return ['ok' => false, 'message' => 'O arquivo foi alterado ou corrompido (o SHA-256 não confere).'];
        }
        if (str_ends_with($path, '.sql.gz')) {
            $gz = @gzopen($path, 'rb');
            if (! $gz) {
                return ['ok' => false, 'message' => 'Não é um .sql.gz válido.'];
            }
            $head = (string) gzread($gz, 4096);
            while (! gzeof($gz)) {
                if (gzread($gz, 1024 * 1024) === false) {
                    gzclose($gz);

                    return ['ok' => false, 'message' => 'O .sql.gz está truncado.'];
                }
            }
            gzclose($gz);
            if (! preg_match('/(CREATE TABLE|INSERT INTO|DROP TABLE)/i', $head.' ')) {
                // cabeçalhos longos: só exige que não esteja vazio
                if (trim($head) === '') {
                    return ['ok' => false, 'message' => 'O backup do banco está vazio.'];
                }
            }

            return ['ok' => true, 'message' => 'Backup do banco íntegro.'];
        }
        $zip = new ZipArchive;
        if ($zip->open($path, ZipArchive::CHECKCONS) !== true) {
            return ['ok' => false, 'message' => 'O .zip está corrompido.'];
        }
        $manifest = $zip->getFromName('manifest.json');
        $zip->close();
        if (self::typeOf($name) === 'completo') {
            $m = json_decode((string) $manifest, true);
            if (! is_array($m) || empty($m['database'])) {
                return ['ok' => false, 'message' => 'Backup completo sem manifest.json válido.'];
            }

            return ['ok' => true, 'message' => 'Backup completo íntegro (versão '.($m['version'] ?? '?').', '.($m['files'] ?? 0).' arquivos).'];
        }

        return ['ok' => true, 'message' => 'Arquivo .zip íntegro.'];
    }

    /** Caminho seguro de um backup pelo nome (nunca sai da pasta de backups). */
    public function path(string $name): string
    {
        if (! preg_match('/^omniflow-[a-z]+-(completo-)?\d{8}-\d{6}(-[a-z0-9]{4})?\.(sql\.gz|zip)$/', $name)) {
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
        $path = $this->path($name);
        @unlink($path);
        @unlink($path.'.sha256');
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
        $this->seal($file);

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
        $this->seal($file);

        return basename($file);
    }

    /**
     * Backup completo num arquivo só: banco (database.sql.gz), arquivos enviados (public/)
     * e manifest.json com versão, data, tabelas e SHA-256. É o que se usa para migrar de servidor.
     */
    public function full(): string
    {
        if (! class_exists(ZipArchive::class)) {
            throw new RuntimeException('A extensão zip do PHP não está ativa.');
        }
        @set_time_limit(0);
        $dbName = $this->database();
        $dbPath = $this->dir().'/'.$dbName;
        $file = $this->dir().'/omniflow-completo-'.date('Ymd-His').'-'.Str::lower(Str::random(4)).'.zip';
        $zip = new ZipArchive;
        if ($zip->open($file, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
            throw new RuntimeException('Não foi possível criar o arquivo do backup.');
        }
        $zip->addFile($dbPath, 'database.sql.gz');
        $count = 0;
        $root = storage_path('app/public');
        if (is_dir($root)) {
            $it = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($root, \FilesystemIterator::SKIP_DOTS));
            foreach ($it as $f) {
                if ($f->isFile()) {
                    $zip->addFile($f->getPathname(), 'public/'.ltrim(str_replace('\\', '/', substr($f->getPathname(), strlen($root))), '/'));
                    $count++;
                }
            }
        }
        $tables = [];
        foreach (DB::select('SELECT table_name AS t, table_rows AS r FROM information_schema.tables WHERE table_schema = DATABASE()') as $row) {
            $tables[$row->t] = (int) $row->r;
        }
        $zip->addFromString('manifest.json', json_encode([
            'app' => 'OmniFlow',
            'version' => config('app.version'),
            'created_at' => now()->utc()->toIso8601String(),
            'url' => config('app.url'),
            'database' => ['file' => 'database.sql.gz', 'sha256' => hash_file('sha256', $dbPath), 'tables' => count($tables), 'rows_estimate' => $tables],
            'files' => $count,
        ], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
        $zip->close();
        // o .sql.gz avulso fica só dentro do completo
        @unlink($dbPath);
        @unlink($dbPath.'.sha256');
        $this->seal($file);

        return basename($file);
    }

    /**
     * Recebe um backup enviado pelo painel (outro servidor ou cópia guardada no computador).
     * Aceita .sql.gz, .sql (compacta) e .zip (completo com manifest ou só arquivos).
     */
    public function import(string $tmpPath, string $originalName): string
    {
        $lower = strtolower($originalName);
        $stamp = date('Ymd-His').'-'.Str::lower(Str::random(4));
        if (str_ends_with($lower, '.sql.gz')) {
            $gz = @gzopen($tmpPath, 'rb');
            if (! $gz || gzread($gz, 16) === false) {
                throw new InvalidArgumentException('O arquivo .sql.gz está corrompido.');
            }
            gzclose($gz);
            $name = "omniflow-enviado-{$stamp}.sql.gz";
            rename($tmpPath, $this->dir().'/'.$name) || copy($tmpPath, $this->dir().'/'.$name);
        } elseif (str_ends_with($lower, '.sql')) {
            $name = "omniflow-enviado-{$stamp}.sql.gz";
            $in = fopen($tmpPath, 'rb');
            $out = gzopen($this->dir().'/'.$name, 'wb6');
            while (! feof($in)) {
                gzwrite($out, (string) fread($in, 1024 * 1024));
            }
            fclose($in);
            gzclose($out);
        } elseif (str_ends_with($lower, '.zip')) {
            $zip = new ZipArchive;
            if ($zip->open($tmpPath, ZipArchive::CHECKCONS) !== true) {
                throw new InvalidArgumentException('O .zip está corrompido.');
            }
            $full = $zip->locateName('manifest.json') !== false && $zip->locateName('database.sql.gz') !== false;
            $zip->close();
            $name = 'omniflow-enviado-'.($full ? 'completo-' : '').$stamp.'.zip';
            rename($tmpPath, $this->dir().'/'.$name) || copy($tmpPath, $this->dir().'/'.$name);
        } else {
            throw new InvalidArgumentException('Envie um backup .zip, .sql.gz ou .sql.');
        }
        @unlink($tmpPath);
        $this->seal($this->dir().'/'.$name);

        return $name;
    }

    /** Restaura os arquivos enviados (pasta public/ de um .zip) sem apagar o que já existe. */
    public function restoreFiles(string $zipPath): int
    {
        $zip = new ZipArchive;
        if ($zip->open($zipPath) !== true) {
            throw new RuntimeException('Não foi possível abrir o .zip.');
        }
        $root = storage_path('app/public');
        $n = 0;
        for ($i = 0; $i < $zip->numFiles; $i++) {
            $entry = (string) $zip->getNameIndex($i);
            if (! str_starts_with($entry, 'public/') || str_ends_with($entry, '/')) {
                continue;
            }
            $rel = substr($entry, 7);
            // bloqueia caminhos que tentam sair da pasta (../)
            if ($rel === '' || str_contains($rel, '..') || str_starts_with($rel, '/') || str_contains($rel, "\0")) {
                continue;
            }
            $dest = $root.'/'.$rel;
            @mkdir(dirname($dest), 0755, true);
            $in = $zip->getStream($entry);
            $out = fopen($dest, 'wb');
            if ($in && $out) {
                stream_copy_to_stream($in, $out);
                $n++;
            }
            $in && fclose($in);
            $out && fclose($out);
        }
        $zip->close();

        return $n;
    }

    /**
     * Restaura qualquer backup (banco, arquivos ou completo). Antes, salva o estado atual;
     * depois, aplica as migrations para o banco ficar no formato desta versão.
     * @return array{safety: string, message: string}
     */
    public function restoreAny(string $name): array
    {
        $check = $this->verify($name);
        if (! $check['ok']) {
            throw new InvalidArgumentException($check['message']);
        }
        $path = $this->path($name);
        $type = self::typeOf($name);
        @set_time_limit(0);
        if ($type === 'banco') {
            $safety = $this->restore($name);
            $this->afterRestore();

            return ['safety' => $safety, 'message' => 'Banco restaurado e atualizado para a versão '.config('app.version').'.'];
        }
        if ($type === 'arquivos') {
            $safety = $this->files();
            $n = $this->restoreFiles($path);

            return ['safety' => $safety, 'message' => "{$n} arquivos restaurados."];
        }
        if ($type === 'completo') {
            $zip = new ZipArchive;
            $zip->open($path);
            $m = json_decode((string) $zip->getFromName('manifest.json'), true) ?: [];
            if (! empty($m['version']) && version_compare((string) $m['version'], (string) config('app.version'), '>')) {
                $zip->close();
                throw new InvalidArgumentException('Este backup é da versão '.$m['version'].', mais nova que a instalada ('.config('app.version').'). Atualize o sistema antes de restaurar.');
            }
            $tmp = $this->dir().'/restore-'.Str::random(8).'.sql.gz';
            copy('zip://'.$path.'#database.sql.gz', $tmp);
            $zip->close();
            if (! empty($m['database']['sha256']) && hash_file('sha256', $tmp) !== $m['database']['sha256']) {
                @unlink($tmp);
                throw new InvalidArgumentException('O banco dentro do backup completo está corrompido.');
            }
            $safety = $this->full();
            try {
                if (! $this->mysqlClient($tmp)) {
                    $this->phpRestore($tmp);
                }
            } finally {
                @unlink($tmp);
            }
            $n = $this->restoreFiles($path);
            $this->afterRestore();

            return ['safety' => $safety, 'message' => "Backup completo restaurado: banco e {$n} arquivos (versão de origem ".($m['version'] ?? '?').')'];
        }
        throw new InvalidArgumentException('Este tipo de backup não é restaurável pelo painel.');
    }

    /** Depois de restaurar um banco antigo: migrations novas e caches limpos. */
    private function afterRestore(): void
    {
        \Illuminate\Support\Facades\Artisan::call('migrate', ['--force' => true]);
        \Illuminate\Support\Facades\Artisan::call('optimize:clear');
    }

    /** Apaga os mais antigos, mantendo os últimos $keep de cada tipo. */
    public function prune(int $keep = self::KEEP): int
    {
        $removed = 0;
        // envios pela metade com mais de um dia
        foreach (glob($this->dir().'/tmp/*.part*') ?: [] as $part) {
            if (time() - (int) filemtime($part) > 86400) {
                @unlink($part);
            }
        }
        foreach (['banco', 'arquivos', 'completo', 'codigo'] as $type) {
            // backups enviados pelo painel não são apagados automaticamente
            $list = array_values(array_filter($this->list(), fn ($b) => $b['type'] === $type && ! $b['uploaded']));
            foreach (array_slice($list, $keep) as $old) {
                @unlink($this->dir().'/'.$old['name']);
                @unlink($this->dir().'/'.$old['name'].'.sha256');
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
