/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Caixas das lojas: abertura e fechamento do dia de cada loja, com os totais.
 */
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { db } from "@/lib/db";
import { format } from "date-fns";
import { Loader2, Store } from "lucide-react";

const METHOD: Record<string, string> = {
  cash: "Dinheiro", pix_gateway: "Pix (gateway)", pix_manual: "Pix", credit_card: "Crédito", debit_card: "Débito",
  credit_installments: "Crédito parcelado", carne: "Carnê", boleto: "Boleto", transfer: "Transferência", internal_credit: "Crédito da loja",
};
const brl = (n: number) => Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function StoresTodayDialog({ open, onOpenChange, tenantId }: { open: boolean; onOpenChange: (o: boolean) => void; tenantId?: string | null }) {
  const [rows, setRows] = useState<any[] | null>(null);

  useEffect(() => {
    if (!open || !tenantId) return;
    setRows(null);
    db.functions.invoke("pdv", { body: { action: "stores_today", tenant_id: tenantId } }).then(({ data }) => setRows(data?.stores || []));
  }, [open, tenantId]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Caixas das lojas hoje</DialogTitle>
          <DialogDescription>Abertura, fechamento e totais do dia de cada loja.</DialogDescription>
        </DialogHeader>
        {rows === null ? <Loader2 className="h-6 w-6 animate-spin" /> : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma loja cadastrada. Cadastre em Produtos › Lojas.</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {rows.map(({ store, summary, opened_by, closed_by }) => {
              const reg = summary?.register;
              return (
                <div key={store.id} className="border rounded-lg p-3 space-y-2 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold flex items-center gap-2"><Store className="h-4 w-4 text-primary" />{store.name}</span>
                    {!reg ? <Badge variant="secondary">Não abriu hoje</Badge> : reg.status === "open" ? <Badge className="bg-green-600 text-white">Aberto</Badge> : <Badge variant="outline">Fechado</Badge>}
                  </div>
                  {reg && (
                    <>
                      <p className="text-xs text-muted-foreground">
                        Aberto {format(new Date(reg.opened_at), "dd/MM HH:mm")} por {opened_by || "—"} com {brl(reg.opening_balance)}
                        {reg.closed_at && <> · fechado {format(new Date(reg.closed_at), "HH:mm")} por {closed_by || "—"}</>}
                      </p>
                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="bg-muted/50 rounded p-1"><div className="font-bold">{brl(summary.sales_total)}</div><div className="text-[10px] text-muted-foreground">{summary.sales_count} vendas</div></div>
                        <div className="bg-muted/50 rounded p-1"><div className="font-bold">{brl(summary.expected_cash)}</div><div className="text-[10px] text-muted-foreground">Dinheiro esperado</div></div>
                        <div className="bg-muted/50 rounded p-1">
                          <div className={`font-bold ${Number(reg.difference) < 0 ? "text-red-600" : Number(reg.difference) > 0 ? "text-amber-600" : ""}`}>{reg.status === "closed" ? brl(reg.difference) : "—"}</div>
                          <div className="text-[10px] text-muted-foreground">Diferença</div>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {Object.entries(summary.by_method as Record<string, number>).map(([k, v]) => <Badge key={k} variant="outline" className="text-[10px]">{METHOD[k] || k}: {brl(v)}</Badge>)}
                        {summary.withdrawals > 0 && <Badge variant="outline" className="text-[10px]">Sangrias: {brl(summary.withdrawals)}</Badge>}
                        {summary.supplements > 0 && <Badge variant="outline" className="text-[10px]">Suprimentos: {brl(summary.supplements)}</Badge>}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
