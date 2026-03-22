import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from "recharts";
import { supabase } from "@/integrations/supabase/client";
import { BarChart3 } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";

export const TicketsChart = () => {
  const { session } = useAuth();
  const [chartData, setChartData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (session?.user) {
      loadChartData();
    }
  }, [session]);

  const loadChartData = async () => {
    try {
      const { data: userRole } = await supabase
        .from("user_roles")
        .select("tenant_id, role")
        .eq("user_id", session?.user?.id)
        .maybeSingle();

      const isSA = userRole?.role === "super_admin";
      const tenantFilter = userRole?.tenant_id;

      if (!tenantFilter && !isSA) {
        setLoading(false);
        return;
      }

      // Get tickets from last 7 days
      const last7Days = Array.from({ length: 7 }, (_, i) => {
        const date = new Date();
        date.setDate(date.getDate() - (6 - i));
        return date;
      });

      const data = await Promise.all(
        last7Days.map(async (date) => {
          const startOfDay = new Date(date);
          startOfDay.setHours(0, 0, 0, 0);
          const endOfDay = new Date(date);
          endOfDay.setHours(23, 59, 59, 999);

          let openQ = supabase
            .from("tickets")
            .select("*", { count: "exact", head: true })
            .gte("created_at", startOfDay.toISOString())
            .lte("created_at", endOfDay.toISOString())
            .eq("status", "open");
          if (tenantFilter) openQ = openQ.eq("tenant_id", tenantFilter);
          const { count: openCount } = await openQ;

          let closedQ = supabase
            .from("tickets")
            .select("*", { count: "exact", head: true })
            .gte("closed_at", startOfDay.toISOString())
            .lte("closed_at", endOfDay.toISOString())
            .eq("status", "closed");
          if (tenantFilter) closedQ = closedQ.eq("tenant_id", tenantFilter);
          const { count: closedCount } = await closedQ;

          return {
            name: date.toLocaleDateString("pt-BR", { weekday: "short" }),
            Abertos: openCount || 0,
            Fechados: closedCount || 0,
          };
        })
      );

      setChartData(data);
    } catch (error) {
      console.error("Error loading chart data:", error);
      setChartData([]);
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
    <Card className="border-border/50 shadow-lg backdrop-blur-sm bg-card/95">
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
