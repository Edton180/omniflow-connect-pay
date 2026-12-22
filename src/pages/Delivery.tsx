/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Delivery e retirada no balcão (referência: Sischef). O pedido é uma venda do PDV; aqui fica o
 * andamento (recebido, em preparo, pronto/saiu, entregue) e o cliente recebe cada etapa pelo
 * WhatsApp que a empresa escolher. Ver docs/pdv/delivery.md.
 */
import { semAcento } from "@/lib/utils";
import { usePrompt } from "@/components/common/usePrompt";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useTenantAccess } from "@/hooks/useTenantAccess";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { applyPriceRules } from "@/lib/priceRules";
import { Bike, Clock, Loader2, MapPin, Phone, Plus, Settings2, ShoppingBag, Trash2, X } from "lucide-react";

const brl = (v: number) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const minutes = (iso: string) => Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));

async function pdv<T = any>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.functions.invoke("pdv", { body });
  if (error) throw new Error(error.message);
  return data as T;
}

const METHODS = [
  { value: "pix_manual", label: "Pix" }, { value: "cash", label: "Dinheiro" }, { value: "credit_card", label: "Cartão de crédito" },
  { value: "debit_card", label: "Cartão de débito" }, { value: "transfer", label: "Transferência" },
];
const methodLabel = (m?: string | null) => METHODS.find((x) => x.value === m)?.label || m || "";
const WHATSAPP_TYPES = ["evolution_go", "whatsapp_bob", "waba", "whatsapp", "zapi", "twilio", "telegram"];

const COLUMNS = [
  { status: "received", label: "Recebidos" },
  { status: "preparing", label: "Em preparo" },
  { status: "ready_out", label: "Pronto / saiu para entrega" },
];

type Line = { product_id: string; name: string; quantity: number; price: number; notes: string };
const emptyOrder = { kind: "delivery", customer_name: "", phone: "", address: "", zone_id: "", pay_on_delivery: true, payment_hint: "cash", change_for: "", method: "pix_manual", notes: "" };

