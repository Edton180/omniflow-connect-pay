/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Entrada, saída e acerto de estoque de um produto, com o histórico de movimentações.
 */
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { format } from "date-fns";
import { Loader2 } from "lucide-react";

const TYPES: Record<string, string> = { entry: "Entrada", exit: "Saída", adjust: "Acerto (contagem)", sale: "Venda", return: "Devolução", transfer: "Transferência", purchase: "Compra (nota)", inventory: "Inventário" };

export function StockDialog({ product, stores = [], onClose, onSaved }: { product: any; stores?: { id: string; name: string }[]; onClose: () => void; onSaved: () => void }) {
  const [type, setType] = useState("entry");
  const [qty, setQty] = useState("");
  const [reason, setReason] = useState("");
  const [storeId, setStoreId] = useState("none");
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<any[]>([]);

  useEffect(() => {
    if (!product) return;
    setType("entry"); setQty(""); setReason(""); setStoreId(stores.length === 1 ? stores[0].id : "none");
    db.from("stock_movements").select("*").eq("product_id", product.id).order("created_at", { ascending: false }).limit(20)
      .then(({ data }) => setHistory(data || []));
  }, [product, stores]);

  const save = async () => {
    const n = Number(qty);
    if (!qty || Number.isNaN(n) || (type !== "adjust" && n <= 0) || n < 0) return toast.error("Informe uma quantidade válida.");
    setBusy(true);
    const { error } = await db.functions.invoke("pdv", { body: { action: "adjust_stock", product_id: product.id, type, quantity: n, reason, store_id: storeId === "none" ? null : storeId } });
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Estoque atualizado.");
    onSaved();
    onClose();
  };

  return (
    <Dialog open={!!product} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Estoque: {product?.name}</DialogTitle></DialogHeader>
        <p className="text-sm text-muted-foreground">Saldo atual: <b>{Number(product?.stock_quantity || 0)}</b></p>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Movimento</Label>
            <Select value={type} onValueChange={setType}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="entry">Entrada (compra, devolução)</SelectItem>
                <SelectItem value="exit">Saída (perda, uso interno)</SelectItem>
                <SelectItem value="adjust">Acerto: saldo contado</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div><Label>{type === "adjust" ? "Saldo contado" : "Quantidade"}</Label><Input type="number" min="0" step="0.001" value={qty} onChange={(e) => setQty(e.target.value)} /></div>
        </div>
        {stores.length > 0 && (
          <div>
            <Label>Loja</Label>
            <Select value={storeId} onValueChange={setStoreId}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Sem loja (estoque geral)</SelectItem>
                {stores.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        )}
        <div><Label>Motivo</Label><Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex.: NF 1234 do fornecedor" /></div>
        <div className="max-h-48 overflow-auto border rounded">
          <table className="w-full text-xs">
            <thead className="bg-muted"><tr><th className="p-1 text-left">Data</th><th className="p-1 text-left">Tipo</th><th className="p-1 text-right">Qtd.</th><th className="p-1 text-right">Saldo</th></tr></thead>
            <tbody>
              {history.map((h) => (
                <tr key={h.id} className="border-t" title={h.reason || ""}>
                  <td className="p-1">{format(new Date(h.created_at), "dd/MM HH:mm")}</td>
                  <td className="p-1">{TYPES[h.type] || h.type}</td>
                  <td className={`p-1 text-right ${Number(h.quantity) < 0 ? "text-red-600" : "text-green-600"}`}>{Number(h.quantity)}</td>
                  <td className="p-1 text-right">{Number(h.balance_after)}</td>
                </tr>
              ))}
              {!history.length && <tr><td colSpan={4} className="p-2 text-center text-muted-foreground">Sem movimentações.</td></tr>}
            </tbody>
          </table>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Fechar</Button>
          <Button onClick={save} disabled={busy}>{busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Salvar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
