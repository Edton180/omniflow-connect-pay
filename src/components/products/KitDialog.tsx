/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Composição do kit: produto formado por outros (ex.: cesta, combo). Na venda,
 * o estoque sai de cada componente; o kit mostra quantos dá para montar.
 */
import { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { Boxes, Loader2, Trash2 } from "lucide-react";

type Line = { product_id: string; name: string; quantity: number; stock_quantity: number; cost_price: number; unit_price: number };

const money = (v: number) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function KitDialog({ product, products, onClose, onSaved }: { product: any; products: any[]; onClose: () => void; onSaved: () => void }) {
  const [lines, setLines] = useState<Line[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!product) return;
    setLoading(true);
    db.functions.invoke("pdv", { body: { action: "kit_get", kit_id: product.id } }).then(({ data, error }) => {
      setLoading(false);
      if (error) return toast.error(error.message);
      setLines(((data as any)?.kit?.components || []).map((c: any) => ({ ...c, quantity: Number(c.quantity), stock_quantity: Number(c.stock_quantity), cost_price: Number(c.cost_price), unit_price: Number(c.unit_price) })));
    });
  }, [product]);

  const options = useMemo(() => products.filter((p) => p.id !== product?.id && !["kit", "variable"].includes(p.product_type) && !lines.some((l) => l.product_id === p.id)), [products, product, lines]);
  const cost = lines.reduce((s, l) => s + l.cost_price * l.quantity, 0);
  const price = lines.reduce((s, l) => s + l.unit_price * l.quantity, 0);
  const stocked = lines.filter((l) => products.find((p) => p.id === l.product_id)?.product_type !== "service" && l.quantity > 0);
  const available = stocked.length ? Math.min(...stocked.map((l) => Math.floor(Math.max(0, l.stock_quantity) / l.quantity))) : null;

  const add = (id: string) => {
    const p = products.find((x) => x.id === id);
    if (p) setLines([...lines, { product_id: p.id, name: p.name, quantity: 1, stock_quantity: Number(p.stock_quantity || 0), cost_price: Number(p.cost_price || 0), unit_price: Number(p.unit_price || 0) }]);
  };

  const save = async () => {
    setBusy(true);
    const { error } = await db.functions.invoke("pdv", { body: { action: "kit_save", kit_id: product.id, items: lines.map((l) => ({ product_id: l.product_id, quantity: l.quantity })) } });
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success(lines.length ? "Kit salvo." : "Kit desfeito: voltou a ser produto comum.");
    onSaved();
    onClose();
  };

  return (
    <Dialog open={!!product} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Boxes className="h-5 w-5" /> Kit: {product?.name}</DialogTitle>
          <DialogDescription>Escolha os produtos que formam o kit. Ao vender o kit, o estoque sai de cada componente. Para desfazer o kit, tire todos os itens e salve.</DialogDescription>
        </DialogHeader>
        {loading ? <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div> : (
          <div className="space-y-3">
            <Select value="" onValueChange={add}>
              <SelectTrigger><SelectValue placeholder="+ Adicionar componente" /></SelectTrigger>
              <SelectContent>{options.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}{p.sku ? ` · ${p.sku}` : ""}</SelectItem>)}</SelectContent>
            </Select>
            <table className="w-full text-sm">
              <thead className="text-left text-muted-foreground"><tr><th className="p-1">Componente</th><th className="p-1 w-24">Qtd. no kit</th><th className="p-1 text-right">Estoque</th><th className="p-1 text-right">Custo</th><th /></tr></thead>
              <tbody>
                {lines.map((l, idx) => (
                  <tr key={l.product_id} className="border-t">
                    <td className="p-1">{l.name}</td>
                    <td className="p-1"><Input className="h-8" inputMode="decimal" value={l.quantity} onChange={(e) => setLines(lines.map((x, k) => k === idx ? { ...x, quantity: Number(e.target.value.replace(",", ".")) || 0 } : x))} /></td>
                    <td className="p-1 text-right">{l.stock_quantity}</td>
                    <td className="p-1 text-right">{money(l.cost_price * l.quantity)}</td>
                    <td className="p-1"><Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => setLines(lines.filter((_, k) => k !== idx))}><Trash2 className="h-4 w-4" /></Button></td>
                  </tr>
                ))}
                {!lines.length && <tr><td colSpan={5} className="p-3 text-center text-muted-foreground">Nenhum componente.</td></tr>}
              </tbody>
            </table>
            {lines.length > 0 && (
              <div className="grid grid-cols-3 gap-2 rounded-md bg-muted/50 p-3 text-sm">
                <div><Label className="text-xs text-muted-foreground">Custo do kit</Label><p className="font-semibold">{money(cost)}</p></div>
                <div><Label className="text-xs text-muted-foreground">Preço somado dos itens</Label><p className="font-semibold">{money(price)}</p>
                  {Number(product?.unit_price) > 0 && price > 0 && <p className="text-xs text-muted-foreground">Kit sai por {money(Number(product.unit_price))} ({Math.round((1 - Number(product.unit_price) / price) * 100)}% de desconto)</p>}</div>
                <div><Label className="text-xs text-muted-foreground">Dá para montar</Label><p className="font-semibold">{available ?? "—"} kit(s)</p></div>
              </div>
            )}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Fechar</Button>
          <Button onClick={save} disabled={busy || loading || lines.some((l) => l.quantity <= 0)}>{busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Salvar kit</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
