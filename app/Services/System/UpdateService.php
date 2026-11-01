<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\System;

use App\Support\Audit;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use RuntimeException;
use Symfony\Component\Process\PhpExecutableFinder;
use Symfony\Component\Process\Process;
use Throwable;
use ZipArchive;

/**
 * Atualização segura a partir do pacote publicado no GitHub (omniflow.zip de cada versão).
 *
 * Sem tirar o sistema do ar: os webhooks dos canais continuam sendo recebidos e as conexões
 * (Evolution Go, Meta, Telegram, Z-API...) não são tocadas. Só a fila pausa por alguns segundos
 * enquanto os arquivos são trocados e volta sozinha com o código novo.
 *
 * Etapas: confere o ambiente → baixa e confere o SHA-256 → extrai numa pasta temporária e valida →
 * backup do banco + cópia dos arquivos que serão substituídos → troca os arquivos (um a um, de forma
 * atômica) → migrations, dados padrão e caches → reinicia a fila. Se algo falhar, volta os arquivos
 * e, se a migration tiver falhado, o banco.
 */
class UpdateService
{
    /** Nunca são sobrescritos por uma atualização. */
    private const KEEP = ['.env', 'storage/', 'public/storage', 'bootstrap/cache/', '.git/', 'node_modules/', 'public/hot', 'public/.htaccess.local'];

    /** Pasta da instalação a atualizar (testes usam uma pasta temporária). */
    public ?string $target = null;

    /** Etapa pós-troca (migrations e caches); testes podem substituir. */
    public $after = null;

    public function __construct(private readonly BackupService $backups) {}

    private function path(string $rel = ''): string
    {
        return rtrim($this->target ?? base_path(), '/').($rel !== '' ? '/'.$rel : '');
    }

    public function dir(): string
    {
        $dir = storage_path('app/private/update');
        if (! is_dir($dir)) {
            @mkdir($dir, 0750, true);
        }

        return $dir;
    }

    /** Há uma atualização em andamento? (consultado pela fila a cada volta: precisa ser barato) */
    public static function updating(): bool
    {
        $lock = storage_path('app/private/update/lock');
        if (! is_file($lock)) {
            return false;
        }
        // trava esquecida (processo morreu): libera depois de 30 minutos
        if (time() - (int) @filemtime($lock) > 1800) {
            @unlink($lock);

            return false;
        }

        return true;
    }

    /** docker | vps-git | pacote (cPanel, hospedagem, Windows, VPS sem git) */
    public function installType(): string
    {
        if (config('app.install_mode') === 'docker' || is_file('/.dockerenv')) {
            return 'docker';
        }

        return is_dir(base_path('.git')) ? 'git' : 'pacote';
    }

    public function status(bool $refresh = false): array
    {
        $type = $this->installType();
        $latest = null;
        $error = null;
        try {
            $latest = $this->latestRelease($refresh);
        } catch (Throwable $e) {
            $error = $e->getMessage();
        }
        $current = (string) config('app.version');
        $pending = [];
        try {
            $ran = DB::table('migrations')->pluck('migration')->all();
            foreach (glob(database_path('migrations/*.php')) ?: [] as $f) {
                if (! in_array(basename($f, '.php'), $ran, true)) {
                    $pending[] = basename($f, '.php');
                }
            }
        } catch (Throwable) {
        }

        return [
            'current' => $current,
            'latest' => $latest,
            'available' => $latest && version_compare(ltrim($latest['version'], 'v'), $current, '>'),
            'install_type' => $type,
            'can_apply' => $type === 'pacote' && class_exists(ZipArchive::class) && is_writable(base_path('app')),
            'how_to' => match ($type) {
                'docker' => 'sudo bash instalar.sh --atualizar (na pasta do OmniFlow)',
                'git' => 'sudo bash instalar.sh --atualizar (faz backup, baixa a versão nova e aplica)',
                default => 'Pelo botão "Atualizar agora" ou: php artisan omniflow:atualizar --github',
            },
            'pending_migrations' => $pending,
            'progress' => $this->progress(),
            'history' => $this->history(),
            'error' => $error,
        ];
    }

