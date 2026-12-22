/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Segurança do Trabalho: acidentes (CAT), afastamentos, simulador do FAP e PPP. Os códigos são os
 * mesmos do servidor (app/Services/Sst/SstRules.php e SstLeaves.php).
 */
import { format } from "date-fns";
import { db } from "@/lib/db";
import { fmtDate, formatCbo, formatCnae, formatDoc, type DocType } from "@/lib/sst";
import { HAZARD_TYPES, INSALUBRITY } from "@/lib/sst-risk";

export type AccidentKind = "tipico" | "trajeto" | "doenca";
export type CatType = "inicial" | "reabertura" | "obito";
export interface SstAccident {
  id: string; company_id: string; employee_id: string; occurred_at: string; kind: AccidentKind; cat_type: CatType;
  place: string | null; description: string | null; body_part: string | null; agent: string | null; injury: string | null; cid: string | null;
  death: boolean; removal: boolean; witness: string | null; hospital: string | null; status: "pending" | "issued";
  cat_number: string | null; cat_issued_at: string | null; task_id: string | null;
}
export type LeaveReason = "doenca" | "acidente_trabalho" | "doenca_ocupacional" | "acidente_trajeto" | "maternidade" | "outros";
export interface SstLeave {
  id: string; company_id: string; employee_id: string; accident_id: string | null; reason: LeaveReason; cid: string | null;
  starts_on: string; ends_on: string | null; days: number | null; notes: string | null;
}

export const ACCIDENT_KINDS: Record<AccidentKind, string> = { tipico: "Típico", trajeto: "De trajeto", doenca: "Doença do trabalho" };
export const CAT_TYPES: Record<CatType, string> = { inicial: "Inicial", reabertura: "Reabertura", obito: "Comunicação de óbito" };
export const LEAVE_REASONS: Record<LeaveReason, string> = {
  doenca: "Doença", acidente_trabalho: "Acidente de trabalho", doenca_ocupacional: "Doença ocupacional",
  acidente_trajeto: "Acidente de trajeto", maternidade: "Licença-maternidade", outros: "Outros",
};
/** Motivos ligados ao trabalho (contam para o FAP e para a CAT). */
export const WORK_RELATED: LeaveReason[] = ["acidente_trabalho", "doenca_ocupacional", "acidente_trajeto"];

/** Capítulos da CID-10 por faixa de códigos. */
const CID_CHAPTERS: [string, string, string][] = [
  ["A00", "B99", "I - Infecciosas e parasitárias"], ["C00", "D48", "II - Neoplasias"], ["D50", "D89", "III - Sangue e imunidade"],
  ["E00", "E90", "IV - Endócrinas e metabólicas"], ["F00", "F99", "V - Transtornos mentais"], ["G00", "G99", "VI - Sistema nervoso"],
  ["H00", "H59", "VII - Olho"], ["H60", "H95", "VIII - Ouvido"], ["I00", "I99", "IX - Circulatório"], ["J00", "J99", "X - Respiratório"],
  ["K00", "K93", "XI - Digestivo"], ["L00", "L99", "XII - Pele"], ["M00", "M99", "XIII - Osteomuscular"], ["N00", "N99", "XIV - Geniturinário"],
  ["O00", "O99", "XV - Gravidez e parto"], ["P00", "P96", "XVI - Perinatal"], ["Q00", "Q99", "XVII - Congênitas"], ["R00", "R99", "XVIII - Sintomas e sinais"],
  ["S00", "T98", "XIX - Lesões e envenenamentos"], ["V01", "Y98", "XX - Causas externas"], ["Z00", "Z99", "XXI - Fatores de saúde"],
];
export function cidChapter(cid: string | null): string {
  if (!cid) return "Sem CID";
  const k = cid.toUpperCase().slice(0, 3);
  return CID_CHAPTERS.find(([a, b]) => k >= a && k <= b)?.[2] ?? "Outros";
}
export const fmtCid = (cid: string | null) => (cid && cid.length > 3 ? `${cid.slice(0, 3)}.${cid.slice(3)}` : cid ?? "");

const dayMs = 86400000;
const toDay = (d: string) => new Date(d.slice(0, 10) + "T00:00:00").getTime();
export const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

