/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Inventário (balanço): a pessoa conta o que tem na prateleira e o sistema acerta
 * o saldo de uma vez, guardando a diferença de cada produto (pdv › inventory_count).
 * Produto deixado em branco não é mexido.
 */
import { semAcento } from "@/lib/utils";
import { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { Camera, ClipboardCheck, Loader2 } from "lucide-react";
import { CameraScanner, cameraScanSupported } from "@/components/common/CameraScanner";

type Props = {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  tenantId: string | null;
  products: any[];
  stores: { id: string; name: string }[];
  storeInventory?: any[];
  onSaved: () => void;
};

export function InventoryCountDialog({ open, onOpenChange, tenantId, products, stores, storeInventory = [], onSaved }: Props) {
  const [storeId, setStoreId] = useState("none");
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [camera, setCamera] = useState(false);
  // Contagem por bipagem (câmera): cada leitura soma 1 no produto do código
  const countScan = (code: string) => {
    const p = products.find((x) => [x.sku, x.barcode, x.gtin].includes(code));
    if (!p) return toast.error(`Código ${code} não encontrado`);
    setCounts((c) => ({ ...c, [p.id]: String((Number((c[p.id] || "0").replace(",", ".")) || 0) + 1) }));
    toast.success(`${p.name}: +1`);
  };

  useEffect(() => { if (open) { setCounts({}); setSearch(""); setResult(null); setStoreId("none"); } }, [open]);

  const items = useMemo(() => products.filter((p) => !["service", "kit", "variable"].includes(p.product_type) && p.is_active !== false
    && (!search || semAcento(p.name).includes(semAcento(search)) || p.sku?.toLowerCase().includes(search.toLowerCase()) || p.barcode === search)), [products, search]);

  const current = (p: any) => storeId === "none"
    ? Number(p.stock_quantity || 0)
    : Number(storeInventory.find((i) => i.store_id === storeId && i.product_id === p.id)?.quantity || 0);

  const filled = Object.entries(counts).filter(([, v]) => v !== "");

  const save = async () => {
    if (!filled.length) return toast.error("Digite a contagem de ao menos um produto.");
    setBusy(true);
    const { data, error } = await db.functions.invoke("pdv", { body: {
      action: "inventory_count", tenant_id: tenantId, store_id: storeId === "none" ? null : storeId,
      counts: filled.map(([product_id, v]) => ({ product_id, counted: Number(v.replace(",", ".")) })),
    } });
    setBusy(false);
    if (error) return toast.error(error.message);
    setResult(data.count);
    onSaved();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><ClipboardCheck className="h-5 w-5" /> Inventário (balanço)</DialogTitle>
          <DialogDescription>Conte o que está na prateleira e digite a quantidade. Deixe em branco o que não foi contado.</DialogDescription>
        </DialogHeader>

        {result ? (
          <div className="space-y-3">
            <p className="text-sm">Contados: <b>{result.products_counted}</b> · Com diferença: <b>{result.products_changed}</b> · Diferença a preço de custo: <b className={result.difference_value < 0 ? "text-red-600" : "text-green-600"}>{Number(result.difference_value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</b></p>
            <ScrollArea className="max-h-[50vh]">
              <table className="w-full text-sm">
                <thead className="text-left text-muted-foreground"><tr><th className="p-1">Produto</th><th className="p-1 text-right">Antes</th><th className="p-1 text-right">Contado</th><th className="p-1 text-right">Diferença</th></tr></thead>
                <tbody>{result.items.map((i: any) => (
                  <tr key={i.product_id} className="border-t"><td className="p-1">{i.name}</td><td className="p-1 text-right">{i.before}</td><td className="p-1 text-right">{i.counted}</td>
                    <td className={`p-1 text-right ${i.difference < 0 ? "text-red-600" : i.difference > 0 ? "text-green-600" : ""}`}>{i.difference > 0 ? "+" : ""}{i.difference}</td></tr>
                ))}</tbody>
              </table>
            </ScrollArea>
            <DialogFooter><Button onClick={() => onOpenChange(false)}>Fechar</Button></DialogFooter>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              {stores.length > 0 && (
                <div>
                  <Label>Onde foi contado</Label>
                  <Select value={storeId} onValueChange={(v) => { setStoreId(v); setCounts({}); }}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Estoque geral</SelectItem>
                      {stores.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div className={stores.length ? "" : "col-span-2"}><Label>Buscar (nome, SKU ou código de barras)</Label>
                <div className="flex gap-2"><Input value={search} onChange={(e) => setSearch(e.target.value)} autoFocus />
                  {cameraScanSupported() && <Button type="button" variant="outline" size="icon" title="Contar pela câmera" aria-label="Contar pela câmera" onClick={() => setCamera(true)}><Camera className="h-4 w-4" /></Button>}
                </div></div>
            </div>
            <ScrollArea className="max-h-[50vh] border rounded">
              <table className="w-full text-sm">
                <thead className="bg-muted text-left"><tr><th className="p-2">Produto</th><th className="p-2 text-right">No sistema</th><th className="p-2 w-32">Contado</th></tr></thead>
                <tbody>
                  {items.map((p) => {
                    const v = counts[p.id] ?? "";
                    const diff = v === "" ? null : Number(v.replace(",", ".")) - current(p);
                    return (
                      <tr key={p.id} className="border-t">
                        <td className="p-2">{p.name}{p.sku && <span className="text-xs text-muted-foreground"> · {p.sku}</span>}</td>
                        <td className="p-2 text-right">{current(p)}{diff !== null && !Number.isNaN(diff) && diff !== 0 && <span className={`ml-1 text-xs ${diff < 0 ? "text-red-600" : "text-green-600"}`}>({diff > 0 ? "+" : ""}{diff})</span>}</td>
                        <td className="p-2"><Input inputMode="decimal" value={v} onChange={(e) => setCounts({ ...counts, [p.id]: e.target.value })} className="h-8" /></td>
                      </tr>
                    );
                  })}
                  {!items.length && <tr><td colSpan={3} className="p-4 text-center text-muted-foreground">Nenhum produto.</td></tr>}
                </tbody>
              </table>
            </ScrollArea>
            <DialogFooter>
              <span className="text-sm text-muted-foreground mr-auto">{filled.length} produto(s) contado(s)</span>
              <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
              <Button onClick={save} disabled={busy || !filled.length}>{busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Acertar estoque</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
      <CameraScanner open={camera} onOpenChange={setCamera} onCode={countScan} keepOpen title="Contar pela câmera" />
    </Dialog>
  );
}