    /** Última versão publicada no GitHub (guardada por 30 minutos). */
    public function latestRelease(bool $refresh = false): ?array
    {
        $repo = (string) config('omniflow.update_repo');
        if (! preg_match('#^[\w.-]+/[\w.-]+$#', $repo)) {
            return null;
        }
        $key = 'omniflow:latest-release';
        if ($refresh) {
            Cache::forget($key);
        }

        return Cache::remember($key, 1800, function () use ($repo) {
            $res = $this->github()->get("https://api.github.com/repos/{$repo}/releases/latest");
            if ($res->status() === 404) {
                return null; // nenhuma versão publicada ainda (ou repositório privado sem token)
            }
            if (! $res->successful()) {
                throw new RuntimeException('GitHub respondeu HTTP '.$res->status().' ao consultar a versão mais nova.');
            }
            $r = $res->json();
            $asset = collect($r['assets'] ?? [])->firstWhere('name', config('omniflow.update_asset'));
            $sum = collect($r['assets'] ?? [])->firstWhere('name', config('omniflow.update_asset').'.sha256');

            return [
                'version' => ltrim((string) ($r['tag_name'] ?? ''), 'v'),
                'name' => $r['name'] ?? $r['tag_name'] ?? '',
                'notes' => mb_substr((string) ($r['body'] ?? ''), 0, 20000),
                'published_at' => $r['published_at'] ?? null,
                'url' => $r['html_url'] ?? null,
                'asset' => $asset ? ['api_url' => $asset['url'], 'download_url' => $asset['browser_download_url'], 'size' => $asset['size']] : null,
                'sha256_asset' => $sum ? ['api_url' => $sum['url'], 'download_url' => $sum['browser_download_url']] : null,
            ];
        });
    }

    private function github()
    {
        $h = Http::withHeaders(['Accept' => 'application/vnd.github+json', 'User-Agent' => 'OmniFlow-Updater'])->timeout(30);
        if ($token = config('omniflow.update_token')) {
            $h = $h->withToken((string) $token);
        }

        return $h;
    }

    /** Baixa o pacote da versão mais nova e confere o SHA-256 publicado junto. */
    public function download(): array
    {
        $r = $this->latestRelease(true);
        if (! $r || ! $r['asset']) {
            throw new RuntimeException('A versão mais nova não tem o pacote '.config('omniflow.update_asset').' publicado.');
        }
        $file = $this->dir().'/omniflow-'.$r['version'].'.zip';
        $private = (bool) config('omniflow.update_token');
        $res = $private
            ? $this->github()->withHeaders(['Accept' => 'application/octet-stream'])->withOptions(['sink' => $file])->timeout(900)->get($r['asset']['api_url'])
            : Http::withOptions(['sink' => $file])->timeout(900)->get($r['asset']['download_url']);
        if (! $res->successful() || ! is_file($file) || filesize($file) < 1024) {
            @unlink($file);
            throw new RuntimeException('Não foi possível baixar o pacote (HTTP '.$res->status().').');
        }
        if ($r['sha256_asset']) {
            $sumRes = $private
                ? $this->github()->withHeaders(['Accept' => 'application/octet-stream'])->get($r['sha256_asset']['api_url'])
                : Http::timeout(30)->get($r['sha256_asset']['download_url']);
            $expected = strtolower(substr(trim((string) $sumRes->body()), 0, 64));
            if (! hash_equals($expected, hash_file('sha256', $file))) {
                @unlink($file);
                throw new RuntimeException('O pacote baixado não confere com o SHA-256 publicado. Nada foi alterado.');
            }
        }

        return ['file' => $file, 'version' => $r['version']];
    }

    // ------------------------------------------------------------------ aplicar

