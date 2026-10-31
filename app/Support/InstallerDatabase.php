<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 * Desenvolvido por Edton Braz - https://www.linkedin.com/in/edton-braz-8b61732a0
 */

namespace App\Support;

use Dotenv\Dotenv;
use Illuminate\Support\Facades\Artisan;
use PDO;
use PDOException;
use Symfony\Component\Process\PhpExecutableFinder;
use Symfony\Component\Process\Process;
use Throwable;

/**
 * Apoio ao instalador: conexão de teste, mensagens de erro em linguagem simples, limpeza segura
 * das tabelas que o próprio instalador criou (para poder tentar de novo sem o erro 1050) e
 * execução do artisan em processo separado, fora dos limites de tempo e memória do servidor web.
 */
final class InstallerDatabase
{
    public const TIMEOUT = 5;

    public const MEMORY_LIMIT = '512M';

    public const MAX_SECONDS = 900;

    /** @var list<string> */
    private array $before = [];

    public function __construct(private readonly PDO $pdo, private readonly string $target) {}

    /**
     * Abre a conexão de teste. Se o servidor recusar a senha em localhost ou 127.0.0.1, tenta o outro
     * endereço: no MySQL/MariaDB 'usuario'@'localhost' (socket) e 'usuario'@'127.0.0.1' (TCP) são contas
     * diferentes, e esse é o motivo mais comum de "Access denied" com a senha certa. O endereço que
     * funcionou volta em $data['db_host'].
     *
     * @param  array{db_host: string, db_port: int|string, db_database: string, db_username: string, db_password?: string|null}  $data
     */
    public static function connect(array &$data): PDO
    {
        try {
            return self::open($data);
        } catch (PDOException $e) {
            $other = ['localhost' => '127.0.0.1', '127.0.0.1' => 'localhost'][strtolower($data['db_host'])] ?? null;
            if ($other === null || ! str_contains($e->getMessage(), '1045')) {
                throw $e;
            }
            try {
                $pdo = self::open(['db_host' => $other] + $data);
                $data['db_host'] = $other;

                return $pdo;
            } catch (Throwable) {
                throw $e;
            }
        }
    }

    /** @param array{db_host: string, db_port: int|string, db_database: string, db_username: string, db_password?: string|null} $data */
    private static function open(array $data): PDO
    {
        return new PDO(
            sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4', $data['db_host'], (int) $data['db_port'], $data['db_database']),
            $data['db_username'],
            (string) ($data['db_password'] ?? ''),
            [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_TIMEOUT => self::TIMEOUT],
        );
    }

    /**
     * Impede duas instalações ao mesmo tempo (por exemplo, clicar em Instalar de novo enquanto a
     * primeira ainda roda). Devolve o recurso do bloqueio, ou null se outra instalação está em andamento.
     *
     * @return resource|null
     */
    public static function lock()
    {
        $file = storage_path('app/install.lock');
        if (! is_dir(dirname($file))) {
            @mkdir(dirname($file), 0775, true);
        }
        $handle = @fopen($file, 'c');
        if ($handle === false) {
            return null;
        }
        if (! flock($handle, LOCK_EX | LOCK_NB)) {
            fclose($handle);

            return null;
        }

        return $handle;
    }

    /** Remove o cache de configuração mesmo se o artisan config:clear falhar (o subprocesso leria a senha antiga). */
    public static function clearConfigCache(): void
    {
        try {
            Artisan::call('config:clear');
        } catch (Throwable $e) {
            report($e);
        }
        foreach (glob(base_path('bootstrap/cache/config*.php')) ?: [] as $file) {
            @unlink($file);
        }
    }

