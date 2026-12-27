<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Sst;

use App\Data\DataException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Regras de gravação das tabelas de Segurança e Saúde do Trabalho (sst_*), chamadas pelos Hooks:
 * documentos só com números e dígitos verificadores válidos, e vínculos sempre dentro da mesma
 * empresa atendida (um setor de outra empresa ou de outra clínica não pode ser usado).
 */
class SstRules
{
    /** Colunas que guardam só dígitos. */
    private const DIGITS = ['cpf', 'zip', 'cbo', 'cnae'];

    /** Vínculos: coluna => [tabela, precisa ser da mesma empresa atendida]. */
    private const REFS = [
        'company_id' => ['sst_companies', false],
        'contractor_company_id' => ['sst_companies', false],
        'unit_id' => ['sst_units', true],
        'sector_id' => ['sst_sectors', true],
        'role_id' => ['sst_roles', true],
        'ghe_id' => ['sst_ghes', true],
        'pcmso_doctor_id' => ['sst_professionals', false],
        'environment_responsible_id' => ['sst_professionals', false],
        'contact_id' => ['contacts', false],
        'risk_matrix_id' => ['sst_risk_matrices', false],
        'matrix_id' => ['sst_risk_matrices', false],
        'assessor_id' => ['sst_professionals', false],
        'risk_id' => ['sst_risks', true],
        'task_id' => ['tasks', false],
        'responsible_id' => ['sst_professionals', false],
        'reviewer_id' => ['sst_professionals', false],
        'machine_id' => ['sst_machines', true],
        'action_id' => ['sst_actions', true],
        'exam_id' => ['sst_exams', false],
        'employee_id' => ['sst_employees', true],
        'doctor_id' => ['sst_professionals', false],
        'aso_id' => ['sst_asos', true],
        'accident_id' => ['sst_accidents', true],
        'ppe_id' => ['sst_ppe', false],
        'product_id' => ['products', false],
        'course_id' => ['sst_courses', false],
        'training_id' => ['sst_trainings', false],
        'instructor_id' => ['sst_professionals', false],
        'term_id' => ['sst_cipa_terms', false],
        'order_id' => ['sst_work_orders', false],
        'inspection_id' => ['sst_inspections', true],
        'checklist_id' => ['sst_checklists', false],
        'schedule_id' => ['sst_exam_schedules', true],
        'form_id' => ['sst_clinical_forms', false],
        'vaccine_id' => ['sst_vaccines', false],
        'provider_id' => ['sst_providers', false],
    ];

    /** Assuntos da NR-12 usados nas não conformidades das máquinas. */
    public const NR12_TOPICS = ['arranjo', 'eletrica', 'acionamento', 'protecoes', 'emergencia', 'pressurizados', 'transportadores', 'ergonomia', 'riscos_adicionais', 'manutencao', 'sinalizacao', 'manuais', 'procedimentos', 'capacitacao'];

