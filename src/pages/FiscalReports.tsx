import { useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";
import { useTenantAccess } from "@/hooks/useTenantAccess";
import { TenantSelector } from "@/components/common/TenantSelector";
import { useLanguage } from "@/hooks/useLanguage";
import { FileText, Download, Loader2, DollarSign, TrendingUp, Receipt, Store, PieChart } from "lucide-react";
import { format, startOfMonth, endOfMonth, startOfDay, endOfDay, subDays } from "date-fns";
import { PieChart as RechartsPie, Pie, Cell, ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts";

const COLORS = ["hsl(262,83%,58%)", "hsl(217,91%,60%)", "hsl(25,95%,53%)", "hsl(142,76%,36%)", "hsl(0,84%,60%)", "hsl(45,93%,47%)"];

export default function FiscalReports() {
  const { toast } = useToast();
  const { t } = useLanguage();
  const { tenantId, isSuperAdmin, tenants, selectedTenantId, setSelectedTenantId } = useTenantAccess();
  const [startDate, setStartDate] = useState(format(startOfMonth(new Date()), "yyyy-MM-dd"));
  const [endDate, setEndDate] = useState(format(endOfMonth(new Date()), "yyyy-MM-dd"));
  const [storeFilter, setStoreFilter] = useState("");

  const { data: stores = [] } = useQuery({
    queryKey: ["stores_report", tenantId],
    queryFn: async () => {
      if (!tenantId) return [];
      const { data } = await supabase.from("stores").select("id, name").eq("tenant_id", tenantId).eq("is_active", true);
      return data || [];
    },
    enabled: !!tenantId,
  });

  const { data: orders = [], isLoading } = useQuery({
    queryKey: ["fiscal_report", tenantId, startDate, endDate, storeFilter],
    queryFn: async () => {
      if (!tenantId) return [];
      let query = supabase.from("service_orders").select("*, contacts(name)").eq("tenant_id", tenantId)
        .gte("created_at", `${startDate}T00:00:00`).lte("created_at", `${endDate}T23:59:59`)
        .order("created_at", { ascending: false });
      if (storeFilter) query = query.eq("store_id", storeFilter);
      const { data, error } = await query;
      if (error) throw error;
      return data || [];
    },
    enabled: !!tenantId,
  });

  const totalSales = orders.reduce((s: number, o: any) => s + (Number(o.total_value) || 0), 0);
  const totalDiscount = orders.reduce((s: number, o: any) => s + (Number(o.discount_value) || 0), 0);
  const avgTicket = orders.length > 0 ? totalSales / orders.length : 0;
  const paidOrders = orders.filter((o: any) => o.payment_status === "paid");
  const estimatedTax = totalSales * 0.12;

  // Payment method breakdown
  const paymentData = orders.reduce((acc: Record<string, number>, o: any) => {
    const method = o.payment_method || "Outros";
    acc[method] = (acc[method] || 0) + (Number(o.total_value) || 0);
    return acc;
  }, {});
  const pieData = Object.entries(paymentData).map(([name, value]) => ({ name, value }));

  // Daily sales
  const dailyData = orders.reduce((acc: Record<string, number>, o: any) => {
    const day = format(new Date(o.created_at), "dd/MM");
    acc[day] = (acc[day] || 0) + (Number(o.total_value) || 0);
    return acc;
  }, {});
  const barData = Object.entries(dailyData).map(([name, value]) => ({ name, value })).reverse();

  const exportCSV = () => {
    const header = "Nº OS,Data,Cliente,Valor,Desconto,Líquido,Forma Pgto,Status\n";
    const rows = orders.map((o: any) =>
      `${o.order_number},${format(new Date(o.created_at), "dd/MM/yyyy")},${o.contacts?.name || ""},${Number(o.total_value).toFixed(2)},${Number(o.discount_value || 0).toFixed(2)},${(Number(o.total_value) - Number(o.discount_value || 0)).toFixed(2)},${o.payment_method || ""},${o.payment_status || ""}`
    ).join("\n");
    const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `relatorio-fiscal-${startDate}-${endDate}.csv`; a.click();
    toast({ title: t("common.success"), description: "CSV exportado!" });
  };

  return (
    <AppLayout>
      <div className="p-4 md:p-6 space-y-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <FileText className="h-6 w-6 text-primary" /> Relatórios Fiscais
            </h1>
            <p className="text-sm text-muted-foreground">Vendas, impostos e faturamento</p>
          </div>
          <Button variant="outline" onClick={exportCSV} disabled={orders.length === 0}>
            <Download className="h-4 w-4 mr-2" /> Exportar CSV
          </Button>
        </div>

        {isSuperAdmin && <TenantSelector tenants={tenants} value={selectedTenantId} onChange={setSelectedTenantId} />}

        <div className="flex flex-col sm:flex-row gap-3 items-end flex-wrap">
          <div className="space-y-1">
            <label className="text-sm font-medium">Início</label>
            <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-auto" />
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium">Fim</label>
            <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="w-auto" />
          </div>
          {stores.length > 0 && (
            <div className="space-y-1">
              <label className="text-sm font-medium">Loja</label>
              <Select value={storeFilter} onValueChange={setStoreFilter}>
                <SelectTrigger className="w-[180px]"><SelectValue placeholder="Todas as lojas" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="">Todas</SelectItem>
                  {stores.map((s: any) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => { setStartDate(format(new Date(), "yyyy-MM-dd")); setEndDate(format(new Date(), "yyyy-MM-dd")); }}>Hoje</Button>
            <Button size="sm" variant="outline" onClick={() => { setStartDate(format(subDays(new Date(), 7), "yyyy-MM-dd")); setEndDate(format(new Date(), "yyyy-MM-dd")); }}>7 dias</Button>
            <Button size="sm" variant="outline" onClick={() => { setStartDate(format(startOfMonth(new Date()), "yyyy-MM-dd")); setEndDate(format(endOfMonth(new Date()), "yyyy-MM-dd")); }}>Mês</Button>
          </div>
        </div>

        {/* KPIs */}
        <div className="grid gap-4 grid-cols-2 sm:grid-cols-4">
          <Card><CardContent className="p-4"><div className="flex items-center gap-3"><DollarSign className="h-8 w-8 text-primary" /><div><div className="text-xl font-bold">R$ {totalSales.toFixed(2)}</div><div className="text-xs text-muted-foreground">Faturamento Bruto</div></div></div></CardContent></Card>
          <Card><CardContent className="p-4"><div className="flex items-center gap-3"><TrendingUp className="h-8 w-8 text-green-500" /><div><div className="text-xl font-bold">R$ {avgTicket.toFixed(2)}</div><div className="text-xs text-muted-foreground">Ticket Médio</div></div></div></CardContent></Card>
          <Card><CardContent className="p-4"><div className="flex items-center gap-3"><Receipt className="h-8 w-8 text-blue-500" /><div><div className="text-xl font-bold">{orders.length}</div><div className="text-xs text-muted-foreground">Total Vendas</div></div></div></CardContent></Card>
          <Card><CardContent className="p-4"><div className="flex items-center gap-3"><FileText className="h-8 w-8 text-orange-500" /><div><div className="text-xl font-bold">R$ {estimatedTax.toFixed(2)}</div><div className="text-xs text-muted-foreground">Impostos Est.</div></div></div></CardContent></Card>
        </div>

        {/* Charts */}
        {orders.length > 0 && (
          <div className="grid gap-4 grid-cols-1 lg:grid-cols-2">
            <Card>
              <CardHeader><CardTitle className="text-sm">Vendas por Dia</CardTitle></CardHeader>
              <CardContent className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={barData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="name" fontSize={10} />
                    <YAxis fontSize={10} />
                    <Tooltip formatter={(v: number) => `R$ ${v.toFixed(2)}`} />
                    <Bar dataKey="value" fill="hsl(262,83%,58%)" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle className="text-sm">Formas de Pagamento</CardTitle></CardHeader>
              <CardContent className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <RechartsPie>
                    <Pie data={pieData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80} label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}>
                      {pieData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                    </Pie>
                    <Tooltip formatter={(v: number) => `R$ ${v.toFixed(2)}`} />
                  </RechartsPie>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Table */}
        {isLoading ? (
          <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin" /></div>
        ) : orders.length === 0 ? (
          <Card><CardContent className="p-12 text-center text-muted-foreground">Nenhuma venda no período selecionado</CardContent></Card>
        ) : (
          <Card>
            <CardHeader><CardTitle className="text-sm">Detalhamento ({orders.length} vendas)</CardTitle></CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left">
                      <th className="p-2">Nº</th><th className="p-2">Data</th><th className="p-2">Cliente</th>
                      <th className="p-2 text-right">Valor</th><th className="p-2 text-right">Desc.</th>
                      <th className="p-2">Pgto</th><th className="p-2">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orders.map((o: any) => (
                      <tr key={o.id} className="border-b hover:bg-muted/50">
                        <td className="p-2 font-mono text-xs">#{o.order_number}</td>
                        <td className="p-2 text-xs">{format(new Date(o.created_at), "dd/MM/yyyy")}</td>
                        <td className="p-2 text-xs">{o.contacts?.name || "—"}</td>
                        <td className="p-2 text-right font-medium text-xs">R$ {Number(o.total_value).toFixed(2)}</td>
                        <td className="p-2 text-right text-xs">{Number(o.discount_value || 0) > 0 ? `R$ ${Number(o.discount_value).toFixed(2)}` : "—"}</td>
                        <td className="p-2"><Badge variant="outline" className="text-xs">{o.payment_method || "—"}</Badge></td>
                        <td className="p-2">
                          <Badge variant={o.payment_status === "paid" ? "default" : "secondary"} className={`text-xs ${o.payment_status === "paid" ? "bg-green-600 dark:bg-green-700" : ""}`}>
                            {o.payment_status === "paid" ? "Pago" : o.payment_status === "partially_paid" ? "Parcial" : "Pendente"}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </AppLayout>
  );
}
