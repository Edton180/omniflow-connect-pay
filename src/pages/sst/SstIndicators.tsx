/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Segurança do Trabalho › Indicadores e IA: exames em dia, treinamentos, EPI, plano de ação, acidentes e
 * absenteísmo; saúde da população (idade e sexo, ASO, exames alterados, afastamentos por grupo da CID);
 * e o assistente de IA (exames do cargo, rascunho do PCMSO, riscos vistos em foto, leitura de atestado e
 * resumo para a empresa), com a chave de IA da própria empresa.
 */
import { useCallback, useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { fmtDate } from "@/lib/sst";
import { HAZARD_TYPES } from "@/lib/sst-risk";
import { ASO_KINDS, ASO_RESULTS, type AsoKind } from "@/lib/sst-pcmso";
import { ACCIDENT_KINDS, LEAVE_REASONS, type AccidentKind, type LeaveReason } from "@/lib/sst-leaves";
import { blobToDataUrl, shrinkPhoto } from "@/lib/sst-portal";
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
type ExamSug = { exam_id: string | null; name: string; periodic_months: number; on_admission: boolean; on_return: boolean; on_change: boolean; on_dismissal: boolean; reason: string; exists: boolean };
type RiskSug = { hazard_type: string; hazard: string; source: string; damage: string; probability: number | null; severity: number | null; controls: string; epi: string };
type Atestado = { cid: string | null; days: number | null; starts_on: string | null; issued_on: string | null; doctor: string | null; crm: string | null; legible: boolean; notes: string };
type Run = { id: string; kind: string; title: string; company: string | null; output: any; provider: string | null; model: string | null; author: string | null; created_at: string };

const KIND_LABEL: Record<string, string> = { exams: "Exames do cargo", pcmso: "Rascunho do PCMSO", photo: "Foto do ambiente", atestado: "Atestado", summary: "Resumo" };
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
        <PageHeader icon={BarChart3} title="Indicadores e IA" description="Exames em dia, treinamentos, EPI, plano de ação, acidentes, absenteísmo, saúde da população e o assistente de IA."
          actions={<div className="flex flex-wrap gap-2">
            <Select value={company} onValueChange={setCompany}><SelectTrigger className="w-64" aria-label="Empresa"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="all">Todas as empresas</SelectItem>{companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent></Select>
            <Select value={String(months)} onValueChange={(v) => setMonths(Number(v))}><SelectTrigger className="w-40" aria-label="Período"><SelectValue /></SelectTrigger>
              <SelectContent>{PERIODS.map((p) => <SelectItem key={p} value={String(p)}>Últimos {p} meses</SelectItem>)}</SelectContent></Select>
          </div>} />
        <Tabs defaultValue="indicators">
          <TabsList className="flex-wrap h-auto">
            <TabsTrigger value="indicators"><Gauge className="h-4 w-4 mr-1" />Indicadores</TabsTrigger>
            <TabsTrigger value="population"><FileHeart className="h-4 w-4 mr-1" />Saúde da população</TabsTrigger>
            <TabsTrigger value="ai"><Sparkles className="h-4 w-4 mr-1" />Assistente de IA</TabsTrigger>
            <TabsTrigger value="history"><History className="h-4 w-4 mr-1" />Histórico da IA</TabsTrigger>
          </TabsList>
          <TabsContent value="indicators" className="mt-4"><IndicatorsTab tenant={tenant} company={cid} months={months} /></TabsContent>
          <TabsContent value="population" className="mt-4"><PopulationTab tenant={tenant} company={cid} months={months} /></TabsContent>
          <TabsContent value="ai" className="mt-4"><AssistantTab tenant={tenant} companies={companies} company={cid} months={months} /></TabsContent>
          <TabsContent value="history" className="mt-4"><HistoryTab tenant={tenant} /></TabsContent>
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

function AssistantTab({ tenant, companies, company, months }: { tenant: string; companies: Opt[]; company: string; months: number }) {
  const [tool, setTool] = useState("exams");
  const [roles, setRoles] = useState<Opt[]>([]);
  const [sectors, setSectors] = useState<Opt[]>([]);
  const [employees, setEmployees] = useState<Opt[]>([]);
  const [comp, setComp] = useState(company);
  const [role, setRole] = useState("");
  const [sector, setSector] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ kind: string; data: any } | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());

  useEffect(() => { if (company) setComp(company); }, [company]);
  useEffect(() => {
    if (!tenant || !comp) { setRoles([]); setSectors([]); setEmployees([]); return; }
    Promise.all([
      db.from("sst_roles").select("id, name").eq("company_id", comp).eq("is_active", true).order("name"),
      db.from("sst_sectors").select("id, name").eq("company_id", comp).eq("is_active", true).order("name"),
      db.from("sst_employees").select("id, name, company_id").eq("company_id", comp).neq("status", "dismissed").order("name"),
    ]).then(([r, s, e]) => { setRoles((r.data as Opt[]) ?? []); setSectors((s.data as Opt[]) ?? []); setEmployees((e.data as Opt[]) ?? []); });
  }, [tenant, comp]);

  const run = async (body: Record<string, unknown>, kind: string) => {
    setBusy(true); setResult(null);
    try {
      const r = await call<{ result: any }>({ ...body, tenant_id: tenant });
      setResult({ kind, data: r.result });
      setPicked(new Set((kind === "exams" ? (r.result.exams as ExamSug[]).map((e, i) => (e.exam_id && !e.exists ? i : -1)) : kind === "photo" ? (r.result.risks as RiskSug[]).map((_, i) => i) : []).filter((i) => i >= 0)));
    } catch (e) { toast.error(msg(e)); } finally { setBusy(false); }
  };
  const photo = async (file: File | undefined, kind: "photo" | "atestado") => {
    if (!file) return;
    const image = file.type === "application/pdf" ? await blobToDataUrl(file) : await shrinkPhoto(file);
    run(kind === "photo" ? { action: "photo", company_id: comp, sector_id: sector, image } : { action: "atestado", image }, kind);
  };
  const toggle = (i: number) => setPicked((p) => { const n = new Set(p); if (n.has(i)) n.delete(i); else n.add(i); return n; });
  const apply = async () => {
    if (!result) return;
    setBusy(true);
    try {
      if (result.kind === "exams") {
        const r = await call<{ added: number }>({ action: "apply_exams", tenant_id: tenant, company_id: comp, role_id: role, items: (result.data.exams as ExamSug[]).filter((_, i) => picked.has(i)) });
        toast.success(`${r.added} exame(s) incluído(s) no PCMSO do cargo.`);
      } else {
        const r = await call<{ added: number }>({ action: "add_risks", tenant_id: tenant, company_id: comp, sector_id: sector, items: (result.data.risks as RiskSug[]).filter((_, i) => picked.has(i)) });
        toast.success(`${r.added} risco(s) incluído(s) no inventário.`);
      }
      setResult(null);
    } catch (e) { toast.error(msg(e)); } finally { setBusy(false); }
  };

  const tools: [string, string, typeof Sparkles][] = [["exams", "Exames do cargo", Stethoscope], ["pcmso", "Rascunho do PCMSO", FileText], ["photo", "Riscos na foto", Camera], ["atestado", "Ler atestado", ClipboardList], ["summary", "Resumo para a empresa", Sparkles]];
  return (
    <div className="space-y-4">
      <Card><CardHeader><CardTitle className="text-base">O que a IA vai fazer?</CardTitle>
        <CardDescription>Usa a chave cadastrada em Chatbot › Provedores de IA. É sempre sugestão: confira antes de aplicar. Nomes e CPF não são enviados; fotos e atestados vão ao provedor de IA.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2">{tools.map(([k, l, Icon]) => <Button key={k} variant={tool === k ? "default" : "outline"} size="sm" onClick={() => { setTool(k); setResult(null); }}><Icon className="h-4 w-4 mr-1" />{l}</Button>)}</div>
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1"><Label>Empresa{tool === "atestado" ? " (para lançar o afastamento)" : ""}</Label><Select value={comp || (tool === "summary" ? "all" : "")} onValueChange={(v) => setComp(v === "all" ? "" : v)}><SelectTrigger className="w-64" aria-label="Empresa atendida"><SelectValue placeholder="Escolha" /></SelectTrigger>
              <SelectContent>{tool === "summary" && <SelectItem value="all">Todas as empresas</SelectItem>}{companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent></Select></div>
            {tool === "exams" && <div className="space-y-1"><Label>Cargo</Label><Select value={role} onValueChange={setRole}><SelectTrigger className="w-56" aria-label="Cargo"><SelectValue placeholder="Escolha" /></SelectTrigger>
              <SelectContent>{roles.map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}</SelectContent></Select></div>}
            {tool === "photo" && <div className="space-y-1"><Label>Setor</Label><Select value={sector || "none"} onValueChange={(v) => setSector(v === "none" ? "" : v)}><SelectTrigger className="w-56" aria-label="Setor"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="none">Sem setor</SelectItem>{sectors.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent></Select></div>}
            {tool === "exams" && <Button disabled={busy || !comp || !role} onClick={() => run({ action: "exams", company_id: comp, role_id: role }, "exams")}>{busy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Sparkles className="h-4 w-4 mr-2" />}Sugerir exames</Button>}
            {tool === "pcmso" && <Button disabled={busy || !comp} onClick={() => run({ action: "pcmso", company_id: comp }, "pcmso")}>{busy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Sparkles className="h-4 w-4 mr-2" />}Escrever rascunho</Button>}
            {tool === "summary" && <Button disabled={busy} onClick={() => run({ action: "summary", company_id: comp, months }, "summary")}>{busy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Sparkles className="h-4 w-4 mr-2" />}Gerar resumo</Button>}
            {(tool === "photo" || tool === "atestado") && <div className="space-y-1"><Label htmlFor="ai-file">{tool === "photo" ? "Foto do ambiente" : "Foto ou PDF do atestado"}</Label>
              <Input id="ai-file" type="file" accept={tool === "photo" ? "image/*" : "image/*,application/pdf"} className="w-72" disabled={busy || (tool === "photo" && !comp)} onChange={(e) => { photo(e.target.files?.[0], tool as "photo" | "atestado"); e.target.value = ""; }} /></div>}
            {busy && (tool === "photo" || tool === "atestado") && <Loader2 className="h-5 w-5 animate-spin mb-2" />}
          </div>
        </CardContent></Card>
      {result && <ResultCard result={result} picked={picked} toggle={toggle} apply={apply} busy={busy} employees={employees} companyId={comp} tenant={tenant} />}
    </div>
  );
}

function ResultCard({ result, picked, toggle, apply, busy, employees, companyId, tenant, readOnly = false }: { result: { kind: string; data: any }; picked: Set<number>; toggle: (i: number) => void; apply: () => void; busy: boolean; employees: Opt[]; companyId: string; tenant: string; readOnly?: boolean }) {
  const d = result.data;
  const copyText = (t: string) => navigator.clipboard.writeText(t).then(() => toast.success("Copiado."));
  if (result.kind === "exams") return (
    <Card><CardHeader><CardTitle className="text-base">Exames sugeridos</CardTitle>{d.notes && <CardDescription>{d.notes}</CardDescription>}</CardHeader><CardContent className="space-y-3">
      <Table><TableHeader><TableRow><TableHead className="w-10" /><TableHead>Exame</TableHead><TableHead>Quando</TableHead><TableHead>Por quê</TableHead></TableRow></TableHeader>
        <TableBody>{(d.exams as ExamSug[]).map((e, i) => <TableRow key={i}>
          <TableCell>{!readOnly && <Checkbox checked={picked.has(i)} disabled={!e.exam_id || e.exists} onCheckedChange={() => toggle(i)} aria-label={`Incluir ${e.name}`} />}</TableCell>
          <TableCell className="font-medium">{e.name}{!e.exam_id && <Badge variant="outline" className="ml-2">fora do catálogo</Badge>}{e.exists && <Badge variant="outline" className="ml-2">já previsto</Badge>}</TableCell>
          <TableCell className="text-sm">{[e.on_admission && "admissional", e.periodic_months ? `a cada ${e.periodic_months} meses` : null, e.on_return && "retorno", e.on_change && "mudança de risco", e.on_dismissal && "demissional"].filter(Boolean).join(", ")}</TableCell>
          <TableCell className="text-sm text-muted-foreground">{e.reason}</TableCell></TableRow>)}</TableBody></Table>
      {!readOnly && <Button disabled={busy || picked.size === 0} onClick={apply}>Incluir {picked.size} no PCMSO do cargo</Button>}
    </CardContent></Card>
  );
  if (result.kind === "photo") return (
    <Card><CardHeader><CardTitle className="text-base">Riscos vistos na foto</CardTitle>{d.observations && <CardDescription>{d.observations}</CardDescription>}</CardHeader><CardContent className="space-y-3">
      <Table><TableHeader><TableRow><TableHead className="w-10" /><TableHead>Perigo</TableHead><TableHead>Probabilidade × severidade</TableHead><TableHead>Controle e EPI</TableHead></TableRow></TableHeader>
        <TableBody>{(d.risks as RiskSug[]).map((r, i) => <TableRow key={i}>
          <TableCell>{!readOnly && <Checkbox checked={picked.has(i)} onCheckedChange={() => toggle(i)} aria-label={`Incluir ${r.hazard}`} />}</TableCell>
          <TableCell><Badge style={{ background: HAZARD_TYPES[r.hazard_type]?.color, color: "#fff" }}>{HAZARD_TYPES[r.hazard_type]?.label}</Badge> <span className="font-medium">{r.hazard}</span><div className="text-xs text-muted-foreground">{[r.source, r.damage].filter(Boolean).join(" · ")}</div></TableCell>
          <TableCell className="text-sm">{r.probability ? d.probability_labels[r.probability - 1] : "—"} × {r.severity ? d.severity_labels[r.severity - 1] : "—"}</TableCell>
          <TableCell className="text-sm">{r.controls}{r.epi && <div className="text-xs text-muted-foreground">EPI: {r.epi}</div>}</TableCell></TableRow>)}</TableBody></Table>
      {!readOnly && <Button disabled={busy || picked.size === 0} onClick={apply}>Incluir {picked.size} no inventário de riscos</Button>}
    </CardContent></Card>
  );
  if (result.kind === "pcmso") {
    const text = (d.sections as { title: string; body: string }[]).map((s) => `${s.title}\n\n${s.body}`).join("\n\n");
    return <Card><CardHeader className="flex flex-row items-start justify-between gap-2"><div><CardTitle className="text-base">Rascunho do PCMSO</CardTitle>{d.notes && <CardDescription>{d.notes}</CardDescription>}</div>
      <Button variant="outline" size="sm" onClick={() => copyText(text)}><Copy className="h-4 w-4 mr-1" />Copiar</Button></CardHeader>
      <CardContent className="space-y-4">{(d.sections as { title: string; body: string }[]).map((s, i) => <div key={i}><h3 className="font-semibold">{s.title}</h3><p className="text-sm whitespace-pre-wrap">{s.body}</p></div>)}</CardContent></Card>;
  }
  if (result.kind === "summary") return (
    <Card><CardHeader className="flex flex-row items-start justify-between gap-2"><div><CardTitle className="text-base">{d.headline || "Resumo"}</CardTitle></div>
      <Button variant="outline" size="sm" onClick={() => copyText(`${d.headline}\n\n${d.text}\n\n${(d.actions as string[]).map((a) => `- ${a}`).join("\n")}`)}><Copy className="h-4 w-4 mr-1" />Copiar</Button></CardHeader>
      <CardContent className="space-y-3"><p className="text-sm whitespace-pre-wrap">{d.text}</p>
        {(d.actions as string[]).length > 0 && <div><h3 className="font-semibold text-sm">Ações prioritárias</h3><ul className="list-disc pl-5 text-sm">{(d.actions as string[]).map((a, i) => <li key={i}>{a}</li>)}</ul></div>}</CardContent></Card>
  );
  return <AtestadoCard a={d as Atestado} employees={employees} companyId={readOnly ? "" : companyId} tenant={tenant} readOnly={readOnly} />;
}

function AtestadoCard({ a, employees, companyId, tenant, readOnly }: { a: Atestado; employees: Opt[]; companyId: string; tenant: string; readOnly?: boolean }) {
  const [emp, setEmp] = useState("");
  const [reason, setReason] = useState<LeaveReason>("doenca");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!a.starts_on || !a.days) return;
    setBusy(true);
    const end = new Date(a.starts_on + "T12:00:00"); end.setDate(end.getDate() + a.days - 1);
    const { error } = await db.from("sst_leaves").insert({ tenant_id: tenant, company_id: companyId, employee_id: emp, reason, cid: a.cid, starts_on: a.starts_on, ends_on: end.toISOString().slice(0, 10), days: a.days,
      notes: [a.doctor && `Atestado: ${a.doctor}`, a.crm].filter(Boolean).join(" · ") || null });
    setBusy(false);
    if (error) toast.error(msg(error)); else { toast.success("Afastamento lançado."); setEmp(""); }
  };
  return (
    <Card><CardHeader><CardTitle className="text-base">Atestado lido</CardTitle>{(!a.legible || a.notes) && <CardDescription>{!a.legible && "Leitura difícil. "}{a.notes}</CardDescription>}</CardHeader>
      <CardContent className="space-y-4">
        <div className="grid sm:grid-cols-3 gap-3 text-sm">
          <div><div className="text-muted-foreground">CID</div><div className="font-medium">{a.cid ?? "—"}</div></div>
          <div><div className="text-muted-foreground">Dias</div><div className="font-medium">{a.days ?? "—"}</div></div>
          <div><div className="text-muted-foreground">A partir de</div><div className="font-medium">{a.starts_on ? fmtDate(a.starts_on) : "—"}</div></div>
          <div><div className="text-muted-foreground">Emitido em</div><div className="font-medium">{a.issued_on ? fmtDate(a.issued_on) : "—"}</div></div>
          <div><div className="text-muted-foreground">Médico</div><div className="font-medium">{a.doctor ?? "—"}</div></div>
          <div><div className="text-muted-foreground">CRM</div><div className="font-medium">{a.crm ?? "—"}</div></div>
        </div>
        {readOnly ? null : companyId ? <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1"><Label>Funcionário</Label><Select value={emp} onValueChange={setEmp}><SelectTrigger className="w-64" aria-label="Funcionário do atestado"><SelectValue placeholder="Escolha" /></SelectTrigger>
            <SelectContent>{employees.map((e) => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-1"><Label>Motivo</Label><Select value={reason} onValueChange={(v) => setReason(v as LeaveReason)}><SelectTrigger className="w-52" aria-label="Motivo do afastamento"><SelectValue /></SelectTrigger>
            <SelectContent>{Object.entries(LEAVE_REASONS).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent></Select></div>
          <Button disabled={busy || !emp || !a.starts_on || !a.days} onClick={save}>Lançar afastamento</Button>
        </div> : <p className="text-sm text-muted-foreground">Escolha a empresa no alto da tela para lançar o afastamento.</p>}
      </CardContent></Card>
  );
}

function HistoryTab({ tenant }: { tenant: string }) {
  const [runs, setRuns] = useState<Run[] | null>(null);
  const [open, setOpen] = useState<Run | null>(null);
  const load = useCallback(() => { if (tenant) call<{ runs: Run[] }>({ action: "history", tenant_id: tenant }).then((r) => setRuns(r.runs)).catch((e) => toast.error(msg(e))); }, [tenant]);
  useEffect(() => { load(); }, [load]);
  if (!runs) return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin" /></div>;
  return (
    <div className="space-y-4">
      <Card><CardContent className="p-0"><Table>
        <TableHeader><TableRow><TableHead>Quando</TableHead><TableHead>O quê</TableHead><TableHead>Empresa</TableHead><TableHead>Quem</TableHead><TableHead>IA</TableHead></TableRow></TableHeader>
        <TableBody>{runs.length ? runs.map((r) => <TableRow key={r.id} className="cursor-pointer" onClick={() => setOpen(r)}>
          <TableCell className="text-sm">{new Date(r.created_at.replace(" ", "T")).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</TableCell>
          <TableCell><Badge variant="outline">{KIND_LABEL[r.kind] ?? r.kind}</Badge> {r.title}</TableCell><TableCell className="text-sm">{r.company ?? "—"}</TableCell>
          <TableCell className="text-sm">{r.author ?? "—"}</TableCell><TableCell className="text-xs text-muted-foreground">{r.provider} {r.model}</TableCell></TableRow>)
          : <TableRow><TableCell colSpan={5} className="text-sm text-muted-foreground">O assistente ainda não foi usado.</TableCell></TableRow>}</TableBody></Table></CardContent></Card>
      {open && <div className="space-y-2"><div className="flex justify-end"><Button variant="ghost" size="sm" onClick={() => setOpen(null)}>Fechar</Button></div>
        <ResultCard result={{ kind: open.kind, data: open.output }} picked={new Set()} toggle={() => undefined} apply={() => undefined} busy={false} employees={[]} companyId="" tenant={tenant} readOnly /></div>}
    </div>
  );
}
