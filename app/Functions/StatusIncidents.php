<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Schema;
use App\Data\Viewer;
use App\Services\Status\StatusPage;
use App\Support\Audit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * status-incidents (administrador do sistema): avisos da página pública de status.
 *   list · save {id?, module, severity, title, message} · resolve {id} · remove {id}
 */
class StatusIncidents extends ServerFunction
{
    public function handle(Request $request, Viewer $viewer): array
    {
        $this->requireSuperAdmin($viewer);
        $action = (string) $request->input('action', 'list');
        $id = (string) $request->input('id', '');

        if ($action === 'save') {
            $module = (string) $request->input('module');
            $severity = (string) $request->input('severity', 'minor');
            $title = trim((string) $request->input('title'));
            if (! isset(StatusPage::MODULES[$module]) || ! in_array($severity, StatusPage::SEVERITIES, true) || $title === '' || mb_strlen($title) > 120) {
                $this->fail('Escolha o módulo e a gravidade e escreva um título de até 120 letras.', 422);
            }
            $row = ['module' => $module, 'severity' => $severity, 'title' => $title,
                'message' => mb_substr(trim((string) $request->input('message', '')), 0, 2000) ?: null, 'updated_at' => now()];
            if ($id !== '') {
                DB::table('status_incidents')->where('id', $id)->update($row);
            } else {
                $id = Schema::newId();
                DB::table('status_incidents')->insert($row + ['id' => $id, 'started_at' => now(), 'created_by' => $viewer->id, 'created_at' => now()]);
            }
            Audit::log('status.incident_saved', ['module' => $module, 'severity' => $severity, 'title' => $title], 'status_incidents', $id, null);
        } elseif ($action === 'resolve') {
            DB::table('status_incidents')->where('id', $id)->whereNull('resolved_at')->update(['resolved_at' => now(), 'updated_at' => now()]);
        } elseif ($action === 'remove') {
            DB::table('status_incidents')->where('id', $id)->delete();
        } elseif ($action !== 'list') {
            $this->fail('Ação desconhecida.', 422);
        }
        StatusPage::forget();

        return ['success' => true, 'modules' => StatusPage::MODULES, 'incidents' => DB::table('status_incidents')
            ->orderByRaw('resolved_at is null desc')->orderByDesc('started_at')->limit(50)->get()];
    }
}
