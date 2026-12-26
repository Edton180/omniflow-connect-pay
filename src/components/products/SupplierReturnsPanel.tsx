/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Devolução de compra: mercadoria que volta para o fornecedor (defeito, avaria,
 * pedido errado). Sai do estoque pelo custo da compra. O espelho impresso traz os
 * dados que o emissor fiscal pede para a NF-e de devolução (finalidade 4,
 * CFOP 5.202 ou 6.202 e a chave da nota de compra).
 */
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { format } from "date-fns";
import { useNavigate } from "react-router-dom";
import { FileOutput, Loader2, Printer, Trash2, Undo2 } from "lucide-react";

const money = (v: number) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const call = async (body: Record<string, unknown>) => {
  const { data, error } = await db.functions.invoke("pdv", { body });
  if (error) throw new Error(error.message);
  return data as any;
};
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));

function printReturn(r: any) {
  const w = window.open("", "_blank", "width=800,height=900");
  if (!w) return toast.error("Libere as janelas (pop-ups) para imprimir.");
  const rows = (r.items || []).map((i: any) => `<tr><td>${esc(i.sku || "")}</td><td>${esc(i.name)}${i.batch ? ` (lote ${esc(i.batch)})` : ""}</td><td>${esc(i.ncm || "")}</td><td>${esc(i.unit || "UN")}</td><td class="n">${i.quantity}</td><td class="n">${money(i.unit_cost)}</td><td class="n">${money(i.quantity * i.unit_cost)}</td></tr>`).join("");
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Devolução ao fornecedor Nº ${r.number}</title>
<style>body{font-family:Arial,sans-serif;font-size:12px;margin:24px}h1{font-size:18px;margin:0 0 4px}table{width:100%;border-collapse:collapse;margin-top:12px}td,th{border:1px solid #999;padding:4px;text-align:left}.n{text-align:right}.box{border:1px solid #999;padding:8px;margin-top:12px}</style></head><body>
<h1>Devolução ao fornecedor Nº ${r.number}</h1>
<div>${format(new Date(r.created_at), "dd/MM/yyyy HH:mm")}</div>
<div class="box"><b>Fornecedor:</b> ${esc(r.supplier_name || "—")} ${r.supplier_document ? `· CNPJ/CPF ${esc(r.supplier_document)}` : ""}<br/>
<b>Nota de compra:</b> ${esc(r.nf_number || "—")} ${r.nf_key ? `· chave ${esc(r.nf_key)}` : ""}<br/><b>Motivo:</b> ${esc(r.reason)}</div>
<table><thead><tr><th>Código</th><th>Produto</th><th>NCM</th><th>Un.</th><th class="n">Qtd.</th><th class="n">Custo</th><th class="n">Total</th></tr></thead><tbody>${rows}</tbody>
<tfoot><tr><th colspan="6">Total</th><th class="n">${money(r.total)}</th></tr></tfoot></table>
<div class="box"><b>Para a NF-e de devolução no emissor fiscal:</b> finalidade 4 (devolução), CFOP 5.202 (mesmo estado) ou 6.202 (outro estado),
natureza "Devolução de compra"${r.nf_key ? `, nota referenciada: ${esc(r.nf_key)}` : ""}.</div>
<script>window.print()</script></body></html>`);
  w.document.close();
}

export function SupplierReturnsPanel({ tenantId, products }: { tenantId: string | null; products: any[] }) {
  const qc = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [issuing, setIssuing] = useState<string | null>(null);
  const navigate = useNavigate();
  // Rascunho da NF-e de devolução com fornecedor, itens e chave da compra; abre em Relatórios Fiscais › Notas avulsas.
  const toNote = async (r: any) => {
    setIssuing(r.id);
    try {
      const { note } = await call({ action: "fiscal_note_from_return", tenant_id: tenantId, return_id: r.id });
      navigate(`/fiscal-reports?tab=notas&note=${note.id}`);
    } catch (e: any) { toast.error(e.message); } finally { setIssuing(null); }
  };
  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["supplier_returns", tenantId],
    queryFn: async () => (await call({ action: "supplier_returns", tenant_id: tenantId })).returns || [],
    enabled: !!tenantId,
  });

  return (
    <div className="space-y-3">
      <div className="flex justify-end"><Button onClick={() => setCreating(true)}><Undo2 className="h-4 w-4 mr-2" /> Nova devolução</Button></div>
      {isLoading ? <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div> : !rows.length ? (
        <Card><CardContent className="p-10 text-center text-muted-foreground">Nenhuma devolução ao fornecedor. Use quando a mercadoria comprada voltar por defeito, avaria ou erro no pedido.</CardContent></Card>
      ) : (
        <Card><CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted text-left"><tr><th className="p-2">Nº</th><th className="p-2">Data</th><th className="p-2">Fornecedor</th><th className="p-2">Nota de compra</th><th className="p-2">Motivo</th><th className="p-2 text-right">Total</th><th /></tr></thead>
            <tbody>
              {rows.map((r: any) => (
                <tr key={r.id} className="border-t">
                  <td className="p-2 font-semibold">{r.number}</td>
                  <td className="p-2">{format(new Date(r.created_at), "dd/MM/yyyy")}</td>
                  <td className="p-2">{r.supplier_name || "—"}</td>
                  <td className="p-2">{r.nf_number || "—"}</td>
                  <td className="p-2 max-w-[220px] truncate" title={r.reason}>{r.reason}</td>
                  <td className="p-2 text-right">{money(r.total)}</td>
                  <td className="p-2 text-right whitespace-nowrap">
                    <Button size="sm" variant="ghost" onClick={() => printReturn(r)}><Printer className="h-4 w-4 mr-1" /> Espelho</Button>
                    <Button size="sm" variant="ghost" onClick={() => toNote(r)} disabled={issuing === r.id}>
                      {issuing === r.id ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <FileOutput className="h-4 w-4 mr-1" />} NF-e de devolução
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent></Card>
      )}
      {creating && <NewReturn tenantId={tenantId} products={products} onClose={() => setCreating(false)}
        onSaved={(r) => { qc.invalidateQueries({ queryKey: ["supplier_returns"] }); qc.invalidateQueries({ queryKey: ["products"] }); printReturn(r); }} />}
    </div>
  );
}

type Line = { product_id: string; name: string; quantity: number; max?: number; unit_cost: number };

function NewReturn({ tenantId, products, onClose, onSaved }: { tenantId: string | null; products: any[]; onClose: () => void; onSaved: (r: any) => void }) {
  const [entryId, setEntryId] = useState("none");
  const [supplier, setSupplier] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const { data: entries = [] } = useQuery({
    queryKey: ["stock_entries_for_return", tenantId],
    queryFn: async () => (await call({ action: "stock_entries", tenant_id: tenantId, limit: 100 })).entries || [],
    enabled: !!tenantId,
  });
  const stockable = useMemo(() => products.filter((p) => !["service", "kit", "variable"].includes(p.product_type) && !lines.some((l) => l.product_id === p.id)), [products, lines]);

  const pickEntry = (id: string) => {
    setEntryId(id);
    const e = entries.find((x: any) => x.id === id);
    if (!e) { setLines([]); return; }
    setSupplier(e.supplier_name || "");
    const merged: Record<string, Line> = {};
    for (const i of e.items || []) {
      const m = merged[i.product_id];
      merged[i.product_id] = { product_id: i.product_id, name: i.name, quantity: 0, max: (m?.max || 0) + Number(i.quantity), unit_cost: Number(i.unit_cost) };
    }
    setLines(Object.values(merged));
  };

  const total = lines.reduce((s, l) => s + l.quantity * l.unit_cost, 0);
  const chosen = lines.filter((l) => l.quantity > 0);

  const save = async () => {
    setBusy(true);
    try {
      const d = await call({ action: "supplier_return", tenant_id: tenantId, stock_entry_id: entryId === "none" ? null : entryId,
        supplier_name: supplier, reason, items: chosen.map((l) => ({ product_id: l.product_id, quantity: l.quantity, unit_cost: l.unit_cost })) });
      toast.success(`Devolução Nº ${d.return.number} registrada. O estoque foi baixado.`);
      onSaved(d.return);
      onClose();
    } catch (e: any) { toast.error(e.message); }
    setBusy(false);
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Devolução ao fornecedor</DialogTitle>
          <DialogDescription>Escolha a nota de compra para devolver itens dela (o sistema não deixa devolver mais do que entrou) ou devolva sem nota.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div><Label>Nota de compra</Label>
            <Select value={entryId} onValueChange={pickEntry}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Sem nota (escolher produtos)</SelectItem>
                {entries.map((e: any) => <SelectItem key={e.id} value={e.id}>{e.nf_number ? `NF ${e.nf_number}` : "Entrada"} · {e.supplier_name || "sem fornecedor"} · {format(new Date(e.created_at), "dd/MM/yy")}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div><Label>Fornecedor</Label><Input value={supplier} onChange={(e) => setSupplier(e.target.value)} disabled={entryId !== "none"} /></div>
        </div>
        {entryId === "none" && (
          <Select value="" onValueChange={(id) => { const p = products.find((x) => x.id === id); if (p) setLines([...lines, { product_id: p.id, name: p.name, quantity: 1, unit_cost: Number(p.cost_price || 0) }]); }}>
            <SelectTrigger><SelectValue placeholder="+ Adicionar produto" /></SelectTrigger>
            <SelectContent>{stockable.map((p) => <SelectItem key={p.id} value={p.id}>{p.name} (saldo {Number(p.stock_quantity || 0)})</SelectItem>)}</SelectContent>
          </Select>
        )}
        <table className="w-full text-sm">
          <thead className="text-left text-muted-foreground"><tr><th className="p-1">Produto</th><th className="p-1 w-28">Devolver</th><th className="p-1 w-28">Custo unit.</th><th className="p-1 text-right">Total</th><th /></tr></thead>
          <tbody>
            {lines.map((l, idx) => (
              <tr key={l.product_id} className="border-t">
                <td className="p-1">{l.name}{l.max !== undefined && <span className="text-xs text-muted-foreground"> (entrou {l.max})</span>}</td>
                <td className="p-1"><Input className="h-8" inputMode="decimal" value={l.quantity} onChange={(e) => setLines(lines.map((x, k) => k === idx ? { ...x, quantity: Number(e.target.value.replace(",", ".")) || 0 } : x))} /></td>
                <td className="p-1"><Input className="h-8" inputMode="decimal" value={l.unit_cost} onChange={(e) => setLines(lines.map((x, k) => k === idx ? { ...x, unit_cost: Number(e.target.value.replace(",", ".")) || 0 } : x))} /></td>
                <td className="p-1 text-right">{money(l.quantity * l.unit_cost)}</td>
                <td className="p-1">{entryId === "none" && <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => setLines(lines.filter((_, k) => k !== idx))}><Trash2 className="h-4 w-4" /></Button>}</td>
              </tr>
            ))}
            {!lines.length && <tr><td colSpan={5} className="p-3 text-center text-muted-foreground">Escolha a nota ou adicione produtos.</td></tr>}
          </tbody>
          <tfoot><tr className="border-t font-semibold"><td className="p-1" colSpan={3}>Total da devolução</td><td className="p-1 text-right">{money(total)}</td><td /></tr></tfoot>
        </table>
        <div><Label>Motivo</Label><Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex.: 3 latas amassadas na entrega" /></div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Fechar</Button>
          <Button onClick={save} disabled={busy || !chosen.length || reason.trim().length < 5}>{busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Registrar devolução</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
