/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Segurança do Trabalho › Treinamentos (fase 6a): tipos, situação dos cursos exigidos por funcionário,
 * lista de presença e certificado com QR Code de conferência.
 */
import QRCode from "qrcode";
import { fmtDate } from "@/lib/sst";
import { esc, fmtCpf, fmtWhen, foot, head, todayIso, type Brand } from "@/lib/sst-leaves";

export interface SstCourse { id: string; name: string; nr: string | null; hours: number | null; validity_months: number | null; content: string | null; active: boolean }
export interface SstCourseRequirement { id: string; course_id: string; company_id: string; role_id: string | null }
export type TrainingStatus = "planned" | "done" | "canceled";
export interface SstTraining {
  id: string; kind: "training" | "event"; modality?: Modality; course_id: string | null; company_id: string | null; title: string | null; starts_at: string; ends_at: string | null;
  place: string | null; instructor_id: string | null; instructor_name: string | null; seats: number | null; price: number | null; cost: number | null;
  status: TrainingStatus; remind: boolean; billed: boolean; billed_at: string | null; notes: string | null;
}
export type ParticipantStatus = "enrolled" | "present" | "absent";
export interface SstParticipant {
  id: string; training_id: string; employee_id: string; company_id: string; status: ParticipantStatus; score: number | null; passed: boolean;
  signature_url: string | null; signed_at: string | null; cert_code: string | null; cert_issued_at: string | null; valid_until: string | null; reminder_id: string | null;
}
export type Modality = "presencial" | "semipresencial" | "ead";
export const MODALITY: Record<Modality, string> = { presencial: "Presencial", semipresencial: "Semipresencial", ead: "A distância (EAD)" };

/** NR-35 só presencial desde 16/07/2026 (Portaria MTE nº 1.259/2026); iniciais a distância ou semipresenciais são refeitos até 16/07/2027. */
export const NR35_PRESENTIAL_FROM = "2026-07-16";
export const NR35_REGULARIZE_UNTIL = "2027-07-16";
/** Nova redação da NR-10 (Portaria MTE nº 737/2026), em vigor em 01/06/2027: a parte prática é presencial. */
export const NR10_NEW_FROM = "2027-06-01";
const nrNumber = (nr: string | null | undefined) => (nr ?? "").replace(/\D/g, "");

/** A mesma regra do servidor: devolve o aviso quando a norma do curso não aceita a modalidade naquela data. */
export function modalityProblem(nr: string | null | undefined, modality: Modality, startIso: string | null | undefined): string | null {
  const day = (startIso ?? "").slice(0, 10);
  if (!day) return null;
  if (nrNumber(nr) === "35" && modality !== "presencial" && day >= NR35_PRESENTIAL_FROM) return "A NR-35 exige treinamento presencial desde 16/07/2026 (Portaria MTE nº 1.259/2026).";
  if (nrNumber(nr) === "10" && modality === "ead" && day >= NR10_NEW_FROM) return "Pela nova NR-10 (a partir de 01/06/2027) a parte prática é presencial: use presencial ou semipresencial.";
  return null;
}

/**
 * Certificados de NR-35 ainda válidos que vieram de turma a distância ou semipresencial: pela Portaria MTE
 * nº 1.259/2026 o treinamento precisa ser refeito (ou completado) presencialmente até 16/07/2027.
 */
export function nr35ToRegularize(trainings: SstTraining[], parts: SstParticipant[], courses: SstCourse[], today: string) {
  const nr35 = new Set(courses.filter((c) => nrNumber(c.nr) === "35").map((c) => c.id));
  const remote = new Map(trainings.filter((t) => t.course_id && nr35.has(t.course_id) && (t.modality ?? "presencial") !== "presencial").map((t) => [t.id, t]));
  const presential = new Set(parts.filter((p) => p.cert_code && trainings.some((t) => t.id === p.training_id && t.course_id && nr35.has(t.course_id) && (t.modality ?? "presencial") === "presencial")).map((p) => p.employee_id));
  return parts.filter((p) => p.cert_code && remote.has(p.training_id) && !presential.has(p.employee_id) && (!p.valid_until || p.valid_until.slice(0, 10) >= today))
    .map((p) => ({ participant: p, training: remote.get(p.training_id)! }));
}

/**
 * Cursos com carga horária e reciclagem fixadas na própria NR, para cadastrar com um clique. Os da nova NR-10
 * (Portaria MTE nº 737/2026) valem a partir de 01/06/2027.
 */
