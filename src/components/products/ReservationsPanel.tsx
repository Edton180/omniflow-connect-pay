/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Reservas de estoque: separa produto para um cliente (ex.: combinado pelo WhatsApp
 * e ainda não pago) até uma data. O disponível para venda cai; o saldo não. No PDV,
 * ao escolher o cliente, as reservas dele aparecem para entrar na venda.
 */
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { format, addDays } from "date-fns";
import { BookmarkPlus, Loader2, X } from "lucide-react";

const STATUS: Record<string, [string, string]> = {
  active: ["Ativa", "bg-blue-600"],
  converted: ["Vendida", "bg-green-600"],
  cancelled: ["Cancelada", "bg-gray-400"],
  expired: ["Vencida", "bg-amber-500"],
};

const call = async (body: Record<string, unknown>) => {
  const { data, error } = await db.functions.invoke("pdv", { body });
  if (error) throw new Error(error.message);
  return data as any;
};

export function ReservationsPanel({ tenantId, products, reserved }: { tenantId: string | null; products: any[]; reserved: Record<string, number> }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState("active");
  const [creating, setCreating] = useState(false);

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["stock_reservations", tenantId, status],
    queryFn: async () => (await call({ action: "reservations", tenant_id: tenantId, status })).reservations || [],
    enabled: !!tenantId,
  });

  const refresh = () => { qc.invalidateQueries({ queryKey: ["stock_reservations"] }); qc.invalidateQueries({ queryKey: ["stock_overview"] }); };

  const cancel = async (id: string) => {
    try { await call({ action: "reservation_cancel", tenant_id: tenantId, id }); toast.success("Reserva cancelada: o produto voltou a ficar disponível."); refresh(); }
    catch (e: any) { toast.error(e.message); }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="active">Ativas</SelectItem>
            <SelectItem value="converted">Vendidas</SelectItem>
            <SelectItem value="expired">Vencidas</SelectItem>
            <SelectItem value="cancelled">Canceladas</SelectItem>
            <SelectItem value="all">Todas</SelectItem>
          </SelectContent>
        </Select>
        <Button onClick={() => setCreating(true)}><BookmarkPlus className="h-4 w-4 mr-2" /> Nova reserva</Button>
      </div>
      {isLoading ? <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div> : !rows.length ? (
        <Card><CardContent className="p-10 text-center text-muted-foreground">Nenhuma reserva {status === "active" ? "ativa" : "aqui"}. Reserve um produto para um cliente até ele vir buscar ou pagar.</CardContent></Card>
      ) : (
        <Card><CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted text-left"><tr><th className="p-2">Produto</th><th className="p-2">Cliente</th><th className="p-2 text-right">Qtd.</th><th className="p-2">Até</th><th className="p-2">Situação</th><th className="p-2">Obs.</th><th /></tr></thead>
            <tbody>
              {rows.map((r: any) => (
                <tr key={r.id} className="border-t">
                  <td className="p-2">{r.product_name}{r.sku && <span className="text-xs text-muted-foreground"> · {r.sku}</span>}</td>
                  <td className="p-2">{r.contact_name || <span className="text-muted-foreground">—</span>}</td>
                  <td className="p-2 text-right font-semibold">{Number(r.quantity)}</td>
                  <td className="p-2">{r.expires_at ? format(new Date(r.expires_at.slice(0, 10) + "T12:00:00"), "dd/MM/yyyy") : "—"}</td>
                  <td className="p-2"><Badge className={STATUS[r.status]?.[1]}>{STATUS[r.status]?.[0] || r.status}</Badge></td>
                  <td className="p-2 text-xs text-muted-foreground max-w-[200px] truncate" title={r.notes || ""}>{r.notes}</td>
                  <td className="p-2 text-right">{r.status === "active" && <Button size="sm" variant="ghost" onClick={() => cancel(r.id)}><X className="h-4 w-4 mr-1" /> Cancelar</Button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent></Card>
      )}
      {creating && <NewReservation tenantId={tenantId} products={products} reserved={reserved} onClose={() => setCreating(false)} onSaved={refresh} />}
    </div>
  );
}

function NewReservation({ tenantId, products, reserved, onClose, onSaved }: { tenantId: string | null; products: any[]; reserved: Record<string, number>; onClose: () => void; onSaved: () => void }) {
  const [productId, setProductId] = useState("");
  const [contactId, setContactId] = useState("none");
  const [qty, setQty] = useState("1");
  const [until, setUntil] = useState(format(addDays(new Date(), 3), "yyyy-MM-dd"));
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const stockable = useMemo(() => products.filter((p) => !["service", "kit", "variable"].includes(p.product_type) && p.is_active !== false), [products]);
  const product = stockable.find((p) => p.id === productId);
  const available = product ? Number(product.stock_quantity || 0) - (reserved[product.id] || 0) : 0;

  const { data: contacts = [] } = useQuery({
    queryKey: ["reservation_contacts", tenantId],
    queryFn: async () => (await db.from("contacts").select("id, name, phone").eq("tenant_id", tenantId).order("name").limit(500)).data || [],
    enabled: !!tenantId,
  });

  const save = async () => {
    setBusy(true);
    try {
      await call({ action: "reservation_create", tenant_id: tenantId, product_id: productId, quantity: Number(qty.replace(",", ".")),
        contact_id: contactId === "none" ? null : contactId, expires_at: until, notes });
      toast.success("Produto reservado.");
      onSaved();
      onClose();
    } catch (e: any) { toast.error(e.message); }
    setBusy(false);
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Nova reserva</DialogTitle>
          <DialogDescription>O produto fica separado para o cliente até a data escolhida. Depois disso, a reserva vence sozinha.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div><Label>Produto</Label>
            <Select value={productId} onValueChange={setProductId}>
              <SelectTrigger><SelectValue placeholder="Escolha o produto" /></SelectTrigger>
              <SelectContent>{stockable.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}{p.sku ? ` · ${p.sku}` : ""}</SelectItem>)}</SelectContent>
            </Select>
            {product && <p className="mt-1 text-xs text-muted-foreground">Estoque {Number(product.stock_quantity || 0)} · já reservado {reserved[product.id] || 0} · <b>disponível {available}</b></p>}
          </div>
          <div><Label>Cliente</Label>
            <Select value={contactId} onValueChange={setContactId}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="none">Sem cliente</SelectItem>{contacts.map((c: any) => <SelectItem key={c.id} value={c.id}>{c.name || c.phone}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Quantidade</Label><Input inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} /></div>
            <div><Label>Reservado até</Label><Input type="date" value={until} onChange={(e) => setUntil(e.target.value)} /></div>
          </div>
          <div><Label>Observação</Label><Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ex.: paga no Pix e retira sábado" /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Fechar</Button>
          <Button onClick={save} disabled={busy || !productId || !(Number(qty.replace(",", ".")) > 0)}>{busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Reservar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
