/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */
import { useState } from "react";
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
import { Ban, Check, Factory, ListTree, Loader2, Plus, Trash2 } from "lucide-react";

type RecipeItem = { product_id: string; name?: string; quantity: number | string; cost_price?: number; stock_quantity?: number; unit?: string };
type Order = { id: string; number: number; product_id: string; product_name: string; store_name?: string; quantity: number; status: "planned" | "done" | "cancelled";
  unit_cost?: number; notes?: string; created_at: string; finished_at?: string; components?: { name: string; quantity: number; unit_cost: number }[] | null };

const call = async (body: Record<string, unknown>) => {
  const { data, error } = await db.functions.invoke("pdv", { body });
  if (error) throw new Error(error.message);
  return data;
};
const money = (v: number) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const utc = (s?: string) => (s ? new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : s.replace(" ", "T") + "Z") : new Date());
const STATUS: Record<string, [string, string]> = { planned: ["Planejada", "bg-blue-600"], done: ["Concluída", "bg-green-600"], cancelled: ["Cancelada", "bg-muted-foreground"] };
const simple = (p: any) => !["service", "kit", "variable"].includes(p.product_type);

/** Produção: ficha técnica dos produtos fabricados e ordens de produção. */
export function ProductionPanel({ tenantId, products, stores, isAdmin }: { tenantId: string | null; products: any[]; stores: { id: string; name: string }[]; isAdmin: boolean }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState("planned");
  const [recipeFor, setRecipeFor] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);

  const { data: orders = [], isLoading } = useQuery({
    queryKey: ["production_orders", tenantId, status],
    enabled: !!tenantId,
    queryFn: async () => ((await call({ action: "production_orders", tenant_id: tenantId, status: status === "all" ? null : status })).orders || []) as Order[],
  });
  const { data: producible = [] } = useQuery({
    queryKey: ["producible", tenantId],
    enabled: !!tenantId,
    queryFn: async () => (await call({ action: "producible", tenant_id: tenantId })).products || [],
  });
  const refresh = () => { qc.invalidateQueries({ queryKey: ["production_orders"] }); qc.invalidateQueries({ queryKey: ["producible"] }); qc.invalidateQueries({ queryKey: ["products"] }); };
  const act = async (body: Record<string, unknown>, ok: string) => {
    setBusy(true);
    try { await call({ tenant_id: tenantId, ...body }); toast.success(ok); refresh(); return true; }
    catch (e) { toast.error((e as Error).message); return false; }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="w-40 h-9"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="planned">Planejadas</SelectItem><SelectItem value="done">Concluídas</SelectItem>
            <SelectItem value="cancelled">Canceladas</SelectItem><SelectItem value="all">Todas</SelectItem>
          </SelectContent>
        </Select>
        <div className="ml-auto flex gap-2">
          {isAdmin && <Button variant="outline" onClick={() => setRecipeFor("")}><ListTree className="h-4 w-4 mr-1" />Ficha técnica</Button>}
          <Button onClick={() => setCreating(true)} disabled={producible.length === 0} title={producible.length === 0 ? "Cadastre a ficha técnica de um produto primeiro" : undefined}><Plus className="h-4 w-4 mr-1" />Nova ordem de produção</Button>
        </div>
      </div>
      {producible.length === 0 && <p className="text-sm text-muted-foreground">Para produzir, cadastre a <b>ficha técnica</b> do produto: os insumos e quanto vai de cada um em uma unidade. A ordem de produção baixa os insumos e dá entrada no produto pronto, com o custo calculado.</p>}
      {isLoading ? <Loader2 className="h-5 w-5 animate-spin mx-auto my-6" /> : orders.length === 0 ? (
        <p className="text-sm text-muted-foreground py-6 text-center">Nenhuma ordem {status === "planned" ? "planejada" : "aqui"}.</p>
      ) : (
        <div className="grid gap-2 md:grid-cols-2">
          {orders.map((o) => (
            <Card key={o.id}><CardContent className="p-3 space-y-2">
              <div className="flex items-center gap-2">
                <Badge className={`${STATUS[o.status][1]} text-white`}>{STATUS[o.status][0]}</Badge>
                <span className="font-medium">Nº {o.number} · {Number(o.quantity)} × {o.product_name}</span>
              </div>
              <div className="text-xs text-muted-foreground">
                {format(utc(o.created_at), "dd/MM/yyyy")}{o.store_name ? ` · ${o.store_name}` : ""}{o.status === "done" && o.unit_cost != null ? ` · custo ${money(Number(o.unit_cost))}/un.` : ""}
                {o.finished_at ? ` · concluída ${format(utc(o.finished_at), "dd/MM HH:mm")}` : ""}
              </div>
              {o.notes && <p className="text-xs">{o.notes}</p>}
              {o.status === "done" && o.components && <p className="text-xs text-muted-foreground">Baixou: {o.components.map((c) => `${c.quantity} ${c.name}`).join(", ")}</p>}
              {o.status === "planned" && (
                <div className="flex gap-2">
                  <Button size="sm" disabled={busy} onClick={() => act({ action: "production_finish", id: o.id }, `Produção nº ${o.number} concluída: insumos baixados e produto no estoque.`)}><Check className="h-4 w-4 mr-1" />Concluir</Button>
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => act({ action: "production_cancel", id: o.id }, "Ordem cancelada.")}><Ban className="h-4 w-4 mr-1" />Cancelar</Button>
                </div>
              )}
            </CardContent></Card>
          ))}
        </div>
      )}
      {recipeFor !== null && <RecipeDialog tenantId={tenantId} products={products} initial={recipeFor} onClose={() => { setRecipeFor(null); refresh(); }} />}
      {creating && <CreateDialog products={producible} stores={stores} busy={busy} onClose={() => setCreating(false)}
        onSave={async (b) => { if (await act({ action: "production_create", ...b }, "Ordem de produção criada.")) setCreating(false); }} />}
    </div>
  );
}

