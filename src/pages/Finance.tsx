import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { AlertTriangle, MessageSquare, ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Banknote, Bell, Building2, CalendarClock, CheckCircle, Clock, Landmark, Loader2, Pencil, Plus, Repeat, RotateCcw, Search, Tags, Trash2, Wallet, XCircle } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { useTenantAccess } from "@/hooks/useTenantAccess";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import AccountsReceivable from "./AccountsReceivable";
import { ReconcileTab } from "@/components/finance/ReconcileTab";
import { FinanceReportsTab } from "@/components/finance/FinanceReportsTab";
import { BusinessPanelTab } from "@/components/finance/BusinessPanelTab";

type Category = { id: string; name: string; kind: "income" | "expense"; color?: string | null; is_active: boolean };
type Payable = {
  id: string; description: string; supplier_name?: string | null; category_id?: string | null; category_name?: string | null; cost_center_id?: string | null; cost_center_name?: string | null;
  amount: number; due_date: string; status: "pending" | "paid" | "cancelled"; paid_at?: string | null; paid_amount?: number | null;
  payment_method?: string | null; document?: string | null; notes?: string | null; installment_number: number; total_installments: number;
  recurring_id?: string | null; late: boolean;
};
type Account = { id: string; name: string; kind: "cash" | "bank" | "other"; opening_balance: number; balance: number; is_default: boolean; is_active: boolean };
type Txn = { id: string; date: string; direction: "in" | "out"; amount: number; description: string; category_name?: string | null; source: string; balance: number };
type Recurring = { id: string; description: string; supplier_name?: string | null; category_id?: string | null; category_name?: string | null; cost_center_id?: string | null; cost_center_name?: string | null; amount: number; day_of_month: number; is_active: boolean; notes?: string | null };

const METHODS: Record<string, string> = { pix: "Pix", cash: "Dinheiro", boleto: "Boleto", transfer: "Transferência", debit: "Cartão de débito", credit: "Cartão de crédito", other: "Outro" };
const brl = (v: number) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dmy = (d: string) => format(new Date(d.slice(0, 10) + "T12:00:00"), "dd/MM/yyyy");
const today = () => format(new Date(), "yyyy-MM-dd");

/** Chama a função do Financeiro; mostra o erro e devolve null quando falha. */
function useFinance() {
  const { toast } = useToast();
  const { tenantId } = useTenantAccess();
  return async (body: Record<string, unknown>) => {
    const { data, error } = await db.functions.invoke("finance", { body: { ...body, tenant_id: tenantId } });
    if (error) {
      toast({ title: "Não deu certo", description: error.message, variant: "destructive" });
      return null;
    }
    return data;
  };
}

function useCategories() {
  const { tenantId } = useTenantAccess();
  return useQuery({
    queryKey: ["finance-categories", tenantId],
    queryFn: async () => {
      const { data, error } = await db.functions.invoke("finance", { body: { tenant_id: tenantId, action: "categories" } });
      if (error) throw error;
      return (data?.categories || []) as Category[];
    },
    enabled: !!tenantId,
  });
}

type CostCenter = { id: string; name: string; code: string | null; is_active: boolean };
function useCostCenters() {
  const { tenantId } = useTenantAccess();
  return useQuery({
    queryKey: ["finance-cost-centers", tenantId],
    queryFn: async () => {
      const { data, error } = await db.functions.invoke("finance", { body: { tenant_id: tenantId, action: "cost_centers" } });
      if (error) throw error;
      return (data?.cost_centers || []) as CostCenter[];
    },
    enabled: !!tenantId,
  });
}

/** Centro de custo do lançamento; some quando a empresa não usa centros de custo. */
function CostCenterSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { data: list = [] } = useCostCenters();
  if (!list.length) return null;
  return (
    <div><Label>Centro de custo</Label>
      <Select value={value || "none"} onValueChange={(v) => onChange(v === "none" ? "" : v)}>
        <SelectTrigger aria-label="Centro de custo"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="none">Sem centro de custo</SelectItem>
          {list.filter((c) => c.is_active || c.id === value).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
        </SelectContent>
      </Select></div>
  );
}

function useAccounts() {
  const { tenantId } = useTenantAccess();
  return useQuery({
    queryKey: ["finance-accounts", tenantId],
    queryFn: async () => {
      const { data, error } = await db.functions.invoke("finance", { body: { tenant_id: tenantId, action: "accounts" } });
      if (error) throw error;
      // O banco devolve 0/1: vira booleano para o JSX não mostrar "0" na tela.
      return ((data?.accounts || []) as Account[]).map((a) => ({ ...a, is_default: !!a.is_default, is_active: !!a.is_active }));
    },
    enabled: !!tenantId,
  });
}

export default function Finance() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("aba") || "resumo";
  const { hasRole } = useAuth();
  if (!hasRole("super_admin") && !hasRole("tenant_admin")) {
    return (
      <AppLayout>
        <div className="p-4 md:p-6">
          <Card><CardContent className="p-12 text-center text-muted-foreground">Só o administrador da empresa pode abrir o Financeiro.</CardContent></Card>
        </div>
      </AppLayout>
    );
  }
  return (
    <AppLayout>
      <div className="p-4 md:p-6 space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Wallet className="h-6 w-6 text-primary" /> Financeiro</h1>
          <p className="text-muted-foreground text-sm">Resumo do negócio, contas a pagar e a receber, caixa e bancos, conciliação, DRE e fluxo de caixa</p>
        </div>
        <Tabs value={tab} onValueChange={(v) => setParams({ aba: v }, { replace: true })}>
          <TabsList className="flex-wrap h-auto">
            <TabsTrigger value="resumo">Resumo</TabsTrigger>
            <TabsTrigger value="pagar">A pagar</TabsTrigger>
            <TabsTrigger value="receber">A receber</TabsTrigger>
            <TabsTrigger value="bancos">Caixa e bancos</TabsTrigger>
            <TabsTrigger value="conciliacao">Conciliação</TabsTrigger>
            <TabsTrigger value="relatorios">DRE e fluxo de caixa</TabsTrigger>
            <TabsTrigger value="fixas">Contas fixas</TabsTrigger>
            <TabsTrigger value="categorias">Categorias</TabsTrigger>
            <TabsTrigger value="aviso">Ajustes</TabsTrigger>
          </TabsList>
          <TabsContent value="resumo" className="mt-4">{tab === "resumo" && <BusinessPanelTab />}</TabsContent>
          <TabsContent value="pagar" className="mt-4"><PayablesTab /></TabsContent>
          <TabsContent value="receber" className="mt-4"><AccountsReceivable embedded /></TabsContent>
          <TabsContent value="bancos" className="mt-4"><BanksTab /></TabsContent>
          <TabsContent value="conciliacao" className="mt-4">{tab === "conciliacao" && <ReconcileTabWrap />}</TabsContent>
          <TabsContent value="relatorios" className="mt-4">{tab === "relatorios" && <FinanceReportsTab />}</TabsContent>
          <TabsContent value="fixas" className="mt-4"><RecurringTab /></TabsContent>
          <TabsContent value="categorias" className="mt-4"><CategoriesTab /></TabsContent>
          <TabsContent value="aviso" className="mt-4"><AlertTab /></TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
}

