/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Relatório de vendas do PDV por período: totais, comissão por vendedor e curva ABC dos produtos.
 * Os números vêm do servidor (pdv › sales_report). Precisa da permissão "Ver Relatórios".
 */
import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { db } from "@/lib/db";
import { useToast } from "@/hooks/use-toast";
import { Download, Loader2 } from "lucide-react";

const brl = (v: number) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

interface Props { open: boolean; onOpenChange: (o: boolean) => void; tenantId: string | null; stores: any[] }

export function SalesReportDialog({ open, onOpenChange, tenantId, stores }: Props) {
  const { toast } = useToast();
  const today = new Date();
  const [from, setFrom] = useState(day(new Date(today.getFullYear(), today.getMonth(), 1)));
  const [to, setTo] = useState(day(today));
  const [storeId, setStoreId] = useState("all");
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<any>(null);

  const load = async () => {
    setLoading(true);
    const { data, error } = await db.functions.invoke("pdv", { body: { action: "sales_report", tenant_id: tenantId, from, to, store_id: storeId === "all" ? null : storeId } });
    setLoading(false);
    if (error) { toast({ title: "Erro", description: error.message, variant: "destructive" }); return; }
    setReport(data?.report ?? null);
  };

  const exportCsv = () => {
    if (!report) return;
    const q = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [
      ["Produto", "Quantidade", "Faturamento", "Participação %", "Curva", "Lucro"].join(";"),
      ...report.products.map((p: any) => [q(p.name), p.quantity, p.revenue, p.share, p.class, p.profit ?? ""].join(";")),
      "",
      ["Vendedor", "Vendas", "Total", "Comissão %", "Comissão"].join(";"),
      ...report.by_seller.map((s: any) => [q(s.name), s.count, s.total, s.commission_percent ?? "", s.commission].join(";")),
    ];
    const url = URL.createObjectURL(new Blob(["\ufeff" + rows.join("\n")], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = `vendas-${report.from}-a-${report.to}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  const classColor: Record<string, string> = { A: "bg-green-600", B: "bg-amber-500", C: "bg-muted-foreground" };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Relatório de vendas</DialogTitle>
          <DialogDescription>Vendas concluídas no período, já descontadas as devoluções. Comissão: configure o % de cada vendedor em Permissões do PDV.</DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1"><Label className="text-xs">De</Label><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-9 w-40" /></div>
          <div className="space-y-1"><Label className="text-xs">Até</Label><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="h-9 w-40" /></div>
          {stores.length > 1 && (
            <div className="space-y-1"><Label className="text-xs">Loja</Label>
              <Select value={storeId} onValueChange={setStoreId}>
                <SelectTrigger className="h-9 w-44"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas as lojas</SelectItem>
                  {stores.map((s: any) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                </SelectContent>
              </Select></div>
          )}
          <Button onClick={load} disabled={loading || !tenantId}>{loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Gerar</Button>
          {report && <Button variant="outline" onClick={exportCsv}><Download className="mr-1 h-4 w-4" /> Planilha (CSV)</Button>}
        </div>

        {report && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {[["Vendas", String(report.count)], ["Faturamento", brl(report.gross)], ["Devoluções", brl(report.returns)], ["Líquido", brl(report.net)], ["Ticket médio", brl(report.average_ticket)]].map(([k, v]) => (
                <div key={k} className="rounded-lg border p-2 text-center"><p className="text-xs text-muted-foreground">{k}</p><p className="font-bold">{v}</p></div>
              ))}
            </div>

            <div>
              <p className="mb-1 text-sm font-semibold">Vendedores e comissão</p>
              <table className="w-full text-sm">
                <thead className="text-xs text-muted-foreground"><tr><th className="text-left">Vendedor</th><th className="text-right">Vendas</th><th className="text-right">Total</th><th className="text-right">Comissão</th></tr></thead>
                <tbody>
                  {report.by_seller.map((s: any) => (
                    <tr key={s.user_id ?? "none"} className="border-t">
                      <td className="py-1">{s.name}</td><td className="text-right">{s.count}</td><td className="text-right">{brl(s.total)}</td>
                      <td className="text-right">{s.commission_percent != null ? `${brl(s.commission)} (${s.commission_percent}%)` : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div>
              <p className="mb-1 text-sm font-semibold">Produtos (curva ABC)</p>
              <p className="mb-2 text-xs text-muted-foreground">A: os que fazem 80% do faturamento (nunca podem faltar). B: os 15% seguintes. C: o resto.</p>
              <table className="w-full text-sm">
                <thead className="text-xs text-muted-foreground"><tr><th className="text-left">Curva</th><th className="text-left">Produto</th><th className="text-right">Qtd</th><th className="text-right">Faturamento</th><th className="text-right">%</th><th className="text-right">Lucro</th></tr></thead>
                <tbody>
                  {report.products.map((p: any, i: number) => (
                    <tr key={`${p.product_id ?? p.name}-${i}`} className="border-t">
                      <td className="py-1"><Badge className={`${classColor[p.class]} text-white`}>{p.class}</Badge></td>
                      <td>{p.name}</td><td className="text-right">{Number(p.quantity).toLocaleString("pt-BR")}</td>
                      <td className="text-right">{brl(p.revenue)}</td><td className="text-right">{p.share.toFixed(1)}</td>
                      <td className="text-right">{p.profit != null ? brl(p.profit) : "—"}</td>
                    </tr>
                  ))}
                  {report.products.length === 0 && <tr><td colSpan={6} className="py-4 text-center text-muted-foreground">Nenhuma venda no período.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