    /** Valores aceitos por coluna (null sempre aceito). */
    private const ENUMS = [
        'sst_risks' => [
            'insalubrity' => ['minimo', 'medio', 'maximo'],
            'hazard_type' => ['fisico', 'quimico', 'biologico', 'ergonomico', 'acidente', 'psicossocial'],
            'exposure' => ['habitual', 'intermitente', 'eventual'],
            'assessment' => ['qualitativa', 'quantitativa'],
        ],
        'sst_inspections' => ['status' => ['draft', 'done']],
        'sst_reports' => ['status' => ['received', 'investigating', 'closed', 'dismissed']],
        'sst_actions' => [
            'status' => ['pending', 'doing', 'done', 'canceled'],
            'control' => ['eliminacao', 'substituicao', 'engenharia', 'administrativa', 'epi'],
        ],
        'sst_machines' => [
            'status' => ['adequate', 'pending', 'blocked'],
        ],
        'sst_exams' => ['kind' => ['clinico', 'complementar']],
        'sst_asos' => [
            'kind' => ['admissional', 'periodico', 'retorno', 'mudanca', 'demissional', 'monitoracao'],
            'result' => ['apto', 'inapto', 'apto_restricao'],
            'status' => ['draft', 'issued'],
        ],
        'sst_employee_exams' => ['result' => ['normal', 'alterado']],
        'sst_consultations' => ['status' => ['waiting', 'called', 'in_progress', 'done', 'missed'], 'kind' => ['admissional', 'periodico', 'retorno', 'mudanca', 'demissional', 'monitoracao']],
        'sst_exam_schedules' => [
            'kind' => ['admissional', 'periodico', 'retorno', 'mudanca', 'demissional', 'monitoracao'],
            'status' => ['scheduled', 'done', 'missed', 'canceled'],
        ],
        'sst_accidents' => [
            'kind' => ['tipico', 'trajeto', 'doenca'],
            'cat_type' => ['inicial', 'reabertura', 'obito'],
            'status' => ['pending', 'issued'],
            'investigation_status' => ['open', 'done'],
        ],
        'sst_leaves' => [
            'reason' => ['doenca', 'acidente_trabalho', 'doenca_ocupacional', 'acidente_trajeto', 'maternidade', 'outros'],
        ],
        'sst_ppe' => [
            'category' => ['cabeca', 'olhos_face', 'auditiva', 'respiratoria', 'tronco', 'membros_superiores', 'membros_inferiores', 'corpo_inteiro', 'quedas'],
        ],
        'sst_ppe_deliveries' => [
            'reason' => ['entrega', 'troca', 'perda', 'dano', 'rodizio'],
            'return_reason' => ['troca', 'desligamento', 'rodizio', 'dano', 'outros'],
        ],
        'sst_trainings' => [
            'kind' => ['training', 'event'],
            'modality' => ['presencial', 'semipresencial', 'ead'],
            'status' => ['planned', 'done', 'canceled'],
        ],
        'sst_training_participants' => [
            'status' => ['enrolled', 'present', 'absent'],
        ],
        'sst_cipa_terms' => ['status' => ['planning', 'election', 'active', 'closed']],
        'sst_cipa_members' => ['side' => ['employer', 'employees'], 'role' => ['presidente', 'vice', 'secretario', 'titular', 'suplente']],
        'sst_cipa_meetings' => ['kind' => ['ordinaria', 'extraordinaria'], 'status' => ['planned', 'done', 'canceled']],
        'sst_brigade_members' => ['role' => ['lider', 'brigadista', 'socorrista']],
        'sst_work_orders' => ['status' => ['draft', 'issued', 'canceled']],
        'sst_machine_findings' => [
            'topic' => self::NR12_TOPICS,
            'severity' => ['low', 'medium', 'high'],
            'status' => ['open', 'fixed'],
        ],
    ];