export default function Delivery() {
  const [perguntar, janela] = usePrompt();
  const { toast } = useToast();
  const { tenantId } = useTenantAccess();
  const { hasRole } = useAuth();
  const isAdmin = hasRole("tenant_admin") || hasRole("super_admin");
  const queryClient = useQueryClient();
  const [storeId, setStoreId] = useState("");
  const [showDone, setShowDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [order, setOrder] = useState({ ...emptyOrder });
  const [lines, setLines] = useState<Line[]>([]);
  const [search, setSearch] = useState("");
  const [setupOpen, setSetupOpen] = useState(false);
  const [zone, setZone] = useState({ name: "", fee: "", minutes: "" });
  const [courier, setCourier] = useState<Record<string, string>>({});
  const [paying, setPaying] = useState<any>(null);
  const [payMethod, setPayMethod] = useState("cash");
  const [payAmount, setPayAmount] = useState(0);

  const { data: stores = [] } = useQuery({
    queryKey: ["stores", tenantId],
    queryFn: async () => (await db.from("stores").select("*").eq("tenant_id", tenantId).eq("is_active", true).order("name")).data || [],
    enabled: !!tenantId,
  });
  useEffect(() => { if (!storeId && stores.length) setStoreId(stores[0].id); }, [stores, storeId]);
  const { data: products = [] } = useQuery({
    queryKey: ["products_pdv", tenantId],
    queryFn: async () => (await db.from("products").select("*").eq("tenant_id", tenantId).eq("is_active", true).order("name")).data || [],
    enabled: !!tenantId,
  });
  const { data: zones = [] } = useQuery({
    queryKey: ["delivery_zones", tenantId],
    queryFn: async () => (await pdv<{ zones: any[] }>({ action: "delivery_zones", tenant_id: tenantId })).zones,
    enabled: !!tenantId,
  });
  const { data: settings } = useQuery({
    queryKey: ["delivery_settings", tenantId],
    queryFn: async () => (await pdv<{ settings: any }>({ action: "delivery_settings", tenant_id: tenantId })).settings,
    enabled: !!tenantId,
  });
  const { data: channels = [] } = useQuery({
    queryKey: ["channels_delivery", tenantId],
    queryFn: async () => ((await db.from("channels").select("id, name, type, status").eq("tenant_id", tenantId).order("name")).data || [])
      .filter((c: any) => WHATSAPP_TYPES.includes(c.type)),
    enabled: !!tenantId && setupOpen,
  });
  const { data: deliveries = [], isLoading } = useQuery({
    queryKey: ["deliveries", tenantId, storeId, showDone],
    queryFn: async () => (await pdv<{ deliveries: any[] }>({ action: "deliveries", tenant_id: tenantId, store_id: storeId || null, done: showDone })).deliveries,
    enabled: !!tenantId,
    refetchInterval: 15000,
  });

  const run = async (body: Record<string, unknown>, done?: (r: any) => void) => {
    setBusy(true);
    try {
      const r = await pdv({ tenant_id: tenantId, ...body });
      done?.(r);
      queryClient.invalidateQueries({ queryKey: ["deliveries"] });
    } catch (err: any) {
      toast({ title: "Erro", description: err.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const found = useMemo(() => {
    const q = semAcento(search.trim());
    if (!q) return [];
    return products.filter((p: any) => p.product_type !== "variable" && (semAcento(p.name).includes(q) || [p.sku, p.barcode, p.internal_code].some((v) => v && String(v).toLowerCase() === q))).slice(0, 15);
  }, [products, search]);
  const add = (p: any) => {
    setLines((ls) => [...ls, { product_id: p.id, name: p.name, quantity: 1, price: Number(p.unit_price) || 0, notes: "" }]);
    setSearch("");
  };
  const productsById = useMemo(() => Object.fromEntries(products.map((p: any) => [p.id, p])), [products]);
  const itemsTotal = lines.reduce((s, l) => {
    const p = productsById[l.product_id];
    const r = p ? applyPriceRules(p, l.quantity) : null;
    return s + (r ? r.unit_price * l.quantity - r.discount : l.price * l.quantity);
  }, 0);
  const fee = order.kind === "delivery" ? Number(zones.find((z: any) => z.id === order.zone_id)?.fee) || 0 : 0;
  const total = Math.round((itemsTotal + fee) * 100) / 100;

  const create = () => run({
    action: "delivery_create", store_id: storeId || null, kind: order.kind, customer_name: order.customer_name, phone: order.phone,
    address: order.address, zone_id: order.zone_id || null, notes: order.notes, pay_on_delivery: order.pay_on_delivery,
    payment_hint: order.payment_hint, change_for: order.change_for ? Number(order.change_for) : null,
    payments: order.pay_on_delivery ? [] : [{ method: order.method, amount: total }],
    items: lines.map((l) => ({ product_id: l.product_id, quantity: l.quantity, notes: l.notes })),
  }, () => { setNewOpen(false); toast({ title: "Pedido registrado" }); });

  const advance = (d: any) => {
    const next = d.status === "received" ? "preparing" : d.status === "preparing" ? (d.kind === "pickup" ? "ready" : "out") : "delivered";
    if (next === "delivered" && d.pay_on_delivery && !["completed", "delivered"].includes(d.sale_status)) {
      setPaying(d); setPayMethod(d.payment_hint || "cash"); setPayAmount(d.change_for && d.payment_hint === "cash" ? d.change_for : d.total_value);
      return;
    }
    run({ action: "delivery_status", id: d.id, status: next, ...(next === "out" ? { courier_name: courier[d.id] || "" } : {}) });
  };
  const nextLabel = (d: any) => d.status === "received" ? "Começar preparo" : d.status === "preparing" ? (d.kind === "pickup" ? "Pronto para retirar" : "Saiu para entrega") : "Entregue";

  const Card = ({ d }: { d: any }) => (
    <div className="space-y-1 rounded-lg border bg-card p-3 text-sm shadow-sm">
      <div className="flex items-center justify-between">
        <span className="font-bold">Nº {d.order_number}</span>
        <Badge variant={d.kind === "pickup" ? "secondary" : "default"}>{d.kind === "pickup" ? "Retirada" : "Entrega"}</Badge>
      </div>
      {(d.customer_name || d.phone) && <p className="flex items-center gap-1"><Phone className="h-3 w-3" /> {d.customer_name} {d.phone}</p>}
      {d.address && <p className="flex items-start gap-1 text-xs"><MapPin className="mt-0.5 h-3 w-3 shrink-0" /> {d.address}{d.zone_name ? ` · ${d.zone_name}` : ""}</p>}
      <ul className="text-xs text-muted-foreground">{d.items.map((i: any, n: number) => <li key={n}>{i.quantity} × {i.description}</li>)}</ul>
      {d.notes && <p className="text-xs">Obs.: {d.notes}</p>}
      <p className="font-semibold">{brl(d.total_value)} · {d.pay_on_delivery && !["completed", "delivered"].includes(d.sale_status)
        ? <span className="text-amber-600">paga na entrega ({methodLabel(d.payment_hint)}{d.change_for ? `, troco para ${brl(d.change_for)}` : ""})</span>
        : <span className="text-green-600">pago</span>}</p>
      <p className="flex items-center gap-1 text-xs text-muted-foreground"><Clock className="h-3 w-3" /> {minutes(d.created_at)} min{d.courier_name ? ` · 🛵 ${d.courier_name}` : ""}</p>
      {!["delivered", "cancelled"].includes(d.status) && (
        <div className="space-y-2 pt-1">
          {d.status === "preparing" && d.kind === "delivery" && (
            <Input className="h-8" placeholder="Entregador (opcional)" value={courier[d.id] || ""} onChange={(e) => setCourier({ ...courier, [d.id]: e.target.value })} />
          )}
          <div className="flex gap-2">
            <Button size="sm" className="flex-1" disabled={busy} onClick={() => advance(d)}>{nextLabel(d)}</Button>
            <Button size="sm" variant="ghost" className="text-destructive" title="Cancelar pedido" disabled={busy}
              onClick={async () => { const reason = await perguntar("Motivo do cancelamento do pedido", { minimo: 0, placeholder: "Opcional", confirmar: "Cancelar pedido" }); if (reason !== null) run({ action: "delivery_status", id: d.id, status: "cancelled", reason }); }}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
      {d.status === "cancelled" && <Badge variant="destructive">Cancelado</Badge>}
    </div>
  );

  return (
    <AppLayout>
      {janela}
      <div className="space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="flex items-center gap-2 text-xl font-bold"><Bike className="h-5 w-5 text-primary" /> Delivery e retirada</h1>
          <div className="flex flex-wrap items-center gap-2">
            {stores.length > 1 && (
              <Select value={storeId} onValueChange={setStoreId}>
                <SelectTrigger className="h-9 w-44"><SelectValue placeholder="Loja" /></SelectTrigger>
                <SelectContent>{stores.map((s: any) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
              </Select>
            )}
            <span className="flex items-center gap-2 text-sm"><Switch checked={showDone} onCheckedChange={setShowDone} /> Encerrados hoje</span>
            <Button variant="outline" onClick={() => setSetupOpen(true)}><Settings2 className="mr-1 h-4 w-4" /> Bairros e avisos</Button>
            <Button onClick={() => { setOrder({ ...emptyOrder }); setLines([]); setNewOpen(true); }}><Plus className="mr-1 h-4 w-4" /> Novo pedido</Button>
          </div>
        </div>

        {isLoading ? <Loader2 className="mx-auto h-8 w-8 animate-spin" /> : showDone ? (
          deliveries.length ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{deliveries.map((d: any) => <Card key={d.id} d={d} />)}</div>
            : <p className="py-12 text-center text-muted-foreground">Nenhum pedido encerrado hoje.</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-3">
            {COLUMNS.map((c) => {
              const list = deliveries.filter((d: any) => c.status === "ready_out" ? ["ready", "out"].includes(d.status) : d.status === c.status);
              return (
                <div key={c.status} className="space-y-2 rounded-xl bg-muted/40 p-2">
                  <p className="px-1 text-sm font-semibold">{c.label} ({list.length})</p>
                  {list.map((d: any) => <Card key={d.id} d={d} />)}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Novo pedido */}
      <Dialog open={newOpen} onOpenChange={setNewOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader><DialogTitle className="flex items-center gap-2"><ShoppingBag className="h-5 w-5" /> Novo pedido</DialogTitle>
            <DialogDescription>Com o telefone, o cliente recebe cada etapa pelo WhatsApp.</DialogDescription></DialogHeader>
          <div className="space-y-3">
            <div className="flex gap-2">
              <Button variant={order.kind === "delivery" ? "default" : "outline"} onClick={() => setOrder({ ...order, kind: "delivery" })}>Entrega</Button>
              <Button variant={order.kind === "pickup" ? "default" : "outline"} onClick={() => setOrder({ ...order, kind: "pickup" })}>Retirada no balcão</Button>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1"><Label htmlFor="dl-name" className="text-xs">Cliente</Label><Input id="dl-name" value={order.customer_name} onChange={(e) => setOrder({ ...order, customer_name: e.target.value })} /></div>
              <div className="space-y-1"><Label htmlFor="dl-phone" className="text-xs">WhatsApp / telefone</Label><Input id="dl-phone" inputMode="tel" value={order.phone} onChange={(e) => setOrder({ ...order, phone: e.target.value })} /></div>
            </div>
            {order.kind === "delivery" && (
              <div className="grid gap-2 sm:grid-cols-3">
                <div className="space-y-1 sm:col-span-2"><Label htmlFor="dl-address" className="text-xs">Endereço</Label><Input id="dl-address" value={order.address} onChange={(e) => setOrder({ ...order, address: e.target.value })} /></div>
                <div className="space-y-1"><Label className="text-xs">Bairro (taxa)</Label>
                  <Select value={order.zone_id || "none"} onValueChange={(v) => setOrder({ ...order, zone_id: v === "none" ? "" : v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="none">Sem taxa</SelectItem>{zones.filter((z: any) => z.is_active).map((z: any) => <SelectItem key={z.id} value={z.id}>{z.name} · {brl(z.fee)}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              </div>
            )}
            <div className="relative">
              <Input placeholder="Buscar produto" value={search} onChange={(e) => setSearch(e.target.value)} />
              {found.length > 0 && (
                <div className="absolute z-10 mt-1 max-h-56 w-full overflow-y-auto rounded-md border bg-popover">
                  {found.map((p: any) => <button key={p.id} type="button" onClick={() => add(p)} className="flex w-full justify-between px-2 py-1.5 text-left text-sm hover:bg-accent"><span>{p.name}</span><span>{brl(p.unit_price)}</span></button>)}
                </div>
              )}
            </div>
            {lines.map((l, n) => (
              <div key={n} className="flex items-center gap-2">
                <Input type="number" min="1" className="h-8 w-16" value={l.quantity} onChange={(e) => setLines(lines.map((x, i) => i === n ? { ...x, quantity: Math.max(1, Number(e.target.value) || 1) } : x))} />
                <span className="min-w-0 flex-1 truncate text-sm">{l.name}</span>
                <Input className="h-8 w-40" placeholder="Observação" value={l.notes} onChange={(e) => setLines(lines.map((x, i) => i === n ? { ...x, notes: e.target.value } : x))} />
                <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Remover" onClick={() => setLines(lines.filter((_, i) => i !== n))}><Trash2 className="h-4 w-4" /></Button>
              </div>
            ))}
            <Input placeholder="Observação do pedido" value={order.notes} onChange={(e) => setOrder({ ...order, notes: e.target.value })} />
            <div className="rounded-lg border p-3 text-sm">
              {fee > 0 && <div className="flex justify-between"><span>Taxa de entrega</span><span>{brl(fee)}</span></div>}
              <div className="flex justify-between text-base font-bold"><span>Total</span><span>{brl(total)}</span></div>
              <div className="mt-2 flex items-center gap-2"><Switch checked={order.pay_on_delivery} onCheckedChange={(v) => setOrder({ ...order, pay_on_delivery: v })} /> Paga na entrega / retirada</div>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <Select value={order.pay_on_delivery ? order.payment_hint : order.method} onValueChange={(v) => setOrder(order.pay_on_delivery ? { ...order, payment_hint: v } : { ...order, method: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{METHODS.map((m) => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}</SelectContent>
                </Select>
                {order.pay_on_delivery && order.payment_hint === "cash" && <Input type="number" min="0" placeholder="Troco para (R$)" value={order.change_for} onChange={(e) => setOrder({ ...order, change_for: e.target.value })} />}
              </div>
              {!order.pay_on_delivery && <p className="mt-1 text-xs text-muted-foreground">Pago agora: entra no caixa aberto da loja.</p>}
            </div>
            <Button className="w-full" disabled={busy || !lines.length} onClick={create}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Registrar pedido</Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Pagamento na entrega */}
      <Dialog open={!!paying} onOpenChange={(o) => !o && setPaying(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Receber o pedido Nº {paying?.order_number}</DialogTitle><DialogDescription>Total {brl(paying?.total_value)}. O pagamento entra no caixa aberto.</DialogDescription></DialogHeader>
          <div className="space-y-3">
            <Select value={payMethod} onValueChange={setPayMethod}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{METHODS.map((m) => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}</SelectContent>
            </Select>
            <div className="space-y-1"><Label className="text-xs">Valor recebido</Label><Input type="number" min="0" step="0.01" value={payAmount} onChange={(e) => setPayAmount(Number(e.target.value))} /></div>
            {payMethod === "cash" && payAmount > (paying?.total_value || 0) && <p className="text-sm">Troco: {brl(payAmount - paying.total_value)}</p>}
            <Button className="w-full" disabled={busy || payAmount + 0.009 < (paying?.total_value || 0)}
              onClick={() => run({ action: "delivery_status", id: paying.id, status: "delivered", payments: [{ method: payMethod, amount: payAmount }] }, () => setPaying(null))}>
              Confirmar entrega
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Bairros e avisos */}
      <Dialog open={setupOpen} onOpenChange={setSetupOpen}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader><DialogTitle>Bairros e avisos</DialogTitle><DialogDescription>Taxa de entrega por bairro e por qual WhatsApp o cliente recebe os avisos.</DialogDescription></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <p className="text-sm font-semibold">Avisos ao cliente</p>
              <span className="flex items-center gap-2 text-sm"><Switch checked={settings?.delivery_notify ?? true} disabled={!isAdmin}
                onCheckedChange={(v) => run({ action: "delivery_settings_save", delivery_notify: v, delivery_channel_id: settings?.delivery_channel_id || null }, () => queryClient.invalidateQueries({ queryKey: ["delivery_settings"] }))} /> Avisar cada etapa pelo WhatsApp</span>
              <Select value={settings?.delivery_channel_id || "auto"} disabled={!isAdmin}
                onValueChange={(v) => run({ action: "delivery_settings_save", delivery_notify: settings?.delivery_notify ?? true, delivery_channel_id: v === "auto" ? null : v }, () => queryClient.invalidateQueries({ queryKey: ["delivery_settings"] }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">Automático (o da última conversa do cliente)</SelectItem>
                  {channels.map((c: any) => <SelectItem key={c.id} value={c.id}>{c.name}{c.status !== "active" ? " (desconectado)" : ""}</SelectItem>)}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">Funciona com qualquer WhatsApp conectado em Canais: API BOB, Evolution Go, WhatsApp oficial, Z-API, Twilio (e Telegram).</p>
            </div>
            <div className="space-y-2">
              <p className="text-sm font-semibold">Bairros</p>
              {zones.map((z: any) => (
                <div key={z.id} className="flex items-center justify-between rounded border px-2 py-1 text-sm">
                  <span>{z.name} · {brl(z.fee)}{z.minutes ? ` · ${z.minutes} min` : ""}</span>
                  {isAdmin && <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Excluir ${z.name}`} onClick={() => run({ action: "delivery_zone_delete", id: z.id }, () => queryClient.invalidateQueries({ queryKey: ["delivery_zones"] }))}><Trash2 className="h-4 w-4" /></Button>}
                </div>
              ))}
              {isAdmin ? (
                <div className="flex gap-2">
                  <Input placeholder="Bairro" value={zone.name} onChange={(e) => setZone({ ...zone, name: e.target.value })} />
                  <Input type="number" min="0" step="0.5" placeholder="Taxa" className="w-24" value={zone.fee} onChange={(e) => setZone({ ...zone, fee: e.target.value })} />
                  <Input type="number" min="1" placeholder="Min." className="w-20" value={zone.minutes} onChange={(e) => setZone({ ...zone, minutes: e.target.value })} />
                  <Button disabled={busy || !zone.name.trim()} onClick={() => run({ action: "delivery_zone_save", name: zone.name, fee: Number(zone.fee) || 0, minutes: Number(zone.minutes) || null },
                    () => { setZone({ name: "", fee: "", minutes: "" }); queryClient.invalidateQueries({ queryKey: ["delivery_zones"] }); })}>Adicionar</Button>
                </div>
              ) : <p className="text-xs text-muted-foreground">Só o administrador da empresa muda os bairros e os avisos.</p>}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
