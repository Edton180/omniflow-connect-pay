/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Segurança do Trabalho: PCMSO, exames e ASO. Os códigos são os mesmos do servidor
 * (app/Services/Sst/SstRules.php e SstPcmso.php).
 */
import QRCode from "qrcode";
import { fmtDate, formatDoc, type DocType } from "@/lib/sst";
import { HAZARD_TYPES } from "@/lib/sst-risk";

export interface SstExam { id: string; name: string; esocial_code: string | null; kind: "clinico" | "complementar"; is_active: boolean }
export interface SstExamRule {
  id: string; company_id: string; exam_id: string; role_id: string | null; ghe_id: string | null;
  on_admission: boolean; on_return: boolean; on_change: boolean; on_dismissal: boolean; periodic_months: number | null;
}
export interface SstEmployeeExam { id: string; employee_id: string; exam_id: string; aso_id: string | null; performed_at: string; result: "normal" | "alterado" | null; next_due: string | null }
export type AsoKind = "admissional" | "periodico" | "retorno" | "mudanca" | "demissional" | "monitoracao";
export interface SstAso {
  id: string; company_id: string; employee_id: string; kind: AsoKind; exam_date: string; doctor_id: string | null;
  result: "apto" | "inapto" | "apto_restricao" | null; restrictions: string | null; status: "draft" | "issued"; issued_at: string | null; auth_code?: string | null;
  snapshot: { company: { name: string; doc_type: string; document: string } | null; employee: Record<string, string | null> | null; risks: { hazard_type: string; hazard: string; esocial_code: string | null }[]; exams: { name: string; performed_at: string; result: string | null }[]; doctor: { name: string; council: string | null; council_number: string | null; council_state: string | null } | null } | null;
}

