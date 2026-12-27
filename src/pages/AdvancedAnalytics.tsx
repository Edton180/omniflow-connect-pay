import { useState, useEffect } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AdsReportPanel } from "@/components/marketing/AdsReportPanel";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { db } from "@/lib/db";
import { useAuth } from "@/hooks/useAuth";
import { useSearchParams } from "react-router-dom";
import { ReportExporter } from "@/components/reports/ReportExporter";
import { BulkTickets } from "@/components/reports/BulkTickets";
import AgentReports from "./AgentReports";
import ServiceReportPanel from "@/components/reports/ServiceReportPanel";
import { useFeatureAccess } from "@/hooks/useFeatureAccess";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LineChart, Line, PieChart, Pie, Cell, Legend, AreaChart, Area } from "recharts";
import { Clock, Star, Users, TrendingUp, MessageSquare, CheckCircle, Timer, Zap, BarChart3, Inbox } from "lucide-react";
import { format, subDays, startOfDay, endOfDay } from "date-fns";
import { ptBR } from "date-fns/locale";

interface Ticket {
  id: string;
  status: string;
  channel: string;
  created_at: string;
  closed_at: string | null;
  assigned_to: string | null;
  evaluation_score: number | null;
}

interface Message {
  id: string;
  ticket_id: string;
  is_from_contact: boolean;
  created_at: string;
  sender_id: string | null;
}

interface Agent {
  id: string;
  full_name: string;
}

const COLORS = ['hsl(var(--primary))', 'hsl(217,91%,60%)', 'hsl(25,95%,53%)', 'hsl(142,76%,36%)', 'hsl(45,93%,47%)', 'hsl(0,84%,60%)'];

function EmptyChart({ message }: { message: string }) {
  return (
    <div className="h-full flex flex-col items-center justify-center text-muted-foreground">
      <Inbox className="h-12 w-12 mb-3 opacity-40" />
      <p className="text-sm">{message}</p>
    </div>
  );
}

