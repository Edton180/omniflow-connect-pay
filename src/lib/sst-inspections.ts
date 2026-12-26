/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Segurança do Trabalho › Inspeções e denúncias (fase 6c): tipos, rótulos, fila das inspeções feitas
 * sem internet (fotos guardadas no aparelho até enviar), indicadores da NR-4 e impressões.
 */
import { db } from "@/lib/db";
import { fmtDate } from "@/lib/sst";
import { esc, fmtWhen, foot, head, type Brand } from "@/lib/sst-leaves";

export interface ChecklistItem { id: string; section: string | null; text: string }
export interface Checklist { id: string; name: string; description: string | null; items: ChecklistItem[]; active: boolean }
export type Answer = "ok" | "nok" | "na";
export interface InspectionAnswer extends ChecklistItem { answer: Answer | null; note: string | null; photos: string[]; action: boolean }
export interface Inspection {
  id: string; company_id: string; checklist_id: string | null; title: string; place: string | null; inspector_name: string | null; performed_at: string | null;
  status: "draft" | "done"; answers: InspectionAnswer[]; ok_count: number | null; nok_count: number | null; score: number | null; notes: string | null; created_at: string;
}
export interface Investigation { team: string | null; sequence: string | null; immediate: string | null; whys: string[]; root_cause: string | null; conclusion: string | null }
export type ReportStatus = "received" | "investigating" | "closed" | "dismissed";
export interface Report {
  id: string; company_id: string; protocol: string; category: string; description: string; place: string | null; occurred_on: string | null;
  status: ReportStatus; public_reply: string | null; closed_at: string | null; created_at: string; updated_at: string;
}
export interface ReportEvent { id: string; report_id: string; user_id: string | null; kind: "received" | "viewed" | "status" | "reply" | "note"; body: string | null; created_at: string }

export const ANSWERS: Record<Answer, string> = { ok: "Conforme", nok: "Não conforme", na: "Não se aplica" };
export const REPORT_STATUS: Record<ReportStatus, string> = { received: "Recebida", investigating: "Em apuração", closed: "Concluída", dismissed: "Arquivada" };
export const CATEGORIES: Record<string, string> = {
  assedio_moral: "Assédio moral", assedio_sexual: "Assédio sexual", discriminacao: "Discriminação", violencia: "Violência ou ameaça", seguranca: "Risco à segurança ou à saúde", outro: "Outro assunto",
};
export const EVENT_KINDS: Record<ReportEvent["kind"], string> = { received: "Denúncia recebida pelo canal", viewed: "Aberta pela equipe", status: "Situação alterada", reply: "Resposta ao denunciante", note: "Anotação interna" };

export const json = <T,>(v: unknown, fallback: T): T => (typeof v === "string" ? (JSON.parse(v) as T) : ((v as T) ?? fallback));

/** Modelos prontos para começar (o usuário edita ou cria os seus). */
export const TEMPLATES: { name: string; items: [string, string][] }[] = [
  { name: "Inspeção geral de segurança", items: [
    ["Ordem e limpeza", "Corredores e saídas de emergência desobstruídos"], ["Ordem e limpeza", "Piso sem óleo, água ou buracos"],
    ["Incêndio", "Extintores sinalizados, desobstruídos e dentro da validade"], ["Incêndio", "Iluminação de emergência funcionando"],
    ["Máquinas", "Proteções fixas e móveis instaladas"], ["Máquinas", "Botão de parada de emergência acessível e funcionando"],
    ["Elétrica", "Quadros fechados, sinalizados e sem fios expostos"], ["EPI", "Funcionários usando os EPIs exigidos"],
    ["Sinalização", "Placas de risco e de uso obrigatório de EPI visíveis"], ["Primeiros socorros", "Caixa de primeiros socorros completa"],
  ] },
  { name: "Trabalho em altura (NR-35)", items: [
    ["Documentos", "Permissão de trabalho emitida e assinada"], ["Documentos", "Trabalhadores com treinamento NR-35 válido e ASO apto"],
    ["Proteção", "Cinto tipo paraquedista e talabarte em bom estado"], ["Proteção", "Ponto de ancoragem inspecionado"],
    ["Área", "Área isolada e sinalizada embaixo"], ["Área", "Condições do tempo adequadas (sem chuva ou vento forte)"], ["Resgate", "Plano de resgate e equipe disponíveis"],
  ] },
];

// ------------------------------------------------------------------ fila sem internet
// shortcut: a tela precisa estar aberta antes de perder o sinal (não há service worker); a fila fica no
// localStorage do aparelho até a internet voltar. Se um dia virar app instalável, trocar por IndexedDB.
type Queued = { client_uid: string; values: Record<string, unknown> };
const qKey = (tenant: string) => `omniflow.sst.inspecoes.${tenant}`;
export const queued = (tenant: string): Queued[] => { try { return JSON.parse(localStorage.getItem(qKey(tenant)) || "[]"); } catch { return []; } };
const setQueue = (tenant: string, q: Queued[]) => localStorage.setItem(qKey(tenant), JSON.stringify(q));

