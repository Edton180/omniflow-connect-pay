<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use App\Services\Sequences\SequenceService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Sequências: sequences {action: enroll|stats, id}. enroll aceita contact_ids[] ou tag (todos os
 * contatos com a etiqueta). Etapas e cadastro da sequência vão pela API de dados (tabelas sequences e
 * sequence_steps); o envio é feito pelo servidor (sequences:run).
 */
class Sequences extends ServerFunction
{
    public function __construct(private readonly SequenceService $sequences) {}

    public function handle(Request $request, Viewer $viewer): array
    {
        $id = (string) $request->input('id', '');
        $tenant = DB::table('sequences')->where('id', $id)->value('tenant_id');
        if (! $tenant || ! $viewer->canAccessTenant($tenant)) {
            $this->fail('Sequência não encontrada.', 404);
        }
        try {
            if ($request->input('action') === 'enroll') {
                $ids = array_filter((array) $request->input('contact_ids', []), 'is_string');
                $tag = trim((string) $request->input('tag', ''));
                if ($tag !== '') {
                    $ids = array_merge($ids, DB::table('contacts')->where('tenant_id', $tenant)
                        ->whereJsonContains('tags', $tag)->limit(SequenceService::MAX_ENROLL)->pluck('id')->all());
                }
                if (! $ids) {
                    $this->fail('Escolha os contatos ou uma etiqueta.');
                }

                return ['success' => true, 'enrolled' => $this->sequences->enroll($id, $ids, $tag !== '' ? 'tag' : 'manual')];
            }

            return ['success' => true] + $this->sequences->stats($id);
        } catch (\InvalidArgumentException $e) {
            $this->fail($e->getMessage());
        }
    }
}
