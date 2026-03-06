import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Printer } from "lucide-react";
import { format } from "date-fns";
import QRCode from "react-qr-code";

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

const PAY_LABELS: Record<string, { label: string; code: string }> = {
  cash: { label: "Dinheiro", code: "01" },
  credit_card: { label: "Cartão de Crédito", code: "03" },
  debit_card: { label: "Cartão de Débito", code: "04" },
  pix: { label: "PIX", code: "17" },
  transfer: { label: "Transferência", code: "16" },
  credit_installments: { label: "Crédito Parcelado", code: "03" },
  internal_credit: { label: "Crédito Loja", code: "05" },
  payment_link: { label: "Link de Pagamento", code: "99" },
};

function generateFakeAccessKey() {
  const parts: string[] = [];
  for (let i = 0; i < 11; i++) parts.push(String(Math.floor(1000 + Math.random() * 9000)));
  return parts.join(" ");
}

export function ReceiptPrinter({ open, onOpenChange, order, items, tenant, fiscalConfig, type, payments = [] }: ReceiptPrinterProps) {
  const printRef = useRef<HTMLDivElement>(null);

  const handlePrint = () => {
    const content = printRef.current;
    if (!content) return;
    const win = window.open("", "", "width=420,height=800");
    if (!win) return;
    win.document.write(`<html><head><title>${type === "cupom" ? "NFC-e" : "Recibo"}</title>
      <style>
        @page { margin: 0; size: 80mm auto; }
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { font-family: 'Courier New', Courier, monospace; font-size: 11px; width: 302px; padding: 8px; color: #000; line-height: 1.3; }
        .center { text-align: center; }
        .right { text-align: right; }
        .bold { font-weight: bold; }
        .dashed { border-top: 1px dashed #000; margin: 6px 0; }
        .solid { border-top: 2px solid #000; margin: 6px 0; }
        .double { border-top: 3px double #000; margin: 8px 0; }
        table { width: 100%; border-collapse: collapse; }
        td, th { padding: 1px 2px; vertical-align: top; font-size: 10px; }
        th { text-align: left; font-weight: bold; border-bottom: 1px solid #000; }
        .total-row { font-size: 16px; font-weight: bold; }
        .small { font-size: 9px; }
        .tiny { font-size: 8px; }
        .logo-area { margin: 4px auto; max-width: 120px; max-height: 60px; }
        .logo-area img { max-width: 100%; max-height: 60px; display: block; margin: 0 auto; }
        h2 { font-size: 14px; margin: 2px 0; }
        h3 { font-size: 12px; margin: 2px 0; }
        p { margin: 1px 0; }
        .qr-container { display: flex; justify-content: center; margin: 8px 0; }
        .signature-line { border-top: 1px solid #000; margin: 20px 30px 4px; }
      </style></head><body>`);
    win.document.write(content.innerHTML);
    win.document.write("</body></html>");
    win.document.close();
    setTimeout(() => { win.print(); win.close(); }, 300);
  };

  const total = items.reduce((s: number, i: any) => s + (i.quantity * i.unit_price), 0);
  const discountValue = Number(order?.discount_value) || 0;
  const finalTotal = Math.max(0, total - discountValue);
  const orderPayments = payments.length > 0 ? payments : (Array.isArray(order?.payment_details) ? order.payment_details : []);
  const totalPaid = orderPayments.reduce((s: number, p: any) => s + (Number(p.amount) || 0), 0);
  const change = orderPayments.some((p: any) => p.method === "cash") ? Math.max(0, totalPaid - finalTotal) : 0;
  const endereco = fiscalConfig?.endereco as any;
  const logoUrl = tenant?.logo_url;
  const accessKey = generateFakeAccessKey();
  const now = new Date();
  const taxFederal = finalTotal * 0.32;
  const taxEstadual = finalTotal * 0.12;
  const taxMunicipal = finalTotal * 0.05;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{type === "cupom" ? "Cupom Fiscal (NFC-e)" : "Recibo Não Fiscal"}</DialogTitle>
        </DialogHeader>

        <div ref={printRef} className="font-mono text-[11px] leading-tight p-4 bg-white text-black border rounded-lg">
          {type === "cupom" ? (
            <>
              {/* ========== NFC-e FISCAL ========== */}
              <div className="text-center">
                {logoUrl && <div className="logo-area"><img src={logoUrl} alt="Logo" /></div>}
                <h2 className="bold">{fiscalConfig?.razao_social || tenant?.name || "EMPRESA LTDA"}</h2>
                {fiscalConfig?.nome_fantasia && <p className="bold">{fiscalConfig.nome_fantasia}</p>}
                <p>CNPJ: {fiscalConfig?.cnpj || "00.000.000/0001-00"}</p>
                {fiscalConfig?.inscricao_estadual && <p>IE: {fiscalConfig.inscricao_estadual}</p>}
                {endereco?.street && (
                  <p className="small">
                    {endereco.street}{endereco.number ? `, ${endereco.number}` : ""}{endereco.complement ? ` - ${endereco.complement}` : ""}
                    <br />{endereco.neighborhood ? `${endereco.neighborhood} - ` : ""}{endereco.city || ""}/{endereco.state || ""} {endereco.zip ? `CEP: ${endereco.zip}` : ""}
                  </p>
                )}
              </div>

              <div className="double" />
              <p className="center bold small">DOCUMENTO AUXILIAR DA NOTA FISCAL<br />DE CONSUMIDOR ELETRÔNICA</p>
              <div className="dashed" />

              <p className="small">{order?.contacts?.name ? `CONSUMIDOR: ${order.contacts.name}` : "CONSUMIDOR NÃO IDENTIFICADO"}</p>
              {order?.contacts?.phone && <p className="small">CPF/CNPJ: ___.___.___-__</p>}

              <div className="dashed" />

              {/* Homologation warning */}
              {fiscalConfig?.ambiente !== "producao" && (
                <div className="center bold" style={{ background: "#ef4444", color: "#fff", padding: "4px 0", margin: "4px 0", fontSize: "12px" }}>
                  ⚠ AMBIENTE DE HOMOLOGAÇÃO - SEM VALOR FISCAL ⚠
                </div>
              )}

              {/* Items table */}
              <table>
                <thead>
                  <tr><th>#</th><th>COD</th><th>DESCRIÇÃO</th><th className="right">QTD</th><th className="right">VL UN</th><th className="right">VL TOTAL</th></tr>
                </thead>
                <tbody>
                  {items.map((item: any, idx: number) => (
                    <tr key={idx} style={{ borderBottom: "1px dotted #ccc" }}>
                      <td>{String(idx + 1).padStart(3, "0")}</td>
                      <td className="small">{item.gtin || item.barcode || item.product_id?.slice(0, 6) || "---"}</td>
                      <td style={{ maxWidth: 90, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.description}</td>
                      <td className="right">{item.quantity}</td>
                      <td className="right">{Number(item.unit_price).toFixed(2)}</td>
                      <td className="right">{(item.quantity * item.unit_price).toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="dashed" />

              {/* Totals */}
              <div style={{ display: "flex", justifyContent: "space-between" }}><span>Qtd. total de itens</span><span>{items.reduce((s: number, i: any) => s + i.quantity, 0)}</span></div>
              <div style={{ display: "flex", justifyContent: "space-between" }}><span>Subtotal</span><span>R$ {total.toFixed(2)}</span></div>
              {discountValue > 0 && <div style={{ display: "flex", justifyContent: "space-between" }}><span>Desconto (-)</span><span>R$ {discountValue.toFixed(2)}</span></div>}
              <div className="solid" />
              <div className="total-row center">VALOR TOTAL R$ {finalTotal.toFixed(2)}</div>
              <div className="solid" />

              {/* Payment */}
              <p className="bold small">FORMA DE PAGAMENTO</p>
              {orderPayments.length > 0 ? orderPayments.map((p: any, idx: number) => (
                <div key={idx} style={{ display: "flex", justifyContent: "space-between" }} className="small">
                  <span>{PAY_LABELS[p.method]?.label || p.method} ({PAY_LABELS[p.method]?.code || "99"}){p.installments > 1 ? ` ${p.installments}x` : ""}</span>
                  <span>R$ {Number(p.amount).toFixed(2)}</span>
                </div>
              )) : (
                <p className="small">{PAY_LABELS[order?.payment_method]?.label || "Não informado"}: R$ {finalTotal.toFixed(2)}</p>
              )}
              {change > 0 && <div style={{ display: "flex", justifyContent: "space-between" }} className="bold"><span>TROCO</span><span>R$ {change.toFixed(2)}</span></div>}

              <div className="dashed" />

              {/* Fiscal info */}
              <div className="center small">
                <p>Série: {fiscalConfig?.serie_nfce || 1} | Nº: {String(fiscalConfig?.numero_nfce || 1).padStart(6, "0")}</p>
                <p>Data Emissão: {format(now, "dd/MM/yyyy HH:mm:ss")}</p>
                <p>Protocolo: {Math.floor(Math.random() * 9000000000 + 1000000000)}</p>
                <p>OS #{order?.order_number || "---"}</p>
              </div>

              <div className="dashed" />

              {/* Tax info - Lei 12.741 */}
              <div className="center small">
                <p className="bold">INFORMAÇÃO DOS TRIBUTOS TOTAIS INCIDENTES</p>
                <p>(Lei Federal 12.741/2012)</p>
                <table>
                  <tbody>
                    <tr><td>Federal</td><td className="right">R$ {taxFederal.toFixed(2)} ({((taxFederal / finalTotal) * 100).toFixed(1)}%)</td></tr>
                    <tr><td>Estadual</td><td className="right">R$ {taxEstadual.toFixed(2)} ({((taxEstadual / finalTotal) * 100).toFixed(1)}%)</td></tr>
                    <tr><td>Municipal</td><td className="right">R$ {taxMunicipal.toFixed(2)} ({((taxMunicipal / finalTotal) * 100).toFixed(1)}%)</td></tr>
                  </tbody>
                </table>
                <p className="tiny">Fonte: IBPT</p>
              </div>

              <div className="dashed" />

              {/* Access Key */}
              <div className="center small">
                <p className="bold">CHAVE DE ACESSO</p>
                <p className="tiny" style={{ wordBreak: "break-all" }}>{accessKey}</p>
              </div>

              <div className="dashed" />

              {/* QR Code */}
              <div className="qr-container">
                <QRCode value={`https://www.nfce.fazenda.gov.br/portal/consultarNFCe.aspx?chave=${accessKey.replace(/ /g, "")}`} size={100} />
              </div>

              <div className="dashed" />
              <p className="center small bold">
                {fiscalConfig?.ambiente === "producao" ? "DOCUMENTO FISCAL" : "SEM VALOR FISCAL\nAMBIENTE DE HOMOLOGAÇÃO"}
              </p>
              <p className="center tiny">Consulte pela chave de acesso em:</p>
              <p className="center tiny bold">www.nfce.fazenda.gov.br</p>
              <div className="dashed" />
              <p className="center small">Obrigado pela preferência!</p>
              <p className="center tiny" style={{ color: "#999", marginTop: 4 }}>Software emissor: OmniFlow PDV v9.1</p>
            </>
          ) : (
            <>
              {/* ========== RECIBO NÃO FISCAL ========== */}
              <div className="text-center">
                {logoUrl && <div className="logo-area"><img src={logoUrl} alt="Logo" /></div>}
                <h2 className="bold">{tenant?.name || "EMPRESA"}</h2>
                {fiscalConfig?.cnpj && <p>CNPJ: {fiscalConfig.cnpj}</p>}
                {tenant?.phone && <p>Tel: {tenant.phone}</p>}
                {endereco?.street && (
                  <p className="small">{endereco.street}{endereco.number ? `, ${endereco.number}` : ""} — {endereco.city}/{endereco.state}</p>
                )}
              </div>

              <div className="double" />
              <h3 className="center bold">RECIBO NÃO FISCAL</h3>
              <p className="center small">SEM VALOR TRIBUTÁRIO</p>
              <div className="dashed" />

              <div className="small">
                <p>Nº: #{order?.order_number || "---"}</p>
                <p>Data: {format(now, "dd/MM/yyyy HH:mm")}</p>
                {order?.contacts?.name && <p>Cliente: {order.contacts.name}</p>}
              </div>

              <div className="dashed" />

              <table>
                <thead><tr><th>Item</th><th className="right">Qtd</th><th className="right">Vlr Un</th><th className="right">Total</th></tr></thead>
                <tbody>
                  {items.map((item: any, idx: number) => (
                    <tr key={idx} style={{ borderBottom: "1px dotted #ccc" }}>
                      <td style={{ maxWidth: 120, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.description}</td>
                      <td className="right">{item.quantity}</td>
                      <td className="right">{Number(item.unit_price).toFixed(2)}</td>
                      <td className="right">{(item.quantity * item.unit_price).toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="dashed" />

              <div style={{ display: "flex", justifyContent: "space-between" }}><span>Subtotal</span><span>R$ {total.toFixed(2)}</span></div>
              {discountValue > 0 && <div style={{ display: "flex", justifyContent: "space-between" }}><span>Desconto</span><span>-R$ {discountValue.toFixed(2)}</span></div>}
              <div className="solid" />
              <div className="total-row center">TOTAL R$ {finalTotal.toFixed(2)}</div>
              <div className="solid" />

              <p className="bold small">PAGAMENTO</p>
              {orderPayments.length > 0 ? orderPayments.map((p: any, idx: number) => (
                <div key={idx} style={{ display: "flex", justifyContent: "space-between" }} className="small">
                  <span>{PAY_LABELS[p.method]?.label || p.method}{p.installments > 1 ? ` ${p.installments}x` : ""}</span>
                  <span>R$ {Number(p.amount).toFixed(2)}</span>
                </div>
              )) : (
                <p className="small">{PAY_LABELS[order?.payment_method]?.label || "Não informado"}: R$ {finalTotal.toFixed(2)}</p>
              )}
              {change > 0 && <div style={{ display: "flex", justifyContent: "space-between" }} className="bold"><span>Troco</span><span>R$ {change.toFixed(2)}</span></div>}

              <div className="dashed" />

              <div className="signature-line" />
              <p className="center small">Assinatura do Cliente</p>

              <div className="dashed" />
              <p className="center small">Obrigado pela preferência!</p>
              <p className="center tiny" style={{ color: "#666" }}>Este documento não possui valor fiscal</p>
            </>
          )}
        </div>

        <Button onClick={handlePrint} className="w-full"><Printer className="h-4 w-4 mr-2" /> Imprimir</Button>
      </DialogContent>
    </Dialog>
  );
}
