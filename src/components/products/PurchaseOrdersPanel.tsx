/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Pedidos de compra ao fornecedor (pdv › purchase_order_*): lista com filtro por
 * situação, criação/edição do rascunho, envio (imprimir ou mandar pelo WhatsApp),
 * recebimento total ou parcial (dá entrada no estoque com custo médio) e cancelamento.
 */
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { format } from "date-fns";
import { Ban, ClipboardList, Loader2, PackageCheck, Plus, Printer, ScanBarcode, Send, Trash2 } from "lucide-react";
import { ScanCheck, conferenceLines, divergenceText, scanClass, type ScanCounts, type ScanLine } from "./ScanCheck";

type POItem = { product_id: string; name?: string; sku?: string; supplier_code?: string; quantity: number; unit_cost: number; received?: number };
type PO = { id: string; number: number; status: string; supplier_name?: string; supplier_document?: string; supplier_contact?: string; store_id?: string;
  expected_at?: string; items: POItem[]; total: number; notes?: string; created_at: string; sent_at?: string; received_at?: string };

export const PO_STATUS: Record<string, [string, string]> = {
  draft: ["Rascunho", "bg-slate-500"],
  sent: ["Enviado", "bg-blue-600"],
  partial: ["Recebido em parte", "bg-amber-500"],
  received: ["Recebido", "bg-green-600"],
  cancelled: ["Cancelado", "bg-gray-400"],
};

const money = (v: number) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const call = async (body: Record<string, unknown>) => {
  const { data, error } = await db.functions.invoke("pdv", { body });
  if (error) throw new Error(error.message);
  return data;
};

/** Texto do pedido para mandar ao fornecedor (WhatsApp, e-mail) ou imprimir. */
function poText(po: PO, company?: string) {
  const lines = po.items.map((i) => `• ${i.quantity} x ${i.name}${i.supplier_code ? ` (cód. ${i.supplier_code})` : ""} — ${money(i.unit_cost)}`);
  return [`*Pedido de compra nº ${po.number}*${company ? ` — ${company}` : ""}`, po.supplier_name ? `Fornecedor: ${po.supplier_name}` : "",
    ...lines, `Total: ${money(po.total)}`, po.expected_at ? `Entrega desejada: ${format(new Date(po.expected_at + "T12:00:00"), "dd/MM/yyyy")}` : "", po.notes || ""]
    .filter(Boolean).join("\n");
}

