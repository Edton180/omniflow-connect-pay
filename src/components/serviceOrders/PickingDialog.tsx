/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { db } from "@/lib/db";
import { format } from "date-fns";
import { ArrowLeft, Check, Loader2, PackageSearch, Printer, X } from "lucide-react";
import { ScanCheck, scanClass, type ScanCounts, type ScanLine } from "@/components/products/ScanCheck";

type PickItem = { id: string; product_id: string; description: string; quantity: number; barcode?: string; gtin?: string; sku?: string };
type PickOrder = {
  id: string; order_number: number; title: string; contact_id?: string; contact_name?: string; picking_status: "pending" | "picking" | "done";
  picking_requested_at?: string; picked_at?: string; picked_by_name?: string; items: PickItem[]; picking?: { missing: number } | null;
};

const call = async (body: Record<string, unknown>) => {
  const { data, error } = await db.functions.invoke("pdv", { body });
  if (error) throw new Error(error.message);
  return data;
};

/** Datas do servidor vêm em UTC sem fuso ("2026-12-22 18:00:00"). */
const utc = (s?: string) => (s ? new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : s.replace(" ", "T") + "Z") : new Date());

const STATUS: Record<string, [string, string]> = { pending: ["A separar", "bg-orange-500"], picking: ["Separando", "bg-blue-600"], done: ["Separado", "bg-green-600"] };

