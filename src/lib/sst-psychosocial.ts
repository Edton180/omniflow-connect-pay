/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Segurança do Trabalho › Avaliação psicossocial (fase 7): tipos, questionários prontos, semáforo,
 * leitura de planilha e impressões (questionário em papel e relatório para o PGR).
 */
import { esc, foot, head, type Brand } from "@/lib/sst-leaves";

export type Instrument = "copsoq" | "hseit" | "custom";
export type PsyStatus = "draft" | "open" | "closed";
export interface PsyQuestion { id: string; dimension: string; text: string; reverse: boolean; weight: number }
export interface PsySectorResult { sector_id: string | null; name: string; n: number; hidden: boolean; scores: Record<string, number | null> | null }
export interface PsyResults {
  total: number; min_group: number; dimensions: string[]; overall: Record<string, number | null> | null;
  sectors: PsySectorResult[]; previous: Record<string, number | null> | null; computed_at: string;
}
export interface PsySurvey {
  id: string; company_id: string; title: string; instrument: Instrument; intro: string | null; questions: PsyQuestion[]; sector_ids: string[] | null;
  min_group: number; status: PsyStatus; token: string | null; closes_on: string | null; previous_id: string | null; response_count: number; invited_count: number;
  results: PsyResults | null; ai_summary: string | null; ai_at: string | null; pgr_at: string | null; created_at: string;
}

export const INSTRUMENTS: Record<Instrument, string> = { copsoq: "COPSOQ II (versão curta)", hseit: "HSE-IT (indicadores de estresse)", custom: "Questionário próprio" };
export const STATUS: Record<PsyStatus, string> = { draft: "Rascunho", open: "Recebendo respostas", closed: "Encerrada" };
export const SCALE = ["Nunca", "Raramente", "Às vezes", "Frequentemente", "Sempre"];
export const YELLOW = 33.4;
export const RED = 66.7;