function RecipeDialog({ tenantId, products, initial, onClose }: { tenantId: string | null; products: any[]; initial: string; onClose: () => void }) {
  const [productId, setProductId] = useState(initial);
  const [items, setItems] = useState<RecipeItem[]>([]);
  const [pick, setPick] = useState("");
  const [busy, setBusy] = useState(false);
  const load = async (id: string) => {
    setProductId(id);
    if (!id) return setItems([]);
    try { setItems(((await call({ action: "recipe_get", tenant_id: tenantId, product_id: id })).recipe?.items || []) as RecipeItem[]); }
    catch (e) { toast.error((e as Error).message); }
  };
  const byId = (id: string) => products.find((p) => p.id === id);
  const cost = items.reduce((s, i) => s + Number(byId(i.product_id)?.cost_price ?? i.cost_price ?? 0) * (Number(String(i.quantity).replace(",", ".")) || 0), 0);
  const save = async () => {
    setBusy(true);
    try {
      await call({ action: "recipe_save", tenant_id: tenantId, product_id: productId, items: items.map((i) => ({ product_id: i.product_id, quantity: Number(String(i.quantity).replace(",", ".")) })) });
      toast.success("Ficha técnica salva."); onClose();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Ficha técnica</DialogTitle>
          <DialogDescription>Os insumos de <b>uma unidade</b> do produto fabricado. Diferente do kit, o produto pronto tem estoque próprio.</DialogDescription>
        </DialogHeader>
        <div className="space-y-1"><Label>Produto fabricado</Label>
          <Select value={productId || undefined} onValueChange={load}>
            <SelectTrigger><SelectValue placeholder="Escolha o produto" /></SelectTrigger>
            <SelectContent>{products.filter(simple).map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        {productId && (
          <>
            <table className="w-full text-sm">
              <thead className="text-left text-muted-foreground"><tr><th className="p-1">Insumo</th><th className="p-1 w-28">Quantidade</th><th className="p-1 text-right">Custo</th><th className="w-8" /></tr></thead>
              <tbody>
                {items.map((i, idx) => (
                  <tr key={i.product_id} className="border-t">
                    <td className="p-1">{byId(i.product_id)?.name || i.name}</td>
                    <td className="p-1"><Input className="h-8" inputMode="decimal" value={String(i.quantity)} onChange={(e) => setItems(items.map((x, j) => (j === idx ? { ...x, quantity: e.target.value } : x)))} /></td>
                    <td className="p-1 text-right">{money(Number(byId(i.product_id)?.cost_price ?? i.cost_price ?? 0))}</td>
                    <td><Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setItems(items.filter((_, j) => j !== idx))}><Trash2 className="h-4 w-4" /></Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex gap-2">
              <Select value={pick} onValueChange={(v) => { if (!items.some((i) => i.product_id === v)) setItems([...items, { product_id: v, quantity: 1 }]); setPick(""); }}>
                <SelectTrigger className="flex-1"><SelectValue placeholder="+ Adicionar insumo" /></SelectTrigger>
                <SelectContent>{products.filter((p) => simple(p) && p.id !== productId).map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <p className="text-sm">Custo de uma unidade pelos insumos: <b>{money(cost)}</b></p>
          </>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Fechar</Button>
          <Button disabled={busy || !productId} onClick={save}>{busy && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}Salvar ficha técnica</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CreateDialog({ products, stores, busy, onClose, onSave }: { products: any[]; stores: { id: string; name: string }[]; busy: boolean; onClose: () => void; onSave: (b: Record<string, unknown>) => void }) {
  const [f, setF] = useState({ product_id: "", quantity: "1", store_id: "none", notes: "" });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Factory className="h-5 w-5" />Nova ordem de produção</DialogTitle>
          <DialogDescription>Ao concluir, os insumos da ficha técnica são baixados e o produto pronto entra no estoque.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1"><Label>Produto</Label>
            <Select value={f.product_id || undefined} onValueChange={(v) => setF({ ...f, product_id: v })}>
              <SelectTrigger><SelectValue placeholder="Escolha" /></SelectTrigger>
              <SelectContent>{products.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1"><Label>Quantidade a produzir</Label><Input inputMode="decimal" value={f.quantity} onChange={(e) => setF({ ...f, quantity: e.target.value })} /></div>
          {stores.length > 0 && (
            <div className="space-y-1"><Label>Loja</Label>
              <Select value={f.store_id} onValueChange={(v) => setF({ ...f, store_id: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="none">Estoque geral</SelectItem>{stores.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
          <div className="space-y-1"><Label>Observação</Label><Textarea rows={2} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Fechar</Button>
          <Button disabled={busy || !f.product_id} onClick={() => onSave({ product_id: f.product_id, quantity: Number(f.quantity.replace(",", ".")), store_id: f.store_id === "none" ? null : f.store_id, notes: f.notes })}>
            {busy && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}Criar ordem
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
