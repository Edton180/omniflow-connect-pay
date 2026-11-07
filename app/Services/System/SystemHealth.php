<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\System;

use App\Support\Settings;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Throwable;

/**
 * Saúde do servidor: disco, inodes, memória, CPU, banco, fila e mídias, e a afinação recomendada para
 * o hardware atual (PHP-FPM/Apache, banco e número de workers da fila).
 */
class SystemHealth
{
    public function snapshot(bool $fresh = false): array
    {
        $key = 'omniflow:health:snapshot';
        if ($fresh) {
            Cache::forget($key);
        }

        return Cache::remember($key, 60, fn () => [
            'at' => now()->toIso8601String(),
            'disk' => $this->disk(),
            'memory' => $this->memory(),
            'cpu' => $this->cpu(),
            'database' => $this->database(),
            'queue' => $this->queue(),
            'storage' => $this->storageUsage(),
            'hardware' => $this->hardwareProfile(),
            'tuning' => $this->recommendedTuning(),
            'guardian' => Cache::get('omniflow:guardian:last'),
            'retention' => Cache::get('omniflow:retention:last'),
            'thresholds' => ['alert' => (int) Settings::get('guardian_alert_percent'), 'emergency' => (int) Settings::get('guardian_emergency_percent')],
        ]);
    }

    /** Disco onde ficam os dados (storage) e inodes. */
    public function disk(?string $path = null): array
    {
        $path ??= storage_path();
        $total = @disk_total_space($path) ?: 0;
        $free = @disk_free_space($path) ?: 0;
        $out = [
            'path' => $path,
            'total' => (int) $total,
            'free' => (int) $free,
            'used_percent' => $total > 0 ? round(100 * ($total - $free) / $total, 1) : null,
            'inodes_percent' => null,
        ];
        if (function_exists('shell_exec') && is_executable('/bin/df')) {
            $line = @shell_exec('/bin/df -Pi '.escapeshellarg($path).' 2>/dev/null | tail -n 1');
            if ($line && preg_match('/\s(\d+)%\s/', (string) $line, $m)) {
                $out['inodes_percent'] = (float) $m[1];
            }
        }

        return $out;
    }

    public function memory(): array
    {
        $info = @file_get_contents('/proc/meminfo') ?: '';
        $kb = function (string $k) use ($info) {
            return preg_match('/^'.$k.':\s+(\d+)/m', $info, $m) ? (int) $m[1] * 1024 : null;
        };
        $total = $kb('MemTotal');
        $available = $kb('MemAvailable');
        // Contêiner com limite de memória (cgroup v2)
        $limit = @file_get_contents('/sys/fs/cgroup/memory.max');
        if ($limit !== false && is_numeric(trim($limit)) && (int) $limit > 0 && (! $total || (int) $limit < $total)) {
            $total = (int) trim($limit);
        }

        return [
            'total' => $total,
            'available' => $available,
            'used_percent' => $total && $available !== null ? round(100 * max(0, $total - $available) / $total, 1) : null,
        ];
    }

    public function cpu(): array
    {
        $cores = 1;
        $cpuinfo = @file_get_contents('/proc/cpuinfo');
        if ($cpuinfo) {
            $cores = max(1, substr_count($cpuinfo, "\nprocessor") + (str_starts_with($cpuinfo, 'processor') ? 1 : 0));
        }
        // Limite de CPU do contêiner (cgroup v2: "quota período")
        $max = @file_get_contents('/sys/fs/cgroup/cpu.max');
        if ($max && preg_match('/^(\d+)\s+(\d+)/', trim($max), $m) && (int) $m[2] > 0) {
            $cores = max(1, min($cores, (int) ceil($m[1] / $m[2])));
        }
        $load = function_exists('sys_getloadavg') ? (sys_getloadavg() ?: [0, 0, 0]) : [0, 0, 0];

        return ['cores' => $cores, 'load' => array_map(fn ($v) => round((float) $v, 2), $load)];
    }

