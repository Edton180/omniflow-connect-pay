/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Segurança do Trabalho › EPI e EPC: tipos, rótulos, alertas, ficha de EPI (NR-6), etiquetas com
 * QR Code e a leitura da base pública de Certificados de Aprovação.
 */
import QRCode from "qrcode";
import { format } from "date-fns";
import { fmtDate } from "@/lib/sst";
import { esc, fmtCpf, fmtWhen, foot, head, todayIso, type Brand } from "@/lib/sst-leaves";

export type PpeCategory = "cabeca" | "olhos_face" | "auditiva" | "respiratoria" | "tronco" | "membros_superiores" | "membros_inferiores" | "corpo_inteiro" | "quedas";
export const PPE_CATEGORIES: Record<PpeCategory, string> = {
  cabeca: "Cabeça", olhos_face: "Olhos e face", auditiva: "Auditiva", respiratoria: "Respiratória", tronco: "Tronco",
  membros_superiores: "Membros superiores", membros_inferiores: "Membros inferiores", corpo_inteiro: "Corpo inteiro", quedas: "Contra quedas",
};
export type DeliveryReason = "entrega" | "troca" | "perda" | "dano" | "rodizio";
export const DELIVERY_REASONS: Record<DeliveryReason, string> = { entrega: "Primeira entrega", troca: "Troca periódica", perda: "Perda", dano: "Dano", rodizio: "Rodízio (uso compartilhado)" };
export type ReturnReason = "troca" | "desligamento" | "rodizio" | "dano" | "outros";
export const RETURN_REASONS: Record<ReturnReason, string> = { troca: "Troca", desligamento: "Desligamento", rodizio: "Fim do rodízio", dano: "Dano", outros: "Outros" };

export interface SstPpe {
  id: string; tenant_id: string; name: string; category: PpeCategory | null; ca_number: string | null; ca_expires_on: string | null; ca_status: string | null;
  ca_checked_at: string | null; manufacturer: string | null; product_id: string | null; replace_days: number | null; shared: boolean; active: boolean; notes: string | null;
}
export interface SstPpeDelivery {
  id: string; tenant_id: string; company_id: string; employee_id: string; ppe_id: string; quantity: number; reason: DeliveryReason; delivered_at: string;
  ca_number: string | null; ca_expires_on: string | null; next_change_on: string | null; signature_url: string | null; photo_url: string | null; geo: string | null;
  signed_at: string | null; returned_at: string | null; return_reason: ReturnReason | null; returned_to_stock: boolean; stock_moved: boolean; notes: string | null;
}
export interface SstEpc {
  id: string; tenant_id: string; company_id: string; sector_id: string | null; name: string; location: string | null; every_days: number | null;
  last_done_on: string | null; next_due_on: string | null; task_id: string | null; active: boolean; notes: string | null;
}

const addDays = (d: string, n: number) => { const x = new Date(d.slice(0, 10) + "T00:00:00"); x.setDate(x.getDate() + n); return format(x, "yyyy-MM-dd"); };

/** Situação do CA: vencido, vence em até 30 dias, válido ou sem data. */
export function caState(p: Pick<SstPpe, "ca_number" | "ca_expires_on">, today = todayIso()): "none" | "expired" | "soon" | "ok" {
  if (!p.ca_expires_on) return "none";
  const d = p.ca_expires_on.slice(0, 10);
  if (d < today) return "expired";
  return d <= addDays(today, 30) ? "soon" : "ok";
}
/** Entrega em uso com troca vencida ou nos próximos 7 dias. */
export const changeDue = (d: SstPpeDelivery, today = todayIso()) => !d.returned_at && !!d.next_change_on && d.next_change_on.slice(0, 10) <= addDays(today, 7);

