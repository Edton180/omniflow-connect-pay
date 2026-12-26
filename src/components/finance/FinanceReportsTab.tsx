/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Relatórios do Financeiro: DRE gerencial mês a mês e fluxo de caixa (realizado e projetado).
 */
import { Fragment, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { db } from "@/lib/db";
import { buildXlsx } from "@/lib/xlsx-lite";
import { useTenantAccess } from "@/hooks/useTenantAccess";
import { AlertTriangle, Download, Loader2 } from "lucide-react";

type Month = { label: string; gross: number; discounts: number; returns: number; net: number; cogs: number; gross_profit: number; card_fees: number;
  other_income: number; income_by_category: Record<string, number>; expenses: number; expenses_by_category: Record<string, number>; result: number; margin: number | null };
type Dre = { months: Month[]; total: Month };
type Flow = { realized: { label: string; in: number; out: number; net: number }[]; opening: number; closing: number; total_in: number; total_out: number;
  first_negative: string | null; lowest: { date: string; balance: number }; days: { date: string; in: number; out: number; balance: number; items: { direction: "in" | "out"; amount: number; description: string }[] }[];
  accounts: { name: string; balance: number }[] };

const brl = (v: number) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dm = (d: string) => format(new Date(d + "T12:00:00"), "dd/MM");
const tone = (v: number) => (v < 0 ? "text-destructive" : "");

function useCall() {
  const { tenantId } = useTenantAccess();
  return { tenantId, call: async (body: Record<string, unknown>) => {
    const { data, error } = await db.functions.invoke("finance", { body: { tenant_id: tenantId, ...body } });
    if (error) throw new Error(error.message);
    return data;
  } };
}

export function FinanceReportsTab() {
  const [view, setView] = useState<"dre" | "fluxo">("dre");
  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <Button variant={view === "dre" ? "default" : "outline"} onClick={() => setView("dre")}>DRE</Button>
        <Button variant={view === "fluxo" ? "default" : "outline"} onClick={() => setView("fluxo")}>Fluxo de caixa</Button>
      </div>
      {view === "dre" ? <DreView /> : <FlowView />}
    </div>
  );
}

