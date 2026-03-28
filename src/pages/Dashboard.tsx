import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/hooks/useLanguage";
import { SuperAdminDashboard } from "@/components/admin/SuperAdminDashboard";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Zap, MessageSquare, BarChart3, Plus, Settings, Users, Phone,
  TrendingUp, Clock, Star, ArrowUpRight, RefreshCw, Bot, Ticket,
  Send, CalendarDays
} from "lucide-react";
import { DashboardStats } from "@/components/dashboard/DashboardStats";
import { TicketsChart } from "@/components/dashboard/TicketsChart";
import { ChannelStats } from "@/components/dashboard/ChannelStats";
import { AppLayout } from "@/components/layout/AppLayout";
import { supabase } from "@/integrations/supabase/client";
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend
} from "recharts";

const Dashboard = () => {
  const { user, loading, isSuperAdmin, session } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [refreshing, setRefreshing] = useState(false);
  const [extraStats, setExtraStats] = useState({
    todayMessages: 0,
    avgSatisfaction: 0,
    pendingTickets: 0,
    scheduledBroadcasts: 0,
  });
  const [messagesTrend, setMessagesTrend] = useState<any[]>([]);
  const [channelDistribution, setChannelDistribution] = useState<any[]>([]);

  useEffect(() => {
    if (!loading && !user) {
      navigate("/auth");
    }
  }, [user, loading, navigate]);

  useEffect(() => {
    if (session?.user && !isSuperAdmin) {
      loadExtraData();
    }
  }, [session, isSuperAdmin]);

  const loadExtraData = async () => {
    try {
      const { data: userRole } = await supabase
        .from("user_roles").select("tenant_id").eq("user_id", session?.user?.id).maybeSingle();
      const tid = userRole?.tenant_id;
      if (!tid) return;

      // Today messages
      const todayStart = new Date(); todayStart.setHours(0,0,0,0);
      let msgQuery = supabase.from("messages").select("*", { count: "exact", head: true })
        .eq("tenant_id", tid);
      msgQuery = msgQuery.gte("created_at", todayStart.toISOString());
      const { count: msgCount } = await msgQuery;

      // Pending tickets
      const { count: pendingCount } = await supabase.from("tickets").select("*", { count: "exact", head: true })
        .eq("tenant_id", tid).eq("status", "pending");

      // Avg satisfaction
      const { data: evals } = await supabase.from("evaluations").select("score").eq("tenant_id", tid).limit(50);
      const avgSat = evals && evals.length > 0
        ? Math.round((evals.reduce((s, e) => s + e.score, 0) / evals.length) * 10) / 10
        : 0;

      // Scheduled broadcasts
      const { count: bcCount } = await supabase.from("broadcast_campaigns").select("*", { count: "exact", head: true })
        .eq("tenant_id", tid).eq("status", "scheduled");

      setExtraStats({
        todayMessages: msgCount || 0,
        avgSatisfaction: avgSat,
        pendingTickets: pendingCount || 0,
        scheduledBroadcasts: bcCount || 0,
      });

      // Messages trend (7 days)
      const days = Array.from({ length: 7 }, (_, i) => {
        const d = new Date(); d.setDate(d.getDate() - (6 - i)); return d;
      });
      const trend = await Promise.all(days.map(async (date) => {
        const start = new Date(date); start.setHours(0,0,0,0);
        const end = new Date(date); end.setHours(23,59,59,999);
        const { count } = await supabase.from("messages").select("*", { count: "exact", head: true })
          .eq("tenant_id", tid).gte("created_at", start.toISOString()).lte("created_at", end.toISOString());
        return { name: date.toLocaleDateString("pt-BR", { weekday: "short" }), mensagens: count || 0 };
      }));
      setMessagesTrend(trend);

      // Channel distribution
      const { data: channels } = await supabase.from("channels").select("type, status").eq("tenant_id", tid);
      if (channels) {
        const typeMap: Record<string, number> = {};
        channels.forEach(c => { typeMap[c.type] = (typeMap[c.type] || 0) + 1; });
        setChannelDistribution(Object.entries(typeMap).map(([name, value]) => ({ name, value })));
      }
    } catch (e) { console.error("Error loading extra data:", e); }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    await loadExtraData();
    setRefreshing(false);
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <Zap className="w-12 h-12 text-primary animate-pulse mx-auto mb-4" />
          <p className="text-muted-foreground">{t('common.loading')}</p>
        </div>
      </div>
    );
  }

  if (!user) return null;

  if (isSuperAdmin) {
    return <SuperAdminDashboard />;
  }

  const COLORS = ["hsl(var(--primary))", "hsl(var(--secondary))", "hsl(var(--accent))", "#10B981", "#F59E0B", "#EF4444"];

  return (
    <AppLayout>
      <div className="container mx-auto px-4 md:px-6 py-6 md:py-8 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl md:text-3xl font-bold">{t('dashboard.controlPanel')}</h1>
            <p className="text-sm text-muted-foreground">{t('dashboard.welcomeMessage')}</p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={handleRefresh} disabled={refreshing}>
              <RefreshCw className={`h-4 w-4 mr-1.5 ${refreshing ? 'animate-spin' : ''}`} />
              Atualizar
            </Button>
            <Button size="sm" onClick={() => navigate('/tickets')}>
              <Plus className="h-4 w-4 mr-1.5" />
              Novo Ticket
            </Button>
          </div>
        </div>

        {/* Primary KPIs */}
        <DashboardStats />

        {/* Secondary KPIs */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Card className="hover:shadow-md transition-shadow cursor-pointer" onClick={() => navigate('/tickets')}>
            <CardContent className="pt-4 pb-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[11px] text-muted-foreground font-medium">Mensagens Hoje</p>
                  <p className="text-xl font-bold mt-0.5">{extraStats.todayMessages}</p>
                </div>
                <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center">
                  <MessageSquare className="h-4 w-4 text-primary" />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="hover:shadow-md transition-shadow cursor-pointer" onClick={() => navigate('/tickets')}>
            <CardContent className="pt-4 pb-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[11px] text-muted-foreground font-medium">Pendentes</p>
                  <p className="text-xl font-bold mt-0.5">{extraStats.pendingTickets}</p>
                </div>
                <div className="w-9 h-9 rounded-lg bg-orange-500/10 flex items-center justify-center">
                  <Clock className="h-4 w-4 text-orange-500" />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="hover:shadow-md transition-shadow cursor-pointer" onClick={() => navigate('/evaluation-dashboard')}>
            <CardContent className="pt-4 pb-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[11px] text-muted-foreground font-medium">Satisfação</p>
                  <p className="text-xl font-bold mt-0.5">{extraStats.avgSatisfaction > 0 ? `${extraStats.avgSatisfaction}★` : '—'}</p>
                </div>
                <div className="w-9 h-9 rounded-lg bg-yellow-500/10 flex items-center justify-center">
                  <Star className="h-4 w-4 text-yellow-500" />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="hover:shadow-md transition-shadow cursor-pointer" onClick={() => navigate('/broadcast')}>
            <CardContent className="pt-4 pb-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[11px] text-muted-foreground font-medium">Disparos</p>
                  <p className="text-xl font-bold mt-0.5">{extraStats.scheduledBroadcasts}</p>
                </div>
                <div className="w-9 h-9 rounded-lg bg-blue-500/10 flex items-center justify-center">
                  <Send className="h-4 w-4 text-blue-500" />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Charts */}
        <div className="grid lg:grid-cols-2 gap-6">
          {/* Messages Trend */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-primary" />
                Mensagens (7 dias)
              </CardTitle>
            </CardHeader>
            <CardContent>
              {messagesTrend.length > 0 ? (
                <ResponsiveContainer width="100%" height={220}>
                  <AreaChart data={messagesTrend}>
                    <defs>
                      <linearGradient id="msgGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-muted/30" />
                    <XAxis dataKey="name" tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }} />
                    <YAxis tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }} />
                    <Tooltip contentStyle={{ backgroundColor: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: "8px" }} />
                    <Area type="monotone" dataKey="mensagens" stroke="hsl(var(--primary))" fill="url(#msgGradient)" strokeWidth={2} />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-[220px] flex items-center justify-center text-muted-foreground text-sm">
                  <div className="text-center">
                    <BarChart3 className="h-10 w-10 mx-auto mb-2 opacity-30" />
                    <p>Sem dados de mensagens</p>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Tickets Chart */}
          <Card className="border-primary/20 bg-gradient-to-br from-primary/5 to-transparent">
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-primary" />
                {t('dashboard.weeklyMetrics')}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <TicketsChart />
            </CardContent>
          </Card>
        </div>

        {/* Bottom row */}
        <div className="grid lg:grid-cols-3 gap-6">
          {/* Channel Distribution Pie */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Canais por Tipo</CardTitle>
            </CardHeader>
            <CardContent>
              {channelDistribution.length > 0 ? (
                <ResponsiveContainer width="100%" height={200}>
                  <PieChart>
                    <Pie data={channelDistribution} cx="50%" cy="50%" innerRadius={45} outerRadius={75} dataKey="value" label={({ name }) => name}>
                      {channelDistribution.map((_, i) => (
                        <Cell key={i} fill={COLORS[i % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-[200px] flex items-center justify-center text-muted-foreground text-sm">Nenhum canal configurado</div>
              )}
            </CardContent>
          </Card>

          {/* Connected Channels */}
          <div className="lg:col-span-2">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base flex items-center gap-2">
                  <Phone className="h-4 w-4 text-primary" />
                  {t('dashboard.connectedChannels')}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ChannelStats />
              </CardContent>
            </Card>
          </div>
        </div>

        {/* Quick Actions */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Ações Rápidas</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <Button variant="outline" className="h-auto py-3 flex-col gap-1.5" onClick={() => navigate('/tickets')}>
                <Ticket className="h-5 w-5 text-primary" />
                <span className="text-xs">Atendimentos</span>
              </Button>
              <Button variant="outline" className="h-auto py-3 flex-col gap-1.5" onClick={() => navigate('/contacts')}>
                <Users className="h-5 w-5 text-secondary" />
                <span className="text-xs">Contatos</span>
              </Button>
              <Button variant="outline" className="h-auto py-3 flex-col gap-1.5" onClick={() => navigate('/chatbot-settings')}>
                <Bot className="h-5 w-5 text-purple-500" />
                <span className="text-xs">Chatbot IA</span>
              </Button>
              <Button variant="outline" className="h-auto py-3 flex-col gap-1.5" onClick={() => navigate('/settings')}>
                <Settings className="h-5 w-5 text-muted-foreground" />
                <span className="text-xs">Configurações</span>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
};

export default Dashboard;
