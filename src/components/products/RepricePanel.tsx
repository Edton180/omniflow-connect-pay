/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */
import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { Calculator, Check, Eye, Loader2 } from "lucide-react";

export type Pricing = { freight: number; taxes: number; card_fee: number; commission: number; expenses: number; margin: number };
type Row = { id: string; name: string; sku?: string; category?: string; cost_price: number; old_price: number; new_price: number };

const call = async (body: Record<string, unknown>) => {
  const { data, error } = await db.functions.invoke("pdv", { body });
  if (error) throw new Error(error.message);
  return data;
};
const money = (v: number) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const PRICING_FIELDS: [keyof Pricing, string, string][] = [
  ["freight", "Frete e custos de compra", "% sobre o custo"],
  ["taxes", "Impostos", "% sobre o preço"],
  ["card_fee", "Taxa do cartão", "% sobre o preço"],
  ["commission", "Comissão", "% sobre o preço"],
  ["expenses", "Despesas fixas", "% sobre o preço"],
  ["margin", "Lucro desejado", "% sobre o preço"],
];
/** Mesma conta do servidor: custo com frete dividido por (1 − percentuais sobre o preço). */
export const suggestedPrice = (cost: number, p: Pricing) => {
  const over = p.taxes + p.card_fee + p.commission + p.expenses + p.margin;
  return cost > 0 && over < 100 ? Math.round(cost * (1 + p.freight / 100) / (1 - over / 100) * 100) / 100 : 0;
};
export const loadPricing = async (tenantId: string) => (await call({ action: "pricing", tenant_id: tenantId })).pricing as Pricing;

