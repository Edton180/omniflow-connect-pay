import { useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";
import { useTenantAccess } from "@/hooks/useTenantAccess";
import { useLanguage } from "@/hooks/useLanguage";
import { FileText, Download, Loader2, DollarSign, TrendingUp, Receipt } from "lucide-react";
import { format, startOfMonth, endOfMonth } from "date-fns";

export default function FiscalReports() {
  const { toast } = useToast();
  const { t } = useLanguage();
  const { tenantId } = useTenantAccess();
  const [startDate, setStartDate] = useState(format(startOfMonth(new Date()), "yyyy-MM-dd"));
  const [endDate, setEndDate] = useState(format(endOfMonth(new Date()), "yyyy-MM-dd"));

  const { data: orders = [], isLoading } = useQuery({
    queryKey: ["fiscal_report", tenantId, startDate, endDate],
    queryFn: async () => {
      if (!tenantId) return [];
      const { data, error } = await supabase
        .from("service_orders")
        .select("*, contacts(name)")
        .eq("tenant_id", tenantId)
        .gte("created_at", `${startDate}T00:00:00`)
        .lte("created_at", `${endDate}T23:59:59`)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data || [];
    },
    enabled: !!tenantId,
  });

  const totalSales = orders.reduce((s: number, o: any) => s + (Number(o.total_value) || 0), 0);
  const totalDiscount = orders.reduce((s: number, o: any) => s + (Number(o.discount_value) || 0), 0);
  const avgTicket = orders.length > 0 ? totalSales / orders.length : 0;
  const paidOrders = orders.filter((o: any) => o.payment_status === "paid");
  const estimatedTax = totalSales * 0.12; // Simples Nacional avg

  const exportCSV = () => {
    const header = "Nº OS,Data,Cliente,Valor,Desconto,Líquido,Forma Pgto,Status\n";
    const rows = orders.map((o: any) =>
      `${o.order_number},${format(new Date(o.created_at), "dd/MM/yyyy")},${o.contacts?.name || ""},${Number(o.total_value).toFixed(2)},${Number(o.discount_value || 0).toFixed(2)},${(Number(o.total_value) - Number(o.discount_value || 0)).toFixed(2)},${o.payment_method || ""},${o.payment_status || ""}`
    ).join("\n");
    const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `relatorio-fiscal-${startDate}-${endDate}.csv`;
    a.click();
    toast({ title: t("common.success"), description: "CSV exportado!" });
  };

  return (
    <AppLayout>
      <div className="p-4 md:p-6 space-y-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <FileText className="h-6 w-6 text-primary" /> {t("fiscalReports.title") || "Relatórios Fiscais"}
            </h1>
            <p className="text-sm text-muted-foreground">{t("fiscalReports.subtitle") || "Vendas, impostos e faturamento"}</p>
          </div>
          <Button variant="outline" onClick={exportCSV} disabled={orders.length === 0}>
            <Download className="h-4 w-4 mr-2" /> Exportar CSV
          </Button>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 items-end">
          <div className="space-y-1">
            <label className="text-sm font-medium">Data Início</label>
            <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium">Data Fim</label>
            <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </div>
        </div>

        <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
          <Card><CardContent className="p-4"><div className="flex items-center gap-3"><DollarSign className="h-8 w-8 text-primary" /><div><div className="text-2xl font-bold">R$ {totalSales.toFixed(2)}</div><div className="text-xs text-muted-foreground">Faturamento Bruto</div></div></div></CardContent></Card>
          <Card><CardContent className="p-4"><div className="flex items-center gap-3"><TrendingUp className="h-8 w-8 text-green-500" /><div><div className="text-2xl font-bold">R$ {avgTicket.toFixed(2)}</div><div className="text-xs text-muted-foreground">Ticket Médio</div></div></div></CardContent></Card>
          <Card><CardContent className="p-4"><div className="flex items-center gap-3"><Receipt className="h-8 w-8 text-blue-500" /><div><div className="text-2xl font-bold">{orders.length}</div><div className="text-xs text-muted-foreground">Total de Vendas</div></div></div></CardContent></Card>
          <Card><CardContent className="p-4"><div className="flex items-center gap-3"><FileText className="h-8 w-8 text-orange-500" /><div><div className="text-2xl font-bold">R$ {estimatedTax.toFixed(2)}</div><div className="text-xs text-muted-foreground">Impostos Estimados</div></div></div></CardContent></Card>
        </div>

        {isLoading ? (
          <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin" /></div>
        ) : orders.length === 0 ? (
          <Card><CardContent className="p-12 text-center text-muted-foreground">Nenhuma venda no período selecionado</CardContent></Card>
        ) : (
          <Card>
            <CardHeader><CardTitle>Detalhamento de Vendas</CardTitle></CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left">
                      <th className="p-2">Nº OS</th>
                      <th className="p-2">Data</th>
                      <th className="p-2">Cliente</th>
                      <th className="p-2 text-right">Valor</th>
                      <th className="p-2 text-right">Desconto</th>
                      <th className="p-2">Forma Pgto</th>
                      <th className="p-2">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orders.map((o: any) => (
                      <tr key={o.id} className="border-b hover:bg-muted/50">
                        <td className="p-2 font-mono">#{o.order_number}</td>
                        <td className="p-2">{format(new Date(o.created_at), "dd/MM/yyyy")}</td>
                        <td className="p-2">{o.contacts?.name || "-"}</td>
                        <td className="p-2 text-right font-medium">R$ {Number(o.total_value).toFixed(2)}</td>
                        <td className="p-2 text-right">{Number(o.discount_value || 0) > 0 ? `R$ ${Number(o.discount_value).toFixed(2)}` : "-"}</td>
                        <td className="p-2"><Badge variant="outline" className="text-xs">{o.payment_method || "-"}</Badge></td>
                        <td className="p-2">
                          <Badge variant={o.payment_status === "paid" ? "default" : "secondary"} className={o.payment_status === "paid" ? "bg-green-600" : ""}>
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
