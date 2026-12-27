/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Segurança do Trabalho › Afastamentos e acidentes: painel de quem está afastado (e de quem já passa
 * dos 15 dias pagos pela empresa), cadastro de afastamentos, acidentes com a CAT, simulador do FAP e o
 * relatório de afastamentos por CNAE e capítulo da CID.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { format } from "date-fns";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { AtestadoAiInput } from "@/components/sst/SstAi";
import { cn } from "@/lib/utils";
import { fmtDate, formatCnae } from "@/lib/sst";
import { toast } from "sonner";
import { Ambulance, CalendarClock, FileText, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import {
  ACCIDENT_KINDS, CAT_TYPES, LEAVE_REASONS, WORK_RELATED, cidChapter, fapEstimate, fmtCid, fmtWhen, isActiveLeave, isInss, leaveDays, leaveDaysInYear, printCat, todayIso,
  type AccidentKind, type CatType, type LeaveReason, type SstAccident, type SstLeave,
} from "@/lib/sst-leaves";

type Emp = { id: string; name: string; company_id: string; status: string; cpf: string | null; birth_date: string | null; gender: string | null; admission_date: string | null; registration: string | null };
type Company = { id: string; name: string; trade_name: string | null; cnae: string | null; doc_type: string | null; document: string | null; address: string | null; city: string | null; state: string | null };
type AccForm = Partial<Omit<SstAccident, "occurred_at">> & { when?: string };
const toLocal = (iso: string) => format(new Date(iso), "yyyy-MM-dd'T'HH:mm");
const addDays = (d: string, n: number) => { const x = new Date(d + "T00:00:00"); x.setDate(x.getDate() + n); return format(x, "yyyy-MM-dd"); };
const money = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dec4 = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 4, maximumFractionDigits: 4 });

