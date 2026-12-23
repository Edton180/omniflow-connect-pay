<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Access;
use App\Data\DataException;
use App\Data\Viewer;
use App\Services\AI\AiProviders;
use App\Services\Sst\SstPsychosocial;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * sst-psy {action, id}: results (refaz o resultado), add (respostas em papel ou planilha),
 * invite (WhatsApp, e-mail ou SMS), analyze (leitura pela IA) e to_pgr (fatores em atenção viram
 * riscos, ações e tarefas). Só administradores e gerentes da empresa.
 */
class SstPsy extends ServerFunction
{
    public function __construct(private readonly AiProviders $ai) {}

    public function handle(Request $request, Viewer $viewer): array
    {
        $in = $request->all();
        $s = DB::table('sst_psy_surveys')->where('id', (string) ($in['id'] ?? ''))->first();
        if (! $s || ! ($viewer->isSuperAdmin || Access::manages($viewer, $s->tenant_id))) {
            $this->fail('Avaliação não encontrada.', 404);
        }
        try {
            return match ((string) ($in['action'] ?? '')) {
                'results' => ['results' => SstPsychosocial::refresh($s->id)],
                'add' => ['added' => SstPsychosocial::addMany($s, (array) ($in['rows'] ?? []), ($in['channel'] ?? '') === 'sheet' ? 'sheet' : 'paper')],
                'invite' => SstPsychosocial::invite($s, (string) ($in['channel'] ?? ''), isset($in['employee_ids']) ? array_values(array_filter((array) $in['employee_ids'], 'is_string')) : null),
                'analyze' => ['summary' => SstPsychosocial::analyze($s, $this->ai)],
                'to_pgr' => SstPsychosocial::toPgr($s),
                default => $this->fail('Ação inválida.', 400),
            };
        } catch (DataException $e) {
            $this->fail($e->getMessage(), $e->status);
        }
    }
}
