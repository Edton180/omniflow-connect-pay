import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Building2, Users, Ticket, MessageSquare, CreditCard, TrendingUp,
  DollarSign, FileText, BarChart3, Key, Globe, Palette, Layers, Bot,
  Activity, Zap, CheckCircle, XCircle, RefreshCw, Send,
  Database, HardDrive, Star, Archive, Webhook, Radio,
  Blocks, Clock, Package, ClipboardList
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { db } from "@/lib/db";
import { fetchDashboardStats, weekday } from "@/hooks/useDashboardStats";
import { AppLayout } from "@/components/layout/AppLayout";
import { ServerInfoPanel } from "./ServerInfoPanel";
import { UniqueContactsCard } from "./UniqueContactsCard";
import { useToast } from "@/hooks/use-toast";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  BarChart, Bar, Legend, PieChart, Pie, Cell
} from "recharts";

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
  const [guardian, setGuardian] = useState<{ level: string; message: string } | null>(null);
  const [revenueTrend, setRevenueTrend] = useState<any[]>([]);
  const [ticketsTrend, setTicketsTrend] = useState<any[]>([]);
  const [channelDist, setChannelDist] = useState<any[]>([]);

  useEffect(() => { fetchStats(); checkHealth(); loadCharts(); }, []);

  const fetchStats = async (force = false) => {
    try {
      setLoading(true);
      const s = await fetchDashboardStats(null, force);
      if (!s) return;
      const c = s.counts;
      setStats({
        totalTenants: c.tenants || 0, totalUsers: c.users || 0,
        activeTickets: c.tickets_open || 0, todayMessages: c.messages_today || 0,
        totalRevenue: c.revenue_total || 0, pendingInvoices: c.invoices_pending || 0,
        totalChannels: c.channels || 0, activeChannels: c.channels_active || 0,
        weekMessages: c.messages_week || 0, resolvedTickets: c.tickets_closed || 0,
        totalContacts: c.contacts || 0, totalLeads: c.leads || 0,
        totalProducts: c.products || 0, totalServiceOrders: c.service_orders || 0,
        activeTenants: c.tenants_active || 0,
      });
    } catch (e) { console.error('Error fetching stats:', e); }
    finally { setLoading(false); }
  };

  const loadCharts = async (force = false) => {
    const s = await fetchDashboardStats(null, force);
    if (!s) return;
    setRevenueTrend(s.trend.map((d) => ({ name: weekday(d.date), receita: d.revenue })));
    setTicketsTrend(s.trend.map((d) => ({ name: weekday(d.date), abertos: d.opened, fechados: d.closed })));
    setChannelDist(s.channels_by_type);
  };

  const checkHealth = async () => {
    // Saúde do servidor: banco, arquivos e fila de envios (POST /api/functions/system-health)
    const { data, error } = await db.functions.invoke('system-health');
    const pick = (key: string) => (error || !data?.[key] ? 'error' : data[key] === 'ok' ? 'ok' : 'error') as 'ok' | 'error';
    setHealthStatus(prev => ({ ...prev, database: pick('database'), edgeFunctions: pick('queue'), storage: pick('storage') }));
    setGuardian(data?.guardian ?? null);
  };


  const refreshData = async () => {
    setRefreshing(true);
    await Promise.all([fetchStats(true), checkHealth(), loadCharts(true)]);
    setRefreshing(false);
    toast({ title: "Dados atualizados" });
  };

  const getHealthIcon = (status: 'ok' | 'error' | 'checking') => {
    if (status === 'checking') return <RefreshCw className="h-3.5 w-3.5 animate-spin text-muted-foreground" />;
    if (status === 'ok') return <CheckCircle className="h-3.5 w-3.5 text-green-500" />;
    return <XCircle className="h-3.5 w-3.5 text-red-500" />;
  };

  const ticketResolutionRate = stats.resolvedTickets + stats.activeTickets > 0
    ? Math.round((stats.resolvedTickets / (stats.resolvedTickets + stats.activeTickets)) * 100) : 0;
  const tenantActivityRate = stats.totalTenants > 0
    ? Math.round((stats.activeTenants / stats.totalTenants) * 100) : 0;

  const COLORS = ["hsl(var(--primary))", "hsl(var(--secondary))", "#10B981", "#F59E0B", "#EF4444", "#8B5CF6"];
  const fmt = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(v);

  return (
    <AppLayout>
      <div className="p-4 md:p-6 space-y-5">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl md:text-3xl font-bold">Painel Super Admin</h2>
            <p className="text-muted-foreground text-xs flex items-center gap-1.5">
              <Clock className="h-3 w-3" />
              Atualizado: {new Date().toLocaleTimeString('pt-BR')}
            </p>
          </div>
          <Button onClick={refreshData} disabled={refreshing} variant="outline" size="sm">
            <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Atualizar
          </Button>
        </div>

        {/* Health Bar */}
        <div className="flex flex-wrap gap-2">
          {[
            { key: 'database', icon: Database, label: 'DB' },
            { key: 'edgeFunctions', icon: Zap, label: 'Fila' },
            { key: 'storage', icon: HardDrive, label: 'Storage' },
          ].map(h => (
            <div key={h.key} className="flex items-center gap-1.5 px-2.5 py-1 bg-card rounded-md border text-xs">
              {getHealthIcon(healthStatus[h.key as keyof typeof healthStatus])}
              <h.icon className="h-3 w-3 text-muted-foreground" />
              <span>{h.label}</span>
            </div>
          ))}
          <button type="button" onClick={() => navigate('/admin/saude')} className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs ${guardian && guardian.level !== 'ok' ? 'border-destructive text-destructive' : 'bg-card'}`} title={guardian?.message || 'Saúde do sistema'}>
            <HardDrive className="h-3 w-3" />
            <span>{guardian && guardian.level !== 'ok' ? guardian.message : 'Saúde do sistema'}</span>
          </button>
        </div>

        {/* Main KPIs */}
        <div className="grid gap-3 grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
          {[
            { label: "Empresas", value: stats.totalTenants, icon: Building2, color: "text-primary", nav: '/admin/tenants', extra: <><Progress value={tenantActivityRate} className="h-1 mt-1" /><span className="text-[9px] text-muted-foreground">{tenantActivityRate}% ativas</span></> },
            { label: "Usuários", value: stats.totalUsers, icon: Users, color: "text-secondary", nav: '/admin/users' },
            { label: "Tickets", value: stats.activeTickets, icon: Ticket, color: "text-accent", nav: '/admin/all-tickets', extra: <><Progress value={ticketResolutionRate} className="h-1 mt-1" /><span className="text-[9px] text-muted-foreground">{ticketResolutionRate}% resolvidos</span></> },
            { label: "Receita", value: fmt(stats.totalRevenue), icon: DollarSign, color: "text-green-500", nav: '/admin/revenue', isText: true },
            { label: "Mensagens", value: stats.todayMessages, icon: MessageSquare, color: "text-primary", extra: <span className="text-[9px] text-muted-foreground">{stats.weekMessages} na semana</span> },
          ].map(kpi => (
            <Card key={kpi.label} className="hover:shadow-md transition-shadow cursor-pointer" onClick={() => kpi.nav && navigate(kpi.nav)}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5">
                <CardTitle className="text-[11px] font-medium text-muted-foreground">{kpi.label}</CardTitle>
                <kpi.icon className={`h-4 w-4 ${kpi.color}`} />
              </CardHeader>
              <CardContent className="pb-3">
                <div className={`${kpi.isText ? 'text-lg' : 'text-2xl'} font-bold`}>{kpi.value}</div>
                {kpi.extra}
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Secondary KPIs */}
        <div className="grid gap-2 grid-cols-3 md:grid-cols-5">
          {[
            { label: "Canais", value: `${stats.activeChannels}/${stats.totalChannels}`, icon: Radio, color: "text-blue-500", nav: '/admin/all-channels' },
            { label: "Faturas", value: stats.pendingInvoices, icon: TrendingUp, color: "text-orange-500", nav: '/admin/invoices' },
            { label: "Contatos", value: stats.totalContacts, icon: Star, color: "text-yellow-500", nav: '/contacts' },
            { label: "Produtos", value: stats.totalProducts, icon: Package, color: "text-indigo-500", nav: '/admin/all-products' },
            { label: "OS", value: stats.totalServiceOrders, icon: ClipboardList, color: "text-teal-500", nav: '/admin/all-service-orders' },
          ].map(k => (
            <Card key={k.label} className="hover:shadow-sm transition-shadow cursor-pointer" onClick={() => navigate(k.nav)}>
              <CardContent className="pt-3 pb-2.5">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-[10px] text-muted-foreground">{k.label}</p>
                    <p className="text-base font-bold">{k.value}</p>
                  </div>
                  <k.icon className={`h-4 w-4 ${k.color}`} />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Charts */}
        <div className="grid lg:grid-cols-3 gap-4">
          {/* Revenue Trend */}
          <Card className="lg:col-span-1">
            <CardHeader className="pb-1">
              <CardTitle className="text-sm flex items-center gap-1.5">
                <DollarSign className="h-4 w-4 text-green-500" />
                Receita (7 dias)
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={180}>
                <AreaChart data={revenueTrend}>
                  <defs>
                    <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10B981" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted/20" />
                  <XAxis dataKey="name" tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} />
                  <YAxis tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} />
                  <Tooltip contentStyle={{ backgroundColor: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: "6px", fontSize: 12 }} />
                  <Area type="monotone" dataKey="receita" stroke="#10B981" fill="url(#revGrad)" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          {/* Tickets Trend */}
          <Card className="lg:col-span-1">
            <CardHeader className="pb-1">
              <CardTitle className="text-sm flex items-center gap-1.5">
                <BarChart3 className="h-4 w-4 text-primary" />
                Tickets (7 dias)
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={180}>
                <BarChart data={ticketsTrend}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted/20" />
                  <XAxis dataKey="name" tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} />
                  <YAxis tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} />
                  <Tooltip contentStyle={{ backgroundColor: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: "6px", fontSize: 12 }} />
                  <Legend iconType="circle" wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="abertos" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="fechados" fill="hsl(var(--secondary))" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          {/* Channel Distribution */}
          <Card>
            <CardHeader className="pb-1">
              <CardTitle className="text-sm flex items-center gap-1.5">
                <Radio className="h-4 w-4 text-blue-500" />
                Canais por Tipo
              </CardTitle>
            </CardHeader>
            <CardContent>
              {channelDist.length > 0 ? (
                <ResponsiveContainer width="100%" height={180}>
                  <PieChart>
                    <Pie data={channelDist} cx="50%" cy="50%" innerRadius={40} outerRadius={70} dataKey="value" label={({ name }) => name}>
                      {channelDist.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-[180px] flex items-center justify-center text-muted-foreground text-xs">Sem canais</div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Server Info */}
        <ServerInfoPanel />

        {/* Quick Actions */}
        <Tabs defaultValue="management" className="space-y-3">
          <TabsList className="grid w-full grid-cols-3 lg:grid-cols-6">
            <TabsTrigger value="management">Gestão</TabsTrigger>
            <TabsTrigger value="financial">Financeiro</TabsTrigger>
            <TabsTrigger value="system">Sistema & IA</TabsTrigger>
            <TabsTrigger value="customization">Visual</TabsTrigger>
            <TabsTrigger value="integrations">Integrações</TabsTrigger>
            <TabsTrigger value="reports">Relatórios</TabsTrigger>
          </TabsList>

          <TabsContent value="management">
            <Card>
              <CardContent className="grid gap-2 sm:grid-cols-2 pt-4">
                {[
                  { label: "Gerenciar Tenants", icon: Building2, nav: '/admin/tenants' },
                  { label: "Gerenciar Usuários", icon: Users, nav: '/admin/users' },
                  { label: "Todos Atendimentos", icon: MessageSquare, nav: '/admin/all-tickets' },
                  { label: "Todos Canais", icon: Globe, nav: '/admin/all-channels' },
                  { label: "Leads CRM", icon: Star, nav: '/admin/all-crm' },
                  { label: "Ordens de Serviço", icon: ClipboardList, nav: '/admin/all-service-orders' },
                ].map(a => (
                  <Button key={a.label} className="h-10 text-sm justify-start" variant="outline" onClick={() => navigate(a.nav)}>
                    <a.icon className="mr-2 h-4 w-4" /> {a.label}
                  </Button>
                ))}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="financial">
            <Card>
              <CardContent className="grid gap-2 sm:grid-cols-2 pt-4">
                {[
                  { label: "Gerenciar Faturas", icon: FileText, nav: '/admin/invoices' },
                  { label: "Planos e Pagamentos", icon: CreditCard, nav: '/payments' },
                  { label: "Receita e Faturamento", icon: BarChart3, nav: '/admin/revenue' },
                  { label: "Receita por mês e gateway", icon: TrendingUp, nav: '/admin/revenue?aba=relatorios' },
                ].map(a => (
                  <Button key={a.label} className="h-10 text-sm justify-start" variant="outline" onClick={() => navigate(a.nav)}>
                    <a.icon className="mr-2 h-4 w-4" /> {a.label}
                  </Button>
                ))}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="system">
            <Card>
              <CardContent className="grid gap-2 sm:grid-cols-2 pt-4">
                {[
                  { label: "Configurações do sistema", icon: Key, nav: '/admin/settings' },
                  { label: "Configurar Chatbot IA", icon: Bot, nav: '/chatbot-settings' },
                  { label: "Logs de Auditoria", icon: Activity, nav: '/audit-logs' },
                  { label: "Backup & Restauração", icon: Archive, nav: '/admin/backup' },
                ].map(a => (
                  <Button key={a.label} className="h-10 text-sm justify-start" variant="outline" onClick={() => navigate(a.nav)}>
                    <a.icon className="mr-2 h-4 w-4" /> {a.label}
                  </Button>
                ))}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="customization">
            <Card>
              <CardContent className="grid gap-2 sm:grid-cols-2 pt-4">
                {[
                  { label: "Editar Landing Page", icon: Globe, nav: '/landing-page-editor' },
                  { label: "Marca Branca", icon: Palette, nav: '/branding' },
                  { label: "Gerenciar Temas", icon: Layers, nav: '/admin/themes' },
                ].map(a => (
                  <Button key={a.label} className="h-10 text-sm justify-start" variant="outline" onClick={() => navigate(a.nav)}>
                    <a.icon className="mr-2 h-4 w-4" /> {a.label}
                  </Button>
                ))}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="integrations">
            <Card>
              <CardContent className="grid gap-2 sm:grid-cols-2 pt-4">
                {[
                  { label: "Integração N8N", icon: Zap, nav: '/n8n-integration' },
                  { label: "Integração Typebot", icon: Blocks, nav: '/typebot-integration' },
                  { label: "Dashboard Webhooks", icon: Webhook, nav: '/webhooks' },
                  { label: "Config. Gateways", icon: Send, nav: '/webhook-config' },
                  { label: "WebChat Setup", icon: MessageSquare, nav: '/webchat-setup' },
                ].map(a => (
                  <Button key={a.label} className="h-10 text-sm justify-start" variant="outline" onClick={() => navigate(a.nav)}>
                    <a.icon className="mr-2 h-4 w-4" /> {a.label}
                  </Button>
                ))}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="reports" className="space-y-4">
            <UniqueContactsCard />
            <Card>
              <CardContent className="grid gap-2 sm:grid-cols-2 pt-4">
                {[
                  { label: "Relatórios de Agentes", icon: Activity, nav: '/advanced-analytics?aba=agentes' },
                  { label: "Analytics Avançado", icon: BarChart3, nav: '/advanced-analytics' },
                  { label: "Avaliações (CSAT)", icon: Star, nav: '/evaluation-ranking?aba=csat' },
                  { label: "Desempenho do atendimento", icon: Clock, nav: '/advanced-analytics?aba=desempenho' },
                  { label: "Exportar Relatórios", icon: FileText, nav: '/advanced-analytics?aba=exportar' },
                  { label: "Relatórios Fiscais", icon: FileText, nav: '/fiscal-reports' },
                ].map(a => (
                  <Button key={a.label} className="h-10 text-sm justify-start" variant="outline" onClick={() => navigate(a.nav)}>
                    <a.icon className="mr-2 h-4 w-4" /> {a.label}
                  </Button>
                ))}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
};