    /**
     * Aplica um pacote .zip. $after: função que roda migrations/caches (em processo novo, com o código novo).
     */
    public function apply(string $zipFile, bool $allowDowngrade = false, ?callable $log = null): array
    {
        $log ??= fn (string $m) => null;
        if (self::updating()) {
            throw new RuntimeException('Já existe uma atualização em andamento.');
        }
        $lock = $this->dir().'/lock';
        file_put_contents($lock, (string) getmypid());
        $from = (string) config('app.version');
        $staging = $this->dir().'/staging-'.Str::random(6);
        $snapshot = null;
        $safety = null;
        $phase = 'conferência';
        @set_time_limit(0);
        @ignore_user_abort(true);
        try {
            $this->step('Conferindo o ambiente', 5);
            $this->preflight($zipFile);

            $this->step('Extraindo o pacote', 15);
            $zip = new ZipArchive;
            if ($zip->open($zipFile, ZipArchive::CHECKCONS) !== true) {
                throw new RuntimeException('O pacote está corrompido.');
            }
            $prefix = $this->packagePrefix($zip);
            $zip->extractTo($staging);
            $zip->close();
            $root = rtrim($staging.'/'.$prefix, '/');
            $to = $this->validatePackage($root);
            if (! $allowDowngrade && version_compare($to, $from, '<')) {
                throw new RuntimeException("O pacote é da versão {$to}, mais antiga que a instalada ({$from}).");
            }
            $log("Versão {$from} → {$to}");
            Audit::log('system.update_started', ['from' => $from, 'to' => $to], 'system');

            $this->step('Backup do banco antes de atualizar', 25);
            $safety = $this->backups->database();
            $log("Backup do banco: {$safety}");

            $this->step('Guardando os arquivos atuais (para voltar se precisar)', 40);
            $files = $this->packageFiles($root);
            $snapshot = $this->snapshot($files);
            $log("Cópia dos arquivos atuais: {$snapshot}");

            $phase = 'troca de arquivos';
            $this->step('Trocando os arquivos (os canais continuam recebendo)', 55);
            $n = $this->copyFiles($root, $files);
            $log("{$n} arquivos atualizados");
            if (function_exists('opcache_reset')) {
                @opcache_reset();
            }

            $phase = 'migrations';
            $this->step('Atualizando o banco e os caches', 75);
            $out = $this->after ? (string) ($this->after)() : $this->postUpdate();
            $log($out);

            $this->step('Reiniciando a fila com o código novo', 95);
            $this->artisan(['queue:restart']);
            $this->record($from, $to, 'ok', null, $safety, $snapshot);
            Audit::log('system.updated', ['from' => $from, 'to' => $to, 'files' => $n, 'backup' => $safety], 'system');
            $this->step('Atualizado para a versão '.$to, 100, 'done');

            return ['from' => $from, 'to' => $to, 'files' => $n, 'backup' => $safety, 'snapshot' => $snapshot];
        } catch (Throwable $e) {
            $msg = $e->getMessage();
            $rolled = [];
            if ($snapshot && in_array($phase, ['troca de arquivos', 'migrations'], true)) {
                try {
                    $this->restoreSnapshot($snapshot);
                    $rolled[] = 'arquivos';
                } catch (Throwable $r) {
                    $msg .= ' | Falha ao voltar os arquivos: '.$r->getMessage();
                }
            }
            if ($safety && $phase === 'migrations') {
                try {
                    $this->backups->restore($safety);
                    $rolled[] = 'banco';
                } catch (Throwable $r) {
                    $msg .= ' | Falha ao voltar o banco: '.$r->getMessage();
                }
            }
            $this->artisan(['optimize:clear']);
            $this->artisan(['queue:restart']);
            $note = $rolled ? ' Revertido: '.implode(' e ', $rolled).'.' : ' Nada foi alterado.';
            $this->record($from, null, 'erro', $msg.$note, $safety, $snapshot);
            Audit::log('system.update_failed', ['from' => $from, 'phase' => $phase, 'error' => mb_substr($msg, 0, 500), 'rolled_back' => $rolled], 'system');
            $this->step('Falhou na etapa de '.$phase.': '.$msg.$note, 100, 'error');
            throw new RuntimeException($msg.$note, 0, $e);
        } finally {
            $this->rmdir($staging);
            @unlink($lock);
        }
    }

    private function preflight(string $zipFile): void
    {
        if (! class_exists(ZipArchive::class)) {
            throw new RuntimeException('A extensão zip do PHP não está ativa.');
        }
        foreach (['app', 'config', 'database', 'public', 'resources', 'routes', 'vendor'] as $d) {
            if (is_dir($this->path($d)) && ! is_writable($this->path($d))) {
                throw new RuntimeException("Sem permissão de escrita na pasta {$d}. Ajuste as permissões e tente de novo.");
            }
        }
        $free = @disk_free_space($this->path());
        if ($free !== false && $free < filesize($zipFile) * 4) {
            throw new RuntimeException('Pouco espaço livre no servidor para atualizar com segurança (precisa de ~4x o tamanho do pacote).');
        }
    }