export const STANDARD_COURSES: { nr: string; name: string; hours: number; validity_months: number; content: string }[] = [
  { nr: "NR-35", name: "Trabalho em altura (inicial)", hours: 8, validity_months: 24, content: "Normas e regulamentos aplicáveis ao trabalho em altura\nAnálise de risco e condições impeditivas\nRiscos potenciais e medidas de prevenção e controle\nSistemas, equipamentos e procedimentos de proteção coletiva\nEquipamentos de proteção individual: seleção, inspeção, conservação e limitação de uso\nAcidentes típicos em trabalhos em altura\nCondutas em emergências, noções de resgate e primeiros socorros\nTreinamento presencial (Portaria MTE nº 1.259/2026)" },
  { nr: "NR-35", name: "Trabalho em altura (periódico)", hours: 8, validity_months: 24, content: "Reciclagem bienal de trabalho em altura\nTreinamento presencial (Portaria MTE nº 1.259/2026)" },
  { nr: "NR-10", name: "Segurança em instalações e serviços em eletricidade (básico)", hours: 40, validity_months: 24, content: "Introdução à segurança com eletricidade\nRiscos em instalações e serviços com eletricidade\nTécnicas de análise de risco\nMedidas de controle do risco elétrico\nEquipamentos de proteção coletiva e individual\nRotinas de trabalho e procedimentos\nProteção e combate a incêndios\nAcidentes de origem elétrica\nPrimeiros socorros" },
  { nr: "NR-10", name: "Complementar do sistema elétrico de potência (SEP)", hours: 40, validity_months: 24, content: "Organização do sistema elétrico de potência\nOrganização do trabalho e análise de risco\nTécnicas de trabalho sob tensão\nEquipamentos e ferramentas de trabalho\nSistemas de proteção coletiva e individual\nPosturas e vestuários de trabalho\nAcidentes típicos, resgate e primeiros socorros" },
  { nr: "NR-10", name: "Complementar de média e alta tensão (SEC), nova NR-10", hours: 16, validity_months: 24, content: "Treinamento complementar da nova redação da NR-10 (Portaria MTE nº 737/2026), a partir de 01/06/2027\nParte prática presencial" },
  { nr: "NR-10", name: "Complementar de área classificada, nova NR-10", hours: 16, validity_months: 24, content: "Treinamento complementar da nova redação da NR-10 (Portaria MTE nº 737/2026), a partir de 01/06/2027\nParte prática presencial" },
  { nr: "NR-10", name: "Segurança em eletricidade (periódico)", hours: 16, validity_months: 24, content: "Reciclagem a cada dois anos, com no mínimo 16 horas pela nova NR-10 (a partir de 01/06/2027)\nTambém exigida no retorno após mais de 90 dias afastado, em mudança de instalações, métodos ou procedimentos e após acidente grave ou fatal" },
];

export const TRAINING_STATUS: Record<TrainingStatus, string> = { planned: "Prevista", done: "Concluída", canceled: "Cancelada" };
export const PARTICIPANT_STATUS: Record<ParticipantStatus, string> = { enrolled: "Inscrito", present: "Presente", absent: "Faltou" };

export const trainingTitle = (t: Pick<SstTraining, "kind" | "title" | "course_id">, courses: SstCourse[]) => {
  if (t.kind === "event") return t.title ?? "Evento";
  const c = courses.find((x) => x.id === t.course_id);
  return c ? `${c.name}${c.nr && !c.name.includes(c.nr) ? ` (${c.nr})` : ""}` : "Treinamento";
};

const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

export type Compliance = "ok" | "soon" | "expired" | "missing";
export const COMPLIANCE: Record<Compliance, string> = { ok: "Em dia", soon: "Vence em até 60 dias", expired: "Vencido", missing: "Sem treinamento" };

/**
 * Cursos exigidos de cada funcionário ativo (exigência da empresa para todos ou para o cargo dele) e a
 * situação pelo certificado mais recente daquele curso.
 */
export function compliance(
  emps: { id: string; company_id: string; role_id: string | null; status: string }[],
  reqs: SstCourseRequirement[], trainings: SstTraining[], parts: SstParticipant[], today = todayIso(),
) {
  const courseOf = new Map(trainings.map((t) => [t.id, t.course_id]));
  const best = new Map<string, SstParticipant>(); // employee|course -> certificado mais longo
  for (const p of parts) {
    const course = courseOf.get(p.training_id);
    if (!p.cert_code || !course) continue;
    const k = `${p.employee_id}|${course}`;
    const cur = best.get(k);
    if (!cur || (cur.valid_until && (!p.valid_until || p.valid_until > cur.valid_until))) best.set(k, p);
  }
  const out: { employee_id: string; course_id: string; state: Compliance; valid_until: string | null }[] = [];
  for (const e of emps) {
    if (e.status === "dismissed") continue;
    const courses = new Set(reqs.filter((r) => r.company_id === e.company_id && (!r.role_id || r.role_id === e.role_id)).map((r) => r.course_id));
    for (const course_id of courses) {
      const p = best.get(`${e.id}|${course_id}`);
      const until = p?.valid_until?.slice(0, 10) ?? null;
      const state: Compliance = !p ? "missing" : !until ? "ok" : until < today ? "expired" : until <= addDays(today, 60) ? "soon" : "ok";
      out.push({ employee_id: e.id, course_id, state, valid_until: until });
    }
  }
  return out;
}

type Person = { name: string; cpf: string | null; company: string };

