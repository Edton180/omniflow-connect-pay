/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Tela que aparece logo depois de finalizar a venda no PDV: mostra o total e o troco
 * e oferece a impressão do comprovante não fiscal, do recibo e do cupom fiscal (NFC-e),
 * o envio do comprovante pelo WhatsApp e o cashback ganho pelo cliente.
 */
import { useEffect, useState } from "react";
import { RtcTaxEstimate } from "@/components/fiscal/RtcTaxEstimate";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CheckCircle2, FileText, Gift, Loader2, MessageCircle, Plus, Printer, Receipt } from "lucide-react";
import { db } from "@/lib/db";
import { useToast } from "@/hooks/use-toast";
import { ReceiptPrinter } from "./ReceiptPrinter";
import { FiscalPanel } from "./FiscalPanel";

const money = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

interface Props {
  sale: any | null;
  contact?: { name?: string; cpf_cnpj?: string } | null;
  tenant?: any;
  fiscalConfig?: any;
  onClose: () => void;
  onNewSale: () => void;
  onFiscalChange?: () => void;
  /** Abre o comprovante não fiscal sozinho (marcado em "Ao fechar a venda"). */
  autoPrint?: boolean;
  /** Emite a NFC-e sozinha logo que a tela abre. */
  autoNfce?: boolean;
}

export function SaleCompletedDialog({ sale, contact, tenant, fiscalConfig, onClose, onNewSale, onFiscalChange, autoPrint, autoNfce }: Props) {
  const [order, setOrder] = useState<any>(null);
  const [receiptType, setReceiptType] = useState<"receipt" | "cupom" | null>(null);
  const [sending, setSending] = useState(false);
  const { toast } = useToast();
  const sendWhatsapp = async () => {
    setSending(true);
    const { data, error } = await db.functions.invoke("pdv", { body: { action: "send_receipt", id: sale?.id } });
    setSending(false);
    if (error || !data?.sent) toast({ title: "Não enviado", description: error?.message || "Tente de novo.", variant: "destructive" });
    else toast({ title: "Comprovante enviado pelo WhatsApp" });
  };

  useEffect(() => {
    if (!sale) { setOrder(null); setReceiptType(null); return; }
    setOrder({ ...sale, contacts: contact?.name ? { name: contact.name } : sale.contacts });
    // Impressão automática do comprovante, quando o operador deixou marcado ao fechar a venda.
    // Com a NFC-e automática também marcada, o comprovante abre depois que a emissão termina.
    const willAutoIssue = autoNfce && [true, 1, "1", "true"].includes(fiscalConfig?.is_active) && ["completed", "delivered"].includes(sale.status);
    if (autoPrint && !willAutoIssue) setReceiptType("cupom");
  }, [sale, contact, autoPrint, autoNfce, fiscalConfig?.is_active]);

  if (!sale || !order) return null;

  const items = (Array.isArray(order.items) ? order.items : []).map((i: any) => ({
    ...i, quantity: Number(i.quantity) || 0, unit_price: Number(i.unit_price) || 0,
  }));
  const payments = (Array.isArray(order.payment_details) ? order.payment_details : []).map((p: any) => ({ ...p, amount: Number(p.amount) || 0 }));
  const subtotal = items.reduce((s: number, i: any) => s + Math.max(0, i.quantity * i.unit_price - (Number(i.discount) || 0)), 0);
  const total = order.total_value != null && order.total_value !== "" ? Number(order.total_value) || 0 : Math.max(0, subtotal - (Number(order.discount_value) || 0));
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

          {Number(sale.cashback) > 0 && (
            <p className="flex items-center gap-2 rounded-lg border border-green-600/40 bg-green-50 p-2 text-sm text-green-700 dark:bg-green-950 dark:text-green-300">
              <Gift className="h-4 w-4" /> O cliente ganhou {money(Number(sale.cashback))} de cashback{sale.cashback_notified ? " (avisado pelo WhatsApp)" : ""}.
            </p>
          )}

          {order.id && <RtcTaxEstimate orderId={order.id} />}

          <div className="grid grid-cols-2 gap-2">
            <Button className="h-14 flex-col gap-1" onClick={() => setReceiptType("cupom")} autoFocus>
              <Printer className="h-5 w-5" /> <span className="text-xs">Comprovante não fiscal</span>
            </Button>
            <Button variant="outline" className="h-14 flex-col gap-1" onClick={() => setReceiptType("receipt")}>
              <Receipt className="h-5 w-5" /> <span className="text-xs">Recibo com assinatura</span>
            </Button>
          </div>

          {sale.contact_id && (
            <Button variant="outline" className="w-full" onClick={sendWhatsapp} disabled={sending}>
              {sending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <MessageCircle className="mr-2 h-4 w-4" />} Enviar comprovante pelo WhatsApp
            </Button>
          )}

          {!isOpenOs && (fiscalActive ? (
            <FiscalPanel
              large
              autoIssue={!!autoNfce}
              onAutoIssueDone={() => { if (autoPrint) setReceiptType("cupom"); }}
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
