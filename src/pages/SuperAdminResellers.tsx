/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Super admin › Revenda: empresas parceiras (revendedores), clientes, faturamento, faturas vencidas,
 * taxa, carteira e ganhos de cada uma. Daqui o super admin cadastra revendedores, muda as regras,
 * desliga a revenda, abre a ficha (/admin/revenda/<id>) e o painel do parceiro (/partner/clients?parceiro=<id>).
 */
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { db } from "@/lib/db";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { StatusBadge } from "@/components/common/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { buildXlsx } from "@/lib/xlsx-lite";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TenantDialogWithUser } from "@/components/admin/TenantDialogWithUser";
import { ResellerSettingsDialog, resellerCall, type ResellerRules } from "@/components/admin/ResellerSettingsDialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import { AlertTriangle, Download, ExternalLink, FileText, Info, Pencil, Plus, Power, Search, Store } from "lucide-react";

type Tenant = {
  id: string; name: string; is_active: boolean; is_partner: boolean; parent_tenant_id: string | null;
  partner_max_clients: number | null; partner_fee_percent: number | null; partner_payout_mode: string | null;
  partner_wallet_balance: number | null; partner_wallet_empty_since: string | null; partner_suspended_at: string | null;
  partner_grace_days: number | null; partner_low_balance: number | null; partner_allowed_modules: string[] | string | null;
};
type ResellerNumbers = {
  clients: number; active_clients: number; mrr: number; overdue: number; overdue_amount: number;
  earned_month: number; earned_total: number; low_balance: boolean; admin_email: string | null; admin_name: string | null;
};
type Overview = { partners: Record<string, ResellerNumbers>; months: Record<string, number>; by_month: Record<string, Record<string, number>> };

const money = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const monthLabel = (k: string) => `${MONTHS[Number(k.slice(5, 7)) - 1]}/${k.slice(2, 4)}`;
const DAY = 86_400_000;
const modulesOf = (v: Tenant["partner_allowed_modules"]): string[] => (Array.isArray(v) ? v : (() => { try { return JSON.parse(v ?? "[]") ?? []; } catch { return []; } })());

const FILTERS: Record<string, { label: string; test: (t: Tenant, n?: ResellerNumbers) => boolean }> = {
  all: { label: "Todos", test: () => true },
  active: { label: "Ativos", test: (t) => !t.partner_suspended_at && t.is_active },
  suspended: { label: "Revenda suspensa", test: (t) => !!t.partner_suspended_at },
  low: { label: "Saldo baixo", test: (_t, n) => !!n?.low_balance },
  full: { label: "Limite de clientes cheio", test: (t, n) => t.partner_max_clients != null && (n?.clients ?? 0) >= t.partner_max_clients },
  overdue: { label: "Com faturas vencidas", test: (_t, n) => (n?.overdue ?? 0) > 0 },
};

