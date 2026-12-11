// OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
// Estimativa de CBS/IBS da venda ou do orçamento, pela calculadora oficial da
// Receita. Só aparece quando a calculadora está instalada; nunca trava a venda.
import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Info, Landmark, Loader2 } from "lucide-react";
import { estimateRtc, brl, useRtcStatus, type RtcEstimate, type RtcSaleItem } from "@/lib/rtc";
import { cn } from "@/lib/utils";

type Props = {
  tenantId?: string | null;
  items?: RtcSaleItem[];
  discount?: number;
  orderId?: string;
  className?: string;
};

export function RtcTaxEstimate({ tenantId, items, discount = 0, orderId, className }: Props) {
  const { data: status } = useRtcStatus();
  const [estimate, setEstimate] = useState<RtcEstimate | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const key = useMemo(() => JSON.stringify({ tenantId, orderId, discount, items: (items || []).map((i) => [i.product_id, i.quantity, i.unit_price, i.discount]) }), [tenantId, orderId, discount, items]);
  const hasItems = !!orderId || (items || []).some((i) => Number(i.quantity) * Number(i.unit_price) > 0);

  useEffect(() => {
    if (!status?.available || !hasItems) { setEstimate(null); return; }
    let alive = true;
    setLoading(true);
    const timer = setTimeout(() => {
      estimateRtc(orderId ? { order_id: orderId } : { tenant_id: tenantId, items, discount })
        .then((e) => { if (alive) { setEstimate(e); setError(null); } })
        .catch((e) => { if (alive) setError(e.message); })
        .finally(() => { if (alive) setLoading(false); });
    }, 600);
    return () => { alive = false; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, status?.available, hasItems]);

  if (!status?.available || !hasItems) return null;
  if (estimate && !estimate.applies) return null;

  return (
    <div className={cn("rounded-md border bg-muted/30 p-2 text-sm", className)}>
      <button type="button" className="flex w-full items-center justify-between gap-2" onClick={() => setOpen(!open)}>
        <span className="flex items-center gap-2 text-muted-foreground">
          <Landmark className="h-4 w-4" />
          Impostos da reforma (estimativa)
        </span>
        <span className="flex items-center gap-2">
          {loading && <Loader2 className="h-3 w-3 animate-spin" />}
          {estimate?.ready && (
            <span>
              CBS <b>{brl(estimate.totals.cbs)}</b> · IBS <b>{brl(estimate.totals.ibs)}</b>
            </span>
          )}
          {estimate && !estimate.ready && <span className="text-xs text-amber-600">configurar</span>}
          {error && !estimate && <span className="text-xs text-destructive">indisponível</span>}
          <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
        </span>
      </button>
      {open && (
        <div className="mt-2 space-y-2 border-t pt-2">
          {error && <p className="text-xs text-destructive">{error}</p>}
          {estimate && !estimate.ready && estimate.reason && <p className="text-xs text-amber-700 dark:text-amber-400">{estimate.reason}</p>}
          {estimate?.ready && (
            <table className="w-full text-xs">
              <thead className="text-muted-foreground">
                <tr><th className="text-left font-normal">Item</th><th className="text-right font-normal">Base</th><th className="text-right font-normal">CBS</th><th className="text-right font-normal">IBS</th></tr>
              </thead>
              <tbody>
                {estimate.items.map((i) => (
                  <tr key={i.numero} className="align-top">
                    <td className="pr-2">
                      <span className="block truncate max-w-[220px]">{i.description || `Item ${i.numero}`}</span>
                      {i.cclass_trib && <span className="font-mono text-muted-foreground">{i.cclass_trib}</span>}
                      {i.message && <span className="block text-amber-700 dark:text-amber-400">{i.message}</span>}
                    </td>
                    <td className="text-right">{brl(i.base)}</td>
                    <td className="text-right">{i.status === "calculado" ? brl(i.cbs) : "—"}</td>
                    <td className="text-right">{i.status === "calculado" ? brl(i.ibs) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {estimate?.warnings?.map((w) => <p key={w} className="text-xs text-amber-700 dark:text-amber-400">{w}</p>)}
          <p className="flex gap-1 text-xs text-muted-foreground">
            <Info className="h-3 w-3 mt-0.5 shrink-0" />
            Calculado pela Calculadora de Tributos da Receita Federal{estimate?.version ? ` (versão ${estimate.version})` : ""}
            {estimate?.year === 2026 ? ". Em 2026 as alíquotas são as de teste (CBS 0,9% e IBS 0,1%)." : "."} É uma estimativa: o valor da nota é o que o provedor fiscal calcular.
          </p>
        </div>
      )}
    </div>
  );
}
