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
        if ($table === 'sst_employees' && array_key_exists('status', $changes) && ! in_array($changes['status'], ['active', 'away', 'dismissed'], true)) {
            throw new DataException('Situação do funcionário inválida.', 422);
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

        return $changes;
    }

    /** Registro em uso não é excluído (o histórico de SST precisa dele): a tela sugere inativar. */
    public static function checkDelete(string $table, array $old): void
    {
        $uses = match ($table) {
            'sst_companies' => [['sst_companies', 'contractor_company_id'], ['sst_employees', 'company_id'], ['sst_sectors', 'company_id'], ['sst_roles', 'company_id'], ['sst_ghes', 'company_id'], ['sst_units', 'company_id']],
            'sst_units' => [['sst_employees', 'unit_id'], ['sst_sectors', 'unit_id'], ['sst_employee_history', 'unit_id']],
            'sst_sectors' => [['sst_employees', 'sector_id'], ['sst_employee_history', 'sector_id']],
            'sst_roles' => [['sst_employees', 'role_id'], ['sst_employee_history', 'role_id']],
            'sst_ghes' => [['sst_employees', 'ghe_id'], ['sst_employee_history', 'ghe_id']],
            'sst_professionals' => [['sst_companies', 'pcmso_doctor_id'], ['sst_companies', 'environment_responsible_id']],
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