export type Level = "green" | "yellow" | "red";
export const level = (v: number | null | undefined): Level | null => (v == null ? null : v >= RED ? "red" : v >= YELLOW ? "yellow" : "green");
export const LEVELS: Record<Level, { label: string; cls: string; hex: string }> = {
  green: { label: "Baixo", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300", hex: "#16a34a" },
  yellow: { label: "Atenção", cls: "bg-amber-500/20 text-amber-800 dark:text-amber-300", hex: "#eab308" },
  red: { label: "Alto", cls: "bg-red-500/15 text-red-700 dark:text-red-300", hex: "#dc2626" },
};
export const fmtScore = (v: number | null | undefined) => (v == null ? "—" : v.toFixed(1).replace(".", ","));

// [fator, pergunta, invertida ("Sempre" é bom)]
type T = [string, string, boolean?];
const build = (prefix: string, rows: T[]): PsyQuestion[] => rows.map(([dimension, text, reverse], i) => ({ id: `${prefix}${i + 1}`, dimension, text, reverse: !!reverse, weight: 1 }));

/** Questionários prontos, com perguntas de redação própria por fator. O usuário pode editar textos e pesos. */
export const TEMPLATES: Record<Exclude<Instrument, "custom">, { intro: string; questions: PsyQuestion[] }> = {
  copsoq: {
    intro: "Esta pesquisa é anônima. Queremos entender como o trabalho afeta o seu bem-estar para melhorar o ambiente. Responda pensando nas últimas 4 semanas.",
    questions: build("c", [
      ["Exigências do trabalho", "O seu trabalho se acumula por falta de tempo para fazê-lo?"],
      ["Exigências do trabalho", "Você precisa trabalhar muito rápido?"],
      ["Exigências do trabalho", "O seu trabalho exige que você esconda as suas emoções?"],
      ["Exigências do trabalho", "O seu trabalho deixa você emocionalmente desgastado(a)?"],
      ["Influência e desenvolvimento", "Você tem influência sobre as decisões do seu trabalho?", true],
      ["Influência e desenvolvimento", "Você tem como aprender coisas novas no seu trabalho?", true],
      ["Influência e desenvolvimento", "Você sente que o seu trabalho é importante?", true],
      ["Clareza e previsibilidade", "Você é informado(a) com antecedência sobre decisões e mudanças importantes?", true],
      ["Clareza e previsibilidade", "Você sabe exatamente o que se espera de você no trabalho?", true],
      ["Clareza e previsibilidade", "Você recebe pedidos que vão contra outros pedidos que já recebeu?"],
      ["Reconhecimento e justiça", "O seu trabalho é reconhecido e valorizado pela chefia?", true],
      ["Reconhecimento e justiça", "Você é tratado(a) de forma justa no trabalho?", true],
      ["Reconhecimento e justiça", "Os conflitos são resolvidos de forma justa?", true],
      ["Apoio e relacionamento", "Os colegas ajudam você quando precisa?", true],
      ["Apoio e relacionamento", "A sua chefia escuta os seus problemas no trabalho?", true],
      ["Apoio e relacionamento", "Existe um bom clima entre você e os colegas?", true],
      ["Liderança e confiança", "A sua chefia planeja bem o trabalho?", true],
      ["Liderança e confiança", "Você confia nas informações que vêm da direção?", true],
      ["Liderança e confiança", "A direção confia que os funcionários fazem bem o trabalho?", true],
      ["Insegurança e conflito trabalho-família", "Você se preocupa em perder o emprego?"],
      ["Insegurança e conflito trabalho-família", "O trabalho toma tanto tempo ou energia que atrapalha a sua vida pessoal ou familiar?"],
      ["Insegurança e conflito trabalho-família", "Você leva preocupações do trabalho para casa?"],
      ["Saúde e bem-estar", "Você se sente fisicamente esgotado(a)?"],
      ["Saúde e bem-estar", "Você se sente emocionalmente esgotado(a)?"],
      ["Saúde e bem-estar", "Você tem dificuldade para dormir por causa do trabalho?"],
      ["Saúde e bem-estar", "Você se sente irritado(a) ou tenso(a)?"],
      ["Saúde e bem-estar", "Você se sente triste ou sem interesse pelas coisas?"],
      ["Comportamentos ofensivos", "Você foi alvo de insultos, gritos ou humilhações no trabalho?"],
      ["Comportamentos ofensivos", "Você sofreu assédio sexual no trabalho?"],
      ["Comportamentos ofensivos", "Você sofreu ameaças ou violência no trabalho?"],
      ["Comportamentos ofensivos", "Você foi excluído(a) ou isolado(a) pelos colegas ou pela chefia?"],
      ["Satisfação", "Você está satisfeito(a) com o seu trabalho como um todo?", true],
    ]),
  },
  hseit: {
    intro: "Pesquisa anônima sobre as condições de trabalho que podem causar estresse. Não há respostas certas ou erradas. Pense nos últimos 6 meses.",
    questions: build("h", [
      ["Demandas", "Pessoas diferentes no trabalho pedem coisas difíceis de conciliar?"],
      ["Demandas", "Você tem prazos impossíveis de cumprir?"],
      ["Demandas", "Você precisa trabalhar muito intensamente?"],
      ["Demandas", "Você deixa de fazer algumas tarefas por ter trabalho demais?"],
      ["Demandas", "Você não consegue fazer pausas suficientes?"],
      ["Demandas", "Você é pressionado(a) a trabalhar além do horário?"],
      ["Demandas", "Você precisa trabalhar muito rápido?"],
      ["Demandas", "Os prazos são irreais?"],
      ["Controle", "Você pode decidir quando fazer uma pausa?", true],
      ["Controle", "Você tem voz sobre a velocidade em que trabalha?", true],
      ["Controle", "Você escolhe como fazer o seu trabalho?", true],
      ["Controle", "Você escolhe o que fazer no trabalho?", true],
      ["Controle", "Você tem voz sobre a forma como o trabalho é organizado?", true],
      ["Controle", "O seu horário de trabalho pode ser flexível?", true],
      ["Apoio da chefia", "Você recebe retorno (feedback) sobre o trabalho que faz?", true],
      ["Apoio da chefia", "Você pode contar com a chefia para resolver um problema de trabalho?", true],
      ["Apoio da chefia", "Você pode conversar com a chefia sobre algo que o(a) chateou no trabalho?", true],
      ["Apoio da chefia", "Você recebe apoio em trabalhos emocionalmente difíceis?", true],
      ["Apoio da chefia", "A chefia incentiva você no trabalho?", true],
      ["Apoio dos colegas", "Os colegas ajudam quando o trabalho fica difícil?", true],
      ["Apoio dos colegas", "Você recebe a ajuda e o apoio de que precisa dos colegas?", true],
      ["Apoio dos colegas", "Você recebe dos colegas o respeito que merece?", true],
      ["Apoio dos colegas", "Os colegas escutam os seus problemas de trabalho?", true],
      ["Relacionamentos", "Você é perseguido(a) ou sofre assédio no trabalho?"],
      ["Relacionamentos", "Há atritos ou raiva entre colegas?"],
      ["Relacionamentos", "Você é humilhado(a) ou intimidado(a) no trabalho?"],
      ["Relacionamentos", "As relações no trabalho são tensas?"],
      ["Papel", "Você sabe claramente o que se espera de você?", true],
      ["Papel", "Você sabe como fazer o seu trabalho?", true],
      ["Papel", "Você sabe quais são as suas tarefas e responsabilidades?", true],
      ["Papel", "Você entende os objetivos e metas do seu setor?", true],
      ["Papel", "Você entende como o seu trabalho se encaixa no objetivo da empresa?", true],
      ["Mudanças", "Você tem oportunidade de opinar sobre mudanças no trabalho?", true],
      ["Mudanças", "Você é consultado(a) sobre mudanças no seu trabalho?", true],
      ["Mudanças", "Quando há mudanças, você entende como elas vão funcionar na prática?", true],
    ]),
  },
};

/** Planilha (CSV com ; ou ,): coluna "setor" (nome) e uma coluna por pergunta, pelo código (c1, h2...) ou pelo número. */
export function parseSheet(text: string, questions: PsyQuestion[], sectors: { id: string; name: string }[]): { rows: { sector_id: string | null; answers: Record<string, number> }[]; error: string | null } {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return { rows: [], error: "A planilha precisa do cabeçalho e de ao menos uma linha." };
  const sep = lines[0].includes(";") ? ";" : ",";
  const cells = (l: string) => l.split(sep).map((c) => c.trim().replace(/^"|"$/g, ""));
  const headers = cells(lines[0]).map((h) => h.toLowerCase());
  const sectorCol = headers.findIndex((h) => h === "setor");
  const cols = questions.map((q, i) => { const k = headers.indexOf(q.id.toLowerCase()); return k >= 0 ? k : headers.indexOf(String(i + 1)); });
  if (cols.some((c) => c < 0)) return { rows: [], error: `Falta a coluna da pergunta ${cols.findIndex((c) => c < 0) + 1} (use o código, como ${questions[0]?.id}, ou o número).` };
  const byName = new Map(sectors.map((s) => [s.name.trim().toLowerCase(), s.id]));
  const rows = [];
  for (let n = 1; n < lines.length; n++) {
    const c = cells(lines[n]);
    const name = sectorCol >= 0 ? (c[sectorCol] ?? "").toLowerCase() : "";
    if (name && !byName.has(name)) return { rows: [], error: `Linha ${n + 1}: setor "${c[sectorCol]}" não encontrado.` };
    const answers: Record<string, number> = {};
    for (const [i, q] of questions.entries()) {
      const v = Number(c[cols[i]]);
      if (!Number.isInteger(v) || v < 1 || v > 5) return { rows: [], error: `Linha ${n + 1}: a pergunta ${i + 1} precisa de um número de 1 a 5.` };
      answers[q.id] = v;
    }
    rows.push({ sector_id: name ? byName.get(name)! : null, answers });
  }
  return { rows, error: null };
}

/** Questionário em branco para imprimir (respostas digitadas depois em "Lançar respostas em papel"). */
export function printPaper(w: Window, s: PsySurvey, company: string, sectors: { name: string }[], brand: Brand) {
  w.document.write(`${head(s.title, brand)}
    <p><b>${esc(company)}</b>. ${esc(s.intro ?? "")} <b>Não escreva o seu nome.</b></p>
    ${sectors.length ? `<p>Setor: ${sectors.map((x) => `&#9744; ${esc(x.name)}`).join(" &nbsp; ")}</p>` : ""}
    <table><tr><th style="width:4%">Nº</th><th>Pergunta</th>${SCALE.map((x, i) => `<th style="width:9%;text-align:center">${i + 1}<br>${esc(x)}</th>`).join("")}</tr>
    ${s.questions.map((q, i) => `<tr><td>${i + 1}</td><td>${esc(q.text)}</td>${SCALE.map(() => '<td style="text-align:center">&#9744;</td>').join("")}</tr>`).join("")}</table>
    <p style="margin-top:10px">Dobre a folha e deposite na urna. Obrigado!</p>${foot}`);
  w.document.close();
}

/** Relatório do resultado (anexo do PGR): semáforo por setor e fator, comparação e leitura da IA. */
export function printReport(w: Window, s: PsySurvey, company: string, brand: Brand) {
  const r = s.results;
  const cell = (v: number | null | undefined) => { const l = level(v); return `<td style="text-align:center;${l ? `background:${LEVELS[l].hex}22;color:${LEVELS[l].hex};font-weight:bold` : ""}">${fmtScore(v)}</td>`; };
  const dims = r?.dimensions ?? [];
  w.document.write(`${head(`Avaliação de riscos psicossociais: ${s.title}`, brand)}
    <table class="k" style="margin-top:10px"><tr><th>Empresa</th><td>${esc(company)}</td></tr><tr><th>Questionário</th><td>${esc(INSTRUMENTS[s.instrument])}, ${s.questions.length} perguntas</td></tr>
    <tr><th>Respostas</th><td>${r?.total ?? 0} (anônimas; setor com menos de ${r?.min_group ?? s.min_group} respostas não aparece)</td></tr></table>
    <p>Nota de risco de 0 a 100 por fator (quanto maior, pior): <b style="color:${LEVELS.green.hex}">abaixo de 33,4 baixo</b>, <b style="color:#a16207">de 33,4 a 66,6 atenção</b>, <b style="color:${LEVELS.red.hex}">a partir de 66,7 alto</b>.</p>
    <table><tr><th>Setor</th><th>Respostas</th>${dims.map((d) => `<th style="text-align:center">${esc(d)}</th>`).join("")}</tr>
    <tr><th>Empresa toda</th><th>${r?.total ?? 0}</th>${dims.map((d) => cell(r?.overall?.[d])).join("")}</tr>
    ${r?.previous ? `<tr><td>Avaliação anterior</td><td></td>${dims.map((d) => cell(r.previous?.[d])).join("")}</tr>` : ""}
    ${(r?.sectors ?? []).map((x) => `<tr><td>${esc(x.name)}</td><td>${x.n}</td>${x.hidden ? `<td colspan="${dims.length}" style="color:#666">Poucas respostas: oculto para preservar o anonimato</td>` : dims.map((d) => cell(x.scores?.[d])).join("")}</tr>`).join("")}</table>
    ${s.ai_summary ? `<h3>Análise</h3><p style="white-space:pre-wrap">${esc(s.ai_summary)}</p>` : ""}
    <div class="sign"><div>Responsável técnico</div><div>Representante da empresa</div></div>${foot}`);
  w.document.close();
}
