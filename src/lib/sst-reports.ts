/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Documentos impressos da empresa atendida que saem dos dados já cadastrados: relatório analítico do PCMSO
 * (NR-7), mapa de riscos por setor e cronograma anual do plano de ação.
 */
import { toast } from "sonner";
import { db } from "@/lib/db";
import { fmtDate } from "@/lib/sst";
import { ASO_KINDS, ASO_RESULTS } from "@/lib/sst-pcmso";
import { HAZARD_TYPES, ACTION_STATUS } from "@/lib/sst-risk";
import { esc, foot, head, type Brand } from "@/lib/sst-leaves";

type Named = { id: string; name: string };
type Ctx = { tenant: string; companyId: string };

/** Abre a janela de impressão e busca a marca da clínica e o nome da empresa atendida. */
async function open(ctx: Ctx): Promise<{ w: Window; brand: Brand; company: string } | null> {
  const w = window.open("", "_blank", "width=1100,height=900");
  if (!w) { toast.error("Libere as janelas pop-up para imprimir."); return null; }
  w.document.open();
  w.document.write("<p style='font-family:Arial'>Montando o documento...</p>");
  const [t, c] = await Promise.all([
    db.from("tenants").select("name, logo_url").eq("id", ctx.tenant).maybeSingle(),
    db.from("sst_companies").select("name, trade_name, document").eq("id", ctx.companyId).maybeSingle(),
  ]);
  const co = c.data as { name: string; trade_name: string | null; document: string | null } | null;
  w.document.open();
  return { w, brand: { name: (t.data as Brand | null)?.name ?? "", logo_url: (t.data as Brand | null)?.logo_url ?? null }, company: co ? co.trade_name || co.name : "" };
}

const pct = (a: number, b: number) => (b ? `${String(Math.round((a / b) * 1000) / 10).replace(".", ",")}%` : "—");

// ------------------------------------------------------------ relatório analítico do PCMSO

type ExamRow = { employee_id: string; exam_id: string; performed_at: string; result: string | null };

/** Números do relatório analítico de um ano: exames por tipo e setor, alterados, ASO, acidentes e afastamentos. */
export async function analyticData(ctx: Ctx, year: number) {
  const from = `${year - 1}-01-01`, to = `${year}-12-31`;
  const [x, ex, a, e, s, ac, lv] = await Promise.all([
    db.from("sst_employee_exams").select("employee_id, exam_id, performed_at, result").eq("company_id", ctx.companyId).gte("performed_at", from).lte("performed_at", to),
    db.from("sst_exams").select("id, name, kind").eq("tenant_id", ctx.tenant),
    db.from("sst_asos").select("kind, result, status, exam_date").eq("company_id", ctx.companyId).gte("exam_date", `${year}-01-01`).lte("exam_date", to),
    db.from("sst_employees").select("id, sector_id, status").eq("company_id", ctx.companyId),
    db.from("sst_sectors").select("id, name").eq("company_id", ctx.companyId).order("name"),
    db.from("sst_accidents").select("kind, cat_number, occurred_at").eq("company_id", ctx.companyId).gte("occurred_at", `${year}-01-01`).lte("occurred_at", `${to} 23:59:59`),
    db.from("sst_leaves").select("reason, days, cid, starts_on").eq("company_id", ctx.companyId).gte("starts_on", `${year}-01-01`).lte("starts_on", to),
  ]);
  const all = (x.data as ExamRow[]) ?? [];
  const cur = all.filter((r) => r.performed_at.startsWith(String(year)));
  const prev = all.filter((r) => r.performed_at.startsWith(String(year - 1)));
  const exams = (ex.data as (Named & { kind: string })[]) ?? [];
  const emps = (e.data as { id: string; sector_id: string | null; status: string }[]) ?? [];
  const sectors = (s.data as Named[]) ?? [];
  const sectorOf = (emp: string) => sectors.find((z) => z.id === emps.find((y) => y.id === emp)?.sector_id)?.name ?? "Sem setor";
  const byExam = exams.map((ee) => {
    const rows = cur.filter((r) => r.exam_id === ee.id);
    return { name: ee.name, kind: ee.kind, total: rows.length, altered: rows.filter((r) => r.result === "alterado").length, prevTotal: prev.filter((r) => r.exam_id === ee.id).length, prevAltered: prev.filter((r) => r.exam_id === ee.id && r.result === "alterado").length };
  }).filter((r) => r.total || r.prevTotal);
  const sectorNames = [...new Set([...sectors.map((z) => z.name), ...cur.map((r) => sectorOf(r.employee_id))])];
  const bySector = sectorNames.map((name) => {
    const rows = cur.filter((r) => sectorOf(r.employee_id) === name);
    return { name, people: emps.filter((y) => y.status !== "dismissed" && sectorOf(y.id) === name).length, total: rows.length, altered: rows.filter((r) => r.result === "alterado").length,
      worst: Object.entries(rows.filter((r) => r.result === "alterado").reduce<Record<string, number>>((m, r) => ({ ...m, [r.exam_id]: (m[r.exam_id] ?? 0) + 1 }), {})).sort((p, q) => q[1] - p[1])[0] };
  }).filter((r) => r.people || r.total).map((r) => ({ ...r, worst: r.worst ? `${exams.find((z) => z.id === r.worst![0])?.name} (${r.worst[1]})` : "—" }));
  const asos = ((a.data as { kind: string; result: string | null; status: string }[]) ?? []).filter((r) => r.status === "issued");
  const asoKinds = Object.entries(ASO_KINDS).map(([k, label]) => ({ label, total: asos.filter((r) => r.kind === k).length, ...Object.fromEntries(Object.keys(ASO_RESULTS).map((res) => [res, asos.filter((r) => r.kind === k && r.result === res).length])) })).filter((r) => r.total);
  const accidents = (ac.data as { kind: string; cat_number: string | null }[]) ?? [];
  const leaves = (lv.data as { reason: string; days: number | null }[]) ?? [];
  return { byExam, bySector, asoKinds, accidents: { total: accidents.length, cat: accidents.filter((r) => r.cat_number).length, disease: accidents.filter((r) => r.kind === "doenca").length },
    leaves: { total: leaves.length, days: leaves.reduce((t, r) => t + (r.days ?? 0), 0), work: leaves.filter((r) => r.reason === "acidente_trabalho" || r.reason === "doenca_ocupacional").length },
    totals: { cur: cur.length, curAltered: cur.filter((r) => r.result === "alterado").length, prev: prev.length, prevAltered: prev.filter((r) => r.result === "alterado").length } };
}

