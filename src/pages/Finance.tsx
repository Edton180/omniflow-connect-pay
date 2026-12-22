import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { AlertTriangle, Bell, CalendarClock, CheckCircle, Clock, Loader2, Pencil, Plus, Repeat, RotateCcw, Search, Tags, Trash2, Wallet, XCircle } from "lucide-react";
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

type Category = { id: string; name: string; kind: "income" | "expense"; color?: string | null; is_active: boolean };
type Payable = {
  id: string; description: string; supplier_name?: string | null; category_id?: string | null; category_name?: string | null;
  amount: number; due_date: string; status: "pending" | "paid" | "cancelled"; paid_at?: string | null; paid_amount?: number | null;
  payment_method?: string | null; document?: string | null; notes?: string | null; installment_number: number; total_installments: number;
  recurring_id?: string | null; late: boolean;
};
type Recurring = { id: string; description: string; supplier_name?: string | null; category_id?: string | null; category_name?: string | null; amount: number; day_of_month: number; is_active: boolean; notes?: string | null };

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

export default function Finance() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("aba") || "pagar";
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
          <p className="text-muted-foreground text-sm">Contas a pagar e a receber, contas fixas do mês e categorias</p>
        </div>
        <Tabs value={tab} onValueChange={(v) => setParams({ aba: v }, { replace: true })}>
          <TabsList className="flex-wrap h-auto">
            <TabsTrigger value="pagar">A pagar</TabsTrigger>
            <TabsTrigger value="receber">A receber</TabsTrigger>
            <TabsTrigger value="fixas">Contas fixas</TabsTrigger>
            <TabsTrigger value="categorias">Categorias</TabsTrigger>
            <TabsTrigger value="aviso">Aviso no WhatsApp</TabsTrigger>
          </TabsList>
          <TabsContent value="pagar" className="mt-4"><PayablesTab /></TabsContent>
          <TabsContent value="receber" className="mt-4"><AccountsReceivable embedded /></TabsContent>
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
  const [pay, setPay] = useState<{ row: Payable; amount: string; date: string; method: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const { data: cats = [] } = useCategories();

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
    const r = await call({ action: "payable_pay", id: pay.row.id, paid_amount: pay.amount, paid_date: pay.date, payment_method: pay.method });
    setBusy(false);
    if (!r) return;
    toast({ title: "Pagamento registrado" });
    setPay(null);
    reload();
  };
  const act = async (action: string, id: string, msg: string) => {
    if (await call({ action, id })) {
      toast({ title: msg });
      reload();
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
                      <Button size="sm" onClick={() => setPay({ row: r, amount: String(r.amount), date: today(), method: "pix" })}>Pagar</Button>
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
            </div>
          )}
          <DialogFooter><Button onClick={confirmPay} disabled={busy}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Confirmar pagamento</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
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
  );
}

// ---------------- Aviso no WhatsApp ----------------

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
      return { settings: s.data.settings as { alert_whatsapp: boolean; alert_days: number }, preview: (p.data?.text as string | null) ?? null };
    },
    enabled: !!tenantId,
  });
  const save = async (patch: Partial<{ alert_whatsapp: boolean; alert_days: number }>) => {
    if (await call({ action: "settings_save", ...data?.settings, ...patch })) {
      toast({ title: "Aviso salvo" });
      qc.invalidateQueries({ queryKey: ["finance-settings"] });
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
    </div>
  );
}
