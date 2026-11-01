<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use App\Services\System\UpdateService;
use Illuminate\Http\Request;
use Symfony\Component\Process\PhpExecutableFinder;
use Throwable;

/**
 * Super admin › Atualização: system-update {action: status|check|apply}
 * apply roda em segundo plano (o painel acompanha pelo status); os canais seguem funcionando.
 */
class SystemUpdate extends ServerFunction
{
    public function __construct(private readonly UpdateService $updates) {}

    public function handle(Request $request, Viewer $viewer): array
    {
        $this->requireSuperAdmin($viewer);
        $action = (string) $request->input('action', 'status');
        if ($action !== 'apply') {
            return ['success' => true] + $this->updates->status($action === 'check');
        }

        $status = $this->updates->status(true);
        if (! $status['can_apply']) {
            $this->fail('Nesta instalação ('.$status['install_type'].') atualize pelo servidor: '.$status['how_to']);
        }
        if (! $status['available'] && ! $request->boolean('force')) {
            $this->fail('Você já está na versão mais nova.');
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
}
