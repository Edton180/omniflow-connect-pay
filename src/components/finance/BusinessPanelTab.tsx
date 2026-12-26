/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Painel do dono: vendas de hoje e do mês, contas do dia, saldo, formas de pagamento, mais vendidos
 * e estoque baixo, numa tela só.
 */
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent } from "@/components/ui/card";
import { db } from "@/lib/db";
import { useTenantAccess } from "@/hooks/useTenantAccess";
import { AlertTriangle, Loader2 } from "lucide-react";

type Sum = { count: number; total: number };
type Panel = {
  date: string;
  today: { count: number; total: number; average: number };
  month: { count: number; total: number; average: number; vs_prev: number | null; prev_total: number };
  daily: { date: string; total: number }[];
  top_products: { name: string; quantity: number; total: number }[];
  methods: { method: string; label: string; total: number }[];
  receivable_today: Sum; receivable_overdue: Sum; payable_today: Sum; payable_overdue: Sum;
  balance: number; accounts: { name: string; balance: number }[];
  low_stock: { count: number; items: { name: string; stock_quantity: number; stock_min: number }[] };
  open_quotes: number; picking_queue: number;
};

const brl = (v: number) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function Kpi({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "bad" | "good" }) {
  return (
    <Card><CardContent className="p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`text-xl font-semibold ${tone === "bad" ? "text-destructive" : ""}`}>{value}</p>
      {hint && <p className={`text-xs ${tone === "good" ? "text-green-600" : tone === "bad" ? "text-destructive" : "text-muted-foreground"}`}>{hint}</p>}
    </CardContent></Card>
  );
}

export function BusinessPanelTab() {
  const { tenantId } = useTenantAccess();
  const { data: p, isLoading, error } = useQuery({
    queryKey: ["finance-panel", tenantId],
    enabled: !!tenantId,
    refetchInterval: 120_000,
    queryFn: async () => {
      const { data, error } = await db.functions.invoke("finance", { body: { tenant_id: tenantId, action: "panel" } });
      if (error) throw new Error(error.message);
      return data.panel as Panel;
    },
  });
  if (isLoading) return <Loader2 className="h-5 w-5 animate-spin mx-auto my-6" />;
  if (error) return <p className="text-sm text-destructive">{(error as Error).message}</p>;
  if (!p) return null;
  const vs = p.month.vs_prev;
  const maxMethod = Math.max(1, ...p.methods.map((m) => m.total));

  return (
    <div className="space-y-4">
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <Kpi label="Vendas hoje" value={brl(p.today.total)} hint={`${p.today.count} venda(s) · ticket médio ${brl(p.today.average)}`} />
        <Kpi label="Vendas no mês" value={brl(p.month.total)} tone={vs === null ? undefined : vs >= 0 ? "good" : "bad"}
          hint={vs === null ? `${p.month.count} venda(s)` : `${vs >= 0 ? "+" : ""}${vs.toLocaleString("pt-BR")}% sobre o mês passado até o mesmo dia`} />
        <Kpi label="Saldo nas contas" value={brl(p.balance)} tone={p.balance < 0 ? "bad" : undefined} hint={p.accounts.map((a) => a.name).join(" · ") || "Cadastre as contas em Caixa e bancos"} />
        <Kpi label="Ticket médio do mês" value={brl(p.month.average)} hint={`${p.month.count} venda(s)`} />
      </div>
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <Kpi label="A receber hoje" value={brl(p.receivable_today.total)} hint={p.receivable_overdue.count ? `Vencido: ${brl(p.receivable_overdue.total)} (${p.receivable_overdue.count})` : "Nada vencido"} tone={p.receivable_overdue.count ? "bad" : undefined} />
        <Kpi label="A pagar hoje" value={brl(p.payable_today.total)} hint={p.payable_overdue.count ? `Vencido: ${brl(p.payable_overdue.total)} (${p.payable_overdue.count})` : "Nada vencido"} tone={p.payable_overdue.count ? "bad" : undefined} />
        <Kpi label="Orçamentos em aberto" value={String(p.open_quotes)} />
        <Kpi label="Pedidos para separar" value={String(p.picking_queue)} />
      </div>
      <Card><CardContent className="p-3">
        <p className="text-sm font-medium mb-2">Vendas dos últimos 30 dias</p>
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={p.daily.map((d) => ({ ...d, label: format(new Date(d.date + "T12:00:00"), "dd/MM") }))}>
            <CartesianGrid strokeDasharray="3 3" className="stroke-muted/30" vertical={false} />
            <XAxis dataKey="label" tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }} axisLine={{ stroke: "hsl(var(--border))" }} interval="preserveStartEnd" />
            <YAxis tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }} axisLine={{ stroke: "hsl(var(--border))" }} width={70} tickFormatter={(v) => Number(v).toLocaleString("pt-BR")} />
            <Tooltip formatter={(v: number) => brl(v)} contentStyle={{ backgroundColor: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8 }} />
            <Bar dataKey="total" name="Vendas" fill="hsl(var(--primary))" radius={[3, 3, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </CardContent></Card>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card><CardContent className="p-3 space-y-2">
          <p className="text-sm font-medium">Formas de pagamento no mês</p>
          {p.methods.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma venda no mês.</p> : p.methods.map((m) => (
            <div key={m.method} className="space-y-0.5">
              <div className="flex justify-between text-sm"><span>{m.label}</span><span>{brl(m.total)}</span></div>
              <div className="h-1.5 rounded bg-muted"><div className="h-1.5 rounded bg-primary" style={{ width: `${(m.total / maxMethod) * 100}%` }} /></div>
            </div>
          ))}
        </CardContent></Card>
        <Card><CardContent className="p-3 space-y-1">
          <p className="text-sm font-medium mb-1">Mais vendidos no mês</p>
          {p.top_products.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma venda no mês.</p> : p.top_products.map((t, i) => (
            <div key={t.name} className="flex justify-between gap-2 text-sm"><span className="truncate">{i + 1}. {t.name}</span><span className="text-muted-foreground whitespace-nowrap">{t.quantity.toLocaleString("pt-BR")} un · {brl(t.total)}</span></div>
          ))}
        </CardContent></Card>
        <Card><CardContent className="p-3 space-y-1">
          <p className="text-sm font-medium mb-1 flex items-center gap-1">{p.low_stock.count > 0 && <AlertTriangle className="h-4 w-4 text-destructive" />}Estoque baixo ({p.low_stock.count})</p>
          {p.low_stock.count === 0 ? <p className="text-sm text-muted-foreground">Nenhum produto abaixo do mínimo.</p> : p.low_stock.items.map((s) => (
            <div key={s.name} className="flex justify-between gap-2 text-sm"><span className="truncate">{s.name}</span><span className="text-destructive whitespace-nowrap">{Number(s.stock_quantity).toLocaleString("pt-BR")} / mín. {Number(s.stock_min).toLocaleString("pt-BR")}</span></div>
          ))}
        </CardContent></Card>
      </div>
    </div>
  );
}
