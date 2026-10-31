<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use App\Support\MediaStorage;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

/** Saúde do servidor para o painel do super admin. */
class SystemHealth extends ServerFunction
{
    public function handle(Request $request, Viewer $viewer): array|Response
    {
        $this->requireSuperAdmin($viewer);
        $out = ['database' => 'error', 'storage' => 'error', 'queue' => 'error'];

        try {
            DB::select('select 1');
            $out['database'] = 'ok';
        } catch (Throwable) {
        }

        try {
            $probe = 'branding/.health-'.Str::random(8);
            MediaStorage::disk()->put($probe, 'ok');
            MediaStorage::disk()->delete($probe);
            $out['storage'] = 'ok';
        } catch (Throwable) {
        }

        // Fila: sem jobs presos há mais de 10 minutos e nenhuma falha recente
        try {
            if (config('queue.default') === 'sync') {
                $out['queue'] = 'ok';
            } else {
                $stuck = DB::table('jobs')->where('available_at', '<', now()->subMinutes(10)->timestamp)->whereNull('reserved_at')->count();
                $failed = DB::table('failed_jobs')->where('failed_at', '>', now()->subHour())->count();
                $out['queue'] = $stuck === 0 ? 'ok' : 'error';
                $out['queue_pending_stuck'] = $stuck;
                $out['queue_failed_last_hour'] = $failed;
            }
        } catch (Throwable) {
        }

        return $out;
    }
}
