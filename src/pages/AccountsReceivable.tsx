import { Fragment, useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/hooks/useLanguage";
import { db } from "@/lib/db";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTenantAccess } from "@/hooks/useTenantAccess";
import { useAuth } from "@/hooks/useAuth";
import { CustomerFinanceDialog } from "@/components/finance/CustomerFinanceDialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Search, Loader2, DollarSign, CheckCircle, Clock, AlertTriangle, Calendar, TrendingUp, Users, FileText, QrCode, Send, RefreshCw, Copy, ExternalLink, CreditCard } from "lucide-react";
import { format } from "date-fns";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, PieChart, Pie, Cell } from "recharts";

const COLORS = ["hsl(var(--primary))", "hsl(var(--secondary))", "#F59E0B", "#EF4444", "#10B981", "#8B5CF6"];

/** Multa (uma vez) e juros ao mês proporcionais aos dias de atraso; o mesmo cálculo de CustomerSheetService::updatedAmount. */
function updatedAmount(amount: number, due: string, fee: number, interest: number): number {
  // Data local (a da loja), não a UTC: depois das 21h em Brasília a UTC já virou o dia.
  const days = Math.floor((Date.parse(format(new Date(), "yyyy-MM-dd")) - Date.parse(due.slice(0, 10))) / 86400000);
  if (days <= 0) return amount;
  return Math.round((amount + amount * fee / 100 + amount * interest / 100 / 30 * days) * 100) / 100;
}

/** Formas de cobrança que os gateways aceitam. */
const METHOD_LABELS: Record<string, string> = { pix: "⚡ Pix", boleto: "📄 Boleto", card: "💳 Cartão", crypto: "₿ Cripto" };