/** Foto reduzida (lado maior 1280 px, JPEG) em data URL, para caber na fila e no envio. */
export function shrinkPhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 1280 / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL("image/jpeg", 0.72));
    };
    img.onerror = () => reject(new Error("Não foi possível ler a foto."));
    img.src = URL.createObjectURL(file);
  });
}

async function uploadPhotos(tenant: string, answers: InspectionAnswer[]): Promise<InspectionAnswer[]> {
  const out: InspectionAnswer[] = [];
  for (const a of answers) {
    const photos: string[] = [];
    for (const p of a.photos) {
      if (!p.startsWith("data:")) { photos.push(p); continue; }
      const blob = await (await fetch(p)).blob();
      const path = `${tenant}/inspecoes/${crypto.randomUUID()}.jpg`;
      const { error } = await db.storage.from("sst-docs").upload(path, blob, { contentType: "image/jpeg" });
      if (error) throw new Error(error.message);
      photos.push(`/files/sst-docs/${path}`);
    }
    out.push({ ...a, photos });
  }
  return out;
}

const offline = (msg?: string) => !navigator.onLine || /fetch|network|rede|conex/i.test(msg ?? "");

/** Grava a inspeção; sem internet, guarda no aparelho e devolve "queued". */
export async function saveInspection(tenant: string, values: Record<string, unknown> & { answers: InspectionAnswer[] }, id?: string): Promise<"saved" | "queued"> {
  const client_uid = (values.client_uid as string) || crypto.randomUUID().replace(/-/g, "");
  if (!id && !navigator.onLine) { setQueue(tenant, [...queued(tenant), { client_uid, values: { ...values, client_uid } }]); return "queued"; }
  try {
    const answers = await uploadPhotos(tenant, values.answers);
    const res = id ? await db.from("sst_inspections").update({ ...values, answers }).eq("id", id) : await db.from("sst_inspections").insert({ ...values, answers, client_uid, tenant_id: tenant });
    if (res.error) {
      if (!id && offline(res.error.message)) { setQueue(tenant, [...queued(tenant), { client_uid, values: { ...values, client_uid } }]); return "queued"; }
      throw new Error(res.error.message);
    }
    return "saved";
  } catch (e) {
    if (!id && offline((e as Error).message)) { setQueue(tenant, [...queued(tenant), { client_uid, values: { ...values, client_uid } }]); return "queued"; }
    throw e;
  }
}

/** Envia o que ficou na fila. Já enviada antes (mesmo client_uid) sai da fila sem duplicar. */
export async function syncQueue(tenant: string): Promise<{ sent: number; failed: string | null }> {
  let sent = 0;
  for (const q of queued(tenant)) {
    try {
      const answers = await uploadPhotos(tenant, q.values.answers as InspectionAnswer[]);
      const { error } = await db.from("sst_inspections").insert({ ...q.values, answers, tenant_id: tenant });
      const dup = error && (await db.from("sst_inspections").select("id").eq("client_uid", q.client_uid).maybeSingle()).data;
      if (error && !dup) return { sent, failed: error.message };
      setQueue(tenant, queued(tenant).filter((x) => x.client_uid !== q.client_uid));
      sent++;
    } catch (e) {
      return { sent, failed: (e as Error).message };
    }
  }
  return { sent, failed: null };
}

// ------------------------------------------------------------------ NR-4

/** Taxas por milhão de horas trabalhadas (NBR 14280): frequência = acidentes com afastamento; gravidade = dias perdidos. */
export const rates = (withLeave: number, lostDays: number, hours: number) =>
  hours > 0 ? { frequency: Math.round((withLeave * 1e6 / hours) * 100) / 100, gravity: Math.round((lostDays * 1e6 / hours) * 100) / 100 } : { frequency: null, gravity: null };

// ------------------------------------------------------------------ impressões

export function printInspection(w: Window, i: Inspection, company: string, brand: Brand) {
  const rows = i.answers.map((a, k) => `<tr><td>${k + 1}</td><td>${a.section ? `<small>${esc(a.section)}</small><br>` : ""}${esc(a.text)}</td><td>${a.answer ? esc(ANSWERS[a.answer]) : ""}</td><td>${esc(a.note)}${a.photos.length ? `<div>${a.photos.map((p) => `<img src="${esc(p)}" style="height:70px;margin:4px 4px 0 0">`).join("")}</div>` : ""}</td></tr>`).join("");
  w.document.write(`${head(`Relatório de inspeção: ${i.title}`, brand)}
    <table class="k" style="margin-top:10px"><tr><th>Empresa</th><td>${esc(company)}</td></tr>${i.place ? `<tr><th>Local</th><td>${esc(i.place)}</td></tr>` : ""}
    <tr><th>Data</th><td>${i.performed_at ? esc(fmtWhen(i.performed_at)) : "Em andamento"}</td></tr>${i.inspector_name ? `<tr><th>Inspetor</th><td>${esc(i.inspector_name)}</td></tr>` : ""}
    <tr><th>Resultado</th><td>${i.ok_count ?? 0} conforme(s), ${i.nok_count ?? 0} não conforme(s)${i.score != null ? ` · ${esc(String(i.score).replace(".", ","))}% de conformidade` : ""}</td></tr></table>
    <table style="margin-top:12px"><tr><th style="width:24px">#</th><th>Item</th><th style="width:110px">Situação</th><th>Observação e fotos</th></tr>${rows}</table>
    ${i.notes ? `<h3>Observações</h3><p>${esc(i.notes).replace(/\n/g, "<br>")}</p>` : ""}
    <div class="sign"><div>${esc(i.inspector_name ?? "Inspetor")}</div><div>Responsável pela área</div></div>${foot}`);
  w.document.close();
}

