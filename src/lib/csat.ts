/** Estilos da pesquisa de satisfação (iguais ao EvaluationService do servidor), da pior para a melhor nota. */
export type CsatStyle = "humor" | "emoji" | "stars" | "nps";

export const CSAT_STYLES: Record<CsatStyle, { label: string; scale: number; options: string[] }> = {
  humor: { label: "Carinhas (3 níveis)", scale: 3, options: ["Ruim 😞", "Regular 😐", "Ótimo 😄"] },
  emoji: { label: "Emojis (5 níveis)", scale: 5, options: ["😡 Péssimo", "😕 Ruim", "😐 Regular", "🙂 Bom", "😍 Excelente"] },
  stars: { label: "Estrelas (1 a 5)", scale: 5, options: ["⭐", "⭐⭐", "⭐⭐⭐", "⭐⭐⭐⭐", "⭐⭐⭐⭐⭐"] },
  nps: { label: "Nota de 0 a 10", scale: 10, options: [] },
};

/** Configuração antiga só tinha a escala (3, 5 ou 10). */
export const styleFromScale = (scale?: number | null): CsatStyle => (scale === 3 ? "humor" : scale === 10 ? "nps" : "stars");

/** Nota levada à faixa de 1 a 5 (gráficos e ranking com escalas misturadas). */
export const toFive = (score: number, scale?: number | null): number => {
  if (scale === 3) return score === 3 ? 5 : score === 2 ? 3 : 1;
  if (scale === 10) return Math.min(5, Math.max(1, Math.round(score / 2)));
  return score;
};
