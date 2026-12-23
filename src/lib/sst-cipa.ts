/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Segurança do Trabalho › CIPA, brigada e ordens de serviço (fase 6b): tipos, rótulos, texto-base da
 * ordem de serviço da NR-1 e impressões (apuração, ata de reunião, ordem de serviço com ciência).
 */
import { fmtDate } from "@/lib/sst";
import { esc, fmtCpf, fmtWhen, foot, head, type Brand } from "@/lib/sst-leaves";

export type TermStatus = "planning" | "election" | "active" | "closed";
export interface CipaTerm {
  id: string; company_id: string; title: string; starts_on: string | null; ends_on: string | null; seats: number; alternates: number; status: TermStatus;
  election_starts_at: string | null; election_ends_at: string | null; tallied_at: string | null; notes: string | null;
}
export interface CipaCandidate { id: string; term_id: string; company_id: string; employee_id: string; number: number | null; votes: number | null; result: "elected" | "alternate" | null }
export interface CipaVoter { id: string; term_id: string; employee_id: string; token: string; voted_at: string | null; message_id: string | null }
export type MemberRole = "presidente" | "vice" | "secretario" | "titular" | "suplente";
export interface CipaMember { id: string; term_id: string; company_id: string; employee_id: string; side: "employer" | "employees"; role: MemberRole }
export interface CipaMeeting { id: string; term_id: string; company_id: string; kind: "ordinaria" | "extraordinaria"; scheduled_at: string; place: string | null; agenda: string | null; minutes: string | null; status: "planned" | "done" | "canceled" }
export type BrigadeRole = "lider" | "brigadista" | "socorrista";
export interface BrigadeMember { id: string; company_id: string; employee_id: string; role: BrigadeRole; shift: string | null; active: boolean }
export interface WorkOrder { id: string; company_id: string; role_id: string | null; title: string; content: string | null; status: "draft" | "issued" | "canceled"; issued_at: string | null }
export interface WorkOrderSign { id: string; order_id: string; company_id: string; employee_id: string; signature_url: string | null; signed_at: string | null }

export const TERM_STATUS: Record<TermStatus, string> = { planning: "Inscrições", election: "Votação aberta", active: "Em mandato", closed: "Encerrado" };
export const MEMBER_ROLES: Record<MemberRole, string> = { presidente: "Presidente", vice: "Vice-presidente", secretario: "Secretário", titular: "Titular", suplente: "Suplente" };
export const SIDES = { employer: "Indicado pela empresa", employees: "Eleito pelos empregados" } as const;
export const BRIGADE_ROLES: Record<BrigadeRole, string> = { lider: "Líder", brigadista: "Brigadista", socorrista: "Socorrista" };
export const WO_STATUS = { draft: "Rascunho", issued: "Emitida", canceled: "Cancelada" } as const;

type Risk = { hazard: string; source: string | null; damage: string | null; controls: string | null };

/** Texto-base da ordem de serviço (NR-1, 1.4.1 c): riscos do cargo, medidas, EPI e procedimentos. */
export function workOrderText(o: { company: string; role: string | null; risks: Risk[]; ppe: string[] }) {
  const risks = o.risks.length ? o.risks.map((r) => `- ${r.hazard}${r.source ? ` (fonte: ${r.source})` : ""}${r.damage ? `. Possíveis danos: ${r.damage}` : ""}${r.controls ? `. Controle: ${r.controls}` : ""}`).join("\n") : "- Riscos conforme o inventário de riscos do PGR.";
  return `Empresa: ${o.company}
Cargo: ${o.role ?? "Todos os cargos"}

1. Riscos da atividade
${risks}

2. Medidas de prevenção
- Seguir os procedimentos de trabalho, a sinalização e as orientações do SESMT e da CIPA.
- Manter a área de trabalho limpa e organizada e não remover proteções de máquinas.
- Comunicar ao superior qualquer condição de risco, quase acidente ou defeito em equipamento.

3. Equipamentos de proteção individual obrigatórios
${o.ppe.length ? o.ppe.map((p) => `- ${p}`).join("\n") : "- Conforme a ficha de EPI do funcionário."}

4. Em caso de acidente
- Interromper a atividade, avisar o superior imediato e procurar atendimento.
- Todo acidente, mesmo sem afastamento, deve ser comunicado para a emissão da CAT.

5. Proibições
- Executar atividade para a qual não foi treinado ou autorizado.
- Trabalhar sem os EPIs indicados ou sob efeito de álcool ou drogas.

O descumprimento desta ordem de serviço constitui ato faltoso (art. 158 da CLT).`;
}