/** Ficha de EPI do funcionário (NR-6, item 6.6.1 "h"): entregas com CA, datas, devolução e assinatura. */
export function printFicha(w: Window, e: { name: string; cpf: string | null; registration: string | null; role?: string | null }, company: string,
  rows: { d: SstPpeDelivery; ppe: SstPpe | undefined }[], brand: Brand) {
  const body = rows.map(({ d, ppe }) => `<tr><td>${esc(fmtWhen(d.delivered_at))}</td><td>${esc(ppe?.name)}</td><td>${esc(d.ca_number)}</td><td>${esc(d.quantity)}</td>
    <td>${esc(DELIVERY_REASONS[d.reason])}</td><td>${d.returned_at ? `${esc(fmtWhen(d.returned_at))}${d.return_reason ? `<br><small>${esc(RETURN_REASONS[d.return_reason])}</small>` : ""}` : ""}</td>
    <td style="text-align:center">${d.signature_url ? `<img src="${esc(d.signature_url)}" style="max-height:40px;max-width:150px"><br><small>${esc(d.signed_at ? fmtWhen(d.signed_at) : "")}${d.geo ? ` · ${esc(d.geo)}` : ""}</small>` : ""}</td>
    <td style="text-align:center">${d.photo_url ? `<img src="${esc(d.photo_url)}" style="max-height:48px;max-width:48px;object-fit:cover">` : ""}</td></tr>`).join("");
  w.document.write(`${head("Ficha de controle de EPI", brand)}
    <table class="k" style="margin-top:10px"><tr><th>Funcionário</th><td>${esc(e.name)}</td></tr><tr><th>CPF</th><td>${esc(fmtCpf(e.cpf))}</td></tr>
    ${e.registration ? `<tr><th>Matrícula</th><td>${esc(e.registration)}</td></tr>` : ""}${e.role ? `<tr><th>Cargo</th><td>${esc(e.role)}</td></tr>` : ""}<tr><th>Empresa</th><td>${esc(company)}</td></tr></table>
    <h3>Equipamentos entregues</h3>
    <table><tr><th>Entrega</th><th>EPI</th><th>CA</th><th>Qtd.</th><th>Motivo</th><th>Devolução</th><th>Assinatura</th><th>Foto</th></tr>${body || `<tr><td colspan="8">Nenhuma entrega.</td></tr>`}</table>
    <p style="margin-top:14px">Declaro ter recebido os equipamentos de proteção individual acima, gratuitamente, em perfeito estado, e o treinamento sobre o uso correto, a guarda e a conservação. Comprometo-me a usá-los apenas para a finalidade a que se destinam, a comunicar qualquer alteração que os torne impróprios e a devolvê-los quando solicitado, ciente de que a recusa injustificada ao uso constitui ato faltoso (NR-6 e art. 158 da CLT).</p>
    <div class="sign"><div>${esc(e.name)}<br><small>Funcionário</small></div><div>Responsável pela entrega</div></div>
    <p style="font-size:10px;color:#555;margin-top:18px">Emitida em ${esc(fmtDate(todayIso()))}.</p>${foot}`);
  w.document.close();
}

/** Etiquetas com QR Code: o QR abre a entrega daquele EPI no celular de quem entrega. */
export async function printLabels(w: Window, items: SstPpe[], origin: string, brand: Brand) {
  const labels = await Promise.all(items.map(async (p) => {
    const qr = await QRCode.toDataURL(`${origin}/sst/epi?entregar=${p.id}`, { margin: 1, width: 220 });
    return `<div class="lab"><img src="${qr}"><div><b>${esc(p.name)}</b><br>${p.ca_number ? `CA ${esc(p.ca_number)}` : ""}${p.ca_expires_on ? `<br><small>Validade do CA: ${esc(fmtDate(p.ca_expires_on))}</small>` : ""}</div></div>`;
  }));
  w.document.write(`${head("Etiquetas de EPI", brand)}<style>.grid{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin-top:12px}.lab{display:flex;gap:10px;align-items:center;border:1px dashed #999;padding:8px;break-inside:avoid}.lab img{width:110px;height:110px}</style>
    <div class="grid">${labels.join("")}</div>${foot}`);
  w.document.close();
}

/**
 * Lê o arquivo de texto da base pública de CA (separado por "|", com cabeçalho) e devolve, para os CAs
 * pedidos, validade, situação e fabricante. Linhas repetidas: fica a validade mais longa.
 */
export function parseCaepi(text: string, wanted: Set<string>) {
  const out = new Map<string, { expires: string | null; status: string | null; manufacturer: string | null }>();
  const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  let idx: { ca: number; exp: number; status: number; maker: number } | null = null;
  for (const raw of text.split(/\r?\n/)) {
    if (!raw.trim()) continue;
    const cols = raw.split("|");
    if (!idx) {
      const h = cols.map(norm);
      const find = (n: string) => h.findIndex((c) => c.includes(n));
      idx = { ca: Math.max(0, find("REGISTRO CA")), exp: find("VALIDADE"), status: find("SITUACAO"), maker: find("RAZAO SOCIAL") };
      continue;
    }
    const ca = (cols[idx.ca] ?? "").replace(/\D/g, "").replace(/^0+/, "");
    if (!ca || !wanted.has(ca)) continue;
    const v = (cols[idx.exp] ?? "").trim();
    const m = v.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
    const exp = m ? `${m[3]}-${m[2]}-${m[1]}` : /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null;
    const prev = out.get(ca);
    if (prev?.expires && (!exp || exp <= prev.expires)) continue;
    out.set(ca, { expires: exp, status: (cols[idx.status] ?? "").trim().slice(0, 30) || null, manufacturer: (cols[idx.maker] ?? "").trim().slice(0, 160) || null });
  }
  return out;
}
