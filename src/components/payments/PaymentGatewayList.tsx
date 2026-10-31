import { useState, useEffect } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { PaymentGatewayCard } from "./PaymentGatewayCard";
import { PaymentGatewayDialog } from "./PaymentGatewayDialog";
import { useToast } from "@/hooks/use-toast";
import { db } from "@/lib/db";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Info } from "lucide-react";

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