export default function SuperAdminResellers() {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<ResellerRules | null | undefined>(undefined); // undefined = fechado, null = novo
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");

  const { data: tenants = [], isLoading } = useQuery({
    queryKey: ["admin-resellers"],
    queryFn: async () => {
      const { data, error } = await db.from("tenants")
        .select("id, name, is_active, is_partner, parent_tenant_id, partner_max_clients, partner_fee_percent, partner_payout_mode, partner_wallet_balance, partner_wallet_empty_since, partner_suspended_at, partner_grace_days, partner_low_balance, partner_allowed_modules")
        .order("name");
      if (error) throw error;
      return (data ?? []) as Tenant[];
    },
  });

  // Números de cada revendedor (clientes, faturamento, vencidas) e os seus ganhos com ele
  const { data: overview } = useQuery({
    queryKey: ["admin-reseller-overview"],
    queryFn: () => resellerCall<Overview>({ action: "overview" }),
  });
  const numbers = overview?.partners ?? {};
  const totals = Object.values(numbers).reduce((a, e) => ({ month: a.month + e.earned_month, total: a.total + e.earned_total, mrr: a.mrr + e.mrr }), { month: 0, total: 0, mrr: 0 });

  const partners = tenants.filter((t) => t.is_partner);
  const clientsOf = useMemo(() => {
    const n: Record<string, number> = {};
    for (const t of tenants) if (t.parent_tenant_id) n[t.parent_tenant_id] = (n[t.parent_tenant_id] ?? 0) + 1;
    return n;
  }, [tenants]);
  // Pode virar parceira: empresa que ainda não é parceira nem cliente de um parceiro
  const candidates = tenants.filter((t) => !t.is_partner && !t.parent_tenant_id);
  const term = search.trim().toLowerCase();
  const shown = partners.filter((t) => FILTERS[filter].test(t, numbers[t.id])
    && (!term || t.name.toLowerCase().includes(term) || (numbers[t.id]?.admin_email ?? "").toLowerCase().includes(term)));

  const reload = () => {
    queryClient.invalidateQueries({ queryKey: ["admin-resellers"] });
    queryClient.invalidateQueries({ queryKey: ["admin-reseller-overview"] });
  };

  // Pontos de atenção: carteira, limite, faturas vencidas e revendas suspensas
  const alerts = partners.flatMap((t) => {
    const n = numbers[t.id];
    const out: { id: string; name: string; text: string; tone: "danger" | "warning" }[] = [];
    if (t.partner_suspended_at) out.push({ id: t.id, name: t.name, text: "revenda suspensa", tone: "danger" });
    if (t.partner_wallet_empty_since && n?.low_balance) {
      const ends = new Date(t.partner_wallet_empty_since.replace(" ", "T") + "Z").getTime() + (t.partner_grace_days ?? 7) * DAY;
      const days = Math.ceil((ends - Date.now()) / DAY);
      out.push({ id: t.id, name: t.name, text: days > 0 ? `carteira zerada: os clientes são suspensos em ${days} dia(s)` : "carteira zerada: clientes suspensos", tone: "danger" });
    } else if (n?.low_balance) {
      out.push({ id: t.id, name: t.name, text: `saldo baixo na carteira (${money(Number(t.partner_wallet_balance ?? 0))})`, tone: "warning" });
    }
    const used = clientsOf[t.id] ?? 0;
    if (t.partner_max_clients != null && t.partner_max_clients > 0 && used >= t.partner_max_clients * 0.9) {
      out.push({ id: t.id, name: t.name, text: used >= t.partner_max_clients ? `limite de clientes cheio (${used} de ${t.partner_max_clients})` : `perto do limite de clientes (${used} de ${t.partner_max_clients})`, tone: "warning" });
    }
    if (n?.overdue) out.push({ id: t.id, name: t.name, text: `${n.overdue} fatura(s) vencida(s) dos clientes (${money(n.overdue_amount)})`, tone: "warning" });
    return out;
  });
  const chart = Object.entries(overview?.months ?? {}).map(([k, v]) => ({ month: monthLabel(k), value: v }));

  const exportXlsx = () => {
    const monthKeys = Object.keys(overview?.months ?? {});
    const list = partners.map((t) => {
      const n = numbers[t.id];
      return [t.name, n?.admin_email ?? "", clientsOf[t.id] ?? 0, t.partner_max_clients ?? "sem limite", n?.mrr ?? 0, n?.overdue ?? 0, n?.overdue_amount ?? 0,
        Number(t.partner_fee_percent ?? 0), payoutLabel(t), Number(t.partner_wallet_balance ?? 0), n?.earned_month ?? 0, n?.earned_total ?? 0,
        t.partner_suspended_at ? "Revenda suspensa" : t.is_active ? "Ativa" : "Inativa"];
    });
    const blob = buildXlsx([
      { name: "Revendedores", rows: [["Revendedor", "Administrador", "Clientes", "Limite", "Faturamento/mês (R$)", "Faturas vencidas", "Valor vencido (R$)",
        "Taxa (%)", "Recebimento", "Carteira (R$)", "Seus ganhos no mês (R$)", "Seus ganhos no total (R$)", "Situação"], ...list] },
      { name: "Ganhos por mês", rows: [["Revendedor", ...monthKeys.map(monthLabel)],
        ...partners.map((t) => [t.name, ...monthKeys.map((k) => overview?.by_month?.[t.id]?.[k] ?? 0)]),
        ["Total", ...monthKeys.map((k) => overview?.months?.[k] ?? 0)]] },
    ]);
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `revenda-${new Date().toISOString().slice(0, 10)}.xlsx`; a.click(); URL.revokeObjectURL(a.href);
  };

  const turnOff = async (t: Tenant) => {
    if ((clientsOf[t.id] ?? 0) > 0 && !window.confirm(`${t.name} tem ${clientsOf[t.id]} cliente(s). Os clientes continuam funcionando, mas o parceiro perde o painel de revenda. Desligar?`)) return;
    setSaving(true);
    try {
      const { error } = await db.from("tenants").update({ is_partner: false }).eq("id", t.id);
      if (error) throw error;
      toast.success("Revenda desligada para esta empresa.");
      reload();
    } catch (e) {
      toast.error("Não deu certo", { description: (e as Error).message });
    } finally {
      setSaving(false);
    }
  };

  const payoutLabel = (t: Tenant) => (t.partner_payout_mode === "split" ? "Divisão automática" : "Gateway do parceiro");
  const rulesOf = (t: Tenant): ResellerRules => ({
    id: t.id, name: t.name, max_clients: t.partner_max_clients, fee_percent: t.partner_fee_percent, payout_mode: t.partner_payout_mode,
    grace_days: t.partner_grace_days, low_balance: t.partner_low_balance, allowed_modules: modulesOf(t.partner_allowed_modules),
  });

  return (
    <AppLayout>
      <div className="space-y-6 p-4 md:p-6">
        <PageHeader
          icon={Store}
          title="Revenda"
          description="Empresas parceiras que revendem o sistema com a marca delas: clientes, faturamento, taxa da plataforma, carteira e os seus ganhos."
          actions={
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" disabled={!partners.length} onClick={exportXlsx}><Download className="mr-2 h-4 w-4" /> Exportar planilha</Button>
              <Button onClick={() => setEditing(null)}><Plus className="mr-2 h-4 w-4" /> Nova empresa parceira</Button>
            </div>
          }
        />

        <Alert>
          <Info className="h-4 w-4" />
          <AlertDescription className="text-sm">
            A empresa parceira cria e administra as empresas-clientes dela em <b>Revenda › Meus clientes</b>, com planos e preços próprios.
            A taxa da plataforma é a porcentagem de cada fatura paga pelos clientes do parceiro: na divisão automática ela já sai no gateway;
            com o gateway do parceiro, é debitada da carteira pré-paga. Clique no nome (ou no ícone de ficha) para ver tudo de um revendedor, suspender a revenda,
            mover clientes e fazer anotações; no ícone de <b>Abrir painel</b> você vê o painel como o parceiro vê; o ícone vermelho desliga a revenda.
          </AlertDescription>
        </Alert>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card><CardContent className="p-4"><p className="text-sm text-muted-foreground">Seus ganhos com a revenda neste mês</p><p className="text-2xl font-bold">{money(totals.month)}</p></CardContent></Card>
          <Card><CardContent className="p-4"><p className="text-sm text-muted-foreground">Seus ganhos com a revenda (total)</p><p className="text-2xl font-bold">{money(totals.total)}</p></CardContent></Card>
          <Card><CardContent className="p-4"><p className="text-sm text-muted-foreground">Faturamento mensal dos revendedores</p><p className="text-2xl font-bold">{money(totals.mrr)}</p></CardContent></Card>
          <Card><CardContent className="p-4"><p className="text-sm text-muted-foreground">Empresas parceiras · clientes delas</p><p className="text-2xl font-bold">{partners.length} · {partners.reduce((n, t) => n + (clientsOf[t.id] ?? 0), 0)}</p></CardContent></Card>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base">Seus ganhos com a revenda, mês a mês</CardTitle></CardHeader>
            <CardContent className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chart}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="month" fontSize={12} />
                  <YAxis fontSize={12} width={60} tickFormatter={(v) => `R$ ${v}`} />
                  <Tooltip formatter={(v: number) => money(v)} />
                  <Bar dataKey="value" name="Ganhos" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><AlertTriangle className="h-4 w-4" /> Precisa de atenção</CardTitle></CardHeader>
            <CardContent className="max-h-56 space-y-2 overflow-y-auto">
              {!alerts.length ? <p className="text-sm text-muted-foreground">Nada pendente: carteiras com saldo, limites folgados e nenhuma fatura vencida.</p> : alerts.map((a, i) => (
                <div key={i} className="flex items-start gap-2 text-sm">
                  <StatusBadge label={a.tone === "danger" ? "Urgente" : "Atenção"} tone={a.tone} />
                  <span><Link to={`/admin/revenda/${a.id}`} className="font-medium hover:underline">{a.name}</Link>: {a.text}</span>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        <div className="flex flex-wrap gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-8" placeholder="Buscar por nome ou e-mail do administrador" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Select value={filter} onValueChange={setFilter}>
            <SelectTrigger className="w-[220px]" aria-label="Filtrar revendedores"><SelectValue /></SelectTrigger>
            <SelectContent>{Object.entries(FILTERS).map(([k, f]) => <SelectItem key={k} value={k}>{f.label}</SelectItem>)}</SelectContent>
          </Select>
        </div>

        <Card>
          <CardContent className="p-0">
            {isLoading ? (
              <div className="space-y-2 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
            ) : !partners.length ? (
              <p className="p-6 text-sm text-muted-foreground">Nenhuma empresa parceira ainda. Clique em <b>Nova empresa parceira</b> para começar.</p>
            ) : !shown.length ? (
              <p className="p-6 text-sm text-muted-foreground">Nenhum revendedor com esse filtro.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Empresa</TableHead>
                    <TableHead>Clientes</TableHead>
                    <TableHead className="text-right whitespace-nowrap">Faturamento/mês</TableHead>
                    <TableHead>Vencidas</TableHead>
                    <TableHead>Taxa</TableHead>
                    <TableHead>Carteira</TableHead>
                    <TableHead className="text-right whitespace-nowrap" title="No mês · no total">Seus ganhos</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {shown.map((t) => {
                    const n = numbers[t.id];
                    const fee = Number(t.partner_fee_percent ?? 0);
                    const wallet = t.partner_payout_mode !== "split" && fee > 0;
                    const balance = Number(t.partner_wallet_balance ?? 0);
                    const low = Number(t.partner_low_balance ?? 50);
                    return (
                      <TableRow key={t.id}>
                        <TableCell>
                          <Link to={`/admin/revenda/${t.id}`} className="font-medium hover:underline">{t.name}</Link>
                          {n?.admin_email && <p className="text-xs text-muted-foreground">{n.admin_email}</p>}
                          {t.partner_suspended_at
                            ? <StatusBadge label="Revenda suspensa" tone="danger" />
                            : !t.is_active && <StatusBadge status="inactive" label="Empresa inativa" />}
                        </TableCell>
                        <TableCell>{clientsOf[t.id] ?? 0}{t.partner_max_clients != null ? ` de ${t.partner_max_clients}` : ""}</TableCell>
                        <TableCell className="text-right tabular-nums">{money(n?.mrr ?? 0)}</TableCell>
                        <TableCell>{n?.overdue ? <StatusBadge label={`${n.overdue} · ${money(n.overdue_amount)}`} tone="danger" /> : <span className="text-muted-foreground">—</span>}</TableCell>
                        <TableCell>{fee ? `${fee}%` : "—"}<p className="whitespace-nowrap text-xs text-muted-foreground">{payoutLabel(t)}</p></TableCell>
                        <TableCell>
                          {wallet
                            ? <StatusBadge label={money(balance)} tone={balance <= 0 ? "danger" : balance < low ? "warning" : "success"} />
                            : <span className="text-muted-foreground">Não usa</span>}
                        </TableCell>
                        <TableCell className="text-right tabular-nums whitespace-nowrap">{money(n?.earned_month ?? 0)}<p className="text-xs text-muted-foreground">total {money(n?.earned_total ?? 0)}</p></TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-2">
                            <Button size="sm" variant="outline" asChild title="Ficha do revendedor">
                              <Link to={`/admin/revenda/${t.id}`} aria-label={`Ficha de ${t.name}`}><FileText className="h-4 w-4" /></Link>
                            </Button>
                            <Button size="sm" variant="outline" asChild title="Abrir painel">
                              <Link to={`/partner/clients?parceiro=${t.id}`} aria-label={`Abrir painel de ${t.name}`}><ExternalLink className="h-4 w-4" /></Link>
                            </Button>
                            <Button size="sm" variant="outline" aria-label={`Editar ${t.name}`} onClick={() => setEditing(rulesOf(t))}>
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button size="sm" variant="ghost" className="text-destructive" disabled={saving} title="Desligar a revenda" aria-label={`Desligar a revenda de ${t.name}`} onClick={() => turnOff(t)}><Power className="h-4 w-4" /></Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>

      <ResellerSettingsDialog
        open={editing !== undefined}
        onOpenChange={(o) => !o && setEditing(undefined)}
        rules={editing ?? null}
        candidates={candidates}
        onSaved={reload}
        onCreateCompany={() => { setEditing(undefined); setCreating(true); }}
      />
      <TenantDialogWithUser open={creating} onOpenChange={setCreating} defaultPartner onSuccess={reload} />
    </AppLayout>
  );
}
