import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { db } from "@/lib/db";
import { useToast } from "@/hooks/use-toast";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTenantAccess } from "@/hooks/useTenantAccess";
import { Loader2, CreditCard, Plus, Trash2, Settings2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { PaymentGatewayDialog } from "@/components/payments/PaymentGatewayDialog";

type TenantGateway = {
  gateway_name: string;
  name: string;
  is_active: boolean;
  methods: string[];
  webhook_url: string;
};

type Supported = { gateway_name: string; name: string; methods: string[] };

const METHODS: Record<string, string> = { pix: "Pix", boleto: "Boleto", card: "Cartão", crypto: "Cripto" };

const methodList = (methods: string[] = []) => methods.map((m) => METHODS[m] || m).join(", ");

/**
 * Gateways de pagamento da própria empresa: é com eles que ela cobra os seus
 * clientes (Contas a Receber › Cobrar). As credenciais só passam pela função
 * customer-charges, que as guarda cifradas — a tela nunca as recebe de volta.
 */
export function TenantPaymentConnections() {
  const { toast } = useToast();
  const { tenantId } = useTenantAccess();
  const queryClient = useQueryClient();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["customer-charges-gateways", tenantId],
    queryFn: async () => {
      const { data, error } = await db.functions.invoke("customer-charges", { body: { action: "gateways" } });
      if (error) throw error;
      return data as { gateways: TenantGateway[]; supported: Supported[] };
    },
    enabled: !!tenantId,
  });

  const gateways = data?.gateways ?? [];
  const supported = data?.supported ?? [];
  const reload = () => queryClient.invalidateQueries({ queryKey: ["customer-charges-gateways"] });

  const toggleMutation = useMutation({
    mutationFn: async ({ gateway, is_active }: { gateway: string; is_active: boolean }) => {
      const { error } = await db.functions.invoke("customer-charges", {
        body: { action: "gateway-save", gateway, credentials: {}, is_active },
      });
      if (error) throw error;
    },
    onSuccess: reload,
    onError: (err: any) => toast({ title: "Erro", description: err.message, variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: async (gateway: string) => {
      const { error } = await db.functions.invoke("customer-charges", { body: { action: "gateway-delete", gateway } });
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "Removido", description: "Gateway removido da sua empresa." });
      reload();
    },
    onError: (err: any) => toast({ title: "Erro", description: err.message, variant: "destructive" }),
  });

  const faltando = supported.filter((s) => !gateways.some((g) => g.gateway_name === s.gateway_name));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold flex items-center gap-2"><CreditCard className="h-5 w-5" /> Gateways de pagamento da empresa</h3>
          <p className="text-sm text-muted-foreground">
            Com eles você cobra os seus clientes (Pix, boleto, cartão ou link) no PDV e nas contas a receber. O dinheiro cai direto na conta da sua empresa.
          </p>
        </div>
        <Button onClick={() => setPickerOpen(true)} size="sm" disabled={faltando.length === 0}>
          <Plus className="h-4 w-4 mr-1" /> Conectar gateway
        </Button>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div>
      ) : gateways.length === 0 ? (
        <Card><CardContent className="p-8 text-center text-muted-foreground">Nenhum gateway conectado. Conecte um para cobrar os seus clientes.</CardContent></Card>
      ) : (
        <div className="grid gap-3">
          {gateways.map((g) => (
            <Card key={g.gateway_name}>
              <CardContent className="p-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0"><CreditCard className="h-5 w-5 text-primary" /></div>
                  <div className="min-w-0">
                    <p className="font-medium truncate">{g.name}</p>
                    <p className="text-xs text-muted-foreground truncate">{methodList(g.methods)}</p>
                  </div>
                  <Badge variant={g.is_active ? "default" : "secondary"}>{g.is_active ? "Ativo" : "Inativo"}</Badge>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Switch checked={g.is_active} onCheckedChange={(v) => toggleMutation.mutate({ gateway: g.gateway_name, is_active: v })} />
                  <Button variant="ghost" size="icon" title="Credenciais" onClick={() => setEditing({ id: g.gateway_name, name: g.name })}>
                    <Settings2 className="h-4 w-4" />
                  </Button>
                  <Button variant="ghost" size="icon" title="Remover" onClick={() => deleteMutation.mutate(g.gateway_name)}>
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={pickerOpen} onOpenChange={setPickerOpen}>
        <DialogContent className="max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Conectar gateway de pagamento</DialogTitle>
            <DialogDescription>Escolha o gateway em que a sua empresa já tem conta. As credenciais ficam cifradas no servidor.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            {faltando.map((s) => (
              <Button
                key={s.gateway_name}
                variant="outline"
                className="justify-between h-auto py-3"
                onClick={() => {
                  setPickerOpen(false);
                  setEditing({ id: s.gateway_name, name: s.name });
                }}
              >
                <span className="font-medium">{s.name}</span>
                <span className="text-xs text-muted-foreground">{methodList(s.methods)}</span>
              </Button>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      <PaymentGatewayDialog
        open={!!editing}
        onOpenChange={(open) => !open && setEditing(null)}
        gateway={editing}
        scope="tenant"
        onSave={reload}
      />
    </div>
  );
}
