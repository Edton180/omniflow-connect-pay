/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Segurança do Trabalho: matriz de risco, inventário de riscos e plano de ação. O cálculo da nota
 * e do nível repete o do servidor (app/Services/Sst/RiskMatrix.php), que é quem grava.
 */

export interface MatrixBand { max: number; label: string; color: string }
export interface RiskMatrixData {
  id: string | null;
  name?: string;
  probability_labels: string[];
  severity_labels: string[];
  formula: "multiply" | "sum";
  bands: MatrixBand[];
  is_default?: boolean;
}

export const BUILTIN_MATRIX: RiskMatrixData = {
  id: null,
  name: "Padrão do sistema (5 × 5)",
  probability_labels: ["Rara", "Improvável", "Possível", "Provável", "Quase certa"],
  severity_labels: ["Insignificante", "Leve", "Moderada", "Grave", "Catastrófica"],
  formula: "multiply",
  bands: [
    { max: 4, label: "Baixo", color: "#16a34a" },
    { max: 9, label: "Moderado", color: "#eab308" },
    { max: 16, label: "Alto", color: "#f97316" },
    { max: 25, label: "Crítico", color: "#dc2626" },
  ],
};

export const maxScore = (m: RiskMatrixData) =>
  m.formula === "sum" ? m.probability_labels.length + m.severity_labels.length : m.probability_labels.length * m.severity_labels.length;

export function evaluate(m: RiskMatrixData, p: number, s: number): { score: number; level: string; color: string } {
  const score = m.formula === "sum" ? p + s : p * s;
  const band = m.bands.find((b) => score <= b.max) ?? m.bands[m.bands.length - 1];
  return { score, level: band?.label ?? "", color: band?.color ?? "#999999" };
}

/** Mesmas regras do servidor; devolve a mensagem do primeiro problema ou null. */
export function matrixProblem(m: RiskMatrixData): string | null {
  for (const [labels, name] of [[m.probability_labels, "probabilidade"], [m.severity_labels, "severidade"]] as const) {
    if (labels.length < 2 || labels.length > 10 || labels.some((l) => !l.trim())) return `A matriz precisa de 2 a 10 níveis de ${name}, todos com nome.`;
  }
  let prev = 0;
  for (const b of m.bands) {
    if (!(b.max > prev) || !b.label.trim() || !/^#[0-9a-fA-F]{6}$/.test(b.color)) return "Cada faixa precisa de nota máxima crescente, nome e cor.";
    prev = b.max;
  }
  if (!m.bands.length || prev < maxScore(m)) return `A última faixa precisa ir até a nota máxima (${maxScore(m)}).`;
  return null;
}

/** Tipos de risco com a cor usual do mapa de riscos. */
export const HAZARD_TYPES: Record<string, { label: string; color: string }> = {
  fisico: { label: "Físico", color: "#16a34a" },
  quimico: { label: "Químico", color: "#dc2626" },
  biologico: { label: "Biológico", color: "#92400e" },
  ergonomico: { label: "Ergonômico", color: "#ca8a04" },
  acidente: { label: "Acidente / mecânico", color: "#2563eb" },
  psicossocial: { label: "Psicossocial", color: "#7c3aed" },
};

export const EXPOSURES: Record<string, string> = { habitual: "Habitual e permanente", intermitente: "Intermitente", eventual: "Eventual" };

/** Hierarquia das medidas de prevenção (NR-1), da mais para a menos eficaz. */
export const CONTROLS: Record<string, string> = {
  eliminacao: "Eliminação do perigo",
  substituicao: "Substituição",
  engenharia: "Proteção coletiva (engenharia)",
  administrativa: "Medida administrativa / organização",
  epi: "Equipamento de proteção individual",
};

export const ACTION_STATUS: Record<string, { label: string; tone: string }> = {
  pending: { label: "A fazer", tone: "bg-muted text-muted-foreground" },
  doing: { label: "Em andamento", tone: "bg-blue-500/15 text-blue-700 dark:text-blue-300" },
  done: { label: "Concluída", tone: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  canceled: { label: "Cancelada", tone: "bg-muted text-muted-foreground line-through" },
};

export interface SstRisk {
  id: string;
  company_id: string;
  sector_id: string | null;
  ghe_id: string | null;
  role_id: string | null;
  hazard_type: string;
  hazard: string;
  esocial_code: string | null;
  source: string | null;
  damage: string | null;
  exposure: string | null;
  assessment: "qualitativa" | "quantitativa";
  technique: string | null;
  instrument: string | null;
  measured_value: number | null;
  limit_value: number | null;
  unit: string | null;
  exposure_time: string | null;
  special_activity: boolean;
  insalubrity: "minimo" | "medio" | "maximo" | null;
  insalubrity_annex: string | null;
  danger_annex: string | null;
  matrix_id: string | null;
  probability: number | null;
  severity: number | null;
  score: number | null;
  level: string | null;
  level_color: string | null;
  controls: string | null;
  epc: string | null;
  epi: string | null;
  assessed_at: string | null;
  assessor_id: string | null;
  is_active: boolean;
}

export interface SstAction {
  id: string;
  company_id: string;
  risk_id: string | null;
  title: string;
  description: string | null;
  control: string | null;
  responsible: string | null;
  due_date: string | null;
  status: keyof typeof ACTION_STATUS;
  task_id: string | null;
  completed_at: string | null;
}

/** Converte a linha do banco (JSON pode vir como texto) para a matriz usada nas telas. */
export function toMatrix(row: any): RiskMatrixData {
  const j = (v: unknown) => (typeof v === "string" ? JSON.parse(v) : v);
  return { id: row.id, name: row.name, probability_labels: j(row.probability_labels) || [], severity_labels: j(row.severity_labels) || [], formula: row.formula, bands: j(row.bands) || [], is_default: !!row.is_default };
}

/** Matriz que um risco novo da empresa vai usar: a da empresa, a padrão da clínica ou a do sistema. */
export function pickMatrix(matrices: RiskMatrixData[], companyMatrixId?: string | null, riskMatrixId?: string | null): RiskMatrixData {
  return matrices.find((m) => m.id === riskMatrixId) ?? matrices.find((m) => m.id === companyMatrixId) ?? matrices.find((m) => m.is_default) ?? BUILTIN_MATRIX;
}

/** Cor do texto legível sobre a cor do nível. */
export const textOn = (hex: string) => {
  const n = parseInt(hex.replace("#", ""), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? "#111827" : "#ffffff";
};

/** Grau de insalubridade (NR-15) e o adicional sobre o salário mínimo. */
export const INSALUBRITY: Record<"minimo" | "medio" | "maximo", string> = { minimo: "Grau mínimo (10%)", medio: "Grau médio (20%)", maximo: "Grau máximo (40%)" };
/** Anexos da NR-15 (insalubridade) e da NR-16 (periculosidade). */
export const NR15_ANNEXES = ["1 - Ruído contínuo", "2 - Ruído de impacto", "3 - Calor", "5 - Radiações ionizantes", "6 - Pressões anormais", "7 - Radiações não ionizantes", "8 - Vibrações", "9 - Frio", "10 - Umidade", "11 - Agentes químicos (limite)", "12 - Poeiras minerais", "13 - Agentes químicos (qualitativo)", "14 - Agentes biológicos"];
export const NR16_ANNEXES = ["1 - Explosivos", "2 - Inflamáveis", "3 - Segurança pessoal e patrimonial", "4 - Energia elétrica", "5 - Motocicleta", "Radiações ionizantes"];
