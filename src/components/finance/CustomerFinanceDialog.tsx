import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { AlertTriangle, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useTenantAccess } from "@/hooks/useTenantAccess";
import { db } from "@/lib/db";

type Sheet = {
  contact: { id: string; name: string; phone?: string | null };
  late_fee_percent: number;
  late_interest_percent: number;
  totals: {
    open: number; late: number; late_updated: number; late_count: number; max_late_days: number; paid: number;
    credit_limit: number | null; available: number | null; store_credit: number; sales_count: number; sales_total: number; last_sale_at: string | null;
  };
  receivables: Array<{ id: string; installment_number: number; total_installments: number; amount: number; due_date: string; status: string; paid_at?: string | null; late_days: number; updated_amount: number; description?: string | null }>;
  sales: Array<{ id: string; order_number: number; title?: string | null; status: string; total_value: number; created_at: string }>;
};

const brl = (v: number) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dmy = (d: string) => format(new Date(d.slice(0, 10) + "T12:00:00"), "dd/MM/yyyy");

/** Ficha financeira do cliente: aberta pelo contato, pelo PDV e pelo Financeiro. Usa a função do PDV, que qualquer operador da empresa pode chamar. */
export function CustomerFinanceDialog({ contactId, onClose }: { contactId: string | null; onClose: () => void }) {
  const { tenantId } = useTenantAccess();
  const { data, isLoading, error } = useQuery({
    queryKey: ["customer-sheet", tenantId, contactId],
    queryFn: async () => {
      const { data, error } = await db.functions.invoke("pdv", { body: { action: "customer_sheet", tenant_id: tenantId, contact_id: contactId } });
      if (error) throw error;
      return data.sheet as Sheet;
    },
    enabled: !!tenantId && !!contactId,
  });
  const t = data?.totals;
  const open = data?.receivables.filter((r) => r.status === "pending" || r.status === "overdue") || [];
  const paid = data?.receivables.filter((r) => r.status === "paid") || [];

  return (
    <Dialog open={!!contactId} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Ficha financeira{data ? ` · ${data.contact.name}` : ""}</DialogTitle>
          <DialogDescription>Parcelas em aberto e pagas, atrasos, limite e compras do cliente.</DialogDescription>
        </DialogHeader>
        {isLoading ? (
          <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin" /></div>
        ) : error || !data || !t ? (
          <p className="text-sm text-destructive">Não deu para abrir a ficha: {(error as Error)?.message || "cliente não encontrado"}.</p>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Card><CardContent className="p-3"><div className="text-xs text-muted-foreground">Em aberto</div><div className="text-lg font-bold">{brl(t.open)}</div></CardContent></Card>
              <Card className={t.late_count ? "border-destructive/50" : ""}><CardContent className="p-3">
                <div className="text-xs text-muted-foreground">Vencidas ({t.late_count})</div>
                <div className={`text-lg font-bold ${t.late_count ? "text-destructive" : ""}`}>{brl(t.late_updated)}</div>
                {t.late_count > 0 && t.late_updated !== t.late && <div className="text-xs text-muted-foreground">{brl(t.late)} + multa e juros</div>}
              </CardContent></Card>
              <Card><CardContent className="p-3">
                <div className="text-xs text-muted-foreground">Limite do crediário</div>
                <div className="text-lg font-bold">{t.credit_limit == null ? "Sem limite" : brl(t.available ?? 0)}</div>
                {t.credit_limit != null && <div className="text-xs text-muted-foreground">disponível de {brl(t.credit_limit)}</div>}
              </CardContent></Card>
              <Card><CardContent className="p-3"><div className="text-xs text-muted-foreground">Crédito na loja</div><div className="text-lg font-bold text-green-600">{brl(t.store_credit)}</div></CardContent></Card>
            </div>
            <p className="text-sm text-muted-foreground">
              {t.sales_count} compra(s), total {brl(t.sales_total)}{t.last_sale_at ? ` · última em ${dmy(t.last_sale_at)}` : ""} · já pagou {brl(t.paid)} em parcelas
              {t.max_late_days > 0 && <span className="text-destructive font-medium"> · maior atraso: {t.max_late_days} dia(s)</span>}
            </p>

            <div>
              <h3 className="font-semibold mb-2">Parcelas em aberto</h3>
              {open.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma parcela em aberto.</p> : open.map((r) => (
                <div key={r.id} className={`flex items-center justify-between gap-3 border-b py-2 text-sm ${r.late_days ? "text-destructive" : ""}`}>
                  <span>Parcela {r.installment_number}/{r.total_installments} · vence {dmy(r.due_date)}</span>
                  <span className="flex items-center gap-2">
                    {r.late_days > 0 && <Badge variant="destructive" className="gap-1"><AlertTriangle className="h-3 w-3" /> {r.late_days} dia(s)</Badge>}
                    <span className="font-semibold">{brl(r.updated_amount)}</span>
                    {r.updated_amount !== Number(r.amount) && <span className="text-xs text-muted-foreground">(era {brl(r.amount)})</span>}
                  </span>
                </div>
              ))}
              {(data.late_fee_percent > 0 || data.late_interest_percent > 0) && (
                <p className="text-xs text-muted-foreground mt-1">Atrasadas com multa de {data.late_fee_percent}% e juros de {data.late_interest_percent}% ao mês (por dia de atraso).</p>
              )}
            </div>

            {paid.length > 0 && (
              <div>
                <h3 className="font-semibold mb-2">Parcelas pagas</h3>
                {paid.slice(-10).reverse().map((r) => (
                  <div key={r.id} className="flex justify-between border-b py-2 text-sm text-muted-foreground">
                    <span>Parcela {r.installment_number}/{r.total_installments} · venceu {dmy(r.due_date)}{r.paid_at ? ` · paga em ${dmy(r.paid_at)}` : ""}</span>
                    <span>{brl(r.amount)}</span>
                  </div>
                ))}
              </div>
            )}

            {data.sales.length > 0 && (
              <div>
                <h3 className="font-semibold mb-2">Últimas compras</h3>
                {data.sales.map((s) => (
                  <div key={s.id} className="flex justify-between border-b py-2 text-sm">
                    <span>Nº {s.order_number} · {dmy(s.created_at)}{s.title ? ` · ${s.title}` : ""}</span>
                    <span className="font-medium">{brl(s.total_value)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
