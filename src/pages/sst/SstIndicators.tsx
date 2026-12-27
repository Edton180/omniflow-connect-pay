/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Segurança do Trabalho › Indicadores: exames em dia, treinamentos, EPI, plano de ação, acidentes e
 * absenteísmo; saúde da população (idade e sexo, ASO, exames alterados, afastamentos por grupo da CID);
 * e o resumo para a diretoria escrito pela IA da empresa. As outras funções de IA ficam nas telas onde
 * o trabalho é feito (PCMSO, inventário de riscos, afastamentos).
 */
import { useCallback, useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/useAuth";
import { SstAiButton, SstAiHistoryButton } from "@/components/sst/SstAi";
import { db } from "@/lib/db";
import { fmtDate } from "@/lib/sst";
import { ASO_KINDS, ASO_RESULTS, type AsoKind } from "@/lib/sst-pcmso";
import { ACCIDENT_KINDS, LEAVE_REASONS, type AccidentKind, type LeaveReason } from "@/lib/sst-leaves";
import { toast } from "sonner";
import { BarChart3, Camera, ClipboardList, Copy, FileHeart, FileText, Gauge, History, Loader2, Sparkles, Stethoscope } from "lucide-react";

type Opt = { id: string; name: string; company_id?: string };
type Indicators = {
  from: string; to: string; lives: number;
  exams: { overdue: number; due_30: number; employees_overdue: number; compliance: number | null; performed: number; scheduled: number; missed: number };
  asos: Record<string, number>;
  trainings: { valid: number; expired: number; due_30: number; done: number };
  ppe: { delivered: number; unsigned: number; change_due: number };
  actions: { open: number; late: number; done: number };
  accidents: { total: number; by_kind: Record<string, number> };
  absence: { days: number; rate: number | null; active_now: number };
  monthly: { month: string; exams: number; asos: number; accidents: number; leave_days: number }[];
};
type Population = {
  from: string; to: string; no_birth_date: number;
  ages: { band: string; F: number; M: number; other: number }[];
  asos: { kind: AsoKind; result: keyof typeof ASO_RESULTS | null; n: number }[];
  altered: { exam: string; total: number; altered: number }[];
  cid_chapters: { chapter: string; name: string; leaves: number; days: number }[];
  sectors: { sector: string; leaves: number; days: number }[];
};
const PERIODS = [3, 6, 12, 24];

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.functions.invoke("sst-ai", { body });
  if (error) throw error;
  return data as T;
}
const msg = (e: unknown) => (e as Error)?.message || "Não foi possível concluir.";
const pct = (v: number | null | undefined) => (v == null ? "—" : `${String(v).replace(".", ",")}%`);
const monthLabel = (m: string) => { const [y, mm] = m.split("-"); return `${mm}/${y.slice(2)}`; };

function Kpi({ value, label, tone }: { value: string | number; label: string; tone?: "bad" | "warn" | "good" }) {
  const color = tone === "bad" ? "text-red-600 dark:text-red-400" : tone === "warn" ? "text-amber-600 dark:text-amber-400" : tone === "good" ? "text-emerald-600 dark:text-emerald-400" : "";
  return <Card><CardContent className="p-4"><div className={`text-2xl font-semibold ${color}`}>{value}</div><div className="text-sm text-muted-foreground">{label}</div></CardContent></Card>;
}