/** Ata da apuração: votos por candidato, eleitos e suplentes, participação. */
export function printTally(w: Window, term: CipaTerm, company: string, rows: { name: string; number: number | null; votes: number; result: string | null }[], stats: { voters: number; voted: number; blank: number }, brand: Brand) {
  const body = rows.map((r) => `<tr><td>${esc(r.number ?? "")}</td><td>${esc(r.name)}</td><td style="text-align:right">${esc(r.votes)}</td><td>${r.result === "elected" ? "Eleito (titular)" : r.result === "alternate" ? "Suplente" : ""}</td></tr>`).join("");
  w.document.write(`${head("Ata de apuração da eleição da CIPA", brand)}
    <table class="k" style="margin-top:10px"><tr><th>Empresa</th><td>${esc(company)}</td></tr><tr><th>Mandato</th><td>${esc(term.title)}${term.starts_on ? ` (${esc(fmtDate(term.starts_on))} a ${esc(fmtDate(term.ends_on))})` : ""}</td></tr>
    <tr><th>Votação</th><td>${term.election_starts_at ? esc(fmtWhen(term.election_starts_at)) : ""} a ${term.election_ends_at ? esc(fmtWhen(term.election_ends_at)) : ""}, online, com voto secreto</td></tr>
    <tr><th>Participação</th><td>${stats.voted} de ${stats.voters} empregados votaram (${stats.voters ? Math.round((stats.voted / stats.voters) * 100) : 0}%); ${stats.blank} voto(s) em branco</td></tr></table>
    <h3>Resultado</h3><table><tr><th style="width:50px">Nº</th><th>Candidato</th><th style="width:80px">Votos</th><th>Situação</th></tr>${body}</table>
    <p style="margin-top:12px">Em caso de empate, foi eleito o candidato com mais tempo de serviço na empresa (NR-5).</p>
    <div class="sign"><div>Presidente da comissão eleitoral</div><div>Secretário</div></div>${foot}`);
  w.document.close();
}

/** Ata de reunião com a lista de membros para assinatura. */
export function printMinutes(w: Window, term: CipaTerm, company: string, m: CipaMeeting, members: { name: string; role: string }[], brand: Brand) {
  w.document.write(`${head(`Ata de reunião ${m.kind === "extraordinaria" ? "extraordinária" : "ordinária"} da CIPA`, brand)}
    <table class="k" style="margin-top:10px"><tr><th>Empresa</th><td>${esc(company)}</td></tr><tr><th>Mandato</th><td>${esc(term.title)}</td></tr>
    <tr><th>Data</th><td>${esc(fmtWhen(m.scheduled_at))}</td></tr>${m.place ? `<tr><th>Local</th><td>${esc(m.place)}</td></tr>` : ""}</table>
    ${m.agenda ? `<h3>Pauta</h3><p>${esc(m.agenda).replace(/\n/g, "<br>")}</p>` : ""}
    <h3>Registro da reunião</h3><p>${esc(m.minutes ?? "").replace(/\n/g, "<br>") || "&nbsp;"}</p>
    <h3>Presentes</h3><table><tr><th>Membro</th><th>Função</th><th style="width:200px">Assinatura</th></tr>${members.map((x) => `<tr><td>${esc(x.name)}</td><td>${esc(x.role)}</td><td style="height:30px"></td></tr>`).join("")}</table>${foot}`);
  w.document.close();
}

/** Ordem de serviço com a ciência (assinatura) de cada funcionário. */
export function printWorkOrder(w: Window, o: WorkOrder, company: string, role: string | null, signs: { name: string; cpf: string | null; sign: WorkOrderSign | undefined }[], brand: Brand) {
  w.document.write(`${head(`Ordem de serviço de segurança: ${o.title}`, brand)}
    <table class="k" style="margin-top:10px"><tr><th>Empresa</th><td>${esc(company)}</td></tr><tr><th>Cargo</th><td>${esc(role ?? "Todos os cargos")}</td></tr>
    <tr><th>Emitida em</th><td>${o.issued_at ? esc(fmtWhen(o.issued_at)) : "Rascunho"}</td></tr></table>
    <div style="white-space:pre-wrap;margin-top:12px">${esc(o.content ?? "")}</div>
    <h3>Ciência dos empregados</h3><p>Declaro que recebi, li e entendi esta ordem de serviço (NR-1, item 1.4.1, alínea c).</p>
    <table><tr><th>Nome</th><th>CPF</th><th style="width:200px">Assinatura</th></tr>${signs.map((s) => `<tr><td>${esc(s.name)}</td><td>${esc(fmtCpf(s.cpf))}</td>
      <td style="height:36px;text-align:center">${s.sign?.signature_url ? `<img src="${esc(s.sign.signature_url)}" style="max-height:34px;max-width:160px"><br><small>${esc(s.sign.signed_at ? fmtWhen(s.sign.signed_at) : "")}</small>` : ""}</td></tr>`).join("")}</table>${foot}`);
  w.document.close();
}
