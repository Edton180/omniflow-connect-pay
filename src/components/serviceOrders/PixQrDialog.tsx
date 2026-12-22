/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * QR Code do Pix do caixa (chave da empresa em Configurações do caixa). Com valor: o cliente aponta a câmera
 * e só confirma; o operador confere o Pix no celular da loja. Sem valor: o QR fixo, impresso no balcão.
 * Ver docs/pdv/caixa-rapido.md.
 */
import { useRef } from "react";
import QRCode from "react-qr-code";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { pixCode } from "@/lib/pixCode";
import { Copy, Printer } from "lucide-react";

export interface PixSettings { pix_key?: string; pix_name?: string; pix_city?: string }

export const pixReady = (s?: PixSettings | null) => !!(s?.pix_key && s.pix_name && s.pix_city);

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  settings: PixSettings | null | undefined;
  /** Sem valor = QR fixo. */
  amount?: number;
  txid?: string;
}

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function PixQrDialog({ open, onOpenChange, settings, amount, txid }: Props) {
  const { toast } = useToast();
  const qrRef = useRef<HTMLDivElement>(null);
  if (!pixReady(settings)) return null;
  const code = pixCode({ key: settings!.pix_key!, name: settings!.pix_name!, city: settings!.pix_city!, amount, txid });

  const print = () => {
    const svg = qrRef.current?.innerHTML || "";
    const w = window.open("", "_blank", "width=420,height=600");
    if (!w) return;
    const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
    w.document.write(`<!doctype html><html><head><title>Pix</title><style>body{font-family:sans-serif;text-align:center;padding:24px}svg{width:260px;height:260px}h1{font-size:28px;margin:8px 0}p{margin:4px 0}</style></head><body>
      <h1>Pague com Pix</h1>${amount ? `<p style="font-size:22px"><b>${esc(brl(amount))}</b></p>` : "<p>Aponte a câmera do banco e digite o valor</p>"}
      ${svg}<p><b>${esc(settings!.pix_name!)}</b></p><p>Chave: ${esc(settings!.pix_key!)}</p>
      <script>window.onload=function(){window.print()}</script></body></html>`);
    w.document.close();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{amount ? `Pix de ${brl(amount)}` : "QR Code fixo do balcão"}</DialogTitle>
          <DialogDescription>
            {amount ? "Peça para o cliente ler o QR Code. Confira o Pix no celular da loja antes de finalizar." : "Imprima e deixe no balcão. O cliente lê o QR, digita o valor e mostra o comprovante."}
          </DialogDescription>
        </DialogHeader>
        <div ref={qrRef} className="mx-auto rounded-lg bg-white p-3" data-testid="pix-qr"><QRCode value={code} size={220} /></div>
        <p className="text-center text-sm"><b>{settings!.pix_name}</b> · chave {settings!.pix_key}</p>
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={() => { navigator.clipboard?.writeText(code); toast({ title: "Pix copia e cola copiado" }); }}>
            <Copy className="mr-2 h-4 w-4" /> Copia e cola
          </Button>
          <Button variant="outline" className="flex-1" onClick={print}><Printer className="mr-2 h-4 w-4" /> Imprimir</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