export default function SstLeaves() {
  const { effectiveTenantId } = useAuth();
  const [leaves, setLeaves] = useState<SstLeave[]>([]);
  const [accidents, setAccidents] = useState<SstAccident[]>([]);
  const [emps, setEmps] = useState<Emp[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const [leaveForm, setLeaveForm] = useState<Partial<SstLeave> | null>(null);
  const [accForm, setAccForm] = useState<AccForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [fap, setFap] = useState({ rat: 2, gravity: 50, frequency: 50, cost: 50, payroll: 100000 });
  const [months, setMonths] = useState("12");

  const load = useCallback(async () => {
    if (!effectiveTenantId) return;
    const [l, a, e, c] = await Promise.all([
      db.from("sst_leaves").select("*").eq("tenant_id", effectiveTenantId).order("starts_on", { ascending: false }),
      db.from("sst_accidents").select("*").eq("tenant_id", effectiveTenantId).order("occurred_at", { ascending: false }),
      db.from("sst_employees").select("id, name, company_id, status, cpf, birth_date, gender, admission_date, registration").eq("tenant_id", effectiveTenantId).order("name"),
      db.from("sst_companies").select("id, name, trade_name, cnae, doc_type, document, address, city, state").eq("tenant_id", effectiveTenantId).order("name"),
    ]);
    if (l.error) toast.error(l.error.message);
    setLeaves((l.data as SstLeave[]) || []);
    setAccidents((a.data as SstAccident[]) || []);
    setEmps((e.data as Emp[]) || []);
    setCompanies((c.data as Company[]) || []);
    setLoading(false);
  }, [effectiveTenantId]);
  useEffect(() => { load(); }, [load]);

  const today = todayIso();
  const emp = (id: string) => emps.find((x) => x.id === id);
  const company = (id: string) => companies.find((x) => x.id === id);
  const companyName = (id: string) => { const c = company(id); return c?.trade_name || c?.name || ""; };
  const active = useMemo(() => leaves.filter((l) => isActiveLeave(l, today)), [leaves, today]);
  // NR-7: afastamento de 30 dias ou mais por doença ou acidente pede exame de retorno antes de voltar
  const needReturn = useMemo(() => leaves.filter((l) => l.ends_on && l.reason !== "maternidade" && leaveDays(l) >= 30 && l.ends_on >= addDays(today, -30)), [leaves, today]);
  const yearDays = useMemo(() => leaves.reduce((s, l) => s + leaveDaysInYear(l, today.slice(0, 4), today), 0), [leaves, today]);
  const pendingCats = accidents.filter((a) => a.status === "pending");

  const saveLeave = async () => {
    const f = leaveForm;
    if (!f) return;
    if (!f.company_id || !f.employee_id || !f.reason || !f.starts_on) { toast.error("Escolha empresa, funcionário, motivo e início."); return; }
    setSaving(true);
    const values = { company_id: f.company_id, employee_id: f.employee_id, reason: f.reason, cid: f.cid || null, starts_on: f.starts_on, ends_on: f.ends_on || null, accident_id: f.accident_id || null, notes: f.notes || null };
    const { error } = f.id ? await db.from("sst_leaves").update(values).eq("id", f.id) : await db.from("sst_leaves").insert({ ...values, tenant_id: effectiveTenantId });
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Afastamento salvo.");
    setLeaveForm(null);
    load();
  };

  const saveAccident = async () => {
    const f = accForm;
    if (!f) return;
    if (!f.company_id || !f.employee_id || !f.when) { toast.error("Escolha empresa, funcionário, data e hora do acidente."); return; }
    setSaving(true);
    const values = {
      company_id: f.company_id, employee_id: f.employee_id, occurred_at: new Date(f.when).toISOString(), kind: f.kind || "tipico", cat_type: f.cat_type || "inicial",
      place: f.place || null, description: f.description || null, body_part: f.body_part || null, agent: f.agent || null, injury: f.injury || null, cid: f.cid || null,
      death: !!f.death, removal: !!f.removal, witness: f.witness || null, hospital: f.hospital || null, status: f.status || "pending", cat_number: f.cat_number || null,
    };
    const { error } = f.id ? await db.from("sst_accidents").update(values).eq("id", f.id) : await db.from("sst_accidents").insert({ ...values, tenant_id: effectiveTenantId });
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success(f.id ? "Acidente salvo." : values.status === "issued" ? "Acidente registrado." : "Acidente registrado. A tarefa \"Emitir CAT\" foi criada em Tarefas com o prazo legal.");
    setAccForm(null);
    load();
  };

  const remove = async (table: "sst_leaves" | "sst_accidents", id: string, what: string) => {
    if (!window.confirm(`Excluir ${what}?`)) return;
    const { error } = await db.from(table).delete().eq("id", id);
    if (error) { toast.error(error.message); return; }
    load();
  };

  const print = async (a: SstAccident) => {
    // A janela abre já no clique: depois de esperar os dados o navegador bloquearia o pop-up
    const w = window.open("", "_blank", "width=900,height=1000");
    if (!w) { toast.error("Libere as janelas pop-up para imprimir."); return; }
    const { data } = await db.from("tenants").select("name, logo_url").eq("id", effectiveTenantId).maybeSingle();
    const c = company(a.company_id); const e = emp(a.employee_id);
    if (!c || !e) { w.close(); return; }
    w.document.open();
    printCat(w, a, c, e, { name: (data as any)?.name ?? "", logo_url: (data as any)?.logo_url ?? null });
  };

  const fapResult = fapEstimate(fap.gravity, fap.frequency, fap.cost);
  const ratAdj = fap.rat * fapResult.fap;
  const since = months === "all" ? "" : addDays(today, -Number(months) * 30);
  const report = useMemo(() => {
    const rows = new Map<string, { cnae: string; chapter: string; cases: number; days: number; work: number; people: Set<string> }>();
    leaves.filter((l) => !since || l.starts_on >= since).forEach((l) => {
      const cnae = formatCnae(company(l.company_id)?.cnae) || "Sem CNAE";
      const chapter = cidChapter(l.cid);
      const k = cnae + "|" + chapter;
      const r = rows.get(k) ?? { cnae, chapter, cases: 0, days: 0, work: 0, people: new Set<string>() };
      r.cases++; r.days += leaveDays(l, today); r.people.add(l.employee_id); if (WORK_RELATED.includes(l.reason)) r.work++;
      rows.set(k, r);
    });
    return [...rows.values()].sort((a, b) => a.cnae.localeCompare(b.cnae) || b.cases - a.cases);
  }, [leaves, since, companies, today]); // eslint-disable-line react-hooks/exhaustive-deps

  const pickCompanyEmp = (f: { company_id?: string; employee_id?: string; id?: string }, set: (v: { company_id?: string; employee_id?: string }) => void) => (
    <>
      <div className="space-y-1">
        <Label>Empresa *</Label>
        <Select value={f.company_id || ""} onValueChange={(v) => set({ company_id: v, employee_id: undefined })} disabled={!!f.id}>
          <SelectTrigger><SelectValue placeholder="Escolha" /></SelectTrigger>
          <SelectContent>{companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.trade_name || c.name}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div className="space-y-1">
        <Label>Funcionário *</Label>
        <Select value={f.employee_id || ""} onValueChange={(v) => set({ company_id: f.company_id, employee_id: v })} disabled={!f.company_id || !!f.id}>
          <SelectTrigger><SelectValue placeholder="Escolha" /></SelectTrigger>
          <SelectContent>{emps.filter((e) => e.company_id === f.company_id).map((e) => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}</SelectContent>
        </Select>
      </div>
    </>
  );

  const stat = (label: string, value: string | number, tone = "") => (
    <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">{label}</p><p className={cn("text-2xl font-semibold", tone)}>{value}</p></CardContent></Card>
  );

  return (
    <AppLayout>
      <div className="p-4 md:p-8 space-y-6 max-w-7xl mx-auto">
        <PageHeader icon={Ambulance} title="Afastamentos e acidentes" description="Quem está afastado, acidentes com a CAT, simulador do FAP e afastamentos por CNAE e CID."
          actions={<div className="flex gap-2">
            <Button variant="outline" onClick={() => setAccForm({ kind: "tipico", cat_type: "inicial", status: "pending" })}><Plus className="h-4 w-4 mr-2" />Registrar acidente</Button>
            <Button onClick={() => setLeaveForm({ reason: "doenca", starts_on: today })}><Plus className="h-4 w-4 mr-2" />Novo afastamento</Button>
          </div>} />
        {loading ? <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin" /></div> : (
          <Tabs defaultValue="painel">
            <TabsList className="flex-wrap h-auto">
              <TabsTrigger value="painel">Painel</TabsTrigger>
              <TabsTrigger value="afastamentos">Afastamentos</TabsTrigger>
              <TabsTrigger value="acidentes">Acidentes e CAT</TabsTrigger>
              <TabsTrigger value="fap">Simulador do FAP</TabsTrigger>
              <TabsTrigger value="cnae">CNAE × CID</TabsTrigger>
            </TabsList>

            <TabsContent value="painel" className="space-y-4">
              <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
                {stat("Afastados hoje", active.length)}
                {stat("Pagos pelo INSS (mais de 15 dias)", active.filter((l) => isInss(l, today)).length, "text-amber-600")}
                {stat("CATs a emitir", pendingCats.length, pendingCats.length ? "text-destructive" : "")}
                {stat(`Dias de afastamento em ${today.slice(0, 4)}`, yearDays)}
              </div>
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-base">Afastados agora</CardTitle></CardHeader>
                <CardContent>
                  {active.length === 0 ? <p className="text-sm text-muted-foreground">Ninguém afastado hoje.</p> : (
                    <Table>
                      <TableHeader><TableRow><TableHead>Funcionário</TableHead><TableHead className="hidden md:table-cell">Empresa</TableHead><TableHead>Motivo</TableHead><TableHead>Desde</TableHead><TableHead>Dias</TableHead><TableHead>Quem paga</TableHead></TableRow></TableHeader>
                      <TableBody>{active.map((l) => (
                        <TableRow key={l.id}>
                          <TableCell className="font-medium">{emp(l.employee_id)?.name}</TableCell>
                          <TableCell className="hidden md:table-cell">{companyName(l.company_id)}</TableCell>
                          <TableCell>{LEAVE_REASONS[l.reason]}{l.cid ? ` · ${fmtCid(l.cid)}` : ""}</TableCell>
                          <TableCell>{fmtDate(l.starts_on)}{l.ends_on ? ` até ${fmtDate(l.ends_on)}` : ""}</TableCell>
                          <TableCell>{leaveDays(l, today)}</TableCell>
                          <TableCell>{l.reason === "maternidade" ? <span>Salário-maternidade</span> : isInss(l, today) ? <span className="text-amber-600 font-medium">INSS desde {fmtDate(addDays(l.starts_on, 15))}</span> : <span>Empresa até {fmtDate(addDays(l.starts_on, 14))}</span>}</TableCell>
                        </TableRow>
                      ))}</TableBody>
                    </Table>
                  )}
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-base">Precisam de exame de retorno (30 dias ou mais)</CardTitle></CardHeader>
                <CardContent className="space-y-2">
                  {needReturn.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum retorno pendente.</p> : needReturn.map((l) => (
                    <div key={l.id} className="flex flex-wrap items-center justify-between gap-2 text-sm border-b last:border-0 pb-2">
                      <span><b>{emp(l.employee_id)?.name}</b> · {companyName(l.company_id)} · volta em {fmtDate(l.ends_on)} ({leaveDays(l)} dias)</span>
                      <Button size="sm" variant="outline" asChild><Link to={`/sst/agenda?employee=${l.employee_id}&kind=retorno`}><CalendarClock className="h-4 w-4 mr-1" />Agendar retorno</Link></Button>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="afastamentos">
              <Card><CardContent className="p-0">
                {leaves.length === 0 ? <p className="p-6 text-sm text-muted-foreground">Nenhum afastamento registrado.</p> : (
                  <Table>
                    <TableHeader><TableRow><TableHead>Funcionário</TableHead><TableHead className="hidden md:table-cell">Empresa</TableHead><TableHead>Motivo</TableHead><TableHead>CID</TableHead><TableHead>Período</TableHead><TableHead>Dias</TableHead><TableHead /></TableRow></TableHeader>
                    <TableBody>{leaves.map((l) => (
                      <TableRow key={l.id}>
                        <TableCell className="font-medium">{emp(l.employee_id)?.name}</TableCell>
                        <TableCell className="hidden md:table-cell">{companyName(l.company_id)}</TableCell>
                        <TableCell>{LEAVE_REASONS[l.reason]}</TableCell>
                        <TableCell>{fmtCid(l.cid)}</TableCell>
                        <TableCell>{fmtDate(l.starts_on)} {l.ends_on ? `a ${fmtDate(l.ends_on)}` : "(em aberto)"}</TableCell>
                        <TableCell>{leaveDays(l, today)}</TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          <Button size="icon" variant="ghost" aria-label="Editar afastamento" onClick={() => setLeaveForm(l)}><Pencil className="h-4 w-4" /></Button>
                          <Button size="icon" variant="ghost" aria-label="Excluir afastamento" onClick={() => remove("sst_leaves", l.id, "este afastamento")}><Trash2 className="h-4 w-4" /></Button>
                        </TableCell>
                      </TableRow>
                    ))}</TableBody>
                  </Table>
                )}
              </CardContent></Card>
            </TabsContent>

            <TabsContent value="acidentes">
              <Card><CardContent className="p-0">
                {accidents.length === 0 ? <p className="p-6 text-sm text-muted-foreground">Nenhum acidente registrado.</p> : (
                  <Table>
                    <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Funcionário</TableHead><TableHead className="hidden md:table-cell">Tipo</TableHead><TableHead>CAT</TableHead><TableHead /></TableRow></TableHeader>
                    <TableBody>{accidents.map((a) => (
                      <TableRow key={a.id}>
                        <TableCell>{fmtWhen(a.occurred_at)}</TableCell>
                        <TableCell className="font-medium">{emp(a.employee_id)?.name}<div className="text-xs text-muted-foreground">{companyName(a.company_id)}</div></TableCell>
                        <TableCell className="hidden md:table-cell">{ACCIDENT_KINDS[a.kind]}{a.death ? " · óbito" : ""}</TableCell>
                        <TableCell>{a.status === "issued" ? <span className="text-emerald-700 dark:text-emerald-400">Emitida{a.cat_number ? ` nº ${a.cat_number}` : ""}</span> : <span className="text-destructive font-medium">A emitir</span>}</TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          <Button size="sm" variant="outline" onClick={() => print(a)}><FileText className="h-4 w-4 mr-1" />CAT</Button>
                          <Button size="icon" variant="ghost" aria-label="Editar acidente" onClick={() => setAccForm({ ...a, when: toLocal(a.occurred_at) })}><Pencil className="h-4 w-4" /></Button>
                          <Button size="icon" variant="ghost" aria-label="Excluir acidente" onClick={() => remove("sst_accidents", a.id, "este acidente")}><Trash2 className="h-4 w-4" /></Button>
                        </TableCell>
                      </TableRow>
                    ))}</TableBody>
                  </Table>
                )}
              </CardContent></Card>
              <p className="text-xs text-muted-foreground mt-2">O PDF da CAT serve para conferência e arquivo. O envio oficial é pelo eSocial (evento S-2210).</p>
            </TabsContent>

            <TabsContent value="fap">
              <div className="grid gap-4 lg:grid-cols-2">
                <Card>
                  <CardHeader className="pb-2"><CardTitle className="text-base">Dados da empresa</CardTitle></CardHeader>
                  <CardContent className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label>RAT do CNAE</Label>
                      <Select value={String(fap.rat)} onValueChange={(v) => setFap({ ...fap, rat: Number(v) })}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>{[1, 2, 3].map((r) => <SelectItem key={r} value={String(r)}>{r}% (risco {["leve", "médio", "grave"][r - 1]})</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1"><Label>Folha mensal (R$)</Label><Input type="number" min={0} value={fap.payroll} onChange={(e) => setFap({ ...fap, payroll: Number(e.target.value) })} /></div>
                    <div className="space-y-1"><Label>Percentil de gravidade (0 a 100)</Label><Input type="number" min={0} max={100} value={fap.gravity} onChange={(e) => setFap({ ...fap, gravity: Number(e.target.value) })} /></div>
                    <div className="space-y-1"><Label>Percentil de frequência (0 a 100)</Label><Input type="number" min={0} max={100} value={fap.frequency} onChange={(e) => setFap({ ...fap, frequency: Number(e.target.value) })} /></div>
                    <div className="space-y-1"><Label>Percentil de custo (0 a 100)</Label><Input type="number" min={0} max={100} value={fap.cost} onChange={(e) => setFap({ ...fap, cost: Number(e.target.value) })} /></div>
                    <p className="sm:col-span-2 text-xs text-muted-foreground">Os percentis estão no extrato do FAP que a Previdência divulga todo ano para cada empresa. Quanto menor o percentil, melhor a empresa em relação às outras do mesmo CNAE.</p>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-2"><CardTitle className="text-base">Resultado estimado</CardTitle></CardHeader>
                  <CardContent className="grid gap-3 grid-cols-2">
                    {stat("Índice composto", dec4(fapResult.ic))}
                    {stat("FAP", dec4(fapResult.fap), fapResult.fap < 1 ? "text-emerald-600" : fapResult.fap > 1 ? "text-destructive" : "")}
                    {stat("RAT ajustado", `${dec4(ratAdj)}%`)}
                    {stat("Contribuição por mês", money(fap.payroll * ratAdj / 100))}
                    <p className="col-span-2 text-sm">{fapResult.fap < 1 ? `Bônus: economia de ${money(fap.payroll * fap.rat * (1 - fapResult.fap) / 100)} por mês em relação ao FAP 1,0.` : fapResult.fap > 1 ? `Malus: custo extra de ${money(fap.payroll * fap.rat * (fapResult.fap - 1) / 100)} por mês em relação ao FAP 1,0.` : "FAP neutro."}</p>
                    <p className="col-span-2 text-xs text-muted-foreground">Estimativa pela fórmula vigente: índice composto = (0,50 × gravidade + 0,35 × frequência + 0,15 × custo) × 0,02. Abaixo de 1 dá bônus (0,5 + 0,5 × índice); a partir de 1 o FAP é o próprio índice, até 2,0.</p>
                  </CardContent>
                </Card>
              </div>
            </TabsContent>

            <TabsContent value="cnae" className="space-y-3">
              <div className="flex items-center gap-2">
                <Label>Período</Label>
                <Select value={months} onValueChange={setMonths}>
                  <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="12">Últimos 12 meses</SelectItem><SelectItem value="24">Últimos 24 meses</SelectItem><SelectItem value="all">Todo o período</SelectItem></SelectContent>
                </Select>
              </div>
              <Card><CardContent className="p-0">
                {report.length === 0 ? <p className="p-6 text-sm text-muted-foreground">Nenhum afastamento no período.</p> : (
                  <Table>
                    <TableHeader><TableRow><TableHead>CNAE</TableHead><TableHead>Capítulo da CID</TableHead><TableHead>Afastamentos</TableHead><TableHead>Ligados ao trabalho</TableHead><TableHead>Funcionários</TableHead><TableHead>Dias</TableHead></TableRow></TableHeader>
                    <TableBody>{report.map((r) => (
                      <TableRow key={r.cnae + r.chapter}>
                        <TableCell>{r.cnae}</TableCell><TableCell>{r.chapter}</TableCell><TableCell>{r.cases}</TableCell>
                        <TableCell className={cn(r.work && "text-amber-600 font-medium")}>{r.work}</TableCell><TableCell>{r.people.size}</TableCell><TableCell>{r.days}</TableCell>
                      </TableRow>
                    ))}</TableBody>
                  </Table>
                )}
              </CardContent></Card>
              <p className="text-xs text-muted-foreground">Mostra onde os afastamentos se concentram por atividade da empresa e grupo de doenças, para orientar o PGR e o PCMSO e conferir o nexo técnico (NTEP) apontado pelo INSS.</p>
            </TabsContent>
          </Tabs>
        )}
      </div>

      <Dialog open={!!leaveForm} onOpenChange={(o) => !o && setLeaveForm(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{leaveForm?.id ? "Editar afastamento" : "Novo afastamento"}</DialogTitle></DialogHeader>
          {leaveForm && (
            <div className="grid gap-3">
              {!leaveForm.id && <AtestadoAiInput tenant={effectiveTenantId ?? ""} onRead={(a) => setLeaveForm((f) => f && ({
                ...f, cid: a.cid ?? f.cid, starts_on: a.starts_on ?? f.starts_on,
                ends_on: a.starts_on && a.days ? addDays(a.starts_on, a.days - 1) : f.ends_on,
                notes: [f.notes, a.doctor && `Atestado: ${a.doctor}`, a.crm].filter(Boolean).join(" · ") || f.notes,
              }))} />}
              {pickCompanyEmp(leaveForm, (v) => setLeaveForm({ ...leaveForm, ...v, accident_id: null }))}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Motivo *</Label>
                  <Select value={leaveForm.reason || ""} onValueChange={(v) => setLeaveForm({ ...leaveForm, reason: v as LeaveReason })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{(Object.keys(LEAVE_REASONS) as LeaveReason[]).map((k) => <SelectItem key={k} value={k}>{LEAVE_REASONS[k]}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-1"><Label>CID</Label><Input placeholder="Ex.: M54.5" value={fmtCid(leaveForm.cid ?? null)} onChange={(e) => setLeaveForm({ ...leaveForm, cid: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "") })} /></div>
                <div className="space-y-1"><Label>Início *</Label><Input type="date" value={leaveForm.starts_on || ""} onChange={(e) => setLeaveForm({ ...leaveForm, starts_on: e.target.value })} /></div>
                <div className="space-y-1"><Label>Retorno</Label><Input type="date" value={leaveForm.ends_on || ""} onChange={(e) => setLeaveForm({ ...leaveForm, ends_on: e.target.value || null })} /></div>
              </div>
              {leaveForm.employee_id && WORK_RELATED.includes(leaveForm.reason as LeaveReason) && (
                <div className="space-y-1">
                  <Label>Acidente</Label>
                  <Select value={leaveForm.accident_id || "none"} onValueChange={(v) => setLeaveForm({ ...leaveForm, accident_id: v === "none" ? null : v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="none">Nenhum</SelectItem>{accidents.filter((a) => a.employee_id === leaveForm.employee_id).map((a) => <SelectItem key={a.id} value={a.id}>{fmtWhen(a.occurred_at)} · {ACCIDENT_KINDS[a.kind]}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              )}
              <div className="space-y-1"><Label>Observações</Label><Textarea rows={2} value={leaveForm.notes || ""} onChange={(e) => setLeaveForm({ ...leaveForm, notes: e.target.value })} /></div>
              <p className="text-xs text-muted-foreground">Deixe o retorno em branco enquanto o funcionário estiver afastado. Até o 15º dia o salário é da empresa; a partir do 16º, do INSS.</p>
            </div>
          )}
          <DialogFooter><Button variant="outline" onClick={() => setLeaveForm(null)}>Cancelar</Button><Button onClick={saveLeave} disabled={saving}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Salvar</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!accForm} onOpenChange={(o) => !o && setAccForm(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{accForm?.id ? "Editar acidente" : "Registrar acidente"}</DialogTitle></DialogHeader>
          {accForm && (
            <div className="grid gap-3 sm:grid-cols-2">
              {pickCompanyEmp(accForm, (v) => setAccForm({ ...accForm, ...v }))}
              <div className="space-y-1"><Label>Data e hora *</Label><Input type="datetime-local" value={accForm.when || ""} onChange={(e) => setAccForm({ ...accForm, when: e.target.value })} /></div>
              <div className="space-y-1">
                <Label>Tipo do acidente</Label>
                <Select value={accForm.kind || "tipico"} onValueChange={(v) => setAccForm({ ...accForm, kind: v as AccidentKind })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{(Object.keys(ACCIDENT_KINDS) as AccidentKind[]).map((k) => <SelectItem key={k} value={k}>{ACCIDENT_KINDS[k]}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Tipo da CAT</Label>
                <Select value={accForm.cat_type || "inicial"} onValueChange={(v) => setAccForm({ ...accForm, cat_type: v as CatType })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{(Object.keys(CAT_TYPES) as CatType[]).map((k) => <SelectItem key={k} value={k}>{CAT_TYPES[k]}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1"><Label>Local</Label><Input value={accForm.place || ""} onChange={(e) => setAccForm({ ...accForm, place: e.target.value })} /></div>
              <div className="space-y-1"><Label>Parte do corpo atingida</Label><Input placeholder="Ex.: mão direita" value={accForm.body_part || ""} onChange={(e) => setAccForm({ ...accForm, body_part: e.target.value })} /></div>
              <div className="space-y-1"><Label>Agente causador</Label><Input placeholder="Ex.: prensa hidráulica" value={accForm.agent || ""} onChange={(e) => setAccForm({ ...accForm, agent: e.target.value })} /></div>
              <div className="space-y-1"><Label>Natureza da lesão</Label><Input placeholder="Ex.: corte" value={accForm.injury || ""} onChange={(e) => setAccForm({ ...accForm, injury: e.target.value })} /></div>
              <div className="space-y-1"><Label>CID</Label><Input placeholder="Ex.: S61.0" value={fmtCid(accForm.cid ?? null)} onChange={(e) => setAccForm({ ...accForm, cid: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "") })} /></div>
              <div className="space-y-1"><Label>Testemunha</Label><Input value={accForm.witness || ""} onChange={(e) => setAccForm({ ...accForm, witness: e.target.value })} /></div>
              <div className="space-y-1"><Label>Atendimento (hospital ou clínica)</Label><Input value={accForm.hospital || ""} onChange={(e) => setAccForm({ ...accForm, hospital: e.target.value })} /></div>
              <div className="space-y-1 sm:col-span-2"><Label>Descrição</Label><Textarea rows={3} value={accForm.description || ""} onChange={(e) => setAccForm({ ...accForm, description: e.target.value })} /></div>
              <label className="flex items-center gap-2 text-sm"><Checkbox checked={!!accForm.removal} onCheckedChange={(v) => setAccForm({ ...accForm, removal: !!v })} />Houve afastamento</label>
              <label className="flex items-center gap-2 text-sm"><Checkbox checked={!!accForm.death} onCheckedChange={(v) => setAccForm({ ...accForm, death: !!v })} />Houve óbito</label>
              <label className="flex items-center gap-2 text-sm"><Checkbox checked={accForm.status === "issued"} onCheckedChange={(v) => setAccForm({ ...accForm, status: v ? "issued" : "pending" })} />CAT já emitida</label>
              {accForm.status === "issued" && <div className="space-y-1"><Label>Número da CAT</Label><Input value={accForm.cat_number || ""} onChange={(e) => setAccForm({ ...accForm, cat_number: e.target.value })} /></div>}
              {!accForm.id && accForm.status !== "issued" && <p className="sm:col-span-2 text-xs text-muted-foreground">Ao salvar, entra em Tarefas a tarefa "Emitir CAT" com o prazo legal: primeiro dia útil seguinte ao acidente, ou no mesmo dia em caso de óbito.</p>}
            </div>
          )}
          <DialogFooter><Button variant="outline" onClick={() => setAccForm(null)}>Cancelar</Button><Button onClick={saveAccident} disabled={saving}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Salvar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
