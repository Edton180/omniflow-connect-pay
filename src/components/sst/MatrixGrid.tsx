/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Grade colorida da matriz de risco: probabilidade nas linhas (a maior em cima), severidade nas
 * colunas. Com onPick, cada célula vira um botão para escolher a avaliação.
 */
import { cn } from "@/lib/utils";
import { evaluate, textOn, type RiskMatrixData } from "@/lib/sst-risk";

export function MatrixGrid({ matrix, value, onPick, compact }: {
  matrix: RiskMatrixData;
  value?: { p: number | null; s: number | null };
  onPick?: (p: number, s: number) => void;
  compact?: boolean;
}) {
  const rows = matrix.probability_labels.map((_, i) => matrix.probability_labels.length - i);
  const cols = matrix.severity_labels.map((_, i) => i + 1);
  return (
    <div className="overflow-x-auto">
      <table className="border-separate border-spacing-1 text-xs">
        <thead>
          <tr>
            <th className="text-left font-medium text-muted-foreground pr-2 align-bottom">Probabilidade ↓ · Severidade →</th>
            {cols.map((s) => <th key={s} className="font-medium text-muted-foreground px-1 align-bottom max-w-[90px]">{compact ? s : <>{s}. {matrix.severity_labels[s - 1]}</>}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p}>
              <th className="text-left font-medium text-muted-foreground pr-2 whitespace-nowrap">{compact ? p : <>{p}. {matrix.probability_labels[p - 1]}</>}</th>
              {cols.map((s) => {
                const e = evaluate(matrix, p, s);
                const picked = value?.p === p && value?.s === s;
                const cell = (
                  <span className="flex h-full w-full flex-col items-center justify-center leading-tight">
                    <span className="font-semibold">{e.score}</span>
                    {!compact && <span className="text-[10px] opacity-90">{e.level}</span>}
                  </span>
                );
                return (
                  <td key={s} className="p-0">
                    {onPick ? (
                      <button type="button" onClick={() => onPick(p, s)} title={`${matrix.probability_labels[p - 1]} × ${matrix.severity_labels[s - 1]}: ${e.level}`}
                        aria-label={`Probabilidade ${p}, severidade ${s}: ${e.level}`} aria-pressed={picked}
                        className={cn("rounded-md min-w-[56px] h-11 w-full transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", picked && "ring-2 ring-offset-2 ring-foreground")}
                        style={{ background: e.color, color: textOn(e.color) }}>{cell}</button>
                    ) : (
                      <div className={cn("rounded-md min-w-[44px]", compact ? "h-8" : "h-11")} style={{ background: e.color, color: textOn(e.color) }}>{cell}</div>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Selo do nível do risco com a cor da faixa. */
export function LevelBadge({ level, color, score }: { level: string | null; color: string | null; score?: number | null }) {
  if (!level || !color) return <span className="text-xs text-muted-foreground">Não avaliado</span>;
  return (
    <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap" style={{ background: color, color: textOn(color) }}>
      {level}{score != null && <span className="opacity-80">· {score}</span>}
    </span>
  );
}