export async function printAnalytic(ctx: Ctx, year: number) {
  const o = await open(ctx);
  if (!o) return;
  const [d, c] = await Promise.all([analyticData(ctx, year), db.from("sst_companies").select("pcmso_doctor_id").eq("id", ctx.companyId).maybeSingle()]);
  const docId = (c.data as { pcmso_doctor_id: string | null } | null)?.pcmso_doctor_id;
  const pro = docId ? ((await db.from("sst_professionals").select("name, council, council_number, council_state").eq("id", docId).maybeSingle()).data as { name: string; council: string | null; council_number: string | null; council_state: string | null } | null) : null;
  const doctor = pro ? `${pro.name}${pro.council_number ? ` · ${pro.council ?? "CRM"} ${pro.council_number}${pro.council_state ? `/${pro.council_state}` : ""}` : ""}` : null;
  const res = Object.keys(ASO_RESULTS) as (keyof typeof ASO_RESULTS)[];
  const n = (v: number) => String(v);
  o.w.document.write(`${head(`Relatório analítico do PCMSO · ${year}`, o.brand)}
    <table class="k" style="margin-top:10px"><tr><th>Empresa</th><td>${esc(o.company)}</td></tr><tr><th>Período</th><td>01/01/${year} a 31/12/${year}</td></tr>
    <tr><th>Médico responsável pelo PCMSO</th><td>${esc(doctor ?? "não informado")}</td></tr></table>
    <h3>1. Resumo do período</h3>
    <table><tr><th>Exames realizados</th><th>Alterados</th><th>% alterados</th><th>${year - 1}: exames</th><th>${year - 1}: % alterados</th></tr>
    <tr><td>${d.totals.cur}</td><td>${d.totals.curAltered}</td><td>${pct(d.totals.curAltered, d.totals.cur)}</td><td>${d.totals.prev}</td><td>${pct(d.totals.prevAltered, d.totals.prev)}</td></tr></table>
    <h3>2. Exames clínicos por tipo de ASO</h3>
    ${d.asoKinds.length ? `<table><tr><th>Tipo</th><th>Total</th>${res.map((r) => `<th>${esc(ASO_RESULTS[r].label)}</th>`).join("")}</tr>
    ${d.asoKinds.map((r) => `<tr><td>${esc(r.label)}</td><td>${r.total}</td>${res.map((k) => `<td>${n((r as unknown as Record<string, number>)[k] ?? 0)}</td>`).join("")}</tr>`).join("")}</table>` : "<p>Nenhum ASO emitido no período.</p>"}
    <h3>3. Exames por tipo, com resultados anormais e comparação com ${year - 1}</h3>
    ${d.byExam.length ? `<table><tr><th>Exame</th><th>Realizados</th><th>Alterados</th><th>% alterados</th><th>% alterados em ${year - 1}</th></tr>
    ${d.byExam.map((r) => `<tr><td>${esc(r.name)}</td><td>${r.total}</td><td>${r.altered}</td><td>${pct(r.altered, r.total)}</td><td>${pct(r.prevAltered, r.prevTotal)}</td></tr>`).join("")}</table>` : "<p>Nenhum exame no período.</p>"}
    <h3>4. Resultados por setor</h3>
    ${d.bySector.length ? `<table><tr><th>Setor</th><th>Funcionários</th><th>Exames</th><th>Alterados</th><th>% alterados</th><th>Exame com mais alterações</th></tr>
    ${d.bySector.map((r) => `<tr><td>${esc(r.name)}</td><td>${r.people}</td><td>${r.total}</td><td>${r.altered}</td><td>${pct(r.altered, r.total)}</td><td>${esc(r.worst)}</td></tr>`).join("")}</table>` : "<p>Sem setores cadastrados.</p>"}
    <h3>5. Agravos à saúde relacionados ao trabalho</h3>
    <table><tr><th>Acidentes e doenças registrados</th><th>CAT emitidas</th><th>Doenças do trabalho</th><th>Afastamentos</th><th>Ligados ao trabalho</th><th>Dias de afastamento</th></tr>
    <tr><td>${d.accidents.total}</td><td>${d.accidents.cat}</td><td>${d.accidents.disease}</td><td>${d.leaves.total}</td><td>${d.leaves.work}</td><td>${d.leaves.days}</td></tr></table>
    <h3>6. Análise e conclusões do médico</h3>
    <div style="border:1px solid #bbb;min-height:120px;padding:6px"></div>
    <div class="sign"><div>${esc(doctor ?? "Médico responsável pelo PCMSO")}</div><div>Representante da empresa</div></div>${foot}`);
  o.w.document.close();
}

