/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Variações do produto (grade): o produto principal guarda as características
 * (ex.: Tamanho P, M, G e Cor Azul, Preto) e cada combinação vira um produto com
 * SKU, código de barras, preço e estoque próprios. O principal não é vendido.
 */
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { Layers, Loader2, Plus, Trash2 } from "lucide-react";

type Attr = { name: string; values: string };

export function VariationsDialog({ product, onClose, onSaved, onEdit }: { product: any; onClose: () => void; onSaved: () => void; onEdit: (p: any) => void }) {
  const [attrs, setAttrs] = useState<Attr[]>([]);
  const [children, setChildren] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    const { data, error } = await db.functions.invoke("pdv", { body: { action: "variations", parent_id: product.id } });
    setLoading(false);
    if (error) return toast.error(error.message);
    const v = (data as any)?.variations || {};
    const opts = Object.entries(v.options || {}) as [string, string[]][];
    setAttrs(opts.length ? opts.map(([name, values]) => ({ name, values: values.join(", ") })) : [{ name: "Tamanho", values: "" }, { name: "Cor", values: "" }]);
    setChildren(v.children || []);
  };

  useEffect(() => { if (product) load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [product]);

  const options = Object.fromEntries(attrs.filter((a) => a.name.trim() && a.values.trim()).map((a) => [a.name.trim(), a.values.split(",").map((v) => v.trim()).filter(Boolean)]));
  const combos = Object.values(options).reduce((n, v) => n * v.length, Object.keys(options).length ? 1 : 0);

  const generate = async () => {
    setBusy(true);
    const { data, error } = await db.functions.invoke("pdv", { body: { action: "variations_generate", parent_id: product.id, options } });
    setBusy(false);
    if (error) return toast.error(error.message);
    const v = (data as any)?.variations;
    toast.success(v?.created ? `${v.created} variação(ões) criada(s).` : "Nenhuma variação nova: todas já existiam.");
    setChildren(v?.children || []);
    onSaved();
  };

  return (
    <Dialog open={!!product} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Layers className="h-5 w-5" /> Variações: {product?.name}</DialogTitle>
          <DialogDescription>Escreva as características e os valores separados por vírgula. Cada combinação vira um produto com estoque, preço e código próprios, copiando os dados deste.</DialogDescription>
        </DialogHeader>
        {loading ? <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div> : (
          <div className="space-y-4">
            <div className="space-y-2">
              {attrs.map((a, idx) => (
                <div key={idx} className="grid grid-cols-[160px_1fr_auto] gap-2">
                  <Input value={a.name} placeholder="Característica" onChange={(e) => setAttrs(attrs.map((x, k) => k === idx ? { ...x, name: e.target.value } : x))} />
                  <Input value={a.values} placeholder="Ex.: P, M, G, GG" onChange={(e) => setAttrs(attrs.map((x, k) => k === idx ? { ...x, values: e.target.value } : x))} />
                  <Button size="icon" variant="ghost" onClick={() => setAttrs(attrs.filter((_, k) => k !== idx))}><Trash2 className="h-4 w-4" /></Button>
                </div>
              ))}
              <div className="flex items-center justify-between">
                {attrs.length < 3 ? <Button size="sm" variant="outline" onClick={() => setAttrs([...attrs, { name: "", values: "" }])}><Plus className="h-4 w-4 mr-1" /> Característica</Button> : <span />}
                <Button onClick={generate} disabled={busy || !combos}>{busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Criar variações ({combos} combinações)</Button>
              </div>
            </div>
            <div className="rounded-md border">
              <table className="w-full text-sm">
                <thead className="bg-muted text-left"><tr><th className="p-2">Variação</th><th className="p-2">SKU</th><th className="p-2 text-right">Preço</th><th className="p-2 text-right">Estoque</th><th /></tr></thead>
                <tbody>
                  {children.map((c) => (
                    <tr key={c.id} className="border-t">
                      <td className="p-2">{Object.values(c.variation || {}).map((v: any) => <Badge key={v} variant="outline" className="mr-1">{v}</Badge>)}{!c.is_active && <span className="text-xs text-muted-foreground"> (inativa)</span>}</td>
                      <td className="p-2 font-mono text-xs">{c.sku || "—"}</td>
                      <td className="p-2 text-right">R$ {Number(c.unit_price || 0).toFixed(2)}</td>
                      <td className="p-2 text-right">{Number(c.stock_quantity || 0)}</td>
                      <td className="p-2 text-right"><Button size="sm" variant="ghost" onClick={() => onEdit(c)}>Editar</Button></td>
                    </tr>
                  ))}
                  {!children.length && <tr><td colSpan={5} className="p-3 text-center text-muted-foreground">Nenhuma variação ainda.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        )}
        <DialogFooter><Button variant="outline" onClick={onClose}>Fechar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