    public function database(): array
    {
        try {
            $db = DB::getDatabaseName();
            $tables = DB::select('select table_name as name, table_rows as row_count, (data_length + index_length) as bytes from information_schema.tables where table_schema = ? order by bytes desc limit 8', [$db]);
            $size = (int) (DB::selectOne('select sum(data_length + index_length) as s from information_schema.tables where table_schema = ?', [$db])->s ?? 0);
            $buffer = DB::selectOne("show variables like 'innodb_buffer_pool_size'");
            $maxConn = DB::selectOne("show variables like 'max_connections'");

            return [
                'size' => $size,
                'tables' => array_map(fn ($t) => ['name' => $t->name, 'rows' => (int) $t->row_count, 'bytes' => (int) $t->bytes], $tables),
                'innodb_buffer_pool_size' => (int) ($buffer->Value ?? 0),
                'max_connections' => (int) ($maxConn->Value ?? 0),
            ];
        } catch (Throwable $e) {
            return ['error' => mb_substr($e->getMessage(), 0, 200)];
        }
    }

    public function queue(): array
    {
        try {
            return [
                'pending' => DB::table('jobs')->count(),
                'failed' => DB::table('failed_jobs')->count(),
                'oldest_pending_seconds' => ($t = DB::table('jobs')->min('available_at')) ? max(0, time() - (int) $t) : 0,
            ];
        } catch (Throwable) {
            return ['pending' => null, 'failed' => null, 'oldest_pending_seconds' => null];
        }
    }

    /** Tamanho das mídias e dos logs (calculado no máximo a cada 30 min: pode demorar em discos grandes). */
    public function storageUsage(): array
    {
        return Cache::remember('omniflow:health:storage', 1800, function () {
            return [
                'media' => self::dirSize(storage_path('app/public')),
                'logs' => self::dirSize(storage_path('logs')),
                'backups' => self::dirSize(storage_path('app/private/backups')),
            ];
        });
    }

    public static function dirSize(string $dir): int
    {
        if (! is_dir($dir)) {
            return 0;
        }
        if (function_exists('shell_exec') && is_executable('/usr/bin/du')) {
            $out = @shell_exec('/usr/bin/du -sb '.escapeshellarg($dir).' 2>/dev/null');
            if ($out && preg_match('/^(\d+)/', $out, $m)) {
                return (int) $m[1];
            }
        }
        $size = 0;
        try {
            foreach (new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($dir, \FilesystemIterator::SKIP_DOTS)) as $f) {
                $size += $f->getSize();
            }
        } catch (Throwable) {
        }