function printPo(po: PO) {
  const w = window.open("", "_blank", "width=800,height=900");
  if (!w) return toast.error("Libere pop-ups para imprimir.");
  const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Pedido de compra ${po.number}</title>
<style>body{font-family:system-ui,sans-serif;margin:32px;color:#111}h1{font-size:20px;margin:0 0 4px}table{width:100%;border-collapse:collapse;margin-top:16px}
th,td{border-bottom:1px solid #ddd;padding:6px;text-align:left;font-size:13px}td.n,th.n{text-align:right}.muted{color:#666;font-size:13px}</style></head><body>
<h1>Pedido de compra nº ${po.number}</h1><div class="muted">${esc(format(new Date(po.created_at), "dd/MM/yyyy"))}${po.expected_at ? ` · entrega desejada ${esc(format(new Date(po.expected_at + "T12:00:00"), "dd/MM/yyyy"))}` : ""}</div>
<p><b>Fornecedor:</b> ${esc(po.supplier_name || "—")}${po.supplier_document ? ` · ${esc(po.supplier_document)}` : ""}${po.supplier_contact ? `<br>${esc(po.supplier_contact)}` : ""}</p>
<table><thead><tr><th>Produto</th><th>Cód. fornecedor</th><th class="n">Qtd.</th><th class="n">Custo</th><th class="n">Total</th></tr></thead><tbody>
${po.items.map((i) => `<tr><td>${esc(i.name)}</td><td>${esc(i.supplier_code || "")}</td><td class="n">${i.quantity}</td><td class="n">${money(i.unit_cost)}</td><td class="n">${money(i.quantity * i.unit_cost)}</td></tr>`).join("")}
</tbody><tfoot><tr><th colspan="4">Total</th><th class="n">${money(po.total)}</th></tr></tfoot></table>
${po.notes ? `<p class="muted">${esc(po.notes)}</p>` : ""}<script>onload=()=>print()</script></body></html>`);
  w.document.close();
}

export function PurchaseOrdersPanel({ tenantId, products, stores }: { tenantId: string | null; products: any[]; stores: { id: string; name: string }[] }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState("open");
  const [editing, setEditing] = useState<Partial<PO> | null>(null);
  const [receiving, setReceiving] = useState<PO | null>(null);
  const [busy, setBusy] = useState(false);

  const { data: orders = [], isLoading } = useQuery({
    queryKey: ["purchase_orders", tenantId],
    queryFn: async () => (await call({ action: "purchase_orders", tenant_id: tenantId })).orders as PO[],
    enabled: !!tenantId,
  });
  const shown = orders.filter((o) => status === "all" || (status === "open" ? ["draft", "sent", "partial"].includes(o.status) : o.status === status));
  const refresh = () => { qc.invalidateQueries({ queryKey: ["purchase_orders"] }); qc.invalidateQueries({ queryKey: ["products"] }); qc.invalidateQueries({ queryKey: ["restock_report"] }); };

  const act = async (body: Record<string, unknown>, ok: string) => {
    setBusy(true);
    try { await call({ tenant_id: tenantId, ...body }); toast.success(ok); refresh(); return true; }
    catch (e) { toast.error((e as Error).message); return false; }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="open">Em aberto</SelectItem>
            {Object.entries(PO_STATUS).map(([k, [l]]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}
            <SelectItem value="all">Todos</SelectItem>
          </SelectContent>
        </Select>
        <div className="ml-auto flex gap-2">
          <Button variant="outline" disabled={busy} onClick={() => act({ action: "purchase_orders_from_restock" }, "Rascunhos criados a partir da lista de reposição.")}>
            <ClipboardList className="h-4 w-4 mr-1" /> Gerar pela reposição
          </Button>
          <Button onClick={() => setEditing({ items: [] })}><Plus className="h-4 w-4 mr-1" /> Novo pedido</Button>
        </div>
      </div>

      {isLoading ? <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div>
        : !shown.length ? <Card><CardContent className="p-10 text-center text-muted-foreground">Nenhum pedido de compra {status === "open" ? "em aberto" : "nesta situação"}. Use <b>Gerar pela reposição</b> para criar os pedidos do que está acabando.</CardContent></Card>
        : (
          <Card><CardContent className="p-0 overflow-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left"><tr><th className="p-3">Nº</th><th className="p-3">Fornecedor</th><th className="p-3">Itens</th><th className="p-3 text-right">Total</th><th className="p-3">Criado</th><th className="p-3">Situação</th><th className="p-3 text-right">Ações</th></tr></thead>
              <tbody>
                {shown.map((o) => {
                  const [label, color] = PO_STATUS[o.status] || [o.status, "bg-muted"];
                  const recv = o.items.reduce((s, i) => s + Number(i.received || 0), 0);
                  const qty = o.items.reduce((s, i) => s + Number(i.quantity), 0);
                  return (
                    <tr key={o.id} className="border-t hover:bg-muted/30">
                      <td className="p-3 font-mono">{o.number}</td>
                      <td className="p-3">{o.supplier_name || <span className="text-muted-foreground">Sem fornecedor</span>}</td>
                      <td className="p-3">{o.items.length} produto(s){o.status === "partial" && <span className="text-xs text-muted-foreground"> · chegou {recv} de {qty}</span>}</td>
                      <td className="p-3 text-right">{money(o.total)}</td>
                      <td className="p-3">{format(new Date(o.created_at), "dd/MM/yyyy")}</td>
                      <td className="p-3"><Badge className={`${color} text-white`}>{label}</Badge></td>
                      <td className="p-3">
                        <div className="flex justify-end gap-1">
                          {o.status === "draft" && <Button size="sm" variant="ghost" onClick={() => setEditing(o)}>Editar</Button>}
                          <Button size="sm" variant="ghost" title="Imprimir" onClick={() => printPo(o)}><Printer className="h-4 w-4" /></Button>
                          {o.status === "draft" && <Button size="sm" variant="ghost" title="Marcar como enviado e copiar o texto" disabled={busy} onClick={async () => {
                            if (await act({ action: "purchase_order_send", id: o.id }, "Pedido enviado. O texto foi copiado para mandar ao fornecedor.")) navigator.clipboard?.writeText(poText(o)).catch(() => {});
                          }}><Send className="h-4 w-4" /></Button>}
                          {["draft", "sent", "partial"].includes(o.status) && <Button size="sm" variant="ghost" title="Receber mercadoria" onClick={() => setReceiving(o)}><PackageCheck className="h-4 w-4 text-green-600" /></Button>}
                          {["draft", "sent", "partial"].includes(o.status) && <Button size="sm" variant="ghost" title="Cancelar" disabled={busy} onClick={() => confirm(`Cancelar o pedido nº ${o.number}? O que já chegou continua no estoque.`) && act({ action: "purchase_order_cancel", id: o.id }, "Pedido cancelado.")}><Ban className="h-4 w-4 text-destructive" /></Button>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </CardContent></Card>
        )}

      {editing && <EditDialog po={editing} products={products} stores={stores} onClose={() => setEditing(null)}
        onSave={async (body) => { if (await act({ action: "purchase_order_save", ...body }, "Pedido salvo.")) setEditing(null); }} busy={busy} />}
      {receiving && <ReceiveDialog po={receiving} products={products} onClose={() => setReceiving(null)} busy={busy}
        onReceive={async (body) => { if (await act({ action: "purchase_order_receive", id: receiving.id, ...body }, "Mercadoria recebida e estoque atualizado.")) setReceiving(null); }} />}
    </div>
  );
}

function EditDialog({ po, products, stores, onClose, onSave, busy }: { po: Partial<PO>; products: any[]; stores: { id: string; name: string }[]; onClose: () => void; onSave: (b: Record<string, unknown>) => void; busy: boolean }) {
  const [f, setF] = useState({ supplier_name: po.supplier_name || "", supplier_document: po.supplier_document || "", supplier_contact: po.supplier_contact || "",
    expected_at: po.expected_at || "", notes: po.notes || "", store_id: po.store_id || "none" });
  const [items, setItems] = useState<POItem[]>(po.items || []);
  const [pick, setPick] = useState("");
  const stockable = useMemo(() => products.filter((p) => !["service", "kit", "variable"].includes(p.product_type)), [products]);
  const suppliers = useMemo(() => [...new Set(products.map((p) => p.supplier_name).filter(Boolean))] as string[], [products]);
  const total = items.reduce((s, i) => s + Number(i.quantity || 0) * Number(i.unit_cost || 0), 0);

  const add = (id: string) => {
    const p = stockable.find((x) => x.id === id);
    if (!p) return;
    if (items.some((i) => i.product_id === id)) return toast.info("O produto já está no pedido.");
    setItems([...items, { product_id: p.id, name: p.name, quantity: 1, unit_cost: Number(p.cost_price || 0) }]);
    setPick("");
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-auto">
        <DialogHeader>
          <DialogTitle>{po.id ? `Pedido de compra nº ${po.number}` : "Novo pedido de compra"}</DialogTitle>
          <DialogDescription>O pedido fica em rascunho até ser enviado. Ao receber, o estoque entra com o custo de cada item.</DialogDescription>
        </DialogHeader>
        <div className="grid md:grid-cols-3 gap-3">
          <div className="space-y-1 md:col-span-2"><Label>Fornecedor</Label><Input list="po-suppliers" value={f.supplier_name} onChange={(e) => setF({ ...f, supplier_name: e.target.value })} />
            <datalist id="po-suppliers">{suppliers.map((s) => <option key={s} value={s} />)}</datalist></div>
          <div className="space-y-1"><Label>CNPJ/CPF</Label><Input value={f.supplier_document} onChange={(e) => setF({ ...f, supplier_document: e.target.value })} /></div>
          <div className="space-y-1 md:col-span-2"><Label>Contato (telefone, e-mail)</Label><Input value={f.supplier_contact} onChange={(e) => setF({ ...f, supplier_contact: e.target.value })} /></div>
          <div className="space-y-1"><Label>Entrega desejada</Label><Input type="date" value={f.expected_at} onChange={(e) => setF({ ...f, expected_at: e.target.value })} /></div>
          {stores.length > 0 && (
            <div className="space-y-1"><Label>Entra na loja</Label>
              <Select value={f.store_id} onValueChange={(v) => setF({ ...f, store_id: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="none">Estoque geral</SelectItem>{stores.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
        </div>

        <div className="space-y-2">
          <Label>Produtos</Label>
          <Select value={pick} onValueChange={add}>
            <SelectTrigger><SelectValue placeholder="+ Adicionar produto" /></SelectTrigger>
            <SelectContent>{stockable.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}{p.sku ? ` · ${p.sku}` : ""} (saldo {Number(p.stock_quantity || 0)})</SelectItem>)}</SelectContent>
          </Select>
          <table className="w-full text-sm">
            <thead className="text-left text-muted-foreground"><tr><th className="p-1">Produto</th><th className="p-1 w-24">Qtd.</th><th className="p-1 w-32">Custo unit.</th><th className="p-1 text-right">Total</th><th /></tr></thead>
            <tbody>
              {items.map((i, idx) => (
                <tr key={i.product_id} className="border-t">
                  <td className="p-1">{i.name}</td>
                  <td className="p-1"><Input className="h-8" inputMode="decimal" value={i.quantity} onChange={(e) => setItems(items.map((x, k) => k === idx ? { ...x, quantity: Number(e.target.value.replace(",", ".")) || 0 } : x))} /></td>
                  <td className="p-1"><Input className="h-8" inputMode="decimal" value={i.unit_cost} onChange={(e) => setItems(items.map((x, k) => k === idx ? { ...x, unit_cost: Number(e.target.value.replace(",", ".")) || 0 } : x))} /></td>
                  <td className="p-1 text-right">{money(i.quantity * i.unit_cost)}</td>
                  <td className="p-1"><Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => setItems(items.filter((_, k) => k !== idx))}><Trash2 className="h-4 w-4" /></Button></td>
                </tr>
              ))}
              {!items.length && <tr><td colSpan={5} className="p-3 text-center text-muted-foreground">Nenhum produto ainda.</td></tr>}
            </tbody>
            <tfoot><tr className="border-t font-semibold"><td className="p-1" colSpan={3}>Total</td><td className="p-1 text-right">{money(total)}</td><td /></tr></tfoot>
          </table>
        </div>
        <div className="space-y-1"><Label>Observações</Label><Textarea rows={2} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Fechar</Button>
          <Button disabled={busy || !items.length} onClick={() => onSave({ id: po.id, ...f, store_id: f.store_id === "none" ? null : f.store_id,
            items: items.map((i) => ({ product_id: i.product_id, quantity: i.quantity, unit_cost: i.unit_cost })) })}>
            {busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Salvar rascunho
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ReceiveDialog({ po, products, onClose, onReceive, busy }: { po: PO; products: any[]; onClose: () => void; onReceive: (b: Record<string, unknown>) => void; busy: boolean }) {
  const remaining = (i: POItem) => Math.max(0, Number(i.quantity) - Number(i.received || 0));
  const [lines, setLines] = useState<Record<string, { qty: string; cost: string }>>(() =>
    Object.fromEntries(po.items.map((i) => [i.product_id, { qty: String(remaining(i)), cost: String(i.unit_cost) }])));
  const [nf, setNf] = useState({ nf_number: "", nf_key: "" });
  // Conferência por bipagem: o que se espera é o que falta chegar de cada item
  const [checking, setChecking] = useState(false);
  const [counts, setCounts] = useState<ScanCounts>({});
  const scanLines: ScanLine[] = useMemo(() => po.items.filter((i) => remaining(i) > 0).map((i) => {
    const p = products.find((x) => x.id === i.product_id);
    return { key: i.product_id, name: i.name || p?.name || "", expected: remaining(i), codes: [p?.barcode, p?.gtin, p?.sku, i.sku, i.supplier_code].filter(Boolean) as string[] };
  }), [po, products]);
  const useCounted = () => setLines(Object.fromEntries(po.items.map((i) => [i.product_id, { ...lines[i.product_id], qty: String(counts[i.product_id] || 0) }])));
  const send = () => {
    const diff = checking ? divergenceText(scanLines, counts, `Pedido de compra nº ${po.number}`) : "";
    if (diff) navigator.clipboard?.writeText(diff).then(() => toast.info("As diferenças foram copiadas para mandar ao fornecedor.")).catch(() => {});
    onReceive({
      ...nf,
      items: Object.entries(lines).map(([product_id, l]) => ({ product_id, quantity: Number(l.qty.replace(",", ".")) || 0, unit_cost: Number(l.cost.replace(",", ".")) }))
        .filter((l) => l.quantity > 0),
      ...(checking ? { conference: conferenceLines(scanLines, counts, (k) => k) } : {}),
    });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Receber pedido nº {po.number}</DialogTitle>
          <DialogDescription>Confira o que chegou. O que faltar fica em aberto e pode ser recebido depois.</DialogDescription>
        </DialogHeader>
        {checking ? (
          <div className="space-y-2">
            <ScanCheck lines={scanLines} counts={counts} onChange={setCounts} />
            <Button type="button" variant="secondary" size="sm" onClick={useCounted}>Usar as quantidades conferidas</Button>
          </div>
        ) : (
          <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => setChecking(true)}><ScanBarcode className="h-4 w-4 mr-1" />Conferir por bipagem</Button>
        )}
        <table className="w-full text-sm">
          <thead className="text-left text-muted-foreground"><tr><th className="p-1">Produto</th><th className="p-1 text-right">Pedido</th><th className="p-1 text-right">Já chegou</th>{checking && <th className="p-1 text-right">Bipado</th>}<th className="p-1 w-24">Chegou agora</th><th className="p-1 w-28">Custo</th></tr></thead>
          <tbody>
            {po.items.map((i) => (
              <tr key={i.product_id} className="border-t">
                <td className="p-1">{i.name}</td>
                <td className="p-1 text-right">{i.quantity}</td>
                <td className="p-1 text-right">{Number(i.received || 0)}</td>
                {checking && <td className={`p-1 text-right ${scanClass(counts[i.product_id], remaining(i))}`}>{counts[i.product_id] || 0}</td>}
                <td className="p-1"><Input className="h-8" inputMode="decimal" value={lines[i.product_id].qty} onChange={(e) => setLines({ ...lines, [i.product_id]: { ...lines[i.product_id], qty: e.target.value } })} /></td>
                <td className="p-1"><Input className="h-8" inputMode="decimal" value={lines[i.product_id].cost} onChange={(e) => setLines({ ...lines, [i.product_id]: { ...lines[i.product_id], cost: e.target.value } })} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="grid grid-cols-3 gap-3">
          <div className="space-y-1"><Label>Nº da nota (opcional)</Label><Input value={nf.nf_number} onChange={(e) => setNf({ ...nf, nf_number: e.target.value })} /></div>
          <div className="space-y-1 col-span-2"><Label>Chave da nota (opcional)</Label><Input value={nf.nf_key} onChange={(e) => setNf({ ...nf, nf_key: e.target.value.replace(/\D/g, "") })} maxLength={44} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Fechar</Button>
          <Button disabled={busy} onClick={send}>{busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}<PackageCheck className="h-4 w-4 mr-1" />Dar entrada no estoque</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
