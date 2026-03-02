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
}

export function ReceiptPrinter({ open, onOpenChange, order, items, tenant, fiscalConfig, type }: ReceiptPrinterProps) {
  const { t } = useLanguage();
  const printRef = useRef<HTMLDivElement>(null);

  const handlePrint = () => {
    const content = printRef.current;
    if (!content) return;
    const win = window.open("", "", "width=400,height=600");
    if (!win) return;
    win.document.write(`<html><head><title>${type === "cupom" ? "Cupom Fiscal" : "Recibo"}</title>
      <style>body{font-family:monospace;font-size:12px;margin:0;padding:10px;width:280px}
      .center{text-align:center}.line{border-top:1px dashed #000;margin:5px 0}
      .bold{font-weight:bold}.right{text-align:right}table{width:100%;border-collapse:collapse}
      td{padding:1px 0}h3{margin:5px 0}</style></head><body>`);
    win.document.write(content.innerHTML);
    win.document.write("</body></html>");
    win.document.close();
    win.print();
    win.close();
  };

  const total = items.reduce((s: number, i: any) => s + (i.quantity * i.unit_price), 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{type === "cupom" ? t("serviceOrders.printCupom") : t("serviceOrders.printReceipt")}</DialogTitle>
        </DialogHeader>
        <div ref={printRef} className="font-mono text-xs p-4 bg-white text-black border rounded-lg">
          <div className="text-center">
            {type === "cupom" && fiscalConfig?.cnpj ? (
              <>
                <p className="font-bold">{fiscalConfig.razao_social || tenant?.name || "EMPRESA"}</p>
                <p>{fiscalConfig.nome_fantasia || ""}</p>
                <p>CNPJ: {fiscalConfig.cnpj}</p>
                {fiscalConfig.inscricao_estadual && <p>IE: {fiscalConfig.inscricao_estadual}</p>}
                {fiscalConfig.endereco?.street && <p>{fiscalConfig.endereco.street}, {fiscalConfig.endereco.number} - {fiscalConfig.endereco.city}/{fiscalConfig.endereco.state}</p>}
                <div className="border-t border-dashed border-black my-2" />
                <p className="font-bold">CUPOM FISCAL ELETRÔNICO - SAT</p>
              </>
            ) : (
              <>
                <p className="font-bold text-sm">{tenant?.name || "EMPRESA"}</p>
                <p>{tenant?.cnpj_cpf ? `CNPJ: ${tenant.cnpj_cpf}` : ""}</p>
                <div className="border-t border-dashed border-black my-2" />
                <p className="font-bold">RECIBO NÃO FISCAL</p>
              </>
            )}
          </div>
          <div className="border-t border-dashed border-black my-2" />
          <p>OS #{order?.order_number || "---"} - {format(new Date(), "dd/MM/yyyy HH:mm")}</p>
          {order?.contacts?.name && <p>Cliente: {order.contacts.name}</p>}
          <div className="border-t border-dashed border-black my-2" />
          <table>
            <thead><tr><td className="font-bold">Item</td><td className="font-bold text-right">Qtd</td><td className="font-bold text-right">Vlr</td><td className="font-bold text-right">Total</td></tr></thead>
            <tbody>
              {items.map((item: any, idx: number) => (
                <tr key={idx}>
                  <td className="truncate max-w-[120px]">{item.description}</td>
                  <td className="text-right">{item.quantity}</td>
                  <td className="text-right">{Number(item.unit_price).toFixed(2)}</td>
                  <td className="text-right">{(item.quantity * item.unit_price).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="border-t border-dashed border-black my-2" />
          <p className="text-right font-bold text-sm">TOTAL: R$ {total.toFixed(2)}</p>
          <div className="border-t border-dashed border-black my-2" />
          {type === "cupom" && fiscalConfig?.cnpj && (
            <div className="text-center text-[10px]">
              <p>{fiscalConfig.ambiente === "producao" ? "DOCUMENTO FISCAL" : "SEM VALOR FISCAL - HOMOLOGAÇÃO"}</p>
              <p>Série: {fiscalConfig.serie_nfce || 1} | Nº: {fiscalConfig.numero_nfce || 1}</p>
            </div>
          )}
          <p className="text-center mt-2 text-[10px]">Obrigado pela preferência!</p>
        </div>
        <Button onClick={handlePrint} className="w-full"><Printer className="h-4 w-4 mr-2" /> Imprimir</Button>
      </DialogContent>
    </Dialog>
  );
}
