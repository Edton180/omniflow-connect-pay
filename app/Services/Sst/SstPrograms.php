<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Sst;

use App\Data\DataException;
use App\Data\Viewer;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Programas e documentos da empresa atendida (PGR, PGRTR, PAE, declaração de ausência de risco e
 * levantamento preliminar). O rascunho é livre; ao emitir, o servidor congela empresa, responsável,
 * inventário de riscos e plano de ação no documento. Emitido não muda: só cancela ou renova
 * (nova versão a partir da anterior).
 */
class SstPrograms
{
    public const KINDS = ['pgr', 'pgrtr', 'pae', 'ausencia', 'preliminar', 'ltcat', 'ltip', 'aep', 'aet', 'ppr', 'pca'];

    /** Programas com validade padrão de 2 anos (NR-1: revisão do PGR a cada dois anos, no máximo). */
    private const TWO_YEARS = ['pgr', 'pgrtr'];

    public static function beforeSave(array $changes, ?array $old, ?string $userId): array
    {
        $merged = array_merge($old ?? [], $changes);
        if (array_key_exists('kind', $changes) && ! in_array($changes['kind'], self::KINDS, true)) {
            throw new DataException('Tipo de documento inválido.', 422, 'invalid_value');
        }
        if (array_key_exists('status', $changes) && ! in_array($changes['status'], ['draft', 'review', 'issued', 'canceled'], true)) {
            throw new DataException('Situação do documento inválida.', 422, 'invalid_value');
        }
        // O que o servidor preenche não vem da tela
        unset($changes['snapshot'], $changes['issued_at'], $changes['issued_by'], $changes['auth_code'], $changes['review_task_id'], $changes['reviewed_at']);
        if (! empty($changes['attachment_url']) && ! preg_match('#^(https://|/)\S{1,499}$#', (string) $changes['attachment_url'])) {
            throw new DataException('Anexo inválido.', 422, 'invalid_value');
        }

        if ($old === null) {
            $changes['status'] = 'draft';
            $changes['version'] = 1;
            if (! empty($changes['previous_id'])) {
                $prev = DB::table('sst_programs')->where('id', $changes['previous_id'])->first();
                if (! $prev || $prev->company_id !== ($changes['company_id'] ?? null) || $prev->tenant_id !== ($changes['tenant_id'] ?? null)) {
                    throw new DataException('Versão anterior inválida.', 422, 'invalid_reference');
                }
                $changes['version'] = (int) $prev->version + 1;
                $changes['kind'] ??= $prev->kind;
                $changes['title'] ??= $prev->title;
                $changes['responsible_id'] ??= $prev->responsible_id;
                $changes['sections'] ??= $prev->sections;
            }

            return $changes;
        }

        $was = $old['status'] ?? 'draft';
        if ($was === 'canceled') {
            throw new DataException('Documento cancelado não muda.', 409, 'locked');
        }
        if ($was === 'issued') {
            if (array_diff(array_keys($changes), ['status', 'updated_at']) || ($changes['status'] ?? null) !== 'canceled') {
                throw new DataException('Documento emitido não muda. Use Renovar para criar a próxima versão.', 409, 'locked');
            }

            return $changes;
        }
        unset($changes['version'], $changes['previous_id']);

        // Em revisão: só o revisor decide (aprovar e emitir, ou devolver com observação)
        if ($was === 'review') {
            if (array_diff(array_keys($changes), ['status', 'review_note', 'updated_at']) || ! in_array($changes['status'] ?? null, ['draft', 'issued'], true)) {
                throw new DataException('Documento em revisão. Devolva para rascunho para editar.', 409, 'locked');
            }
            // O revisor escolhido decide; se ele não tem acesso ao sistema, qualquer um da equipe pode
            $reviewerUser = DB::table('sst_professionals')->where('id', $merged['reviewer_id'] ?? null)->value('user_id');
            $viewer = Viewer::current();
            if ($reviewerUser && $reviewerUser !== $viewer->id && ! $viewer->isAdminOf($merged['tenant_id'] ?? null)) {
                throw new DataException('Só o revisor escolhido ou o administrador pode aprovar ou devolver este documento.', 403, 'not_reviewer');
            }
            $changes['reviewed_at'] = now()->toDateTimeString();
        }
        if (($changes['status'] ?? null) === 'review') {
            if (empty($merged['reviewer_id'])) {
                throw new DataException('Escolha o revisor.', 422, 'missing_reviewer');
            }
            if (empty($merged['responsible_id'])) {
                throw new DataException('Escolha o profissional responsável antes de mandar para revisão.', 422, 'missing_responsible');
            }
        }
        if (($changes['status'] ?? null) === 'issued' && ! empty($merged['external']) && empty($merged['attachment_url'])) {
            throw new DataException('Anexe o PDF do laudo externo antes de emitir.', 422, 'missing_attachment');
        }

        if (($changes['status'] ?? null) === 'issued') {
            if (empty($merged['responsible_id'])) {
                throw new DataException('Escolha o profissional responsável antes de emitir.', 422, 'missing_responsible');
            }
            $from = $merged['valid_from'] ?: now()->toDateString();
            $changes['valid_from'] = $from;
            if (empty($merged['valid_until']) && in_array($merged['kind'], self::TWO_YEARS, true)) {
                $changes['valid_until'] = date('Y-m-d', strtotime($from.' +2 years'));
            }
            $changes['snapshot'] = json_encode(self::snapshot($merged), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            $changes['issued_at'] = now()->toDateTimeString();
            $changes['issued_by'] = $userId;
            // Código para conferir a autenticidade do documento impresso
            do {
                $code = substr(str_replace(['0', 'O', '1', 'I'], '', strtoupper(bin2hex(random_bytes(8)))), 0, 10);
            } while (strlen($code) < 10 || DB::table('sst_programs')->where('auth_code', $code)->exists());
            $changes['auth_code'] = $code;
        }

        return $changes;
    }

    /** Mandado para revisão: tarefa para o revisor; revisão decidida: tarefa concluída. */
    public static function afterUpdate(array $new, array $old): void
    {
        $was = $old['status'] ?? 'draft';
        $now = $new['status'] ?? 'draft';
        if ($was === $now) {
            return;
        }
        if ($now === 'review') {
            $reviewer = DB::table('sst_professionals')->where('id', $new['reviewer_id'])->first(['name', 'user_id']);
            $company = DB::table('sst_companies')->where('id', $new['company_id'])->first(['name', 'trade_name']);
            $id = (string) Str::uuid();
            DB::table('tasks')->insert([
                'id' => $id, 'tenant_id' => $new['tenant_id'],
                'title' => mb_substr('Revisar '.($new['title'] ?: strtoupper((string) $new['kind'])).' v'.$new['version'].': '.($company->trade_name ?? $company->name ?? ''), 0, 255),
                'description' => 'Revisor: '.($reviewer->name ?? '').'. Abra a empresa em Segurança do Trabalho › Empresas atendidas, aba Programas e laudos, para aprovar ou devolver.',
                'due_at' => now()->addDays(2)->format('Y-m-d H:i:s'), 'status' => 'pending', 'priority' => 'medium',
                // Revisor sem acesso ao sistema: a tarefa fica com quem mandou para revisão, para não sumir
                'assigned_to' => $reviewer->user_id ?? Viewer::current()->id ?: null, 'created_at' => now(), 'updated_at' => now(),
            ]);
            DB::table('sst_programs')->where('id', $new['id'])->update(['review_task_id' => $id]);

            return;
        }
        if ($was === 'review' && ! empty($new['review_task_id'])) {
            DB::table('tasks')->where('id', $new['review_task_id'])->where('status', '!=', 'done')
                ->update(['status' => 'done', 'completed_at' => now(), 'updated_at' => now()]);
        }
    }

    /** Rascunho pode ser apagado; emitido fica como histórico (cancele). */
    public static function checkDelete(array $old): void
    {
        if (($old['status'] ?? 'draft') === 'review') {
            throw new DataException('Documento em revisão. Devolva para rascunho antes de excluir.', 409, 'locked');
        }
        if (($old['status'] ?? 'draft') !== 'draft') {
            throw new DataException('Documento emitido não é excluído. Cancele se não vale mais.', 409, 'locked');
        }
    }

    /** Cópia do que o documento mostra, como estava no dia da emissão. */
    public static function snapshot(array $p): array
    {
        $company = DB::table('sst_companies')->where('id', $p['company_id'])->first();
        $pro = DB::table('sst_professionals')->where('id', $p['responsible_id'])->first(['name', 'kind', 'council', 'council_number', 'council_state']);
        $names = fn (string $t) => DB::table($t)->where('company_id', $p['company_id'])->pluck('name', 'id')->all();
        [$sectors, $ghes, $roles] = [$names('sst_sectors'), $names('sst_ghes'), $names('sst_roles')];
        $risks = DB::table('sst_risks')->where('company_id', $p['company_id'])->where('is_active', true)
            ->orderByDesc('score')->orderBy('hazard')->get();
        $matrix = RiskMatrix::resolve((string) $p['tenant_id'], null, (string) $p['company_id']);
        $hazards = $risks->pluck('hazard', 'id')->all();
        // Cada risco guarda a matriz em que foi avaliado: o documento mostra o critério de cada uma
        $matrices = [];
        $matrixOf = function ($r) use (&$matrices, $p) {
            if ($r->score === null) {
                return null;
            }
            // Risco avaliado sem matriz gravada foi avaliado na embutida (não na da empresa de hoje)
            $m = $r->matrix_id ? RiskMatrix::resolve((string) $p['tenant_id'], $r->matrix_id, null) : RiskMatrix::builtin();
            $key = $m['id'] ?? 'builtin';
            if (! isset($matrices[$key])) {
                $name = $m['id'] ? DB::table('sst_risk_matrices')->where('id', $m['id'])->value('name') : 'Matriz padrão do sistema';
                $matrices[$key] = ['name' => $name] + self::matrixDef($m);
            }

            return array_search($key, array_keys($matrices), true);
        };

        return [
            'company' => $company ? [
                'name' => $company->name, 'trade_name' => $company->trade_name, 'doc_type' => $company->doc_type, 'document' => $company->document,
                'cnae' => $company->cnae, 'risk_grade' => $company->risk_grade,
                'address' => trim(implode(', ', array_filter([$company->address, $company->number, $company->district]))),
                'city' => $company->city, 'state' => $company->state,
            ] : null,
            'employees' => DB::table('sst_employees')->where('company_id', $p['company_id'])->where('status', '!=', 'dismissed')->count(),
            'responsible' => $pro ? (array) $pro : null,
            'matrix' => self::matrixDef($matrix),
            'risks' => $risks->map(fn ($r) => [
                'matrix' => $matrixOf($r),
                'hazard_type' => $r->hazard_type, 'hazard' => $r->hazard, 'esocial_code' => $r->esocial_code,
                // Lotação do risco: o PPP usa para montar os períodos passados com o documento da época
                'sector_id' => $r->sector_id, 'ghe_id' => $r->ghe_id, 'role_id' => $r->role_id,
                'where' => implode(' · ', array_filter([$sectors[$r->sector_id] ?? null, isset($ghes[$r->ghe_id]) ? 'GHE '.$ghes[$r->ghe_id] : null, $roles[$r->role_id] ?? null])) ?: 'Empresa toda',
                'source' => $r->source, 'damage' => $r->damage, 'exposure' => $r->exposure, 'assessment' => $r->assessment,
                'technique' => $r->technique, 'measured_value' => $r->measured_value !== null ? (float) $r->measured_value : null,
                'limit_value' => $r->limit_value !== null ? (float) $r->limit_value : null, 'unit' => $r->unit, 'exposure_time' => $r->exposure_time,
                'special_activity' => (bool) $r->special_activity,
                'insalubrity' => $r->insalubrity, 'insalubrity_annex' => $r->insalubrity_annex, 'danger_annex' => $r->danger_annex, 'probability' => $r->probability, 'severity' => $r->severity,
                'score' => $r->score, 'level' => $r->level, 'level_color' => $r->level_color,
                'controls' => $r->controls, 'epc' => $r->epc, 'epi' => $r->epi, 'assessed_at' => $r->assessed_at,
            ])->all(),
            'actions' => DB::table('sst_actions')->where('company_id', $p['company_id'])->where('status', '!=', 'canceled')
                ->orderByRaw('due_date is null')->orderBy('due_date')->get()
                ->map(fn ($a) => ['title' => $a->title, 'risk' => $hazards[$a->risk_id] ?? null, 'control' => $a->control, 'responsible' => $a->responsible, 'due_date' => $a->due_date, 'status' => $a->status])->all(),
            'matrices' => array_values($matrices),
        ];
    }

    private static function matrixDef(array $m): array
    {
        return ['probability_labels' => $m['probability_labels'], 'severity_labels' => $m['severity_labels'], 'formula' => $m['formula'], 'bands' => $m['bands']];
    }
}