/** Dias corridos do afastamento (o aberto conta até hoje). */
export const leaveDays = (l: Pick<SstLeave, "starts_on" | "ends_on" | "days">, today = todayIso()) =>
  l.ends_on ? (l.days ?? Math.round((toDay(l.ends_on) - toDay(l.starts_on)) / dayMs) + 1) : Math.max(0, Math.round((toDay(today) - toDay(l.starts_on)) / dayMs) + 1);
/** Afastado hoje? */
export const isActiveLeave = (l: SstLeave, today = todayIso()) => l.starts_on <= today && (!l.ends_on || l.ends_on >= today);
/** Passou de 15 dias: a partir do 16º dia o salário é pago pelo INSS. */
export const isInss = (l: SstLeave, today = todayIso()) =>
  l.reason !== "maternidade" && leaveDays({ ...l, ends_on: l.ends_on && l.ends_on < today ? l.ends_on : null, days: l.ends_on && l.ends_on < today ? l.days : null }, today) > 15;
/** Dias do afastamento dentro do ano (afastamento que atravessa a virada conta só a parte do ano). */
export const leaveDaysInYear = (l: Pick<SstLeave, "starts_on" | "ends_on">, year: string, today = todayIso()) => {
  const from = l.starts_on > `${year}-01-01` ? l.starts_on : `${year}-01-01`;
  const lastDay = l.ends_on ?? today;
  const to = lastDay < `${year}-12-31` ? lastDay : `${year}-12-31`;
  return to < from ? 0 : Math.round((toDay(to) - toDay(from)) / dayMs) + 1;
};

/**
 * FAP estimado pelos percentis de gravidade, frequência e custo (0 a 100) que a Previdência divulga:
 * IC = (0,50 × gravidade + 0,35 × frequência + 0,15 × custo) × 0,02; IC < 1 dá bônus (0,5 + 0,5 × IC),
 * IC ≥ 1 dá malus (FAP = IC). Sempre entre 0,5000 e 2,0000.
 */
export function fapEstimate(gravity: number, frequency: number, cost: number) {
  const clamp = (v: number) => Math.min(100, Math.max(0, Number(v) || 0));
  const ic = (0.5 * clamp(gravity) + 0.35 * clamp(frequency) + 0.15 * clamp(cost)) * 0.02;
  const fap = Math.min(2, Math.max(0.5, ic < 1 ? 0.5 + 0.5 * ic : ic));
  return { ic: Math.round(ic * 10000) / 10000, fap: Math.round(fap * 10000) / 10000 };
}

export const esc = (v: unknown) => String(v ?? "").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);
export const fmtCpf = (v: string | null | undefined) => (v ?? "").replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
export const fmtWhen = (iso: string) => format(new Date(iso), "dd/MM/yyyy HH:mm");
const STYLE = `@page{size:A4;margin:14mm}body{font-family:Arial,sans-serif;color:#111;font-size:12px;line-height:1.45;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  header{display:flex;align-items:center;gap:16px;border-bottom:2px solid #222;padding-bottom:8px}header img{max-height:50px;max-width:180px}
  h1{font-size:17px;margin:0}h3{font-size:13px;margin:14px 0 4px;background:#f0f0f0;padding:3px 6px}
  table{width:100%;border-collapse:collapse}th,td{border:1px solid #bbb;padding:4px 6px;text-align:left;vertical-align:top}th{background:#f7f7f7}
  .k th{width:24%}.sign{display:flex;gap:40px;margin-top:56px}.sign div{flex:1;border-top:1px solid #111;text-align:center;padding-top:4px}`;
export const head = (title: string, brand: Brand) => `<!doctype html><html><head><title>${esc(title)}</title><style>${STYLE}</style></head><body>
  <header>${brand.logo_url ? `<img src="${esc(brand.logo_url)}" alt="">` : ""}<div><h1>${esc(title)}</h1><div>${esc(brand.name)}</div></div></header>`;
export const foot = `<script>window.onload=()=>setTimeout(()=>window.print(),300)</script></body></html>`;
export type Brand = { name: string; logo_url: string | null };

type Company = { name: string; doc_type: string | null; document: string | null; cnae: string | null; address: string | null; city: string | null; state: string | null };
type Employee = { name: string; cpf: string | null; birth_date: string | null; gender: string | null; admission_date: string | null; registration: string | null };

