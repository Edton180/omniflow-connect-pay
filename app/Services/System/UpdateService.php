<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\System;

use App\Support\Audit;
use App\Support\SystemSecrets;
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
        $changes = null;
        $error = null;
        $currentCommit = $this->currentCommit();
        try {
            $latest = $this->latestCode($refresh);
            if ($latest && $currentCommit && $currentCommit !== $latest['sha']) {
                $changes = $this->changes($currentCommit, $latest['sha'], $refresh);
            }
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
            'current_commit' => $currentCommit ? substr($currentCommit, 0, 7) : null,
            'latest' => $latest,
            'changes' => $changes,
            'branch' => (string) config('omniflow.update_branch', 'main'),
            'repo' => (string) config('omniflow.update_repo'),
            'available' => $this->isNewer($currentCommit, $latest, $changes),
            'install_type' => $type,
            'can_apply' => $type === 'pacote' && class_exists(ZipArchive::class) && is_writable(base_path('app')),
            'how_to' => match ($type) {
                'docker' => 'sudo bash instalar.sh --atualizar (na pasta do OmniFlow)',
                'git' => 'sudo bash instalar.sh --atualizar (faz backup, baixa o código novo e aplica)',
                default => 'Pelo botão "Atualizar agora" ou: php artisan omniflow:atualizar --github',
            },
            'evolution' => $this->evolutionStatus($refresh),
            'whatsapp_bob' => $this->bobStatus($refresh),
            'pending_migrations' => $pending,
            'progress' => $this->progress(),
            'history' => $this->history(),
            'error' => $error,
            'github' => [
                'token' => self::panelToken() ? 'painel' : (config('omniflow.update_token') ? 'env' : null),
                'access' => $this->access($refresh),
            ],
        ];
    }

    /** Há código novo no GitHub? Sem saber o commit instalado (instalação antiga), oferece atualizar. */
    private function isNewer(?string $current, ?array $latest, ?array $changes): bool
    {
        if (! $latest) {
            return false;
        }
        if (! $current) {
            return true;
        }
        if ($current === $latest['sha']) {
            return false;
        }
        // 'behind' = o instalado está à frente do GitHub (ex.: alteração local): não é atualização
        return ! $changes || ! in_array($changes['status'] ?? '', ['behind', 'identical'], true);
    }

    /** Commit instalado: arquivo COMMIT (instalador e pacote), depois o .git da pasta, depois o .env. */
    public function currentCommit(): ?string
    {
        $file = $this->path('COMMIT');
        if (is_file($file) && preg_match('/^[0-9a-f]{40}/', trim((string) @file_get_contents($file)), $m)) {
            return $m[0];
        }
        $head = $this->path('.git/HEAD');
        if (is_file($head)) {
            $h = trim((string) @file_get_contents($head));
            if (preg_match('/^[0-9a-f]{40}$/', $h)) {
                return $h;
            }
            if (str_starts_with($h, 'ref: ')) {
                $ref = substr($h, 5);
                $refFile = $this->path('.git/'.$ref);
                if (is_file($refFile) && preg_match('/^[0-9a-f]{40}/', trim((string) @file_get_contents($refFile)), $m)) {
                    return $m[0];
                }
                $packed = (string) @file_get_contents($this->path('.git/packed-refs'));
                if (preg_match('/^([0-9a-f]{40}) '.preg_quote($ref, '/').'$/m', $packed, $m)) {
                    return $m[1];
                }
            }
        }
        $env = (string) config('omniflow.commit', '');

        return preg_match('/^[0-9a-f]{40}$/', $env) ? $env : null;
    }

    /** Nome do segredo do token do GitHub salvo pelo painel (criptografado com a APP_KEY). */
    public const TOKEN_SECRET = 'GITHUB_UPDATE_TOKEN';

    /**
     * Token de leitura do GitHub para repositório privado: o salvo no painel vale primeiro (é o mais
     * recente), depois OMNIFLOW_UPDATE_TOKEN do .env. Repositório público não precisa de token.
     */
    public static function token(): ?string
    {
        $t = self::panelToken() ?? (string) config('omniflow.update_token');

        return trim((string) $t) !== '' ? trim((string) $t) : null;
    }

    public static function panelToken(): ?string
    {
        try {
            return SystemSecrets::get(self::TOKEN_SECRET);
        } catch (Throwable) {
            return null; // banco fora do ar ou tabela ainda não criada
        }
    }

    /**
     * Como o sistema enxerga cada repositório agora: público, privado com token aceito, privado sem
     * token ou token recusado. Usa o endereço do git (sem o limite da API). Guardado por 5 minutos.
     *
     * @return array<string,mixed>
     */
    public function access(bool $refresh = false, ?string $token = null): array
    {
        $token ??= self::token();
        $repos = array_values(array_filter([$this->repo(), preg_match('#^[\w.-]+/[\w.-]+$#', (string) config('whatsapp-bob.repo')) ? (string) config('whatsapp-bob.repo') : null]));
        $key = 'omniflow:github-access:'.md5(implode('|', $repos).'|'.(string) $token);
        if ($refresh) {
            Cache::forget($key);
        }

        return Cache::remember($key, 300, function () use ($repos, $token) {
            $out = [];
            foreach ($repos as $repo) {
                $public = $this->refsStatus($repo, null);
                $withToken = $token ? $this->refsStatus($repo, $token) : null;
                $state = match (true) {
                    $public === 200 => 'publico',
                    $withToken === 200 => 'privado_ok',
                    $public === 0 && ($withToken === null || $withToken === 0) => 'sem_internet',
                    $token !== null => 'token_recusado',
                    default => 'privado_sem_token',
                };
                $out[] = [
                    'repo' => $repo, 'state' => $state, 'ok' => in_array($state, ['publico', 'privado_ok'], true),
                    'token_valid' => $withToken === null || $withToken === 0 ? null : $withToken === 200,
                    'message' => self::accessMessage($state, $repo),
                ];
            }

            return $out;
        });
    }

    /** Código HTTP do endereço do git do repositório (0 = sem resposta). */
    private function refsStatus(string $repo, ?string $token): int
    {
        try {
            $h = Http::withHeaders(['User-Agent' => 'git/2.43.0 (OmniFlow-Updater)'])->timeout(20);
            if ($token) {
                $h = $h->withBasicAuth('x-access-token', $token);
            }

            return $h->get("https://github.com/{$repo}.git/info/refs", ['service' => 'git-upload-pack'])->status();
        } catch (Throwable) {
            return 0;
        }
    }

    public static function accessMessage(string $state, string $repo): string
    {
        return match ($state) {
            'publico' => "{$repo} está público: atualiza sem token.",
            'privado_ok' => "{$repo} está privado e o token salvo tem acesso: atualiza normalmente.",
            'sem_internet' => "Sem resposta do GitHub para {$repo}. Confira a internet e o DNS do servidor.",
            'token_recusado' => "{$repo} está privado e o GitHub recusou o token salvo (vencido, digitado errado ou sem acesso a este repositório). Gere outro com Contents: Read-only e salve aqui.",
            default => "{$repo} está privado e não há token salvo. Deixe-o público ou salve um token de leitura aqui.",
        };
    }

    /** Salva (ou apaga, com texto vazio) o token do painel. Recusa um token que não abre nenhum repositório privado. */
    public function saveToken(string $token, ?string $userId = null): array
    {
        $token = trim($token);
        if ($token === '') {
            SystemSecrets::set(self::TOKEN_SECRET, '', $userId);
            $this->forgetGithubCache();

            return $this->access(true);
        }
        if (! preg_match('/^(github_pat_|ghp_|gho_|ghs_)[A-Za-z0-9_]{20,}$/', $token)) {
            throw new RuntimeException('Isso não parece um token do GitHub. Ele começa com github_pat_ ou ghp_.');
        }
        $check = $this->access(true, $token);
        if ($bad = collect($check)->firstWhere('token_valid', false)) {
            throw new RuntimeException('O GitHub recusou este token para '.$bad['repo'].' (vencido, digitado errado ou sem acesso a este repositório). Ele precisa de Contents: Read-only. O token não foi salvo.');
        }
        if (collect($check)->every(fn ($r) => $r['state'] === 'sem_internet')) {
            throw new RuntimeException('Sem resposta do GitHub para conferir o token. Confira a internet do servidor. O token não foi salvo.');
        }
        SystemSecrets::set(self::TOKEN_SECRET, $token, $userId);
        $this->forgetGithubCache();

        return $this->access(true);
    }

    /** Esquece as consultas guardadas ao GitHub (depois de trocar o token). */
    private function forgetGithubCache(): void
    {
        Cache::forget('omniflow:latest-code:'.$this->repo().':'.(string) config('omniflow.update_branch', 'main'));
        Cache::forget('omniflow:bob-head');
        Cache::forget('omniflow:latest-release');
    }

    private function repo(): ?string
    {
        $repo = (string) config('omniflow.update_repo');

        return preg_match('#^[\w.-]+/[\w.-]+$#', $repo) ? $repo : null;
    }

    /**
     * Último código do ramo no GitHub (não depende de versão publicada). Guardado por 5 minutos.
     *
     * @return array{sha:string,short:string,message:string,date:?string,author:?string,url:?string,version:?string}|null
     */
    public function latestCode(bool $refresh = false): ?array
    {
        $repo = $this->repo();
        if (! $repo) {
            return null;
        }
        $branch = (string) config('omniflow.update_branch', 'main');
        $key = "omniflow:latest-code:{$repo}:{$branch}";
        if ($refresh) {
            Cache::forget($key);
        }

        return Cache::remember($key, 300, function () use ($repo, $branch) {
            try {
                $res = $this->github()->get("https://api.github.com/repos/{$repo}/commits/".rawurlencode($branch));
            } catch (Throwable) {
                $res = null;
            }
            if (! $res || ! $res->successful()) {
                // A API do GitHub falhou (limite de 60 consultas por hora sem token, token vencido ou rede).
                // O mesmo endereço que o "git fetch" usa não tem esse limite: lê o commit do ramo por ele.
                $sha = $this->gitHead($repo, $branch);
                if ($sha === null) {
                    throw new RuntimeException($this->githubError($res, $repo));
                }

                return [
                    'sha' => $sha,
                    'short' => substr($sha, 0, 7),
                    'message' => '',
                    'notes' => '',
                    'date' => null,
                    'published_at' => null,
                    'author' => null,
                    'url' => "https://github.com/{$repo}/commit/{$sha}",
                    'version' => $this->rawVersion($repo, $sha),
                ];
            }
            $c = $res->json();
            $sha = (string) ($c['sha'] ?? '');
            if (! preg_match('/^[0-9a-f]{40}$/', $sha)) {
                return null;
            }
            $version = null;
            try {
                $raw = $this->github()->withHeaders(['Accept' => 'application/vnd.github.raw'])
                    ->get("https://api.github.com/repos/{$repo}/contents/config/app.php", ['ref' => $sha]);
                if ($raw->successful() && preg_match("/'version'\s*=>\s*'([^']+)'/", (string) $raw->body(), $m)) {
                    $version = $m[1];
                }
            } catch (Throwable) {
            }
            $version ??= $this->rawVersion($repo, $sha);

            return [
                'sha' => $sha,
                'short' => substr($sha, 0, 7),
                'message' => Str::limit(strtok((string) ($c['commit']['message'] ?? ''), "\n") ?: '', 200),
                'notes' => mb_substr((string) ($c['commit']['message'] ?? ''), 0, 5000),
                'date' => $c['commit']['committer']['date'] ?? null,
                'published_at' => $c['commit']['committer']['date'] ?? null,
                'author' => $c['commit']['author']['name'] ?? null,
                'url' => $c['html_url'] ?? null,
                'version' => $version,
            ];
        });
    }

    /**
     * Commit mais novo do ramo pelo endereço do git (github.com/DONO/REPO.git/info/refs, o mesmo do
     * "git fetch"). Não gasta o limite da API do GitHub. Tenta com o token (repositório privado) e sem
     * ele (repositório público, ou token vencido guardado no .env).
     */
    public function gitHead(string $repo, string $branch): ?string
    {
        $token = (string) self::token();
        foreach (array_unique([$token, '']) as $t) {
            try {
                $h = Http::withHeaders(['User-Agent' => 'git/2.43.0 (OmniFlow-Updater)'])->timeout(20);
                if ($t !== '') {
                    $h = $h->withBasicAuth('x-access-token', $t);
                }
                $res = $h->get("https://github.com/{$repo}.git/info/refs", ['service' => 'git-upload-pack']);
                if ($res->successful()
                    && preg_match('/([0-9a-f]{40}) refs\/heads\/'.preg_quote($branch, '/').'[\x00\n]/', (string) $res->body(), $m)) {
                    return $m[1];
                }
            } catch (Throwable) {
            }
        }

        return null;
    }

    /** Versão (config/app.php) de um commit, lida pelo raw.githubusercontent.com (sem a API). */
    private function rawVersion(string $repo, string $sha): ?string
    {
        try {
            $h = Http::withHeaders(['User-Agent' => 'OmniFlow-Updater'])->timeout(15);
            if ($token = (string) self::token()) {
                $h = $h->withToken($token, 'token');
            }
            $raw = $h->get("https://raw.githubusercontent.com/{$repo}/{$sha}/config/app.php");
            if ($raw->successful() && preg_match("/'version'\s*=>\s*'([^']+)'/", (string) $raw->body(), $m)) {
                return $m[1];
            }
        } catch (Throwable) {
        }

        return null;
    }

    /** Explica por que o GitHub não respondeu, em vez de só mostrar o código HTTP. */
    private function githubError($res, string $repo): string
    {
        if (! $res) {
            return 'Sem resposta do GitHub (internet do servidor ou DNS). Confira a conexão e tente de novo.';
        }
        $status = $res->status();
        if (($status === 403 || $status === 429) && ($res->header('X-RateLimit-Remaining') === '0' || str_contains(strtolower((string) $res->body()), 'rate limit'))) {
            return 'O GitHub limitou as consultas deste servidor (60 por hora sem token) e o repositório '.$repo
                .' não respondeu pelo git. Se ele for privado, salve um token de leitura em Super Admin › Atualização › Acesso ao GitHub.';
        }
        if ($status === 401 || $status === 403 || $status === 404) {
            return (self::token() ? 'O GitHub recusou o token salvo (vencido ou sem acesso a '.$repo.')'
                : 'O repositório '.$repo.' está privado e não há token do GitHub salvo')
                .'. Deixe o repositório público ou salve um token de leitura em Acesso ao GitHub, nesta tela.';
        }

        return 'GitHub respondeu HTTP '.$status.' ao consultar o código mais novo.';
    }

    /** O que mudou entre o commit instalado e o mais novo (até 30 commits). */
    public function changes(string $from, string $to, bool $refresh = false): ?array
    {
        $repo = $this->repo();
        if (! $repo) {
            return null;
        }
        $key = "omniflow:changes:{$from}:{$to}";
        if ($refresh) {
            Cache::forget($key);
        }

        return Cache::remember($key, 300, function () use ($repo, $from, $to) {
            $res = $this->github()->get("https://api.github.com/repos/{$repo}/compare/{$from}...{$to}");
            if (! $res->successful()) {
                return null; // commit instalado não existe mais no GitHub (ex.: histórico reescrito)
            }
            $r = $res->json();

            return [
                'status' => $r['status'] ?? null,
                'ahead_by' => (int) ($r['ahead_by'] ?? 0),
                'url' => $r['html_url'] ?? null,
                'commits' => collect($r['commits'] ?? [])->reverse()->take(30)->map(fn ($c) => [
                    'short' => substr((string) ($c['sha'] ?? ''), 0, 7),
                    'message' => Str::limit(strtok((string) ($c['commit']['message'] ?? ''), "\n") ?: '', 160),
                    'date' => $c['commit']['committer']['date'] ?? null,
                ])->values()->all(),
            ];
        });
    }

    /** Evolution Go: instalada, a fixada no seu repositório e o último código oficial. */
    public function evolutionStatus(bool $refresh = false): array
    {
        $file = (string) config('evolution-go.env_file');
        $vars = [];
        foreach (is_file($file) ? (@file($file, FILE_IGNORE_NEW_LINES) ?: []) : [] as $line) {
            if (preg_match('/^(EVOLUTION_GO_(?:VERSION|SOURCE|COMMIT))=(.*)$/', $line, $m)) {
                $vars[$m[1]] = trim($m[2], " \"'");
            }
        }
        $key = 'omniflow:evolution-sources';
        if ($refresh) {
            Cache::forget($key);
        }
        $sources = Cache::remember($key, 600, function () {
            $out = ['repo_version' => null, 'official' => null];
            try {
                if ($repo = $this->repo()) {
                    $r = $this->github()->withHeaders(['Accept' => 'application/vnd.github.raw'])
                        ->get("https://api.github.com/repos/{$repo}/contents/infra/evolution-go/VERSION", ['ref' => config('omniflow.update_branch', 'main')]);
                    if ($r->successful()) {
                        $out['repo_version'] = trim((string) $r->body()) ?: null;
                    }
                }
            } catch (Throwable) {
            }
            try {
                $r = Http::withHeaders(['Accept' => 'application/vnd.github+json', 'User-Agent' => 'OmniFlow-Updater'])->timeout(15)
                    ->get('https://api.github.com/repos/evolution-foundation/evolution-go/commits/HEAD');
                if ($r->successful()) {
                    $c = $r->json();
                    $out['official'] = [
                        'sha' => (string) ($c['sha'] ?? ''),
                        'short' => substr((string) ($c['sha'] ?? ''), 0, 7),
                        'message' => Str::limit(strtok((string) ($c['commit']['message'] ?? ''), "\n") ?: '', 160),
                        'date' => $c['commit']['committer']['date'] ?? null,
                        'url' => $c['html_url'] ?? null,
                    ];
                }
            } catch (Throwable) {
            }

            return $out;
        });
        $commit = $vars['EVOLUTION_GO_COMMIT'] ?? '';
        $installed = $vars['EVOLUTION_GO_VERSION'] ?? null;
        $official = $sources['official'] ?? null;
        $officialSha = (string) ($official['sha'] ?? '');
        $sameOfficial = $commit !== '' && $officialSha !== '' && (str_starts_with($officialSha, $commit) || str_starts_with($commit, $officialSha));

        return [
            'enabled' => (bool) config('evolution-go.enabled'),
            'installed' => $installed,
            'source' => ($vars['EVOLUTION_GO_SOURCE'] ?? '') ?: 'omniflow',
            'installed_commit' => $commit !== '' ? substr($commit, 0, 7) : null,
            'repo_version' => $sources['repo_version'] ?? null,
            'official' => $official,
            // Só o que mudou: o painel mostra e o atualizador pula quando não há nada novo
            'repo_update' => ($sources['repo_version'] ?? null) !== null && $sources['repo_version'] !== $installed,
            'official_update' => $officialSha !== '' && ! $sameOfficial,
            'official_changes' => $commit !== '' && $officialSha !== '' && ! $sameOfficial ? $this->evolutionChanges($commit, $officialSha) : null,
        ];
    }

    /**
     * API WhatsApp BOB: commit instalado (a própria API informa em GET /; o .env da pilha é a reserva)
     * e o último commit do repositório oficial da BOB. Só oferece atualizar quando há commit novo.
     */
    public function bobStatus(bool $refresh = false): array
    {
        $enabled = (bool) config('whatsapp-bob.enabled');
        $repo = (string) config('whatsapp-bob.repo');
        $branch = (string) config('whatsapp-bob.branch', 'main');
        $installed = ['commit' => '', 'version' => null, 'upstream_commit' => null, 'online' => false];
        if ($enabled) {
            try {
                $r = Http::timeout(5)->acceptJson()->get(rtrim((string) config('whatsapp-bob.url'), '/').'/');
                if ($r->successful()) {
                    $installed = ['commit' => (string) $r->json('commit', ''), 'version' => $r->json('version'), 'upstream_commit' => $r->json('upstream_commit'), 'online' => true];
                }
            } catch (Throwable) {
            }
        }
        if ($installed['commit'] === '') {
            $file = (string) config('whatsapp-bob.env_file');
            foreach (is_file($file) ? (@file($file, FILE_IGNORE_NEW_LINES) ?: []) : [] as $line) {
                if (preg_match('/^WHATSAPP_BOB_COMMIT=(.*)$/', $line, $m)) {
                    $installed['commit'] = trim($m[1], " \"'");
                }
            }
        }
        $key = 'omniflow:bob-head';
        if ($refresh) {
            Cache::forget($key);
        }
        $latest = preg_match('#^[\w.-]+/[\w.-]+$#', $repo) ? Cache::remember($key, 600, function () use ($repo, $branch) {
            try {
                // Com o token do .env (vale para a BOB se ele tiver acesso a ela) e, se a API falhar,
                // pelo endereço do git, que não tem o limite de 60 consultas por hora.
                $r = $this->github()->timeout(15)->get("https://api.github.com/repos/{$repo}/commits/{$branch}");
                if (! $r->successful() && self::token()) {
                    $r = Http::withHeaders(['Accept' => 'application/vnd.github+json', 'User-Agent' => 'OmniFlow-Updater'])->timeout(15)
                        ->get("https://api.github.com/repos/{$repo}/commits/{$branch}");
                }
                if (! $r->successful() && ($sha = $this->gitHead($repo, $branch))) {
                    return ['sha' => $sha, 'short' => substr($sha, 0, 7), 'message' => '', 'date' => null, 'url' => "https://github.com/{$repo}/commit/{$sha}"];
                }
                if ($r->successful()) {
                    $c = $r->json();

                    return [
                        'sha' => (string) ($c['sha'] ?? ''),
                        'short' => substr((string) ($c['sha'] ?? ''), 0, 7),
                        'message' => Str::limit(strtok((string) ($c['commit']['message'] ?? ''), "\n") ?: '', 160),
                        'date' => $c['commit']['committer']['date'] ?? null,
                        'url' => $c['html_url'] ?? null,
                    ];
                }
            } catch (Throwable) {
            }

            return null;
        }) : null;
        $commit = $installed['commit'];
        $sha = (string) ($latest['sha'] ?? '');
        $same = $commit !== '' && $sha !== '' && (str_starts_with($sha, $commit) || str_starts_with($commit, $sha));

        return [
            'enabled' => $enabled,
            'online' => $installed['online'],
            'repo' => $repo,
            'branch' => $branch,
            'version' => $installed['version'],
            'installed_commit' => $commit !== '' ? substr($commit, 0, 7) : null,
            'upstream_commit' => $installed['upstream_commit'] ? substr((string) $installed['upstream_commit'], 0, 7) : null,
            'latest' => $latest,
            'update' => $sha !== '' && ! $same,
            'changes' => $commit !== '' && $sha !== '' && ! $same ? $this->evolutionChanges($commit, $sha, $repo) : null,
        ];
    }

    /** Commits do projeto oficial entre o código instalado e o mais novo (o que muda ao atualizar). */
    private function evolutionChanges(string $from, string $to, string $repo = 'evolution-foundation/evolution-go'): ?array
    {
        return Cache::remember('omniflow:compare:'.md5($repo).':'.substr($from, 0, 12).':'.substr($to, 0, 12), 600, function () use ($from, $to, $repo) {
            try {
                $r = Http::withHeaders(['Accept' => 'application/vnd.github+json', 'User-Agent' => 'OmniFlow-Updater'])->timeout(15)
                    ->get("https://api.github.com/repos/{$repo}/compare/{$from}...{$to}");
                if (! $r->successful()) {
                    return null;
                }
                $j = $r->json();
                $commits = array_reverse(array_slice((array) ($j['commits'] ?? []), -30));

                return [
                    'ahead_by' => (int) ($j['ahead_by'] ?? count($commits)),
                    'files' => count((array) ($j['files'] ?? [])),
                    'url' => $j['html_url'] ?? null,
                    'commits' => array_map(fn ($c) => [
                        'short' => substr((string) ($c['sha'] ?? ''), 0, 7),
                        'message' => Str::limit(strtok((string) ($c['commit']['message'] ?? ''), "\n") ?: '', 140),
                        'date' => $c['commit']['committer']['date'] ?? null,
                    ], $commits),
                ];
            } catch (Throwable) {
                return null;
            }
        });
    }

    /** Última versão publicada no GitHub (usada só se a release do código atual ainda não existir). */
    public function latestRelease(bool $refresh = false): ?array
    {
        $repo = $this->repo();
        if (! $repo) {
            return null;
        }
        $key = 'omniflow:latest-release';
        if ($refresh) {
            Cache::forget($key);
        }

        return Cache::remember($key, 1800, fn () => $this->release("https://api.github.com/repos/{$repo}/releases/latest", $repo, null));
    }

    /** Release fixa com o pacote do último código (montada a cada push na main). */
    public function packageRelease(): ?array
    {
        $repo = $this->repo();
        if (! $repo) {
            return null;
        }

        $tag = (string) config('omniflow.update_package_tag', 'codigo-atual');

        return $this->release("https://api.github.com/repos/{$repo}/releases/tags/".rawurlencode($tag), $repo, $tag);
    }

    /** $tag null = última versão publicada. */
    private function release(string $url, string $repo, ?string $tag): ?array
    {
        try {
            $res = $this->github()->get($url);
        } catch (Throwable) {
            $res = null;
        }
        if ($res && $res->status() === 404 && ! self::token()) {
            return null;
        }
        if (! $res || ! $res->successful()) {
            // API no limite (403) ou fora: repositório público baixa pelo link direto da release, sem a API
            $direct = $this->directRelease($repo, $tag);
            if ($direct !== false) {
                return $direct;
            }
            if ($res && $res->status() === 404) {
                return null;
            }
            throw new RuntimeException($this->githubError($res, $repo));
        }
        $r = $res->json();
        $asset = collect($r['assets'] ?? [])->firstWhere('name', config('omniflow.update_asset'));
        $sum = collect($r['assets'] ?? [])->firstWhere('name', config('omniflow.update_asset').'.sha256');
        $body = (string) ($r['body'] ?? '');

        return [
            'version' => ltrim((string) ($r['tag_name'] ?? ''), 'v'),
            'commit' => preg_match('/^commit:\s*([0-9a-f]{40})/m', $body, $m) ? $m[1] : null,
            'name' => $r['name'] ?? $r['tag_name'] ?? '',
            'notes' => mb_substr($body, 0, 20000),
            'published_at' => $r['published_at'] ?? null,
            'url' => $r['html_url'] ?? null,
            'asset' => $asset ? ['api_url' => $asset['url'], 'download_url' => $asset['browser_download_url'], 'size' => $asset['size']] : null,
            'sha256_asset' => $sum ? ['api_url' => $sum['url'], 'download_url' => $sum['browser_download_url']] : null,
        ];
    }

    /**
     * Pacote pelo link público da release (github.com/DONO/REPO/releases/download/TAG/ARQUIVO), sem a API.
     * false = não deu para ver (privado ou sem internet); null = a release não tem o pacote.
     *
     * @return array<string,mixed>|null|false
     */
    private function directRelease(string $repo, ?string $tag): array|null|false
    {
        $name = (string) config('omniflow.update_asset');
        $base = $tag === null ? "https://github.com/{$repo}/releases/latest/download" : "https://github.com/{$repo}/releases/download/".rawurlencode($tag);
        try {
            $head = Http::withHeaders(['User-Agent' => 'OmniFlow-Updater'])->timeout(20)->head("{$base}/{$name}");
        } catch (Throwable) {
            return false;
        }
        if ($head->status() === 404) {
            return $this->gitHead($repo, (string) config('omniflow.update_branch', 'main')) !== null ? null : false;
        }
        if (! $head->successful()) {
            return false;
        }

        return [
            'version' => $tag ?? 'latest',
            'commit' => null,
            'name' => $tag ?? 'latest',
            'notes' => '',
            'published_at' => null,
            'url' => "https://github.com/{$repo}/releases",
            'asset' => ['api_url' => "{$base}/{$name}", 'download_url' => "{$base}/{$name}", 'size' => null],
            'sha256_asset' => ['api_url' => "{$base}/{$name}.sha256", 'download_url' => "{$base}/{$name}.sha256"],
            'direct' => true,
        ];
    }

    private function github()
    {
        $h = Http::withHeaders(['Accept' => 'application/vnd.github+json', 'User-Agent' => 'OmniFlow-Updater'])->timeout(30);
        if ($token = self::token()) {
            $h = $h->withToken((string) $token);
        }

        return $h;
    }

    /**
     * Baixa o pacote do último código do GitHub (release "codigo-atual", montada a cada push) e confere
     * o SHA-256 publicado junto. Sem essa release ainda, usa a última versão publicada.
     */
    public function download(): array
    {
        $r = $this->packageRelease();
        if ($r && $r['asset']) {
            $latest = $this->latestCode(true);
            if ($latest && $r['commit'] && $r['commit'] !== $latest['sha']) {
                throw new RuntimeException('O GitHub ainda está montando o pacote do código mais novo ('.$latest['short'].'). Leva uns 5 minutos depois de cada atualização: tente de novo daqui a pouco. Nada foi alterado.');
            }
            $r['version'] = $r['commit'] ? substr($r['commit'], 0, 7) : 'codigo-atual';
        } else {
            $r = $this->latestRelease(true);
        }
        if (! $r || ! $r['asset']) {
            throw new RuntimeException('Ainda não há pacote '.config('omniflow.update_asset').' publicado no GitHub (aba Actions › "Pacote para instalação").');
        }
        $file = $this->dir().'/omniflow-'.$r['version'].'.zip';
        $private = (bool) self::token() && empty($r['direct']); // link direto: público, sem token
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
            // Pelo link direto não dá para saber antes se a release tem o .sha256: só confere quando ele existe
            $skip = ! empty($r['direct']) && $sumRes->status() === 404;
            if (! $skip && ! hash_equals($expected, hash_file('sha256', $file))) {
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