export function printInvestigation(w: Window, a: { occurred_at: string; place: string | null; description: string | null; employee: string; company: string }, inv: Investigation, actions: { title: string; due_date: string | null; status: string }[], brand: Brand) {
  const p = (t: string | null) => (t ? esc(t).replace(/\n/g, "<br>") : "&nbsp;");
  w.document.write(`${head("Relatório de investigação de acidente", brand)}
    <table class="k" style="margin-top:10px"><tr><th>Empresa</th><td>${esc(a.company)}</td></tr><tr><th>Acidentado</th><td>${esc(a.employee)}</td></tr>
    <tr><th>Data e hora</th><td>${esc(fmtWhen(a.occurred_at))}</td></tr>${a.place ? `<tr><th>Local</th><td>${esc(a.place)}</td></tr>` : ""}<tr><th>Equipe</th><td>${esc(inv.team)}</td></tr></table>
    <h3>O que aconteceu</h3><p>${p(a.description)}</p><h3>Sequência dos fatos</h3><p>${p(inv.sequence)}</p><h3>Causas imediatas</h3><p>${p(inv.immediate)}</p>
    <h3>Por quês</h3><ol>${inv.whys.map((x) => `<li>${esc(x)}</li>`).join("")}</ol><h3>Causa raiz</h3><p><b>${p(inv.root_cause)}</b></p><h3>Conclusão</h3><p>${p(inv.conclusion)}</p>
    <h3>Ações</h3><table><tr><th>Ação</th><th style="width:100px">Prazo</th><th style="width:100px">Situação</th></tr>${actions.map((x) => `<tr><td>${esc(x.title)}</td><td>${esc(fmtDate(x.due_date))}</td><td>${x.status === "done" ? "Concluída" : x.status === "canceled" ? "Cancelada" : "Pendente"}</td></tr>`).join("") || `<tr><td colspan="3">Nenhuma ação.</td></tr>`}</table>
    <div class="sign"><div>Responsável pela investigação</div><div>CIPA</div></div>${foot}`);
  w.document.close();
}

export function printNr4(w: Window, company: string, period: string, rows: { sector: string; total: number; withLeave: number; withoutLeave: number; days: number; deaths: number }[], hours: number, brand: Brand) {
  const t = rows.reduce((s, r) => ({ total: s.total + r.total, withLeave: s.withLeave + r.withLeave, withoutLeave: s.withoutLeave + r.withoutLeave, days: s.days + r.days, deaths: s.deaths + r.deaths }), { total: 0, withLeave: 0, withoutLeave: 0, days: 0, deaths: 0 });
  const r = rates(t.withLeave, t.days, hours);
  const n = (v: number | null) => (v == null ? "—" : String(v).replace(".", ","));
  w.document.write(`${head("Acidentes com vítima por setor (quadro da NR-4)", brand)}
    <table class="k" style="margin-top:10px"><tr><th>Empresa</th><td>${esc(company)}</td></tr><tr><th>Período</th><td>${esc(period)}</td></tr><tr><th>Horas trabalhadas</th><td>${hours ? esc(hours.toLocaleString("pt-BR")) : "não informadas"}</td></tr></table>
    <table style="margin-top:12px"><tr><th>Setor</th><th>Acidentes</th><th>Com afastamento</th><th>Sem afastamento</th><th>Dias perdidos</th><th>Óbitos</th></tr>
    ${rows.map((x) => `<tr><td>${esc(x.sector)}</td><td>${x.total}</td><td>${x.withLeave}</td><td>${x.withoutLeave}</td><td>${x.days}</td><td>${x.deaths}</td></tr>`).join("")}
    <tr><th>Total</th><th>${t.total}</th><th>${t.withLeave}</th><th>${t.withoutLeave}</th><th>${t.days}</th><th>${t.deaths}</th></tr></table>
    <p>Taxa de frequência: <b>${n(r.frequency)}</b> · Taxa de gravidade: <b>${n(r.gravity)}</b> (por milhão de horas trabalhadas).</p>${foot}`);
  w.document.close();
}