/** Formação de preço padrão da empresa e reajuste de preços em lote (com prévia). Só administradores. */
export function RepricePanel({ tenantId, products }: { tenantId: string | null; products: any[] }) {
  const qc = useQueryClient();
  const [pricing, setPricing] = useState<Record<keyof Pricing, string> | null>(null);
  const [f, setF] = useState({ mode: "percent", percent: "10", category: "all", supplier: "all", round: "none" });
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState(false);
  const categories = useMemo(() => [...new Set(products.map((p) => p.category).filter(Boolean))].sort() as string[], [products]);
  const suppliers = useMemo(() => [...new Set(products.map((p) => p.supplier_name).filter(Boolean))].sort() as string[], [products]);

  useEffect(() => {
    if (!tenantId) return;
    loadPricing(tenantId).then((p) => setPricing(Object.fromEntries(Object.entries(p).map(([k, v]) => [k, String(v)])) as Record<keyof Pricing, string>)).catch((e) => toast.error(e.message));
  }, [tenantId]);
  useEffect(() => setRows(null), [f]);

  const num = (s: string) => Number(String(s).replace(",", ".")) || 0;
  const over = pricing ? PRICING_FIELDS.slice(1).reduce((s, [k]) => s + num(pricing[k]), 0) : 0;
  const savePricing = async () => {
    if (!pricing) return;
    setBusy(true);
    try {
      await call({ action: "pricing_save", tenant_id: tenantId, pricing: Object.fromEntries(Object.entries(pricing).map(([k, v]) => [k, num(v)])) });
      toast.success("Formação de preço salva. Ela aparece no cadastro de cada produto.");
      qc.invalidateQueries({ queryKey: ["pdv_pricing"] });
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  const run = async (apply: boolean) => {
    setBusy(true);
    try {
      const r = await call({ action: "reprice", tenant_id: tenantId, apply, mode: f.mode, percent: num(f.percent), round: f.round,
        category: f.category === "all" ? null : f.category, supplier: f.supplier === "all" ? null : f.supplier });
      if (apply) {
        toast.success(`${r.count} preço(s) atualizado(s).`);
        setRows(null);
        qc.invalidateQueries({ queryKey: ["products"] });
      } else setRows(r.products || []);
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_1fr]">
      <Card><CardContent className="p-4 space-y-3">
        <div>
          <p className="font-medium flex items-center gap-2"><Calculator className="h-4 w-4" />Formação de preço</p>
          <p className="text-xs text-muted-foreground">Os percentuais da empresa. O preço sugerido de cada produto sai do custo com estes números.</p>
        </div>
        {!pricing ? <Loader2 className="h-5 w-5 animate-spin" /> : (
          <>
            {PRICING_FIELDS.map(([k, label, hint]) => (
              <div key={k} className="grid grid-cols-[1fr_6rem] items-center gap-2">
                <Label className="text-sm">{label}<span className="block text-xs text-muted-foreground font-normal">{hint}</span></Label>
                <Input inputMode="decimal" value={pricing[k]} onChange={(e) => setPricing({ ...pricing, [k]: e.target.value })} />
              </div>
            ))}
            <p className={`text-xs ${over >= 100 ? "text-destructive" : "text-muted-foreground"}`}>Somados sobre o preço: {over.toFixed(2)}% {over >= 100 ? "(precisa ficar abaixo de 100%)" : ""}</p>
            <p className="text-xs text-muted-foreground">Exemplo: custo de R$ 10,00 vira preço de <b>{money(suggestedPrice(10, Object.fromEntries(Object.entries(pricing).map(([k, v]) => [k, num(v)])) as Pricing))}</b>.</p>
            <Button className="w-full" disabled={busy || over >= 100} onClick={savePricing}>Salvar formação de preço</Button>
          </>
        )}
      </CardContent></Card>

      <Card><CardContent className="p-4 space-y-3">
        <div>
          <p className="font-medium">Reajuste de preços em lote</p>
          <p className="text-xs text-muted-foreground">Veja a prévia antes de aplicar. Só muda o preço de venda; o custo fica igual.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-1"><Label>Como reajustar</Label>
            <Select value={f.mode} onValueChange={(v) => setF({ ...f, mode: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="percent">Percentual sobre o preço atual</SelectItem><SelectItem value="pricing">Pela formação de preço (custo)</SelectItem></SelectContent>
            </Select>
          </div>
          {f.mode === "percent" && <div className="space-y-1"><Label>Percentual (use − para baixar)</Label><Input inputMode="decimal" value={f.percent} onChange={(e) => setF({ ...f, percent: e.target.value })} /></div>}
          <div className="space-y-1"><Label>Arredondar</Label>
            <Select value={f.round} onValueChange={(v) => setF({ ...f, round: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="none">Não arredondar</SelectItem><SelectItem value="90">Terminar em ,90</SelectItem><SelectItem value="99">Terminar em ,99</SelectItem></SelectContent>
            </Select>
          </div>
          <div className="space-y-1"><Label>Categoria</Label>
            <Select value={f.category} onValueChange={(v) => setF({ ...f, category: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="all">Todas</SelectItem>{categories.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          {suppliers.length > 0 && (
            <div className="space-y-1"><Label>Fornecedor</Label>
              <Select value={f.supplier} onValueChange={(v) => setF({ ...f, supplier: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="all">Todos</SelectItem>{suppliers.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={busy} onClick={() => run(false)}>{busy ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Eye className="h-4 w-4 mr-1" />}Ver prévia</Button>
          {rows && rows.length > 0 && <Button disabled={busy} onClick={() => run(true)}><Check className="h-4 w-4 mr-1" />Aplicar em {rows.length} produto(s)</Button>}
        </div>
        {rows && (rows.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum preço muda com esse filtro.</p> : (
          <div className="max-h-[28rem] overflow-auto border rounded-md">
            <table className="w-full text-sm">
              <thead className="text-left text-muted-foreground sticky top-0 bg-background"><tr><th className="p-2">Produto</th><th className="p-2 text-right">Custo</th><th className="p-2 text-right">Preço atual</th><th className="p-2 text-right">Novo preço</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t">
                    <td className="p-2">{r.name}{r.sku ? <span className="text-xs text-muted-foreground"> · {r.sku}</span> : null}</td>
                    <td className="p-2 text-right">{money(r.cost_price)}</td>
                    <td className="p-2 text-right">{money(r.old_price)}</td>
                    <td className={`p-2 text-right font-medium ${r.new_price < r.cost_price ? "text-destructive" : ""}`}>{money(r.new_price)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </CardContent></Card>
    </div>
  );
}