    /** O pacote pode ter os arquivos na raiz ou numa pasta única. */
    private function packagePrefix(ZipArchive $zip): string
    {
        if ($zip->locateName('artisan') !== false) {
            return '';
        }
        for ($i = 0; $i < $zip->numFiles; $i++) {
            $n = (string) $zip->getNameIndex($i);
            if (preg_match('#^([^/]+)/artisan$#', $n, $m)) {
                return $m[1];
            }
        }
        throw new RuntimeException('Este .zip não é um pacote do OmniFlow (não tem o arquivo artisan).');
    }

    private function validatePackage(string $root): string
    {
        foreach (['artisan', 'config/app.php', 'vendor/autoload.php', 'public/index.php', 'public/build/index.html'] as $f) {
            if (! is_file($root.'/'.$f)) {
                throw new RuntimeException("Pacote incompleto: falta {$f}.");
            }
        }
        if (! preg_match("/'version'\s*=>\s*'([^']+)'/", (string) file_get_contents($root.'/config/app.php'), $m)) {
            throw new RuntimeException('Não foi possível ler a versão do pacote.');
        }

        return $m[1];
    }

    private function kept(string $rel): bool
    {
        if ($rel === '.env' || str_starts_with($rel, '.env.')) {
            return true;
        }
        foreach (self::KEEP as $k) {
            if ($rel === rtrim($k, '/') || (str_ends_with($k, '/') && str_starts_with($rel, $k))) {
                return true;
            }
        }

        return false;
    }

    /** @return list<string> caminhos relativos dos arquivos do pacote que serão aplicados */
    private function packageFiles(string $root): array
    {
        $out = [];
        $it = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($root, \FilesystemIterator::SKIP_DOTS));
        foreach ($it as $f) {
            if ($f->isFile()) {
                $rel = ltrim(str_replace('\\', '/', substr($f->getPathname(), strlen($root))), '/');
                if (! $this->kept($rel)) {
                    $out[] = $rel;
                }
            }
        }
        // vendor e config por último: o que já está carregado em memória continua funcionando até o fim
        usort($out, fn ($a, $b) => (int) (str_starts_with($a, 'vendor/') || str_starts_with($a, 'config/')) <=> (int) (str_starts_with($b, 'vendor/') || str_starts_with($b, 'config/')) ?: strcmp($a, $b));

