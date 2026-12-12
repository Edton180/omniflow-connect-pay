/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * O que repor (estoque no mínimo ou abaixo, com sugestão de compra) e o que vence
 * nos próximos dias. Os números vêm do servidor (pdv › restock_report).
 */
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { db } from "@/lib/db";
import { AlertTriangle, CalendarClock, Download, Loader2 } from "lucide-react";
import { format } from "date-fns";

const money = (v: number) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function RestockPanel({ tenantId }: { tenantId: string | null }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ["restock_report", tenantId],
    queryFn: async () => {
      const { data, error } = await db.functions.invoke("pdv", { body: { action: "restock_report", tenant_id: tenantId } });
      if (error) throw new Error(error.message);
      return data.report as { low_stock: any[]; expiring: any[]; suggested_total: number };
    },
    enabled: !!tenantId,
  });

  if (isLoading) return <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin" /></div>;
  if (error || !data) return <Card><CardContent className="p-6 text-destructive">{(error as Error)?.message || "Não foi possível carregar."}</CardContent></Card>;

  const exportCsv = () => {
    const header = "Produto;SKU;Fornecedor;Saldo;Mínimo;Vendido 30 dias;Comprar;Custo estimado\n";
    const rows = data.low_stock.map((p) => [p.name, p.sku || "", p.supplier_name || "", p.stock_quantity, p.stock_min, p.sold_30d, p.suggested_quantity, String(p.suggested_cost).replace(".", ",")].join(";")).join("\n");
    const blob = new Blob(["﻿" + header + rows], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "lista-de-compras.csv"; a.click();
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="text-base flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-orange-500" /> Repor estoque ({data.low_stock.length})</CardTitle>
          {data.low_stock.length > 0 && <Button size="sm" variant="outline" onClick={exportCsv}><Download className="h-4 w-4 mr-1" /> Lista de compras</Button>}
        </CardHeader>
        <CardContent>
          {data.low_stock.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum produto no estoque mínimo. Defina o estoque mínimo no cadastro do produto para ele aparecer aqui.</p>
          ) : (
            <div className="overflow-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-muted-foreground"><tr><th className="p-2">Produto</th><th className="p-2">Fornecedor</th><th className="p-2 text-right">Saldo</th><th className="p-2 text-right">Mínimo</th><th className="p-2 text-right">Vendeu em 30 dias</th><th className="p-2 text-right">Comprar</th><th className="p-2 text-right">Custo estimado</th></tr></thead>
                <tbody>
                  {data.low_stock.map((p) => (
                    <tr key={p.id} className="border-t">
                      <td className="p-2">{p.name}{p.sku && <span className="text-xs text-muted-foreground"> · {p.sku}</span>}</td>
                      <td className="p-2 text-muted-foreground">{p.supplier_name || "—"}</td>
                      <td className={`p-2 text-right ${p.stock_quantity < 0 ? "text-red-600" : ""}`}>{p.stock_quantity}</td>
                      <td className="p-2 text-right">{p.stock_min}</td>
                      <td className="p-2 text-right">{p.sold_30d}</td>
                      <td className="p-2 text-right font-semibold">{p.suggested_quantity}</td>
                      <td className="p-2 text-right">{money(p.suggested_cost)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot><tr className="border-t font-semibold"><td className="p-2" colSpan={6}>Total estimado da compra</td><td className="p-2 text-right">{money(data.suggested_total)}</td></tr></tfoot>
              </table>
            </div>
          )}
          <p className="text-xs text-muted-foreground mt-2">A sugestão leva o saldo ao dobro do estoque mínimo, ou ao que vendeu nos últimos 30 dias se for maior.</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base flex items-center gap-2"><CalendarClock className="h-4 w-4" /> Validade nos próximos 30 dias ({data.expiring.length})</CardTitle></CardHeader>
        <CardContent>
          {data.expiring.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum produto com validade próxima. Os lotes e as validades entram pela nota de compra ou pelo botão Ajustar do produto.</p>
          ) : (
            <div className="flex flex-col gap-2">
              {data.expiring.map((p) => (
                <div key={`${p.id}-${p.batch || ""}`} className="flex items-center justify-between border rounded p-2 text-sm">
                  <span>{p.name}{p.batch && <span className="text-muted-foreground"> · lote {p.batch}</span>}</span>
                  <span className="flex items-center gap-2">
                    <span className="text-muted-foreground">{Number(p.stock_quantity)} un.</span>
                    <Badge variant={p.expired ? "destructive" : "outline"}>{p.expired ? "Vencido em " : "Vence em "}{format(new Date(p.expiry_date + "T12:00:00"), "dd/MM/yyyy")}</Badge>
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
