<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use App\Services\System\UpdateService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\RateLimiter;
use Symfony\Component\Process\PhpExecutableFinder;
use Throwable;

/**
 * Super admin › Atualização: system-update {action: status|check|apply|token|evolution|whatsapp_bob}; tudo que não é status/check exige {password}
 * apply roda em segundo plano (o painel acompanha pelo status); os canais seguem funcionando.
 */
class SystemUpdate extends ServerFunction
{
    public function __construct(private readonly UpdateService $updates, private readonly \App\Services\System\UpdateAgent $agent) {}

    public function handle(Request $request, Viewer $viewer): array
    {
        $this->requireSuperAdmin($viewer);
        $action = (string) $request->input('action', 'status');
        if (! in_array($action, ['status', 'check'], true)) {
            $this->confirmPassword($request, $viewer);
        }
        if ($action === 'token') {
            // Token de leitura do GitHub para repositório privado (vazio = apagar). Conferido antes de salvar.
            try {
                $access = $this->updates->saveToken((string) $request->input('token', ''), $viewer->id);
            } catch (\RuntimeException $e) {
                $this->fail($e->getMessage());
            }
            \App\Support\Audit::log($request->input('token') ? 'system.github_token_saved' : 'system.github_token_removed', [], 'system', null, null, $viewer->id);

            return ['success' => true, 'access' => $access];
        }
        if ($action === 'evolution' || $action === 'whatsapp_bob') {
            // Evolution Go e API WhatsApp BOB: sempre pelo agente do servidor (são contêineres do Docker)
            if ($action === 'whatsapp_bob') {
                $bob = $this->updates->bobStatus(true);
                if (! $bob['enabled']) {
                    $this->fail('A API WhatsApp BOB não está instalada. Rode no servidor: sudo bash scripts/whatsapp-bob.sh instalar');
                }
                if (! $bob['latest'] && ! $request->boolean('force')) {
                    // Não é "já está em dia": o repositório não abriu (privado sem token, token recusado, rede...)
                    $this->fail($bob['error'] ?: 'Não consegui ler o repositório da API WhatsApp BOB no GitHub.');
                }
                if (! $bob['update'] && ! $request->boolean('force')) {
                    $this->fail('A API WhatsApp BOB já está com o código mais novo do repositório.');
                }
            }
            try {
                $this->agent->request($action, (string) $request->input('source', 'omniflow'), $viewer->id);
            } catch (\InvalidArgumentException $e) {
                $this->fail($e->getMessage());
            }

            return ['success' => true, 'started' => true, 'agent' => $this->agent->status()];
        }
        if ($action !== 'apply') {
            return ['success' => true, 'agent' => $this->agent->status()] + $this->updates->status($action === 'check');
        }

        $status = $this->updates->status(true);
        if (! $status['can_apply']) {
            // Docker e VPS: o agente do servidor (scripts/atualizador.sh) aplica em até 1 minuto
            if ($status['latest'] && ! $status['available'] && ! $request->boolean('force')) {
                $this->fail('Você já está com o código mais novo do GitHub.');
            }
            try {
                $this->agent->request('sistema', 'omniflow', $viewer->id);
            } catch (\InvalidArgumentException $e) {
                $this->fail($e->getMessage());
            }

            return ['success' => true, 'started' => true, 'agent' => $this->agent->status()];
        }
        if (! $status['available'] && ! $request->boolean('force')) {
            $this->fail('Você já está com o código mais novo do GitHub.');
        }
        if (UpdateService::updating()) {
            $this->fail('Já existe uma atualização em andamento.');
        }
        $this->updates->step('Preparando a atualização', 1);

        $php = (new PhpExecutableFinder)->find(false);
        if ($php && function_exists('proc_open') && PHP_OS_FAMILY !== 'Windows') {
            // processo separado: continua mesmo se o navegador fechar
            $cmd = escapeshellarg($php).' '.escapeshellarg(base_path('artisan')).' omniflow:atualizar --github --no-interaction > '
                .escapeshellarg($this->updates->dir().'/last.log').' 2>&1 &';
            proc_close(proc_open($cmd, [], $pipes, base_path()));

            return ['success' => true, 'started' => true];
        }
        // sem processos (algumas hospedagens): roda nesta requisição
        try {
            $d = $this->updates->download();
            $r = $this->updates->apply($d['file']);

            return ['success' => true, 'started' => true, 'result' => $r];
        } catch (Throwable $e) {
            $this->fail($e->getMessage());
        }
    }

    /** Trocar o código do servidor (ou o token) pede a senha de novo: uma sessão roubada não basta. */
    private function confirmPassword(Request $request, Viewer $viewer): void
    {
        $key = 'system-update-senha:'.$viewer->id;
        if (RateLimiter::tooManyAttempts($key, 5)) {
            $this->fail('Muitas senhas erradas. Tente de novo em '.ceil(RateLimiter::availableIn($key) / 60).' min.', 429);
        }
        $hash = DB::table('users')->where('id', $viewer->id)->value('password');
        if (! $hash || ! Hash::check((string) $request->input('password'), $hash)) {
            RateLimiter::hit($key, 600);
            $this->fail('Senha incorreta.', 403);
        }
        RateLimiter::clear($key);
    }
}
