/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Segurança do Trabalho: prontuário eletrônico e sala de atendimento. As regras são as mesmas do
 * servidor (app/Services/Sst/SstClinic.php).
 */
import { fmtDate, formatDoc, type DocType } from "@/lib/sst";
import { ASO_KINDS, type AsoKind } from "@/lib/sst-pcmso";

export type FieldType = "section" | "text" | "textarea" | "yesno" | "number" | "select";
export interface FormField { key: string; label: string; type: FieldType; options?: string[] }
export interface ClinicalForm { id: string; tenant_id: string; name: string; fields: FormField[] | null; is_active: boolean }
export type ConsultationStatus = "waiting" | "called" | "in_progress" | "done" | "missed";
export interface Vitals { pas?: number; pad?: number; fc?: number; temp?: number; spo2?: number; weight?: number; height?: number; bmi?: number }
export interface Consultation {
  id: string; tenant_id: string; company_id: string; employee_id: string; schedule_id: string | null; kind: AsoKind; day: string;
  queue_number: number | null; status: ConsultationStatus; room: string | null; arrived_at: string | null; called_at: string | null;
  started_at: string | null; finished_at: string | null; doctor_id: string | null; form_id: string | null;
  answers: Record<string, string | number | boolean | null> | null; vitals: Vitals | null; notes: string | null; aso_id: string | null;
}
export type Audiometry = { type: "audiometria"; right: Record<string, number>; left: Record<string, number> };
export type Acuity = { type: "acuidade"; od?: string; oe?: string; corrected?: boolean; color?: "normal" | "alterado" };
export type Spirometry = { type: "espirometria"; cvf?: number; vef1?: number; ratio?: number; cvf_pct?: number; vef1_pct?: number };
export type Measurements = Audiometry | Acuity | Spirometry;

