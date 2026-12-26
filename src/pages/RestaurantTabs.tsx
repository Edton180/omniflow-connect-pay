/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Mesas e comandas (restaurante, bar, lanchonete). O garçom abre a mesa e lança os itens com
 * observação; a cozinha acompanha em /pdv/cozinha; o caixa fecha a conta com taxa de serviço e
 * divisão por pessoa, e a mesa vira uma venda normal do PDV. Ver docs/pdv/mesas-e-comandas.md.
 */
import { semAcento } from "@/lib/utils";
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
import { db } from "@/lib/db";
import { promoLabel } from "@/lib/priceRules";
import { SaleCompletedDialog } from "@/components/serviceOrders/SaleCompletedDialog";
import { MenuQrDialog, MenuRequestsPanel } from "@/components/serviceOrders/MenuRequests";
import { useAuth } from "@/hooks/useAuth";
import { ArrowLeftRight, ChefHat, Clock, Loader2, Plus, Printer, QrCode, Search, Trash2, Users, UtensilsCrossed, X } from "lucide-react";
import { Link } from "react-router-dom";

const brl = (v: number) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const minutes = (iso: string) => Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));

async function pdv<T = any>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.functions.invoke("pdv", { body });
  if (error) throw new Error(error.message);
  return data as T;
}

const STATUS: Record<string, { label: string; className: string }> = {
  pending: { label: "Na fila", className: "bg-amber-500" },
  preparing: { label: "Preparando", className: "bg-blue-600" },
  ready: { label: "Pronto", className: "bg-green-600" },
  delivered: { label: "Entregue", className: "bg-muted-foreground" },
  cancelled: { label: "Cancelado", className: "bg-destructive" },
};

const METHODS = [
  { value: "pix_manual", label: "Pix" }, { value: "cash", label: "Dinheiro" }, { value: "credit_card", label: "Cartão de crédito" },
  { value: "debit_card", label: "Cartão de débito" }, { value: "pix_gateway", label: "Pix (gateway)" }, { value: "transfer", label: "Transferência" },
  { value: "store_credit", label: "Crédito na loja" },
];