/** CAT para conferência e arquivo (a transmissão oficial é pelo eSocial, evento S-2210). */
export function printCat(w: Window, a: SstAccident, c: Company, e: Employee, brand: Brand) {
  w.document.write(`${head("Comunicação de Acidente de Trabalho (CAT)", brand)}
    <h3>Emitente</h3><table class="k"><tr><th>Empresa</th><td>${esc(c.name)}</td></tr><tr><th>Documento</th><td>${esc(formatDoc(c.document, (c.doc_type || "cnpj") as DocType))}</td></tr><tr><th>CNAE</th><td>${esc(formatCnae(c.cnae))}</td></tr><tr><th>Endereço</th><td>${esc([c.address, c.city, c.state].filter(Boolean).join(" - "))}</td></tr></table>
    <h3>Acidentado</h3><table class="k"><tr><th>Nome</th><td>${esc(e.name)}</td></tr><tr><th>CPF</th><td>${esc(fmtCpf(e.cpf))}</td></tr>${e.birth_date ? `<tr><th>Nascimento</th><td>${esc(fmtDate(e.birth_date))}</td></tr>` : ""}${e.admission_date ? `<tr><th>Admissão</th><td>${esc(fmtDate(e.admission_date))}</td></tr>` : ""}${e.registration ? `<tr><th>Matrícula</th><td>${esc(e.registration)}</td></tr>` : ""}</table>
    <h3>Acidente</h3><table class="k">
      <tr><th>Tipo da CAT</th><td>${esc(CAT_TYPES[a.cat_type])}</td></tr><tr><th>Tipo do acidente</th><td>${esc(ACCIDENT_KINDS[a.kind])}</td></tr>
      <tr><th>Data e hora</th><td>${esc(fmtWhen(a.occurred_at))}</td></tr><tr><th>Local</th><td>${esc(a.place)}</td></tr>
      <tr><th>Parte do corpo atingida</th><td>${esc(a.body_part)}</td></tr><tr><th>Agente causador</th><td>${esc(a.agent)}</td></tr>
      <tr><th>Natureza da lesão</th><td>${esc(a.injury)}</td></tr><tr><th>CID-10</th><td>${esc(fmtCid(a.cid))}</td></tr>
      <tr><th>Houve afastamento</th><td>${a.removal ? "Sim" : "Não"}</td></tr><tr><th>Houve óbito</th><td>${a.death ? "Sim" : "Não"}</td></tr>
      <tr><th>Testemunha</th><td>${esc(a.witness)}</td></tr><tr><th>Atendimento</th><td>${esc(a.hospital)}</td></tr>
      <tr><th>Descrição</th><td>${esc(a.description)}</td></tr></table>
    ${a.cat_number ? `<p>Número da CAT: <b>${esc(a.cat_number)}</b>${a.cat_issued_at ? ` · emitida em ${esc(fmtDate(a.cat_issued_at))}` : ""}</p>` : ""}
    <div class="sign"><div>Emitente</div><div>${esc(e.name)}<br><small>Acidentado ou responsável</small></div></div>${foot}`);
  w.document.close();
}

