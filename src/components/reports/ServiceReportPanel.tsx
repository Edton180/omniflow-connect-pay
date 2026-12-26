import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Loader2 } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { db } from "@/lib/db";

interface Quality {
  id: string | null;
  name: string | null;
  tickets: number;
  closed: number;
  answered: number;
  median_wait: number | null;
  median_duration: number | null;
  csat: number | null;
  evaluations: number;
}
interface Usage { id: string | null; name: string | null; messages: number; billable: number; cost: number }
export interface ServiceReport {
  days: number;
  capacity: { date: string; opened: number; closed: number }[];
  totals: Omit<Quality, "id" | "name"> & { truncated: boolean };
  queues: Quality[];
  agents: Quality[];
  waba: { currency: string; total: { messages: number; billable: number; cost: number }; categories: Usage[]; channels: Usage[]; queues: Usage[]; authors: Usage[] };
}

/** Segundos em "45 s", "12 min", "3 h 20 min" ou "2 d 4 h". */
export const duration = (s: number | null) => {
  if (s === null) return "—";
  if (s < 60) return `${s} s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 48) return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
  return `${Math.floor(h / 24)} d ${h % 24} h`;
};

const dayLabel = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });

export function useServiceReport(tenantId: string | undefined | null, days: number) {
  const [data, setData] = useState<ServiceReport | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!tenantId) return;
    setLoading(true);
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    db.functions
      .invoke("service-report", { body: { tenantId, days, tz } })
      .then(({ data: r, error }) => setData(error || !r?.success ? null : (r as ServiceReport)))
      .finally(() => setLoading(false));
  }, [tenantId, days]);
  return { data, loading };
}

function Kpi({ title, value, hint }: { title: string; value: string; hint: string }) {
  return (
    <Card>
      <CardContent className="p-6">
        <p className="text-sm text-muted-foreground">{title}</p>
        <p className="text-3xl font-bold">{value}</p>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </CardContent>
    </Card>
  );
}

function QualityTable({ title, rows, empty }: { title: string; rows: Quality[]; empty: string }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nome</TableHead>
              <TableHead className="text-right">Atendimentos</TableHead>
              <TableHead className="text-right">Encerrados</TableHead>
              <TableHead className="text-right">1ª resposta (mediana)</TableHead>
              <TableHead className="text-right">Duração (mediana)</TableHead>
              <TableHead className="text-right">CSAT</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id ?? "none"}>
                <TableCell>{r.name ?? empty}</TableCell>
                <TableCell className="text-right">{r.tickets}</TableCell>
                <TableCell className="text-right">{r.closed}</TableCell>
                <TableCell className="text-right">{duration(r.median_wait)}</TableCell>
                <TableCell className="text-right">{duration(r.median_duration)}</TableCell>
                <TableCell className="text-right">{r.csat === null ? "—" : `${r.csat.toLocaleString("pt-BR")}%`}</TableCell>
              </TableRow>
            ))}
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-muted-foreground">Sem atendimentos no período</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

function UsageTable({ title, rows, empty, money }: { title: string; rows: Usage[]; empty: string; money: (v: number) => string }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nome</TableHead>
              <TableHead className="text-right">Mensagens</TableHead>
              <TableHead className="text-right">Cobradas</TableHead>
              <TableHead className="text-right">Custo estimado</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id ?? "none"}>
                <TableCell>{r.name ?? empty}</TableCell>
                <TableCell className="text-right">{r.messages}</TableCell>
                <TableCell className="text-right">{r.billable}</TableCell>
                <TableCell className="text-right">{money(r.cost)}</TableCell>
              </TableRow>
            ))}
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="text-center text-muted-foreground">Nenhuma mensagem do WhatsApp oficial no período</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

/**
 * Relatórios › Desempenho (capacidade, medianas e qualidade por equipe e atendente) e
 * Relatórios › WhatsApp oficial (consumo por categoria, número, equipe e autor).
 */
export default function ServiceReportPanel({ tenantId, days, view }: { tenantId: string | undefined | null; days: number; view: "performance" | "waba" }) {
  const { data, loading } = useServiceReport(tenantId, days);

  if (loading) {
    return (
      <div className="flex h-40 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }
  if (!data) return <p className="text-sm text-muted-foreground">Não foi possível carregar o relatório.</p>;

  if (view === "waba") {
    const money = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: data.waba.currency || "USD" });
    return (
      <div className="space-y-4">
        <div className="grid gap-4 md:grid-cols-3">
          <Kpi title="Mensagens do WhatsApp oficial" value={String(data.waba.total.messages)} hint="contadas pela Meta no período" />
          <Kpi title="Cobradas" value={String(data.waba.total.billable)} hint="as demais entram na franquia ou são grátis" />
          <Kpi title="Custo estimado" value={money(data.waba.total.cost)} hint="pelos preços de Canais › Custos do WhatsApp" />
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <UsageTable title="Por categoria" rows={data.waba.categories} empty="Sem categoria" money={money} />
          <UsageTable title="Por número" rows={data.waba.channels} empty="Número removido" money={money} />
          <UsageTable title="Por equipe" rows={data.waba.queues} empty="Sem equipe" money={money} />
          <UsageTable title="Por autor" rows={data.waba.authors} empty="Automático (disparo, chatbot ou IA)" money={money} />
        </div>
      </div>
    );
  }

  const t = data.totals;
  const growth = data.capacity.reduce((s, d) => s + d.opened - d.closed, 0);
  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-4">
        <Kpi title="1ª resposta (mediana)" value={duration(t.median_wait)} hint={`${t.answered} de ${t.tickets} atendimentos respondidos por um atendente`} />
        <Kpi title="Duração (mediana)" value={duration(t.median_duration)} hint={`${t.closed} atendimentos encerrados`} />
        <Kpi title="Capacidade" value={growth > 0 ? `+${growth}` : String(growth)} hint={growth > 0 ? "entraram mais atendimentos do que saíram" : "a equipe deu conta da entrada"} />
        <Kpi title="CSAT" value={t.csat === null ? "—" : `${t.csat.toLocaleString("pt-BR")}%`} hint={`${t.evaluations} avaliações no período`} />
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Capacidade: novos x encerrados por dia</CardTitle>
          <CardDescription>Mediana: metade dos atendimentos foi mais rápida que o número mostrado, sem distorção dos casos esquecidos abertos.</CardDescription>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={data.capacity.map((d) => ({ ...d, label: dayLabel(d.date) }))}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" />
              <YAxis allowDecimals={false} />
              <Tooltip />
              <Legend />
              <Bar dataKey="opened" name="Novos" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
              <Bar dataKey="closed" name="Encerrados" fill="#22c55e" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>
      <QualityTable title="Qualidade por equipe" rows={data.queues} empty="Sem equipe" />
      <QualityTable title="Qualidade por atendente" rows={data.agents} empty="Sem atendente (chatbot ou IA)" />
      {t.truncated && <p className="text-xs text-muted-foreground">Período muito grande: as medianas usam os 20 mil atendimentos mais recentes.</p>}
    </div>
  );
}