function CategorySelect({ value, onChange, kind }: { value: string; onChange: (v: string) => void; kind: "income" | "expense" }) {
  const { data: cats = [] } = useCategories();
  return (
    <Select value={value || "none"} onValueChange={(v) => onChange(v === "none" ? "" : v)}>
      <SelectTrigger aria-label="Categoria"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value="none">Sem categoria</SelectItem>
        {cats.filter((c) => c.kind === kind && (c.is_active || c.id === value)).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

// ---------------- A pagar ----------------

function PayablesTab() {
  const { tenantId } = useTenantAccess();
  const call = useFinance();
  const qc = useQueryClient();
  const { toast } = useToast();
  const [status, setStatus] = useState("open");
  const [category, setCategory] = useState("all");
  const [search, setSearch] = useState("");
  const [edit, setEdit] = useState<Partial<Payable> & { installments?: number } | null>(null);
  const [pay, setPay] = useState<{ row: Payable; amount: string; date: string; method: string; account: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const { data: cats = [] } = useCategories();
  const { data: accounts = [] } = useAccounts();
  const activeAccounts = accounts.filter((a) => a.is_active);

  const { data, isLoading } = useQuery({
    queryKey: ["finance-payables", tenantId, status, category, search],
    queryFn: async () => {
      const { data, error } = await db.functions.invoke("finance", { body: { tenant_id: tenantId, action: "payables", status, category_id: category === "all" ? "" : category, search } });
      if (error) throw error;
      return data as { payables: Payable[]; totals: { open: number; late: number; late_count: number; today: number; next7: number; paid_month: number } };
    },
    enabled: !!tenantId,
  });
  const rows = data?.payables || [];
  const t = data?.totals;
  const reload = () => qc.invalidateQueries({ queryKey: ["finance-payables"] });

  const save = async () => {
    if (!edit) return;
    setBusy(true);
    const r = await call({ action: "payable_save", ...edit });
    setBusy(false);
    if (!r) return;
    toast({ title: edit.id ? "Conta alterada" : (r.payables?.length > 1 ? `${r.payables.length} parcelas lançadas` : "Conta lançada") });
    setEdit(null);
    reload();
  };
  const confirmPay = async () => {
    if (!pay) return;
    setBusy(true);
    const r = await call({ action: "payable_pay", id: pay.row.id, paid_amount: pay.amount, paid_date: pay.date, payment_method: pay.method, account_id: pay.account === "none" ? "" : pay.account });
    setBusy(false);
    if (!r) return;
    toast({ title: "Pagamento registrado" });
    setPay(null);
    reload();
    qc.invalidateQueries({ queryKey: ["finance-accounts"] });
  };
  const act = async (action: string, id: string, msg: string) => {
    if (await call({ action, id })) {
      toast({ title: msg });
      reload();
      qc.invalidateQueries({ queryKey: ["finance-accounts"] });
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="border-l-4 border-l-destructive"><CardContent className="p-4">
          <div className="text-xs text-muted-foreground flex items-center gap-1"><AlertTriangle className="h-3 w-3" /> Vencidas ({t?.late_count ?? 0})</div>
          <div className="text-xl font-bold text-destructive">{brl(t?.late ?? 0)}</div>
        </CardContent></Card>
        <Card className="border-l-4 border-l-orange-500"><CardContent className="p-4">
          <div className="text-xs text-muted-foreground flex items-center gap-1"><Clock className="h-3 w-3" /> Vencem hoje</div>
          <div className="text-xl font-bold">{brl(t?.today ?? 0)}</div>
        </CardContent></Card>
        <Card className="border-l-4 border-l-primary"><CardContent className="p-4">
          <div className="text-xs text-muted-foreground flex items-center gap-1"><CalendarClock className="h-3 w-3" /> Próximos 7 dias</div>
          <div className="text-xl font-bold">{brl(t?.next7 ?? 0)}</div>
        </CardContent></Card>
        <Card className="border-l-4 border-l-green-500"><CardContent className="p-4">
          <div className="text-xs text-muted-foreground flex items-center gap-1"><CheckCircle className="h-3 w-3" /> Pago neste mês</div>
          <div className="text-xl font-bold text-green-600">{brl(t?.paid_month ?? 0)}</div>
        </CardContent></Card>
      </div>

      <div className="flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Buscar por conta, fornecedor ou documento..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
        </div>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="md:w-44" aria-label="Situação"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="open">Em aberto</SelectItem>
            <SelectItem value="late">Vencidas</SelectItem>
            <SelectItem value="paid">Pagas</SelectItem>
            <SelectItem value="cancelled">Canceladas</SelectItem>
            <SelectItem value="all">Todas</SelectItem>
          </SelectContent>
        </Select>
        <Select value={category} onValueChange={setCategory}>
          <SelectTrigger className="md:w-48" aria-label="Filtrar por categoria"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas as categorias</SelectItem>
            {cats.filter((c) => c.kind === "expense").map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Button className="gap-1" onClick={() => setEdit({ due_date: today(), installments: 1 })}><Plus className="h-4 w-4" /> Nova conta a pagar</Button>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin" /></div>
      ) : rows.length === 0 ? (
        <Card><CardContent className="p-12 text-center text-muted-foreground">Nenhuma conta a pagar aqui. Lance as contas da empresa em "Nova conta a pagar".</CardContent></Card>
      ) : (
        <div className="space-y-2">
          {rows.map((r) => (
            <Card key={r.id} className={r.late ? "border-destructive/50 bg-destructive/5" : r.status === "paid" ? "bg-green-50/50 dark:bg-green-950/10" : ""}>
              <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <div className="font-semibold">{r.description}{r.supplier_name && <span className="text-muted-foreground font-normal"> · {r.supplier_name}</span>}</div>
                  <div className="text-sm text-muted-foreground flex items-center gap-2 flex-wrap mt-1">
                    <span>Vence {dmy(r.due_date)}</span>
                    {r.total_installments > 1 && <Badge variant="outline" className="text-xs">Parcela {r.installment_number}/{r.total_installments}</Badge>}
                    {r.recurring_id && <Badge variant="outline" className="text-xs gap-1"><Repeat className="h-3 w-3" /> Conta fixa</Badge>}
                    {r.category_name && <Badge variant="secondary" className="text-xs">{r.category_name}</Badge>}
                    {r.cost_center_name && <Badge variant="outline" className="text-xs">{r.cost_center_name}</Badge>}
                    {r.document && <span className="text-xs">Doc. {r.document}</span>}
                    {r.status === "paid" && r.paid_at && <span className="text-xs">Paga em {dmy(r.paid_at)}{r.payment_method ? ` (${METHODS[r.payment_method] || r.payment_method})` : ""}</span>}
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-lg font-bold">{brl(r.status === "paid" ? Number(r.paid_amount ?? r.amount) : r.amount)}</span>
                  {r.status === "paid" ? <Badge className="bg-green-600 text-white">Paga</Badge>
                    : r.status === "cancelled" ? <Badge variant="secondary">Cancelada</Badge>
                    : r.late ? <Badge variant="destructive">Vencida</Badge> : <Badge variant="outline" className="text-orange-600 border-orange-500">Em aberto</Badge>}
                  {r.status === "pending" ? (
                    <>
                      <Button size="sm" onClick={() => setPay({ row: r, amount: String(r.amount), date: today(), method: "pix", account: activeAccounts.find((a) => a.is_default)?.id || "none" })}>Pagar</Button>
                      <Button size="icon" variant="ghost" aria-label="Editar conta" onClick={() => setEdit({ ...r })}><Pencil className="h-4 w-4" /></Button>
                      <Button size="icon" variant="ghost" aria-label="Cancelar conta" onClick={() => act("payable_cancel", r.id, "Conta cancelada")}><XCircle className="h-4 w-4" /></Button>
                    </>
                  ) : (
                    <Button size="sm" variant="outline" className="gap-1" onClick={() => act("payable_reopen", r.id, "A conta voltou a ficar em aberto")}>
                      <RotateCcw className="h-3 w-3" /> {r.status === "paid" ? "Desfazer pagamento" : "Reabrir"}
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{edit?.id ? "Editar conta a pagar" : "Nova conta a pagar"}</DialogTitle>
            <DialogDescription>Boleto, nota de fornecedor, imposto ou qualquer despesa da empresa.</DialogDescription>
          </DialogHeader>
          {edit && (
            <div className="grid gap-3">
              <div><Label htmlFor="fp-desc">O que é</Label><Input id="fp-desc" value={edit.description || ""} onChange={(e) => setEdit({ ...edit, description: e.target.value })} placeholder="Ex.: Nota 1234 da distribuidora" /></div>
              <div><Label htmlFor="fp-sup">Fornecedor (opcional)</Label><Input id="fp-sup" value={edit.supplier_name || ""} onChange={(e) => setEdit({ ...edit, supplier_name: e.target.value })} /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label htmlFor="fp-amount">{edit.id ? "Valor" : "Valor total"}</Label><Input id="fp-amount" type="number" step="0.01" min="0" value={edit.amount ?? ""} onChange={(e) => setEdit({ ...edit, amount: e.target.value as unknown as number })} /></div>
                <div><Label htmlFor="fp-due">{edit.id ? "Vencimento" : "1º vencimento"}</Label><Input id="fp-due" type="date" value={edit.due_date || ""} onChange={(e) => setEdit({ ...edit, due_date: e.target.value })} /></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label>Categoria</Label><CategorySelect kind="expense" value={edit.category_id || ""} onChange={(v) => setEdit({ ...edit, category_id: v })} /></div>
                <CostCenterSelect value={edit.cost_center_id || ""} onChange={(v) => setEdit({ ...edit, cost_center_id: v })} />
                {!edit.id && <div><Label htmlFor="fp-inst">Parcelas (uma por mês)</Label><Input id="fp-inst" type="number" min="1" max="60" value={edit.installments ?? 1} onChange={(e) => setEdit({ ...edit, installments: Number(e.target.value) })} /></div>}
              </div>
              <div><Label htmlFor="fp-doc">Documento (nº da nota, linha do boleto ou Pix)</Label><Input id="fp-doc" value={edit.document || ""} onChange={(e) => setEdit({ ...edit, document: e.target.value })} /></div>
              <div><Label htmlFor="fp-notes">Observação</Label><Textarea id="fp-notes" rows={2} value={edit.notes || ""} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} /></div>
            </div>
          )}
          <DialogFooter><Button onClick={save} disabled={busy}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Salvar</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!pay} onOpenChange={(o) => !o && setPay(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Pagar conta</DialogTitle>
            <DialogDescription>{pay?.row.description} · vence {pay && dmy(pay.row.due_date)}</DialogDescription>
          </DialogHeader>
          {pay && (
            <div className="grid gap-3">
              <div className="grid grid-cols-2 gap-3">
                <div><Label htmlFor="fp-paid">Valor pago (com juros ou desconto)</Label><Input id="fp-paid" type="number" step="0.01" min="0" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} /></div>
                <div><Label htmlFor="fp-paid-date">Data do pagamento</Label><Input id="fp-paid-date" type="date" value={pay.date} onChange={(e) => setPay({ ...pay, date: e.target.value })} /></div>
              </div>
              <div><Label>Forma de pagamento</Label>
                <Select value={pay.method} onValueChange={(v) => setPay({ ...pay, method: v })}>
                  <SelectTrigger aria-label="Forma de pagamento"><SelectValue /></SelectTrigger>
                  <SelectContent>{Object.entries(METHODS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div><Label>Saiu de qual conta</Label>
                <Select value={pay.account} onValueChange={(v) => setPay({ ...pay, account: v })}>
                  <SelectTrigger aria-label="Conta de onde saiu o dinheiro"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Não lançar no extrato</SelectItem>
                    {activeAccounts.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}
          <DialogFooter><Button onClick={confirmPay} disabled={busy}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Confirmar pagamento</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ---------------- Caixa e bancos ----------------

const KIND: Record<Account["kind"], string> = { cash: "Caixa (gaveta)", bank: "Banco", other: "Outra" };

function ReconcileTabWrap() {
  const { data: accounts = [] } = useAccounts();
  const { data: categories = [] } = useCategories();
  return <ReconcileTab accounts={accounts} categories={categories} />;
}

function BanksTab() {
  const { tenantId } = useTenantAccess();
  const call = useFinance();
  const qc = useQueryClient();
  const { toast } = useToast();
  const { data: accounts = [], isLoading } = useAccounts();
  const [selected, setSelected] = useState<string>("");
  const [from, setFrom] = useState(() => format(new Date(), "yyyy-MM-01"));
  const [to, setTo] = useState(today());
  const [editAcc, setEditAcc] = useState<Partial<Account> | null>(null);
  const [txn, setTxn] = useState<{ direction: "in" | "out"; account_id: string; amount: string; description: string; date: string; category_id: string; cost_center_id?: string } | null>(null);
  const [move, setMove] = useState<{ from_account_id: string; to_account_id: string; amount: string; date: string; description: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const active = accounts.filter((a) => a.is_active);
  const current = selected || active.find((a) => a.is_default)?.id || active[0]?.id || "";

  const { data: st } = useQuery({
    queryKey: ["finance-statement", tenantId, current, from, to],
    queryFn: async () => {
      const { data, error } = await db.functions.invoke("finance", { body: { tenant_id: tenantId, action: "statement", id: current, from, to } });
      if (error) throw error;
      return data as { opening: number; closing: number; transactions: Txn[] };
    },
    enabled: !!tenantId && !!current,
  });
  const { data: settings } = useQuery({
    queryKey: ["finance-settings-pdv", tenantId],
    queryFn: async () => {
      const { data, error } = await db.functions.invoke("finance", { body: { tenant_id: tenantId, action: "settings" } });
      if (error) throw error;
      return data.settings as { pdv_cash_account_id: string | null; pdv_bank_account_id: string | null };
    },
    enabled: !!tenantId,
  });
  const reload = () => ["finance-accounts", "finance-statement", "finance-settings-pdv"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));

  const run = async (body: Record<string, unknown>, msg: string, close: () => void) => {
    setBusy(true);
    const r = await call(body);
    setBusy(false);
    if (!r) return;
    toast({ title: msg });
    close();
    reload();
  };
  const removeAccount = async (a: Account) => {
    const r = await call({ action: "account_delete", id: a.id });
    if (r) {
      toast({ title: r.result === "disabled" ? "Conta desativada" : "Conta apagada", description: r.result === "disabled" ? "Ela tem lançamentos, então o extrato continua guardado." : undefined });
      setSelected("");
      reload();
    }
  };
  const removeTxn = async (t: Txn) => {
    if (await call({ action: "transaction_delete", id: t.id })) {
      toast({ title: t.source === "transfer" ? "Transferência apagada (as duas contas)" : "Lançamento apagado" });
      reload();
    }
  };
  const setPdv = async (key: "pdv_cash_account_id" | "pdv_bank_account_id", v: string) => {
    if (await call({ action: "settings_save", [key]: v === "none" ? "" : v })) {
      toast({ title: "Fechamento do caixa atualizado" });
      reload();
    }
  };

  if (isLoading) return <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin" /></div>;
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">Cadastre a gaveta do caixa e as contas do banco. O saldo de cada uma soma as entradas e tira as saídas.</p>
        <div className="flex gap-2 flex-wrap shrink-0">
          <Button variant="outline" className="gap-1" disabled={!active.length} onClick={() => setTxn({ direction: "in", account_id: current, amount: "", description: "", date: today(), category_id: "" })}><Plus className="h-4 w-4" /> Lançamento</Button>
          <Button variant="outline" className="gap-1" disabled={active.length < 2} onClick={() => setMove({ from_account_id: current, to_account_id: active.find((a) => a.id !== current)?.id || "", amount: "", date: today(), description: "" })}><ArrowLeftRight className="h-4 w-4" /> Transferir</Button>
          <Button className="gap-1" onClick={() => setEditAcc({ kind: "bank", opening_balance: 0 })}><Plus className="h-4 w-4" /> Nova conta</Button>
        </div>
      </div>

      {accounts.length === 0 ? (
        <Card><CardContent className="p-12 text-center text-muted-foreground">Nenhuma conta ainda. Comece com "Nova conta": por exemplo, "Gaveta da loja" e o banco da empresa.</CardContent></Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {accounts.map((a) => (
            <Card key={a.id} role="button" tabIndex={0} aria-pressed={a.id === current} onClick={() => a.is_active && setSelected(a.id)} onKeyDown={(e) => e.key === "Enter" && a.is_active && setSelected(a.id)}
              className={`cursor-pointer transition-all ${a.id === current ? "ring-2 ring-primary" : ""} ${a.is_active ? "" : "opacity-60"}`}>
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="text-xs text-muted-foreground flex items-center gap-1">
                    {a.kind === "cash" ? <Banknote className="h-3 w-3" /> : a.kind === "bank" ? <Landmark className="h-3 w-3" /> : <Building2 className="h-3 w-3" />}
                    {KIND[a.kind]}{a.is_default && " · padrão"}{!a.is_active && " · desativada"}
                  </div>
                  <div className="flex -mt-2 -mr-2">
                    <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Editar conta ${a.name}`} onClick={(e) => { e.stopPropagation(); setEditAcc({ ...a }); }}><Pencil className="h-3 w-3" /></Button>
                    {a.is_active && <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Apagar conta ${a.name}`} onClick={(e) => { e.stopPropagation(); removeAccount(a); }}><Trash2 className="h-3 w-3" /></Button>}
                  </div>
                </div>
                <div className="font-semibold">{a.name}</div>
                <div className={`text-xl font-bold ${a.balance < 0 ? "text-destructive" : ""}`}>{brl(a.balance)}</div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {current && st && (
        <Card>
          <CardHeader className="pb-2 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <CardTitle className="text-base">Extrato · {accounts.find((a) => a.id === current)?.name}</CardTitle>
            <div className="flex items-center gap-2 text-sm">
              <Label htmlFor="fb-from">De</Label><Input id="fb-from" type="date" className="w-40" value={from} onChange={(e) => setFrom(e.target.value)} />
              <Label htmlFor="fb-to">até</Label><Input id="fb-to" type="date" className="w-40" value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
          </CardHeader>
          <CardContent className="space-y-1">
            <div className="flex justify-between text-sm text-muted-foreground border-b pb-2"><span>Saldo antes do período</span><span>{brl(st.opening)}</span></div>
            {st.transactions.length === 0 && <p className="text-sm text-muted-foreground py-6 text-center">Nenhum lançamento no período.</p>}
            {st.transactions.map((t) => (
              <div key={t.id} className="flex items-center justify-between gap-3 border-b py-2 text-sm">
                <div className="flex items-center gap-2 min-w-0">
                  {t.direction === "in" ? <ArrowDownLeft className="h-4 w-4 text-green-600 shrink-0" /> : <ArrowUpRight className="h-4 w-4 text-destructive shrink-0" />}
                  <span className="text-muted-foreground w-20 shrink-0">{dmy(t.date)}</span>
                  <span className="truncate">{t.description}</span>
                  {t.category_name && <Badge variant="secondary" className="text-xs">{t.category_name}</Badge>}
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className={`font-semibold ${t.direction === "in" ? "text-green-600" : "text-destructive"}`}>{t.direction === "in" ? "+" : "−"} {brl(t.amount)}</span>
                  <span className="w-28 text-right text-muted-foreground">{brl(t.balance)}</span>
                  {["manual", "transfer"].includes(t.source)
                    ? <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="Apagar lançamento" onClick={() => removeTxn(t)}><Trash2 className="h-3 w-3" /></Button>
                    : <span className="w-7" title={t.source === "payable" ? "Veio de A pagar" : "Veio do fechamento do caixa"} />}
                </div>
              </div>
            ))}
            <div className="flex justify-between text-sm font-semibold pt-2"><span>Saldo no fim do período</span><span>{brl(st.closing)}</span></div>
          </CardContent>
        </Card>
      )}

      {active.length > 0 && settings && (
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Fechamento do caixa do PDV</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-muted-foreground">Quando o operador fecha o caixa, as vendas entram sozinhas nas contas abaixo. Crediário, carnê e crédito da loja não entram, porque o dinheiro ainda não chegou. Se o caixa for reaberto, o lançamento sai.</p>
            <div className="grid md:grid-cols-2 gap-3">
              {([["pdv_cash_account_id", "Dinheiro vai para"], ["pdv_bank_account_id", "Pix, cartões e transferências vão para"]] as const).map(([key, label]) => (
                <div key={key}><Label>{label}</Label>
                  <Select value={settings[key] || "none"} onValueChange={(v) => setPdv(key, v)}>
                    <SelectTrigger aria-label={label}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Não lançar</SelectItem>
                      {active.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <CardFeesCard />

      <Dialog open={!!editAcc} onOpenChange={(o) => !o && setEditAcc(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editAcc?.id ? "Editar conta" : "Nova conta"}</DialogTitle><DialogDescription>A gaveta do caixa, uma conta no banco ou outra carteira da empresa.</DialogDescription></DialogHeader>
          {editAcc && (
            <div className="grid gap-3">
              <div><Label htmlFor="fa-name">Nome</Label><Input id="fa-name" value={editAcc.name || ""} onChange={(e) => setEditAcc({ ...editAcc, name: e.target.value })} placeholder="Ex.: Gaveta da loja, Banco do Brasil" /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label>Tipo</Label>
                  <Select value={editAcc.kind || "bank"} onValueChange={(v) => setEditAcc({ ...editAcc, kind: v as Account["kind"] })}>
                    <SelectTrigger aria-label="Tipo da conta"><SelectValue /></SelectTrigger>
                    <SelectContent>{Object.entries(KIND).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div><Label htmlFor="fa-open">Saldo inicial</Label><Input id="fa-open" type="number" step="0.01" value={editAcc.opening_balance ?? 0} onChange={(e) => setEditAcc({ ...editAcc, opening_balance: e.target.value as unknown as number })} /></div>
              </div>
              <div className="flex items-center justify-between"><Label htmlFor="fa-default">Conta padrão para pagar contas</Label><Switch id="fa-default" checked={!!editAcc.is_default} onCheckedChange={(on) => setEditAcc({ ...editAcc, is_default: on })} /></div>
              {editAcc.id && <div className="flex items-center justify-between"><Label htmlFor="fa-active">Conta ativa</Label><Switch id="fa-active" checked={editAcc.is_active !== false} onCheckedChange={(on) => setEditAcc({ ...editAcc, is_active: on })} /></div>}
            </div>
          )}
          <DialogFooter><Button disabled={busy} onClick={() => run({ action: "account_save", ...editAcc }, "Conta salva", () => setEditAcc(null))}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Salvar</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!txn} onOpenChange={(o) => !o && setTxn(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Novo lançamento</DialogTitle><DialogDescription>Dinheiro que entrou ou saiu fora das vendas e das contas a pagar.</DialogDescription></DialogHeader>
          {txn && (
            <div className="grid gap-3">
              <div className="grid grid-cols-2 gap-3">
                <div><Label>Tipo</Label>
                  <Select value={txn.direction} onValueChange={(v) => setTxn({ ...txn, direction: v as "in" | "out", category_id: "" })}>
                    <SelectTrigger aria-label="Entrada ou saída"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="in">Entrada</SelectItem><SelectItem value="out">Saída</SelectItem></SelectContent>
                  </Select>
                </div>
                <div><Label>Conta</Label>
                  <Select value={txn.account_id} onValueChange={(v) => setTxn({ ...txn, account_id: v })}>
                    <SelectTrigger aria-label="Conta do lançamento"><SelectValue /></SelectTrigger>
                    <SelectContent>{active.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              </div>
              <div><Label htmlFor="ft-desc">Descrição</Label><Input id="ft-desc" value={txn.description} onChange={(e) => setTxn({ ...txn, description: e.target.value })} placeholder="Ex.: Aporte do sócio, tarifa do banco" /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label htmlFor="ft-amount">Valor</Label><Input id="ft-amount" type="number" step="0.01" min="0" value={txn.amount} onChange={(e) => setTxn({ ...txn, amount: e.target.value })} /></div>
                <div><Label htmlFor="ft-date">Data</Label><Input id="ft-date" type="date" value={txn.date} onChange={(e) => setTxn({ ...txn, date: e.target.value })} /></div>
              </div>
              <div><Label>Categoria</Label><CategorySelect kind={txn.direction === "in" ? "income" : "expense"} value={txn.category_id} onChange={(v) => setTxn({ ...txn, category_id: v })} /></div>
              <CostCenterSelect value={txn.cost_center_id || ""} onChange={(v) => setTxn({ ...txn, cost_center_id: v })} />
            </div>
          )}
          <DialogFooter><Button disabled={busy} onClick={() => run({ action: "transaction_save", ...txn }, "Lançamento feito", () => setTxn(null))}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Lançar</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!move} onOpenChange={(o) => !o && setMove(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Transferir entre contas</DialogTitle><DialogDescription>Ex.: depósito do dinheiro da gaveta no banco.</DialogDescription></DialogHeader>
          {move && (
            <div className="grid gap-3">
              <div className="grid grid-cols-2 gap-3">
                {([["from_account_id", "Sai de"], ["to_account_id", "Entra em"]] as const).map(([key, label]) => (
                  <div key={key}><Label>{label}</Label>
                    <Select value={move[key]} onValueChange={(v) => setMove({ ...move, [key]: v })}>
                      <SelectTrigger aria-label={label}><SelectValue /></SelectTrigger>
                      <SelectContent>{active.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label htmlFor="fm-amount">Valor</Label><Input id="fm-amount" type="number" step="0.01" min="0" value={move.amount} onChange={(e) => setMove({ ...move, amount: e.target.value })} /></div>
                <div><Label htmlFor="fm-date">Data</Label><Input id="fm-date" type="date" value={move.date} onChange={(e) => setMove({ ...move, date: e.target.value })} /></div>
              </div>
              <div><Label htmlFor="fm-desc">Observação (opcional)</Label><Input id="fm-desc" value={move.description} onChange={(e) => setMove({ ...move, description: e.target.value })} /></div>
            </div>
          )}
          <DialogFooter><Button disabled={busy} onClick={() => run({ action: "transfer", ...move }, "Transferência feita", () => setMove(null))}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Transferir</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

type Fee = { method: "credit" | "debit"; brand: string; installments_from: number; installments_to: number; percent: number | string; fixed_amount: number | string };
const BRANDS: Record<string, string> = { all: "Todas", visa: "Visa", mastercard: "Mastercard", elo: "Elo", amex: "Amex", hipercard: "Hipercard" };

/** Taxa da maquininha por forma, bandeira e parcelas: descontada da conta do banco no fechamento do caixa. */
function CardFeesCard() {
  const { tenantId } = useTenantAccess();
  const call = useFinance();
  const { toast } = useToast();
  const [rows, setRows] = useState<Fee[] | null>(null);
  const [busy, setBusy] = useState(false);
  const { data, refetch } = useQuery({
    queryKey: ["finance-card-fees", tenantId],
    queryFn: async () => {
      const { data, error } = await db.functions.invoke("finance", { body: { tenant_id: tenantId, action: "card_fees" } });
      if (error) throw error;
      return (data?.fees || []).map((f: Fee & { brand: string | null }) => ({ ...f, brand: f.brand || "all" })) as Fee[];
    },
    enabled: !!tenantId,
  });
  const list = rows ?? data ?? [];
  const set = (i: number, patch: Partial<Fee>) => setRows(list.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const save = async () => {
    setBusy(true);
    const r = await call({ action: "card_fees_save", fees: list });
    setBusy(false);
    if (r) {
      toast({ title: "Taxas salvas", description: "Valem para os próximos fechamentos de caixa." });
      await refetch(); // sem isso a lista some até recarregar a página
      setRows(null);
    }
  };
  return (
    <Card>
      <CardHeader className="pb-2"><CardTitle className="text-base">Taxas da maquininha</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">No fechamento do caixa, a taxa de cada venda no cartão sai da conta do banco num lançamento à parte ("Taxa da maquininha"). A linha de uma bandeira vale mais que a de "Todas". A bandeira só é conhecida nas vendas passadas na maquininha integrada; nas outras, vale "Todas".</p>
        {list.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma taxa cadastrada: o fechamento lança o valor cheio.</p>}
        {list.map((r, i) => (
          <div key={i} className="grid grid-cols-2 md:grid-cols-7 gap-2 items-end">
            <div><Label className="text-xs">Forma</Label>
              <Select value={r.method} onValueChange={(v) => set(i, { method: v as Fee["method"], installments_from: 1, installments_to: 1 })}>
                <SelectTrigger aria-label={`Forma da linha ${i + 1}`}><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="credit">Crédito</SelectItem><SelectItem value="debit">Débito</SelectItem></SelectContent>
              </Select>
            </div>
            <div><Label className="text-xs">Bandeira</Label>
              <Select value={r.brand} onValueChange={(v) => set(i, { brand: v })}>
                <SelectTrigger aria-label={`Bandeira da linha ${i + 1}`}><SelectValue /></SelectTrigger>
                <SelectContent>{Object.entries(BRANDS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div><Label className="text-xs" htmlFor={`fee-from-${i}`}>De (parcelas)</Label><Input id={`fee-from-${i}`} type="number" min="1" max="48" disabled={r.method === "debit"} value={r.installments_from} onChange={(e) => set(i, { installments_from: Number(e.target.value) })} /></div>
            <div><Label className="text-xs" htmlFor={`fee-to-${i}`}>Até</Label><Input id={`fee-to-${i}`} type="number" min="1" max="48" disabled={r.method === "debit"} value={r.installments_to} onChange={(e) => set(i, { installments_to: Number(e.target.value) })} /></div>
            <div><Label className="text-xs" htmlFor={`fee-pct-${i}`}>Taxa (%)</Label><Input id={`fee-pct-${i}`} type="number" min="0" max="30" step="0.01" value={r.percent} onChange={(e) => set(i, { percent: e.target.value })} /></div>
            <div><Label className="text-xs" htmlFor={`fee-fix-${i}`}>Valor fixo (R$)</Label><Input id={`fee-fix-${i}`} type="number" min="0" step="0.01" value={r.fixed_amount} onChange={(e) => set(i, { fixed_amount: e.target.value })} /></div>
            <Button variant="ghost" size="icon" aria-label={`Tirar a linha ${i + 1}`} onClick={() => setRows(list.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>
          </div>
        ))}
        <div className="flex gap-2">
          <Button variant="outline" className="gap-1" onClick={() => setRows([...list, { method: "credit", brand: "all", installments_from: 1, installments_to: 1, percent: "", fixed_amount: 0 }])}><Plus className="h-4 w-4" /> Pôr taxa</Button>
          {rows && <Button onClick={save} disabled={busy}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Salvar taxas</Button>}
        </div>
      </CardContent>
    </Card>
  );
}

// ---------------- Contas fixas ----------------

function RecurringTab() {
  const { tenantId } = useTenantAccess();
  const call = useFinance();
  const qc = useQueryClient();
  const { toast } = useToast();
  const [edit, setEdit] = useState<Partial<Recurring> | null>(null);
  const [busy, setBusy] = useState(false);
  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["finance-recurring", tenantId],
    queryFn: async () => {
      const { data, error } = await db.functions.invoke("finance", { body: { tenant_id: tenantId, action: "recurring" } });
      if (error) throw error;
      return (data?.recurring || []) as Recurring[];
    },
    enabled: !!tenantId,
  });
  const reload = () => {
    qc.invalidateQueries({ queryKey: ["finance-recurring"] });
    qc.invalidateQueries({ queryKey: ["finance-payables"] });
  };
  const save = async () => {
    if (!edit) return;
    setBusy(true);
    const r = await call({ action: "recurring_save", is_active: true, ...edit });
    setBusy(false);
    if (!r) return;
    toast({ title: "Conta fixa salva", description: "A conta deste mês já aparece em A pagar (ou no mês que vem, se o dia já passou)." });
    setEdit(null);
    reload();
  };
  const toggle = async (r: Recurring, on: boolean) => {
    if (await call({ action: "recurring_save", ...r, is_active: on })) reload();
  };
  const remove = async (r: Recurring) => {
    if (await call({ action: "recurring_delete", id: r.id })) {
      toast({ title: "Conta fixa apagada", description: "As contas já lançadas continuam em A pagar." });
      reload();
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">Aluguel, internet, salário… O sistema lança sozinho a conta de cada mês em "A pagar", no dia do vencimento que você escolher.</p>
        <Button className="gap-1 shrink-0" onClick={() => setEdit({ day_of_month: 10 })}><Plus className="h-4 w-4" /> Nova conta fixa</Button>
      </div>
      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin" /></div>
      ) : rows.length === 0 ? (
        <Card><CardContent className="p-12 text-center text-muted-foreground">Nenhuma conta fixa ainda.</CardContent></Card>
      ) : (
        <div className="space-y-2">
          {rows.map((r) => (
            <Card key={r.id} className={r.is_active ? "" : "opacity-60"}>
              <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="font-semibold">{r.description}{r.supplier_name && <span className="text-muted-foreground font-normal"> · {r.supplier_name}</span>}</div>
                  <div className="text-sm text-muted-foreground flex gap-2 flex-wrap mt-1">
                    <span>Todo dia {r.day_of_month}</span>
                    {r.category_name && <Badge variant="secondary" className="text-xs">{r.category_name}</Badge>}
                    {r.cost_center_name && <Badge variant="outline" className="text-xs">{r.cost_center_name}</Badge>}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-lg font-bold">{brl(r.amount)}</span>
                  <Switch checked={r.is_active} onCheckedChange={(on) => toggle(r, on)} aria-label={`Gerar todo mês: ${r.description}`} />
                  <Button size="icon" variant="ghost" aria-label="Editar conta fixa" onClick={() => setEdit({ ...r })}><Pencil className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" aria-label="Apagar conta fixa" onClick={() => remove(r)}><Trash2 className="h-4 w-4" /></Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{edit?.id ? "Editar conta fixa" : "Nova conta fixa"}</DialogTitle>
            <DialogDescription>Mudanças valem para as próximas contas; as já lançadas não mudam.</DialogDescription>
          </DialogHeader>
          {edit && (
            <div className="grid gap-3">
              <div><Label htmlFor="fr-desc">O que é</Label><Input id="fr-desc" value={edit.description || ""} onChange={(e) => setEdit({ ...edit, description: e.target.value })} placeholder="Ex.: Aluguel da loja" /></div>
              <div><Label htmlFor="fr-sup">Fornecedor (opcional)</Label><Input id="fr-sup" value={edit.supplier_name || ""} onChange={(e) => setEdit({ ...edit, supplier_name: e.target.value })} /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label htmlFor="fr-amount">Valor</Label><Input id="fr-amount" type="number" step="0.01" min="0" value={edit.amount ?? ""} onChange={(e) => setEdit({ ...edit, amount: e.target.value as unknown as number })} /></div>
                <div><Label htmlFor="fr-day">Dia do vencimento</Label><Input id="fr-day" type="number" min="1" max="31" value={edit.day_of_month ?? ""} onChange={(e) => setEdit({ ...edit, day_of_month: Number(e.target.value) })} /></div>
              </div>
              <div><Label>Categoria</Label><CategorySelect kind="expense" value={edit.category_id || ""} onChange={(v) => setEdit({ ...edit, category_id: v })} /></div>
              <CostCenterSelect value={edit.cost_center_id || ""} onChange={(v) => setEdit({ ...edit, cost_center_id: v })} />
            </div>
          )}
          <DialogFooter><Button onClick={save} disabled={busy}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Salvar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ---------------- Categorias ----------------

function CategoriesTab() {
  const call = useFinance();
  const qc = useQueryClient();
  const { toast } = useToast();
  const { data: cats = [], isLoading } = useCategories();
  const [name, setName] = useState({ income: "", expense: "" });
  const reload = () => qc.invalidateQueries({ queryKey: ["finance-categories"] });
  const add = async (kind: "income" | "expense") => {
    if (await call({ action: "category_save", kind, name: name[kind] })) {
      setName({ ...name, [kind]: "" });
      reload();
    }
  };
  const remove = async (c: Category) => {
    const r = await call({ action: "category_delete", id: c.id });
    if (r) {
      toast({ title: r.result === "disabled" ? "Categoria desativada" : "Categoria apagada", description: r.result === "disabled" ? "Ela já tem lançamentos, então só some das opções." : undefined });
      reload();
    }
  };
  const reactivate = async (c: Category) => {
    if (await call({ action: "category_save", ...c, is_active: true })) reload();
  };
  if (isLoading) return <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin" /></div>;
  return (
    <div className="space-y-4">
    <div className="grid md:grid-cols-2 gap-4">
      {(["income", "expense"] as const).map((kind) => (
        <Card key={kind}>
          <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-2"><Tags className="h-4 w-4" /> {kind === "income" ? "Receitas (o que entra)" : "Despesas (o que sai)"}</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {cats.filter((c) => c.kind === kind).map((c) => (
              <div key={c.id} className={`flex items-center justify-between rounded border px-3 py-2 ${c.is_active ? "" : "opacity-60"}`}>
                <span>{c.name}{!c.is_active && " (desativada)"}</span>
                {c.is_active
                  ? <Button size="icon" variant="ghost" aria-label={`Apagar categoria ${c.name}`} onClick={() => remove(c)}><Trash2 className="h-4 w-4" /></Button>
                  : <Button size="sm" variant="outline" onClick={() => reactivate(c)}>Reativar</Button>}
              </div>
            ))}
            <div className="flex gap-2 pt-2">
              <Input placeholder="Nova categoria" aria-label={`Nova categoria de ${kind === "income" ? "receita" : "despesa"}`} value={name[kind]} onChange={(e) => setName({ ...name, [kind]: e.target.value })} onKeyDown={(e) => e.key === "Enter" && add(kind)} />
              <Button onClick={() => add(kind)} className="gap-1"><Plus className="h-4 w-4" /> Pôr</Button>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
    <CostCentersCard />
    </div>
  );
}

function CostCentersCard() {
  const call = useFinance();
  const qc = useQueryClient();
  const { toast } = useToast();
  const { data: list = [] } = useCostCenters();
  const [name, setName] = useState("");
  const reload = () => qc.invalidateQueries({ queryKey: ["finance-cost-centers"] });
  const add = async () => {
    if (name.trim() && await call({ action: "cost_center_save", name })) { setName(""); reload(); }
  };
  const remove = async (c: CostCenter) => {
    const r = await call({ action: "cost_center_delete", id: c.id });
    if (r) {
      toast({ title: r.result === "disabled" ? "Centro de custo desativado" : "Centro de custo apagado", description: r.result === "disabled" ? "Ele já tem lançamentos, então só some das opções." : undefined });
      reload();
    }
  };
  return (
    <Card>
      <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-2"><Tags className="h-4 w-4" /> Centros de custo</CardTitle>
        <p className="text-sm text-muted-foreground">Separe as contas por área, unidade ou serviço (ex.: Segurança do Trabalho, Loja, Filial). A DRE pode ser vista por centro de custo.</p></CardHeader>
      <CardContent className="space-y-2">
        {list.map((c) => (
          <div key={c.id} className={`flex items-center justify-between rounded border px-3 py-2 ${c.is_active ? "" : "opacity-60"}`}>
            <span>{c.name}{!c.is_active && " (desativado)"}</span>
            {c.is_active
              ? <Button size="icon" variant="ghost" aria-label={`Apagar centro de custo ${c.name}`} onClick={() => remove(c)}><Trash2 className="h-4 w-4" /></Button>
              : <Button size="sm" variant="outline" onClick={async () => { if (await call({ action: "cost_center_save", ...c, is_active: true })) reload(); }}>Reativar</Button>}
          </div>
        ))}
        <div className="flex gap-2 pt-2">
          <Input placeholder="Novo centro de custo" aria-label="Novo centro de custo" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
          <Button onClick={add} className="gap-1"><Plus className="h-4 w-4" /> Pôr</Button>
        </div>
      </CardContent>
    </Card>
  );
}

// ---------------- Ajustes: aviso no WhatsApp, multa e juros ----------------

function AlertTab() {
  const { tenantId } = useTenantAccess();
  const call = useFinance();
  const qc = useQueryClient();
  const { toast } = useToast();
  const { data } = useQuery({
    queryKey: ["finance-settings", tenantId],
    queryFn: async () => {
      const [s, p] = await Promise.all([
        db.functions.invoke("finance", { body: { tenant_id: tenantId, action: "settings" } }),
        db.functions.invoke("finance", { body: { tenant_id: tenantId, action: "alert_preview" } }),
      ]);
      if (s.error) throw s.error;
      return { settings: s.data.settings as { alert_whatsapp: boolean; alert_days: number; late_fee_percent: number; late_interest_percent: number; assistant_whatsapp: boolean; daily_summary: boolean; daily_summary_hour: number }, preview: (p.data?.text as string | null) ?? null };
    },
    enabled: !!tenantId,
  });
  const save = async (patch: Partial<{ alert_whatsapp: boolean; alert_days: number; late_fee_percent: number; late_interest_percent: number; assistant_whatsapp: boolean; daily_summary: boolean; daily_summary_hour: number }>) => {
    if (await call({ action: "settings_save", ...patch })) {
      toast({ title: "Ajuste salvo" });
      qc.invalidateQueries({ queryKey: ["finance-settings"] });
      qc.invalidateQueries({ queryKey: ["finance-late"] });
    }
  };
  if (!data) return <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin" /></div>;
  return (
    <div className="grid lg:grid-cols-2 gap-4">
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-2"><Bell className="h-4 w-4" /> Aviso de vencimento</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">Todo dia, às 8h, o sistema manda no WhatsApp dos administradores da empresa as contas a pagar vencidas e as que vão vencer. Use o telefone do seu perfil.</p>
          <div className="flex items-center justify-between">
            <Label htmlFor="fa-on">Mandar o aviso no WhatsApp</Label>
            <Switch id="fa-on" checked={data.settings.alert_whatsapp} onCheckedChange={(on) => save({ alert_whatsapp: on })} />
          </div>
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="fa-days">Avisar com quantos dias de antecedência</Label>
            <Input id="fa-days" type="number" min="0" max="15" className="w-24" defaultValue={data.settings.alert_days} onBlur={(e) => Number(e.target.value) !== data.settings.alert_days && save({ alert_days: Number(e.target.value) })} />
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">Como o aviso fica hoje</CardTitle></CardHeader>
        <CardContent>
          {data.preview
            ? <pre className="whitespace-pre-wrap text-sm rounded bg-muted p-3 font-sans">{data.preview}</pre>
            : <p className="text-sm text-muted-foreground">Nenhuma conta vencida ou perto de vencer. Hoje não sai aviso.</p>}
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-2"><MessageSquare className="h-4 w-4" /> Assistente do dono no WhatsApp</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">Do telefone do seu perfil, mande para o WhatsApp da empresa: <b>#resumo</b>, <b>#hoje</b>, <b>#mes</b>, <b>#saldo</b>, <b>#contas</b>, <b>#top</b> ou <b>#estoque</b>. A resposta chega na hora e a mensagem não abre atendimento. <b>#ajuda</b> mostra a lista.</p>
          <div className="flex items-center justify-between">
            <Label htmlFor="fa-assist">Responder aos comandos dos administradores</Label>
            <Switch id="fa-assist" checked={data.settings.assistant_whatsapp} onCheckedChange={(on) => save({ assistant_whatsapp: on })} />
          </div>
          <div className="flex items-center justify-between">
            <Label htmlFor="fa-summary">Mandar o resumo do dia todo dia</Label>
            <Switch id="fa-summary" checked={data.settings.daily_summary} onCheckedChange={(on) => save({ daily_summary: on })} />
          </div>
          {data.settings.daily_summary && (
            <div className="flex items-center justify-between gap-3">
              <Label>Horário do resumo</Label>
              <Select value={String(data.settings.daily_summary_hour)} onValueChange={(v) => save({ daily_summary_hour: Number(v) })}>
                <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
                <SelectContent>{Array.from({ length: 13 }, (_, i) => i + 8).map((h) => <SelectItem key={h} value={String(h)}>{h}h</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-2"><AlertTriangle className="h-4 w-4" /> Multa e juros no atraso</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">Valem para as parcelas a receber vencidas. A multa entra uma vez, e os juros contam por dia de atraso. A lista A receber e a ficha do cliente mostram o valor atualizado. Para venda ao consumidor, a lei limita a multa a 2%.</p>
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="fa-fee">Multa (%)</Label>
            <Input id="fa-fee" type="number" min="0" max="10" step="0.01" className="w-24" defaultValue={data.settings.late_fee_percent} onBlur={(e) => Number(e.target.value) !== Number(data.settings.late_fee_percent) && save({ late_fee_percent: Number(e.target.value) })} />
          </div>
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="fa-interest">Juros ao mês (%)</Label>
            <Input id="fa-interest" type="number" min="0" max="10" step="0.01" className="w-24" defaultValue={data.settings.late_interest_percent} onBlur={(e) => Number(e.target.value) !== Number(data.settings.late_interest_percent) && save({ late_interest_percent: Number(e.target.value) })} />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