/** Monta e imprime o PPP do funcionário a partir do histórico de lotação, dos riscos, dos exames e das CATs. */
export async function printPpp(w: Window, employeeId: string, brand: Brand) {
  const { data: e } = await db.from("sst_employees").select("*").eq("id", employeeId).maybeSingle();
  if (!e) { w.close(); return; }
  const emp = e as any;
  const [c, hist, risks, exams, cats, sectors, roles, ghes] = await Promise.all([
    db.from("sst_companies").select("*").eq("id", emp.company_id).maybeSingle(),
    db.from("sst_employee_history").select("*").eq("employee_id", employeeId).order("started_at"),
    db.from("sst_risks").select("*").eq("company_id", emp.company_id).eq("is_active", true).order("hazard_type"),
    db.from("sst_employee_exams").select("performed_at, result, exam_id").eq("employee_id", employeeId).order("performed_at"),
    db.from("sst_accidents").select("cat_number, cat_issued_at, occurred_at").eq("employee_id", employeeId).eq("status", "issued").order("occurred_at"),
    db.from("sst_sectors").select("id, name").eq("company_id", emp.company_id),
    db.from("sst_roles").select("id, name, cbo").eq("company_id", emp.company_id),
    db.from("sst_ghes").select("id, code, name").eq("company_id", emp.company_id),
  ]);
  // Documentos emitidos guardam os riscos da época: cada período usa o LTCAT (ou o PGR) vigente nele
  const docs = (((await db.from("sst_programs").select("kind, valid_from, valid_until, issued_at, snapshot").eq("company_id", emp.company_id).eq("status", "issued").in("kind", ["ltcat", "pgr"])).data as any[]) || [])
    .map((d) => ({ ...d, snapshot: typeof d.snapshot === "string" ? JSON.parse(d.snapshot) : d.snapshot }))
    .filter((d) => Array.isArray(d.snapshot?.risks) && d.snapshot.risks.every((r: any) => "sector_id" in r));
  const company = c.data as any;
  const examIds = [...new Set(((exams.data as any[]) || []).map((x) => x.exam_id))];
  const examNames = examIds.length ? ((await db.from("sst_exams").select("id, name").in("id", examIds)).data as any[]) || [] : [];
  const pro = async (id: string | null) => (id ? ((await db.from("sst_professionals").select("name, council, council_number, council_state").eq("id", id).maybeSingle()).data as any) : null);
  const [envResp, doctor] = await Promise.all([pro(company?.environment_responsible_id ?? null), pro(company?.pcmso_doctor_id ?? null)]);
  const byId = (list: any, id: string | null) => ((list?.data as any[]) || []).find((x) => x.id === id);
  // Sem histórico (cadastros antigos): um período só, com a lotação atual
  const periods: any[] = ((hist.data as any[]) || []).length ? (hist.data as any[]) : [{ started_at: emp.admission_date, ended_at: null, sector_id: emp.sector_id, role_id: emp.role_id, ghe_id: emp.ghe_id }];
  const today = todayIso();
  const docFor = (p: any) => {
    const end = p.ended_at || today; const start = p.started_at || "0000-00-00";
    const day = (v: string | null) => (v ? String(v).slice(0, 10) : null);
    const covering = docs.filter((d) => (day(d.valid_from) || day(d.issued_at) || "") <= end && (!d.valid_until || day(d.valid_until)! >= start));
    // LTCAT antes do PGR; entre iguais, o mais recente
    return covering.sort((a, b) => (a.kind === b.kind ? String(b.valid_from || b.issued_at).localeCompare(String(a.valid_from || a.issued_at)) : a.kind === "ltcat" ? -1 : 1))[0];
  };
  const fits = (p: any) => (r: any) => (!r.sector_id || r.sector_id === p.sector_id) && (!r.ghe_id || r.ghe_id === p.ghe_id) && (!r.role_id || r.role_id === p.role_id);
  // Sem documento da época: riscos atuais já reconhecidos até o fim do período
  const risksOf = (p: any) => {
    const d = docFor(p);
    if (d) return (d.snapshot.risks as any[]).filter(fits(p));
    return ((risks.data as any[]) || []).filter((r) => fits(p)(r) && (!r.assessed_at || String(r.assessed_at).slice(0, 10) <= (p.ended_at || today)));
  };
  const period = (p: any) => `${esc(fmtDate(p.started_at)) || "-"} a ${p.ended_at ? esc(fmtDate(p.ended_at)) : "atual"}`;
  const council = (p: any) => (p?.council_number ? `${esc(p.council || "")} ${esc(p.council_number)}${p.council_state ? "/" + esc(p.council_state) : ""}` : "");
  const measure = (r: any) => (r.measured_value != null ? `${String(r.measured_value).replace(".", ",")}${r.unit ? " " + r.unit : ""}` : r.assessment === "qualitativa" ? "Qualitativa" : "");

  w.document.write(`${head("Perfil Profissiográfico Previdenciário (PPP)", brand)}
    <h3>Seção I - Dados administrativos</h3>
    <table class="k"><tr><th>Empresa</th><td>${esc(company?.name)}</td></tr><tr><th>Documento</th><td>${esc(formatDoc(company?.document, (company?.doc_type || "cnpj") as DocType))}</td></tr><tr><th>CNAE</th><td>${esc(formatCnae(company?.cnae))}</td></tr>
      <tr><th>Trabalhador</th><td>${esc(emp.name)}</td></tr><tr><th>CPF</th><td>${esc(fmtCpf(emp.cpf))}</td></tr>
      <tr><th>Nascimento / Sexo</th><td>${esc(fmtDate(emp.birth_date))}${emp.gender ? " · " + esc(emp.gender === "M" ? "Masculino" : emp.gender === "F" ? "Feminino" : emp.gender) : ""}</td></tr>
      <tr><th>Admissão</th><td>${esc(fmtDate(emp.admission_date))}${emp.dismissal_date ? ` · Desligamento ${esc(fmtDate(emp.dismissal_date))}` : ""}</td></tr>
      <tr><th>CAT registrada</th><td>${((cats.data as any[]) || []).map((x) => `${esc(x.cat_number || "s/ número")} (${esc(fmtDate(x.cat_issued_at))})`).join(", ") || "Nenhuma"}</td></tr></table>
    <h3>Lotação e atribuição</h3>
    <table><tr><th>Período</th><th>Setor</th><th>Cargo</th><th>CBO</th><th>GHE</th></tr>
      ${periods.map((p) => { const r = byId(roles, p.role_id); const g = byId(ghes, p.ghe_id); return `<tr><td>${period(p)}</td><td>${esc(byId(sectors, p.sector_id)?.name)}</td><td>${esc(r?.name)}</td><td>${esc(formatCbo(r?.cbo))}</td><td>${esc(g ? [g.code, g.name].filter(Boolean).join(" - ") : "")}</td></tr>`; }).join("")}</table>
    <h3>Seção II - Registros ambientais</h3>
    <table><tr><th>Período</th><th>Tipo</th><th>Fator de risco</th><th>Intensidade / concentração</th><th>Técnica</th><th>EPC</th><th>EPI</th><th>Insalubridade</th></tr>
      ${periods.flatMap((p) => { const rs = risksOf(p); return rs.length ? rs.map((r) => `<tr><td>${period(p)}</td><td>${esc(HAZARD_TYPES[r.hazard_type as keyof typeof HAZARD_TYPES]?.label)}</td><td>${esc(r.hazard)}${r.esocial_code ? ` <small>(${esc(r.esocial_code)})</small>` : ""}</td><td>${esc(measure(r))}</td><td>${esc(r.technique)}</td><td>${esc(r.epc)}</td><td>${esc(r.epi)}</td><td>${esc(r.insalubrity ? INSALUBRITY[r.insalubrity as keyof typeof INSALUBRITY] : "")}</td></tr>`) : [`<tr><td>${period(p)}</td><td colspan="7">Ausência de fatores de risco.</td></tr>`]; }).join("")}</table>
    <p>Responsável pelos registros ambientais: ${esc(envResp?.name) || "-"} ${council(envResp)}</p>
    <h3>Seção III - Monitoração biológica</h3>
    <table><tr><th>Data</th><th>Exame</th><th>Resultado</th></tr>
      ${((exams.data as any[]) || []).map((x) => `<tr><td>${esc(fmtDate(x.performed_at))}</td><td>${esc(examNames.find((n) => n.id === x.exam_id)?.name)}</td><td>${x.result === "alterado" ? "Alterado" : x.result === "normal" ? "Normal" : ""}</td></tr>`).join("") || `<tr><td colspan="3">Nenhum exame registrado.</td></tr>`}</table>
    <p>Responsável pela monitoração biológica: ${esc(doctor?.name) || "-"} ${council(doctor)}</p>
    <h3>Seção IV - Responsável pelas informações</h3>
    <p>Declaramos, para todos os fins de direito, que as informações prestadas neste documento são verídicas e foram transcritas fielmente dos registros administrativos, das demonstrações ambientais e dos programas médicos de responsabilidade da empresa.</p>
    <p>Data de emissão: ${esc(fmtDate(todayIso()))}</p>
    <div class="sign"><div>Representante legal da empresa</div><div>${esc(emp.name)}<br><small>Trabalhador: recebi cópia</small></div></div>${foot}`);
  w.document.close();
}
