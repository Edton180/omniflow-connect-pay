/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Dimensionamento do SESMT (NR-4, Anexo II, texto de 2022) e da CIPA (NR-5, Quadro I, texto de 2021)
 * pelo grau de risco e pelo número de empregados do estabelecimento. É uma conta de referência:
 * a tela avisa que a norma conta por estabelecimento e que casos especiais seguem o texto oficial.
 */

export const SESMT_ROLES = ["Técnico de segurança do trabalho", "Engenheiro de segurança do trabalho", "Auxiliar ou técnico de enfermagem do trabalho", "Enfermeiro do trabalho", "Médico do trabalho"] as const;

/** Faixas do Anexo II: até 100, 250, 500, 1.000, 2.000, 3.500 e 5.000 empregados (a partir de 50). */
const SESMT_LIMITS = [100, 250, 500, 1000, 2000, 3500, 5000];
/** Por grau de risco: para cada profissional, a quantidade em cada faixa e o acréscimo acima de 5.000.
 *  Valor negativo = tempo parcial (mínimo de 3 horas). */
const SESMT: Record<number, number[][]> = {
  1: [[0, 0, 0, 1, 1, 1, 2, 1], [0, 0, 0, 0, 0, -1, 1, -1], [0, 0, 0, 0, 0, 1, 1, 1], [0, 0, 0, 0, 0, 0, -1, 0], [0, 0, 0, 0, -1, -1, 1, -1]],
  2: [[0, 0, 0, 1, 1, 2, 5, 1], [0, 0, 0, 0, -1, 1, 1, -1], [0, 0, 0, 0, 1, 1, 1, 1], [0, 0, 0, 0, 0, 0, 1, 0], [0, 0, 0, 0, -1, 1, 1, 1]],
  3: [[0, 1, 2, 3, 4, 6, 8, 3], [0, 0, 0, -1, 1, 1, 2, 1], [0, 0, 0, 0, 1, 1, 1, 1], [0, 0, 0, 0, 0, 1, 1, 0], [0, 0, 0, -1, 1, 1, 2, 1]],
  4: [[1, 2, 3, 4, 5, 8, 10, 3], [0, -1, -1, 1, 1, 2, 3, 1], [0, 0, 0, 1, 1, 1, 1, 1], [0, 0, 0, 0, 0, 1, 1, 0], [0, -1, -1, 1, 1, 2, 3, 1]],
};

/** partTime = quantos dos `count` podem ser em tempo parcial (mínimo de 3 horas). */
export interface SesmtLine { role: string; count: number; partTime: number }

/** Profissionais exigidos (só os que têm quantidade). Lista vazia = SESMT não obrigatório. */
export function sesmt(grade: number, employees: number): SesmtLine[] {
  const table = SESMT[grade];
  if (!table || employees < 50) return [];
  let col = SESMT_LIMITS.findIndex((l) => employees <= l);
  // Acima de 5.000: soma o acréscimo de cada grupo de 4.000, ou fração acima de 2.000
  const extra = col === -1 ? Math.floor((employees - 5000) / 4000) + ((employees - 5000) % 4000 > 2000 ? 1 : 0) : 0;
  if (col === -1) col = SESMT_LIMITS.length - 1;
  return table.flatMap((row, i) => {
    const base = row[col];
    const add = Math.abs(row[7]) * extra;
    const count = Math.abs(base) + add;
    const partTime = (base < 0 ? Math.abs(base) : 0) + (row[7] < 0 ? add : 0);
    return count ? [{ role: SESMT_ROLES[i], count, partTime }] : [];
  });
}

/** Quadro I da NR-5: [até N empregados, efetivos/suplentes por grau 1..4]. */
const CIPA_LIMITS = [29, 50, 80, 100, 120, 140, 300, 500, 1000, 2500, 5000, 10000];
const CIPA: Record<number, [number, number][]> = {
  1: [[0, 0], [0, 0], [0, 0], [1, 1], [1, 1], [1, 1], [1, 1], [2, 2], [4, 3], [5, 4], [6, 5], [8, 6]],
  2: [[0, 0], [0, 0], [1, 1], [1, 1], [2, 1], [2, 1], [3, 2], [4, 3], [5, 4], [6, 5], [8, 6], [10, 8]],
  3: [[1, 1], [1, 1], [2, 1], [2, 1], [2, 1], [3, 2], [4, 2], [5, 4], [6, 4], [8, 6], [10, 8], [12, 8]],
  4: [[1, 1], [2, 1], [3, 2], [3, 2], [4, 2], [4, 2], [4, 3], [5, 4], [6, 5], [9, 7], [11, 8], [13, 10]],
};
const CIPA_EXTRA: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 2 };

/** Representantes dos empregados na CIPA (o empregador indica o mesmo número). Null = sem CIPA: nomeia um representante (item 5.4.13). */
export function cipa(grade: number, employees: number): { effective: number; substitute: number } | null {
  const table = CIPA[grade];
  if (!table || employees < 20) return null;
  const col = CIPA_LIMITS.findIndex((l) => employees <= l);
  if (col === -1) {
    const [e, s] = table[table.length - 1];
    const add = Math.floor((employees - 10000) / 2500) * CIPA_EXTRA[grade];
    return { effective: e + add, substitute: s + add };
  }
  const [effective, substitute] = table[col];
  return effective ? { effective, substitute } : null;
}
