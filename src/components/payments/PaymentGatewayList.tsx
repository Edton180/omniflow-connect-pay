import { useState, useEffect } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { PaymentGatewayCard } from "./PaymentGatewayCard";
import { PaymentGatewayDialog } from "./PaymentGatewayDialog";
import { useToast } from "@/hooks/use-toast";
import { db } from "@/lib/db";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Info } from "lucide-react";

/**
 * Qual gateway atende cada marca de maquininha, para quem usa o PDV com TEF e
 * quer cobrar pela mesma marca. Onde a marca não publica API de cobrança
 * on-line, está dito aqui em vez de parecer que falta configurar.
 * Ver docs/pagamentos/gateways-e-maquininhas.md.
 */
const MAQUININHAS: Array<{ brand: string; via: string }> = [
  { brand: "Mercado Pago", via: "Gateway Mercado Pago (Pix direto e Checkout Pro)" },
  { brand: "PagBank (PagSeguro)", via: "Gateway PagBank (Pix, boleto e cartão)" },
  { brand: "Stone e Ton", via: "Gateway Pagar.me, que é a plataforma on-line do grupo Stone" },
  { brand: "SumUp", via: "Gateway SumUp (página de pagamento hospedada)" },
  { brand: "Cielo", via: "Sem gateway: a API on-line da Cielo exige receber o número do cartão no próprio servidor, o que este sistema não faz" },
  { brand: "Rede, Getnet, InfinitePay, Bin, SafraPay", via: "Sem API pública de cobrança on-line documentada; use um dos gateways acima para cobrar" },
  { brand: "Azulzinha, Sicredi, Sipag, Vero", via: "Sem API de cobrança on-line; essas marcas atendem só a maquininha presencial" },
];

export const PaymentGatewayList = () => {
  const { toast } = useToast();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedGateway, setSelectedGateway] = useState<any>(null);
  const [connectedGateways, setConnectedGateways] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);

  const baseGateways = [
    { id: "asaas", name: "Asaas", description: "Pix, boleto e cartão" },
    { id: "mercadopago", name: "Mercado Pago", description: "Pix direto e cartão/boleto pelo Checkout Pro" },
    { id: "stripe", name: "Stripe", description: "Cartão de crédito (Stripe Checkout)" },
    { id: "paypal", name: "PayPal", description: "Conta PayPal e cartão" },
    { id: "pagbank", name: "PagBank", description: "Pix, boleto e cartão" },
    { id: "pagarme", name: "Pagar.me", description: "Pix, boleto e link de pagamento" },
    { id: "efi", name: "Efí", description: "Pix com QR Code dinâmico" },
    { id: "openpix", name: "Woovi / OpenPix", description: "Pix com QR Code" },
    { id: "cryptomus", name: "Cryptomus", description: "Criptomoedas (USDT, BTC, ETH e outras)" },
    { id: "sumup", name: "SumUp", description: "Página de pagamento da SumUp (cartão, Pix ou boleto conforme a conta)" },
    { id: "cakto", name: "Cakto", description: "Link de checkout do produto na Cakto" },
    { id: "manual", name: "Pagamento manual", description: "Chave Pix ou link próprio, com envio de comprovante" },
  ];

  const gateways = baseGateways.map(gateway => ({
    ...gateway,
    connected: connectedGateways.has(gateway.id)
  }));

  useEffect(() => {
    loadGateways();
  }, []);

  const loadGateways = async () => {
    try {
      const { data, error } = await db.functions.invoke("payment-gateways", { body: { action: "list" } });
      if (error) throw error;
      setConnectedGateways(new Set((data?.gateways || []).map((g: { gateway_name: string }) => g.gateway_name)));
    } catch (error: any) {
      toast({ title: "Erro ao carregar gateways", description: error.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const handleConfigure = (gateway: any) => {
    setSelectedGateway(gateway);
    setDialogOpen(true);
  };

  const handleDisconnect = async (gateway: any) => {
    const { error } = await db.functions.invoke("payment-gateways", { body: { action: "delete", gateway: gateway.id } });
    if (error) {
      toast({ title: "Erro ao desconectar", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Gateway desconectado", description: `${gateway.name} foi desconectado.` });
    loadGateways();
  };

  const handleSave = () => {
    loadGateways();
  };

  return (
    <div className="space-y-6">
      <Alert>
        <Info className="h-4 w-4" />
        <AlertDescription>
          Os gateways ativos aparecem para as empresas na hora de pagar as faturas.
          A baixa é automática: o sistema confirma cada pagamento direto no gateway.
        </AlertDescription>
      </Alert>

      <div className="grid gap-6 md:grid-cols-2">
        {gateways.map((gateway) => (
          <PaymentGatewayCard
            key={gateway.id}
            gateway={gateway}
            onConfigure={() => handleConfigure(gateway)}
            onDisconnect={() => handleDisconnect(gateway)}
            loading={loading}
          />
        ))}
        
      </div>

      <Card>
        <CardContent className="pt-6 space-y-2">
          <p className="text-sm font-semibold">Marcas de maquininha e os gateways</p>
          <p className="text-xs text-muted-foreground">
            As maquininhas do PDV cobram no balcão. Para cobrar à distância (fatura, Pix, link), a marca precisa de
            API de cobrança on-line, e não todas têm.
          </p>
          <div className="divide-y text-sm">
            {MAQUININHAS.map((m) => (
              <div key={m.brand} className="py-2 grid gap-1 md:grid-cols-[14rem_1fr]">
                <span className="font-medium">{m.brand}</span>
                <span className="text-muted-foreground">{m.via}</span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {selectedGateway && (
        <PaymentGatewayDialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          gateway={selectedGateway}
          onSave={handleSave}
        />
      )}
    </div>
  );
};
