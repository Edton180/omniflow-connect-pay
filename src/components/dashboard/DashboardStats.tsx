import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { MessageSquare, Users, Clock, Workflow, TrendingUp, TrendingDown } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

interface Stats {
  openTickets: number;
  totalContacts: number;
  activeQueues: number;
  avgResponseTime: string;
  ticketsTrend: number;
  contactsTrend: number;
}

export const DashboardStats = () => {
  const { session } = useAuth();
  const [stats, setStats] = useState<Stats>({
    openTickets: 0,
    totalContacts: 0,
    activeQueues: 0,
    avgResponseTime: "-",
    ticketsTrend: 0,
    contactsTrend: 0,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (session?.user) {
      loadStats();
    }
  }, [session]);

  const loadStats = async () => {
    try {
      const { data: userRole } = await supabase
        .from("user_roles")
        .select("tenant_id, role")
        .eq("user_id", session?.user?.id)
        .maybeSingle();

      const isSA = userRole?.role === "super_admin";

      // Super admin without tenant: aggregate all or skip tenant filter
      if (!userRole?.tenant_id && !isSA) {
        setLoading(false);
        return;
      }

      const tenantFilter = userRole?.tenant_id;

      // Get open tickets count
      let ticketsQuery = supabase.from("tickets").select("*", { count: "exact", head: true }).eq("status", "open");
      if (tenantFilter) ticketsQuery = ticketsQuery.eq("tenant_id", tenantFilter);
      const { count: openTicketsCount } = await ticketsQuery;

      // Get total contacts
      let contactsQuery = supabase.from("contacts").select("*", { count: "exact", head: true });
      if (tenantFilter) contactsQuery = contactsQuery.eq("tenant_id", tenantFilter);
      const { count: contactsCount } = await contactsQuery;

      // Get active queues
      let queuesQuery = supabase.from("queues").select("*", { count: "exact", head: true }).eq("is_active", true);
      if (tenantFilter) queuesQuery = queuesQuery.eq("tenant_id", tenantFilter);
      const { count: queuesCount } = await queuesQuery;

      // Calculate average response time (simplified)
      let recentQuery = supabase.from("tickets").select("created_at, updated_at").eq("status", "closed").order("closed_at", { ascending: false }).limit(10);
      if (tenantFilter) recentQuery = recentQuery.eq("tenant_id", tenantFilter);
      const { data: recentTickets } = await recentQuery;

      let avgTime = "-";
      if (recentTickets && recentTickets.length > 0) {
        const totalMinutes = recentTickets.reduce((acc, ticket) => {
          const diff = new Date(ticket.updated_at).getTime() - new Date(ticket.created_at).getTime();
          return acc + diff / (1000 * 60);
        }, 0);
        const avg = Math.round(totalMinutes / recentTickets.length);
        avgTime = `${avg}min`;
      }

      // Get tickets from last week for trend
      const lastWeek = new Date();
      lastWeek.setDate(lastWeek.getDate() - 7);
      
      let trendTicketsQ = supabase.from("tickets").select("*", { count: "exact", head: true }).gte("created_at", lastWeek.toISOString());
      if (tenantFilter) trendTicketsQ = trendTicketsQ.eq("tenant_id", tenantFilter);
      const { count: lastWeekTickets } = await trendTicketsQ;

      let trendContactsQ = supabase.from("contacts").select("*", { count: "exact", head: true }).gte("created_at", lastWeek.toISOString());
      if (tenantFilter) trendContactsQ = trendContactsQ.eq("tenant_id", tenantFilter);
      const { count: lastWeekContacts } = await trendContactsQ;

      setStats({
        openTickets: openTicketsCount || 0,
        totalContacts: contactsCount || 0,
        activeQueues: queuesCount || 0,
        avgResponseTime: avgTime,
        ticketsTrend: lastWeekTickets || 0,
        contactsTrend: lastWeekContacts || 0,
      });
    } catch (error) {
      console.error("Error loading stats:", error);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="grid md:grid-cols-4 gap-6">
        {[1, 2, 3, 4].map((i) => (
          <Card key={i} className="gradient-card animate-pulse">
            <CardHeader className="pb-3">
              <div className="h-4 bg-muted rounded w-24 mb-2"></div>
              <div className="h-8 bg-muted rounded w-16"></div>
            </CardHeader>
            <CardContent>
              <div className="h-4 bg-muted rounded w-32"></div>
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  return (
    <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
      <Card className="relative border-border/50 shadow-md hover:shadow-xl transition-all duration-300 bg-card/95 backdrop-blur-sm overflow-hidden group">
        <div className="absolute top-0 right-0 w-32 h-32 bg-primary/5 rounded-full -mr-16 -mt-16 group-hover:scale-150 transition-transform duration-500"></div>
        <CardHeader className="pb-3 relative z-10">
          <div className="flex items-start justify-between mb-2">
            <CardDescription className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Ativo
            </CardDescription>
            <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center">
              <MessageSquare className="w-6 h-6 text-primary" />
            </div>
          </div>
          <CardTitle className="text-4xl font-bold text-foreground">{stats.openTickets}</CardTitle>
        </CardHeader>
        <CardContent className="relative z-10">
          <div className="flex items-center gap-2 text-xs">
            {stats.ticketsTrend > 0 ? (
              <>
                <TrendingUp className="w-3 h-3 text-green-500" />
                <span className="text-green-500 font-medium">+{stats.ticketsTrend} esta semana</span>
              </>
            ) : (
              <span className="text-muted-foreground">Sem novos tickets</span>
            )}
          </div>
        </CardContent>
      </Card>

      <Card className="relative border-border/50 shadow-md hover:shadow-xl transition-all duration-300 bg-card/95 backdrop-blur-sm overflow-hidden group">
        <div className="absolute top-0 right-0 w-32 h-32 bg-secondary/5 rounded-full -mr-16 -mt-16 group-hover:scale-150 transition-transform duration-500"></div>
        <CardHeader className="pb-3 relative z-10">
          <div className="flex items-start justify-between mb-2">
            <CardDescription className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Novos Contatos
            </CardDescription>
            <div className="w-12 h-12 rounded-xl bg-secondary/10 flex items-center justify-center">
              <Users className="w-6 h-6 text-secondary" />
            </div>
          </div>
          <CardTitle className="text-4xl font-bold text-foreground">{stats.totalContacts}</CardTitle>
        </CardHeader>
        <CardContent className="relative z-10">
          <div className="flex items-center gap-2 text-xs">
            {stats.contactsTrend > 0 ? (
              <>
                <TrendingUp className="w-3 h-3 text-green-500" />
                <span className="text-green-500 font-medium">+{stats.contactsTrend} esta semana</span>
              </>
            ) : (
              <span className="text-muted-foreground">Sem novos contatos</span>
            )}
          </div>
        </CardContent>
      </Card>

      <Card className="relative border-border/50 shadow-md hover:shadow-xl transition-all duration-300 bg-card/95 backdrop-blur-sm overflow-hidden group">
        <div className="absolute top-0 right-0 w-32 h-32 bg-accent/5 rounded-full -mr-16 -mt-16 group-hover:scale-150 transition-transform duration-500"></div>
        <CardHeader className="pb-3 relative z-10">
          <div className="flex items-start justify-between mb-2">
            <CardDescription className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Tempo Médio Atendimento
            </CardDescription>
            <div className="w-12 h-12 rounded-xl bg-accent/10 flex items-center justify-center">
              <Clock className="w-6 h-6 text-accent" />
            </div>
          </div>
          <CardTitle className="text-4xl font-bold text-foreground">{stats.avgResponseTime}</CardTitle>
        </CardHeader>
        <CardContent className="relative z-10">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            Tempo médio de resposta
          </div>
        </CardContent>
      </Card>

      <Card className="relative border-border/50 shadow-md hover:shadow-xl transition-all duration-300 bg-card/95 backdrop-blur-sm overflow-hidden group">
        <div className="absolute top-0 right-0 w-32 h-32 bg-primary/5 rounded-full -mr-16 -mt-16 group-hover:scale-150 transition-transform duration-500"></div>
        <CardHeader className="pb-3 relative z-10">
          <div className="flex items-start justify-between mb-2">
            <CardDescription className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Tempo Médio 1ª Resposta
            </CardDescription>
            <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center">
              <Clock className="w-6 h-6 text-primary" />
            </div>
          </div>
          <CardTitle className="text-4xl font-bold text-foreground">{stats.avgResponseTime}</CardTitle>
        </CardHeader>
        <CardContent className="relative z-10">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            Primeira resposta média
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