export default function SstIndicatorsPage() {
  const { effectiveTenantId } = useAuth();
  const tenant = effectiveTenantId ?? "";
  const [companies, setCompanies] = useState<Opt[]>([]);
  const [company, setCompany] = useState("all");
  const [months, setMonths] = useState(12);

  useEffect(() => {
    if (!tenant) return;
    db.from("sst_companies").select("id, name").eq("tenant_id", tenant).eq("is_active", true).order("name").then(({ data }) => setCompanies((data as Opt[]) ?? []));
  }, [tenant]);
  const cid = company === "all" ? "" : company;

  return (
    <AppLayout>
      <div className="p-4 md:p-8 space-y-6 max-w-7xl mx-auto">
        <PageHeader icon={BarChart3} title="Indicadores" description="Exames em dia, treinamentos, EPI, plano de ação, acidentes, absenteísmo e saúde da população."
          actions={<div className="flex flex-wrap items-center gap-2">
            <SstAiButton tenant={tenant} kind="summary" companyId={cid} months={months} variant="default" />
            <SstAiHistoryButton tenant={tenant} />
            <Select value={company} onValueChange={setCompany}><SelectTrigger className="w-64" aria-label="Empresa"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="all">Todas as empresas</SelectItem>{companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent></Select>
            <Select value={String(months)} onValueChange={(v) => setMonths(Number(v))}><SelectTrigger className="w-40" aria-label="Período"><SelectValue /></SelectTrigger>
              <SelectContent>{PERIODS.map((p) => <SelectItem key={p} value={String(p)}>Últimos {p} meses</SelectItem>)}</SelectContent></Select>
          </div>} />
        <Tabs defaultValue="indicators">
          <TabsList className="flex-wrap h-auto">
            <TabsTrigger value="indicators"><Gauge className="h-4 w-4 mr-1" />Indicadores</TabsTrigger>
            <TabsTrigger value="population"><FileHeart className="h-4 w-4 mr-1" />Saúde da população</TabsTrigger>
          </TabsList>
          <TabsContent value="indicators" className="mt-4"><IndicatorsTab tenant={tenant} company={cid} months={months} /></TabsContent>
          <TabsContent value="population" className="mt-4"><PopulationTab tenant={tenant} company={cid} months={months} /></TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
}

function useLoad<T>(tenant: string, body: Record<string, unknown>) {
  const [data, setData] = useState<T | null>(null);
  const key = JSON.stringify(body);
  useEffect(() => {
    if (!tenant) return;
    setData(null);
    call<T>({ ...JSON.parse(key), tenant_id: tenant }).then(setData).catch((e) => toast.error(msg(e)));
  }, [tenant, key]);
  return data;
}

function IndicatorsTab({ tenant, company, months }: { tenant: string; company: string; months: number }) {
  const d = useLoad<Indicators>(tenant, { action: "indicators", company_id: company, months });
  if (!d) return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin" /></div>;
  const series = d.monthly.map((m) => ({ ...m, label: monthLabel(m.month) }));
  const asos = Object.values(d.asos).reduce((a, b) => a + b, 0);
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">De {fmtDate(d.from)} a {fmtDate(d.to)}. {d.lives} vidas ativas.</p>
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi value={pct(d.exams.compliance)} label={`funcionários com exames em dia (${d.exams.employees_overdue} com exame vencido)`} tone={d.exams.compliance == null ? undefined : d.exams.compliance >= 90 ? "good" : d.exams.compliance >= 70 ? "warn" : "bad"} />
        <Kpi value={d.exams.due_30} label="exames vencendo em 30 dias" tone={d.exams.due_30 ? "warn" : undefined} />
        <Kpi value={pct(d.absence.rate)} label={`absenteísmo (${d.absence.days} dias de afastamento, ${d.absence.active_now} afastados hoje)`} />
        <Kpi value={d.accidents.total} label={`acidentes no período${Object.keys(d.accidents.by_kind).length ? ` (${Object.entries(d.accidents.by_kind).map(([k, n]) => `${(ACCIDENT_KINDS[k as AccidentKind] ?? k).toLowerCase()}: ${n}`).join(", ")})` : ""}`} tone={d.accidents.total ? "bad" : "good"} />
        <Kpi value={asos} label={`ASO emitidos${asos ? ` (${Object.entries(d.asos).map(([k, n]) => `${ASO_RESULTS[k as keyof typeof ASO_RESULTS]?.label.toLowerCase() ?? k}: ${n}`).join(", ")})` : ""}`} />
        <Kpi value={`${d.trainings.valid} / ${d.trainings.expired}`} label={`certificados válidos / vencidos (${d.trainings.due_30} vencem em 30 dias)`} tone={d.trainings.expired ? "warn" : undefined} />
        <Kpi value={d.ppe.delivered} label={`EPI entregues (${d.ppe.unsigned} sem assinatura, ${d.ppe.change_due} na hora da troca)`} tone={d.ppe.unsigned ? "warn" : undefined} />
        <Kpi value={`${d.actions.open} / ${d.actions.late}`} label={`ações abertas / atrasadas (${d.actions.done} concluídas no período)`} tone={d.actions.late ? "bad" : undefined} />
      </div>
      <div className="grid lg:grid-cols-2 gap-4">
        <Card><CardHeader><CardTitle className="text-base">Exames e ASO por mês</CardTitle><CardDescription>Exames feitos: {d.exams.performed}. Agendados à frente: {d.exams.scheduled}. Faltas: {d.exams.missed}.</CardDescription></CardHeader>
          <CardContent><ResponsiveContainer width="100%" height={260}><BarChart data={series}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="label" /><YAxis allowDecimals={false} /><Tooltip labelStyle={{ color: "#000" }} /><Legend />
            <Bar dataKey="exams" name="Exames" fill="#3b82f6" /><Bar dataKey="asos" name="ASO" fill="#10b981" /></BarChart></ResponsiveContainer></CardContent></Card>
        <Card><CardHeader><CardTitle className="text-base">Afastamentos e acidentes por mês</CardTitle><CardDescription>Dias de afastamento dentro de cada mês.</CardDescription></CardHeader>
          <CardContent><ResponsiveContainer width="100%" height={260}><BarChart data={series}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="label" /><YAxis allowDecimals={false} /><Tooltip labelStyle={{ color: "#000" }} /><Legend />
            <Bar dataKey="leave_days" name="Dias de afastamento" fill="#f59e0b" /><Bar dataKey="accidents" name="Acidentes" fill="#ef4444" /></BarChart></ResponsiveContainer></CardContent></Card>
      </div>
    </div>
  );
}

function PopulationTab({ tenant, company, months }: { tenant: string; company: string; months: number }) {
  const d = useLoad<Population>(tenant, { action: "population", company_id: company, months });
  if (!d) return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin" /></div>;
  const asoRows = Object.entries(d.asos.reduce<Record<string, Record<string, number>>>((acc, r) => { (acc[r.kind] ??= {})[r.result ?? "—"] = r.n; return acc; }, {}));
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Retrato de saúde de quem está ativo, com exames e afastamentos de {fmtDate(d.from)} a {fmtDate(d.to)}. Só números, sem nomes.</p>
      <div className="grid lg:grid-cols-2 gap-4">
        <Card><CardHeader><CardTitle className="text-base">Idade e sexo</CardTitle>{d.no_birth_date > 0 && <CardDescription>{d.no_birth_date} sem data de nascimento.</CardDescription>}</CardHeader>
          <CardContent><ResponsiveContainer width="100%" height={240}><BarChart data={d.ages}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="band" /><YAxis allowDecimals={false} /><Tooltip labelStyle={{ color: "#000" }} /><Legend />
            <Bar dataKey="F" name="Feminino" stackId="s" fill="#ec4899" /><Bar dataKey="M" name="Masculino" stackId="s" fill="#3b82f6" /><Bar dataKey="other" name="Não informado" stackId="s" fill="#9ca3af" /></BarChart></ResponsiveContainer></CardContent></Card>
        <Card><CardHeader><CardTitle className="text-base">Resultado dos ASO</CardTitle></CardHeader><CardContent className="p-0"><Table>
          <TableHeader><TableRow><TableHead>Tipo</TableHead><TableHead>Apto</TableHead><TableHead>Com restrição</TableHead><TableHead>Inapto</TableHead></TableRow></TableHeader>
          <TableBody>{asoRows.length ? asoRows.map(([k, r]) => <TableRow key={k}><TableCell>{ASO_KINDS[k as AsoKind] ?? k}</TableCell><TableCell>{r.apto ?? 0}</TableCell><TableCell>{r.apto_restricao ?? 0}</TableCell><TableCell>{r.inapto ?? 0}</TableCell></TableRow>)
            : <TableRow><TableCell colSpan={4} className="text-sm text-muted-foreground">Nenhum ASO emitido no período.</TableCell></TableRow>}</TableBody></Table></CardContent></Card>
      </div>
      <div className="grid lg:grid-cols-2 gap-4">
        <Card><CardHeader><CardTitle className="text-base">Afastamentos por grupo de doença (CID-10)</CardTitle></CardHeader><CardContent className="p-0"><Table>
          <TableHeader><TableRow><TableHead>Capítulo</TableHead><TableHead>Afastamentos</TableHead><TableHead>Dias</TableHead></TableRow></TableHeader>
          <TableBody>{d.cid_chapters.length ? d.cid_chapters.map((c) => <TableRow key={c.chapter}><TableCell><span className="font-medium">{c.chapter}</span> · {c.name}</TableCell><TableCell>{c.leaves}</TableCell><TableCell>{c.days}</TableCell></TableRow>)
            : <TableRow><TableCell colSpan={3} className="text-sm text-muted-foreground">Nenhum afastamento no período.</TableCell></TableRow>}</TableBody></Table></CardContent></Card>
        <Card><CardHeader><CardTitle className="text-base">Exames alterados</CardTitle></CardHeader><CardContent className="p-0"><Table>
          <TableHeader><TableRow><TableHead>Exame</TableHead><TableHead>Feitos</TableHead><TableHead>Alterados</TableHead></TableRow></TableHeader>
          <TableBody>{d.altered.length ? d.altered.map((a) => <TableRow key={a.exam}><TableCell>{a.exam}</TableCell><TableCell>{a.total}</TableCell><TableCell>{a.altered ? <Badge variant="outline" className="bg-amber-500/15">{a.altered} ({Math.round(100 * a.altered / a.total)}%)</Badge> : 0}</TableCell></TableRow>)
            : <TableRow><TableCell colSpan={3} className="text-sm text-muted-foreground">Nenhum exame no período.</TableCell></TableRow>}</TableBody></Table></CardContent></Card>
      </div>
      {d.sectors.length > 0 && <Card><CardHeader><CardTitle className="text-base">Setores com mais dias de afastamento</CardTitle></CardHeader><CardContent className="p-0"><Table>
        <TableHeader><TableRow><TableHead>Setor</TableHead><TableHead>Afastamentos</TableHead><TableHead>Dias</TableHead></TableRow></TableHeader>
        <TableBody>{d.sectors.map((s) => <TableRow key={s.sector}><TableCell>{s.sector}</TableCell><TableCell>{s.leaves}</TableCell><TableCell>{s.days}</TableCell></TableRow>)}</TableBody></Table></CardContent></Card>}
    </div>
  );
}