export const ASO_KINDS: Record<AsoKind, string> = {
  admissional: "Admissional", periodico: "Periódico", retorno: "Retorno ao trabalho", mudanca: "Mudança de risco", demissional: "Demissional", monitoracao: "Monitoração pontual",
};
export const ASO_RESULTS: Record<NonNullable<SstAso["result"]>, { label: string; tone: string }> = {
  apto: { label: "Apto", tone: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  apto_restricao: { label: "Apto com restrição", tone: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  inapto: { label: "Inapto", tone: "bg-red-500/15 text-red-700 dark:text-red-300" },
};

/** Exames mais comuns, para a clínica começar o catálogo com um clique. */
export const COMMON_EXAMS: Pick<SstExam, "name" | "kind">[] = [
  { name: "Exame clínico (anamnese e exame físico)", kind: "clinico" },
  { name: "Audiometria tonal", kind: "complementar" },
  { name: "Acuidade visual", kind: "complementar" },
  { name: "Espirometria", kind: "complementar" },
  { name: "Raio-X de tórax (padrão OIT)", kind: "complementar" },
  { name: "Hemograma completo", kind: "complementar" },
  { name: "Glicemia de jejum", kind: "complementar" },
  { name: "Eletrocardiograma", kind: "complementar" },
  { name: "Eletroencefalograma", kind: "complementar" },
];

/** A regra pede o exame neste tipo de ASO? */
export const ruleApplies = (r: SstExamRule, kind: AsoKind) =>
  kind === "admissional" ? r.on_admission : kind === "periodico" ? !!r.periodic_months : kind === "retorno" ? r.on_return : kind === "mudanca" ? r.on_change : kind === "demissional" ? r.on_dismissal : false;

/** A regra vale para o funcionário (cargo e GHE vazios valem para todos)? */
export const ruleMatches = (r: SstExamRule, e: { role_id: string | null; ghe_id: string | null }) =>
  (!r.role_id || r.role_id === e.role_id) && (!r.ghe_id || r.ghe_id === e.ghe_id);

export function dueState(next: string | null): "late" | "soon" | "ok" | null {
  if (!next) return null;
  const days = (new Date(next + "T00:00:00").getTime() - Date.now()) / 86400000;
  return days < 0 ? "late" : days <= 30 ? "soon" : "ok";
}

const esc = (v: unknown) => String(v ?? "").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);
const fmtCpf = (v: string | null | undefined) => (v ?? "").replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");

/** ASO emitido em PDF (pela impressão do navegador), sempre a partir do retrato congelado na emissão. */
export async function printAso(w: Window, a: SstAso, brand: { name: string; logo_url: string | null }, origin = window.location.origin) {
  const s = a.snapshot!;
  const check = a.auth_code ? `${origin}/validar/${a.auth_code}` : null;
  const qr = check ? await QRCode.toDataURL(check, { margin: 1, width: 160 }) : null;
  const e = s.employee || {};
  const d = s.doctor;
  const box = (on: boolean, label: string) => `<span class="box">${on ? "X" : "&nbsp;"}</span> ${esc(label)}`;
  w.document.write(`<!doctype html><html><head><title>ASO - ${esc(e.name)}</title><style>
    @page{size:A4;margin:14mm}body{font-family:Arial,sans-serif;color:#111;font-size:12px;line-height:1.45;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    header{display:flex;align-items:center;gap:16px;border-bottom:2px solid #222;padding-bottom:8px}header img{max-height:50px;max-width:180px}
    h1{font-size:17px;margin:0}h3{font-size:13px;margin:14px 0 4px;background:#f0f0f0;padding:3px 6px}
    table{width:100%;border-collapse:collapse}th,td{border:1px solid #bbb;padding:4px 6px;text-align:left;vertical-align:top}th{background:#f7f7f7;width:22%}
    .box{display:inline-block;width:12px;height:12px;border:1px solid #111;text-align:center;line-height:12px;font-size:10px;font-weight:bold;margin:0 4px 0 10px}
    .dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:4px}
    .sign{display:flex;gap:40px;margin-top:56px}.sign div{flex:1;border-top:1px solid #111;text-align:center;padding-top:4px}
    .check{display:flex;align-items:center;gap:12px;margin-top:24px;font-size:11px}.check img{width:90px;height:90px}
  </style></head><body>
    <header>${brand.logo_url ? `<img src="${esc(brand.logo_url)}" alt="">` : ""}<div><h1>Atestado de Saúde Ocupacional (ASO)</h1><div>${esc(brand.name)}</div></div></header>
    <h3>Empresa</h3>
    <table><tr><th>Razão social</th><td>${esc(s.company?.name)}</td></tr><tr><th>Documento</th><td>${esc(s.company ? formatDoc(s.company.document, s.company.doc_type as DocType) : "")}</td></tr></table>
    <h3>Funcionário</h3>
    <table>
      <tr><th>Nome</th><td>${esc(e.name)}</td></tr><tr><th>CPF</th><td>${esc(fmtCpf(e.cpf))}</td></tr>
      ${e.birth_date ? `<tr><th>Nascimento</th><td>${esc(fmtDate(e.birth_date))}</td></tr>` : ""}${e.registration ? `<tr><th>Matrícula</th><td>${esc(e.registration)}</td></tr>` : ""}
      <tr><th>Cargo</th><td>${esc(e.role)}</td></tr><tr><th>Setor / GHE</th><td>${esc([e.sector, e.ghe].filter(Boolean).join(" / "))}</td></tr>
    </table>
    <h3>Tipo de exame</h3>
    <p>${(Object.keys(ASO_KINDS) as AsoKind[]).map((k) => box(a.kind === k, ASO_KINDS[k])).join(" ")}</p>
    <h3>Riscos ocupacionais</h3>
    ${s.risks.length ? `<p>${s.risks.map((r) => `<span class="dot" style="background:${esc(HAZARD_TYPES[r.hazard_type]?.color)}"></span>${esc(HAZARD_TYPES[r.hazard_type]?.label)}: ${esc(r.hazard)}`).join("<br>")}</p>` : "<p>Ausência de riscos ocupacionais específicos.</p>"}
    <h3>Exames realizados</h3>
    <table><tr><th style="width:auto">Exame</th><th>Data</th><th>Resultado</th></tr>
      ${s.exams.map((x) => `<tr><td>${esc(x.name)}</td><td>${esc(fmtDate(x.performed_at))}</td><td>${esc(x.result === "alterado" ? "Alterado" : x.result === "normal" ? "Normal" : "")}</td></tr>`).join("") || `<tr><td colspan="3">Nenhum exame registrado.</td></tr>`}
    </table>
    <h3>Conclusão</h3>
    <p>Para a função: ${box(a.result === "apto", "Apto")} ${box(a.result === "apto_restricao", "Apto com restrição")} ${box(a.result === "inapto", "Inapto")}</p>
    ${a.restrictions ? `<p><b>Restrições / observações:</b> ${esc(a.restrictions)}</p>` : ""}
    <p>Data do exame: ${esc(fmtDate(a.exam_date))} · Emitido em ${esc(fmtDate(a.issued_at))}</p>
    <div class="sign">
      <div>${esc(d?.name)}<br><small>Médico examinador${d?.council_number ? ` · ${esc(d.council || "CRM")} ${esc(d.council_number)}${d.council_state ? "/" + esc(d.council_state) : ""}` : ""}</small></div>
      <div>${esc(e.name)}<br><small>Funcionário: recebi a 2ª via deste ASO</small></div>
    </div>
    ${qr ? `<div class="check"><img src="${qr}" alt=""><div>Confira a autenticidade em<br><b>${esc(check)}</b><br>Código ${esc(a.auth_code)}</div></div>` : ""}
    <script>window.onload=()=>setTimeout(()=>window.print(),300)</script>
  </body></html>`);
  w.document.close();
}

export type ScheduleStatus = "scheduled" | "done" | "missed" | "canceled";
export interface SstExamSchedule {
  id: string; company_id: string; employee_id: string; kind: AsoKind; scheduled_at: string; duration_minutes: number;
  place: string | null; notes: string | null; status: ScheduleStatus; remind: boolean; contact_id: string | null;
  appointment_id: string | null; reminder_id: string | null; reminder_note: string | null;
}
export const SCHEDULE_STATUS: Record<ScheduleStatus, { label: string; tone: string }> = {
  scheduled: { label: "Agendados", tone: "border-t-blue-500" },
  done: { label: "Realizados", tone: "border-t-emerald-500" },
  missed: { label: "Faltaram", tone: "border-t-amber-500" },
  canceled: { label: "Cancelados", tone: "border-t-muted-foreground" },
};