/** Lista de presença com as assinaturas colhidas na tela (ou em branco, para assinar no papel). */
export function printAttendance(w: Window, title: string, t: SstTraining, rows: { p: SstParticipant; e: Person }[], brand: Brand) {
  const body = rows.map(({ p, e }, i) => `<tr><td>${i + 1}</td><td>${esc(e.name)}</td><td>${esc(fmtCpf(e.cpf))}</td><td>${esc(e.company)}</td>
    <td style="text-align:center;height:38px">${p.signature_url ? `<img src="${esc(p.signature_url)}" style="max-height:36px;max-width:160px"><br><small>${esc(p.signed_at ? fmtWhen(p.signed_at) : "")}</small>` : p.status === "absent" ? "Faltou" : ""}</td></tr>`).join("");
  w.document.write(`${head("Lista de presença", brand)}
    <table class="k" style="margin-top:10px"><tr><th>${t.kind === "event" ? "Evento" : "Treinamento"}</th><td>${esc(title)}</td></tr>
    <tr><th>Data</th><td>${esc(fmtWhen(t.starts_at))}${t.ends_at ? ` a ${esc(fmtWhen(t.ends_at))}` : ""}</td></tr>
    ${t.place ? `<tr><th>Local</th><td>${esc(t.place)}</td></tr>` : ""}${t.instructor_name ? `<tr><th>Instrutor</th><td>${esc(t.instructor_name)}</td></tr>` : ""}</table>
    <h3>Participantes</h3>
    <table><tr><th style="width:24px">#</th><th>Nome</th><th>CPF</th><th>Empresa</th><th style="width:180px">Assinatura</th></tr>${body || `<tr><td colspan="5">Nenhum inscrito.</td></tr>`}</table>
    <div class="sign"><div>${esc(t.instructor_name ?? "")}<br><small>Instrutor</small></div><div>Responsável técnico</div></div>${foot}`);
  w.document.close();
}

/** Certificados (um por página), com o conteúdo do curso e o QR Code que abre a conferência pública. */
export async function printCertificates(w: Window, title: string, t: SstTraining, course: SstCourse | undefined, rows: { p: SstParticipant; e: Person }[], origin: string, brand: Brand) {
  const pages = await Promise.all(rows.filter(({ p }) => p.cert_code).map(async ({ p, e }) => {
    const url = `${origin}/validar/${p.cert_code}`;
    const qr = await QRCode.toDataURL(url, { margin: 1, width: 200 });
    return `<section class="cert">
      ${brand.logo_url ? `<img class="logo" src="${esc(brand.logo_url)}" alt="">` : ""}
      <h1>Certificado</h1>
      <p class="lead">Certificamos que <b>${esc(e.name)}</b>${e.cpf ? `, CPF ${esc(fmtCpf(e.cpf))}` : ""}, da empresa ${esc(e.company)}, participou ${t.kind === "event" ? "do evento" : "do treinamento"}
      <b>${esc(title)}</b>${course?.hours ? `, com carga horária de ${esc(String(Number(course.hours)).replace(".", ","))} h` : ""}${t.kind === "training" ? `, na modalidade ${esc(MODALITY[t.modality ?? "presencial"].toLowerCase())}` : ""}, realizado em ${esc(fmtDate(t.starts_at.slice(0, 10)))}${t.place ? ` em ${esc(t.place)}` : ""}${p.score != null ? `, com aproveitamento de ${esc(String(Number(p.score)))}` : ""}.</p>
      ${p.valid_until ? `<p>Válido até <b>${esc(fmtDate(p.valid_until.slice(0, 10)))}</b>.</p>` : ""}
      ${course?.content ? `<div class="content"><b>Conteúdo programático</b><br>${esc(course.content).replace(/\n/g, "<br>")}</div>` : ""}
      <div class="sign"><div>${esc(t.instructor_name ?? "")}<br><small>Instrutor</small></div><div>${esc(brand.name)}<br><small>Responsável</small></div></div>
      <div class="check"><img src="${qr}"><div>Confira a autenticidade em<br><b>${esc(url)}</b><br>Código ${esc(p.cert_code)}</div></div>
    </section>`;
  }));
  w.document.write(`${head(`Certificados · ${title}`, brand)}<style>header{display:none}@page{size:A4 landscape;margin:12mm}
    .cert{page-break-after:always;border:3px double #444;padding:28px 40px;min-height:170mm;position:relative;text-align:center}.cert:last-child{page-break-after:auto}
    .cert h1{font-size:34px;letter-spacing:6px;text-transform:uppercase;margin:6px 0 18px}.cert .logo{max-height:60px;max-width:200px}
    .lead{font-size:16px;line-height:1.7}.content{text-align:left;font-size:11px;margin:12px auto;max-width:80%;border-top:1px solid #ccc;padding-top:6px}
    .check{position:absolute;right:24px;bottom:18px;display:flex;gap:8px;align-items:center;text-align:left;font-size:10px}.check img{width:84px;height:84px}
    .cert .sign{margin-top:48px;margin-right:220px}</style>
    ${pages.join("") || "<p>Nenhum certificado emitido nesta turma.</p>"}${foot}`);
  w.document.close();
}
