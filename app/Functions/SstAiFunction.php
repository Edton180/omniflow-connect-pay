<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\DataException;
use App\Data\Viewer;
use App\Services\Sst\SstAi;
use App\Services\Sst\SstIndicators;
use Illuminate\Http\Request;

/**
 * sst-ai {action, tenant_id, ...}
 *
 * Indicadores: indicators, population (company_id opcional, months).
 * IA (a mesma da empresa, de Chatbot › Provedores de IA): status, exams, apply_exams, pcmso, photo, add_risks, atestado, exam, summary, history.
 * Qualquer pessoa da equipe da empresa; o que grava passa pelas mesmas regras das telas.
 */
class SstAiFunction extends ServerFunction
{
    public function handle(Request $request, Viewer $viewer): array
    {
        $in = $request->all();
        $tenantId = (string) ($in['tenant_id'] ?? '') ?: $viewer->primaryTenantId();
        if (! $tenantId || ! $viewer->canAccessTenant($tenantId)) {
            $this->fail('Não encontrado.', 404);
        }
        $company = (string) ($in['company_id'] ?? '');
        $months = (int) ($in['months'] ?? 12) ?: 12;
        $items = array_values(array_filter((array) ($in['items'] ?? []), 'is_array'));
        try {
            return match ((string) ($in['action'] ?? '')) {
                'indicators' => SstIndicators::indicators($tenantId, $company ?: null, $months),
                'population' => SstIndicators::population($tenantId, $company ?: null, $months),
                'exams' => SstAi::suggestExams($viewer, $tenantId, $company, (string) ($in['role_id'] ?? '')),
                'apply_exams' => SstAi::applyExams($viewer, $tenantId, $company, (string) ($in['role_id'] ?? ''), $items),
                'pcmso' => SstAi::pcmsoDraft($viewer, $tenantId, $company),
                'photo' => SstAi::photoRisks($viewer, $tenantId, $company, ($in['sector_id'] ?? null) ?: null, (string) ($in['image'] ?? '')),
                'add_risks' => SstAi::addRisks($viewer, $tenantId, $company, ($in['sector_id'] ?? null) ?: null, $items),
                'exam' => SstAi::readExam($viewer, $tenantId, (string) ($in['image'] ?? ''), (string) ($in['exam_name'] ?? 'Exame'), in_array($in['type'] ?? null, ['audiometria', 'acuidade', 'espirometria'], true) ? $in['type'] : null),
                'atestado' => SstAi::readAtestado($viewer, $tenantId, ($in['image'] ?? null) ?: null, ($in['request_id'] ?? null) ?: null),
                'summary' => SstAi::summary($viewer, $tenantId, $company ?: null, $months),
                'status' => SstAi::status($tenantId),
                'history' => ['runs' => SstAi::history($tenantId, in_array($in['kind'] ?? '', SstAi::KINDS, true) ? $in['kind'] : null)],
                default => $this->fail('Ação inválida.', 400),
            };
        } catch (DataException $e) {
            $this->fail($e->getMessage(), $e->status);
        }
    }
}
