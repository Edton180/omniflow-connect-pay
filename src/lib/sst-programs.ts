/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Segurança do Trabalho: programas e documentos (PGR, PGRTR, PAE, ausência de risco e levantamento
 * preliminar). Textos iniciais de cada tipo, montagem dos dados para a prévia do rascunho (o
 * servidor faz o mesmo ao emitir: app/Services/Sst/SstPrograms.php) e impressão/PDF.
 */
import { db } from "@/lib/db";
import { DOC_TYPES, fmtDate, formatCnae, formatDoc, PROFESSIONAL_KINDS, type DocType } from "@/lib/sst";
import { BUILTIN_MATRIX, CONTROLS, EXPOSURES, HAZARD_TYPES, ACTION_STATUS, INSALUBRITY, pickMatrix, toMatrix } from "@/lib/sst-risk";

export interface Section { title: string; body: string }
export interface Snapshot {
  company: { name: string; trade_name: string | null; doc_type: DocType; document: string; cnae: string | null; risk_grade: number | null; address: string; city: string | null; state: string | null } | null;
  employees: number;
  responsible: { name: string; kind: string; council: string | null; council_number: string | null; council_state: string | null } | null;
  matrix: MatrixDef;
  /** Matrizes em que os riscos foram avaliados (risks[].matrix é o índice aqui). */
  matrices?: (MatrixDef & { name: string })[];
  risks: Record<string, any>[];
  actions: { title: string; risk: string | null; control: string | null; responsible: string | null; due_date: string | null; status: string }[];
}
type MatrixDef = { probability_labels: string[]; severity_labels: string[]; formula: string; bands: { max: number; label: string; color: string }[] };
const def = (m: MatrixDef): MatrixDef => ({ probability_labels: m.probability_labels, severity_labels: m.severity_labels, formula: m.formula, bands: m.bands });

export interface SstProgram {
  id: string;
  company_id: string;
  kind: ProgramKind;
  title: string;
  version: number;
  status: "draft" | "review" | "issued" | "canceled";
  valid_from: string | null;
  valid_until: string | null;
  responsible_id: string | null;
  sections: Section[] | null;
  snapshot: Snapshot | null;
  previous_id: string | null;
  revision_note: string | null;
  issued_at: string | null;
  auth_code?: string | null;
  reviewer_id?: string | null;
  reviewed_at?: string | null;
  review_note?: string | null;
  external?: boolean;
  attachment_url?: string | null;
}

export type ProgramKind = "pgr" | "pgrtr" | "pae" | "ausencia" | "preliminar" | "ltcat" | "ltip" | "aep" | "aet" | "ppr" | "pca";

