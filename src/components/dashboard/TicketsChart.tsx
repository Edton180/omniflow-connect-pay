import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from "recharts";
import { fetchDashboardStats, weekday } from "@/hooks/useDashboardStats";
import { BarChart3 } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";

export const TicketsChart = () => {
  const { session, isSuperAdmin, effectiveTenantId } = useAuth();
  const [chartData, setChartData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (session?.user) {
      loadChartData();
    }
  }, [session, effectiveTenantId]);

  const loadChartData = async () => {
    try {
      if (!effectiveTenantId && !isSuperAdmin) return;
      const s = await fetchDashboardStats(effectiveTenantId || null);
      setChartData((s?.trend || []).map((d) => ({ name: weekday(d.date), Abertos: d.opened, Fechados: d.closed })));
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <Card className="gradient-card">
        <CardHeader>
          <CardTitle>Tickets nos Últimos 7 Dias</CardTitle>
          <CardDescription>Visualização de abertura e fechamento</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="h-[300px] flex items-center justify-center">
            <div className="animate-pulse text-muted-foreground">Carregando dados...</div>
          </div>
        </CardContent>
      </Card>
    );
  }

  const hasData = chartData.some(d => d.Abertos > 0 || d.Fechados > 0);

  return (
    <Card className="border-border/50 shadow-lg backdrop-blur-xs bg-card/95">
      <CardHeader>
        <CardTitle className="text-xl font-bold">Atendimento por tipo de canal</CardTitle>
        <CardDescription>Distribuição de tickets por canal nos últimos 7 dias</CardDescription>
      </CardHeader>
      <CardContent>
        {!hasData ? (
          <div className="h-[300px] flex items-center justify-center">
            <div className="text-center space-y-2">
              <BarChart3 className="h-12 w-12 text-muted-foreground/40 mx-auto" />
              <p className="text-muted-foreground text-sm">Sem dados para o período</p>
              <p className="text-muted-foreground/60 text-xs">Os dados aparecerão quando houver tickets registrados</p>
            </div>
          </div>
        ) : (
        <ResponsiveContainer width="100%" height={300}>
          <BarChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" className="stroke-muted/30" />
            <XAxis 
              dataKey="name" 
              className="text-xs" 
              tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 12 }}
              axisLine={{ stroke: "hsl(var(--border))" }}
            />
            <YAxis 
              className="text-xs"
              tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 12 }}
              axisLine={{ stroke: "hsl(var(--border))" }}
            />
            <Tooltip 
              contentStyle={{
                backgroundColor: "hsl(var(--card))",
                border: "1px solid hsl(var(--border))",
                borderRadius: "8px",
                boxShadow: "0 4px 12px rgba(0,0,0,0.1)",
              }}
              cursor={{ fill: "hsl(var(--muted)/0.1)" }}
            />
            <Legend 
              wrapperStyle={{ paddingTop: "20px" }}
              iconType="circle"
            />
            <Bar dataKey="Abertos" fill="hsl(var(--primary))" radius={[8, 8, 0, 0]} />
            <Bar dataKey="Fechados" fill="hsl(var(--secondary))" radius={[8, 8, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
        )}
      </CardContent>
    </Card>
  );
};