export default function AdvancedAnalytics() {
  const { roles, profile, effectiveTenantId, isSuperAdmin } = useAuth();
  // Os gráficos de análise dependem do módulo "Analytics" do plano; agentes e exportação valem para todos.
  const { hasFeature } = useFeatureAccess();
  const analytics = isSuperAdmin || hasFeature("analytics");
  // Relatórios: análises, desempenho (medianas, capacidade e qualidade), consumo do WhatsApp oficial,
  // desempenho dos agentes (antigo "Relatórios de Agentes") e exportação
  // (antigo "Exportar Relatórios") e origem dos anúncios (?aba=anuncios) numa só tela. ?aba=agentes ou ?aba=exportar abre a aba direto.
  const [params, setParams] = useSearchParams();
  const abaParam = params.get("aba");
  const abas: Record<string, string> = { agentes: "agents", exportar: "export", canais: "channels", horarios: "hours", desempenho: "performance", oficial: "waba", anuncios: "ads" };
  const abaPedida = (abaParam && abas[abaParam]) || "volume";
  const aba = !analytics && !["agents", "export"].includes(abaPedida) ? "agents" : abaPedida;
  const setAba = (v: string) => {
    const nome: Record<string, string> = { agents: "agentes", export: "exportar", channels: "canais", hours: "horarios", performance: "desempenho", waba: "oficial", ads: "anuncios" };
    setParams(nome[v] ? { aba: nome[v] } : {}, { replace: true });
  };
  const exportTenantId = effectiveTenantId || roles.find((r) => r.tenant_id)?.tenant_id;
  const [dateRange, setDateRange] = useState("7");
  const [loading, setLoading] = useState(true);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  
  const tenantId = effectiveTenantId || roles.find(r => r.tenant_id)?.tenant_id;

  useEffect(() => {
    if (tenantId) loadData();
  }, [tenantId, dateRange]);

  // CSAT pelo mesmo cálculo do Relatório de CSAT (% de satisfeitos em qualquer estilo de nota)
  const [csat, setCsat] = useState<number | null>(null);
  useEffect(() => {
    if (!tenantId) return;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    db.functions
      .invoke("csat-report", { body: { tenantId, days: parseInt(dateRange), tz } })
      .then(({ data, error }) => setCsat(error || !data?.success ? null : data.total?.csat ?? null));
  }, [tenantId, dateRange]);

  const loadData = async () => {
    if (!tenantId) return;
    setLoading(true);
    
    const startDate = subDays(new Date(), parseInt(dateRange));
    
    try {
      const ticketsRes = await db
        .from("tickets")
        .select("id, status, channel, created_at, closed_at, assigned_to, evaluation_score")
        .eq("tenant_id", tenantId)
        .gte("created_at", startDate.toISOString());

      const ticketData = ticketsRes.data || [];
      setTickets(ticketData);

      // Only fetch messages if we have tickets
      if (ticketData.length > 0) {
        const ticketIds = ticketData.map(t => t.id);
        // Fetch in batches to avoid query limits
        const batchSize = 100;
        let allMessages: Message[] = [];
        for (let i = 0; i < ticketIds.length; i += batchSize) {
          const batch = ticketIds.slice(i, i + batchSize);
          const { data } = await db
            .from("messages")
            .select("id, ticket_id, is_from_contact, created_at, sender_id")
            .in("ticket_id", batch);
          if (data) allMessages = allMessages.concat(data as Message[]);
        }
        setMessages(allMessages);
      } else {
        setMessages([]);
      }

      const agentsRes = await db
        .from("profiles")
        .select("id, full_name")
        .eq("tenant_id", tenantId);
      setAgents(agentsRes.data || []);
    } catch (err) {
      console.error("Error loading analytics data:", err);
    } finally {
      setLoading(false);
    }
  };

  // Cálculos de métricas
  const calculateFirstResponseTime = () => {
    const ticketsWithResponse: number[] = [];
    
    tickets.forEach(ticket => {
      const ticketMessages = messages.filter(m => m.ticket_id === ticket.id);
      const contactMessage = ticketMessages.find(m => m.is_from_contact);
      const agentMessage = ticketMessages.find(m => !m.is_from_contact && m.sender_id);
      
      if (contactMessage && agentMessage) {
        const contactTime = new Date(contactMessage.created_at).getTime();
        const agentTime = new Date(agentMessage.created_at).getTime();
        if (agentTime > contactTime) {
          ticketsWithResponse.push((agentTime - contactTime) / 1000 / 60); // minutos
        }
      }
    });
    
    if (ticketsWithResponse.length === 0) return 0;
    return Math.round(ticketsWithResponse.reduce((a, b) => a + b, 0) / ticketsWithResponse.length);
  };

  const calculateResolutionTime = () => {
    const closedTickets = tickets.filter(t => t.closed_at);
    if (closedTickets.length === 0) return 0;
    
    const times = closedTickets.map(t => {
      const created = new Date(t.created_at).getTime();
      const closed = new Date(t.closed_at!).getTime();
      return (closed - created) / 1000 / 60 / 60; // horas
    });
    
    return Math.round(times.reduce((a, b) => a + b, 0) / times.length * 10) / 10;
  };

  const firstResponseTime = calculateFirstResponseTime();
  const resolutionTime = calculateResolutionTime();
  const resolutionRate = tickets.length > 0 
    ? Math.round(tickets.filter(t => t.status === 'closed').length / tickets.length * 100)
    : 0;

  // Status distribution
  const ticketsByStatus = () => {
    const statusMap: Record<string, string> = { open: "Aberto", in_progress: "Em Atendimento", closed: "Resolvido", pending: "Pendente" };
    const counts: Record<string, number> = {};
    tickets.forEach(t => {
      const label = statusMap[t.status] || t.status;
      counts[label] = (counts[label] || 0) + 1;
    });
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  };

  // Dados para gráficos
  const ticketsByDay = () => {
    const days = parseInt(dateRange);
    const data = [];
    for (let i = days - 1; i >= 0; i--) {
      const date = subDays(new Date(), i);
      const dayStart = startOfDay(date);
      const dayEnd = endOfDay(date);
      const count = tickets.filter(t => {
        const created = new Date(t.created_at);
        return created >= dayStart && created <= dayEnd;
      }).length;
      data.push({
        date: format(date, 'dd/MM', { locale: ptBR }),
        tickets: count
      });
    }
    return data;
  };

  const ticketsByChannel = () => {
    const channels: Record<string, number> = {};
    tickets.forEach(t => {
      channels[t.channel] = (channels[t.channel] || 0) + 1;
    });
    return Object.entries(channels).map(([name, value]) => ({
      name: name.charAt(0).toUpperCase() + name.slice(1),
      value
    }));
  };

  const agentPerformance = () => {
    return agents.map(agent => {
      const agentTickets = tickets.filter(t => t.assigned_to === agent.id);
      const closedTickets = agentTickets.filter(t => t.status === 'closed');
      const evaluatedTickets = agentTickets.filter(t => t.evaluation_score);
      const avgScore = evaluatedTickets.length > 0
        ? evaluatedTickets.reduce((sum, t) => sum + (t.evaluation_score || 0), 0) / evaluatedTickets.length
        : 0;
      
      return {
        name: agent.full_name.split(' ')[0],
        fullName: agent.full_name,
        tickets: agentTickets.length,
        closed: closedTickets.length,
        rating: Math.round(avgScore * 10) / 10
      };
    }).filter(a => a.tickets > 0).sort((a, b) => b.tickets - a.tickets);
  };

  const hourlyHeatmap = () => {
    const hours = Array(24).fill(0);
    tickets.forEach(t => {
      const hour = new Date(t.created_at).getHours();
      hours[hour]++;
    });
    return hours.map((count, hour) => ({
      hour: `${hour.toString().padStart(2, '0')}:00`,
      tickets: count,
      intensity: Math.min(count / Math.max(...hours), 1)
    }));
  };

  return (
    <AppLayout>
      <div className="space-y-6 p-4 md:p-6">
        <div className="page-head flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">Relatórios</h1>
            <p className="text-muted-foreground">Métricas detalhadas de atendimento</p>
          </div>
          <Select value={dateRange} onValueChange={setDateRange}>
            <SelectTrigger className="w-[200px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="1">Hoje</SelectItem>
              <SelectItem value="2">Ontem</SelectItem>
              <SelectItem value="7">Últimos 7 dias</SelectItem>
              <SelectItem value="14">Últimos 14 dias</SelectItem>
              <SelectItem value="30">Últimos 30 dias</SelectItem>
              <SelectItem value="90">Este trimestre</SelectItem>
              <SelectItem value="365">Este ano</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* KPIs */}
        {analytics && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">Tempo Primeira Resposta</p>
                  <p className="text-3xl font-bold">{firstResponseTime} min</p>
                </div>
                <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center">
                  <Clock className="h-6 w-6 text-primary" />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">Tempo Médio Resolução</p>
                  <p className="text-3xl font-bold">{resolutionTime}h</p>
                </div>
                <div className="h-12 w-12 rounded-full bg-secondary/10 flex items-center justify-center">
                  <Timer className="h-6 w-6 text-secondary" />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">Satisfação (CSAT)</p>
                  <p className="text-3xl font-bold">{csat === null ? "—" : `${csat.toLocaleString("pt-BR")}%`}</p>
                </div>
                <div className="h-12 w-12 rounded-full bg-accent/10 flex items-center justify-center">
                  <Star className="h-6 w-6 text-accent" />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">Taxa de Resolução</p>
                  <p className="text-3xl font-bold">{resolutionRate}%</p>
                </div>
                <div className="h-12 w-12 rounded-full bg-green-500/10 flex items-center justify-center">
                  <CheckCircle className="h-6 w-6 text-green-500" />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
        )}

        <Tabs value={aba} onValueChange={setAba} className="space-y-4">
          <TabsList className="flex h-auto flex-wrap">
            {analytics && <TabsTrigger value="volume">Volume</TabsTrigger>}
            {analytics && <TabsTrigger value="channels">Canais</TabsTrigger>}
            <TabsTrigger value="agents">Agentes</TabsTrigger>
            {analytics && <TabsTrigger value="hours">Horários</TabsTrigger>}
            {analytics && <TabsTrigger value="performance">Desempenho</TabsTrigger>}
            {analytics && <TabsTrigger value="waba">WhatsApp oficial</TabsTrigger>}
            {analytics && <TabsTrigger value="ads">Anúncios</TabsTrigger>}
            <TabsTrigger value="export">Exportar</TabsTrigger>
          </TabsList>

          <TabsContent value="export">
            {exportTenantId ? (
              <div className="space-y-4">
                <ReportExporter tenantId={exportTenantId} tenantName={profile?.full_name || "Empresa"} />
                {(isSuperAdmin || roles.some((r) => r.tenant_id === exportTenantId && r.role === "tenant_admin")) && <BulkTickets tenantId={exportTenantId} />}
              </div>
            ) : (
              <Card><CardContent className="p-6 text-muted-foreground">Escolha uma empresa para exportar os relatórios.</CardContent></Card>
            )}
          </TabsContent>

          <TabsContent value="performance">
            {aba === "performance" && <ServiceReportPanel tenantId={tenantId} days={parseInt(dateRange)} view="performance" />}
          </TabsContent>

          <TabsContent value="waba">
            {aba === "waba" && <ServiceReportPanel tenantId={tenantId} days={parseInt(dateRange)} view="waba" />}
          </TabsContent>

          <TabsContent value="ads">
            {aba === "ads" && <AdsReportPanel tenantId={tenantId} days={parseInt(dateRange)} />}
          </TabsContent>

          <TabsContent value="volume">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <Card className="lg:col-span-2">
                <CardHeader>
                  <CardTitle className="flex items-center justify-between">
                    Volume de Tickets por Dia
                    <span className="text-sm font-normal text-muted-foreground">{tickets.length} total</span>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="h-[350px]">
                    {tickets.length === 0 ? (
                      <EmptyChart message="Nenhum atendimento no período selecionado" />
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={ticketsByDay()}>
                          <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                          <XAxis dataKey="date" className="text-xs" />
                          <YAxis className="text-xs" allowDecimals={false} />
                          <Tooltip 
                            contentStyle={{ 
                              backgroundColor: 'hsl(var(--card))', 
                              border: '1px solid hsl(var(--border))',
                              borderRadius: '8px'
                            }} 
                          />
                          <Area 
                            type="monotone" 
                            dataKey="tickets" 
                            stroke="hsl(var(--primary))" 
                            fill="hsl(var(--primary))" 
                            fillOpacity={0.2}
                            name="Tickets"
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Distribuição por Status</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="h-[350px]">
                    {ticketsByStatus().length === 0 ? (
                      <EmptyChart message="Nenhum dado disponível" />
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={ticketsByStatus()}
                            cx="50%"
                            cy="50%"
                            innerRadius={50}
                            outerRadius={80}
                            paddingAngle={2}
                            dataKey="value"
                            label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                          >
                            {ticketsByStatus().map((_, index) => (
                              <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                            ))}
                          </Pie>
                          <Tooltip />
                          <Legend />
                        </PieChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="channels">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Card>
                <CardHeader>
                  <CardTitle>Distribuição por Canal</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="h-[300px]">
                    {ticketsByChannel().length === 0 ? (
                      <EmptyChart message="Nenhum dado de canal disponível" />
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={ticketsByChannel()}
                            cx="50%"
                            cy="50%"
                            innerRadius={60}
                            outerRadius={100}
                            paddingAngle={2}
                            dataKey="value"
                            label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                          >
                            {ticketsByChannel().map((_, index) => (
                              <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                            ))}
                          </Pie>
                          <Tooltip />
                          <Legend />
                        </PieChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Tickets por Canal</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="h-[300px]">
                    {ticketsByChannel().length === 0 ? (
                      <EmptyChart message="Nenhum dado de canal disponível" />
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={ticketsByChannel()} layout="vertical">
                          <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                          <XAxis type="number" allowDecimals={false} />
                          <YAxis dataKey="name" type="category" width={100} />
                          <Tooltip />
                          <Bar dataKey="value" fill="hsl(var(--primary))" radius={[0, 4, 4, 0]} name="Tickets" />
                        </BarChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="agents" className="space-y-6">
            {analytics && (
            <Card>
              <CardHeader>
                <CardTitle>Performance por Agente</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="h-[400px]">
                  {agentPerformance().length === 0 ? (
                    <EmptyChart message="Nenhum agente com atendimentos no período" />
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={agentPerformance()}>
                        <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                        <XAxis dataKey="name" />
                        <YAxis yAxisId="left" orientation="left" allowDecimals={false} />
                        <YAxis yAxisId="right" orientation="right" domain={[0, 5]} />
                        <Tooltip 
                          contentStyle={{ 
                            backgroundColor: 'hsl(var(--card))', 
                            border: '1px solid hsl(var(--border))',
                            borderRadius: '8px'
                          }}
                          formatter={(value, name) => {
                            if (name === 'rating') return [`${value}/5`, 'Avaliação'];
                            return [value, name === 'tickets' ? 'Total' : 'Resolvidos'];
                          }}
                        />
                        <Legend />
                        <Bar yAxisId="left" dataKey="tickets" fill="hsl(var(--primary))" name="Total" radius={[4, 4, 0, 0]} />
                        <Bar yAxisId="left" dataKey="closed" fill="hsl(217,91%,60%)" name="Resolvidos" radius={[4, 4, 0, 0]} />
                        <Bar yAxisId="right" dataKey="rating" fill="hsl(45,93%,47%)" name="Avaliação" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </CardContent>
            </Card>
            )}
            {/* Detalhe por atendente: satisfação, tempos e tickets (antigo Relatórios de Agentes) */}
            <AgentReports embedded />
          </TabsContent>

          <TabsContent value="hours">
            <Card>
              <CardHeader>
                <CardTitle>Horários de Pico</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-12 gap-1">
                  {hourlyHeatmap().map((item, index) => (
                    <div
                      key={index}
                      className="aspect-square rounded flex items-center justify-center text-xs font-medium"
                      style={{
                        backgroundColor: `hsl(var(--primary) / ${0.1 + item.intensity * 0.9})`,
                        color: item.intensity > 0.5 ? 'white' : 'hsl(var(--foreground))'
                      }}
                      title={`${item.hour}: ${item.tickets} tickets`}
                    >
                      {item.hour.split(':')[0]}
                    </div>
                  ))}
                </div>
                <div className="flex justify-between mt-4 text-sm text-muted-foreground">
                  <span>Menos atendimentos</span>
                  <div className="flex gap-1">
                    {[0.1, 0.3, 0.5, 0.7, 0.9].map((opacity, i) => (
                      <div
                        key={i}
                        className="w-6 h-4 rounded"
                        style={{ backgroundColor: `hsl(var(--primary) / ${opacity})` }}
                      />
                    ))}
                  </div>
                  <span>Mais atendimentos</span>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
}