        return $size;
    }

    /** O hardware atual, para detectar um upgrade da VPS (comparado com o último perfil aplicado). */
    public function hardwareProfile(): array
    {
        $mem = $this->memory();
        $disk = $this->disk();
        $last = Cache::get('omniflow:hardware:applied') ?? $this->readAgentFile('aplicado.json');

        $now = ['cores' => $this->cpu()['cores'], 'memory' => (int) ($mem['total'] ?? 0), 'disk' => (int) $disk['total']];
        $changed = $last && (($last['cores'] ?? null) !== $now['cores'] || abs(($last['memory'] ?? 0) - $now['memory']) > 256 * 1024 * 1024 || abs(($last['disk'] ?? 0) - $now['disk']) > 1024 ** 3);

        return $now + ['last_applied' => $last, 'changed' => (bool) $changed, 'agent_status' => $this->readAgentFile('status.json')];
    }

    /**
     * Afinação recomendada para o hardware (a mesma conta que o scripts/otimizar-hardware.sh aplica).
     * PHP: ~60 MB por processo com 40% da RAM; banco: 25% da RAM; fila: 1 worker por núcleo (até 8).
     */
    public function recommendedTuning(): array
    {
        $ramMb = (int) (($this->memory()['total'] ?? 2 * 1024 ** 3) / 1024 / 1024);
        $cores = $this->cpu()['cores'];
        $php = max(5, min(200, intdiv((int) ($ramMb * 0.4), 60)));

        return [
            'php_max_children' => $php,
            'php_start_servers' => max(2, intdiv($php, 4)),
            'php_min_spare' => max(1, intdiv($php, 8)),
            'php_max_spare' => max(3, intdiv($php, 3)),
            'db_buffer_pool_mb' => max(128, (int) (intdiv((int) ($ramMb * 0.25), 64) * 64)),
            'db_max_connections' => min(500, 100 + 20 * $cores),
            'queue_workers' => max(1, min(8, $cores)),
        ];
    }

    /** Arquivos do agente de hardware (storage/app/omniflow/hardware). */
    public function agentDir(): string
    {
        $dir = storage_path('app/omniflow/hardware');
        if (! is_dir($dir)) {
            @mkdir($dir, 0775, true);
        }

        return $dir;
    }

    public function readAgentFile(string $file): ?array
    {
        $path = $this->agentDir().'/'.$file;

        return is_file($path) ? (json_decode((string) file_get_contents($path), true) ?: null) : null;
    }

    /** Pede ao agente (root) para aplicar a afinação e/ou a limpeza do servidor. */
    public function requestAgent(string $action, ?string $userId = null): array
    {
        $req = ['id' => (string) Str::uuid(), 'action' => $action, 'requested_by' => $userId, 'requested_at' => now()->toIso8601String(), 'tuning' => $this->recommendedTuning()];
        file_put_contents($this->agentDir().'/pedido.json', json_encode($req, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES), LOCK_EX);
        file_put_contents($this->agentDir().'/status.json', json_encode(['state' => 'pending', 'request_id' => $req['id'], 'action' => $action, 'message' => 'Aguardando o servidor aplicar (até 1 minuto).', 'updated_at' => now()->toIso8601String()]), LOCK_EX);

        return $req;
    }

    /** O agente roda no servidor (VPS/Docker com o instalador)? */
    public function agentAvailable(): bool
    {
        return in_array(config('app.install_mode'), ['docker', 'vps'], true);
    }

    /** Agente: pega o pedido pendente (e marca como em andamento). */
    public function takePending(): ?array
    {
        $path = $this->agentDir().'/pedido.json';
        if (! is_file($path)) {
            return null;
        }
        $req = json_decode((string) file_get_contents($path), true);
        @unlink($path);
        if (! is_array($req)) {
            return null;
        }
        $this->writeStatus(['state' => 'running', 'request_id' => $req['id'] ?? null, 'action' => $req['action'] ?? null, 'message' => 'Aplicando no servidor...']);

        return $req;
    }

    /** Agente: resultado. Com "done", guarda o hardware e a afinação aplicados. */
    public function report(string $state, string $message, ?array $applied = null): void
    {
        $prev = $this->readAgentFile('status.json') ?? [];
        $this->writeStatus(['state' => $state, 'request_id' => $prev['request_id'] ?? null, 'action' => $prev['action'] ?? null, 'message' => mb_substr($message, 0, 2000)]);
        if ($state === 'done') {
            $mem = $this->memory();
            $record = ['cores' => $this->cpu()['cores'], 'memory' => (int) ($mem['total'] ?? 0), 'disk' => (int) $this->disk()['total'],
                'tuning' => $applied ?? $this->recommendedTuning(), 'applied_at' => now()->toIso8601String()];
            file_put_contents($this->agentDir().'/aplicado.json', json_encode($record, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES), LOCK_EX);
            Cache::forever('omniflow:hardware:applied', $record);
        }
        Cache::forget('omniflow:health:snapshot');
    }

    private function writeStatus(array $status): void
    {
        file_put_contents($this->agentDir().'/status.json', json_encode($status + ['updated_at' => now()->toIso8601String()], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE), LOCK_EX);
    }
}
