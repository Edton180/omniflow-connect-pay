<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Access;
use App\Data\Viewer;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * crm-column-delete: exclui uma etapa do CRM sem perder cards.
 *  {column_id, move_to}  passa todos os cards da etapa (inclusive os da lixeira) para move_to e apaga a etapa
 *  {column_id}           só apaga se a etapa estiver vazia
 */
class CrmColumns extends ServerFunction
{
    public function handle(Request $request, Viewer $viewer): array
    {
        $col = DB::table('crm_columns')->where('id', (string) $request->input('column_id'))->first();
        if (! $col || ! $viewer->canAccessTenant($col->tenant_id)) {
            $this->fail('Etapa não encontrada.');
        }
        Access::verify('crm_columns', 'delete', $viewer, [$col->id]);

        $moveTo = (string) $request->input('move_to', '');
        $count = DB::table('crm_leads')->where('column_id', $col->id)->count();
        if ($count > 0) {
            if ($moveTo === '' || $moveTo === $col->id) {
                $this->fail('Escolha para qual etapa os cards vão.', 200, ['cards' => $count]);
            }
            $target = DB::table('crm_columns')->where('id', $moveTo)->where('tenant_id', $col->tenant_id)->first();
            if (! $target) {
                $this->fail('Etapa de destino não encontrada.');
            }
            Access::verify('crm_columns', 'update', $viewer, [$target->id]);
        }

        DB::transaction(function () use ($col, $moveTo, $count) {
            if ($count > 0) {
                $now = now()->utc()->format('Y-m-d H:i:s');
                DB::table('crm_leads')->where('column_id', $col->id)
                    ->update(['column_id' => $moveTo, 'stage_entered_at' => $now, 'follow_up_at' => null, 'updated_at' => $now]);
            }
            DB::table('crm_columns')->where('id', $col->id)->delete();
        });

        return ['success' => true, 'moved' => $count];
    }
}