export const FIELD_TYPES: Record<FieldType, string> = { section: "Título de seção", text: "Texto curto", textarea: "Texto longo", yesno: "Sim ou não", number: "Número", select: "Lista de opções" };
export const CONSULTATION_STATUS: Record<ConsultationStatus, { label: string; tone: string }> = {
  waiting: { label: "Aguardando", tone: "bg-blue-500/15 text-blue-700 dark:text-blue-300" },
  called: { label: "Chamado", tone: "bg-violet-500/15 text-violet-700 dark:text-violet-300" },
  in_progress: { label: "Em atendimento", tone: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  done: { label: "Concluído", tone: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  missed: { label: "Faltou", tone: "bg-muted text-muted-foreground" },
};
export const FREQUENCIES = [250, 500, 1000, 2000, 3000, 4000, 6000, 8000];
export const SNELLEN = ["20/20", "20/25", "20/30", "20/40", "20/50", "20/60", "20/70", "20/100", "20/200", "20/400"];

/** Ficha de anamnese ocupacional pronta, para a clínica começar com um clique e ajustar. */
export const DEFAULT_FORM: { name: string; fields: Omit<FormField, "key">[] } = {
  name: "Anamnese e exame físico ocupacional",
  fields: [
    { label: "Queixa e história atual", type: "section" },
    { label: "Queixa atual", type: "textarea" },
    { label: "Está em tratamento médico?", type: "yesno" },
    { label: "Medicamentos em uso", type: "text" },
    { label: "Antecedentes pessoais", type: "section" },
    { label: "Hipertensão", type: "yesno" },
    { label: "Diabetes", type: "yesno" },
    { label: "Doença do coração", type: "yesno" },
    { label: "Asma ou bronquite", type: "yesno" },
    { label: "Problemas de coluna", type: "yesno" },
    { label: "Perda auditiva ou zumbido", type: "yesno" },
    { label: "Cirurgias e internações", type: "text" },
    { label: "Alergias", type: "text" },
    { label: "Hábitos", type: "section" },
    { label: "Tabagismo", type: "select", options: ["Nunca fumou", "Ex-fumante", "Fumante"] },
    { label: "Bebida alcoólica", type: "select", options: ["Não", "Socialmente", "Frequente"] },
    { label: "Atividade física", type: "select", options: ["Sedentário", "1 a 2 vezes por semana", "3 vezes ou mais"] },
    { label: "Histórico ocupacional", type: "section" },
    { label: "Empregos anteriores e funções", type: "textarea" },
    { label: "Já teve acidente de trabalho?", type: "yesno" },
    { label: "Exposição anterior a ruído, poeira ou produtos químicos", type: "text" },
    { label: "Exame físico", type: "section" },
    { label: "Estado geral", type: "select", options: ["Bom", "Regular", "Ruim"] },
    { label: "Pele e mucosas", type: "text" },
    { label: "Aparelho cardiovascular", type: "text" },
    { label: "Aparelho respiratório", type: "text" },
    { label: "Coluna e membros", type: "text" },
    { label: "Exame neurológico", type: "text" },
    { label: "Observações do médico", type: "textarea" },
  ],
};

/** Mesma regra do servidor: até 25 dB em todas as frequências é normal. */
export function audiometryResult(m: Audiometry): "normal" | "alterado" | null {
  const all = [...Object.values(m.right ?? {}), ...Object.values(m.left ?? {})];
  if (!all.length) return null;
  return Math.max(...all) > 25 ? "alterado" : "normal";
}
/** Média tritonal (500, 1000 e 2000 Hz) de uma orelha. */
export function pta(ear: Record<string, number>): number | null {
  const v = [ear["500"], ear["1000"], ear["2000"]].filter((x) => typeof x === "number");
  return v.length === 3 ? Math.round(v.reduce((a, b) => a + b, 0) / 3) : null;
}
export const bmiLabel = (b?: number) => (b == null ? "" : b < 18.5 ? "abaixo do peso" : b < 25 ? "peso adequado" : b < 30 ? "sobrepeso" : "obesidade");
export const kindOfExam = (name: string): Measurements["type"] | null => {
  const n = name.toLowerCase();
  return n.includes("audiometr") ? "audiometria" : n.includes("acuidade") ? "acuidade" : n.includes("espirometr") ? "espirometria" : null;
};
/** Nome no painel de chamada: primeiro nome e a inicial do último (sem expor o nome completo na TV). */
export const panelName = (name: string) => { const p = name.trim().split(/\s+/); return p.length > 1 ? `${p[0]} ${p[p.length - 1][0]}.` : p[0] ?? ""; };

const esc = (v: unknown) => String(v ?? "").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);

/** Guia de encaminhamento: os exames que o funcionário vai fazer, pelo PCMSO, para levar ao laboratório. */
export function printGuide(w: Window, g: {
  brand: { name: string; logo_url: string | null }; company: { name: string; doc_type: string; document: string } | null;
  employee: { name: string; cpf: string; birth_date: string | null; role: string | null; sector: string | null };
  kind: AsoKind; exams: { name: string; kind: string }[]; place?: string | null; when?: string | null;
}) {
  const cpf = g.employee.cpf.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
  w.document.write(`<!doctype html><html><head><title>Guia de encaminhamento - ${esc(g.employee.name)}</title><style>
    @page{size:A4;margin:14mm}body{font-family:Arial,sans-serif;color:#111;font-size:12px;line-height:1.45}
    header{display:flex;align-items:center;gap:16px;border-bottom:2px solid #222;padding-bottom:8px}header img{max-height:50px;max-width:180px}
    h1{font-size:17px;margin:0}h3{font-size:13px;margin:14px 0 4px;background:#f0f0f0;padding:3px 6px}
    table{width:100%;border-collapse:collapse}th,td{border:1px solid #bbb;padding:5px 6px;text-align:left}th{background:#f7f7f7;width:22%}
    .box{display:inline-block;width:12px;height:12px;border:1px solid #111;margin-right:6px;vertical-align:middle}
    .sign{display:flex;gap:40px;margin-top:56px}.sign div{flex:1;border-top:1px solid #111;text-align:center;padding-top:4px}
  </style></head><body>
    <header>${g.brand.logo_url ? `<img src="${esc(g.brand.logo_url)}" alt="">` : ""}<div><h1>Guia de encaminhamento para exames</h1><div>${esc(g.brand.name)}</div></div></header>
    <h3>Empresa</h3><table><tr><th>Razão social</th><td>${esc(g.company?.name)}</td></tr><tr><th>Documento</th><td>${esc(g.company ? formatDoc(g.company.document, g.company.doc_type as DocType) : "")}</td></tr></table>
    <h3>Funcionário</h3><table><tr><th>Nome</th><td>${esc(g.employee.name)}</td></tr><tr><th>CPF</th><td>${esc(cpf)}</td></tr>
      ${g.employee.birth_date ? `<tr><th>Nascimento</th><td>${esc(fmtDate(g.employee.birth_date))}</td></tr>` : ""}
      <tr><th>Cargo / setor</th><td>${esc([g.employee.role, g.employee.sector].filter(Boolean).join(" / "))}</td></tr>
      <tr><th>Tipo de exame</th><td>${esc(ASO_KINDS[g.kind])}</td></tr>
      ${g.when ? `<tr><th>Data</th><td>${esc(g.when)}</td></tr>` : ""}${g.place ? `<tr><th>Local</th><td>${esc(g.place)}</td></tr>` : ""}</table>
    <h3>Exames solicitados (PCMSO)</h3>
    <table><tr><th style="width:auto">Exame</th><th>Feito</th></tr>
      ${g.exams.map((e) => `<tr><td>${esc(e.name)}</td><td><span class="box"></span></td></tr>`).join("") || `<tr><td colspan="2">Somente o exame clínico.</td></tr>`}</table>
    <p>Leve um documento com foto. Para exames de sangue, siga a orientação de jejum do laboratório.</p>
    <div class="sign"><div>Responsável pelo encaminhamento</div><div>Laboratório / clínica: carimbo e data</div></div>
    <script>window.onload=()=>setTimeout(()=>window.print(),300)</script>
  </body></html>`);
  w.document.close();
}

/** Vacinação. */
export interface SstVaccine { id: string; tenant_id: string; name: string; doses: number; intervals: number[] | null; booster_months: number | null; is_active: boolean }
export interface SstEmployeeVaccine { id: string; company_id: string; employee_id: string; vaccine_id: string; dose: number; applied_on: string; lot: string | null; place: string | null; next_due: string | null; notes: string | null }

/** Vacinas comuns para trabalhadores (calendário do adulto e NR-32); a clínica ajusta no catálogo. */
export const COMMON_VACCINES: Omit<SstVaccine, "id" | "tenant_id" | "is_active">[] = [
  { name: "Hepatite B", doses: 3, intervals: [30, 150], booster_months: null },
  { name: "Difteria e tétano (dT)", doses: 3, intervals: [60, 60], booster_months: 120 },
  { name: "Tríplice viral (sarampo, caxumba e rubéola)", doses: 2, intervals: [30], booster_months: null },
  { name: "Febre amarela", doses: 1, intervals: [], booster_months: null },
  { name: "Influenza (gripe)", doses: 1, intervals: [], booster_months: 12 },
  { name: "COVID-19", doses: 1, intervals: [], booster_months: 12 },
  { name: "Hepatite A", doses: 2, intervals: [180], booster_months: null },
];

/** Texto curto do esquema: "3 doses (0, 30 e 180 dias) · reforço a cada 10 anos". */
export function vaccineScheme(v: Pick<SstVaccine, "doses" | "intervals" | "booster_months">): string {
  let acc = 0;
  const days = [0, ...(v.intervals ?? []).map((d) => (acc += d))];
  const doses = v.doses === 1 ? "dose única" : `${v.doses} doses (${days.slice(0, v.doses).join(", ").replace(/, (\d+)$/, " e $1")} dias)`;
  const b = v.booster_months ? ` · reforço a cada ${v.booster_months % 12 === 0 ? `${v.booster_months / 12} ano${v.booster_months > 12 ? "s" : ""}` : `${v.booster_months} meses`}` : "";
  return doses + b;
}
