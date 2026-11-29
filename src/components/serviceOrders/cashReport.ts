/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Relatório de fechamento de caixa em bobina de 80 mm: vendas por forma de pagamento,
 * valor conferido e diferença de cada forma, sangrias, suprimentos e devoluções.
 */
import { format } from "date-fns";

export const PAYMENT_LABELS: Record<string, string> = {
  cash: "Dinheiro", pix_gateway: "Pix (gateway)", pix_manual: "Pix (manual)", credit_card: "Cartão de crédito",
  debit_card: "Cartão de débito", credit_installments: "Crédito parcelado", carne: "Carnê", boleto: "Boleto",
  transfer: "Transferência", internal_credit: "Crédito da loja", store_credit: "Crédito de devolução",
};

const esc = (v: unknown) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));
const brl = (v: unknown) => `R$ ${(Number(v) || 0).toFixed(2)}`;
const when = (v?: string | null) => (v ? format(new Date(v), "dd/MM/yyyy HH:mm") : "—");

/** Abre a janela de impressão com o relatório do caixa (summary vem da ação "summary" do PDV). */
export function printCashReport(summary: any, opts: { company?: string; store?: string; openedBy?: string; closedBy?: string }) {
  const reg = summary?.register || {};
  const byMethod: Record<string, number> = summary?.by_method || {};
  const counted: Record<string, number> = summary?.counted_by_method || {};
  // Carnê, boleto e créditos não são dinheiro recebido: aparecem à parte, sem conferência
  const NOT_COUNTED = ["carne", "boleto", "internal_credit", "store_credit"];
  const methods = Array.from(new Set(["cash", ...Object.keys(byMethod), ...Object.keys(counted)])).filter((m) => !NOT_COUNTED.includes(m));
  const other = Object.keys(byMethod).filter((m) => NOT_COUNTED.includes(m));
  const n2 = (v: unknown) => (Number(v) || 0).toFixed(2);
  const expectedOf = (m: string) => (m === "cash" ? Number(summary?.expected_cash) || 0 : Number(byMethod[m]) || 0);
  const rows = methods.map((m) => {
    const exp = expectedOf(m);
    const has = counted[m] !== undefined || (m === "cash" && reg.closing_balance != null);
    const got = counted[m] !== undefined ? Number(counted[m]) : m === "cash" && reg.closing_balance != null ? Number(reg.closing_balance) : null;
    return `<tr><td>${esc(m === "cash" ? "Dinheiro (gaveta)" : PAYMENT_LABELS[m] || m)}</td><td class="r">${n2(exp)}</td><td class="r">${has ? n2(got) : "—"}</td><td class="r">${has ? n2((got as number) - exp) : "—"}</td></tr>`;
  }).join("");
  const moves = (summary?.movements || []).map((mv: any) => {
    const label = mv.type === "withdrawal" ? "Sangria" : mv.type === "supplement" ? "Suprimento" : mv.type === "refund" ? "Devolução" : mv.type;
    return `<tr><td>${esc(label)}${mv.reason ? ` - ${esc(mv.reason)}` : ""}</td><td class="r">${mv.type === "supplement" ? "" : "-"}${brl(mv.amount)}</td></tr>`;
  }).join("");
  // Conferência do cartão pela maquininha (TEF), quando a loja usa uma
  const tef = summary?.tef;
  const tefBlock = tef
    ? `<div class="d"></div><p class="b">Cartão na maquininha</p><table><tbody>`
      + `<tr><td>Aprovado na maquininha (${tef.count})</td><td class="r">${brl(tef.sales)}</td></tr>`
      + `<tr><td>Lançado em cartão na venda</td><td class="r">${brl(tef.pdv_card_total)}</td></tr>`
      + (Number(tef.refunds) > 0 ? `<tr><td>Estornos na maquininha</td><td class="r">-${brl(tef.refunds)}</td></tr>` : "")
      + `<tr><td class="b">Diferença</td><td class="r b">${n2(tef.difference)}</td></tr>`
      + `</tbody></table>`
    : "";
  const sellers = (summary?.by_seller || []).map((s: any) => `<tr><td>${esc(s.name)} (${s.count})</td><td class="r">${brl(s.total)}</td></tr>`).join("");

  const win = window.open("", "", "width=420,height=800");
  if (!win) return false;
  win.document.write(`<html><head><title>Fechamento de caixa</title><style>
    @page{margin:0;size:80mm auto}*{box-sizing:border-box;margin:0;padding:0}
    body{font-family:'Courier New',monospace;font-size:11px;width:302px;padding:8px;color:#000;line-height:1.3}
    .c{text-align:center}.r{text-align:right}.d{border-top:1px dashed #000;margin:6px 0}.b{font-weight:bold}
    table{width:100%;border-collapse:collapse}td,th{font-size:10px;padding:1px 2px;vertical-align:top}th{text-align:left;border-bottom:1px solid #000}
    .t{font-size:13px;font-weight:bold}
  </style></head><body>
    <p class="c t">${esc(opts.company)}</p><p class="c">${esc(opts.store)}</p><div class="d"></div>
    <p class="c b">FECHAMENTO DE CAIXA</p><div class="d"></div>
    <p>Abertura: ${when(reg.opened_at)}${opts.openedBy ? ` por ${esc(opts.openedBy)}` : ""}</p>
    <p>Fechamento: ${when(reg.closed_at)}${opts.closedBy ? ` por ${esc(opts.closedBy)}` : ""}</p>
    <p>Situação: ${reg.status === "closed" ? "Fechado" : "Aberto"}</p><div class="d"></div>
    <p>Vendas: ${summary?.sales_count ?? 0} · Total ${brl(summary?.sales_total)}</p>
    ${Number(summary?.returns_count) > 0 ? `<p>Devoluções: ${summary.returns_count} · ${brl(summary.returns_total)}</p>` : ""}
    <p>Saldo inicial: ${brl(reg.opening_balance)}</p>
    <p>Suprimentos: ${brl(summary?.supplements)} · Sangrias: ${brl(summary?.withdrawals)}</p>
    ${Number(summary?.refunds_cash) > 0 ? `<p>Devoluções em dinheiro: ${brl(summary.refunds_cash)}</p>` : ""}
    <div class="d"></div>
    <p class="b">Vendas por forma</p>
    <table><tbody>${Object.entries(byMethod).map(([m, v]) => `<tr><td>${esc(PAYMENT_LABELS[m] || m)}</td><td class="r">${brl(v)}</td></tr>`).join("")}</tbody></table>
    <div class="d"></div><p class="b">Conferência (R$)</p>
    <table><thead><tr><th>Forma</th><th class="r">Esperado</th><th class="r">Conferido</th><th class="r">Dif.</th></tr></thead><tbody>${rows}</tbody></table>
    ${other.length ? `<p style="font-size:9px;margin-top:3px">${other.map((m) => esc(PAYMENT_LABELS[m] || m)).join(", ")}: a receber ou crédito, sem conferência.</p>` : ""}
    ${tefBlock}
    ${moves ? `<div class="d"></div><p class="b">Movimentações</p><table><tbody>${moves}</tbody></table>` : ""}
    ${sellers ? `<div class="d"></div><p class="b">Vendas por vendedor</p><table><tbody>${sellers}</tbody></table>` : ""}
    ${reg.notes ? `<div class="d"></div><p>Obs.: ${esc(reg.notes)}</p>` : ""}
    <div class="d"></div><p class="c" style="margin-top:24px">______________________________<br/>Responsável pelo caixa</p>
    <p class="c" style="font-size:8px;color:#666;margin-top:6px">Emitido em ${format(new Date(), "dd/MM/yyyy HH:mm")}</p>
  </body></html>`);
  win.document.close();
  setTimeout(() => { win.print(); win.close(); }, 300);
  return true;
}
