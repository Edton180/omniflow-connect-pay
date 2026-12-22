<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Sst;

use App\Data\DataException;
use Illuminate\Support\Facades\DB;

/**
 * Matriz de risco (NR-1, GRO): probabilidade nas linhas, severidade nas colunas, nota pela
 * fórmula (P × S ou P + S) e faixas que dão o nível e a cor. A interface repete o cálculo em
 * src/lib/sst-risk.ts para mostrar o nível enquanto a pessoa escolhe.
 */
class RiskMatrix
{
    public const FORMULAS = ['multiply', 'sum'];

    /** Matriz usada quando a clínica ainda não configurou a dela: 5 × 5, P × S. */
    public static function builtin(): array
    {
        return [
            'id' => null,
            'probability_labels' => ['Rara', 'Improvável', 'Possível', 'Provável', 'Quase certa'],
            'severity_labels' => ['Insignificante', 'Leve', 'Moderada', 'Grave', 'Catastrófica'],
            'formula' => 'multiply',
            'bands' => [
                ['max' => 4, 'label' => 'Baixo', 'color' => '#16a34a'],
                ['max' => 9, 'label' => 'Moderado', 'color' => '#eab308'],
                ['max' => 16, 'label' => 'Alto', 'color' => '#f97316'],
                ['max' => 25, 'label' => 'Crítico', 'color' => '#dc2626'],
            ],
        ];
    }

    /** Matriz escolhida no risco, senão a da empresa, senão a padrão da clínica, senão a embutida. */
    public static function resolve(string $tenantId, ?string $matrixId, ?string $companyId): array
    {
        $q = fn () => DB::table('sst_risk_matrices')->where('tenant_id', $tenantId);
        $row = $matrixId ? $q()->where('id', $matrixId)->first() : null;
        if (! $row && $companyId) {
            $cid = DB::table('sst_companies')->where('id', $companyId)->value('risk_matrix_id');
            $row = $cid ? $q()->where('id', $cid)->first() : null;
        }
        $row ??= $q()->where('is_default', true)->first();
        if (! $row) {
            return self::builtin();
        }

        return [
            'id' => $row->id,
            'probability_labels' => json_decode($row->probability_labels, true) ?: [],
            'severity_labels' => json_decode($row->severity_labels, true) ?: [],
            'formula' => $row->formula,
            'bands' => json_decode($row->bands, true) ?: [],
        ];
    }

    public static function maxScore(array $m): int
    {
        $p = count($m['probability_labels']);
        $s = count($m['severity_labels']);

        return $m['formula'] === 'sum' ? $p + $s : $p * $s;
    }

    /** @return array{score:int, level:string, color:string} */
    public static function evaluate(array $m, int $p, int $s): array
    {
        $score = $m['formula'] === 'sum' ? $p + $s : $p * $s;
        foreach ($m['bands'] as $band) {
            if ($score <= (int) $band['max']) {
                return ['score' => $score, 'level' => (string) $band['label'], 'color' => (string) $band['color']];
            }
        }
        $last = end($m['bands']);

        return ['score' => $score, 'level' => (string) ($last['label'] ?? ''), 'color' => (string) ($last['color'] ?? '')];
    }

    /** Confere a matriz antes de gravar. */
    public static function validate(array $m): void
    {
        foreach (['probability_labels' => 'probabilidade', 'severity_labels' => 'severidade'] as $col => $name) {
            $labels = $m[$col] ?? null;
            if (! is_array($labels) || count($labels) < 2 || count($labels) > 10 || array_filter($labels, fn ($l) => ! is_string($l) || trim($l) === '')) {
                throw new DataException("A matriz precisa de 2 a 10 níveis de {$name}, todos com nome.", 422, 'invalid_matrix');
            }
        }
        if (! in_array($m['formula'] ?? '', self::FORMULAS, true)) {
            throw new DataException('Fórmula da matriz inválida.', 422, 'invalid_matrix');
        }
        $bands = $m['bands'] ?? null;
        if (! is_array($bands) || ! $bands) {
            throw new DataException('Informe as faixas de nível da matriz.', 422, 'invalid_matrix');
        }
        $prev = 0;
        foreach ($bands as $b) {
            $max = $b['max'] ?? null;
            if (! is_numeric($max) || (int) $max <= $prev || trim((string) ($b['label'] ?? '')) === '' || ! preg_match('/^#[0-9a-fA-F]{6}$/', (string) ($b['color'] ?? ''))) {
                throw new DataException('Cada faixa precisa de nota máxima crescente, nome e cor.', 422, 'invalid_matrix');
            }
            $prev = (int) $max;
        }
        if ($prev < self::maxScore($m)) {
            throw new DataException('A última faixa precisa ir até a nota máxima da matriz ('.self::maxScore($m).').', 422, 'invalid_matrix');
        }
    }
}
