/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Entrada de nota de compra pelo XML da NF-e do fornecedor. A tela só lê o XML e
 * mostra o que vai entrar; quem grava é o servidor (pdv › purchase_entry), numa
 * transação: soma o estoque, recalcula o custo médio, guarda o fornecedor e
 * recusa a mesma nota duas vezes (pela chave de 44 números).
 */
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { db } from "@/lib/db";
import { Upload, FileText, Loader2, Check, ScanBarcode } from "lucide-react";
import { ScanCheck, conferenceLines, divergenceText, scanClass, type ScanCounts, type ScanLine } from "./ScanCheck";
import { ScrollArea } from "@/components/ui/scroll-area";

interface NFImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tenantId: string;
  onSuccess: () => void;
  products?: any[];
  stores?: { id: string; name: string }[];
}

interface NFItem {
  code: string;
  name: string;
  quantity: number;
  unitCost: number;
  barcode: string;
  ncm: string;
  cest: string;
  unit: string;
  productId: string; // "" = cadastrar produto novo
  salePrice: string;
  batch?: string;
  expiry?: string;
  manufactured?: string;
}

interface NFHeader { key: string; number: string; issuedAt: string; supplierName: string; supplierDoc: string }

const text = (el: Element | null | undefined, tag: string) => el?.getElementsByTagName(tag)[0]?.textContent?.trim() || "";
const money = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function NFImportDialog({ open, onOpenChange, tenantId, onSuccess, products = [], stores = [] }: NFImportDialogProps) {
  const { toast } = useToast();
  const [items, setItems] = useState<NFItem[]>([]);
  const [header, setHeader] = useState<NFHeader | null>(null);
  const [storeId, setStoreId] = useState("none");
  const [importing, setImporting] = useState(false);

  const reset = () => { setItems([]); setHeader(null); setStoreId("none"); setChecking(false); setCounts({}); setFrozen(null); };

  // Liga o item da nota a um produto já cadastrado: código de barras, depois código do fornecedor/SKU
  const match = (barcode: string, code: string) => {
    const valid = barcode && !/^sem\s*gtin$/i.test(barcode);
    return products.find((p) => valid && (p.barcode === barcode || p.gtin === barcode))
      || products.find((p) => code && (p.supplier_code === code || p.sku === code));
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const xml = new DOMParser().parseFromString(ev.target?.result as string, "text/xml");
        const inf = xml.getElementsByTagName("infNFe")[0];
        const emit = xml.getElementsByTagName("emit")[0];
        const ide = xml.getElementsByTagName("ide")[0];
        const parsed: NFItem[] = Array.from(xml.getElementsByTagName("det")).flatMap((det) => {
          const prod = det.getElementsByTagName("prod")[0];
          const barcode = text(prod, "cEAN");
          const code = text(prod, "cProd");
          const found = match(barcode, code);
          const base: NFItem = {
            code, barcode, name: text(prod, "xProd"),
            quantity: parseFloat(text(prod, "qCom") || "0"),
            unitCost: parseFloat(text(prod, "vUnCom") || "0"),
            ncm: text(prod, "NCM"), cest: text(prod, "CEST"), unit: text(prod, "uCom") || "UN",
            productId: found?.id || "", salePrice: "",
          };
          // Rastreabilidade (grupo rastro): um item pode vir em vários lotes, cada um com quantidade e validade
          const rastros = Array.from(prod?.getElementsByTagName("rastro") || []);
          if (!rastros.length) return [base];
          return rastros.map((r) => ({
            ...base, quantity: parseFloat(text(r, "qLote") || "0") || base.quantity,
            batch: text(r, "nLote"), expiry: text(r, "dVal"), manufactured: text(r, "dFab"),
          }));
        }).filter((i) => i.name);
        if (!parsed.length) {
          toast({ title: "Erro", description: "Nenhum produto encontrado no XML.", variant: "destructive" });
          return;
        }
        setHeader({
          key: (inf?.getAttribute("Id") || "").replace(/\D/g, ""),
          number: text(ide, "nNF"),
          issuedAt: text(ide, "dhEmi") || text(ide, "dEmi"),
          supplierName: text(emit, "xNome"),
          supplierDoc: text(emit, "CNPJ") || text(emit, "CPF"),
        });
        setItems(parsed);
      } catch {
        toast({ title: "Erro ao ler o XML", description: "Confira se o arquivo é o XML de uma NF-e.", variant: "destructive" });
      }
    };
    reader.readAsText(file);
  };

  // Conferência por bipagem: o esperado é a quantidade da nota
  const [checking, setChecking] = useState(false);
  const [counts, setCounts] = useState<ScanCounts>({});
  const scanLines: ScanLine[] = useMemo(() => items.map((it, idx) => {
    const p = products.find((x) => x.id === it.productId);
    return { key: String(idx), name: it.name, expected: it.quantity, codes: [/^sem\s*gtin$/i.test(it.barcode) ? "" : it.barcode, it.code, p?.barcode, p?.gtin, p?.sku].filter(Boolean) as string[] };
  }), [items, products]);
  const useCounted = () => {
    const conf = conferenceLines(scanLines, counts, (k) => items[Number(k)]?.productId);
    setItems(items.map((it, idx) => ({ ...it, quantity: counts[String(idx)] || 0 })));
    setFrozen(conf);
  };
  // Guarda o que a nota dizia antes de trocar pelas quantidades conferidas
  const [frozen, setFrozen] = useState<ReturnType<typeof conferenceLines> | null>(null);
  const setItem = (idx: number, patch: Partial<NFItem>) => setItems(items.map((it, i) => (i === idx ? { ...it, ...patch } : it)));

  const handleImport = async () => {
    setImporting(true);
    const diff = checking && !frozen ? divergenceText(scanLines, counts, `NF ${header?.number || ""} ${header?.supplierName || ""}`.trim()) : "";
    if (diff) navigator.clipboard?.writeText(diff).catch(() => {});
    const { data, error } = await db.functions.invoke("pdv", { body: {
      action: "purchase_entry", tenant_id: tenantId, store_id: storeId === "none" ? null : storeId,
      supplier_name: header?.supplierName, supplier_document: header?.supplierDoc,
      nf_key: header?.key || null, nf_number: header?.number, issued_at: header?.issuedAt || null,
      ...(checking ? { conference: frozen || conferenceLines(scanLines, counts, (k) => items[Number(k)]?.productId) } : {}),
      items: items.filter((i) => i.quantity > 0).map((i) => ({
        product_id: i.productId || null, name: i.name, barcode: i.barcode, sku: i.code, supplier_code: i.code,
        ncm: i.ncm, cest: i.cest, unit: i.unit, quantity: i.quantity, unit_cost: i.unitCost,
        sale_price: i.salePrice ? Number(i.salePrice.replace(",", ".")) : null,
        batch: i.batch || null, expiry_date: i.expiry || null, manufactured_at: i.manufactured || null,
      })),
    } });
    setImporting(false);
    if (error) return toast({ title: "Entrada não feita", description: error.message, variant: "destructive" });
    toast({ title: "Entrada concluída", description: `${diff ? "As diferenças foram copiadas para mandar ao fornecedor. " : ""}${items.filter((i) => i.quantity > 0).length} itens, ${money(Number(data?.entry?.total || 0))}. O custo médio foi atualizado.` });
    onSuccess();
    onOpenChange(false);
    reset();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) reset(); }}>
      <DialogContent className="max-w-4xl max-h-[85vh]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><FileText className="h-5 w-5" /> Entrada de nota de compra (XML)</DialogTitle>
          <DialogDescription>Envie o XML da NF-e do fornecedor. O estoque entra, o custo médio é recalculado e o fornecedor fica no cadastro do produto. Lotes e validades da nota entram junto.</DialogDescription>
        </DialogHeader>

        {!header ? (
          <div className="flex flex-col items-center justify-center py-12 border-2 border-dashed rounded-lg">
            <Upload className="h-12 w-12 text-muted-foreground mb-4" />
            <p className="text-sm text-muted-foreground mb-4">Selecione o arquivo XML da NF-e</p>
            <Input type="file" accept=".xml" onChange={handleFileUpload} className="max-w-xs" />
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Badge variant="outline">NF {header.number || "—"}</Badge>
              <span className="font-medium">{header.supplierName || "Fornecedor não informado"}</span>
              <Badge variant="default">{items.length} itens</Badge>
              <Badge variant="outline">{money(items.reduce((s, i) => s + i.quantity * i.unitCost, 0))}</Badge>
              {stores.length > 0 && (
                <div className="ml-auto flex items-center gap-2">
                  <Label className="whitespace-nowrap">Entra na loja</Label>
                  <Select value={storeId} onValueChange={setStoreId}>
                    <SelectTrigger className="w-44 h-8"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Estoque geral</SelectItem>
                      {stores.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
            {checking ? (
              <div className="space-y-2">
                <ScanCheck lines={scanLines} counts={counts} onChange={setCounts} />
                {!frozen && <Button type="button" variant="secondary" size="sm" onClick={useCounted}>Dar entrada só no que foi conferido</Button>}
                {frozen && <p className="text-xs text-muted-foreground">As quantidades abaixo são as conferidas. A diferença para a nota fica guardada na entrada.</p>}
              </div>
            ) : (
              <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => setChecking(true)}><ScanBarcode className="h-4 w-4 mr-1" />Conferir por bipagem</Button>
            )}
            <ScrollArea className="max-h-[50vh]">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left">
                    <th className="p-2">Item da nota</th><th className="p-2">Produto no sistema</th><th className="p-2 text-right">Qtd</th>{checking && !frozen && <th className="p-2 text-right">Bipado</th>}<th className="p-2 text-right">Custo</th><th className="p-2 w-28">Novo preço de venda</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((it, idx) => (
                    <tr key={idx} className="border-b">
                      <td className="p-2 max-w-[220px]"><div className="truncate">{it.name}</div><div className="text-xs text-muted-foreground font-mono">{it.code}{it.ncm && ` · NCM ${it.ncm}`}</div>{it.batch && <div className="text-xs text-primary">Lote {it.batch}{it.expiry && ` · vence ${it.expiry.split("-").reverse().join("/")}`}</div>}</td>
                      <td className="p-2">
                        <Select value={it.productId || "new"} onValueChange={(v) => setItem(idx, { productId: v === "new" ? "" : v })}>
                          <SelectTrigger className="h-8 w-56"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="new">+ Cadastrar produto novo</SelectItem>
                            {products.filter((p) => !["service", "kit", "variable"].includes(p.product_type)).map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </td>
                      <td className="p-2 text-right">{it.quantity} {it.unit}</td>
                      {checking && !frozen && <td className={`p-2 text-right ${scanClass(counts[String(idx)], it.quantity)}`}>{counts[String(idx)] || 0}</td>}
                      <td className="p-2 text-right">{money(it.unitCost)}</td>
                      <td className="p-2"><Input className="h-8" inputMode="decimal" placeholder="manter" value={it.salePrice} onChange={(e) => setItem(idx, { salePrice: e.target.value })} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollArea>
            <div className="flex justify-end gap-2 pt-4">
              <Button variant="outline" onClick={reset}>Cancelar</Button>
              <Button onClick={handleImport} disabled={importing}>
                {importing ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Check className="h-4 w-4 mr-2" />}
                Dar entrada no estoque
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