/** Lista para imprimir e separar no papel. */
function printList(o: PickOrder) {
  const w = window.open("", "_blank", "width=600,height=800");
  if (!w) return;
  const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Separação ${o.order_number}</title>
<style>body{font-family:system-ui,sans-serif;margin:24px}h1{font-size:18px;margin:0}table{width:100%;border-collapse:collapse;margin-top:12px}
th,td{border-bottom:1px solid #ccc;padding:6px;text-align:left;font-size:14px}td.n{text-align:right}td.box{width:28px}</style></head><body>
<h1>Separação · pedido nº ${o.order_number}</h1><div>${esc(o.contact_name || "")}</div>
<table><thead><tr><th></th><th>Produto</th><th>Código</th><th class="n">Qtd.</th></tr></thead><tbody>
${o.items.map((i) => `<tr><td class="box">☐</td><td>${esc(i.description)}</td><td>${esc(i.barcode || i.sku || "")}</td><td class="n">${i.quantity}</td></tr>`).join("")}
</tbody></table><script>onload=()=>print()</script></body></html>`);
  w.document.close();
}

/** Separação de pedidos: fila do que separar, bipagem dos itens e aviso ao cliente. */
export function PickingDialog({ open, onOpenChange, tenantId }: { open: boolean; onOpenChange: (o: boolean) => void; tenantId: string | null }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [done, setDone] = useState(false);
  const [current, setCurrent] = useState<PickOrder | null>(null);
  const [counts, setCounts] = useState<ScanCounts>({});
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);

  const { data: orders = [], isLoading } = useQuery({
    queryKey: ["picking", tenantId, done],
    enabled: open && !!tenantId,
    refetchInterval: open ? 30000 : false,
    queryFn: async () => ((await call({ action: "picking_list", tenant_id: tenantId, done })).orders || []) as PickOrder[],
  });

  const act = async (body: Record<string, unknown>, ok?: string) => {
    setBusy(true);
    try {
      const r = await call({ tenant_id: tenantId, ...body });
      qc.invalidateQueries({ queryKey: ["picking"] });
      qc.invalidateQueries({ queryKey: ["service_orders"] });
      if (ok) toast({ title: ok });
      return r;
    } catch (e) {
      toast({ title: "Não deu certo", description: (e as Error).message, variant: "destructive" });
      return null;
    } finally {
      setBusy(false);
    }
  };

  const openOrder = async (o: PickOrder) => {
    setCounts({});
    if (o.picking_status === "done") return setCurrent(o);
    const r = await act({ action: "picking_start", id: o.id });
    if (r?.order) setCurrent(r.order);
  };

  const lines: ScanLine[] = (current?.items || []).map((i) => ({ key: i.id, name: i.description, expected: Number(i.quantity), codes: [i.barcode, i.gtin, i.sku].filter(Boolean) as string[] }));
  const missing = lines.filter((l) => (counts[l.key] || 0) < l.expected - 0.0005).length;

  const finish = async (partial: boolean) => {
    if (!current) return;
    const r = await act({ action: "picking_finish", id: current.id, counts, partial, notify: notify && !!current.contact_id });
    if (r?.order) {
      toast({ title: `Pedido nº ${current.order_number} separado`, description: r.order.notified ? "O cliente foi avisado no WhatsApp." : undefined });
      setCurrent(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) setCurrent(null); }}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><PackageSearch className="h-5 w-5" />Separação de pedidos</DialogTitle>
          <DialogDescription>Abra um pedido, bipe cada item com o leitor ou a câmera e conclua. Para mandar uma venda para cá, abra a venda e use "Separar".</DialogDescription>
        </DialogHeader>

        {current ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="ghost" size="sm" onClick={() => setCurrent(null)}><ArrowLeft className="h-4 w-4 mr-1" />Voltar</Button>
              <span className="font-medium">Pedido nº {current.order_number}</span>
              {current.contact_name && <span className="text-sm text-muted-foreground">{current.contact_name}</span>}
              <Button variant="outline" size="sm" className="ml-auto" onClick={() => printList(current)}><Printer className="h-4 w-4 mr-1" />Imprimir lista</Button>
            </div>
            {current.picking_status !== "done" && <ScanCheck lines={lines} counts={counts} onChange={setCounts} />}
            <table className="w-full text-sm">
              <thead className="text-left text-muted-foreground"><tr><th className="p-1">Produto</th><th className="p-1">Código</th><th className="p-1 text-right">Pedido</th>{current.picking_status !== "done" && <th className="p-1 text-right">Bipado</th>}</tr></thead>
              <tbody>
                {current.items.map((i) => (
                  <tr key={i.id} className="border-t">
                    <td className="p-1">{i.description}</td>
                    <td className="p-1 font-mono text-xs">{i.barcode || i.sku || "—"}</td>
                    <td className="p-1 text-right">{Number(i.quantity)}</td>
                    {current.picking_status !== "done" && <td className={`p-1 text-right ${scanClass(counts[i.id], Number(i.quantity))}`}>{counts[i.id] || 0}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
            {current.picking_status !== "done" ? (
              <div className="flex flex-wrap items-center gap-3 border-t pt-3">
                {current.contact_id && (
                  <div className="flex items-center gap-2"><Checkbox id="pick-notify" checked={notify} onCheckedChange={(v) => setNotify(!!v)} /><Label htmlFor="pick-notify" className="text-sm">Avisar o cliente no WhatsApp</Label></div>
                )}
                <div className="ml-auto flex gap-2">
                  <Button variant="ghost" size="sm" disabled={busy} onClick={async () => { if (await act({ action: "picking_cancel", id: current.id }, "Pedido tirado da fila de separação.")) setCurrent(null); }}><X className="h-4 w-4 mr-1" />Tirar da fila</Button>
                  {missing > 0 && <Button variant="outline" size="sm" disabled={busy} onClick={() => finish(true)}>Concluir com {missing} em falta</Button>}
                  <Button size="sm" disabled={busy || missing > 0} onClick={() => finish(false)}>{busy ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Check className="h-4 w-4 mr-1" />}Concluir separação</Button>
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Separado {current.picked_at ? `em ${format(utc(current.picked_at), "dd/MM HH:mm")}` : ""}{current.picked_by_name ? ` por ${current.picked_by_name}` : ""}{current.picking?.missing ? ` · ${current.picking.missing} item(ns) em falta` : ""}.</p>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex gap-2">
              <Button size="sm" variant={done ? "outline" : "default"} onClick={() => setDone(false)}>Para separar</Button>
              <Button size="sm" variant={done ? "default" : "outline"} onClick={() => setDone(true)}>Separados (2 dias)</Button>
            </div>
            {isLoading ? <Loader2 className="h-5 w-5 animate-spin mx-auto my-6" /> : orders.length === 0 ? (
              <p className="text-sm text-muted-foreground py-6 text-center">{done ? "Nenhum pedido separado nos últimos 2 dias." : "Nenhum pedido esperando separação."}</p>
            ) : orders.map((o) => (
              <button key={o.id} type="button" className="w-full text-left rounded-md border p-3 hover:bg-muted/50 flex items-center gap-3" onClick={() => openOrder(o)} disabled={busy}>
                <Badge className={`${STATUS[o.picking_status]?.[1]} text-white`}>{STATUS[o.picking_status]?.[0]}</Badge>
                <div className="min-w-0 flex-1">
                  <div className="font-medium">Pedido nº {o.order_number}{o.contact_name ? ` · ${o.contact_name}` : ""}</div>
                  <div className="text-xs text-muted-foreground truncate">{o.items.map((i) => `${Number(i.quantity)}× ${i.description}`).join(", ")}</div>
                </div>
                <span className="text-xs text-muted-foreground">{format(utc(done ? o.picked_at : o.picking_requested_at), "dd/MM HH:mm")}</span>
              </button>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