    /** Explica um erro do MySQL/MariaDB em uma frase, com o que fazer. */
    public static function explain(Throwable $e, string $host = '', string $database = ''): string
    {
        $message = $e->getMessage();
        preg_match('/\b(1044|1045|1049|1050|1142|1227|2002|2006|2013)\b/', $message, $m);
        $code = (int) ($m[1] ?? 0);
        if ($code === 0 && $e instanceof PDOException) {
            $code = (int) ($e->errorInfo[1] ?? 0);
        }
        $hint = match (true) {
            $code === 1045, str_contains($message, 'Access denied for user') => __('Usuário ou senha do banco incorretos (Access denied). Em hospedagens cPanel, o banco e o usuário levam o prefixo da conta e o usuário precisa ser adicionado ao banco com todos os privilégios. No computador ou na VPS, crie o usuário para localhost e para 127.0.0.1 e apague usuários anônimos (veja o guia de instalação).'),
            $code === 1044 => __('O usuário informado não tem permissão neste banco. Adicione o usuário ao banco com todos os privilégios.'),
            $code === 1049, str_contains($message, 'Unknown database') => __('O banco :db não existe. Crie um banco vazio no painel da hospedagem (ou no phpMyAdmin) e informe o nome exato.', ['db' => $database]),
            $code === 1050 => __('Já existe uma tabela com o mesmo nome no banco (erro 1050). Use um banco vazio ou tente de novo para o instalador limpar o que ele mesmo criou.'),
            $code === 1142, $code === 1227 => __('O usuário do banco não tem privilégios suficientes (CREATE, ALTER, INDEX, REFERENCES). Conceda todos os privilégios e tente de novo.'),
            $code === 2006, $code === 2013, stripos($message, 'timed out') !== false, stripos($message, 'timeout') !== false, str_contains($message, 'Operation now in progress') => __('O servidor :host não respondeu em :s segundos. Confira o endereço, a porta e o firewall.', ['host' => $host, 's' => self::TIMEOUT]),
            $code === 2002, str_contains($message, 'Connection refused'), str_contains($message, 'No such file') => __('Não foi possível conectar ao servidor :host. Confira se o MySQL/MariaDB está ligado e tente localhost ou 127.0.0.1.', ['host' => $host]),
            default => '',
        };
        $detail = trim((string) preg_replace('/^SQLSTATE\[[A-Z0-9]+\](?: \[\d+\])?:?\s*/', '', $message));

        return $hint === '' ? $detail : $hint.' ('.$detail.')';
    }

    public const READY = 'ready';

    /** O banco tem tabelas de outro sistema: nada é apagado. */
    public const FOREIGN = 'foreign';

    /** O banco tem uma instalação anterior deste sistema com dados: só é apagada com autorização. */
    public const PREVIOUS = 'previous';

    /** Tabelas com dados de uso real: se tiverem registros, a limpeza automática não acontece. */
    private const DATA_TABLES = ['users', 'tenants', 'contacts', 'tickets', 'messages', 'invoices'];

    /**
     * Prepara o banco para o migrate, de forma idempotente:
     *  - tabelas deixadas por uma tentativa anterior do instalador (com retrato) são removidas;
     *  - uma instalação anterior deste sistema que não terminou (sem retrato, por exemplo depois de uma
     *    queda do servidor) é apagada por inteiro quando não tem dados de uso, ou quando $reset é true;
     *  - tabelas de outro sistema nunca são apagadas (devolve FOREIGN).
     */
    public function prepare(bool $reset = false): string
    {
        $tables = $this->tables();
        $snapshot = $this->snapshot();
        if ($snapshot !== null && $snapshot['target'] === $this->target) {
            $this->before = array_values(array_intersect($snapshot['before'], $tables));
            $this->drop(array_diff($tables, $this->before));
            $tables = $this->before;
        }
        if ($tables === []) {
            $this->before = [];
            $this->remember();

            return self::READY;
        }
        if (! $this->isThisSystem($tables)) {
            return self::FOREIGN;
        }
        if (! $reset && $this->hasData($tables)) {
            return self::PREVIOUS;
        }
        // Instalação anterior deste sistema que não chegou ao fim: recomeça do zero (equivale ao migrate:fresh).
        $this->drop($tables);
        $this->before = [];
        $this->remember();

        return self::READY;
    }

    /**
     * Todas as tabelas são deste sistema quando existe a tabela migrations e todas as migrations
     * registradas nela são arquivos de database/migrations.
     *
     * @param  list<string>  $tables
     */
    private function isThisSystem(array $tables): bool
    {
        if (! in_array('migrations', $tables, true)) {
            return false;
        }
        $known = array_map(static fn (string $f): string => basename($f, '.php'), glob(database_path('migrations/*.php')) ?: []);
        $ran = $this->pdo->query('SELECT migration FROM migrations')->fetchAll(PDO::FETCH_COLUMN);

        return array_diff(array_map('strval', $ran), $known) === [];
    }

    /** @param list<string> $tables */
    private function hasData(array $tables): bool
    {
        foreach (array_intersect(self::DATA_TABLES, $tables) as $table) {
            if ($this->pdo->query('SELECT 1 FROM `'.$table.'` LIMIT 1')->fetchColumn() !== false) {
                return true;
            }
        }

        return false;
    }

    /** Apaga só as tabelas criadas pelo instalador nesta tentativa. */
    public function rollback(): void
    {
        try {
            $this->drop(array_diff($this->tables(), $this->before));
        } catch (Throwable $e) {
            report($e);
        }
    }

    /** Instalação concluída: esquece o retrato do banco. */
    public function forget(): void
    {
        @unlink(self::file());
    }

