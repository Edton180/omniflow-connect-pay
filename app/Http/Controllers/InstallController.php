<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 * Desenvolvido por Edton Braz - https://www.linkedin.com/in/edton-braz-8b61732a0
 */

namespace App\Http\Controllers;

use App\Support\EnvironmentFile;
use App\Support\Installation;
use App\Support\InstallerDatabase;
use App\Support\SuperAdmin;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rules\Password;
use Illuminate\View\View;
use Throwable;

/**
 * Instalação pelo navegador (cPanel, computador com Windows/Linux, qualquer hospedagem com PHP):
 * confere o servidor, grava o .env, cria as tabelas, os dados padrão e o super administrador.
 * Docker e VPS usam o instalar.sh e não passam por aqui.
 */
class InstallController extends Controller
{
    public const PHP_MIN = '8.3.0';

    public const EXTENSIONS = ['pdo_mysql', 'mbstring', 'openssl', 'tokenizer', 'xml', 'ctype', 'json', 'fileinfo', 'gd', 'zip', 'curl', 'dom', 'zlib'];

    public function show(): View
    {
        $requirements = $this->requirements();

        return view('install', [
            'requirements' => $requirements,
            'ready' => collect($requirements)->every(fn (array $r): bool => $r['ok']),
            'built' => is_file(public_path('build/index.html')),
            'defaults' => [
                'app_url' => rtrim(request()->getSchemeAndHttpHost().request()->getBasePath(), '/'),
                'db_host' => config('database.connections.mysql.host') ?: 'localhost',
                'db_port' => config('database.connections.mysql.port') ?: 3306,
                'db_database' => config('database.connections.mysql.database'),
                'db_username' => config('database.connections.mysql.username'),
            ],
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        abort_unless(collect($this->requirements())->every(fn (array $r): bool => $r['ok']), 422);

        $data = $request->validate([
            'app_name' => ['required', 'string', 'max:80'],
            'app_url' => ['required', 'url:http,https', 'max:255'],
            'db_host' => ['required', 'string', 'max:255', 'regex:/^[A-Za-z0-9._:-]+$/'],
            'db_port' => ['required', 'integer', 'between:1,65535'],
            'db_database' => ['required', 'string', 'max:64', 'regex:/^[A-Za-z0-9_$-]+$/'],
            'db_username' => ['required', 'string', 'max:80'],
            'db_password' => ['nullable', 'string', 'max:255'],
            'admin_name' => ['required', 'string', 'max:255'],
            'admin_email' => ['required', 'email', 'max:255'],
            'admin_password' => ['required', 'confirmed', Password::min(8)],
            'evolution_url' => ['nullable', 'url:http,https', 'max:255'],
            'evolution_key' => ['nullable', 'string', 'max:255', 'required_with:evolution_url'],
            'db_reset' => ['nullable', 'boolean'],
        ], [], [
            'app_name' => 'nome do sistema',
            'app_url' => 'endereço do sistema',
            'db_host' => 'servidor',
            'db_port' => 'porta',
            'db_database' => 'banco de dados',
            'db_username' => 'usuário do banco',
            'admin_name' => 'nome do administrador',
            'admin_email' => 'e-mail do administrador',
            'admin_password' => 'senha do administrador',
            'evolution_url' => 'endereço da Evolution Go',
            'evolution_key' => 'chave da Evolution Go',
        ]);

        // Senha em branco = a que o auto instalador (instalar.sh --local/--cpanel) já gravou no .env para este banco.
        if (blank($data['db_password'] ?? null)
            && $data['db_database'] === config('database.connections.mysql.database')
            && $data['db_username'] === config('database.connections.mysql.username')) {
            $data['db_password'] = (string) config('database.connections.mysql.password');
        }

        $back = fn (string $message): RedirectResponse => back()
            ->withInput($request->except('db_password', 'admin_password', 'admin_password_confirmation', 'evolution_key'))
            ->with('error', $message);

        // Uma instalação por vez: um segundo clique em Instalar não roda migrations em paralelo.
        $lock = InstallerDatabase::lock();
        if ($lock === null) {
            return $back('Já existe uma instalação em andamento. Aguarde um ou dois minutos e abra o endereço de novo.');
        }

        @set_time_limit(InstallerDatabase::MAX_SECONDS);
        @ignore_user_abort(true);
        @ini_set('memory_limit', InstallerDatabase::MEMORY_LIMIT);

        $url = rtrim($data['app_url'], '/');
        $evolution = filled($data['evolution_url'] ?? null);

        // 1. .env primeiro: o teste de conexão e o artisan em subprocesso leem dele.
        try {
            EnvironmentFile::set([
                'APP_NAME' => $data['app_name'],
                'APP_ENV' => 'production',
                'APP_DEBUG' => false,
                'APP_URL' => $url,
                'SESSION_SECURE_COOKIE' => str_starts_with($url, 'https://'),
                'OMNIFLOW_INSTALL_MODE' => 'hospedagem',
                'DB_CONNECTION' => 'mysql',
                'DB_HOST' => $data['db_host'],
                'DB_PORT' => (int) $data['db_port'],
                'DB_DATABASE' => $data['db_database'],
                'DB_USERNAME' => $data['db_username'],
                'DB_PASSWORD' => (string) ($data['db_password'] ?? ''),
                'EVOLUTION_GO_ENABLED' => $evolution,
                'EVOLUTION_GO_URL' => $evolution ? rtrim((string) $data['evolution_url'], '/') : '',
                'EVOLUTION_GO_API_KEY' => $evolution ? (string) $data['evolution_key'] : '',
            ]);
        } catch (Throwable $e) {
            return $back($e->getMessage());
        }

        // 2. Nenhum cache de configuração antigo pode esconder o .env recém-gravado.
        InstallerDatabase::clearConfigCache();

        // 3. Conexão com mensagem clara. Se a senha só funcionar no outro endereço (localhost x 127.0.0.1), usa esse.
        $host = $data['db_host'];
        try {
            $pdo = InstallerDatabase::connect($data);
            if ($data['db_host'] !== $host) {
                EnvironmentFile::set(['DB_HOST' => $data['db_host']]);
            }
        } catch (Throwable $e) {
            return $back('Não foi possível conectar ao banco de dados: '.InstallerDatabase::explain($e, $data['db_host'].':'.$data['db_port'], $data['db_database']));
        }
        config([
            'database.default' => 'mysql',
            'database.connections.mysql.host' => $data['db_host'],
            'database.connections.mysql.port' => (int) $data['db_port'],
            'database.connections.mysql.database' => $data['db_database'],
            'database.connections.mysql.username' => $data['db_username'],
            'database.connections.mysql.password' => (string) ($data['db_password'] ?? ''),
        ]);
        DB::purge('mysql');

        // 4. Banco vazio, ou de uma tentativa anterior do próprio instalador (que é limpa).
        $database = new InstallerDatabase($pdo, $data['db_host'].':'.$data['db_port'].'/'.$data['db_database']);
        try {
            $state = $database->prepare($request->boolean('db_reset'));
            if ($state === InstallerDatabase::FOREIGN) {
                return $back("O banco {$data['db_database']} já tem tabelas de outro sistema. Use um banco vazio ou apague as tabelas antes de instalar. Nada foi alterado.");
            }
            if ($state === InstallerDatabase::PREVIOUS) {
                return $back("O banco {$data['db_database']} já tem uma instalação anterior do OmniFlow, com dados. Nada foi apagado. Para instalar do zero, marque \"Apagar a instalação anterior\" e clique em Instalar.")
                    ->with('db_previous', true);
            }
        } catch (Throwable $e) {
            report($e);

            return $back('Não foi possível conferir o banco de dados: '.InstallerDatabase::explain($e, $data['db_host'], $data['db_database']));
        }

        // 5. Tabelas, dados padrão e super administrador. Se falhar, só o que o instalador criou é removido.
        try {
            InstallerDatabase::artisan('migrate', ['--force' => true]);
            InstallerDatabase::artisan('db:seed', ['--class' => DatabaseSeeder::class, '--force' => true]);
            DB::purge('mysql');
            SuperAdmin::create($data['admin_email'], $data['admin_password'], $data['admin_name']);
        } catch (Throwable $e) {
            report($e);
            $database->rollback();

            return $back('A instalação falhou ao criar as tabelas: '.InstallerDatabase::explain($e, $data['db_host'], $data['db_database'])
                .' As tabelas criadas pelo instalador foram removidas; corrija o problema e clique em Instalar de novo.');
        }

        Installation::markComplete(['name' => $data['app_name']]);
        $database->forget();
        try {
            Artisan::call('storage:link', ['--force' => true]);
        } catch (Throwable $e) {
            report($e); // hospedagens sem link simbólico: os arquivos saem por /files, não dependem do link
        }

        return redirect('/auth?instalado=1');
    }

    /** @return list<array{label: string, ok: bool, detail: string}> */
    private function requirements(): array
    {
        $items = [[
            'label' => 'PHP '.self::PHP_MIN.'+',
            'ok' => version_compare(PHP_VERSION, self::PHP_MIN, '>='),
            'detail' => PHP_VERSION,
        ]];
        foreach (self::EXTENSIONS as $extension) {
            $on = extension_loaded($extension);
            $items[] = ['label' => "Extensão {$extension}", 'ok' => $on, 'detail' => $on ? 'ativa' : 'ausente'];
        }
        foreach (['storage', 'bootstrap/cache'] as $folder) {
            $writable = is_writable(base_path($folder));
            $items[] = ['label' => "Pasta {$folder} gravável", 'ok' => $writable, 'detail' => $writable ? 'ok' : 'sem permissão'];
        }
        $env = base_path('.env');
        $envOk = is_file($env) ? is_writable($env) : is_writable(base_path());
        $items[] = ['label' => 'Arquivo .env gravável', 'ok' => $envOk, 'detail' => $envOk ? 'ok' : 'sem permissão'];
        $built = is_file(public_path('build/index.html'));
        $items[] = ['label' => 'Interface compilada (public/build)', 'ok' => $built, 'detail' => $built ? 'ok' : 'ausente: use o pacote omniflow.zip'];

        return $items;
    }
}
