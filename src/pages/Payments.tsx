import { useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CreditCard, Package, History, Receipt, Send, Loader2, MessageSquare, CheckCircle, AlertCircle } from "lucide-react";
import { PaymentGatewayList } from "@/components/payments/PaymentGatewayList";
import { PlansList } from "@/components/plans/PlansList";
import { AppLayout } from "@/components/layout/AppLayout";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { useLanguage } from "@/hooks/useLanguage";

function InvoiceBilling() {
  const { t } = useLanguage();
  const [selectedTenant, setSelectedTenant] = useState("all");
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [customMessage, setCustomMessage] = useState(
    "Olá {nome}! 👋\n\nSua fatura no valor de R$ {valor} está {status}.\n\n📅 Vencimento: {vencimento}\n💳 Pague agora e mantenha seu acesso ativo.\n\nLink: {link}\n\nObrigado!"
  );

  const { data: tenants = [] } = useQuery({
    queryKey: ["tenants_billing"],
    queryFn: async () => {
      const { data } = await supabase.from("tenants").select("id, name").order("name");
      return data || [];
    },
  });

  const { data: invoices = [], isLoading } = useQuery({
    queryKey: ["invoices_billing", selectedTenant],
    queryFn: async () => {
      let query = supabase
        .from("invoices")
        .select("*, tenants(name, slug)")
        .in("status", ["pending", "overdue"])
        .order("due_date", { ascending: true });

      if (selectedTenant !== "all") {
        query = query.eq("tenant_id", selectedTenant);
      }

      const { data, error } = await query.limit(100);
      if (error) throw error;
      return data || [];
    },
  });

  const handleSendWhatsApp = async (invoice: any) => {
    setSendingId(invoice.id);
    try {
      // Find a WhatsApp channel for the tenant
      const { data: channels } = await supabase
        .from("channels")
        .select("id, type, config")
        .eq("tenant_id", invoice.tenant_id)
        .in("type", ["whatsapp", "waba", "evolution", "zapi", "twilio"])
        .eq("status", "active")
        .limit(1);

      if (!channels || channels.length === 0) {
        toast.error("Nenhum canal WhatsApp ativo encontrado para esta empresa");
        return;
      }

      // Get tenant owner contact info
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, full_name, phone")
        .eq("tenant_id", invoice.tenant_id)
        .limit(1);

      const profile = profiles?.[0];
      if (!profile?.phone) {
        toast.error("Nenhum telefone encontrado para o responsável desta empresa");
        return;
      }

      const tenantName = (invoice as any).tenants?.name || "Cliente";
      const message = customMessage
        .replace("{nome}", profile.full_name || tenantName)
        .replace("{valor}", Number(invoice.amount).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }))
        .replace("{status}", invoice.status === "overdue" ? "VENCIDA ⚠️" : "pendente")
        .replace("{vencimento}", new Date(invoice.due_date).toLocaleDateString("pt-BR"))
        .replace("{link}", `${window.location.origin}/manual-payment-proof?invoice=${invoice.id}`);

      // Try to send via the channel's edge function
      const channel = channels[0];
      let functionName = "send-waba-message";
      if (channel.type === "evolution") functionName = "send-evolution-message";
      else if (channel.type === "zapi") functionName = "send-zapi-message";
      else if (channel.type === "twilio") functionName = "send-twilio-message";

      const { error } = await supabase.functions.invoke(functionName, {
        body: {
          channel_id: channel.id,
          to: profile.phone,
          message: message,
          type: "text",
        },
      });

      if (error) throw error;

      toast.success(`Cobrança enviada via WhatsApp para ${profile.full_name || tenantName}`);
    } catch (err: any) {
      console.error("Error sending WhatsApp billing:", err);
      toast.error("Erro ao enviar cobrança: " + (err.message || "Erro desconhecido"));
    } finally {
      setSendingId(null);
    }
  };

  const getStatusBadge = (status: string) => {
    if (status === "overdue") return <Badge variant="destructive">Vencida</Badge>;
    return <Badge variant="outline" className="text-yellow-600 border-yellow-400">Pendente</Badge>;
  };

  return (
    <div className="space-y-6">
      {/* Message Template */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-green-600" />
            Modelo de Mensagem WhatsApp
          </CardTitle>
          <CardDescription>
            Personalize a mensagem de cobrança. Variáveis: {"{nome}"}, {"{valor}"}, {"{status}"}, {"{vencimento}"}, {"{link}"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Textarea
            value={customMessage}
            onChange={(e) => setCustomMessage(e.target.value)}
            rows={6}
            className="font-mono text-sm"
          />
        </CardContent>
      </Card>

      {/* Filters */}
      <div className="flex items-center gap-4">
        <Select value={selectedTenant} onValueChange={setSelectedTenant}>
          <SelectTrigger className="w-64">
            <SelectValue placeholder="Filtrar por empresa" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas as empresas</SelectItem>
            {tenants.map((t: any) => (
              <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Badge variant="secondary">{invoices.length} fatura(s) pendente(s)</Badge>
      </div>

      {/* Invoice List */}
      {isLoading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      ) : invoices.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <CheckCircle className="h-12 w-12 text-green-500 mx-auto mb-4" />
            <p className="text-muted-foreground">Nenhuma fatura pendente ou vencida!</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {invoices.map((inv: any) => (
            <Card key={inv.id} className="hover:shadow-sm transition-shadow">
              <CardContent className="p-4 flex items-center justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-medium text-sm truncate">{(inv as any).tenants?.name || "Empresa"}</span>
                    {getStatusBadge(inv.status)}
                  </div>
                  <div className="flex items-center gap-4 text-xs text-muted-foreground">
                    <span>Valor: <strong className="text-foreground">R$ {Number(inv.amount).toFixed(2)}</strong></span>
                    <span>Vencimento: {new Date(inv.due_date).toLocaleDateString("pt-BR")}</span>
                    {inv.description && <span className="truncate">{inv.description}</span>}
                  </div>
                </div>
                <Button
                  size="sm"
                  variant={inv.status === "overdue" ? "destructive" : "default"}
                  onClick={() => handleSendWhatsApp(inv)}
                  disabled={sendingId === inv.id}
                  className="flex-shrink-0"
                >
                  {sendingId === inv.id ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4 mr-2" />
                  )}
                  Cobrar via WhatsApp
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Payments() {
  const navigate = useNavigate();

  return (
    <AppLayout>
      <div className="p-4 md:p-8">
        <div className="mb-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl md:text-3xl font-bold mb-1">Pagamentos</h1>
            <p className="text-muted-foreground text-sm">Gerencie gateways, planos e cobranças</p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => navigate("/invoices")}>
              <Receipt className="h-4 w-4 mr-2" />
              Faturas
            </Button>
            <Button size="sm" onClick={() => navigate("/transactions")}>
              <History className="h-4 w-4 mr-2" />
              Histórico
            </Button>
          </div>
        </div>

        <Tabs defaultValue="gateways" className="space-y-6">
          <TabsList className="grid grid-cols-3 w-full max-w-lg">
            <TabsTrigger value="gateways" className="gap-2">
              <CreditCard className="h-4 w-4" />
              <span className="hidden sm:inline">Gateways</span>
            </TabsTrigger>
            <TabsTrigger value="plans" className="gap-2">
              <Package className="h-4 w-4" />
              <span className="hidden sm:inline">Planos</span>
            </TabsTrigger>
            <TabsTrigger value="billing" className="gap-2">
              <Send className="h-4 w-4" />
              <span className="hidden sm:inline">Cobranças</span>
            </TabsTrigger>
          </TabsList>

          <TabsContent value="gateways" className="space-y-4">
            <PaymentGatewayList />
          </TabsContent>

          <TabsContent value="plans" className="space-y-4">
            <PlansList />
          </TabsContent>

          <TabsContent value="billing" className="space-y-4">
            <InvoiceBilling />
          </TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
}