/** Tipos de documento: nome, se mostra inventário e plano, e textos iniciais editáveis. */
/** conclusion: quadro de conclusão por risco no fim do laudo (LTCAT: aposentadoria especial; LTIP: adicionais). */
export const PROGRAM_KINDS: Record<ProgramKind, { label: string; title: string; risks: boolean; actions: boolean; sections: Section[]; conclusion?: "ltcat" | "ltip" }> = {
  pgr: {
    label: "PGR (NR-1)", title: "Programa de Gerenciamento de Riscos", risks: true, actions: true,
    sections: [
      { title: "Objetivo", body: "Este programa reúne o inventário de riscos ocupacionais e o plano de ação da organização, conforme o gerenciamento de riscos ocupacionais previsto na NR-1." },
      { title: "Responsabilidades", body: "A organização implementa as medidas de prevenção, informa os trabalhadores sobre os riscos e as medidas adotadas e acompanha a execução do plano de ação." },
      { title: "Metodologia", body: "Os perigos foram identificados por setor, grupo de exposição e cargo. O nível de cada risco resulta da combinação da probabilidade com a severidade, pela matriz descrita neste documento." },
      { title: "Revisão", body: "O inventário é revisto a cada dois anos, no máximo, e sempre que houver mudança nos processos, nas instalações ou após acidente ou doença relacionada ao trabalho." },
    ],
  },
  pgrtr: {
    label: "PGRTR (NR-31, rural)", title: "Programa de Gerenciamento de Riscos no Trabalho Rural", risks: true, actions: true,
    sections: [
      { title: "Objetivo", body: "Este programa reúne o inventário de riscos e o plano de ação do estabelecimento rural, conforme a NR-31." },
      { title: "Responsabilidades", body: "O empregador rural implementa as medidas de prevenção e informa os trabalhadores sobre os riscos e as medidas adotadas." },
      { title: "Metodologia", body: "Os perigos foram identificados por atividade e frente de trabalho. O nível de cada risco resulta da combinação da probabilidade com a severidade, pela matriz descrita neste documento." },
      { title: "Revisão", body: "O programa é revisto a cada dois anos, no máximo, ou quando houver mudança nas atividades ou após acidente." },
    ],
  },
  pae: {
    label: "PAE (emergências)", title: "Plano de Atendimento a Emergências", risks: false, actions: false,
    sections: [
      { title: "Cenários de emergência", body: "Descreva os cenários possíveis: incêndio, vazamento, acidente com vítima, queda de energia, evacuação..." },
      { title: "Recursos disponíveis", body: "Extintores, hidrantes, kit de primeiros socorros, rotas de fuga, ponto de encontro e brigada." },
      { title: "Procedimentos de resposta", body: "Quem aciona o alarme, quem chama o socorro externo, como evacuar e como prestar os primeiros socorros." },
      { title: "Contatos de emergência", body: "Bombeiros 193 · SAMU 192 · Polícia 190 · Responsável da empresa: ____" },
      { title: "Exercícios simulados", body: "Periodicidade e registro dos simulados." },
    ],
  },
  ausencia: {
    label: "Declaração de ausência de risco", title: "Declaração de Inexistência de Riscos Ocupacionais", risks: false, actions: false,
    sections: [
      { title: "Declaração", body: "Declaramos que, no levantamento preliminar realizado, não foram identificadas exposições ocupacionais a agentes físicos, químicos e biológicos nas atividades desta organização." },
    ],
  },
  preliminar: {
    label: "Levantamento preliminar de perigos", title: "Levantamento Preliminar de Perigos", risks: true, actions: false,
    sections: [
      { title: "Objetivo", body: "Registrar os perigos identificados na fase inicial do gerenciamento de riscos, antes da avaliação completa." },
    ],
  },
  ltcat: {
    label: "LTCAT (laudo para aposentadoria especial)", title: "Laudo Técnico das Condições Ambientais do Trabalho", risks: true, actions: false, conclusion: "ltcat",
    sections: [
      { title: "Objetivo", body: "Avaliar as condições ambientais de trabalho e a exposição aos agentes nocivos, para fins de comprovação de atividade especial junto à Previdência Social e preenchimento do PPP." },
      { title: "Metodologia", body: "Inspeção dos locais de trabalho, entrevistas com os trabalhadores e avaliações quantitativas conforme as Normas de Higiene Ocupacional da Fundacentro e a NR-15." },
      { title: "Eficácia dos EPI e EPC", body: "Descreva se os equipamentos de proteção neutralizam o agente nocivo, com o CA, a periodicidade de troca e o treinamento." },
    ],
  },
  ltip: {
    label: "Laudo de insalubridade e periculosidade", title: "Laudo Técnico de Insalubridade e Periculosidade", risks: true, actions: false, conclusion: "ltip",
    sections: [
      { title: "Objetivo", body: "Caracterizar as atividades e operações insalubres (NR-15) e perigosas (NR-16), para fins do pagamento dos adicionais previstos na CLT." },
      { title: "Metodologia", body: "Inspeção dos locais de trabalho e avaliações qualitativas e quantitativas dos agentes, comparadas aos limites de tolerância dos anexos da NR-15 e às condições da NR-16." },
      { title: "Observações", body: "O adicional de insalubridade é calculado sobre o salário mínimo; o de periculosidade é de 30% sobre o salário-base. Os dois não se acumulam: o trabalhador escolhe o mais vantajoso." },
    ],
  },
  aep: {
    label: "AEP (avaliação ergonômica preliminar, NR-17)", title: "Avaliação Ergonômica Preliminar", risks: true, actions: true,
    sections: [
      { title: "Objetivo", body: "Identificar os perigos ergonômicos das situações de trabalho e indicar as medidas de prevenção, conforme a NR-17." },
      { title: "Situações de trabalho avaliadas", body: "Descreva os postos, as tarefas, o mobiliário, os equipamentos, a organização do trabalho e as condições ambientais observadas." },
      { title: "Conclusão", body: "Indique se as medidas propostas resolvem os perigos encontrados ou se é preciso fazer a análise ergonômica completa (AET)." },
    ],
  },
  aet: {
    label: "AET (análise ergonômica do trabalho, NR-17)", title: "Análise Ergonômica do Trabalho", risks: true, actions: true,
    sections: [
      { title: "Demanda", body: "O que motivou a análise: queixas, afastamentos, mudança de processo ou indicação da avaliação preliminar." },
      { title: "Análise do funcionamento da organização", body: "Processos, tarefas prescritas e reais, ritmo, pausas, metas e jornada." },
      { title: "Análise das situações de trabalho", body: "Posturas, esforços, repetitividade, mobiliário, equipamentos, iluminação, ruído e conforto térmico, com as ferramentas de avaliação usadas." },
      { title: "Diagnóstico e recomendações", body: "Conclusões e recomendações, que entram no plano de ação abaixo." },
      { title: "Restituição dos resultados", body: "Como os resultados foram apresentados e discutidos com os trabalhadores." },
    ],
  },
  ppr: {
    label: "PPR (proteção respiratória)", title: "Programa de Proteção Respiratória", risks: true, actions: true,
    sections: [
      { title: "Objetivo", body: "Garantir a seleção, o uso e a manutenção adequados dos respiradores onde as medidas coletivas não eliminam a exposição a contaminantes do ar." },
      { title: "Seleção dos respiradores", body: "Tipo de respirador e filtro para cada agente e concentração, com o fator de proteção atribuído." },
      { title: "Ensaio de vedação e treinamento", body: "Ensaios de vedação, treinamento dos usuários e avaliação médica para uso de respirador." },
      { title: "Higienização, guarda e troca", body: "Rotina de limpeza, armazenamento e periodicidade de troca dos filtros e respiradores." },
    ],
  },
  pca: {
    label: "PCA (conservação auditiva)", title: "Programa de Conservação Auditiva", risks: true, actions: true,
    sections: [
      { title: "Objetivo", body: "Prevenir a perda auditiva induzida por níveis de pressão sonora elevados, conforme o Anexo II da NR-7 e o Anexo 1 da NR-15." },
      { title: "Monitoramento da exposição", body: "Avaliações de ruído por GHE, com dosimetria e o nível de exposição normalizado." },
      { title: "Controle e protetores auditivos", body: "Medidas de engenharia e administrativas, seleção dos protetores auriculares e treinamento." },
      { title: "Audiometrias", body: "Audiometria admissional, seis meses após a admissão, anual e demissional, com a análise da evolução." },
    ],
  },
};