/** embedded: aba "A receber" dentro da tela Financeiro (sem o menu e o título da página). */
export default function AccountsReceivable({ embedded = false }: { embedded?: boolean }) {
  const { toast } = useToast();
  const { t } = useLanguage();
  const { tenantId } = useTenantAccess();
  const queryClient = useQueryClient();
  const { hasRole } = useAuth();
  const canCategorize = hasRole("super_admin") || hasRole("tenant_admin");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [payDialog, setPayDialog] = useState<any>(null);
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [busy, setBusy] = useState<string | null>(null);

  const { data: receivables = [], isLoading } = useQuery({
    queryKey: ["accounts_receivable", tenantId, statusFilter],
    queryFn: async () => {
      if (!tenantId) return [];
      let q = db.from("accounts_receivable").select("*, contacts(name, phone)").eq("tenant_id", tenantId).order("due_date", { ascending: true });
      if (statusFilter !== "all") q = q.eq("status", statusFilter);
      const { data, error } = await q;
      if (error) throw error;
      return data || [];
    },
    enabled: !!tenantId,
  });

  // Gateways que a empresa configurou (Configurações › Pagamentos)
  const { data: gateways = [] } = useQuery({
    queryKey: ["customer-charges-gateways", tenantId],
    queryFn: async () => {
      const { data, error } = await db.functions.invoke("customer-charges", { body: { action: "gateways", onlyActive: true } });
      if (error) throw error;
      return (data?.gateways || []) as Array<{ gateway_name: string; name: string; is_active: boolean; methods: string[] }>;
    },
    enabled: !!tenantId,
  });
  const activeGateways = gateways.filter((g) => g.is_active);

  // Categorias de receita (Financeiro › Categorias)
  const { data: incomeCategories = [] } = useQuery({
    queryKey: ["finance-categories", tenantId],
    queryFn: async () => {
      const { data, error } = await db.functions.invoke("finance", { body: { tenant_id: tenantId, action: "categories" } });
      if (error) throw error;
      return (data?.categories || []) as Array<{ id: string; name: string; kind: string; is_active: boolean }>;
    },
    enabled: !!tenantId && canCategorize,
    select: (all) => all.filter((c) => c.kind === "income"),
  });

  // Centros de custo (Financeiro › Categorias)
  const { data: costCenters = [] } = useQuery({
    queryKey: ["finance-cost-centers", tenantId],
    queryFn: async () => {
      const { data, error } = await db.functions.invoke("finance", { body: { tenant_id: tenantId, action: "cost_centers" } });
      if (error) throw error;
      return (data?.cost_centers || []) as Array<{ id: string; name: string; is_active: boolean }>;
    },
    enabled: !!tenantId && canCategorize,
  });

  // Multa e juros do atraso (Financeiro › Ajustes)
  const { data: late } = useQuery({
    queryKey: ["finance-late", tenantId],
    queryFn: async () => {
      const { data, error } = await db.functions.invoke("finance", { body: { tenant_id: tenantId, action: "settings" } });
      if (error) throw error;
      return { fee: Number(data.settings.late_fee_percent) || 0, interest: Number(data.settings.late_interest_percent) || 0 };
    },
    enabled: !!tenantId && canCategorize,
  });
  const [sheetContactId, setSheetContactId] = useState<string | null>(null);

  const reload = () => queryClient.invalidateQueries({ queryKey: ["accounts_receivable"] });

  const setCategory = async (r: any, categoryId: string) => {
    const { error } = await db.functions.invoke("finance", { body: { tenant_id: tenantId, action: "receivable_category", id: r.id, category_id: categoryId === "none" ? null : categoryId } });
    if (error) toast({ title: "Erro", description: error.message, variant: "destructive" });
    reload();
  };

  const setCostCenter = async (r: any, costCenterId: string) => {
    const { error } = await db.functions.invoke("finance", { body: { tenant_id: tenantId, action: "receivable_cost_center", id: r.id, cost_center_id: costCenterId === "none" ? null : costCenterId } });
    if (error) toast({ title: "Erro", description: error.message, variant: "destructive" });
    reload();
  };

  /** Chama a função de cobranças e devolve os dados (ou avisa o erro). */
  const run = async (id: string, body: Record<string, unknown>) => {
    setBusy(id);
    const { data, error } = await db.functions.invoke("customer-charges", { body });
    setBusy(null);
    if (error) {
      toast({ title: "Erro", description: error.message, variant: "destructive" });
      return null;
    }
    reload();
    return data;
  };

  const charge = async (r: any, gateway: string, method?: string) => {
    const data = await run(r.id, { action: "charge", receivableId: r.id, gateway, method, send: true });
    if (!data) return;
    if (data.sendError) {
      toast({ title: "Cobrança gerada", description: `Não deu para enviar agora: ${data.sendError}`, variant: "destructive" });
    } else {
      toast({ title: "Cobrança enviada", description: "O cliente recebeu a cobrança no WhatsApp." });
    }
  };

  const resend = async (r: any) => {
    const data = await run(r.id, { action: "send", receivableId: r.id });
    if (data) toast({ title: "Cobrança reenviada" });
  };

  const check = async (r: any) => {
    const data = await run(r.id, { action: "check", receivableId: r.id });
    if (data) toast({ title: data.paid ? "Pagamento confirmado!" : "Ainda não consta como pago", description: data.paid ? "A parcela foi baixada." : "Nada mudou no gateway." });
  };

  const copy = (text: string) => {
    navigator.clipboard.writeText(text);
    toast({ title: "Copiado" });
  };

  const markPaidMutation = useMutation({
    mutationFn: async (id: string) => {
      // Baixa pelo servidor: acontece uma única vez e avisa o cliente
      const { error } = await db.functions.invoke("customer-charges", {
        body: { action: "pay", receivableId: id, method: paymentMethod, notify: true },
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "Parcela marcada como paga!" });
      reload();
      setPayDialog(null);
    },
    onError: (err: any) => toast({ title: "Erro", description: err.message, variant: "destructive" }),
  });

  const filtered = receivables.filter((r: any) =>
    !search || r.contacts?.name?.toLowerCase().includes(search.toLowerCase()) || r.notes?.toLowerCase().includes(search.toLowerCase())
  );

  const totalPending = filtered.filter((r: any) => r.status === "pending").reduce((s: number, r: any) => s + Number(r.amount), 0);
  const totalOverdue = filtered.filter((r: any) => r.status === "overdue" || (r.status === "pending" && new Date(r.due_date) < new Date())).reduce((s: number, r: any) => s + Number(r.amount), 0);
  const totalPaid = filtered.filter((r: any) => r.status === "paid").reduce((s: number, r: any) => s + Number(r.amount), 0);
  const totalAll = totalPending + totalOverdue + totalPaid;

  // Charts data
  const clientBreakdown: Record<string, number> = {};
  filtered.forEach((r: any) => {
    const name = r.contacts?.name || "Sem cliente";
    clientBreakdown[name] = (clientBreakdown[name] || 0) + Number(r.amount);
  });
  const clientChartData = Object.entries(clientBreakdown)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([name, value]) => ({ name, value }));

  const monthlyBreakdown: Record<string, { pending: number; paid: number }> = {};
  filtered.forEach((r: any) => {
    const month = format(new Date(r.due_date), "MMM/yy");
    if (!monthlyBreakdown[month]) monthlyBreakdown[month] = { pending: 0, paid: 0 };
    if (r.status === "paid") monthlyBreakdown[month].paid += Number(r.amount);
    else monthlyBreakdown[month].pending += Number(r.amount);
  });
  const monthlyChartData = Object.entries(monthlyBreakdown).map(([month, v]) => ({ month, ...v }));

  const statusPieData = [
    { name: "Pendentes", value: totalPending, color: "#F59E0B" },
    { name: "Vencidas", value: totalOverdue, color: "#EF4444" },
    { name: "Pagas", value: totalPaid, color: "#10B981" },
  ].filter(d => d.value > 0);

  const uniqueClients = new Set(filtered.map((r: any) => r.contact_id)).size;

  const Wrap = embedded ? Fragment : AppLayout;

  return (
    <Wrap>
      <div className={embedded ? "space-y-6" : "p-4 md:p-6 space-y-6"}>
        {!embedded && <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2"><DollarSign className="h-6 w-6 text-primary" /> Contas a Receber</h1>
            <p className="text-muted-foreground text-sm">Carnê e crediário — parcelas dos clientes</p>
          </div>
        </div>}

        {/* Stats Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Card className="border-l-4 border-l-orange-500">
            <CardContent className="p-4">
              <div className="flex items-center gap-2 mb-1">
                <Clock className="h-4 w-4 text-orange-500" />
                <span className="text-xs text-muted-foreground">Pendentes</span>
              </div>
              <div className="text-xl font-bold">R$ {totalPending.toFixed(2)}</div>
            </CardContent>
          </Card>
          <Card className="border-l-4 border-l-destructive">
            <CardContent className="p-4">
              <div className="flex items-center gap-2 mb-1">
                <AlertTriangle className="h-4 w-4 text-destructive" />
                <span className="text-xs text-muted-foreground">Vencidas</span>
              </div>
              <div className="text-xl font-bold text-destructive">R$ {totalOverdue.toFixed(2)}</div>
            </CardContent>
          </Card>
          <Card className="border-l-4 border-l-green-500">
            <CardContent className="p-4">
              <div className="flex items-center gap-2 mb-1">
                <CheckCircle className="h-4 w-4 text-green-600" />
                <span className="text-xs text-muted-foreground">Pagas</span>
              </div>
              <div className="text-xl font-bold text-green-600">R$ {totalPaid.toFixed(2)}</div>
            </CardContent>
          </Card>
          <Card className="border-l-4 border-l-primary">
            <CardContent className="p-4">
              <div className="flex items-center gap-2 mb-1">
                <Users className="h-4 w-4 text-primary" />
                <span className="text-xs text-muted-foreground">Clientes</span>
              </div>
              <div className="text-xl font-bold">{uniqueClients}</div>
            </CardContent>
          </Card>
        </div>

        {/* Charts */}
        {filtered.length > 0 && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <Card>
              <CardHeader className="p-4 pb-2"><CardTitle className="text-sm flex items-center gap-2"><TrendingUp className="h-4 w-4" /> Por Mês</CardTitle></CardHeader>
              <CardContent className="p-4 h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monthlyChartData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="month" fontSize={10} />
                    <YAxis fontSize={10} />
                    <Tooltip formatter={(v: number) => `R$ ${v.toFixed(2)}`} />
                    <Bar dataKey="pending" name="Pendente" fill="#F59E0B" radius={[2, 2, 0, 0]} stackId="a" />
                    <Bar dataKey="paid" name="Pago" fill="#10B981" radius={[2, 2, 0, 0]} stackId="a" />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="p-4 pb-2"><CardTitle className="text-sm flex items-center gap-2"><FileText className="h-4 w-4" /> Status</CardTitle></CardHeader>
              <CardContent className="p-4 h-48 flex items-center justify-center">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={statusPieData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={60} label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`} labelLine={false} fontSize={10}>
                      {statusPieData.map((entry, index) => (
                        <Cell key={index} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v: number) => `R$ ${v.toFixed(2)}`} />
                  </PieChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="p-4 pb-2"><CardTitle className="text-sm flex items-center gap-2"><Users className="h-4 w-4" /> Top Clientes</CardTitle></CardHeader>
              <CardContent className="p-4 h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={clientChartData} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis type="number" fontSize={10} />
                    <YAxis dataKey="name" type="category" fontSize={9} width={80} />
                    <Tooltip formatter={(v: number) => `R$ ${v.toFixed(2)}`} />
                    <Bar dataKey="value" fill="hsl(var(--primary))" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Buscar por cliente..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-[180px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos ({filtered.length})</SelectItem>
              <SelectItem value="pending">Pendentes</SelectItem>
              <SelectItem value="paid">Pagas</SelectItem>
              <SelectItem value="overdue">Vencidas</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* List */}
        {isLoading ? (
          <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin" /></div>
        ) : filtered.length === 0 ? (
          <Card><CardContent className="p-12 text-center text-muted-foreground">Nenhuma conta a receber encontrada.</CardContent></Card>
        ) : (
          <div className="space-y-2">
            {filtered.map((r: any) => {
              const isOverdue = r.status === "pending" && new Date(r.due_date) < new Date();
              const daysUntilDue = Math.ceil((new Date(r.due_date).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
              return (
                <Card key={r.id} className={`transition-all hover:shadow-md ${isOverdue ? "border-destructive/50 bg-destructive/5" : r.status === "paid" ? "bg-green-50/50 dark:bg-green-950/10" : ""}`}>
                  <CardContent className="p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                    <div className="flex-1">
                      <div className="font-semibold flex items-center gap-2">
                        {r.contact_id ? (
                          <button type="button" className="hover:underline text-left" onClick={() => setSheetContactId(r.contact_id)} title="Abrir a ficha financeira">{r.contacts?.name || "Cliente"}</button>
                        ) : "Cliente não identificado"}
                        {r.contacts?.phone && <span className="text-xs text-muted-foreground font-normal">({r.contacts.phone})</span>}
                      </div>
                      <div className="text-sm text-muted-foreground flex items-center gap-2 flex-wrap mt-1">
                        <Badge variant="outline" className="text-xs">Parcela {r.installment_number}/{r.total_installments}</Badge>
                        <span className="flex items-center gap-1"><Calendar className="h-3 w-3" /> {format(new Date(r.due_date), "dd/MM/yyyy")}</span>
                        {r.status !== "paid" && !isOverdue && daysUntilDue <= 7 && daysUntilDue > 0 && (
                          <Badge className="bg-amber-100 text-amber-800 text-xs">Vence em {daysUntilDue}d</Badge>
                        )}
                        {r.gateway_charge_id && (
                          <Badge variant="outline" className="text-xs gap-1">
                            <QrCode className="h-3 w-3" /> Cobrança {r.sent_count > 0 ? `enviada ${r.sent_count}x` : "gerada"}
                          </Badge>
                        )}
                        {canCategorize && <Select value={r.category_id || "none"} onValueChange={(v) => setCategory(r, v)}>
                          <SelectTrigger className="h-6 w-auto gap-1 px-2 text-xs" aria-label="Categoria da receita"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">Sem categoria</SelectItem>
                            {incomeCategories.filter((c) => c.is_active || c.id === r.category_id).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                          </SelectContent>
                        </Select>}
                        {canCategorize && costCenters.length > 0 && <Select value={r.cost_center_id || "none"} onValueChange={(v) => setCostCenter(r, v)}>
                          <SelectTrigger className="h-6 w-auto gap-1 px-2 text-xs" aria-label="Centro de custo"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">Sem centro de custo</SelectItem>
                            {costCenters.filter((c) => c.is_active || c.id === r.cost_center_id).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                          </SelectContent>
                        </Select>}
                        {r.notes && <span className="text-xs italic">{r.notes}</span>}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <span className="text-lg font-bold">R$ {Number(r.amount).toFixed(2)}</span>
                        {isOverdue && late && (late.fee > 0 || late.interest > 0) && (
                          <div className="text-xs text-destructive">Com multa e juros: R$ {updatedAmount(Number(r.amount), r.due_date, late.fee, late.interest).toFixed(2)}</div>
                        )}
                        {r.paid_at && <div className="text-xs text-muted-foreground">Pago: {format(new Date(r.paid_at), "dd/MM/yy")}</div>}
                      </div>
                      {r.status === "paid" ? (
                        <Badge className="bg-green-600 text-white gap-1"><CheckCircle className="h-3 w-3" /> Paga</Badge>
                      ) : isOverdue ? (
                        <Badge variant="destructive" className="gap-1"><AlertTriangle className="h-3 w-3" /> Vencida</Badge>
                      ) : (
                        <Badge variant="outline" className="text-orange-600 border-orange-500 gap-1"><Clock className="h-3 w-3" /> Pendente</Badge>
                      )}
                      {r.status !== "paid" && (
                        <>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button size="sm" variant="outline" className="gap-1" disabled={busy === r.id}>
                                {busy === r.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <QrCode className="h-4 w-4" />} Cobrar
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-60">
                              {activeGateways.length === 0 ? (
                                <DropdownMenuItem disabled className="text-xs">
                                  Nenhum gateway ativo — configure em Configurações › Pagamentos
                                </DropdownMenuItem>
                              ) : (
                                activeGateways.map((g) => (
                                  <div key={g.gateway_name}>
                                    <DropdownMenuLabel className="text-xs flex items-center gap-1">
                                      <CreditCard className="h-3 w-3" /> {g.name}
                                    </DropdownMenuLabel>
                                    {(g.methods || []).map((m) => (
                                      <DropdownMenuItem key={m} onClick={() => charge(r, g.gateway_name, m)}>
                                        {METHOD_LABELS[m] || m}
                                      </DropdownMenuItem>
                                    ))}
                                  </div>
                                ))
                              )}
                              {r.gateway_charge_id && (
                                <>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem onClick={() => resend(r)}><Send className="h-4 w-4 mr-2" /> Reenviar no WhatsApp</DropdownMenuItem>
                                  <DropdownMenuItem onClick={() => check(r)}><RefreshCw className="h-4 w-4 mr-2" /> Conferir pagamento</DropdownMenuItem>
                                  {r.pix_code && <DropdownMenuItem onClick={() => copy(r.pix_code)}><Copy className="h-4 w-4 mr-2" /> Copiar código Pix</DropdownMenuItem>}
                                  {r.payment_url && (
                                    <DropdownMenuItem onClick={() => window.open(r.payment_url, "_blank", "noopener")}>
                                      <ExternalLink className="h-4 w-4 mr-2" /> Abrir link de pagamento
                                    </DropdownMenuItem>
                                  )}
                                  {r.boleto_line && <DropdownMenuItem onClick={() => copy(r.boleto_line)}><Copy className="h-4 w-4 mr-2" /> Copiar linha digitável</DropdownMenuItem>}
                                </>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                          <Button size="sm" className="gap-1" onClick={() => setPayDialog(r)}>
                            <CheckCircle className="h-4 w-4" /> Baixar
                          </Button>
                        </>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* Pay Dialog */}
      <Dialog open={!!payDialog} onOpenChange={() => setPayDialog(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Confirmar Pagamento</DialogTitle>
            <DialogDescription>
              {payDialog?.contacts?.name} — Parcela {payDialog?.installment_number}/{payDialog?.total_installments} — R$ {Number(payDialog?.amount || 0).toFixed(2)}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              {[
                { value: "cash", label: "💵 Dinheiro" },
                { value: "pix", label: "⚡ PIX" },
                { value: "credit_card", label: "💳 Crédito" },
                { value: "debit_card", label: "💳 Débito" },
                { value: "transfer", label: "🏦 Transferência" },
                { value: "boleto", label: "📄 Boleto" },
              ].map(m => (
                <button
                  key={m.value}
                  className={`p-2.5 rounded-lg border-2 text-sm font-medium transition-all ${paymentMethod === m.value ? "border-primary bg-primary/10 shadow-sm" : "border-border hover:border-primary/50"}`}
                  onClick={() => setPaymentMethod(m.value)}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <Button className="w-full" onClick={() => markPaidMutation.mutate(payDialog.id)} disabled={markPaidMutation.isPending}>
              {markPaidMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Confirmar Pagamento
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <CustomerFinanceDialog contactId={sheetContactId} onClose={() => setSheetContactId(null)} />
    </Wrap>
  );
}