    /**
     * @param  array  $changes  colunas que estão sendo gravadas
     * @param  array  $merged  registro completo depois da gravação
     */
    public static function apply(string $table, array $changes, array $merged): array
    {
        foreach (self::DIGITS as $col) {
            if (array_key_exists($col, $changes) && $changes[$col] !== null) {
                $changes[$col] = preg_replace('/\D/', '', (string) $changes[$col]) ?: null;
                $merged[$col] = $changes[$col];
            }
        }
        // Documento da empresa ou da unidade: o CNPJ alfanumérico (Receita, desde 07/2026) tem letras
        if (array_key_exists('document', $changes) && $changes['document'] !== null) {
            $changes['document'] = preg_replace('/[^A-Z0-9]/', '', strtoupper((string) $changes['document'])) ?: null;
            $merged['document'] = $changes['document'];
        }

        if (array_key_exists('cpf', $changes) && $changes['cpf'] !== null && ! self::validCpf($changes['cpf'])) {
            throw new DataException('CPF inválido.', 422, 'invalid_cpf');
        }
        if ($table === 'sst_companies' && (array_key_exists('document', $changes) || array_key_exists('doc_type', $changes))) {
            self::checkCompanyDocument((string) ($merged['doc_type'] ?? 'cnpj'), (string) ($merged['document'] ?? ''));
        }
        // Login do profissional: só uma pessoa da própria empresa (recebe as tarefas de revisão do PGR)
        if ($table === 'sst_professionals' && ! empty($changes['user_id'])
            && ! DB::table('profiles')->where('id', $changes['user_id'])->where('tenant_id', $merged['tenant_id'] ?? null)->exists()) {
            throw new DataException('Escolha uma pessoa da sua equipe para o acesso do profissional.', 422);
        }
        if ($table === 'sst_employees' && array_key_exists('status', $changes) && ! in_array($changes['status'], ['active', 'away', 'dismissed'], true)) {
            throw new DataException('Situação do funcionário inválida.', 422);
        }

        foreach (self::ENUMS[$table] ?? [] as $col => $allowed) {
            if (array_key_exists($col, $changes) && $changes[$col] !== null && ! in_array($changes[$col], $allowed, true)) {
                throw new DataException("Valor inválido em {$col}.", 422, 'invalid_value');
            }
        }
        if ($table === 'sst_risk_matrices') {
            RiskMatrix::validate([
                'probability_labels' => self::json($merged['probability_labels'] ?? null),
                'severity_labels' => self::json($merged['severity_labels'] ?? null),
                'formula' => $merged['formula'] ?? 'multiply',
                'bands' => self::json($merged['bands'] ?? null),
            ]);
        }
        if ($table === 'sst_machine_findings' && array_key_exists('status', $changes)) {
            $changes['fixed_at'] = $changes['status'] === 'fixed' ? ($merged['fixed_at'] ?? null ?: now()->toDateTimeString()) : null;
        }
        // Máquina: a tela só escolhe interditar ou liberar; pendente ou adequada sai das não conformidades
        if ($table === 'sst_machines' && array_key_exists('status', $changes) && $changes['status'] !== 'blocked') {
            $changes['status'] = ! empty($merged['id']) && DB::table('sst_machine_findings')->where('machine_id', $merged['id'])->where('status', 'open')->exists() ? 'pending' : 'adequate';
        }
        if ($table === 'sst_actions' && array_key_exists('status', $changes)) {
            $changes['completed_at'] = $changes['status'] === 'done' ? ($merged['completed_at'] ?? null ?: now()->toDateTimeString()) : null;
        }

        if ($table === 'sst_companies' && ! empty($changes['contractor_company_id']) && $changes['contractor_company_id'] === ($merged['id'] ?? null)) {
            throw new DataException('A empresa não pode ser contratante dela mesma.', 422, 'invalid_reference');
        }

        $tenant = (string) ($merged['tenant_id'] ?? '');
        // Mudou a empresa: unidade, setor, cargo e GHE que ficaram também precisam ser da nova
        $companyChanged = array_key_exists('company_id', $changes);
        foreach (self::REFS as $col => [$refTable, $sameCompany]) {
            $value = array_key_exists($col, $changes) ? $changes[$col] : ($companyChanged && $sameCompany ? ($merged[$col] ?? null) : null);
            if ($value === null || $value === '') {
                continue;
            }
            $ref = DB::table($refTable)->where('id', $value)->first($sameCompany ? ['tenant_id', 'company_id'] : ['tenant_id']);
            if (! $ref || (string) $ref->tenant_id !== $tenant || ($sameCompany && (string) $ref->company_id !== (string) ($merged['company_id'] ?? ''))) {
                throw new DataException('Vínculo inválido: o registro escolhido não pertence a esta empresa.', 422, 'invalid_reference');
            }
        }

        if ($table === 'sst_risks') {
            $changes = self::scoreRisk($changes, array_merge($merged, $changes));
        }

        return $changes;
    }

    /**
     * Nota e nível do risco pela matriz (a do risco, da empresa ou a padrão). Guarda no risco a
     * matriz usada: mudar a padrão depois não muda avaliações já feitas.
     */
    private static function scoreRisk(array $changes, array $r): array
    {
        $touched = array_intersect(['probability', 'severity', 'matrix_id', 'company_id'], array_keys($changes));
        if (! $touched && array_key_exists('score', $r)) {
            unset($changes['score'], $changes['level'], $changes['level_color']);

            return $changes;
        }
        $m = RiskMatrix::resolve((string) $r['tenant_id'], $r['matrix_id'] ?? null, $r['company_id'] ?? null);
        $changes['matrix_id'] = $m['id'];
        $p = $r['probability'] ?? null;
        $s = $r['severity'] ?? null;
        if ($p === null || $s === null || $p === '' || $s === '') {
            return array_merge($changes, ['probability' => $p ?: null, 'severity' => $s ?: null, 'score' => null, 'level' => null, 'level_color' => null]);
        }
        if ((int) $p < 1 || (int) $p > count($m['probability_labels']) || (int) $s < 1 || (int) $s > count($m['severity_labels'])) {
            throw new DataException('Probabilidade ou severidade fora da matriz escolhida.', 422, 'invalid_value');
        }
        $e = RiskMatrix::evaluate($m, (int) $p, (int) $s);

        return array_merge($changes, ['score' => $e['score'], 'level' => $e['level'], 'level_color' => $e['color']]);
    }

