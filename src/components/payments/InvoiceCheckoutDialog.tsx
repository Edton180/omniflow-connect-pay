import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Loader2, Copy, ExternalLink, CheckCircle2, QrCode, FileText, CreditCard, Bitcoin, Upload } from "lucide-react";
import { toast } from "sonner";
import { db } from "@/lib/db";

type Gateway = { gateway_name: string; name: string; methods: string[]; config?: Record<string, string> };

type Checkout = {
  gateway: string;
  method: string;
  checkout_url?: string | null;
  qr_code?: string | null;
  qr_code_image?: string | null;
  boleto_url?: string | null;
  boleto_line?: string | null;
  expires_at?: string | null;
  pix_key?: string;
  pix_name?: string;
  payment_link?: string;
  instructions?: string;
};

const METHOD_LABEL: Record<string, { label: string; icon: typeof QrCode }> = {
  pix: { label: "Pix", icon: QrCode },
  boleto: { label: "Boleto", icon: FileText },
  card: { label: "Cartão de crédito", icon: CreditCard },
  checkout: { label: "Página de pagamento", icon: CreditCard },
  crypto: { label: "Criptomoedas", icon: Bitcoin },
  manual: { label: "Pix / transferência com comprovante", icon: Upload },
};

interface Props {
  invoiceId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPaid?: () => void;
}

