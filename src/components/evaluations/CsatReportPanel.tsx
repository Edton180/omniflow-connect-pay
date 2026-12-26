import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Loader2, MessageSquareQuote, Send, Smile, Star } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { db } from "@/lib/db";
import { useAuth } from "@/hooks/useAuth";

interface Row { responses: number; csat: number | null; happy: number; neutral: number; unhappy: number; average: number | null }
interface Group extends Row { id: string | null; name: string | null }
interface Report {
  total: Row & { sent: number; response_rate: number | null };
  months: (Row & { month: string })[];
  queues: Group[];
  agents: Group[];
  channels: Group[];
  comments: { ticket_id: string; score: number; scale: number; feedback: string; created_at: string; contact: string | null; agent: string | null }[];
}

const pct = (v: number | null) => (v === null ? "—" : `${v.toLocaleString("pt-BR")}%`);
const monthLabel = (m: string) => new Date(`${m}-15T12:00:00`).toLocaleDateString("pt-BR", { month: "short", year: "2-digit" });
const csatColor = (v: number | null) => (v === null ? "" : v >= 80 ? "text-green-600" : v >= 60 ? "text-yellow-600" : "text-red-600");

/** Relatório de CSAT: % de clientes satisfeitos no período, por mês, por equipe, atendente e canal. */
export default function CsatReportPanel() {
  const { effectiveTenantId } = useAuth();
  const [days, setDays] = useState("30");
  const [data, setData] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!effectiveTenantId) return;
    setLoading(true);
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    db.functions
      .invoke("csat-report", { body: { tenantId: effectiveTenantId, days: Number(days), tz } })
      .then(({ data: r, error }) => setData(error || !r?.success ? null : (r as Report)))
      .finally(() => setLoading(false));
  }, [effectiveTenantId, days]);

  const table = (title: string, rows: Group[], empty: string) => (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nome</TableHead>
              <TableHead className="text-right">Respostas</TableHead>
              <TableHead className="text-right">CSAT</TableHead>
              <TableHead className="text-right">Média (0–5)</TableHead>
              <TableHead className="text-right">Insatisfeitos</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id ?? "none"}>
                <TableCell>{r.name ?? empty}</TableCell>
                <TableCell className="text-right">{r.responses}</TableCell>
                <TableCell className={`text-right font-medium ${csatColor(r.csat)}`}>{pct(r.csat)}</TableCell>
                <TableCell className="text-right">{r.average?.toFixed(2) ?? "—"}</TableCell>
                <TableCell className="text-right">{r.unhappy}</TableCell>
              </TableRow>
            ))}
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-muted-foreground">Sem respostas no período</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          CSAT = % de clientes satisfeitos: nota máxima nas carinhas, 4 ou 5 em cinco, 9 ou 10 na nota de 0 a 10.
        </p>
        <Select value={days} onValueChange={setDays}>
          <SelectTrigger className="w-44" aria-label="Período">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="7">Últimos 7 dias</SelectItem>
            <SelectItem value="30">Últimos 30 dias</SelectItem>
            <SelectItem value="90">Últimos 90 dias</SelectItem>
            <SelectItem value="365">Últimos 12 meses</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {loading ? (
        <div className="flex h-40 items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      ) : !data ? (
        <p className="text-sm text-muted-foreground">Não foi possível carregar o relatório.</p>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium">CSAT geral</CardTitle>
                <Smile className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className={`text-2xl font-bold ${csatColor(data.total.csat)}`}>{pct(data.total.csat)}</div>
                <p className="text-xs text-muted-foreground">
                  {data.total.happy} satisfeitos · {data.total.neutral} neutros · {data.total.unhappy} insatisfeitos
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium">Média</CardTitle>
                <Star className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{data.total.average?.toFixed(2) ?? "—"}</div>
                <p className="text-xs text-muted-foreground">de 0 a 5, qualquer estilo de nota</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium">Respostas</CardTitle>
                <MessageSquareQuote className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{data.total.responses}</div>
                <p className="text-xs text-muted-foreground">no período</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium">Taxa de resposta</CardTitle>
                <Send className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{pct(data.total.response_rate)}</div>
                <p className="text-xs text-muted-foreground">{data.total.sent} pesquisas enviadas</p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">CSAT por mês</CardTitle>
              <CardDescription>Últimos 12 meses</CardDescription>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={data.months.map((m) => ({ ...m, label: monthLabel(m.month) }))}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" />
                  <YAxis domain={[0, 100]} unit="%" />
                  <Tooltip formatter={(v: number, _n, p: any) => [`${v}% (${p.payload.responses} respostas)`, "CSAT"]} />
                  <Bar dataKey="csat" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            {table("Por equipe", data.queues, "Sem equipe")}
            {table("Por atendente", data.agents, "Sem atendente (chatbot ou IA)")}
          </div>
          {table("Por canal", data.channels, "Canal não registrado")}

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Últimos comentários</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {data.comments.length === 0 && <p className="text-sm text-muted-foreground">Nenhum comentário no período.</p>}
              {data.comments.map((c) => (
                <div key={`${c.ticket_id}-${c.created_at}`} className="rounded-md border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>
                      {c.contact ?? "Cliente"} · nota {c.score}/{c.scale}
                      {c.agent ? ` · ${c.agent}` : ""}
                    </span>
                    <span>{new Date(c.created_at).toLocaleString("pt-BR")}</span>
                  </div>
                  <p className="mt-1 text-sm">{c.feedback}</p>
                </div>
              ))}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
