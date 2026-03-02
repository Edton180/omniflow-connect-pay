import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { Upload, FileText, Loader2, Check } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";

interface NFImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tenantId: string;
  onSuccess: () => void;
}

interface NFProduct {
  code: string;
  name: string;
  quantity: number;
  unitPrice: number;
  barcode: string;
  ncm: string;
  cfop: string;
  unit: string;
}

export function NFImportDialog({ open, onOpenChange, tenantId, onSuccess }: NFImportDialogProps) {
  const { toast } = useToast();
  const [products, setProducts] = useState<NFProduct[]>([]);
  const [importing, setImporting] = useState(false);
  const [parsed, setParsed] = useState(false);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const text = ev.target?.result as string;
        const parser = new DOMParser();
        const xml = parser.parseFromString(text, "text/xml");
        const dets = xml.querySelectorAll("det");
        const parsed: NFProduct[] = [];

        dets.forEach((det) => {
          const prod = det.querySelector("prod");
          if (!prod) return;
          parsed.push({
            code: prod.querySelector("cProd")?.textContent || "",
            name: prod.querySelector("xProd")?.textContent || "",
            quantity: parseFloat(prod.querySelector("qCom")?.textContent || "0"),
            unitPrice: parseFloat(prod.querySelector("vUnCom")?.textContent || "0"),
            barcode: prod.querySelector("cEAN")?.textContent || "",
            ncm: prod.querySelector("NCM")?.textContent || "",
            cfop: prod.querySelector("CFOP")?.textContent || "",
            unit: prod.querySelector("uCom")?.textContent || "UN",
          });
        });

        if (parsed.length === 0) {
          toast({ title: "Erro", description: "Nenhum produto encontrado no XML", variant: "destructive" });
          return;
        }

        setProducts(parsed);
        setParsed(true);
        toast({ title: "XML processado", description: `${parsed.length} produtos encontrados` });
      } catch (err) {
        toast({ title: "Erro ao processar XML", description: "Verifique se o arquivo é um XML de NF-e válido", variant: "destructive" });
      }
    };
    reader.readAsText(file);
  };

  const handleImport = async () => {
    setImporting(true);
    try {
      for (const p of products) {
        const productData: any = {
          tenant_id: tenantId,
          name: p.name,
          sku: p.code || null,
          barcode: p.barcode && p.barcode !== "SEM GTIN" ? p.barcode : null,
          ncm: p.ncm || null,
          cfop: p.cfop || null,
          unit_price: p.unitPrice,
          cost_price: p.unitPrice,
          stock_quantity: p.quantity,
          is_active: true,
          origin: "national",
        };

        // Try upsert by barcode or sku
        if (productData.barcode) {
          const { data: existing } = await supabase.from("products").select("id, stock_quantity").eq("tenant_id", tenantId).eq("barcode", productData.barcode).maybeSingle();
          if (existing) {
            await supabase.from("products").update({
              stock_quantity: (existing.stock_quantity || 0) + p.quantity,
              cost_price: p.unitPrice,
              ncm: p.ncm || undefined,
              cfop: p.cfop || undefined,
            }).eq("id", existing.id);
            continue;
          }
        }

        if (productData.sku) {
          const { data: existing } = await supabase.from("products").select("id, stock_quantity").eq("tenant_id", tenantId).eq("sku", productData.sku).maybeSingle();
          if (existing) {
            await supabase.from("products").update({
              stock_quantity: (existing.stock_quantity || 0) + p.quantity,
              cost_price: p.unitPrice,
            }).eq("id", existing.id);
            continue;
          }
        }

        await supabase.from("products").insert(productData);
      }

      toast({ title: "Importação concluída", description: `${products.length} produtos importados/atualizados` });
      onSuccess();
      onOpenChange(false);
      setProducts([]);
      setParsed(false);
    } catch (err: any) {
      toast({ title: "Erro na importação", description: err.message, variant: "destructive" });
    } finally {
      setImporting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[80vh]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><FileText className="h-5 w-5" /> Importar NF-e (XML)</DialogTitle>
          <DialogDescription>Faça upload do arquivo XML da Nota Fiscal para importar produtos e dar entrada no estoque automaticamente.</DialogDescription>
        </DialogHeader>

        {!parsed ? (
          <div className="flex flex-col items-center justify-center py-12 border-2 border-dashed rounded-lg">
            <Upload className="h-12 w-12 text-muted-foreground mb-4" />
            <p className="text-sm text-muted-foreground mb-4">Selecione o arquivo XML da NF-e</p>
            <Input type="file" accept=".xml" onChange={handleFileUpload} className="max-w-xs" />
          </div>
        ) : (
          <>
            <div className="flex items-center gap-2 mb-2">
              <Badge variant="default">{products.length} produtos</Badge>
              <Badge variant="outline">R$ {products.reduce((s, p) => s + p.quantity * p.unitPrice, 0).toFixed(2)} total</Badge>
            </div>
            <ScrollArea className="max-h-[400px]">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left">
                    <th className="p-2">Código</th><th className="p-2">Produto</th><th className="p-2 text-right">Qtd</th><th className="p-2 text-right">Vlr Unit</th><th className="p-2">NCM</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map((p, idx) => (
                    <tr key={idx} className="border-b">
                      <td className="p-2 font-mono text-xs">{p.code}</td>
                      <td className="p-2 max-w-[200px] truncate">{p.name}</td>
                      <td className="p-2 text-right">{p.quantity}</td>
                      <td className="p-2 text-right">R$ {p.unitPrice.toFixed(2)}</td>
                      <td className="p-2 text-xs">{p.ncm}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollArea>
            <div className="flex justify-end gap-2 pt-4">
              <Button variant="outline" onClick={() => { setProducts([]); setParsed(false); }}>Cancelar</Button>
              <Button onClick={handleImport} disabled={importing}>
                {importing ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Check className="h-4 w-4 mr-2" />}
                Importar {products.length} produtos
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
