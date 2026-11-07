/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Tela que aparece logo depois de finalizar a venda no PDV: mostra o total e o troco
 * e oferece a impressão do comprovante não fiscal, do recibo e do cupom fiscal (NFC-e).
 */
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CheckCircle2, FileText, Plus, Printer, Receipt } from "lucide-react";
import { ReceiptPrinter } from "./ReceiptPrinter";
import { FiscalPanel } from "./FiscalPanel";

const AUTO_KEY = "omniflow_pdv_auto_receipt";

const readAuto = () => { try { return localStorage.getItem(AUTO_KEY) === "1"; } catch { return false; } };
const writeAuto = (v: boolean) => { try { localStorage.setItem(AUTO_KEY, v ? "1" : "0"); } catch { /* sem armazenamento local */ } };

const money = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

interface Props {
  sale: any | null;
  contact?: { name?: string; cpf_cnpj?: string } | null;
  tenant?: any;
  fiscalConfig?: any;
  onClose: () => void;
  onNewSale: () => void;
  onFiscalChange?: () => void;
}

export function SaleCompletedDialog({ sale, contact, tenant, fiscalConfig, onClose, onNewSale, onFiscalChange }: Props) {
  const [order, setOrder] = useState<any>(null);
  const [receiptType, setReceiptType] = useState<"receipt" | "cupom" | null>(null);
  const [auto, setAuto] = useState(readAuto);

  useEffect(() => {
    if (!sale) { setOrder(null); setReceiptType(null); return; }
    setOrder({ ...sale, contacts: contact?.name ? { name: contact.name } : sale.contacts });
    // Impressão automática do comprovante, quando o operador deixou marcado.
    if (readAuto()) setReceiptType("cupom");
  }, [sale, contact]);

  if (!sale || !order) return null;

  const items = (Array.isArray(order.items) ? order.items : []).map((i: any) => ({
    ...i, quantity: Number(i.quantity) || 0, unit_price: Number(i.unit_price) || 0,
  }));
  const payments = (Array.isArray(order.payment_details) ? order.payment_details : []).map((p: any) => ({ ...p, amount: Number(p.amount) || 0 }));
  const subtotal = items.reduce((s: number, i: any) => s + i.quantity * i.unit_price, 0);
  const total = Math.max(0, subtotal - (Number(order.discount_value) || 0));
  const paid = payments.reduce((s: number, p: any) => s + p.amount, 0);
  const savedChange = payments.reduce((s: number, p: any) => s + (Number(p.change) || 0), 0);
  const change = savedChange > 0 ? savedChange : payments.some((p: any) => p.method === "cash") ? Math.max(0, paid - total) : 0;
  const fiscalActive = [true, 1, "1", "true"].includes(fiscalConfig?.is_active);
  const isOpenOs = !["completed", "delivered"].includes(order.status);

  return (
    <>
      <Dialog open={!receiptType} onOpenChange={(o) => { if (!o) onClose(); }}>
        <DialogContent className="max-w-md" onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) { e.preventDefault(); onNewSale(); } }}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-green-600">
              <CheckCircle2 className="h-6 w-6" /> {isOpenOs ? "Ordem de serviço salva" : "Venda finalizada"}
            </DialogTitle>
            <DialogDescription>
              Nº {order.order_number ?? "—"}{order.contacts?.name ? ` · ${order.contacts.name}` : ""}. Escolha o que deseja imprimir.
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-2 gap-2 rounded-lg border bg-muted/40 p-3 text-center">
            <div>
              <p className="text-xs text-muted-foreground">Total</p>
              <p className="text-xl font-bold">{money(total)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Troco</p>
              <p className={`text-xl font-bold ${change > 0 ? "text-orange-600" : ""}`}>{money(change)}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Button className="h-14 flex-col gap-1" onClick={() => setReceiptType("cupom")} autoFocus>
              <Printer className="h-5 w-5" /> <span className="text-xs">Comprovante não fiscal</span>
            </Button>
            <Button variant="outline" className="h-14 flex-col gap-1" onClick={() => setReceiptType("receipt")}>
              <Receipt className="h-5 w-5" /> <span className="text-xs">Recibo com assinatura</span>
            </Button>
          </div>

          {!isOpenOs && (fiscalActive ? (
            <FiscalPanel
              large
              order={order}
              defaultDocument={contact?.cpf_cnpj || ""}
              onChange={(fiscal) => { setOrder((o: any) => ({ ...o, fiscal_data: fiscal })); onFiscalChange?.(); }}
            />
          ) : (
            <p className="flex items-start gap-1 rounded-lg border border-dashed p-2 text-xs text-muted-foreground">
              <FileText className="mt-0.5 h-3 w-3 shrink-0" />
              Cupom fiscal (NFC-e) desativado. Para emitir, ative a emissão fiscal em Configurações › Fiscal.
            </p>
          ))}

          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <Checkbox checked={auto} onCheckedChange={(v) => { setAuto(!!v); writeAuto(!!v); }} />
            Abrir o comprovante não fiscal automaticamente ao finalizar
          </label>

          <div className="grid grid-cols-2 gap-2">
            <Button variant="ghost" onClick={onClose}>Fechar</Button>
            <Button variant="secondary" onClick={onNewSale}><Plus className="mr-1 h-4 w-4" /> Nova venda</Button>
          </div>
        </DialogContent>
      </Dialog>

      <ReceiptPrinter
        open={!!receiptType}
        onOpenChange={(o) => { if (!o) setReceiptType(null); }}
        order={order}
        items={items}
        tenant={tenant}
        fiscalConfig={fiscalConfig}
        type={receiptType || "cupom"}
        payments={payments}
      />
    </>
  );
}