// ------------------------------------------------------------ mapa de riscos

type Risk = { sector_id: string | null; hazard_type: string; hazard: string; level: string | null; level_color: string | null; score: number | null; is_active: boolean };

/** Mapa de riscos: um quadro por setor com um círculo por tipo de risco (cor do tipo, tamanho pela maior nota). */
export async function printRiskMap(ctx: Ctx) {
  const o = await open(ctx);
  if (!o) return;
  const [r, s, e] = await Promise.all([
    db.from("sst_risks").select("sector_id, hazard_type, hazard, level, level_color, score, is_active").eq("company_id", ctx.companyId),
    db.from("sst_sectors").select("id, name").eq("company_id", ctx.companyId).order("name"),
    db.from("sst_employees").select("sector_id, status").eq("company_id", ctx.companyId),
  ]);
  const risks = ((r.data as Risk[]) ?? []).filter((x) => x.is_active);
  const sectors = [...((s.data as Named[]) ?? []), { id: "", name: "Toda a empresa" }];
  const emps = ((e.data as { sector_id: string | null; status: string }[]) ?? []).filter((x) => x.status !== "dismissed");
  const top = Math.max(1, ...risks.map((x) => x.score ?? 0));
  const size = (score: number) => (score / top > 0.66 ? 64 : score / top > 0.33 ? 46 : 30);
  const label = (score: number) => (score / top > 0.66 ? "Grande" : score / top > 0.33 ? "Médio" : "Pequeno");
  const boxes = sectors.map((sec) => {
    const mine = risks.filter((x) => (x.sector_id ?? "") === sec.id);
    if (!mine.length) return "";
    const types = Object.keys(HAZARD_TYPES).filter((t) => mine.some((x) => x.hazard_type === t));
    const people = sec.id ? emps.filter((x) => x.sector_id === sec.id).length : emps.length;
    return `<div class="box"><div class="t">${esc(sec.name)} <span>${people} funcionário(s)</span></div><div class="c">${types.map((t) => {
      const rs = mine.filter((x) => x.hazard_type === t);
      const sc = Math.max(...rs.map((x) => x.score ?? 0));
      return `<div class="r"><div class="dot" style="width:${size(sc)}px;height:${size(sc)}px;background:${HAZARD_TYPES[t].color}">${rs.length}</div><div class="h"><b>${esc(HAZARD_TYPES[t].label)}</b> · ${label(sc)}<br>${rs.map((x) => esc(x.hazard)).join("; ")}</div></div>`;
    }).join("")}</div></div>`;
  }).join("");
  o.w.document.write(`${head("Mapa de riscos", o.brand)}<style>@page{size:A4 landscape}.grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:12px}.box{border:2px solid #222;border-radius:6px;padding:8px;break-inside:avoid}
    .t{font-weight:bold;font-size:14px;margin-bottom:6px}.t span{font-weight:normal;color:#555;font-size:11px}.c{display:flex;flex-direction:column;gap:6px}.r{display:flex;align-items:center;gap:8px}
    .dot{border-radius:50%;color:#fff;font-weight:bold;display:flex;align-items:center;justify-content:center;flex:none}.h{font-size:11px}.leg{display:flex;flex-wrap:wrap;gap:12px;margin-top:10px;font-size:11px}.leg i{display:inline-block;width:12px;height:12px;border-radius:50%;margin-right:4px;vertical-align:middle}</style>
    <table class="k" style="margin-top:10px"><tr><th>Empresa</th><td>${esc(o.company)}</td></tr><tr><th>Data</th><td>${esc(fmtDate(new Date().toLocaleDateString("sv-SE")))}</td></tr></table>
    <div class="leg">${Object.values(HAZARD_TYPES).map((t) => `<span><i style="background:${t.color}"></i>${esc(t.label)}</span>`).join("")}<span>Tamanho do círculo: risco pequeno, médio ou grande (pela nota da matriz). O número é a quantidade de riscos.</span></div>
    ${boxes ? `<div class="grid">${boxes}</div>` : "<p>Nenhum risco ativo no inventário.</p>"}
    <p style="margin-top:14px;font-size:11px">Afixe uma cópia em cada setor, em local visível. Elaborado a partir do inventário de riscos do PGR.</p>${foot}`);
  o.w.document.close();
}

