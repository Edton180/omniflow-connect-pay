import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Building2, Users, Ticket, MessageSquare, CreditCard, TrendingUp,
  DollarSign, FileText, BarChart3, Key, Globe, Palette, Layers, Bot,
  Activity, Zap, CheckCircle, XCircle, RefreshCw, Send, Cpu,
  Database, HardDrive, Star, Archive, Webhook, Radio,
  Blocks, Clock, Package, ClipboardList
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { AppLayout } from "@/components/layout/AppLayout";
import { ServerInfoPanel } from "./ServerInfoPanel";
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
  const [revenueTrend, setRevenueTrend] = useState<any[]>([]);
  const [ticketsTrend, setTicketsTrend] = useState<any[]>([]);
  const [channelDist, setChannelDist] = useState<any[]>([]);

  useEffect(() => { fetchStats(); checkHealth(); loadCharts(); }, []);

  const fetchStats = async () => {
    try {
      setLoading(true);
      const [
        tenantsR, usersR, ticketsR, messagesR, paymentsR, invoicesR,
        channelsR, weekMsgR, resolvedR, contactsR, leadsR, productsR,
        serviceOrdersR, activeTenantsR,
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
      const activeChR = await supabase.from('channels').select('*', { count: 'exact', head: true }).eq('status', 'active');
      const totalRevenue = paymentsR.data?.reduce((sum, p) => sum + Number(p.amount), 0) || 0;
      setStats({
        totalTenants: tenantsR.count || 0, totalUsers: usersR.count || 0,
        activeTickets: ticketsR.count || 0, todayMessages: messagesR.count || 0,
        totalRevenue, pendingInvoices: invoicesR.count || 0,
        totalChannels: channelsR.count || 0, activeChannels: activeChR.count || 0,
        weekMessages: weekMsgR.count || 0, resolvedTickets: resolvedR.count || 0,
        totalContacts: contactsR.count || 0, totalLeads: leadsR.count || 0,
        totalProducts: productsR.count || 0, totalServiceOrders: serviceOrdersR.count || 0,
        activeTenants: activeTenantsR.count || 0,
      });
    } catch (e) { console.error('Error fetching stats:', e); }
    finally { setLoading(false); }
  };

  const loadCharts = async () => {
    try {
      // Revenue trend (last 7 days)
      const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - (6 - i)); return d; });
      const rTrend = await Promise.all(days.map(async (date) => {
        const s = new Date(date); s.setHours(0,0,0,0);
        const e = new Date(date); e.setHours(23,59,59,999);
        const { data } = await supabase.from('payments').select('amount').eq('status', 'completed')
          .gte('created_at', s.toISOString()).lte('created_at', e.toISOString());
        const total = data?.reduce((sum, p) => sum + Number(p.amount), 0) || 0;
        return { name: date.toLocaleDateString("pt-BR", { weekday: "short" }), receita: total };
      }));
      setRevenueTrend(rTrend);

      // Tickets trend (7 days)
      const tTrend = await Promise.all(days.map(async (date) => {
        const s = new Date(date); s.setHours(0,0,0,0);
        const e = new Date(date); e.setHours(23,59,59,999);
        const { count: opened } = await supabase.from('tickets').select('*', { count: 'exact', head: true })
          .gte('created_at', s.toISOString()).lte('created_at', e.toISOString());
        const { count: closed } = await supabase.from('tickets').select('*', { count: 'exact', head: true })
          .gte('closed_at', s.toISOString()).lte('closed_at', e.toISOString()).eq('status', 'closed');
        return { name: date.toLocaleDateString("pt-BR", { weekday: "short" }), abertos: opened || 0, fechados: closed || 0 };
      }));
      setTicketsTrend(tTrend);

      // Channel distribution
      const { data: channels } = await supabase.from('channels').select('type');
      if (channels) {
        const m: Record<string, number> = {};
        channels.forEach(c => { m[c.type] = (m[c.type] || 0) + 1; });
        setChannelDist(Object.entries(m).map(([name, value]) => ({ name, value })));
      }
    } catch (e) { console.error('Chart error:', e); }
  };

  const checkHealth = async () => {
    try {
      const { error } = await supabase.from('tenants').select('id').limit(1);
      setHealthStatus(prev => ({ ...prev, database: error ? 'error' : 'ok' }));
    } catch { setHealthStatus(prev => ({ ...prev, database: 'error' })); }
    try {
      const r = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/test-gateway`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}` },
        body: JSON.stringify({ test: true })
      });
      setHealthStatus(prev => ({ ...prev, edgeFunctions: r.ok ? 'ok' : 'error' }));
    } catch { setHealthStatus(prev => ({ ...prev, edgeFunctions: 'error' })); }
    try {
      const { error } = await supabase.storage.listBuckets();
      setHealthStatus(prev => ({ ...prev, storage: error ? 'error' : 'ok' }));
    } catch { setHealthStatus(prev => ({ ...prev, storage: 'error' })); }
  };

  const refreshData = async () => {
    setRefreshing(true);
    await Promise.all([fetchStats(), checkHealth(), loadCharts()]);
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
            { key: 'edgeFunctions', icon: Zap, label: 'Functions' },
            { key: 'storage', icon: HardDrive, label: 'Storage' },
          ].map(h => (
            <div key={h.key} className="flex items-center gap-1.5 px-2.5 py-1 bg-card rounded-md border text-xs">
              {getHealthIcon(healthStatus[h.key as keyof typeof healthStatus])}
              <h.icon className="h-3 w-3 text-muted-foreground" />
              <span>{h.label}</span>
            </div>
          ))}
          <Badge variant="outline" className="flex items-center gap-1.5 px-2.5 py-1 text-xs">
            <Cpu className="h-3 w-3 text-purple-500" />
            Lovable AI
          </Badge>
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
                  { label: "Relatórios Financeiros", icon: TrendingUp, nav: '/financial-reports' },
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
                  { label: "Configuração IA Global", icon: Cpu, nav: '/admin/ai-config', badge: "AI" },
                  { label: "Secrets de Pagamento", icon: Key, nav: '/admin/settings' },
                  { label: "Configurar Chatbot IA", icon: Bot, nav: '/chatbot-settings' },
                  { label: "Logs de Auditoria", icon: Activity, nav: '/audit-logs' },
                  { label: "Backup & Restauração", icon: Archive, nav: '/admin/backup' },
                ].map(a => (
                  <Button key={a.label} className="h-10 text-sm justify-start" variant="outline" onClick={() => navigate(a.nav)}>
                    <a.icon className="mr-2 h-4 w-4" /> {a.label}
                    {a.badge && <Badge className="ml-auto text-[10px] bg-purple-500 text-white">{a.badge}</Badge>}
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

          <TabsContent value="reports">
            <Card>
              <CardContent className="grid gap-2 sm:grid-cols-2 pt-4">
                {[
                  { label: "Relatórios de Agentes", icon: Activity, nav: '/agent-reports' },
                  { label: "Analytics Avançado", icon: BarChart3, nav: '/advanced-analytics' },
                  { label: "Avaliações (CSAT)", icon: Star, nav: '/evaluation-dashboard' },
                  { label: "Exportar Relatórios", icon: FileText, nav: '/export-reports' },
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