export default function RestaurantTabs() {
  const { toast } = useToast();
  const { tenantId } = useTenantAccess();
  const { hasRole } = useAuth();
  const queryClient = useQueryClient();
  const [storeId, setStoreId] = useState("");
  const [qrOpen, setQrOpen] = useState(false);
  const [openNew, setOpenNew] = useState(false);
  const [newTab, setNewTab] = useState({ kind: "table", number: "", people: 1 });
  const [current, setCurrent] = useState<any>(null);
  const [search, setSearch] = useState("");
  const [qty, setQty] = useState(1);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [closing, setClosing] = useState(false);
  const [serviceFee, setServiceFee] = useState(true);
  const [discount, setDiscount] = useState(0);
  const [payments, setPayments] = useState<{ method: string; amount: number }[]>([]);
  const [transferTo, setTransferTo] = useState("");
  const [completed, setCompleted] = useState<any>(null);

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
  const { data: waiters = [] } = useQuery({
    queryKey: ["profiles_tabs", tenantId],
    queryFn: async () => (await db.from("profiles").select("id, full_name").eq("tenant_id", tenantId).order("full_name")).data || [],
    enabled: !!tenantId,
  });
  const { data: settings } = useQuery({
    queryKey: ["pdv_settings", tenantId],
    queryFn: async () => (await pdv<{ settings: any }>({ action: "settings", tenant_id: tenantId })).settings,
    enabled: !!tenantId,
  });
  const { data: tenant } = useQuery({
    queryKey: ["tenant_pdv", tenantId],
    queryFn: async () => (await db.from("tenants").select("*").eq("id", tenantId).single()).data,
    enabled: !!tenantId,
  });
  const { data: fiscalConfig } = useQuery({
    queryKey: ["fiscal_config", tenantId],
    queryFn: async () => (await db.from("fiscal_config").select("*").eq("tenant_id", tenantId).is("store_id", null).maybeSingle()).data,
    enabled: !!tenantId,
  });
  const { data: tabs = [], isLoading, refetch } = useQuery({
    queryKey: ["pdv_tabs", tenantId, storeId],
    queryFn: async () => (await pdv<{ tabs: any[] }>({ action: "tabs", tenant_id: tenantId, store_id: storeId || null })).tabs,
    enabled: !!tenantId,
    refetchInterval: 15000,
  });

  const run = async (body: Record<string, unknown>, done?: (r: any) => void) => {
    setBusy(true);
    try {
      const r = await pdv({ tenant_id: tenantId, ...body });
      if (r.tab) setCurrent(r.tab);
      done?.(r);
      queryClient.invalidateQueries({ queryKey: ["pdv_tabs"] });
    } catch (err: any) {
      toast({ title: "Erro", description: err.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const filtered = useMemo(() => {
    const q = semAcento(search.trim());
    if (!q) return [];
    return products.filter((p: any) => p.product_type !== "variable" && (semAcento(p.name).includes(q) || [p.sku, p.barcode, p.internal_code].some((v) => v && String(v).toLowerCase() === q))).slice(0, 20);
  }, [products, search]);

  const addProduct = (p: any) => run({ action: "tab_add_items", id: current.id, items: [{ product_id: p.id, quantity: qty, notes }] }, () => {
    setSearch(""); setQty(1); setNotes("");
    toast({ title: p.kitchen ? "Pedido enviado para a cozinha" : "Item lançado", description: `${qty} × ${p.name}` });
  });

  // Conta: total com taxa de serviço e valor por pessoa
  const activeItems = (current?.items || []).filter((i: any) => i.kitchen_status !== "cancelled");
  const subtotal = Number(current?.bill_subtotal ?? current?.total) || 0;
  const feePercent = Number(settings?.service_fee_percent) || 0;
  const fee = serviceFee ? Math.round(subtotal * feePercent) / 100 : 0; // mesmo arredondamento do servidor
  const total = Math.max(0, subtotal + fee - discount);
  const people = Math.max(1, Number(current?.people) || 1);
  const paid = payments.reduce((s, p) => s + (Number(p.amount) || 0), 0);

  const startClose = () => {
    setClosing(true); setDiscount(0); setServiceFee(feePercent > 0);
    setPayments([]);
  };
  const addPayment = (method: string) => {
    const rest = Math.max(0, Math.round((total - paid) * 100) / 100);
    if (rest > 0) setPayments([...payments, { method, amount: rest }]);
  };
  const confirmClose = () => run({ action: "tab_close", id: current.id, service_fee: serviceFee, discount, payments }, (r) => {
    setClosing(false); setCurrent(null);
    setCompleted(r.sale);
    toast({ title: "Conta fechada", description: `${r.sale.title}: ${brl(r.sale.total_value)}` });
  });

  // Pré-conta para levar à mesa (não fiscal)
  const printBill = () => {
    if (!current) return;
    const w = window.open("", "_blank", "width=380,height=600");
    if (!w) return;
    const esc = (s: string) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c] as string));
    const rows = activeItems.map((i: any) => `<tr><td>${Number(i.quantity).toLocaleString("pt-BR")} ${esc(i.description)}</td><td style="text-align:right">${brl(i.quantity * i.unit_price)}</td></tr>`).join("");
    const feeRow = feePercent > 0 ? `<tr><td>Taxa de serviço (${feePercent}%) opcional</td><td style="text-align:right">${brl(Math.round(subtotal * feePercent) / 100)}</td></tr>` : "";
    const withFee = subtotal + (feePercent > 0 ? Math.round(subtotal * feePercent) / 100 : 0);
    w.document.write(`<html><head><title>Pré-conta</title><style>body{font-family:monospace;font-size:12px;width:72mm}table{width:100%}h3{text-align:center}</style></head><body>
      <h3>${esc(tenant?.name || "")}</h3><p>${current.kind === "tab" ? "Comanda" : "Mesa"} ${esc(current.number)} · ${people} pessoa(s)<br/>${new Date().toLocaleString("pt-BR")}</p>
      <table>${rows}${feeRow}</table><hr/><p><b>Total: ${brl(withFee)}</b>${people > 1 ? `<br/>Por pessoa: ${brl(withFee / people)}` : ""}</p>
      <p style="text-align:center">Não é documento fiscal</p><script>window.print()</script></body></html>`);
    w.document.close();
  };

  const tables = tabs.filter((t: any) => t.kind === "table");
  const comandas = tabs.filter((t: any) => t.kind === "tab");

  const TabCard = ({ t }: { t: any }) => (
    <button type="button" onClick={() => { setCurrent(t); setClosing(false); run({ action: "tab_get", id: t.id }); }} className="rounded-xl border-2 border-primary/40 bg-card p-3 text-left hover:border-primary hover:shadow-md">
      <div className="flex items-center justify-between">
        <span className="text-2xl font-bold">{t.number}</span>
        {t.ready_count > 0 && <Badge className="bg-green-600 text-white">{t.ready_count} pronto</Badge>}
      </div>
      <p className="text-sm font-semibold">{brl(t.total)}</p>
      <p className="flex items-center gap-1 text-xs text-muted-foreground"><Clock className="h-3 w-3" /> {minutes(t.opened_at)} min · <Users className="h-3 w-3" /> {t.people}</p>
      {t.waiter_name && <p className="truncate text-xs text-muted-foreground">{t.waiter_name}</p>}
      {t.pending_count > 0 && <p className="text-xs text-amber-600">{t.pending_count} na cozinha</p>}
    </button>
  );

  return (
    <AppLayout>
      <div className="space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="flex items-center gap-2 text-xl font-bold"><UtensilsCrossed className="h-5 w-5 text-primary" /> Mesas e comandas</h1>
          <div className="flex flex-wrap items-center gap-2">
            {stores.length > 1 && (
              <Select value={storeId} onValueChange={setStoreId}>
                <SelectTrigger className="h-9 w-44"><SelectValue placeholder="Loja" /></SelectTrigger>
                <SelectContent>{stores.map((s: any) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
              </Select>
            )}
            <Button variant="outline" onClick={() => setQrOpen(true)}><QrCode className="mr-1 h-4 w-4" /> Cardápio QR</Button>
            <Button variant="outline" asChild><Link to="/pdv/cozinha"><ChefHat className="mr-1 h-4 w-4" /> Cozinha</Link></Button>
            <Button onClick={() => { setNewTab({ kind: "table", number: "", people: 1 }); setOpenNew(true); }}><Plus className="mr-1 h-4 w-4" /> Abrir mesa ou comanda</Button>
          </div>
        </div>

        {tenantId && <MenuRequestsPanel tenantId={tenantId} storeId={storeId} onAccepted={(tab) => { setCurrent(tab); setClosing(false); }} />}

        {isLoading ? <Loader2 className="mx-auto h-8 w-8 animate-spin" /> : tabs.length === 0 ? (
          <p className="py-12 text-center text-muted-foreground">Nenhuma mesa aberta. Clique em "Abrir mesa ou comanda".</p>
        ) : (
          <>
            {tables.length > 0 && <div><p className="mb-2 text-sm font-semibold">Mesas ({tables.length})</p><div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">{tables.map((t: any) => <TabCard key={t.id} t={t} />)}</div></div>}
            {comandas.length > 0 && <div><p className="mb-2 text-sm font-semibold">Comandas ({comandas.length})</p><div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">{comandas.map((t: any) => <TabCard key={t.id} t={t} />)}</div></div>}
          </>
        )}
      </div>

      {tenantId && <MenuQrDialog open={qrOpen} onOpenChange={setQrOpen} tenantId={tenantId} storeId={storeId}
        storeName={stores.find((x: any) => x.id === storeId)?.name} isAdmin={hasRole("tenant_admin") || hasRole("super_admin")} />}

      {/* Abrir mesa */}
      <Dialog open={openNew} onOpenChange={setOpenNew}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Abrir mesa ou comanda</DialogTitle><DialogDescription>Comanda é o cartão numerado do cliente (balcão, bar, praça de alimentação).</DialogDescription></DialogHeader>
          <div className="space-y-3">
            <Select value={newTab.kind} onValueChange={(v) => setNewTab({ ...newTab, kind: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="table">Mesa</SelectItem><SelectItem value="tab">Comanda</SelectItem></SelectContent>
            </Select>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1"><Label className="text-xs">Número</Label><Input autoFocus value={newTab.number} onChange={(e) => setNewTab({ ...newTab, number: e.target.value })} /></div>
              <div className="space-y-1"><Label className="text-xs">Pessoas</Label><Input type="number" min="1" value={newTab.people} onChange={(e) => setNewTab({ ...newTab, people: Number(e.target.value) })} /></div>
            </div>
            <Button className="w-full" disabled={busy || !newTab.number.trim()} onClick={() => run({ action: "tab_open", store_id: storeId || null, ...newTab }, () => setOpenNew(false))}>Abrir</Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Mesa aberta */}
      <Dialog open={!!current} onOpenChange={(o) => { if (!o) { setCurrent(null); refetch(); } }}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          {current && (
            <>
              <DialogHeader>
                <DialogTitle>{current.kind === "tab" ? "Comanda" : "Mesa"} {current.number}</DialogTitle>
                <DialogDescription>Aberta há {minutes(current.opened_at)} min · {brl(current.total)}</DialogDescription>
              </DialogHeader>

              {!closing ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <div className="space-y-1"><Label className="text-xs">Pessoas</Label>
                      <Input type="number" min="1" defaultValue={current.people} onBlur={(e) => Number(e.target.value) !== current.people && run({ action: "tab_update", id: current.id, people: Number(e.target.value) })} /></div>
                    <div className="space-y-1 sm:col-span-2"><Label className="text-xs">Garçom</Label>
                      <Select value={current.waiter_id || "none"} onValueChange={(v) => run({ action: "tab_update", id: current.id, waiter_id: v === "none" ? null : v })}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent><SelectItem value="none">Sem garçom</SelectItem>{waiters.map((w: any) => <SelectItem key={w.id} value={w.id}>{w.full_name || "Sem nome"}</SelectItem>)}</SelectContent>
                      </Select></div>
                    <div className="space-y-1"><Label className="text-xs">Trocar/juntar com</Label>
                      <div className="flex gap-1"><Input placeholder="Mesa" value={transferTo} onChange={(e) => setTransferTo(e.target.value)} />
                        <Button size="icon" variant="outline" title="Trocar de mesa (se a outra estiver aberta, junta as contas)" disabled={!transferTo.trim() || busy}
                          onClick={() => run({ action: "tab_transfer", id: current.id, kind: current.kind, number: transferTo }, () => setTransferTo(""))}><ArrowLeftRight className="h-4 w-4" /></Button></div></div>
                  </div>

                  <div className="relative rounded-lg border p-2 space-y-2">
                    <div className="flex gap-2">
                      <div className="relative flex-1"><Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                        <Input className="pl-8" placeholder="Buscar produto para lançar" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
                      <Input type="number" min="0.001" step="1" className="w-20" value={qty} onChange={(e) => setQty(Number(e.target.value))} title="Quantidade" />
                    </div>
                    <Input placeholder="Observação para a cozinha (ex.: sem cebola, ao ponto)" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} />
                    {filtered.length > 0 && (
                      <div className="max-h-56 overflow-auto rounded-md border divide-y">
                        {filtered.map((p: any) => (
                          <button key={p.id} type="button" disabled={busy} onClick={() => addProduct(p)} className="flex w-full items-center justify-between px-2 py-1.5 text-left text-sm hover:bg-accent">
                            <span>{p.name}{p.kitchen ? " 🍳" : ""}{promoLabel(p) && <span className="ml-2 text-xs text-orange-600">{promoLabel(p)}</span>}</span>
                            <span className="font-semibold">{brl(p.unit_price)}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <table className="w-full text-sm">
                    <thead className="text-xs text-muted-foreground"><tr><th className="text-left">Item</th><th className="text-right">Qtd</th><th className="text-right">Valor</th><th className="text-center">Cozinha</th><th /></tr></thead>
                    <tbody>
                      {current.items.map((i: any) => (
                        <tr key={i.id} className={`border-t ${i.kitchen_status === "cancelled" ? "text-muted-foreground line-through" : ""}`}>
                          <td className="py-1">{i.description}{i.notes && <span className="block text-xs text-orange-600">{i.notes}</span>}</td>
                          <td className="text-right">{Number(i.quantity).toLocaleString("pt-BR")}</td>
                          <td className="text-right">{brl(i.quantity * i.unit_price)}</td>
                          <td className="text-center"><Badge className={`${STATUS[i.kitchen_status]?.className} text-white`}>{STATUS[i.kitchen_status]?.label}</Badge></td>
                          <td className="text-right">
                            {i.kitchen_status === "ready" && <Button size="sm" variant="ghost" onClick={() => run({ action: "tab_item_status", item_id: i.id, status: "delivered" })}>Entregue</Button>}
                            {i.kitchen_status !== "cancelled" && <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive" title="Cancelar item" onClick={() => run({ action: "tab_item_status", item_id: i.id, status: "cancelled" })}><X className="h-4 w-4" /></Button>}
                          </td>
                        </tr>
                      ))}
                      {current.items.length === 0 && <tr><td colSpan={5} className="py-4 text-center text-muted-foreground">Nenhum item lançado.</td></tr>}
                    </tbody>
                  </table>

                  <div className="flex flex-wrap justify-between gap-2 border-t pt-3">
                    <Button variant="ghost" className="text-destructive" disabled={busy} onClick={() => run({ action: "tab_cancel", id: current.id }, () => setCurrent(null))}><Trash2 className="mr-1 h-4 w-4" /> Cancelar mesa</Button>
                    <div className="flex gap-2">
                      <Button variant="outline" onClick={printBill} disabled={!activeItems.length}><Printer className="mr-1 h-4 w-4" /> Pré-conta</Button>
                      <Button onClick={startClose} disabled={!activeItems.length}>Fechar conta</Button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="rounded-lg border bg-muted/40 p-3 text-sm space-y-1">
                    <div className="flex justify-between"><span>Consumo</span><span>{brl(subtotal)}</span></div>
                    <label className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2"><Switch checked={serviceFee} onCheckedChange={setServiceFee} disabled={feePercent <= 0} /> Taxa de serviço ({feePercent}%)</span><span>{brl(fee)}</span>
                    </label>
                    {feePercent <= 0 && <p className="text-xs text-muted-foreground">Defina a taxa em PDV › Configurações do caixa.</p>}
                    <div className="flex items-center justify-between"><span>Desconto</span><Input type="number" min="0" step="0.01" className="h-8 w-28 text-right" value={discount} onChange={(e) => setDiscount(Number(e.target.value))} /></div>
                    <div className="flex justify-between text-base font-bold"><span>Total</span><span>{brl(total)}</span></div>
                    {people > 1 && <div className="flex justify-between text-muted-foreground"><span>Dividido por {people}</span><span>{brl(total / people)} cada</span></div>}
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {METHODS.map((m) => <Button key={m.value} variant="outline" size="sm" onClick={() => addPayment(m.value)} disabled={paid >= total}>{m.label}</Button>)}
                  </div>
                  {people > 1 && <p className="text-xs text-muted-foreground">Cada pessoa paga de um jeito? Toque numa forma, ajuste o valor para {brl(total / people)} e repita.</p>}
                  {payments.map((p, k) => (
                    <div key={k} className="flex items-center gap-2">
                      <span className="flex-1 text-sm">{METHODS.find((m) => m.value === p.method)?.label}</span>
                      <Input type="number" min="0" step="0.01" className="h-8 w-32 text-right" value={p.amount} onChange={(e) => setPayments(payments.map((x, j) => j === k ? { ...x, amount: Number(e.target.value) } : x))} />
                      <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => setPayments(payments.filter((_, j) => j !== k))}><X className="h-4 w-4" /></Button>
                    </div>
                  ))}
                  <p className={`text-sm ${paid + 0.009 < total ? "text-destructive" : "text-muted-foreground"}`}>Pago {brl(paid)}{paid > total ? ` · troco ${brl(paid - total)} (só no dinheiro)` : paid + 0.009 < total ? ` · falta ${brl(total - paid)}` : ""}</p>
                  <div className="flex justify-between gap-2">
                    <Button variant="ghost" onClick={() => setClosing(false)}>Voltar</Button>
                    <Button onClick={confirmClose} disabled={busy || paid + 0.009 < total}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Confirmar e fechar</Button>
                  </div>
                </div>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>

      <SaleCompletedDialog sale={completed} tenant={tenant} fiscalConfig={fiscalConfig} onClose={() => setCompleted(null)} onNewSale={() => setCompleted(null)} />
    </AppLayout>
  );
}
