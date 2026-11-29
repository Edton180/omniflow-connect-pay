/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Devolução e troca de venda do PDV: total ou parcial, com o valor devolvido como crédito
 * do cliente na loja (para a troca) ou em dinheiro do caixa. O estoque volta sozinho.
 */
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Loader2, Printer, RotateCcw, Search, ShoppingCart } from "lucide-react";
import { format } from "date-fns";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tenantId?: string | null;
  registerId?: string | null;
  tenant?: any;
  /** Venda já aberta na tela (botão Devolução dentro da venda). */
  initialOrderId?: string | null;
  /** Troca: abre uma venda nova para o cliente usar o crédito. */
  onExchange?: (contactId: string) => void;
  onDone?: () => void;
}

const money = (v: number) => `R$ ${v.toFixed(2)}`;

async function pdv<T = any>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.functions.invoke("pdv", { body });
  if (error) throw new Error(error.message);
  if (data?.success === false) throw new Error(data.error || "Erro no PDV");
  return data as T;
}

export function ReturnSaleDialog({ open, onOpenChange, tenantId, registerId, tenant, initialOrderId, onExchange, onDone }: Props) {
  const [number, setNumber] = useState("");
  const [sale, setSale] = useState<any>(null);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [refund, setRefund] = useState<"store_credit" | "cash" | "card">("store_credit");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<any>(null);

  // A venda tem pagamento na maquininha? Então o estorno no cartão fica disponível.
  const paidOnTerminal = (Array.isArray(sale?.payment_details) ? sale.payment_details : []).some((p: any) => p?.tef_transaction_id);

  const reset = () => { setNumber(""); setSale(null); setQty({}); setReason(""); setResult(null); setRefund("store_credit"); };

  const load = async (id: string) => {
    setBusy(true);
    try {
      const r = await pdv<{ sale: any }>({ action: "get_sale", id });
      setSale(r.sale); setQty({});
      setRefund(r.sale?.contact_id ? "store_credit" : "cash");
    } catch (e: any) { toast.error(e.message); }
    setBusy(false);
  };

  useEffect(() => {
    if (!open) { reset(); return; }
    if (initialOrderId) load(initialOrderId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialOrderId]);

  const search = async () => {
    const n = Number(number.replace(/\D/g, ""));
    if (!n || !tenantId) return;
    setBusy(true);
    const { data } = await db.from("service_orders").select("id").eq("tenant_id", tenantId).eq("order_number", n).maybeSingle();
    setBusy(false);
    if (!data) { toast.error(`Venda Nº ${n} não encontrada.`); return; }
    load(data.id);
  };

  const returned: Record<string, number> = {};
  for (const r of sale?.returns || []) for (const i of r.items || []) returned[i.item_id] = (returned[i.item_id] || 0) + Number(i.quantity);
  const items = (sale?.items || []).map((i: any) => {
    const q = Number(i.quantity);
    return { ...i, q, left: Math.max(0, q - (returned[i.id] || 0)), unit: (q * Number(i.unit_price) - Number(i.discount || 0)) / Math.max(q, 0.001) };
  });
  const itemsTotal = items.reduce((s: number, i: any) => s + i.unit * i.q, 0);
  const factor = itemsTotal > 0 ? Number(sale?.total_value || 0) / itemsTotal : 0;
  const preview = items.reduce((s: number, i: any) => s + (qty[i.id] || 0) * i.unit * factor, 0);
  const chosen = Object.entries(qty).filter(([, v]) => v > 0);
  const blocked = sale && !["completed", "delivered"].includes(sale.status);

  const confirm = async () => {
    setBusy(true);
    try {
      const r = await pdv<any>({
        action: "return_sale", id: sale.id, refund, reason, register_id: registerId || null,
        items: chosen.map(([item_id, quantity]) => ({ item_id, quantity })),
      });
      setResult(r);
      onDone?.();
      toast.success("Devolução registrada.");
    } catch (e: any) { toast.error(e.message); }
    setBusy(false);
  };

  const printReturn = () => {
    const r = result?.return; if (!r) return;
    const win = window.open("", "", "width=420,height=700");
    if (!win) { toast.error("Libere pop-ups para imprimir."); return; }
    const esc = (v: unknown) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
    const rows = (r.items || []).map((i: any) => `<tr><td>${esc(i.description)}</td><td style="text-align:right">${esc(i.quantity)}</td><td style="text-align:right">${Number(i.value).toFixed(2)}</td></tr>`).join("");
    win.document.write(`<html><head><title>Comprovante de devolução</title><style>
      @page{margin:0;size:80mm auto}*{box-sizing:border-box;margin:0;padding:0}
      body{font-family:'Courier New',monospace;font-size:11px;width:302px;padding:8px;color:#000}
      .c{text-align:center}.d{border-top:1px dashed #000;margin:6px 0}table{width:100%;border-collapse:collapse}td,th{font-size:10px;padding:1px 2px}th{text-align:left;border-bottom:1px solid #000}
      .t{font-size:14px;font-weight:bold}
    </style></head><body>
      <p class="c t">${esc(tenant?.name)}</p><div class="d"></div>
      <p class="c"><b>COMPROVANTE DE DEVOLUÇÃO</b><br/>DOCUMENTO SEM VALOR FISCAL</p><div class="d"></div>
      <p>Venda Nº ${esc(sale?.order_number)}<br/>Data: ${format(new Date(), "dd/MM/yyyy HH:mm")}</p><div class="d"></div>
      <table><thead><tr><th>Item</th><th style="text-align:right">Qtd</th><th style="text-align:right">Valor</th></tr></thead><tbody>${rows}</tbody></table>
      <div class="d"></div><p class="t c">TOTAL DEVOLVIDO R$ ${Number(r.total).toFixed(2)}</p>
      <p class="c">${r.refund_method === "store_credit" ? `Crédito na loja. Saldo do cliente: R$ ${Number(result.credit_balance).toFixed(2)}` : r.refund_method === "card" ? (result.refund_error ? "Estorno no cartão NÃO concluído" : `Estornado no cartão${result.tef_refund?.nsu ? ` · NSU ${result.tef_refund.nsu}` : ""}`) : "Devolvido em dinheiro"}</p>
      ${r.reason ? `<div class="d"></div><p>Motivo: ${esc(r.reason)}</p>` : ""}
      <div class="d"></div><p class="c" style="margin-top:24px">______________________________<br/>Assinatura do cliente</p>
    </body></html>`);
    win.document.close();
    setTimeout(() => { win.print(); win.close(); }, 300);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><RotateCcw className="h-5 w-5" /> Devolução e troca</DialogTitle>
          <DialogDescription>Escolha os itens que voltam. O estoque é devolvido e o valor vira crédito na loja (para a troca) ou sai em dinheiro do caixa.</DialogDescription>
        </DialogHeader>

        {result ? (
          <div className="space-y-4">
            <div className="flex items-center gap-3 rounded-lg border border-green-600/30 bg-green-600/10 p-3">
              <CheckCircle2 className="h-6 w-6 text-green-600" />
              <div>
                <p className="font-semibold">Devolvido {money(Number(result.return.total))}</p>
                <p className="text-sm text-muted-foreground">
                  {result.return.refund_method === "store_credit"
                    ? `Crédito do cliente na loja agora: ${money(Number(result.credit_balance))}`
                    : result.return.refund_method === "card"
                      ? (result.refund_error ? "A devolução foi registrada, mas o estorno no cartão não passou." : "Estornado no cartão pela maquininha.")
                      : "Valor devolvido em dinheiro e lançado no caixa."}
                </p>
              </div>
            </div>
            {result.refund_error && (
              <p className="flex gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
                <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" />
                {result.refund_error} Estorne no portal da adquirente e anote o motivo na devolução.
              </p>
            )}
            {result.needs_return_invoice && (
              <p className="flex gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                Esta venda tem NFC-e autorizada. Emita a nota fiscal de devolução (NF-e de entrada) no seu emissor ou com o contador.
              </p>
            )}
            <div className="grid gap-2 sm:grid-cols-3">
              <Button variant="outline" onClick={printReturn}><Printer className="h-4 w-4 mr-1" /> Imprimir comprovante</Button>
              {result.return.refund_method === "store_credit" && sale?.contact_id && onExchange ? (
                <Button onClick={() => { onOpenChange(false); onExchange(sale.contact_id); }}><ShoppingCart className="h-4 w-4 mr-1" /> Trocar: nova venda</Button>
              ) : <span />}
              <Button variant="ghost" onClick={() => onOpenChange(false)}>Fechar</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {!initialOrderId && (
              <div className="flex gap-2">
                <Input placeholder="Nº da venda" inputMode="numeric" value={number} onChange={(e) => setNumber(e.target.value)} onKeyDown={(e) => e.key === "Enter" && search()} />
                <Button onClick={search} disabled={busy}><Search className="h-4 w-4 mr-1" /> Buscar</Button>
              </div>
            )}
            {busy && !sale && <Loader2 className="mx-auto h-6 w-6 animate-spin" />}
            {sale && (
              <>
                <div className="flex flex-wrap justify-between gap-2 text-sm">
                  <span><b>Venda Nº {sale.order_number}</b> · {sale.completed_at ? format(new Date(sale.completed_at), "dd/MM/yyyy HH:mm") : ""}</span>
                  <span>Total {money(Number(sale.total_value))}{Number(sale.returned_total) > 0 ? ` · já devolvido ${money(Number(sale.returned_total))}` : ""}</span>
                </div>
                {blocked ? (
                  <p className="text-sm text-destructive">Só vendas concluídas podem ter devolução.</p>
                ) : (
                  <table className="w-full text-sm">
                    <thead className="text-xs text-muted-foreground"><tr><th className="text-left">Item</th><th className="text-right">Vendido</th><th className="text-right">Pode devolver</th><th className="text-right w-28">Devolver</th></tr></thead>
                    <tbody>
                      {items.map((i: any) => (
                        <tr key={i.id} className="border-t">
                          <td className="py-1.5">{i.description}</td>
                          <td className="text-right">{i.q}</td>
                          <td className="text-right">{i.left}</td>
                          <td className="py-1">
                            <div className="flex items-center justify-end gap-1">
                              <Input type="number" min={0} max={i.left} className="h-8 w-16 text-right" value={qty[i.id] || ""} disabled={i.left <= 0}
                                onChange={(e) => setQty({ ...qty, [i.id]: Math.min(i.left, Math.max(0, Number(e.target.value))) })} />
                              <Button size="sm" variant="ghost" className="h-8 px-2 text-xs" disabled={i.left <= 0} onClick={() => setQty({ ...qty, [i.id]: i.left })}>Tudo</Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                <div className="space-y-2">
                  <Label className="text-xs">Como devolver o valor</Label>
                  <RadioGroup value={refund} onValueChange={(v) => setRefund(v as any)} className="grid gap-2 sm:grid-cols-2">
                    <label className={`flex items-start gap-2 rounded-lg border p-3 text-sm ${!sale.contact_id ? "opacity-50" : "cursor-pointer"}`}>
                      <RadioGroupItem value="store_credit" disabled={!sale.contact_id} className="mt-0.5" />
                      <span><b>Crédito na loja (troca)</b><br /><span className="text-xs text-muted-foreground">{sale.contact_id ? "O cliente usa o crédito numa próxima compra." : "A venda não tem cliente identificado."}</span></span>
                    </label>
                    <label className={`flex items-start gap-2 rounded-lg border p-3 text-sm ${!registerId ? "opacity-50" : "cursor-pointer"}`}>
                      <RadioGroupItem value="cash" disabled={!registerId} className="mt-0.5" />
                      <span><b>Dinheiro do caixa</b><br /><span className="text-xs text-muted-foreground">{registerId ? "Sai da gaveta do caixa aberto." : "Abra o caixa para devolver em dinheiro."}</span></span>
                    </label>
                    <label className={`flex items-start gap-2 rounded-lg border p-3 text-sm ${!paidOnTerminal ? "opacity-50" : "cursor-pointer"}`}>
                      <RadioGroupItem value="card" disabled={!paidOnTerminal} className="mt-0.5" />
                      <span><b>Estorno no cartão</b><br /><span className="text-xs text-muted-foreground">{paidOnTerminal ? "Volta para o cartão usado na maquininha." : "Esta venda não foi paga na maquininha."}</span></span>
                    </label>
                  </RadioGroup>
                </div>
                <Input placeholder="Motivo (opcional): tamanho, defeito, desistência..." value={reason} onChange={(e) => setReason(e.target.value)} />
                <div className="flex items-center justify-between gap-3 rounded-lg bg-muted/50 p-3">
                  <span className="text-sm">Valor a devolver <b className="text-lg">{money(Math.round(preview * 100) / 100)}</b></span>
                  <Button onClick={confirm} disabled={busy || blocked || chosen.length === 0 || (refund === "store_credit" && !sale.contact_id) || (refund === "cash" && !registerId) || (refund === "card" && !paidOnTerminal)}>
                    {busy && <Loader2 className="h-4 w-4 mr-1 animate-spin" />} Confirmar devolução
                  </Button>
                </div>
              </>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