/** Escolha do gateway e da forma de pagamento, Pix/boleto/link e confirmação automática. */
export function InvoiceCheckoutDialog({ invoiceId, open, onOpenChange, onPaid }: Props) {
  const navigate = useNavigate();
  const [gateways, setGateways] = useState<Gateway[]>([]);
  const [choice, setChoice] = useState("");
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [checkout, setCheckout] = useState<Checkout | null>(null);
  const [paid, setPaid] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!open) {
      window.clearInterval(timer.current);
      return;
    }
    setCheckout(null);
    setPaid(false);
    setLoading(true);
    db.functions.invoke("payment-gateways", { body: { action: "list", invoice_id: invoiceId } }).then(({ data, error }) => {
      setLoading(false);
      if (error) {
        toast.error(error.message);
        return;
      }
      const list: Gateway[] = data?.gateways || [];
      setGateways(list);
      const first = list[0];
      if (first) setChoice(`${first.gateway_name}:${first.methods[0]}`);
    });
  }, [open]);

  // Confirmação automática enquanto a janela estiver aberta
  useEffect(() => {
    window.clearInterval(timer.current);
    if (!open || !checkout || paid || checkout.gateway === "manual" || !invoiceId) return;
    timer.current = window.setInterval(async () => {
      const { data } = await db.functions.invoke("check-payment", { body: { invoiceId } });
      if (data?.paid) {
        window.clearInterval(timer.current);
        setPaid(true);
        toast.success("Pagamento confirmado!");
        onPaid?.();
      }
    }, 6000);
    return () => window.clearInterval(timer.current);
  }, [open, checkout, paid, invoiceId, onPaid]);

  const generate = async () => {
    if (!invoiceId || !choice) return;
    const [gateway, method] = choice.split(":");
    if (gateway === "manual") {
      const g = gateways.find((x) => x.gateway_name === "manual");
      setCheckout({ gateway, method, ...(g?.config || {}) });
      return;
    }
    setGenerating(true);
    const { data, error } = await db.functions.invoke("init-checkout", { body: { invoiceId, gateway, method } });
    setGenerating(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setCheckout(data);
    if (data.checkout_url && !data.qr_code && !data.boleto_url) {
      window.open(data.checkout_url, "_blank", "noopener");
    }
  };

  const copy = (text: string) => {
    navigator.clipboard.writeText(text);
    toast.success("Copiado!");
  };

  const options = gateways.flatMap((g) => g.methods.map((m) => ({ value: `${g.gateway_name}:${m}`, gateway: g.name, method: m })));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{paid ? "Pagamento confirmado" : "Pagar fatura"}</DialogTitle>
          <DialogDescription>
            {paid ? "Obrigado! Sua assinatura já foi renovada." : "Escolha como prefere pagar. Pix, boleto e cartão são confirmados automaticamente; o pagamento com comprovante é aprovado pela equipe."}
          </DialogDescription>
        </DialogHeader>

        {paid ? (
          <div className="flex flex-col items-center gap-4 py-6">
            <CheckCircle2 className="h-16 w-16 text-green-600" />
            <Button className="w-full" onClick={() => onOpenChange(false)}>Concluir</Button>
          </div>
        ) : loading ? (
          <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div>
        ) : !checkout ? (
          options.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4">Nenhuma forma de pagamento disponível no momento. Fale com o suporte.</p>
          ) : (
            <div className="space-y-4">
              <RadioGroup value={choice} onValueChange={setChoice} className="space-y-2">
                {options.map((o) => {
                  const M = METHOD_LABEL[o.method] || METHOD_LABEL.checkout;
                  return (
                    <Label key={o.value} htmlFor={o.value} className="flex items-center gap-3 rounded-lg border p-3 cursor-pointer hover:bg-muted/50 has-checked:border-primary">
                      <RadioGroupItem value={o.value} id={o.value} />
                      <M.icon className="h-4 w-4 text-muted-foreground" />
                      <span className="flex-1">{M.label}</span>
                      {gateways.length > 1 && <span className="text-xs text-muted-foreground">{o.gateway}</span>}
                    </Label>
                  );
                })}
              </RadioGroup>
              <Button className="w-full" onClick={generate} disabled={generating || !choice}>
                {generating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Continuar
              </Button>
            </div>
          )
        ) : checkout.gateway === "manual" ? (
          <div className="space-y-4">
            <div className="bg-muted p-4 rounded-lg space-y-3">
              <p className="text-sm whitespace-pre-line">{checkout.instructions || "Faça o pagamento e envie o comprovante."}</p>
              {checkout.pix_key && (
                <div className="space-y-1">
                  <p className="text-sm font-medium">Chave Pix</p>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 text-xs bg-background p-2 rounded border break-all">{checkout.pix_key}</code>
                    <Button size="icon" variant="ghost" onClick={() => copy(checkout.pix_key!)}><Copy className="h-4 w-4" /></Button>
                  </div>
                  {checkout.pix_name && <p className="text-xs text-muted-foreground">Titular: {checkout.pix_name}</p>}
                </div>
              )}
              {checkout.payment_link && (
                <Button variant="outline" className="w-full" onClick={() => window.open(checkout.payment_link, "_blank", "noopener")}>
                  Abrir link de pagamento <ExternalLink className="ml-2 h-4 w-4" />
                </Button>
              )}
            </div>
            <Button className="w-full" onClick={() => navigate(`/manual-payment-proof?invoice_id=${invoiceId}`)}>
              <Upload className="mr-2 h-4 w-4" /> Enviar comprovante
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            {checkout.qr_code && (
              <div className="text-center space-y-3">
                {checkout.qr_code_image && (
                  <img src={checkout.qr_code_image} alt="QR Code Pix" className="mx-auto w-56 h-56 border rounded-lg p-2 bg-white" />
                )}
                <p className="text-sm text-muted-foreground">Escaneie o QR Code ou copie o código Pix:</p>
                <div className="flex items-center gap-2">
                  <code className="text-xs bg-muted p-3 rounded block flex-1 break-all max-h-28 overflow-y-auto text-left">{checkout.qr_code}</code>
                  <Button size="icon" variant="outline" onClick={() => copy(checkout.qr_code!)} title="Copiar código Pix"><Copy className="h-4 w-4" /></Button>
                </div>
              </div>
            )}
            {checkout.boleto_line && (
              <div className="space-y-1">
                <p className="text-sm font-medium">Linha digitável</p>
                <div className="flex items-center gap-2">
                  <code className="text-xs bg-muted p-2 rounded flex-1 break-all">{checkout.boleto_line}</code>
                  <Button size="icon" variant="outline" onClick={() => copy(checkout.boleto_line!)}><Copy className="h-4 w-4" /></Button>
                </div>
              </div>
            )}
            {checkout.boleto_url && (
              <Button variant="outline" className="w-full" onClick={() => window.open(checkout.boleto_url!, "_blank", "noopener")}>
                <FileText className="mr-2 h-4 w-4" /> Abrir boleto
              </Button>
            )}
            {checkout.checkout_url && !checkout.qr_code && !checkout.boleto_url && (
              <Button className="w-full" onClick={() => window.open(checkout.checkout_url!, "_blank", "noopener")}>
                Ir para a página de pagamento <ExternalLink className="ml-2 h-4 w-4" />
              </Button>
            )}
            <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Aguardando a confirmação do pagamento...
            </div>
            <Button variant="ghost" className="w-full" onClick={() => setCheckout(null)}>Escolher outra forma</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
