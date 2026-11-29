/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Conciliação do TEF: o que o sistema aprovou na maquininha, o que a adquirente
 * liquidou, as taxas e as divergências do dia. Ver docs/pdv/tef.md.
 */
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { Loader2, RefreshCw, AlertTriangle, Scale } from "lucide-react";
import { tef } from "./TefTerminalsDialog";

const brl = (n: number) => Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const METHOD: Record<string, string> = { credit: "Crédito", debit: "Débito", pix: "Pix", voucher: "Voucher" };
const STATUS: Record<string, string> = {
  approved: "Aprovada", declined: "Recusada", cancelled: "Cancelada", undone: "Desfeita", error: "Erro", expired: "Sem resposta", pending: "Pendente",
};

export function TefReconciliationDialog({ open, onOpenChange, tenantId }: { open: boolean; onOpenChange: (o: boolean) => void; tenantId?: string | null }) {
  const { toast } = useToast();
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [report, setReport] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    if (!tenantId) return;
    setReport(null);
    try {
      const { report } = await tef({ action: "reconciliation", tenant_id: tenantId, date });
      setReport(report);
    } catch (e: any) {
      toast({ title: "Erro", description: e.message, variant: "destructive" });
      setReport({ transactions: [], totals: {}, cards_without_tef: [] });
    }
  };

  useEffect(() => {
    if (open) load();
  }, [open, date, tenantId]);

  // Busca a liquidação na adquirente agora, em vez de esperar o tef:reconcile da madrugada.
  const runNow = async () => {
    if (!tenantId) return;
    setBusy(true);
    try {
      const r = await tef({ action: "reconcile", tenant_id: tenantId, date });
      const missing = (r.terminals || []).reduce((s: number, t: any) => s + (t.missing?.length || 0), 0);
      const errors = (r.terminals || []).filter((t: any) => t.error);
      toast({
        title: missing ? `Conciliado com ${missing} divergência(s)` : "Conciliado sem divergências",
        description: errors.length ? errors.map((t: any) => `${t.terminal}: ${t.error}`).join(" ") : undefined,
        variant: missing || errors.length ? "destructive" : undefined,
      });
      await load();
    } catch (e: any) {
      toast({ title: "Não foi possível conciliar", description: e.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const t = report?.totals || {};

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Scale className="h-5 w-5 text-primary" />Conciliação da maquininha</DialogTitle>
          <DialogDescription>O que passou na maquininha, o que a adquirente liquidou, as taxas e as divergências.</DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label className="text-xs">Dia</Label>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-9 w-44" />
          </div>
          <Button variant="outline" onClick={runNow} disabled={busy}>
            {busy ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <RefreshCw className="h-4 w-4 mr-1" />}
            Buscar liquidação na adquirente
          </Button>
        </div>

        {report === null ? (
          <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {[
                { label: "Vendas aprovadas", value: brl(t.sales || 0) },
                { label: "Estornos", value: brl(t.refunds || 0) },
                { label: "Taxas", value: brl(t.fees || 0) },
                { label: "Líquido a receber", value: brl(t.net || 0) },
                { label: "Liquidadas", value: `${t.settled || 0}/${t.approved || 0}` },
              ].map((c) => (
                <div key={c.label} className="rounded-lg bg-muted/50 p-2 text-center">
                  <div className="font-bold">{c.value}</div>
                  <div className="text-[10px] text-muted-foreground">{c.label}</div>
                </div>
              ))}
            </div>

            {!!report.cards_without_tef?.length && (
              <div className="flex gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                <div>
                  <p className="font-semibold">{report.cards_without_tef.length} pagamento(s) em cartão sem transação na maquininha</p>
                  <p className="text-xs text-muted-foreground">
                    {report.cards_without_tef.map((c: any) => `Nº ${c.order_number} (${brl(c.amount)})`).join(", ")}
                  </p>
                </div>
              </div>
            )}

            {report.transactions?.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhuma transação de maquininha neste dia.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs text-muted-foreground">
                      <th className="py-2 pr-2">Hora</th>
                      <th className="py-2 pr-2">Maquininha</th>
                      <th className="py-2 pr-2">Tipo</th>
                      <th className="py-2 pr-2">NSU</th>
                      <th className="py-2 pr-2 text-right">Valor</th>
                      <th className="py-2 pr-2 text-right">Taxa</th>
                      <th className="py-2 pr-2 text-right">Líquido</th>
                      <th className="py-2 pr-2">Crédito em</th>
                      <th className="py-2">Situação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.transactions.map((x: any) => (
                      <tr key={x.id} className="border-b hover:bg-muted/50">
                        <td className="py-1.5 pr-2 whitespace-nowrap">{new Date(x.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</td>
                        <td className="py-1.5 pr-2">{x.terminal || "—"}{x.simulated ? <Badge variant="outline" className="ml-1 text-[9px] border-amber-500 text-amber-600">sim.</Badge> : null}</td>
                        <td className="py-1.5 pr-2">{x.kind === "refund" ? "Estorno" : METHOD[x.method] || x.method}{x.installments > 1 ? ` ${x.installments}x` : ""}</td>
                        <td className="py-1.5 pr-2 font-mono text-xs">{x.nsu || "—"}</td>
                        <td className="py-1.5 pr-2 text-right">{brl(x.amount)}</td>
                        <td className="py-1.5 pr-2 text-right">{x.fee_amount == null ? "—" : brl(x.fee_amount)}</td>
                        <td className="py-1.5 pr-2 text-right">{x.net_amount == null ? "—" : brl(x.net_amount)}</td>
                        <td className="py-1.5 pr-2">{x.settlement_date ? new Date(`${x.settlement_date}T12:00:00`).toLocaleDateString("pt-BR") : "—"}</td>
                        <td className="py-1.5">
                          {x.status === "approved"
                            ? (x.settled_at ? <Badge className="bg-green-600 text-white text-[10px]">Liquidada</Badge> : <Badge variant="outline" className="text-[10px]">A liquidar</Badge>)
                            : <Badge variant="secondary" className="text-[10px]">{STATUS[x.status] || x.status}</Badge>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
