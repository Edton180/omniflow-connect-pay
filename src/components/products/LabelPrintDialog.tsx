/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Etiquetas de produto com código de barras (Code 128), preço e nome, para a
 * impressora térmica de etiquetas (rolo) ou folha A4 de etiquetas adesivas.
 * O código impresso é o código de barras do produto; sem ele, o SKU ou o código
 * interno, que o leitor do PDV também encontra.
 */
import { semAcento } from "@/lib/utils";
import { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ScrollArea } from "@/components/ui/scroll-area";
import { barcodeSvg } from "@/lib/barcode";
import { toast } from "sonner";
import { Printer, Tag } from "lucide-react";

/** Formatos: largura e altura da etiqueta em mm; colunas por linha (A4 é folha, o resto é rolo). */
const FORMATS: Record<string, { label: string; w: number; h: number; cols: number; sheet?: boolean }> = {
  "50x30": { label: "Rolo térmico 50 × 30 mm", w: 50, h: 30, cols: 1 },
  "40x25": { label: "Rolo térmico 40 × 25 mm", w: 40, h: 25, cols: 1 },
  "60x40": { label: "Rolo térmico 60 × 40 mm", w: 60, h: 40, cols: 1 },
  "33x22x3": { label: "Rolo 3 colunas 33 × 22 mm", w: 33, h: 22, cols: 3 },
  a4: { label: "Folha A4 · 3 × 10 (66,7 × 25,4 mm, tipo Pimaco 6180)", w: 66.7, h: 25.4, cols: 3, sheet: true },
};

export const labelCode = (p: any) => String(p.barcode || p.gtin || p.sku || p.internal_code || "").trim();

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const money = (v: number) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function LabelPrintDialog({ open, onOpenChange, products, initial }: { open: boolean; onOpenChange: (o: boolean) => void; products: any[]; initial?: any }) {
  const [qty, setQty] = useState<Record<string, string>>({});
  const [format, setFormat] = useState(() => localStorage.getItem("labels_format") || "50x30");
  const [showPrice, setShowPrice] = useState(true);
  const [showName, setShowName] = useState(true);
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (!open) return;
    setSearch("");
    setQty(initial ? { [initial.id]: String(Math.max(1, Math.round(Number(initial.stock_quantity) || 1))) } : {});
  }, [open, initial]);

  const list = useMemo(() => products.filter((p) => !["service", "variable"].includes(p.product_type) && p.is_active !== false
    && (!search || semAcento(p.name).includes(semAcento(search)) || labelCode(p).includes(search))), [products, search]);
  const chosen = products.filter((p) => Number(qty[p.id]) > 0);
  const total = chosen.reduce((s, p) => s + Number(qty[p.id]), 0);

  const print = () => {
    const f = FORMATS[format];
    const noCode = chosen.filter((p) => !labelCode(p));
    if (noCode.length) return toast.error(`Sem código de barras, SKU ou código interno: ${noCode.map((p) => p.name).join(", ")}.`);
    let cells = "";
    try {
      for (const p of chosen) {
        const code = labelCode(p);
        const svg = barcodeSvg(code, { height: 40 });
        const cell = `<div class="l">${showName ? `<div class="n">${esc(p.name)}</div>` : ""}<div class="b">${svg}</div><div class="c">${esc(code)}</div>${showPrice ? `<div class="p">${money(p.unit_price)}</div>` : ""}</div>`;
        cells += cell.repeat(Math.min(500, Number(qty[p.id])));
      }
    } catch (e) {
      return toast.error((e as Error).message);
    }
    const w = window.open("", "_blank", "width=700,height=800");
    if (!w) return toast.error("Libere pop-ups para imprimir.");
    localStorage.setItem("labels_format", format);
    const page = f.sheet ? "@page{size:A4;margin:12.7mm 7.2mm}" : `@page{size:${f.w * f.cols}mm ${f.h}mm;margin:0}`;
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Etiquetas</title><style>
${page}*{box-sizing:border-box}body{margin:0;font-family:Arial,Helvetica,sans-serif;color:#000}
.g{display:grid;grid-template-columns:repeat(${f.cols},${f.w}mm)${f.sheet ? ";column-gap:2.5mm" : ""}}
.l{width:${f.w}mm;height:${f.h}mm;padding:1.2mm 2mm;overflow:hidden;display:flex;flex-direction:column;justify-content:center;align-items:center;page-break-inside:avoid;break-inside:avoid}
.n{font-size:${f.h < 25 ? 7 : 8.5}pt;font-weight:bold;text-align:center;line-height:1.1;max-height:2.3em;overflow:hidden;width:100%}
.b{width:100%;height:${f.h < 25 ? 30 : 38}%;margin:.6mm 0}.b svg{width:100%;height:100%}
.c{font-size:${f.h < 25 ? 6 : 7}pt;letter-spacing:.5px}.p{font-size:${f.h < 25 ? 9 : 12}pt;font-weight:bold;margin-top:.3mm}
</style></head><body><div class="g">${cells}</div><script>onload=()=>setTimeout(()=>print(),200)</script></body></html>`);
    w.document.close();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Tag className="h-5 w-5" /> Etiquetas com código de barras</DialogTitle>
          <DialogDescription>Escolha os produtos e quantas etiquetas de cada. O leitor do PDV lê o código impresso.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1 col-span-2 md:col-span-1">
            <Label>Formato</Label>
            <Select value={format} onValueChange={setFormat}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{Object.entries(FORMATS).map(([k, f]) => <SelectItem key={k} value={k}>{f.label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="flex items-end gap-4 col-span-2 md:col-span-1 pb-2">
            <label className="flex items-center gap-2 text-sm"><Switch checked={showName} onCheckedChange={setShowName} /> Nome</label>
            <label className="flex items-center gap-2 text-sm"><Switch checked={showPrice} onCheckedChange={setShowPrice} /> Preço</label>
          </div>
        </div>
        <Input placeholder="Buscar produto ou código" value={search} onChange={(e) => setSearch(e.target.value)} />
        <ScrollArea className="max-h-[45vh] border rounded">
          <table className="w-full text-sm">
            <thead className="bg-muted text-left"><tr><th className="p-2">Produto</th><th className="p-2">Código</th><th className="p-2 text-right">Preço</th><th className="p-2 w-24">Etiquetas</th></tr></thead>
            <tbody>
              {list.map((p) => (
                <tr key={p.id} className="border-t">
                  <td className="p-2">{p.name}</td>
                  <td className="p-2 font-mono text-xs">{labelCode(p) || <span className="text-destructive font-sans">sem código</span>}</td>
                  <td className="p-2 text-right">{money(p.unit_price)}</td>
                  <td className="p-2"><Input className="h-8" inputMode="numeric" value={qty[p.id] ?? ""} placeholder="0" onChange={(e) => setQty({ ...qty, [p.id]: e.target.value.replace(/\D/g, "") })} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollArea>
        <DialogFooter>
          <span className="mr-auto text-sm text-muted-foreground">{total} etiqueta(s) de {chosen.length} produto(s)</span>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Fechar</Button>
          <Button disabled={!total} onClick={print}><Printer className="h-4 w-4 mr-1" /> Imprimir</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
