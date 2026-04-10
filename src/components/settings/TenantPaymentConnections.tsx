import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTenantAccess } from "@/hooks/useTenantAccess";
import { Loader2, CreditCard, Plus, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const SUPPORTED_GATEWAYS = [
  { value: "asaas", label: "Asaas", description: "PIX, Boleto, Cartão" },
  { value: "mercadopago", label: "Mercado Pago", description: "PIX, Cartão, Boleto" },
  { value: "stripe", label: "Stripe", description: "Cartão, PIX" },
  { value: "paypal", label: "PayPal", description: "PayPal, Cartão" },
  { value: "banco_inter", label: "Banco Inter", description: "PIX, Boleto" },
  { value: "efi_bank", label: "EFI Bank", description: "PIX" },
  { value: "cakto", label: "Cakto", description: "PIX, Cartão, Boleto" },
  { value: "cryptomus", label: "Cryptomus", description: "Criptomoedas (USDT, BTC, ETH)" },
];

export function TenantPaymentConnections() {
  const { toast } = useToast();
  const { tenantId } = useTenantAccess();
  const queryClient = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedGateway, setSelectedGateway] = useState("");
  const [apiKey, setApiKey] = useState("");

  const { data: connections = [], isLoading } = useQuery({
    queryKey: ["tenant_payment_connections", tenantId],
    queryFn: async () => {
      if (!tenantId) return [];
      const { data, error } = await supabase.from("tenant_payment_connections").select("*").eq("tenant_id", tenantId).order("created_at");
      if (error) throw error;
      return data || [];
    },
    enabled: !!tenantId,
  });

  const addMutation = useMutation({
    mutationFn: async () => {
      if (!tenantId || !selectedGateway || !apiKey) throw new Error("Preencha todos os campos");
      const { error } = await supabase.from("tenant_payment_connections").upsert({
        tenant_id: tenantId,
        gateway_name: selectedGateway,
        api_key_encrypted: apiKey,
        is_active: true,
      }, { onConflict: "tenant_id,gateway_name" });
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "Gateway conectado", description: "Configuração salva com sucesso." });
      queryClient.invalidateQueries({ queryKey: ["tenant_payment_connections"] });
      setDialogOpen(false);
      setSelectedGateway("");
      setApiKey("");
    },
    onError: (err: any) => toast({ title: "Erro", description: err.message, variant: "destructive" }),
  });

  const toggleMutation = useMutation({
    mutationFn: async ({ id, is_active }: { id: string; is_active: boolean }) => {
      const { error } = await supabase.from("tenant_payment_connections").update({ is_active }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["tenant_payment_connections"] }),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("tenant_payment_connections").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "Removido", description: "Gateway removido com sucesso." });
      queryClient.invalidateQueries({ queryKey: ["tenant_payment_connections"] });
    },
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold flex items-center gap-2"><CreditCard className="h-5 w-5" /> Conexões de Pagamento (PDV)</h3>
          <p className="text-sm text-muted-foreground">Conecte seus gateways para receber pagamentos PIX diretamente na sua conta</p>
        </div>
        <Button onClick={() => setDialogOpen(true)} size="sm"><Plus className="h-4 w-4 mr-1" /> Conectar Gateway</Button>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div>
      ) : connections.length === 0 ? (
        <Card><CardContent className="p-8 text-center text-muted-foreground">Nenhum gateway conectado. Conecte um para receber pagamentos no PDV.</CardContent></Card>
      ) : (
        <div className="grid gap-3">
          {connections.map((conn: any) => {
            const gateway = SUPPORTED_GATEWAYS.find((g) => g.value === conn.gateway_name);
            return (
              <Card key={conn.id}>
                <CardContent className="p-4 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center"><CreditCard className="h-5 w-5 text-primary" /></div>
                    <div>
                      <p className="font-medium">{gateway?.label || conn.gateway_name}</p>
                      <p className="text-xs text-muted-foreground">{gateway?.description}</p>
                    </div>
                    <Badge variant={conn.is_active ? "default" : "secondary"}>{conn.is_active ? "Ativo" : "Inativo"}</Badge>
                  </div>
                  <div className="flex items-center gap-2">
                    <Switch checked={conn.is_active} onCheckedChange={(v) => toggleMutation.mutate({ id: conn.id, is_active: v })} />
                    <Button variant="ghost" size="icon" onClick={() => deleteMutation.mutate(conn.id)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Conectar Gateway de Pagamento</DialogTitle>
            <DialogDescription>Configure seu gateway para receber pagamentos PIX no PDV</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Gateway</Label>
              <Select value={selectedGateway} onValueChange={setSelectedGateway}>
                <SelectTrigger><SelectValue placeholder="Selecione o gateway..." /></SelectTrigger>
                <SelectContent>{SUPPORTED_GATEWAYS.map((g) => <SelectItem key={g.value} value={g.value}>{g.label} - {g.description}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>API Key / Token</Label>
              <Input type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="Cole sua chave de API aqui..." />
              <p className="text-xs text-muted-foreground">A chave será armazenada de forma criptografada</p>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancelar</Button>
              <Button onClick={() => addMutation.mutate()} disabled={addMutation.isPending || !selectedGateway || !apiKey}>
                {addMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Conectar
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