    /** Depois de gravar uma matriz: só uma padrão por clínica, e riscos avaliados nela são recalculados. */
    public static function afterMatrixSaved(array $row): void
    {
        if (! empty($row['is_default'])) {
            DB::table('sst_risk_matrices')->where('tenant_id', $row['tenant_id'])->where('id', '!=', $row['id'])->update(['is_default' => false]);
        }
        $m = RiskMatrix::resolve((string) $row['tenant_id'], (string) $row['id'], null);
        DB::table('sst_risks')->where('matrix_id', $row['id'])->whereNotNull('probability')->whereNotNull('severity')
            ->orderBy('id')->chunk(500, function ($risks) use ($m) {
                foreach ($risks as $r) {
                    $p = min((int) $r->probability, count($m['probability_labels']));
                    $s = min((int) $r->severity, count($m['severity_labels']));
                    $e = RiskMatrix::evaluate($m, $p, $s);
                    DB::table('sst_risks')->where('id', $r->id)->update(['probability' => $p, 'severity' => $s, 'score' => $e['score'], 'level' => $e['level'], 'level_color' => $e['color']]);
                }
            });
    }

    /** Situação da máquina pelas não conformidades abertas (a interditada só muda pela tela). */
    public static function refreshMachine(?string $machineId): void
    {
        if (! $machineId) {
            return;
        }
        $open = DB::table('sst_machine_findings')->where('machine_id', $machineId)->where('status', 'open')->exists();
        DB::table('sst_machines')->where('id', $machineId)->where('status', '!=', 'blocked')
            ->update(['status' => $open ? 'pending' : 'adequate', 'updated_at' => now()]);
    }

    /** Ação concluída corrige as não conformidades ligadas a ela; reaberta, reabre. */
    public static function syncActionFindings(array $new, array $old): void
    {
        if (($new['status'] ?? null) === ($old['status'] ?? null)) {
            return;
        }
        $done = $new['status'] === 'done';
        if (! $done && ($old['status'] ?? null) !== 'done') {
            return;
        }
        $q = DB::table('sst_machine_findings')->where('action_id', $new['id'])->where('tenant_id', $new['tenant_id']);
        $machines = (clone $q)->pluck('machine_id')->unique();
        $done
            ? $q->where('status', 'open')->update(['status' => 'fixed', 'fixed_at' => now(), 'updated_at' => now()])
            : $q->where('status', 'fixed')->update(['status' => 'open', 'fixed_at' => null, 'updated_at' => now()]);
        $machines->each(fn ($m) => self::refreshMachine($m));
    }

    /** Ação do plano concluída ou reaberta: a tarefa ligada acompanha (e vice-versa). */
    public static function syncActionTask(array $new, array $old): void
    {
        if (($new['status'] ?? null) === ($old['status'] ?? null) || empty($new['task_id'])) {
            return;
        }
        $done = $new['status'] === 'done';
        // Cancelar não reabre a tarefa; só voltar para A fazer ou Em andamento reabre
        if (! $done && $new['status'] === 'canceled') {
            return;
        }
        DB::table('tasks')->where('id', $new['task_id'])->where('tenant_id', $new['tenant_id'])->where('status', $done ? '!=' : '=', 'done')
            ->update(['status' => $done ? 'done' : 'pending', 'completed_at' => $done ? now() : null, 'updated_at' => now()]);
    }

