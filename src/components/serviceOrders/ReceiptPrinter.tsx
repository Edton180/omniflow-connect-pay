import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Printer } from "lucide-react";
import { useLanguage } from "@/hooks/useLanguage";
import { format } from "date-fns";

interface ReceiptPrinterProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: any;
  items: any[];
  tenant?: any;
  fiscalConfig?: any;
  type: "receipt" | "cupom";
  payments?: any[];
}

const DIVIDER = "────────────────────────────────────";

export function ReceiptPrinter({ open, onOpenChange, order, items, tenant, fiscalConfig, type, payments = [] }: ReceiptPrinterProps) {
  const { t } = useLanguage();
  const printRef = useRef<HTMLDivElement>(null);

  const handlePrint = () => {
    const content = printRef.current;
    if (!content) return;
    const win = window.open("", "", "width=420,height=700");
    if (!win) return;
    win.document.write(`<html><head><title>${type === "cupom" ? "Cupom Fiscal" : "Recibo"}</title>
      <style>
        @page { margin: 0; size: 80mm auto; }
        body { font-family: 'Courier New', monospace; font-size: 11px; margin: 0; padding: 8px; width: 280px; color: #000; }
        .center { text-align: center; }
        .right { text-align: right; }
        .bold { font-weight: bold; }
        .divider { border-top: 1px dashed #000; margin: 6px 0; }
        .double-divider { border-top: 2px solid #000; margin: 6px 0; }
        table { width: 100%; border-collapse: collapse; }
        td { padding: 1px 0; vertical-align: top; }
        .item-row td { border-bottom: 1px dotted #ccc; }
        .total-row { font-size: 14px; font-weight: bold; }
        .small { font-size: 9px; }
        .qr-placeholder { width: 100px; height: 100px; border: 1px dashed #999; margin: 8px auto; display: flex; align-items: center; justify-content: center; font-size: 9px; color: #999; }
        h3 { margin: 4px 0; font-size: 13px; }
        p { margin: 2px 0; }
      </style></head><body>`);
    win.document.write(content.innerHTML);
    win.document.write("</body></html>");
    win.document.close();
    win.print();
    win.close();
  };

  const total = items.reduce((s: number, i: any) => s + (i.quantity * i.unit_price), 0);
  const discountValue = Number(order?.discount_value) || 0;
  const finalTotal = Math.max(0, total - discountValue);

  // Parse payments from order
  let orderPayments: any[] = payments;
  if (orderPayments.length === 0 && order?.payment_details) {
    try { orderPayments = JSON.parse(order.payment_details); } catch {}
  }
  const totalPaid = orderPayments.reduce((s: number, p: any) => s + (Number(p.amount) || 0), 0);
  const change = orderPayments.some(p => p.method === "cash") ? Math.max(0, totalPaid - finalTotal) : 0;

  const paymentLabels: Record<string, string> = {
    pix: "PIX", credit_card: "Cartão de Crédito", debit_card: "Cartão de Débito",
    cash: "Dinheiro", transfer: "Transferência", payment_link: "Link Pgto",
    credit_installments: "Crédito Parcelado", internal_credit: "Crédito Interno",
  };

  const endereco = fiscalConfig?.endereco as any;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{type === "cupom" ? "Cupom Fiscal (NFC-e)" : "Recibo Não Fiscal"}</DialogTitle>
        </DialogHeader>

        <div ref={printRef} className="font-mono text-[11px] leading-tight p-4 bg-white text-black border rounded-lg space-y-0">
          {type === "cupom" ? (
            /* =================== CUPOM FISCAL NFC-e =================== */
            <>
              {/* Cabeçalho Empresa */}
              <div className="text-center space-y-0.5">
                <p className="font-bold text-sm">{fiscalConfig?.razao_social || tenant?.name || "EMPRESA"}</p>
                {fiscalConfig?.nome_fantasia && <p className="text-[10px]">{fiscalConfig.nome_fantasia}</p>}
                <p>CNPJ: {fiscalConfig?.cnpj || "00.000.000/0000-00"}</p>
                {fiscalConfig?.inscricao_estadual && <p>IE: {fiscalConfig.inscricao_estadual}</p>}
                {endereco?.street && (
                  <p className="text-[10px]">
                    {endereco.street}{endereco.number ? `, ${endereco.number}` : ""}{endereco.complement ? ` - ${endereco.complement}` : ""}
                    <br />{endereco.neighborhood ? `${endereco.neighborhood} - ` : ""}{endereco.city || ""}/{endereco.state || ""} {endereco.zip ? `CEP: ${endereco.zip}` : ""}
                  </p>
                )}
              </div>

              <div className="border-t-2 border-black my-2" />
              <p className="text-center font-bold text-xs">DOCUMENTO AUXILIAR DA NOTA FISCAL<br />DE CONSUMIDOR ELETRÔNICA</p>
              <div className="border-t border-dashed border-black my-2" />

              {/* Consumidor */}
              <p className="text-[10px]">
                {order?.contacts?.name ? `CONSUMIDOR: ${order.contacts.name}` : "CONSUMIDOR NÃO IDENTIFICADO"}
              </p>

              <div className="border-t border-dashed border-black my-2" />

              {/* Itens */}
              <table>
                <thead>
                  <tr className="text-[10px] font-bold border-b border-dashed border-black">
                    <td>#</td><td>DESCRIÇÃO</td><td className="text-right">QTD</td><td className="text-right">VL UN</td><td className="text-right">VL TOTAL</td>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item: any, idx: number) => (
                    <tr key={idx} className="text-[10px]">
                      <td>{String(idx + 1).padStart(3, "0")}</td>
                      <td className="max-w-[100px] truncate">{item.description}</td>
                      <td className="text-right">{item.quantity}</td>
                      <td className="text-right">{Number(item.unit_price).toFixed(2)}</td>
                      <td className="text-right">{(item.quantity * item.unit_price).toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="border-t border-dashed border-black my-2" />

              {/* Totais */}
              <div className="space-y-0.5">
                <div className="flex justify-between"><span>Qtd. total de itens</span><span>{items.reduce((s: number, i: any) => s + i.quantity, 0)}</span></div>
                <div className="flex justify-between"><span>Subtotal</span><span>R$ {total.toFixed(2)}</span></div>
                {discountValue > 0 && <div className="flex justify-between"><span>Desconto</span><span>-R$ {discountValue.toFixed(2)}</span></div>}
                <div className="flex justify-between font-bold text-sm border-t border-black pt-1">
                  <span>VALOR TOTAL</span><span>R$ {finalTotal.toFixed(2)}</span>
                </div>
              </div>

              <div className="border-t border-dashed border-black my-2" />

              {/* Formas de Pagamento */}
              <p className="font-bold text-[10px]">FORMA DE PAGAMENTO</p>
              {orderPayments.length > 0 ? orderPayments.map((p: any, idx: number) => (
                <div key={idx} className="flex justify-between text-[10px]">
                  <span>{paymentLabels[p.method] || p.method}{p.installments > 1 ? ` ${p.installments}x` : ""}</span>
                  <span>R$ {Number(p.amount).toFixed(2)}</span>
                </div>
              )) : (
                <p className="text-[10px]">{paymentLabels[order?.payment_method] || "Não informado"}: R$ {finalTotal.toFixed(2)}</p>
              )}
              {change > 0 && <div className="flex justify-between font-bold"><span>TROCO</span><span>R$ {change.toFixed(2)}</span></div>}

              <div className="border-t border-dashed border-black my-2" />

              {/* Dados fiscais */}
              <div className="text-center text-[9px] space-y-0.5">
                <p>Série: {fiscalConfig?.serie_nfce || 1} | Nº: {fiscalConfig?.numero_nfce || 1}</p>
                <p>Data Emissão: {format(new Date(), "dd/MM/yyyy HH:mm:ss")}</p>
                <p>OS #{order?.order_number || "---"}</p>
              </div>

              <div className="border-t border-dashed border-black my-2" />

              {/* Tributos */}
              <p className="text-center text-[9px]">
                Trib aprox R$ {(finalTotal * 0.32).toFixed(2)} Federal, R$ {(finalTotal * 0.12).toFixed(2)} Estadual
                <br />e R$ {(finalTotal * 0.05).toFixed(2)} Municipal
                <br />Fonte: IBPT - Lei 12.741/2012
              </p>

              <div className="border-t border-dashed border-black my-2" />

              {/* QR Code placeholder */}
              <div className="flex justify-center">
                <div className="w-24 h-24 border border-dashed border-gray-400 flex items-center justify-center text-[8px] text-gray-400">
                  QR Code<br />NFC-e
                </div>
              </div>

              <div className="border-t border-dashed border-black my-2" />
              <p className="text-center text-[9px]">
                {fiscalConfig?.ambiente === "producao" ? "DOCUMENTO FISCAL" : "SEM VALOR FISCAL - AMBIENTE DE HOMOLOGAÇÃO"}
              </p>
              <p className="text-center text-[9px] mt-1">Consulte pela chave de acesso em:</p>
              <p className="text-center text-[9px] font-bold">www.nfce.fazenda.gov.br</p>
              <p className="text-center text-[10px] mt-2">Obrigado pela preferência!</p>
            </>
          ) : (
            /* =================== RECIBO NÃO FISCAL =================== */
            <>
              {/* Cabeçalho */}
              <div className="text-center space-y-0.5">
                <p className="font-bold text-sm">{tenant?.name || "EMPRESA"}</p>
                {tenant?.cnpj_cpf && <p>CNPJ/CPF: {tenant.cnpj_cpf}</p>}
                {tenant?.phone && <p>Tel: {tenant.phone}</p>}
              </div>

              <div className="border-t-2 border-black my-2" />
              <p className="text-center font-bold text-xs">RECIBO NÃO FISCAL</p>
              <p className="text-center text-[10px]">SEM VALOR TRIBUTÁRIO</p>
              <div className="border-t border-dashed border-black my-2" />

              {/* Info */}
              <div className="space-y-0.5 text-[10px]">
                <p>Nº: #{order?.order_number || "---"}</p>
                <p>Data: {format(new Date(), "dd/MM/yyyy HH:mm")}</p>
                {order?.contacts?.name && <p>Cliente: {order.contacts.name}</p>}
              </div>

              <div className="border-t border-dashed border-black my-2" />

              {/* Itens */}
              <table>
                <thead>
                  <tr className="text-[10px] font-bold border-b border-dashed border-black">
                    <td>Item</td><td className="text-right">Qtd</td><td className="text-right">Vlr Unit</td><td className="text-right">Total</td>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item: any, idx: number) => (
                    <tr key={idx} className="text-[10px]">
                      <td className="max-w-[120px] truncate">{item.description}</td>
                      <td className="text-right">{item.quantity}</td>
                      <td className="text-right">{Number(item.unit_price).toFixed(2)}</td>
                      <td className="text-right">{(item.quantity * item.unit_price).toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="border-t border-dashed border-black my-2" />

              {/* Totais */}
              <div className="space-y-0.5">
                <div className="flex justify-between"><span>Subtotal</span><span>R$ {total.toFixed(2)}</span></div>
                {discountValue > 0 && <div className="flex justify-between"><span>Desconto</span><span>-R$ {discountValue.toFixed(2)}</span></div>}
                <div className="flex justify-between font-bold text-sm border-t border-black pt-1">
                  <span>TOTAL</span><span>R$ {finalTotal.toFixed(2)}</span>
                </div>
              </div>

              <div className="border-t border-dashed border-black my-2" />

              {/* Pagamentos */}
              <p className="font-bold text-[10px]">PAGAMENTO</p>
              {orderPayments.length > 0 ? orderPayments.map((p: any, idx: number) => (
                <div key={idx} className="flex justify-between text-[10px]">
                  <span>{paymentLabels[p.method] || p.method}{p.installments > 1 ? ` ${p.installments}x` : ""}</span>
                  <span>R$ {Number(p.amount).toFixed(2)}</span>
                </div>
              )) : (
                <p className="text-[10px]">{paymentLabels[order?.payment_method] || "Não informado"}: R$ {finalTotal.toFixed(2)}</p>
              )}
              {change > 0 && <div className="flex justify-between font-bold"><span>Troco</span><span>R$ {change.toFixed(2)}</span></div>}

              <div className="border-t border-dashed border-black my-3" />

              {/* Assinatura */}
              <div className="mt-8 space-y-1">
                <div className="border-t border-black mx-8" />
                <p className="text-center text-[10px]">Assinatura do Cliente</p>
              </div>

              <div className="border-t border-dashed border-black my-2" />
              <p className="text-center text-[10px] mt-2">Obrigado pela preferência!</p>
              <p className="text-center text-[9px] text-gray-500">Este documento não possui valor fiscal</p>
            </>
          )}
        </div>

        <Button onClick={handlePrint} className="w-full"><Printer className="h-4 w-4 mr-2" /> Imprimir</Button>
      </DialogContent>
    </Dialog>
  );
}