        return $out;
    }

    /** Copia em .zip os arquivos atuais que serão substituídos e anota os que são novos. */
    private function snapshot(array $files): string
    {
        $name = 'omniflow-codigo-'.date('Ymd-His').'-'.Str::lower(Str::random(4)).'.zip';
        $path = $this->backups->dir().'/'.$name;
        $zip = new ZipArchive;
        if ($zip->open($path, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
            throw new RuntimeException('Não foi possível criar a cópia dos arquivos atuais.');
        }
        $new = [];
        foreach ($files as $rel) {
            $cur = $this->path($rel);
            is_file($cur) ? $zip->addFile($cur, 'files/'.$rel) : $new[] = $rel;
        }
        $zip->addFromString('snapshot.json', json_encode(['version' => config('app.version'), 'created_at' => now()->utc()->toIso8601String(), 'new_files' => $new], JSON_UNESCAPED_SLASHES));
        $zip->close();
        file_put_contents($path.'.sha256', hash_file('sha256', $path));

        return $name;
    }

    /** Troca cada arquivo de forma atômica (grava ao lado e renomeia). */
    private function copyFiles(string $root, array $files): int
    {
        $n = 0;
        foreach ($files as $rel) {
            $dest = $this->path($rel);
            if (! is_dir(dirname($dest)) && ! @mkdir(dirname($dest), 0755, true) && ! is_dir(dirname($dest))) {
                throw new RuntimeException("Não foi possível criar a pasta de {$rel}.");
            }
            $src = $root.'/'.$rel;
            if (is_file($dest) && filesize($dest) === filesize($src) && hash_file('xxh128', $dest) === hash_file('xxh128', $src)) {
                continue; // igual: não mexe
            }
            $tmp = $dest.'.upd-'.Str::random(6);
            if (! @copy($src, $tmp) || ! @rename($tmp, $dest)) {
                @unlink($tmp);
                throw new RuntimeException("Não foi possível gravar {$rel}.");
            }
            @chmod($dest, $rel === 'artisan' ? 0755 : 0644);
            $n++;
        }

        return $n;
    }

    public function restoreSnapshot(string $name): void
    {
        $path = $this->backups->path($name);
        $zip = new ZipArchive;
        if ($zip->open($path) !== true) {
            throw new RuntimeException('Cópia dos arquivos ilegível.');
        }
        $meta = json_decode((string) $zip->getFromName('snapshot.json'), true) ?: [];
        for ($i = 0; $i < $zip->numFiles; $i++) {
            $entry = (string) $zip->getNameIndex($i);
            if (! str_starts_with($entry, 'files/') || str_contains($entry, '..')) {
                continue;
            }
            $dest = $this->path(substr($entry, 6));
            @mkdir(dirname($dest), 0755, true);
            $tmp = $dest.'.rb-'.Str::random(6);
            copy('zip://'.$path.'#'.$entry, $tmp);
            rename($tmp, $dest);
        }
        $zip->close();
        foreach ((array) ($meta['new_files'] ?? []) as $rel) {
            if (! str_contains((string) $rel, '..') && ! str_starts_with((string) $rel, 'public/build/')) {
                @unlink($this->path((string) $rel));
            }
        }
        if (function_exists('opcache_reset')) {
            @opcache_reset();
        }
    }

    /** Migrations, dados padrão e caches num processo novo (já com o código novo carregado). */
    private function postUpdate(): string
    {
        $out = $this->artisan(['omniflow:atualizar', '--sem-backup', '--sem-pausa']);
        if ($out === null) {
            // hospedagem sem proc_open: roda aqui mesmo
            $code = \Illuminate\Support\Facades\Artisan::call('omniflow:atualizar', ['--sem-backup' => true, '--sem-pausa' => true]);
            $out = \Illuminate\Support\Facades\Artisan::output();
            if ($code !== 0) {
                throw new RuntimeException(trim($out) ?: 'As migrations falharam.');
            }
        }

        return trim($out);
    }

    /** Roda um comando artisan em processo separado. null = este servidor não permite processos. */
    private function artisan(array $args): ?string
    {
        $php = (new PhpExecutableFinder)->find(false);
        if (! $php || ! function_exists('proc_open')) {
            if ($args[0] !== 'omniflow:atualizar') {
                try {
                    \Illuminate\Support\Facades\Artisan::call($args[0]);
                } catch (Throwable) {
                }
            }

            return null;
        }
        $p = new Process(array_merge([$php, base_path('artisan')], $args, ['--no-interaction']), base_path(), null, null, 1800);
        $p->run();
        if (! $p->isSuccessful() && $args[0] === 'omniflow:atualizar') {
            throw new RuntimeException(trim($p->getErrorOutput()."\n".$p->getOutput()) ?: 'As migrations falharam.');
        }

        return $p->getOutput();
    }

    // ------------------------------------------------------------------ andamento e histórico

    public function step(string $message, int $percent, string $state = 'running'): void
    {
        file_put_contents($this->dir().'/progress.json', json_encode(['state' => $state, 'percent' => $percent, 'message' => $message, 'at' => now()->utc()->toIso8601String()], JSON_UNESCAPED_UNICODE));
    }

    public function progress(): ?array
    {
        $f = $this->dir().'/progress.json';

        return is_file($f) ? json_decode((string) file_get_contents($f), true) : null;
    }

    private function record(string $from, ?string $to, string $status, ?string $error, ?string $backup, ?string $snapshot): void
    {
        $f = $this->dir().'/history.json';
        $h = is_file($f) ? (json_decode((string) file_get_contents($f), true) ?: []) : [];
        array_unshift($h, ['at' => now()->utc()->toIso8601String(), 'from' => $from, 'to' => $to, 'status' => $status, 'error' => $error, 'backup' => $backup, 'snapshot' => $snapshot]);
        file_put_contents($f, json_encode(array_slice($h, 0, 50), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    }

    public function history(): array
    {
        $f = $this->dir().'/history.json';

        return is_file($f) ? (json_decode((string) file_get_contents($f), true) ?: []) : [];
    }

    private function rmdir(string $dir): void
    {
        if (! is_dir($dir)) {
            return;
        }
        $it = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($dir, \FilesystemIterator::SKIP_DOTS), \RecursiveIteratorIterator::CHILD_FIRST);
        foreach ($it as $f) {
            $f->isDir() ? @rmdir($f->getPathname()) : @unlink($f->getPathname());
        }
        @rmdir($dir);
    }
}