    public static function syncTaskAction(array $new, array $old): void
    {
        if (($new['status'] ?? null) === ($old['status'] ?? null)) {
            return;
        }
        $done = ($new['status'] ?? null) === 'done';
        $q = DB::table('sst_actions')->where('task_id', $new['id'])->where('tenant_id', $new['tenant_id'] ?? null);
        $done
            ? $q->whereNotIn('status', ['done', 'canceled'])->update(['status' => 'done', 'completed_at' => now(), 'updated_at' => now()])
            : $q->where('status', 'done')->update(['status' => 'pending', 'completed_at' => null, 'updated_at' => now()]);
    }

    private static function json(mixed $v): mixed
    {
        return is_string($v) ? json_decode($v, true) : $v;
    }

    /** Registro em uso não é excluído (o histórico de SST precisa dele): a tela sugere inativar. */
    public static function checkDelete(string $table, array $old): void
    {
        $uses = match ($table) {
            'sst_companies' => [['sst_companies', 'contractor_company_id'], ['sst_risks', 'company_id'], ['sst_actions', 'company_id'], ['sst_programs', 'company_id'], ['sst_machines', 'company_id'], ['sst_asos', 'company_id'], ['sst_exam_rules', 'company_id'], ['sst_exam_schedules', 'company_id'], ['sst_accidents', 'company_id'], ['sst_leaves', 'company_id'], ['sst_ppe_deliveries', 'company_id'], ['sst_epcs', 'company_id'], ['sst_course_requirements', 'company_id'], ['sst_trainings', 'company_id'], ['sst_training_participants', 'company_id'], ['sst_cipa_terms', 'company_id'], ['sst_brigade_members', 'company_id'], ['sst_work_orders', 'company_id'], ['sst_inspections', 'company_id'], ['sst_reports', 'company_id'], ['sst_psy_surveys', 'company_id'], ['sst_esocial_events', 'company_id'], ['sst_employees', 'company_id'], ['sst_sectors', 'company_id'], ['sst_roles', 'company_id'], ['sst_ghes', 'company_id'], ['sst_units', 'company_id']],
            'sst_units' => [['sst_employees', 'unit_id'], ['sst_sectors', 'unit_id'], ['sst_employee_history', 'unit_id']],
            'sst_sectors' => [['sst_employees', 'sector_id'], ['sst_employee_history', 'sector_id'], ['sst_risks', 'sector_id'], ['sst_machines', 'sector_id'], ['sst_epcs', 'sector_id']],
            'sst_roles' => [['sst_employees', 'role_id'], ['sst_employee_history', 'role_id'], ['sst_risks', 'role_id'], ['sst_exam_rules', 'role_id'], ['sst_course_requirements', 'role_id'], ['sst_work_orders', 'role_id']],
            'sst_ghes' => [['sst_employees', 'ghe_id'], ['sst_employee_history', 'ghe_id'], ['sst_risks', 'ghe_id'], ['sst_exam_rules', 'ghe_id']],
            'sst_professionals' => [['sst_companies', 'pcmso_doctor_id'], ['sst_companies', 'environment_responsible_id'], ['sst_risks', 'assessor_id'], ['sst_programs', 'responsible_id'], ['sst_programs', 'reviewer_id'], ['sst_asos', 'doctor_id'], ['sst_trainings', 'instructor_id']],
            'sst_risk_matrices' => [['sst_risks', 'matrix_id'], ['sst_companies', 'risk_matrix_id']],
            'sst_risks' => [['sst_actions', 'risk_id']],
            'sst_machines' => [['sst_machine_findings', 'machine_id']],
            'sst_actions' => [['sst_machine_findings', 'action_id']],
            'sst_exams' => [['sst_exam_rules', 'exam_id'], ['sst_employee_exams', 'exam_id'], ['sst_provider_prices', 'exam_id']],
            'sst_employees' => [['sst_asos', 'employee_id'], ['sst_employee_exams', 'employee_id'], ['sst_exam_schedules', 'employee_id'], ['sst_accidents', 'employee_id'], ['sst_leaves', 'employee_id'], ['sst_ppe_deliveries', 'employee_id'], ['sst_training_participants', 'employee_id'], ['sst_cipa_candidates', 'employee_id'], ['sst_cipa_members', 'employee_id'], ['sst_brigade_members', 'employee_id'], ['sst_work_order_signs', 'employee_id'], ['sst_esocial_events', 'employee_id'], ['sst_consultations', 'employee_id'], ['sst_employee_vaccines', 'employee_id']],
            'sst_ppe' => [['sst_ppe_deliveries', 'ppe_id']],
            'sst_courses' => [['sst_trainings', 'course_id']],
            'sst_vaccines' => [['sst_employee_vaccines', 'vaccine_id']],
            'sst_providers' => [['sst_employee_exams', 'provider_id']],
            'sst_clinical_forms' => [['sst_consultations', 'form_id']],
            default => [],
        };
        foreach ($uses as [$t, $col]) {
            if (DB::table($t)->where($col, $old['id'] ?? null)->exists()) {
                throw new DataException('Este cadastro está em uso e não pode ser excluído. Inative-o.', 409, 'in_use');
            }
        }
    }

