<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use App\Services\System\DataRetention;
use App\Services\System\SystemHealth as Health;
use App\Support\Audit;
use App\Support\MediaStorage;
use App\Support\Settings;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

/**
 * Saúde do servidor para o painel do super admin: system-health {action}
 *   (sem action)  resumo do painel inicial: banco, arquivos e fila
 *   details       disco, memória, CPU, banco, fila, mídias, guardião, retenção e afinação do hardware
 *   settings      salva prazos de retenção, limites do guardião e afinação automática
 *   prune         roda a limpeza agora (em segundo plano)
 *   tune          pede ao agente do servidor para ajustar PHP, banco e fila ao hardware
 */
class SystemHealth extends ServerFunction
{
    private const SETTINGS = ['retention_media_days', 'retention_messages_days', 'retention_webhook_logs_days', 'retention_failed_jobs_days',
        'retention_overrides', 'guardian_alert_percent', 'guardian_emergency_percent', 'hardware_auto_tune'];

    public function handle(Request $request, Viewer $viewer): array|Response
    {
        $this->requireSuperAdmin($viewer);
        $health = app(Health::class);
        switch ((string) $request->input('action', '')) {
            case 'details':
                return ['success' => true, 'agent_available' => $health->agentAvailable(), 'settings' => array_intersect_key(Settings::all(), array_flip(self::SETTINGS))]
                    + $health->snapshot($request->boolean('fresh'));
            case 'settings':
                $values = array_intersect_key((array) $request->input('settings', []), array_flip(self::SETTINGS));
                $alert = (int) ($values['guardian_alert_percent'] ?? Settings::get('guardian_alert_percent'));
                $emergency = (int) ($values['guardian_emergency_percent'] ?? Settings::get('guardian_emergency_percent'));
                if ($alert < 50 || $emergency > 99 || $alert >= $emergency) {
                    $this->fail('Use um alerta entre 50% e o limite de emergência, e emergência até 99%.');
                }
                Settings::save($values);
                Audit::log('settings.updated', ['keys' => array_keys($values)], 'system_settings', null, null, $viewer->id);

                return ['success' => true, 'settings' => array_intersect_key(Settings::all(), array_flip(self::SETTINGS))];
            case 'prune':
                dispatch(fn () => app(DataRetention::class)->run())->afterResponse();
                Audit::log('system.retention_run', [], 'system_settings', null, null, $viewer->id);

                return ['success' => true, 'started' => true];
            case 'tune':
                if (! $health->agentAvailable()) {
                    $this->fail('A afinação automática precisa da instalação em VPS ou Docker (instalar.sh). Na hospedagem compartilhada, a hospedagem controla PHP e banco.');
                }

                return ['success' => true, 'request' => $health->requestAgent('tune', $viewer->id)];
        }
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

        // Guardião do disco (system:guardian a cada 5 minutos)
        $out['guardian'] = Cache::get('omniflow:guardian:last');

        return $out;
    }
}
