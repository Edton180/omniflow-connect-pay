import { useState, useMemo } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Send, Loader2, MessageSquare, CheckCircle, AlertCircle,
  Search, Clock, CheckCheck, XCircle, RefreshCw, DollarSign,
  Users, FileText, Zap
} from "lucide-react";

const DEFAULT_TEMPLATE =
  "Olá {nome}! 👋\n\nSua fatura no valor de {valor} está {status}.\n\n📅 Vencimento: {vencimento}\n💳 Pague agora e mantenha seu acesso ativo.\n\nLink: {link}\n\nObrigado!";

export function InvoiceBilling() {
  const [selectedTenant, setSelectedTenant] = useState("all");
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [bulkSending, setBulkSending] = useState(false);
  const [customMessage, setCustomMessage] = useState(DEFAULT_TEMPLATE);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const { data: tenants = [] } = useQuery({
    queryKey: ["tenants_billing"],
    queryFn: async () => {
      const { data } = await supabase.from("tenants").select("id, name").order("name");
      return data || [];
    },
  });

  const { data: invoices = [], isLoading, refetch } = useQuery({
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

      const { data, error } = await query.limit(200);
      if (error) throw error;
      return data || [];
    },
  });

  // Filtered invoices
  const filteredInvoices = useMemo(() => {
    let result = invoices;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter((inv: any) =>
        (inv.tenants?.name || "").toLowerCase().includes(q) ||
        inv.description?.toLowerCase().includes(q)
      );
    }
    if (statusFilter !== "all") {
      result = result.filter((inv: any) => inv.status === statusFilter);
    }
    return result;
  }, [invoices, searchQuery, statusFilter]);

  // Summary stats
  const stats = useMemo(() => {
    const pending = invoices.filter((i: any) => i.status === "pending");
    const overdue = invoices.filter((i: any) => i.status === "overdue");
    const totalPending = pending.reduce((s: number, i: any) => s + Number(i.amount), 0);
    const totalOverdue = overdue.reduce((s: number, i: any) => s + Number(i.amount), 0);
    return {
      pendingCount: pending.length,
      overdueCount: overdue.length,
      totalPending,
      totalOverdue,
      total: totalPending + totalOverdue,
    };
  }, [invoices]);

  const sendWhatsApp = async (invoice: any) => {
    setSendingId(invoice.id);
    try {
      const { data: channels } = await supabase
        .from("channels")
        .select("id, type, config")
        .eq("tenant_id", invoice.tenant_id)
        .in("type", ["whatsapp", "waba", "evolution", "zapi", "twilio"])
        .eq("status", "active")
        .limit(1);

      if (!channels || channels.length === 0) {
        toast.error("Nenhum canal WhatsApp ativo encontrado para esta empresa");
        return false;
      }

      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, full_name, phone")
        .eq("tenant_id", invoice.tenant_id)
        .limit(1);

      const profile = profiles?.[0];
      if (!profile?.phone) {
        toast.error(`Nenhum telefone encontrado para ${invoice.tenants?.name || "esta empresa"}`);
        return false;
      }

      const tenantName = invoice.tenants?.name || "Cliente";
      const message = customMessage
        .replace(/{nome}/g, profile.full_name || tenantName)
        .replace(/{valor}/g, Number(invoice.amount).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }))
        .replace(/{status}/g, invoice.status === "overdue" ? "VENCIDA ⚠️" : "pendente")
        .replace(/{vencimento}/g, new Date(invoice.due_date).toLocaleDateString("pt-BR"))
        .replace(/{link}/g, `${window.location.origin}/manual-payment-proof?invoice=${invoice.id}`);

      const channel = channels[0];
      let functionName = "send-waba-message";
      if (channel.type === "evolution") functionName = "send-evolution-message";
      else if (channel.type === "zapi") functionName = "send-zapi-message";
      else if (channel.type === "twilio") functionName = "send-twilio-message";

      const { error } = await supabase.functions.invoke(functionName, {
        body: { channel_id: channel.id, to: profile.phone, message, type: "text" },
      });

      if (error) throw error;
      toast.success(`Cobrança enviada para ${profile.full_name || tenantName}`);
      return true;
    } catch (err: any) {
      console.error("Error sending WhatsApp billing:", err);
      toast.error("Erro ao enviar: " + (err.message || "Erro desconhecido"));
      return false;
    } finally {
      setSendingId(null);
    }
  };

  const handleBulkSend = async () => {
    if (!confirm(`Enviar cobrança para ${filteredInvoices.length} fatura(s) via WhatsApp?`)) return;
    setBulkSending(true);
    let sent = 0;
    let failed = 0;

    for (const inv of filteredInvoices) {
      const ok = await sendWhatsApp(inv);
      if (ok) sent++;
      else failed++;
      // Small delay between sends
      await new Promise((r) => setTimeout(r, 1500));
    }

    setBulkSending(false);
    toast.success(`Envio concluído: ${sent} enviada(s), ${failed} falha(s)`);
  };

  const getStatusBadge = (status: string) => {
    if (status === "overdue")
      return <Badge variant="destructive" className="text-[10px]">Vencida</Badge>;
    return <Badge variant="outline" className="text-yellow-600 border-yellow-400 text-[10px]">Pendente</Badge>;
  };

  const getDaysOverdue = (dueDate: string) => {
    const diff = Math.floor((Date.now() - new Date(dueDate).getTime()) / 86400000);
    return diff > 0 ? diff : 0;
  };

  return (
    <div className="space-y-6">
      {/* Summary Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="p-2 rounded-lg bg-yellow-100 dark:bg-yellow-900/30">
              <Clock className="h-5 w-5 text-yellow-600" />
            </div>
            <div>
              <div className="text-lg font-bold">{stats.pendingCount}</div>
              <div className="text-[10px] text-muted-foreground">Pendentes</div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="p-2 rounded-lg bg-red-100 dark:bg-red-900/30">
              <AlertCircle className="h-5 w-5 text-red-600" />
            </div>
            <div>
              <div className="text-lg font-bold text-red-600">{stats.overdueCount}</div>
              <div className="text-[10px] text-muted-foreground">Vencidas</div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="p-2 rounded-lg bg-blue-100 dark:bg-blue-900/30">
              <DollarSign className="h-5 w-5 text-blue-600" />
            </div>
            <div>
              <div className="text-lg font-bold">
                R$ {stats.totalPending.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
              </div>
              <div className="text-[10px] text-muted-foreground">Total Pendente</div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="p-2 rounded-lg bg-red-100 dark:bg-red-900/30">
              <DollarSign className="h-5 w-5 text-red-600" />
            </div>
            <div>
              <div className="text-lg font-bold text-red-600">
                R$ {stats.totalOverdue.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
              </div>
              <div className="text-[10px] text-muted-foreground">Total Vencido</div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Message Template */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-green-600" />
            Modelo de Mensagem WhatsApp
          </CardTitle>
          <CardDescription className="text-xs">
            Variáveis disponíveis: <code className="bg-muted px-1 rounded">{"{nome}"}</code>{" "}
            <code className="bg-muted px-1 rounded">{"{valor}"}</code>{" "}
            <code className="bg-muted px-1 rounded">{"{status}"}</code>{" "}
            <code className="bg-muted px-1 rounded">{"{vencimento}"}</code>{" "}
            <code className="bg-muted px-1 rounded">{"{link}"}</code>
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-0">
          <Textarea
            value={customMessage}
            onChange={(e) => setCustomMessage(e.target.value)}
            rows={5}
            className="font-mono text-xs"
          />
          <div className="flex justify-between items-center mt-2">
            <Button variant="ghost" size="sm" className="text-xs" onClick={() => setCustomMessage(DEFAULT_TEMPLATE)}>
              <RefreshCw className="h-3 w-3 mr-1" /> Restaurar padrão
            </Button>
            <span className="text-[10px] text-muted-foreground">
              {customMessage.length} caracteres
            </span>
          </div>
        </CardContent>
      </Card>

      {/* Filters & Actions */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar empresa..."
            className="pl-9"
          />
        </div>
        <Select value={selectedTenant} onValueChange={setSelectedTenant}>
          <SelectTrigger className="w-52">
            <SelectValue placeholder="Filtrar por empresa" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas as empresas</SelectItem>
            {tenants.map((t: any) => (
              <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-40">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos</SelectItem>
            <SelectItem value="pending">Pendentes</SelectItem>
            <SelectItem value="overdue">Vencidas</SelectItem>
          </SelectContent>
        </Select>
        <div className="flex items-center gap-2 ml-auto">
          <Badge variant="secondary" className="text-xs">
            {filteredInvoices.length} fatura(s)
          </Badge>
          {filteredInvoices.length > 0 && (
            <Button
              size="sm"
              variant="default"
              onClick={handleBulkSend}
              disabled={bulkSending}
              className="bg-green-600 hover:bg-green-700"
            >
              {bulkSending ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Zap className="h-4 w-4 mr-2" />
              )}
              Cobrar Todas
            </Button>
          )}
        </div>
      </div>

      {/* Invoice List */}
      {isLoading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      ) : filteredInvoices.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <CheckCircle className="h-12 w-12 text-green-500 mx-auto mb-4" />
            <p className="text-muted-foreground font-medium">Nenhuma fatura pendente ou vencida!</p>
            <p className="text-xs text-muted-foreground mt-1">Todas as cobranças estão em dia</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {filteredInvoices.map((inv: any) => {
            const daysOverdue = getDaysOverdue(inv.due_date);
            return (
              <Card key={inv.id} className="hover:shadow-sm transition-shadow">
                <CardContent className="p-4 flex items-center justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-medium text-sm truncate">
                        {inv.tenants?.name || "Empresa"}
                      </span>
                      {getStatusBadge(inv.status)}
                      {inv.status === "overdue" && daysOverdue > 0 && (
                        <span className="text-[10px] text-red-500 font-medium">
                          {daysOverdue}d atraso
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
                      <span>
                        Valor: <strong className="text-foreground">
                          R$ {Number(inv.amount).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                        </strong>
                      </span>
                      <span>
                        Vencimento: {new Date(inv.due_date).toLocaleDateString("pt-BR")}
                      </span>
                      {inv.description && (
                        <span className="truncate max-w-[200px]">{inv.description}</span>
                      )}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant={inv.status === "overdue" ? "destructive" : "default"}
                    onClick={() => sendWhatsApp(inv)}
                    disabled={sendingId === inv.id || bulkSending}
                    className="flex-shrink-0"
                  >
                    {sendingId === inv.id ? (
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4 mr-2" />
                    )}
                    Cobrar
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