export const PROGRAM_STATUS: Record<SstProgram["status"], { label: string; tone: string }> = {
  draft: { label: "Rascunho", tone: "bg-muted text-muted-foreground" },
  review: { label: "Em revisão", tone: "bg-blue-500/15 text-blue-700 dark:text-blue-300" },
  issued: { label: "Emitido", tone: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  canceled: { label: "Cancelado", tone: "bg-muted text-muted-foreground line-through" },
};

/** Vigência: vencido, vence em até 60 dias ou em dia. */
export function validity(p: Pick<SstProgram, "status" | "valid_until">): "expired" | "soon" | "ok" | null {
  if (p.status !== "issued" || !p.valid_until) return null;
  const days = (new Date(p.valid_until + "T00:00:00").getTime() - Date.now()) / 86400000;
  return days < 0 ? "expired" : days <= 60 ? "soon" : "ok";
}

/** Dados atuais para a prévia de um rascunho (o emitido usa o que o servidor congelou). */
export async function draftSnapshot(companyId: string, responsibleId: string | null): Promise<Snapshot> {
  const [c, pro, s, g, r, risks, acts, emp, mx] = await Promise.all([
    db.from("sst_companies").select("*").eq("id", companyId).maybeSingle(),
    responsibleId ? db.from("sst_professionals").select("name, kind, council, council_number, council_state").eq("id", responsibleId).maybeSingle() : Promise.resolve({ data: null }),
    db.from("sst_sectors").select("id, name").eq("company_id", companyId),
    db.from("sst_ghes").select("id, name").eq("company_id", companyId),
    db.from("sst_roles").select("id, name").eq("company_id", companyId),
    db.from("sst_risks").select("*").eq("company_id", companyId).eq("is_active", true).order("score", { ascending: false, nullsFirst: false }),
    db.from("sst_actions").select("*").eq("company_id", companyId).neq("status", "canceled").order("due_date", { ascending: true, nullsFirst: false }),
    db.from("sst_employees").select("id").eq("company_id", companyId).neq("status", "dismissed"),
    db.from("sst_risk_matrices").select("*"),
  ]);
  const co = c.data as any;
  const names = (rows: any) => Object.fromEntries(((rows as any[]) || []).map((x) => [x.id, x.name]));
  const [sec, ghe, rol] = [names(s.data), names(g.data), names(r.data)];
  const riskRows = (risks.data as any[]) || [];
  const hazard = Object.fromEntries(riskRows.map((x) => [x.id, x.hazard]));
  const all = ((mx.data as any[]) || []).map(toMatrix);
  const m = pickMatrix(all, co?.risk_matrix_id);
  const used: (MatrixDef & { name: string; key: string })[] = [];
  const matrixOf = (r: { score: number | null; matrix_id: string | null }) => {
    if (r.score == null) return null;
    const x = (r.matrix_id && all.find((a) => a.id === r.matrix_id)) || BUILTIN_MATRIX;
    const key = x.id ?? "builtin";
    let i = used.findIndex((u) => u.key === key);
    if (i < 0) i = used.push({ ...def(x), name: x.name, key }) - 1;
    return i;
  };
  return {
    company: co ? { name: co.name, trade_name: co.trade_name, doc_type: co.doc_type, document: co.document, cnae: co.cnae, risk_grade: co.risk_grade, address: [co.address, co.number, co.district].filter(Boolean).join(", "), city: co.city, state: co.state } : null,
    employees: ((emp.data as any[]) || []).length,
    responsible: (pro.data as any) || null,
    matrix: def(m),
    risks: riskRows.map((x) => ({ ...x, matrix: matrixOf(x), where: [sec[x.sector_id], ghe[x.ghe_id] && `GHE ${ghe[x.ghe_id]}`, rol[x.role_id]].filter(Boolean).join(" · ") || "Empresa toda" })),
    actions: ((acts.data as any[]) || []).map((a) => ({ title: a.title, risk: hazard[a.risk_id] ?? null, control: a.control, responsible: a.responsible, due_date: a.due_date, status: a.status })),
    matrices: used.map(({ key: _key, ...u }) => u),
  };
}

const esc = (v: unknown) => String(v ?? "").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);
const para = (t: string) => esc(t).split(/\n{2,}/).map((p) => `<p>${p.replace(/\n/g, "<br>")}</p>`).join("");