    /** Colunas cuja mudança abre um novo período no histórico do funcionário. */
    private const HISTORY = ['company_id', 'unit_id', 'sector_id', 'role_id', 'ghe_id'];

    /**
     * Histórico de lotação do funcionário (chamado depois de gravar): fecha o período aberto e abre
     * outro quando unidade, setor, cargo ou GHE mudam. O primeiro período começa na admissão.
     */
    public static function recordHistory(array $new, ?array $old): void
    {
        if ($old !== null && ! array_filter(self::HISTORY, fn ($c) => ($new[$c] ?? null) !== ($old[$c] ?? null))) {
            return;
        }
        $today = now()->toDateString();
        if ($old !== null) {
            DB::table('sst_employee_history')->where('employee_id', $new['id'])->whereNull('ended_at')->update(['ended_at' => $today]);
        }
        DB::table('sst_employee_history')->insert([
            'id' => (string) Str::uuid(),
            'tenant_id' => $new['tenant_id'],
            'employee_id' => $new['id'],
            'company_id' => $new['company_id'],
            'unit_id' => $new['unit_id'] ?? null,
            'sector_id' => $new['sector_id'] ?? null,
            'role_id' => $new['role_id'] ?? null,
            'ghe_id' => $new['ghe_id'] ?? null,
            'started_at' => $old === null && ! empty($new['admission_date']) ? substr((string) $new['admission_date'], 0, 10) : $today,
        ]);
    }

    public static function validCpf(string $cpf): bool
    {
        if (! preg_match('/^\d{11}$/', $cpf) || preg_match('/^(\d)\1{10}$/', $cpf)) {
            return false;
        }
        for ($t = 9; $t < 11; $t++) {
            $sum = 0;
            for ($i = 0; $i < $t; $i++) {
                $sum += (int) $cpf[$i] * ($t + 1 - $i);
            }
            if ((int) $cpf[$t] !== ((10 * $sum) % 11) % 10) {
                return false;
            }
        }

        return true;
    }

    public static function validCnpj(string $cnpj): bool
    {
        if (! preg_match('/^[A-Z0-9]{12}\d{2}$/', $cnpj) || preg_match('/^(\d)\1{13}$/', $cnpj)) {
            return false;
        }
        foreach ([12, 13] as $len) {
            $sum = 0;
            $weight = $len - 7;
            for ($i = 0; $i < $len; $i++) {
                $sum += (ord($cnpj[$i]) - 48) * $weight; // letra vale código ASCII - 48 (CNPJ alfanumérico)
                $weight = $weight === 2 ? 9 : $weight - 1;
            }
            $digit = $sum % 11 < 2 ? 0 : 11 - $sum % 11;
            if ((int) $cnpj[$len] !== $digit) {
                return false;
            }
        }

        return true;
    }

    private static function checkCompanyDocument(string $type, string $doc): void
    {
        $ok = match ($type) {
            'cnpj' => self::validCnpj($doc),
            'cpf' => self::validCpf($doc),
            'caepf' => (bool) preg_match('/^\d{14}$/', $doc),
            'cno' => (bool) preg_match('/^\d{12}$/', $doc),
            default => false,
        };
        if (! $ok) {
            throw new DataException('Documento da empresa inválido ('.strtoupper($type).').', 422, 'invalid_document');
        }
    }
}
