import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { 
  Building2, Users, Ticket, MessageSquare, CreditCard, TrendingUp, 
  DollarSign, FileText, BarChart3, Key, Globe, Palette, Layers, Bot,
  Activity, Zap, CheckCircle, XCircle, RefreshCw, Send, Cpu,
  Database, HardDrive, Shield, Star, Archive, Webhook, Radio,
  Blocks, Clock, ArrowUpRight, ArrowDownRight, Package, ClipboardList
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { AppLayout } from "@/components/layout/AppLayout";
import { ServerInfoPanel } from "./ServerInfoPanel";
import { useToast } from "@/hooks/use-toast";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const SuperAdminDashboard = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [stats, setStats] = useState({
    totalTenants: 0, totalUsers: 1, activeTickets: 0, todayMessages: 0,
    totalRevenue: 0, pendingInvoices: 0, totalChannels: 0, activeChannels: 0,
    weekMessages: 0, resolvedTickets: 0, totalContacts: 0, totalLeads: 0,
    totalProducts: 0, totalServiceOrders: 0, activeTenants: 0,
  });

  const [healthStatus, setHealthStatus] = useState({
    database: 'checking' as 'ok' | 'error' | 'checking',
    edgeFunctions: 'checking' as 'ok' | 'error' | 'checking',
    storage: 'checking' as 'ok' | 'error' | 'checking',
  });

  useEffect(() => { fetchStats(); checkHealth(); }, []);

  const fetchStats = async () => {
    try {
      setLoading(true);
      const [
        tenantsResult, usersResult, ticketsResult, messagesResult,
        paymentsResult, invoicesResult, channelsResult, weekMessagesResult,
        resolvedResult, contactsResult, leadsResult, productsResult,
        serviceOrdersResult, activeTenantsResult,
      ] = await Promise.all([
        supabase.from('tenants').select('*', { count: 'exact', head: true }),
        supabase.from('profiles').select('*', { count: 'exact', head: true }),
        supabase.from('tickets').select('*', { count: 'exact', head: true }).eq('status', 'open'),
        supabase.from('messages').select('*', { count: 'exact', head: true })
          .gte('created_at', new Date(new Date().setHours(0,0,0,0)).toISOString()),
        supabase.from('payments').select('amount').eq('status', 'completed'),
        supabase.from('invoices').select('*', { count: 'exact', head: true }).eq('status', 'pending'),
        supabase.from('channels').select('*', { count: 'exact', head: true }),
        supabase.from('messages').select('*', { count: 'exact', head: true })
          .gte('created_at', new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()),
        supabase.from('tickets').select('*', { count: 'exact', head: true }).eq('status', 'closed'),
        supabase.from('contacts').select('*', { count: 'exact', head: true }),
        supabase.from('crm_leads').select('*', { count: 'exact', head: true }),
        supabase.from('products').select('*', { count: 'exact', head: true }),
        supabase.from('service_orders').select('*', { count: 'exact', head: true }),
        supabase.from('tenants').select('*', { count: 'exact', head: true }).eq('is_active', true),
      ]);

      const activeChannelsResult = await supabase
        .from('channels').select('*', { count: 'exact', head: true }).eq('status', 'active');

      const totalRevenue = paymentsResult.data?.reduce((sum, p) => sum + Number(p.amount), 0) || 0;

      setStats({
        totalTenants: tenantsResult.count || 0,
        totalUsers: usersResult.count || 0,
        activeTickets: ticketsResult.count || 0,
        todayMessages: messagesResult.count || 0,
        totalRevenue,
        pendingInvoices: invoicesResult.count || 0,
        totalChannels: channelsResult.count || 0,
        activeChannels: activeChannelsResult.count || 0,
        weekMessages: weekMessagesResult.count || 0,
        resolvedTickets: resolvedResult.count || 0,
        totalContacts: contactsResult.count || 0,
        totalLeads: leadsResult.count || 0,
        totalProducts: productsResult.count || 0,
        totalServiceOrders: serviceOrdersResult.count || 0,
        activeTenants: activeTenantsResult.count || 0,
      });
    } catch (error) {
      console.error('Error fetching stats:', error);
    } finally {
      setLoading(false);
    }
  };

  const checkHealth = async () => {
    try {
      const { error } = await supabase.from('tenants').select('id').limit(1);
      setHealthStatus(prev => ({ ...prev, database: error ? 'error' : 'ok' }));
    } catch { setHealthStatus(prev => ({ ...prev, database: 'error' })); }

    try {
      const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/test-gateway`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}` },
        body: JSON.stringify({ test: true })
      });
      setHealthStatus(prev => ({ ...prev, edgeFunctions: response.ok ? 'ok' : 'error' }));
    } catch { setHealthStatus(prev => ({ ...prev, edgeFunctions: 'error' })); }

    try {
      const { error } = await supabase.storage.listBuckets();
      setHealthStatus(prev => ({ ...prev, storage: error ? 'error' : 'ok' }));
    } catch { setHealthStatus(prev => ({ ...prev, storage: 'error' })); }
  };

  const refreshData = async () => {
    setRefreshing(true);
    await fetchStats();
    await checkHealth();
    setRefreshing(false);
    toast({ title: "Dados atualizados" });
  };

  const getHealthIcon = (status: 'ok' | 'error' | 'checking') => {
    if (status === 'checking') return <RefreshCw className="h-4 w-4 animate-spin text-muted-foreground" />;
    if (status === 'ok') return <CheckCircle className="h-4 w-4 text-green-500" />;
    return <XCircle className="h-4 w-4 text-red-500" />;
  };

  const ticketResolutionRate = stats.resolvedTickets + stats.activeTickets > 0
    ? Math.round((stats.resolvedTickets / (stats.resolvedTickets + stats.activeTickets)) * 100) : 0;

  const tenantActivityRate = stats.totalTenants > 0
    ? Math.round((stats.activeTenants / stats.totalTenants) * 100) : 0;

  return (
    <AppLayout>
      <div className="p-4 md:p-8 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl md:text-3xl font-bold mb-1">Painel Super Admin</h2>
            <p className="text-muted-foreground text-sm flex items-center gap-2">
              <Clock className="h-3.5 w-3.5" />
              Última atualização: {new Date().toLocaleTimeString('pt-BR')}
            </p>
          </div>
          <Button onClick={refreshData} disabled={refreshing} variant="outline" size="sm">
            <RefreshCw className={`mr-2 h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            Atualizar
          </Button>
        </div>

        {/* Health Status Bar */}
        <div className="flex flex-wrap gap-3">
          <div className="flex items-center gap-2 px-3 py-1.5 bg-card rounded-lg border text-sm">
            {getHealthIcon(healthStatus.database)}
            <Database className="h-3.5 w-3.5 text-muted-foreground" />
            <span>Banco de Dados</span>
          </div>
          <div className="flex items-center gap-2 px-3 py-1.5 bg-card rounded-lg border text-sm">
            {getHealthIcon(healthStatus.edgeFunctions)}
            <Zap className="h-3.5 w-3.5 text-muted-foreground" />
            <span>Edge Functions</span>
          </div>
          <div className="flex items-center gap-2 px-3 py-1.5 bg-card rounded-lg border text-sm">
            {getHealthIcon(healthStatus.storage)}
            <HardDrive className="h-3.5 w-3.5 text-muted-foreground" />
            <span>Storage</span>
          </div>
          <Badge variant="outline" className="flex items-center gap-2 px-3 py-1.5">
            <Cpu className="h-3.5 w-3.5 text-purple-500" />
            Lovable AI Ativo
          </Badge>
        </div>

        {/* KPI Cards */}
        <div className="grid gap-3 grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
          <Card className="gradient-card hover-scale cursor-pointer" onClick={() => navigate('/admin/tenants')}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-xs font-medium">Empresas</CardTitle>
              <Building2 className="h-4 w-4 text-primary" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.totalTenants}</div>
              <div className="flex items-center gap-1 mt-1">
                <Progress value={tenantActivityRate} className="h-1.5 flex-1" />
                <span className="text-[10px] text-muted-foreground">{tenantActivityRate}% ativas</span>
              </div>
            </CardContent>
          </Card>

          <Card className="gradient-card hover-scale cursor-pointer" onClick={() => navigate('/admin/users')}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-xs font-medium">Usuários</CardTitle>
              <Users className="h-4 w-4 text-secondary" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.totalUsers}</div>
              <p className="text-[10px] text-muted-foreground mt-0.5">Total registrados</p>
            </CardContent>
          </Card>

          <Card className="gradient-card hover-scale cursor-pointer" onClick={() => navigate('/admin/all-tickets')}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-xs font-medium">Tickets Abertos</CardTitle>
              <Ticket className="h-4 w-4 text-accent" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.activeTickets}</div>
              <div className="flex items-center gap-1 mt-1">
                <Progress value={ticketResolutionRate} className="h-1.5 flex-1" />
                <span className="text-[10px] text-muted-foreground">{ticketResolutionRate}%</span>
              </div>
            </CardContent>
          </Card>

          <Card className="gradient-card hover-scale cursor-pointer" onClick={() => navigate('/admin/revenue')}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-xs font-medium">Receita</CardTitle>
              <DollarSign className="h-4 w-4 text-green-500" />
            </CardHeader>
            <CardContent>
              <div className="text-xl font-bold">
                {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(stats.totalRevenue)}
              </div>
              <p className="text-[10px] text-muted-foreground mt-0.5 flex items-center gap-1">
                <ArrowUpRight className="h-3 w-3 text-green-500" /> Pagamentos
              </p>
            </CardContent>
          </Card>

          <Card className="gradient-card hover-scale">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-xs font-medium">Mensagens</CardTitle>
              <MessageSquare className="h-4 w-4 text-primary" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.todayMessages}</div>
              <p className="text-[10px] text-muted-foreground mt-0.5">{stats.weekMessages} na semana</p>
            </CardContent>
          </Card>
        </div>

        {/* Secondary Stats */}
        <div className="grid gap-3 grid-cols-2 md:grid-cols-4 lg:grid-cols-5">
          <Card className="hover-scale cursor-pointer" onClick={() => navigate('/admin/all-channels')}>
            <CardContent className="pt-4 pb-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-muted-foreground">Canais</p>
                  <p className="text-lg font-bold">{stats.activeChannels}<span className="text-xs text-muted-foreground">/{stats.totalChannels}</span></p>
                </div>
                <Radio className="h-5 w-5 text-blue-500" />
              </div>
            </CardContent>
          </Card>
          <Card className="hover-scale cursor-pointer" onClick={() => navigate('/admin/invoices')}>
            <CardContent className="pt-4 pb-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-muted-foreground">Faturas Pendentes</p>
                  <p className="text-lg font-bold">{stats.pendingInvoices}</p>
                </div>
                <TrendingUp className="h-5 w-5 text-orange-500" />
              </div>
            </CardContent>
          </Card>
          <Card className="hover-scale cursor-pointer" onClick={() => navigate('/contacts')}>
            <CardContent className="pt-4 pb-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-muted-foreground">Contatos / Leads</p>
                  <p className="text-lg font-bold">{stats.totalContacts} <span className="text-xs text-muted-foreground">/ {stats.totalLeads}</span></p>
                </div>
                <Star className="h-5 w-5 text-yellow-500" />
              </div>
            </CardContent>
          </Card>
          <Card className="hover-scale cursor-pointer" onClick={() => navigate('/admin/all-products')}>
            <CardContent className="pt-4 pb-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-muted-foreground">Produtos</p>
                  <p className="text-lg font-bold">{stats.totalProducts}</p>
                </div>
                <Package className="h-5 w-5 text-indigo-500" />
              </div>
            </CardContent>
          </Card>
          <Card className="hover-scale cursor-pointer" onClick={() => navigate('/admin/all-service-orders')}>
            <CardContent className="pt-4 pb-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-muted-foreground">Ordens de Serviço</p>
                  <p className="text-lg font-bold">{stats.totalServiceOrders}</p>
                </div>
                <ClipboardList className="h-5 w-5 text-teal-500" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Server Info Panel */}
        <ServerInfoPanel />

        {/* Quick Actions with Tabs */}
        <Tabs defaultValue="management" className="space-y-4">
          <TabsList className="grid w-full grid-cols-3 lg:grid-cols-6">
            <TabsTrigger value="management">Gestão</TabsTrigger>
            <TabsTrigger value="financial">Financeiro</TabsTrigger>
            <TabsTrigger value="system">Sistema & IA</TabsTrigger>
            <TabsTrigger value="customization">Personalização</TabsTrigger>
            <TabsTrigger value="integrations">Integrações</TabsTrigger>
            <TabsTrigger value="reports">Relatórios</TabsTrigger>
          </TabsList>

          <TabsContent value="management">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2"><Building2 className="h-4 w-4 text-primary" /> Gerenciamento</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-2 sm:grid-cols-2">
                <Button className="h-11 text-sm justify-start" variant="outline" onClick={() => navigate('/admin/tenants')}>
                  <Building2 className="mr-2 h-4 w-4" /> Gerenciar Tenants
                </Button>
                <Button className="h-11 text-sm justify-start" variant="outline" onClick={() => navigate('/admin/users')}>
                  <Users className="mr-2 h-4 w-4" /> Gerenciar Usuários
                </Button>
                <Button className="h-11 text-sm justify-start" variant="outline" onClick={() => navigate('/admin/all-tickets')}>
                  <MessageSquare className="mr-2 h-4 w-4" /> Todos os Atendimentos
                </Button>
                <Button className="h-11 text-sm justify-start" variant="outline" onClick={() => navigate('/admin/all-channels')}>
                  <Globe className="mr-2 h-4 w-4" /> Todos os Canais
                </Button>
                <Button className="h-11 text-sm justify-start" variant="outline" onClick={() => navigate('/admin/all-crm')}>
                  <Star className="mr-2 h-4 w-4" /> Todos os Leads CRM
                </Button>
                <Button className="h-11 text-sm justify-start" variant="outline" onClick={() => navigate('/admin/all-service-orders')}>
                  <ClipboardList className="mr-2 h-4 w-4" /> Ordens de Serviço
                </Button>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="financial">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2"><DollarSign className="h-4 w-4 text-green-500" /> Financeiro</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-2 sm:grid-cols-2">
                <Button className="h-11 text-sm justify-start" variant="outline" onClick={() => navigate('/admin/invoices')}>
                  <FileText className="mr-2 h-4 w-4" /> Gerenciar Faturas
                </Button>
                <Button className="h-11 text-sm justify-start" variant="outline" onClick={() => navigate('/payments')}>
                  <CreditCard className="mr-2 h-4 w-4" /> Planos e Pagamentos
                </Button>
                <Button className="h-11 text-sm justify-start" variant="outline" onClick={() => navigate('/admin/revenue')}>
                  <BarChart3 className="mr-2 h-4 w-4" /> Receita e Faturamento
                </Button>
                <Button className="h-11 text-sm justify-start" variant="outline" onClick={() => navigate('/financial-reports')}>
                  <TrendingUp className="mr-2 h-4 w-4" /> Relatórios Financeiros
                </Button>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="system">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2"><Bot className="h-4 w-4 text-purple-500" /> Sistema & IA</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-2 sm:grid-cols-2">
                <Button className="h-11 text-sm justify-start" variant="outline" onClick={() => navigate('/admin/ai-config')}>
                  <Cpu className="mr-2 h-4 w-4 text-purple-500" /> Configuração IA Global
                  <Badge className="ml-auto text-[10px] bg-purple-500 text-white">AI</Badge>
                </Button>
                <Button className="h-11 text-sm justify-start" variant="outline" onClick={() => navigate('/admin/settings')}>
                  <Key className="mr-2 h-4 w-4" /> Secrets de Pagamento
                </Button>
                <Button className="h-11 text-sm justify-start" variant="outline" onClick={() => navigate('/chatbot-settings')}>
                  <Bot className="mr-2 h-4 w-4" /> Configurar Chatbot IA
                </Button>
                <Button className="h-11 text-sm justify-start" variant="outline" onClick={() => navigate('/audit-logs')}>
                  <Activity className="mr-2 h-4 w-4" /> Logs de Auditoria
                </Button>
                <Button className="h-11 text-sm justify-start" variant="outline" onClick={() => navigate('/admin/backup')}>
                  <Archive className="mr-2 h-4 w-4" /> Backup & Restauração
                </Button>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="customization">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2"><Palette className="h-4 w-4 text-primary" /> Personalização</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-2 sm:grid-cols-2">
                <Button className="h-11 text-sm justify-start" variant="outline" onClick={() => navigate('/landing-page-editor')}>
                  <Globe className="mr-2 h-4 w-4" /> Editar Landing Page
                </Button>
                <Button className="h-11 text-sm justify-start" variant="outline" onClick={() => navigate('/branding')}>
                  <Palette className="mr-2 h-4 w-4" /> Marca Branca / White Label
                </Button>
                <Button className="h-11 text-sm justify-start" variant="outline" onClick={() => navigate('/admin/themes')}>
                  <Layers className="mr-2 h-4 w-4" /> Gerenciar Temas
                </Button>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="integrations">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2"><Webhook className="h-4 w-4 text-blue-500" /> Integrações</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-2 sm:grid-cols-2">
                <Button className="h-11 text-sm justify-start" variant="outline" onClick={() => navigate('/n8n-integration')}>
                  <Zap className="mr-2 h-4 w-4 text-orange-500" /> Integração N8N
                </Button>
                <Button className="h-11 text-sm justify-start" variant="outline" onClick={() => navigate('/typebot-integration')}>
                  <Blocks className="mr-2 h-4 w-4 text-blue-500" /> Integração Typebot
                  <Badge className="ml-auto text-[10px]" variant="secondary">Novo</Badge>
                </Button>
                <Button className="h-11 text-sm justify-start" variant="outline" onClick={() => navigate('/webhooks')}>
                  <Zap className="mr-2 h-4 w-4" /> Dashboard Webhooks
                </Button>
                <Button className="h-11 text-sm justify-start" variant="outline" onClick={() => navigate('/webhook-config')}>
                  <Send className="mr-2 h-4 w-4" /> Config. Gateways
                </Button>
                <Button className="h-11 text-sm justify-start" variant="outline" onClick={() => navigate('/webchat-setup')}>
                  <MessageSquare className="mr-2 h-4 w-4" /> WebChat Setup
                </Button>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="reports">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2"><BarChart3 className="h-4 w-4 text-secondary" /> Relatórios</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-2 sm:grid-cols-2">
                <Button className="h-11 text-sm justify-start" variant="outline" onClick={() => navigate('/agent-reports')}>
                  <Activity className="mr-2 h-4 w-4" /> Relatórios de Agentes
                </Button>
                <Button className="h-11 text-sm justify-start" variant="outline" onClick={() => navigate('/advanced-analytics')}>
                  <BarChart3 className="mr-2 h-4 w-4" /> Analytics Avançado
                </Button>
                <Button className="h-11 text-sm justify-start" variant="outline" onClick={() => navigate('/evaluation-dashboard')}>
                  <Star className="mr-2 h-4 w-4" /> Avaliações (CSAT)
                </Button>
                <Button className="h-11 text-sm justify-start" variant="outline" onClick={() => navigate('/export-reports')}>
                  <FileText className="mr-2 h-4 w-4" /> Exportar Relatórios
                </Button>
                <Button className="h-11 text-sm justify-start" variant="outline" onClick={() => navigate('/fiscal-reports')}>
                  <FileText className="mr-2 h-4 w-4" /> Relatórios Fiscais
                </Button>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
};