// ------------------------------------------------------------ cronograma do plano de ação

type Action = { title: string; responsible: string | null; due_date: string | null; status: string; created_at: string; completed_at: string | null };
const MONTHS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

/** Cronograma anual: uma linha por ação, do mês em que entrou até o prazo, com a cor da situação. */
export async function printSchedule(ctx: Ctx, year: number) {
  const o = await open(ctx);
  if (!o) return;
  const { data } = await db.from("sst_actions").select("title, responsible, due_date, status, created_at, completed_at").eq("company_id", ctx.companyId).order("due_date");
  const today = new Date().toLocaleDateString("sv-SE");
  const rows = ((data as Action[]) ?? []).filter((a) => a.status !== "canceled" && a.due_date && a.due_date.slice(0, 4) >= String(year) && a.created_at.slice(0, 4) <= String(year));
  const color = (a: Action) => (a.status === "done" ? "#16a34a" : a.due_date! < today ? "#dc2626" : a.status === "doing" ? "#2563eb" : "#9ca3af");
  const month = (iso: string, fallback: number) => (iso.slice(0, 4) === String(year) ? Number(iso.slice(5, 7)) - 1 : fallback);
  o.w.document.write(`${head(`Cronograma de ações · ${year}`, o.brand)}<style>@page{size:A4 landscape}td.m{padding:0;width:5.2%}td.m div{height:14px;margin:2px 0}.leg{display:flex;gap:14px;margin:8px 0;font-size:11px}.leg i{display:inline-block;width:14px;height:10px;margin-right:4px;vertical-align:middle}</style>
    <table class="k" style="margin-top:10px"><tr><th>Empresa</th><td>${esc(o.company)}</td></tr></table>
    <div class="leg">${[["#16a34a", "Concluída"], ["#2563eb", "Em andamento"], ["#9ca3af", "A fazer"], ["#dc2626", "Atrasada"]].map(([c, l]) => `<span><i style="background:${c}"></i>${l}</span>`).join("")}</div>
    ${rows.length ? `<table><tr><th>Ação</th><th style="width:110px">Responsável</th><th style="width:70px">Prazo</th>${MONTHS.map((m) => `<th style="text-align:center">${m}</th>`).join("")}</tr>
    ${rows.map((a) => {
      const end = month(a.due_date!, 11), start = Math.min(end, month(a.created_at, 0));
      return `<tr><td>${esc(a.title)}<br><small>${esc(ACTION_STATUS[a.status]?.label ?? a.status)}</small></td><td>${esc(a.responsible ?? "")}</td><td>${esc(fmtDate(a.due_date))}</td>${MONTHS.map((_, i) => `<td class="m">${i >= start && i <= end ? `<div style="background:${color(a)};${i === start ? "border-radius:6px 0 0 6px;" : ""}${i === end ? "border-radius:0 6px 6px 0;" : ""}"></div>` : ""}</td>`).join("")}</tr>`;
    }).join("")}</table>` : "<p>Nenhuma ação com prazo neste ano.</p>"}${foot}`);
  o.w.document.close();
}