/** Escreve o documento na janela (aberta no clique, antes de buscar os dados) e chama a impressão. */
export function printProgram(w: Window, p: SstProgram, snap: Snapshot, brand: { name: string; logo_url: string | null }, history: Pick<SstProgram, "version" | "issued_at" | "revision_note" | "status">[]) {
  const kind = PROGRAM_KINDS[p.kind];
  const co = snap.company;
  const pro = snap.responsible;
  const draft = p.status !== "issued";
  const matrices = snap.matrices?.length ? snap.matrices : [{ ...snap.matrix, name: "" }];
  const many = matrices.length > 1;
  const criteria = matrices.map((m, i) => `<p>${many ? `<b>Matriz ${i + 1}${m.name ? `: ${esc(m.name)}` : ""}</b><br>` : ""}Probabilidade: ${m.probability_labels.map((l, j) => `${j + 1}. ${esc(l)}`).join(" · ")}<br>Severidade: ${m.severity_labels.map((l, j) => `${j + 1}. ${esc(l)}`).join(" · ")}<br>
      Nota = probabilidade ${m.formula === "sum" ? "+" : "×"} severidade. Faixas: ${m.bands.map((b) => `<span class="lvl" style="background:${esc(b.color)}">${esc(b.label)} (até ${esc(b.max)})</span>`).join(" ")}</p>`).join("");
  const risks = snap.risks.map((r) => `<tr>
      <td><span class="dot" style="background:${esc(HAZARD_TYPES[r.hazard_type]?.color)}"></span>${esc(HAZARD_TYPES[r.hazard_type]?.label)}</td>
      <td><b>${esc(r.hazard)}</b>${r.source ? `<br><small>${esc(r.source)}</small>` : ""}${r.esocial_code ? `<br><small>eSocial ${esc(r.esocial_code)}</small>` : ""}</td>
      <td>${esc(r.where)}</td>
      <td>${esc(r.damage)}</td>
      <td>${esc(EXPOSURES[r.exposure] ?? "")}${r.exposure_time ? `<br><small>${esc(r.exposure_time)}</small>` : ""}</td>
      <td>${r.assessment === "quantitativa" && r.measured_value != null ? `${esc(r.measured_value)} ${esc(r.unit)}${r.limit_value != null ? `<br><small>limite ${esc(r.limit_value)}</small>` : ""}` : "Qualitativa"}${r.technique ? `<br><small>${esc(r.technique)}</small>` : ""}</td>
      <td>${r.level ? `<span class="lvl" style="background:${esc(r.level_color)}">${esc(r.level)} · ${esc(r.score)}</span>${many && r.matrix != null ? `<br><small>matriz ${Number(r.matrix) + 1}</small>` : ""}` : "—"}</td>
      <td>${[r.controls, r.epc && `EPC: ${r.epc}`, r.epi && `EPI: ${r.epi}`].filter(Boolean).map(esc).join("<br>")}</td>
    </tr>`).join("");
  const actions = snap.actions.map((a) => `<tr><td>${esc(a.title)}</td><td>${esc(a.risk)}</td><td>${esc(a.control ? CONTROLS[a.control] : "")}</td><td>${esc(a.responsible)}</td><td>${esc(fmtDate(a.due_date))}</td><td>${esc(ACTION_STATUS[a.status]?.label)}</td></tr>`).join("");
  const proLine = pro ? `${esc(pro.name)} · ${esc(PROFESSIONAL_KINDS[pro.kind]?.label ?? "")}${pro.council ? ` · ${esc(pro.council)} ${esc(pro.council_number)}${pro.council_state ? "/" + esc(pro.council_state) : ""}` : ""}` : "";
  w.document.write(`<!doctype html><html><head><title>${esc(p.title)} v${p.version} - ${esc(co?.trade_name || co?.name)}</title><style>
    @page{size:A4;margin:18mm 14mm}body{font-family:Arial,sans-serif;color:#111;font-size:12px;line-height:1.45;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    .cover{height:240mm;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;page-break-after:always}
    .cover img{max-height:80px;max-width:240px;margin-bottom:40px}.cover h1{font-size:26px;margin:0 0 8px}.cover h2{font-size:18px;font-weight:normal;margin:0 0 28px}
    .muted{color:#555}h3{font-size:15px;margin:22px 0 6px;border-bottom:2px solid #222;padding-bottom:3px}
    table{width:100%;border-collapse:collapse;margin:8px 0;page-break-inside:auto}tr{page-break-inside:avoid}th,td{border:1px solid #bbb;padding:4px 5px;vertical-align:top;text-align:left}
    th{background:#f0f0f0}small{color:#555}.dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:4px}
    .lvl{display:inline-block;padding:1px 6px;border-radius:9px;color:#fff;font-weight:bold;font-size:11px;white-space:nowrap;text-shadow:0 0 2px #0006}
    .grid td{width:auto}.sign{margin-top:60px;text-align:center}.sign div{border-top:1px solid #111;width:320px;margin:0 auto;padding-top:4px}
    .draft{position:fixed;top:40%;left:0;right:0;text-align:center;font-size:90px;color:#0000000f;transform:rotate(-30deg);z-index:-1}
  </style></head><body>
    ${draft ? `<div class="draft">RASCUNHO</div>` : ""}
    <div class="cover">
      ${brand.logo_url ? `<img src="${esc(brand.logo_url)}" alt="">` : `<p class="muted">${esc(brand.name)}</p>`}
      <h1>${esc(p.title)}</h1>
      <h2>${esc(co?.trade_name || co?.name)}</h2>
      <p>Versão ${p.version}${p.valid_from ? ` · Vigência: ${esc(fmtDate(p.valid_from))}${p.valid_until ? ` a ${esc(fmtDate(p.valid_until))}` : ""}` : ""}</p>
      ${draft ? `<p><b>Rascunho, ainda não emitido</b></p>` : `<p class="muted">Emitido em ${esc(fmtDate(p.issued_at))}</p>`}
      ${brand.logo_url ? `<p class="muted" style="margin-top:40px">${esc(brand.name)}</p>` : ""}
    </div>
    <h3>Identificação da organização</h3>
    <table><tr><th>Razão social</th><td>${esc(co?.name)}</td><th>${esc(DOC_TYPES[co?.doc_type ?? "cnpj"]?.split(" ")[0])}</th><td>${esc(co ? formatDoc(co.document, co.doc_type) : "")}</td></tr>
      <tr><th>CNAE</th><td>${esc(formatCnae(co?.cnae))}</td><th>Grau de risco</th><td>${esc(co?.risk_grade ?? "")}</td></tr>
      <tr><th>Endereço</th><td colspan="3">${esc([co?.address, co?.city && `${co.city}${co.state ? "/" + co.state : ""}`].filter(Boolean).join(" · "))}</td></tr>
      <tr><th>Trabalhadores</th><td>${snap.employees}</td><th>Responsável técnico</th><td>${proLine}</td></tr></table>
    ${(p.sections || []).map((s) => `<h3>${esc(s.title)}</h3>${para(s.body)}`).join("")}
    ${kind.risks ? `<h3>Critério de avaliação (matriz de risco)</h3>
      ${criteria}
      <h3>Inventário de riscos</h3>
      ${snap.risks.length ? `<table><thead><tr><th>Tipo</th><th>Perigo / agente</th><th>Onde</th><th>Possíveis lesões</th><th>Exposição</th><th>Avaliação</th><th>Nível</th><th>Controles</th></tr></thead><tbody>${risks}</tbody></table>` : `<p>Nenhum risco registrado.</p>`}` : ""}
    ${kind.conclusion === "ltcat" ? `<h3>Conclusão</h3>${snap.risks.length ? `<table><thead><tr><th>Agente nocivo</th><th>Onde</th><th>Código eSocial</th><th>Avaliação</th><th>Enseja aposentadoria especial</th></tr></thead><tbody>${snap.risks.filter((r) => r.hazard_type !== "acidente" && r.hazard_type !== "ergonomico" && r.hazard_type !== "psicossocial").map((r) => `<tr><td>${esc(r.hazard)}</td><td>${esc(r.where)}</td><td>${esc(r.esocial_code)}</td><td>${r.assessment === "quantitativa" && r.measured_value != null ? `${esc(r.measured_value)} ${esc(r.unit)}${r.limit_value != null ? ` (limite ${esc(r.limit_value)})` : ""}` : "Qualitativa"}</td><td><b>${r.special_activity ? "Sim" : "Não"}</b></td></tr>`).join("")}</tbody></table>` : "<p>Nenhum agente nocivo identificado.</p>"}` : ""}
    ${kind.conclusion === "ltip" ? `<h3>Conclusão</h3><table><thead><tr><th>Agente / atividade</th><th>Onde</th><th>Insalubridade (NR-15)</th><th>Periculosidade (NR-16)</th></tr></thead><tbody>${snap.risks.map((r) => `<tr><td>${esc(r.hazard)}</td><td>${esc(r.where)}</td><td>${r.insalubrity ? `<b>${esc(INSALUBRITY[r.insalubrity as keyof typeof INSALUBRITY])}</b>${r.insalubrity_annex ? `<br><small>Anexo ${esc(r.insalubrity_annex)}</small>` : ""}` : "Não insalubre"}</td><td>${r.danger_annex ? `<b>Perigoso (30%)</b><br><small>Anexo ${esc(r.danger_annex)}</small>` : "Não perigoso"}</td></tr>`).join("") || `<tr><td colspan="4">Nenhum risco registrado.</td></tr>`}</tbody></table>` : ""}
    ${kind.actions ? `<h3>Plano de ação</h3>${snap.actions.length ? `<table><thead><tr><th>Ação</th><th>Risco</th><th>Medida</th><th>Responsável</th><th>Prazo</th><th>Situação</th></tr></thead><tbody>${actions}</tbody></table>` : "<p>Nenhuma ação registrada.</p>"}` : ""}
    ${history.length ? `<h3>Histórico de revisões</h3><table><thead><tr><th>Versão</th><th>Emissão</th><th>O que mudou</th></tr></thead><tbody>${history.map((h) => `<tr><td>${h.version}</td><td>${esc(fmtDate(h.issued_at)) || "Rascunho"}</td><td>${esc(h.revision_note)}</td></tr>`).join("")}</tbody></table>` : ""}
    <div class="sign"><div>${pro ? proLine : "Responsável técnico"}</div></div>
    ${p.auth_code ? `<p class="muted" style="text-align:center;margin-top:24px">Código de autenticidade: <b>${esc(p.auth_code)}</b><br>Confira em ${esc(window.location.origin)}/validar/${esc(p.auth_code)}</p>` : ""}
    <script>window.onload=function(){setTimeout(function(){window.print()},300)}</script></body></html>`);
  w.document.close();
}