    /**
     * Roda um comando do artisan em processo separado (sem limite de tempo do servidor web e com memória
     * própria). Quando isso não é possível na hospedagem, roda no próprio processo.
     *
     * @param  array<string, mixed>  $arguments
     */
    public static function artisan(string $command, array $arguments = []): void
    {
        $php = self::phpBinary();
        if ($php !== null) {
            $args = [$php, '-d', 'memory_limit='.self::MEMORY_LIMIT, '-d', 'max_execution_time=0', base_path('artisan'), $command, '--no-interaction', '--no-ansi'];
            foreach ($arguments as $key => $value) {
                $args[] = $value === true ? $key : $key.'='.$value;
            }
            // O servidor embutido (php artisan serve) congela as variáveis do .env antigo no ambiente: o
            // subprocesso recebe os valores recém-gravados no arquivo para não usar banco/senha velhos.
            $process = new Process($args, base_path(), self::environmentFromFile(), null, self::MAX_SECONDS);
            $process->run();
            if ($process->isSuccessful()) {
                return;
            }
            $output = trim($process->getErrorOutput()."\n".$process->getOutput());
            if (preg_match_all('/SQLSTATE\[[^\n]*/', $output, $m) > 0) {
                // A última linha SQLSTATE é a causa raiz; o resto é pilha e SQL que não ajudam quem instala.
                $cause = (string) end($m[0]);
                $cause = (string) preg_replace('/\s*\(Connection: .*$/s', '', $cause);

                throw new \RuntimeException(mb_strimwidth(trim($cause), 0, 400, '…'));
            }
            report(new \RuntimeException('Artisan em subprocesso falhou ('.$process->getExitCode().'): '.self::lastLines($output)));
        }
        Artisan::call($command, $arguments + ['--no-interaction' => true]);
    }

    /** Caminho do PHP de linha de comando compatível, ou null se não der para abrir processos. */
    public static function phpBinary(): ?string
    {
        if (! function_exists('proc_open') || in_array('proc_open', array_map('trim', explode(',', (string) ini_get('disable_functions'))), true)) {
            return null;
        }
        try {
            $php = (new PhpExecutableFinder)->find(false);
            if ($php === false) {
                return null;
            }
            $probe = new Process([$php, '-r', 'echo PHP_VERSION;'], base_path(), null, null, 15);
            $probe->run();
            $version = trim($probe->getOutput());

            return $probe->isSuccessful() && version_compare($version, '8.3.0', '>=') && version_compare($version, PHP_MAJOR_VERSION.'.'.PHP_MINOR_VERSION.'.0', '>=') ? $php : null;
        } catch (Throwable) {
            return null;
        }
    }

    /**
     * Variáveis do .env atual para o subprocesso, por cima das herdadas do servidor.
     *
     * @return array<string, string>
     */
    private static function environmentFromFile(): array
    {
        $env = ['APP_RUNNING_IN_CONSOLE' => 'true', 'COLUMNS' => '400'];
        $file = base_path('.env');
        if (is_file($file)) {
            try {
                foreach (Dotenv::parse((string) file_get_contents($file)) as $key => $value) {
                    $env[$key] = (string) $value;
                }
            } catch (Throwable $e) {
                report($e);
            }
        }

        return $env;
    }

    /** @return list<string> */
    private function tables(): array
    {
        $rows = $this->pdo->query("SHOW FULL TABLES WHERE Table_type = 'BASE TABLE'")->fetchAll(PDO::FETCH_NUM);

        return array_values(array_map(static fn (array $r): string => (string) $r[0], $rows));
    }

    /** @param array<int, string> $tables */
    private function drop(array $tables): void
    {
        if ($tables === []) {
            return;
        }
        $this->pdo->exec('SET FOREIGN_KEY_CHECKS=0');
        try {
            foreach ($tables as $table) {
                $this->pdo->exec('DROP TABLE IF EXISTS `'.str_replace('`', '``', $table).'`');
            }
        } finally {
            $this->pdo->exec('SET FOREIGN_KEY_CHECKS=1');
        }
    }

    /** @return array{target: string, before: list<string>}|null */
    private function snapshot(): ?array
    {
        $file = self::file();
        if (! is_file($file)) {
            return null;
        }
        $data = json_decode((string) file_get_contents($file), true);
        if (! is_array($data) || ! is_string($data['target'] ?? null) || ! is_array($data['before'] ?? null)) {
            return null;
        }

        return ['target' => $data['target'], 'before' => array_values(array_filter($data['before'], 'is_string'))];
    }

    private function remember(): void
    {
        $file = self::file();
        if (! is_dir(dirname($file))) {
            @mkdir(dirname($file), 0775, true);
        }
        file_put_contents($file, json_encode(['target' => $this->target, 'before' => $this->before, 'at' => date(DATE_ATOM)]), LOCK_EX);
    }

    private static function file(): string
    {
        return storage_path('app/install-tables.json');
    }

    private static function lastLines(string $output, int $lines = 6): string
    {
        $all = array_values(array_filter(array_map('trim', explode("\n", $output))));

        return implode(' ', array_slice($all, -$lines));
    }
}