function DreView() {
  const { tenantId, call } = useCall();
  const now = new Date();
  const [from, setFrom] = useState(format(new Date(now.getFullYear(), now.getMonth() - 2, 1), "yyyy-MM"));
  const [to, setTo] = useState(format(now, "yyyy-MM"));
  const [center, setCenter] = useState("all");
  const { data: centers = [] } = useQuery({
    queryKey: ["finance-cost-centers", tenantId],
    enabled: !!tenantId,
    queryFn: async () => ((await call({ action: "cost_centers" })) as { cost_centers: { id: string; name: string; is_active: boolean }[] }).cost_centers,
  });
  const { data, isLoading, error } = useQuery({
    queryKey: ["finance-dre", tenantId, from, to, center],
    enabled: !!tenantId && !!from && !!to,
    queryFn: async () => (await call({ action: "dre", from: `${from}-01`, to: `${to}-01`, cost_center_id: center === "all" ? "" : center })) as Dre,
  });
  const cols = data ? [...data.months, data.total] : [];
  const expenseCats = data ? Object.keys(data.total.expenses_by_category) : [];
  const incomeCats = data ? Object.keys(data.total.income_by_category) : [];
  type Row = [string, (m: Month) => number, "strong" | "sub" | "neg" | ""];
  const rows: Row[] = [
    ["Receita bruta de vendas", (m) => m.gross, ""],
    ["(−) Descontos", (m) => -m.discounts, "neg"],
    ["(−) Devoluções", (m) => -m.returns, "neg"],
    ["(=) Receita líquida", (m) => m.net, "strong"],
    ["(−) Custo dos produtos vendidos", (m) => -m.cogs, "neg"],
    ["(=) Lucro bruto", (m) => m.gross_profit, "strong"],
    ["(−) Taxa da maquininha", (m) => -m.card_fees, "neg"],
    ...(incomeCats.length ? [["(+) Outras receitas", (m: Month) => m.other_income, ""] as Row, ...incomeCats.map((c) => [`    ${c}`, (m: Month) => m.income_by_category[c] || 0, "sub"] as Row)] : []),
    ["(−) Despesas", (m) => -m.expenses, "neg"],
    ...expenseCats.map((c) => [`    ${c}`, (m: Month) => -(m.expenses_by_category[c] || 0), "sub"] as Row),
    ["(=) Resultado do período", (m) => m.result, "strong"],
  ];
  const exportXlsx = () => {
    if (!data) return;
    const blob = buildXlsx([{ name: "DRE", rows: [["", ...cols.map((c) => c.label)], ...rows.map(([label, f]) => [label.trim(), ...cols.map((c) => Math.round(f(c) * 100) / 100)]),
      ["Margem (%)", ...cols.map((c) => c.margin ?? "")]] }]);
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `dre-${from}-a-${to}.xlsx`; a.click(); URL.revokeObjectURL(a.href);
  };

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-end gap-3">
          <CardTitle className="text-base mr-auto">DRE gerencial</CardTitle>
          <div className="space-y-1"><Label className="text-xs">De</Label><Input type="month" value={from} onChange={(e) => setFrom(e.target.value)} className="h-9 w-40" /></div>
          <div className="space-y-1"><Label className="text-xs">Até</Label><Input type="month" value={to} onChange={(e) => setTo(e.target.value)} className="h-9 w-40" /></div>
          {centers.length > 0 && <div className="space-y-1"><Label className="text-xs">Centro de custo</Label><Select value={center} onValueChange={setCenter}><SelectTrigger className="h-9 w-48" aria-label="Centro de custo da DRE"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">Todos</SelectItem>{centers.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent></Select></div>}
          <Button variant="outline" size="sm" disabled={!data} onClick={exportXlsx}><Download className="h-4 w-4 mr-1" />Excel</Button>
        </div>
        <p className="text-xs text-muted-foreground">Por competência: vendas concluídas no mês, custo pelo cadastro do produto (ou pela entrada), contas a pagar pelo vencimento e os lançamentos à mão ou da conciliação. Transferências entre contas não entram.{center !== "all" && " Com um centro de custo escolhido, entram só as contas e os lançamentos dele (as vendas do PDV não têm centro de custo)."}</p>
      </CardHeader>
      <CardContent>
        {isLoading ? <Loader2 className="h-5 w-5 animate-spin mx-auto my-6" /> : error ? <p className="text-sm text-destructive">{(error as Error).message}</p> : data && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b"><th className="p-2 text-left" />{cols.map((c, i) => <th key={i} className={`p-2 text-right whitespace-nowrap ${i === cols.length - 1 ? "bg-muted/50" : ""}`}>{c.label}</th>)}</tr></thead>
              <tbody>
                {rows.map(([label, f, kind]) => (
                  <tr key={label} className={kind === "strong" ? "border-t font-semibold" : ""}>
                    <td className={`p-2 whitespace-pre ${kind === "sub" ? "text-muted-foreground text-xs" : ""}`}>{label}</td>
                    {cols.map((c, i) => <td key={i} className={`p-2 text-right whitespace-nowrap ${tone(f(c))} ${kind === "sub" ? "text-xs text-muted-foreground" : ""} ${i === cols.length - 1 ? "bg-muted/50" : ""}`}>{brl(f(c))}</td>)}
                  </tr>
                ))}
                <tr className="border-t"><td className="p-2 text-muted-foreground">Margem sobre a receita líquida</td>
                  {cols.map((c, i) => <td key={i} className={`p-2 text-right ${i === cols.length - 1 ? "bg-muted/50" : ""}`}>{c.margin === null ? "—" : `${c.margin.toLocaleString("pt-BR")}%`}</td>)}</tr>
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function FlowView() {
  const { tenantId, call } = useCall();
  const [days, setDays] = useState("90");
  const [open, setOpen] = useState<string | null>(null);
  const { data, isLoading, error } = useQuery({
    queryKey: ["finance-cashflow", tenantId, days],
    enabled: !!tenantId,
    queryFn: async () => (await call({ action: "cashflow", days: Number(days) })) as Flow,
  });
  if (isLoading) return <Loader2 className="h-5 w-5 animate-spin mx-auto my-6" />;
  if (error) return <p className="text-sm text-destructive">{(error as Error).message}</p>;
  if (!data) return null;
  const chart = [{ date: "Hoje", balance: data.opening }, ...data.days.map((d) => ({ date: dm(d.date), balance: d.balance }))];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">Projeção dos próximos</span>
        <Select value={days} onValueChange={setDays}>
          <SelectTrigger className="w-28 h-9"><SelectValue /></SelectTrigger>
          <SelectContent>{["30", "60", "90", "180"].map((d) => <SelectItem key={d} value={d}>{d} dias</SelectItem>)}</SelectContent>
        </Select>
      </div>
      {data.first_negative && (
        <div className="flex items-start gap-2 rounded-md border border-destructive/50 bg-destructive/5 p-3 text-sm">
          <AlertTriangle className="h-4 w-4 text-destructive mt-0.5" />
          <span>O saldo fica negativo em <b>{dm(data.first_negative)}</b>. O ponto mais baixo é {brl(data.lowest.balance)} em {dm(data.lowest.date)}. Antecipe recebimentos ou renegocie vencimentos.</span>
        </div>
      )}
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        {[["Saldo hoje", data.opening], ["Entradas previstas", data.total_in], ["Saídas previstas", -data.total_out], [`Saldo em ${days} dias`, data.closing]].map(([l, v]) => (
          <Card key={l as string}><CardContent className="p-3"><p className="text-xs text-muted-foreground">{l}</p><p className={`text-lg font-semibold ${tone(v as number)}`}>{brl(v as number)}</p></CardContent></Card>
        ))}
      </div>
      <Card><CardContent className="p-3">
        <p className="text-sm font-medium mb-2">Saldo projetado</p>
        <ResponsiveContainer width="100%" height={220}>
          <AreaChart data={chart}>
            <CartesianGrid strokeDasharray="3 3" className="stroke-muted/30" />
            <XAxis dataKey="date" tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }} axisLine={{ stroke: "hsl(var(--border))" }} />
            <YAxis tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }} axisLine={{ stroke: "hsl(var(--border))" }} width={80} tickFormatter={(v) => Number(v).toLocaleString("pt-BR")} />
            <Tooltip formatter={(v: number) => brl(v)} contentStyle={{ backgroundColor: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8 }} />
            <ReferenceLine y={0} stroke="hsl(var(--destructive))" strokeDasharray="4 4" />
            <Area type="stepAfter" dataKey="balance" name="Saldo" stroke="hsl(var(--primary))" fill="hsl(var(--primary))" fillOpacity={0.15} strokeWidth={2} />
          </AreaChart>
        </ResponsiveContainer>
        <p className="text-xs text-muted-foreground">Saldo de hoje das contas ativas ({data.accounts.map((a) => `${a.name}: ${brl(a.balance)}`).join(" · ") || "nenhuma conta"}), mais o que está a receber, menos as contas a pagar e as contas fixas que ainda não viraram conta. O que está vencido conta para hoje.</p>
      </CardContent></Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card><CardContent className="p-3">
          <p className="text-sm font-medium mb-2">Dia a dia</p>
          {data.days.length === 0 ? <p className="text-sm text-muted-foreground">Nada previsto no período.</p> : (
            <div className="max-h-96 overflow-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-background text-muted-foreground"><tr><th className="p-1 text-left">Dia</th><th className="p-1 text-right">Entra</th><th className="p-1 text-right">Sai</th><th className="p-1 text-right">Saldo</th></tr></thead>
                <tbody>
                  {data.days.map((d) => (
                    <Fragment key={d.date}>
                      <tr className="border-t cursor-pointer hover:bg-muted/40" onClick={() => setOpen(open === d.date ? null : d.date)}>
                        <td className="p-1">{dm(d.date)}</td><td className="p-1 text-right text-green-600">{d.in ? brl(d.in) : ""}</td>
                        <td className="p-1 text-right text-destructive">{d.out ? brl(d.out) : ""}</td><td className={`p-1 text-right font-medium ${tone(d.balance)}`}>{brl(d.balance)}</td>
                      </tr>
                      {open === d.date && d.items.map((i, k) => (
                        <tr key={k} className="text-xs text-muted-foreground"><td /><td colSpan={2} className="p-1">{i.description}</td><td className={`p-1 text-right ${i.direction === "out" ? "text-destructive" : "text-green-600"}`}>{brl(i.direction === "out" ? -i.amount : i.amount)}</td></tr>
                      ))}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent></Card>
        <Card><CardContent className="p-3">
          <p className="text-sm font-medium mb-2">Realizado nos últimos meses</p>
          <table className="w-full text-sm">
            <thead className="text-muted-foreground"><tr><th className="p-1 text-left">Mês</th><th className="p-1 text-right">Entrou</th><th className="p-1 text-right">Saiu</th><th className="p-1 text-right">Sobrou</th></tr></thead>
            <tbody>
              {data.realized.map((m) => (
                <tr key={m.label} className="border-t"><td className="p-1">{m.label}</td><td className="p-1 text-right">{brl(m.in)}</td><td className="p-1 text-right">{brl(m.out)}</td><td className={`p-1 text-right font-medium ${tone(m.net)}`}>{brl(m.net)}</td></tr>
              ))}
            </tbody>
          </table>
          <p className="text-xs text-muted-foreground mt-2">Pelo extrato das contas do Caixa e bancos, sem as transferências entre elas.</p>
        </CardContent></Card>
      </div>
    </div>
  );
}
