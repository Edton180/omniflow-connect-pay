/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Segurança do Trabalho › Treinamentos: cursos das NRs exigidos por cargo, turmas e eventos com vagas,
 * lista de presença assinada na tela, certificado com QR Code de conferência, Agenda, lembrete no
 * WhatsApp e cobrança por empresa em Contas a Receber.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { format } from "date-fns";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SignaturePad, type SignaturePadHandle } from "@/components/sst/SignaturePad";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { cn } from "@/lib/utils";
import { fmtDate } from "@/lib/sst";
import { fmtWhen, todayIso } from "@/lib/sst-leaves";
import {
  COMPLIANCE, MODALITY, NR35_REGULARIZE_UNTIL, STANDARD_COURSES, PARTICIPANT_STATUS, TRAINING_STATUS, compliance, modalityProblem, nr35ToRegularize, printAttendance, printCertificates, trainingTitle,
  type Modality, type ParticipantStatus, type SstCourse, type SstCourseRequirement, type SstParticipant, type SstTraining,
} from "@/lib/sst-trainings";
import { toast } from "sonner";
import { AlertTriangle, Award, CalendarPlus, CheckCircle2, ClipboardList, GraduationCap, Loader2, Pencil, Plus, Receipt, Signature, Trash2, UserPlus, Users } from "lucide-react";

type Emp = { id: string; name: string; company_id: string; role_id: string | null; status: string; cpf: string | null };
type Company = { id: string; name: string; trade_name: string | null };
type Role = { id: string; name: string; company_id: string };
type Prof = { id: string; name: string };
type TrainingForm = Partial<Omit<SstTraining, "seats" | "price" | "cost">> & { seats?: string; price?: string; cost?: string; start?: string; end?: string };
type CourseForm = Partial<Omit<SstCourse, "hours" | "validity_months">> & { hours?: string; validity_months?: string; reqs?: { company_id: string; role_id: string | null }[] };

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const toLocal = (iso: string | null | undefined) => (iso ? format(new Date(iso), "yyyy-MM-dd'T'HH:mm") : "");
const statusBadge = (s: SstTraining["status"]) =>
  s === "done" ? <Badge variant="secondary">{TRAINING_STATUS[s]}</Badge> : s === "canceled" ? <Badge variant="outline">{TRAINING_STATUS[s]}</Badge> : <Badge>{TRAINING_STATUS[s]}</Badge>;

export default function SstTrainingsPage() {
  const { effectiveTenantId } = useAuth();
  const [tab, setTab] = useState("painel");
  const [courses, setCourses] = useState<SstCourse[]>([]);
  const [reqs, setReqs] = useState<SstCourseRequirement[]>([]);
  const [trainings, setTrainings] = useState<SstTraining[]>([]);
  const [parts, setParts] = useState<SstParticipant[]>([]);
  const [emps, setEmps] = useState<Emp[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [profs, setProfs] = useState<Prof[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [courseForm, setCourseForm] = useState<CourseForm | null>(null);
  const [trainingForm, setTrainingForm] = useState<TrainingForm | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [enroll, setEnroll] = useState<{ company_id?: string; employees: string[] } | null>(null);
  const [sign, setSign] = useState<SstParticipant | null>(null);
  const [filterCompany, setFilterCompany] = useState("all");
  const pad = useRef<SignaturePadHandle>(null);

  const load = useCallback(async () => {
    if (!effectiveTenantId) return;
    const t = effectiveTenantId;
    const [c, r, tr, p, e, co, ro, pr] = await Promise.all([
      db.from("sst_courses").select("*").eq("tenant_id", t).order("name"),
      db.from("sst_course_requirements").select("id, course_id, company_id, role_id").eq("tenant_id", t),
      db.from("sst_trainings").select("*").eq("tenant_id", t).order("starts_at", { ascending: false }),
      db.from("sst_training_participants").select("*").eq("tenant_id", t),
      db.from("sst_employees").select("id, name, company_id, role_id, status, cpf").eq("tenant_id", t).order("name"),
      db.from("sst_companies").select("id, name, trade_name").eq("tenant_id", t).order("name"),
      db.from("sst_roles").select("id, name, company_id").eq("tenant_id", t).order("name"),
      db.from("sst_professionals").select("id, name").eq("tenant_id", t).eq("is_active", true).order("name"),
    ]);
    if (c.error) toast.error(c.error.message);
    setCourses((c.data as SstCourse[]) || []);
    setReqs((r.data as SstCourseRequirement[]) || []);
    setTrainings((tr.data as SstTraining[]) || []);
    setParts((p.data as SstParticipant[]) || []);
    setEmps((e.data as Emp[]) || []);
    setCompanies((co.data as Company[]) || []);
    setRoles((ro.data as Role[]) || []);
    setProfs((pr.data as Prof[]) || []);
    setLoading(false);
  }, [effectiveTenantId]);
  useEffect(() => { load(); }, [load]);

  const today = todayIso();
  const emp = (id: string) => emps.find((x) => x.id === id);
  const course = (id: string | null) => courses.find((x) => x.id === id);
  const companyName = (id: string | null) => { const c = companies.find((x) => x.id === id); return c ? c.trade_name || c.name : ""; };
  const title = (t: SstTraining) => trainingTitle(t, courses);
  const partsOf = (id: string) => parts.filter((p) => p.training_id === id);
  const open = trainings.find((t) => t.id === openId) ?? null;

  const status = useMemo(() => compliance(emps, reqs, trainings, parts, today), [emps, reqs, trainings, parts, today]);
  const pending = status.filter((s) => s.state !== "ok" && (filterCompany === "all" || emp(s.employee_id)?.company_id === filterCompany));
  const upcoming = trainings.filter((t) => t.status === "planned" && t.starts_at.slice(0, 10) >= today).sort((a, z) => a.starts_at.localeCompare(z.starts_at));
  const count = (s: string) => status.filter((x) => x.state === s).length;
  const regularize = useMemo(() => nr35ToRegularize(trainings, parts, courses, today).filter((r) => filterCompany === "all" || r.participant.company_id === filterCompany), [trainings, parts, courses, today, filterCompany]);

  const brand = async () => {
    const { data } = await db.from("tenants").select("name, logo_url").eq("id", effectiveTenantId).maybeSingle();
    return { name: (data as any)?.name ?? "", logo_url: (data as any)?.logo_url ?? null };
  };
  const person = (p: SstParticipant) => { const e = emp(p.employee_id); return { name: e?.name ?? "", cpf: e?.cpf ?? null, company: companyName(p.company_id) }; };
  const rowsOf = (t: SstTraining) => partsOf(t.id).map((p) => ({ p, e: person(p) })).sort((a, z) => a.e.name.localeCompare(z.e.name));

  const printWin = () => { const w = window.open("", "_blank", "width=1100,height=900"); if (!w) toast.error("Libere as janelas pop-up para imprimir."); else w.document.open(); return w; };
  const attendance = async (t: SstTraining) => { const w = printWin(); if (w) printAttendance(w, title(t), t, rowsOf(t), await brand()); };
  const certificates = async (t: SstTraining, only?: SstParticipant) => {
    const w = printWin();
    if (!w) return;
    const rows = rowsOf(t).filter((r) => !only || r.p.id === only.id);
    await printCertificates(w, title(t), t, course(t.course_id), rows, window.location.origin, await brand());
  };

  // ---------------------------------------------------------------- cursos
  const saveCourse = async () => {
    const f = courseForm;
    if (!f?.name?.trim()) { toast.error("Informe o nome do curso."); return; }
    setSaving(true);
    const values = { name: f.name.trim(), nr: f.nr || null, hours: f.hours ? Number(f.hours.replace(",", ".")) : null, validity_months: f.validity_months ? Number(f.validity_months) : null, content: f.content || null, active: f.active ?? true };
    const res = f.id ? await db.from("sst_courses").update(values).eq("id", f.id).select("id").single() : await db.from("sst_courses").insert({ ...values, tenant_id: effectiveTenantId }).select("id").single();
    if (res.error) { setSaving(false); toast.error(res.error.message); return; }
    const id = (res.data as { id: string }).id;
    // Exigências: troca as do curso pelas da tela
    const want = (f.reqs ?? []).filter((r) => r.company_id);
    const have = reqs.filter((r) => r.course_id === id);
    const key = (r: { company_id: string; role_id: string | null }) => `${r.company_id}|${r.role_id ?? ""}`;
    const drop = have.filter((h) => !want.some((w) => key(w) === key(h)));
    const add = want.filter((w, i) => !have.some((h) => key(h) === key(w)) && want.findIndex((x) => key(x) === key(w)) === i);
    for (const d of drop) await db.from("sst_course_requirements").delete().eq("id", d.id);
    if (add.length) {
      const { error } = await db.from("sst_course_requirements").insert(add.map((a) => ({ tenant_id: effectiveTenantId, course_id: id, company_id: a.company_id, role_id: a.role_id || null })));
      if (error) toast.error(error.message);
    }
    setSaving(false);
    toast.success("Curso salvo.");
    setCourseForm(null);
    load();
  };

  /** Cadastra os cursos com carga e reciclagem fixadas na NR que ainda não existem (pelo nome). */
  const addStandard = async () => {
    const have = new Set(courses.map((c) => c.name.trim().toLowerCase()));
    const missing = STANDARD_COURSES.filter((c) => !have.has(c.name.toLowerCase()));
    if (!missing.length) { toast.info("Os cursos das NRs já estão cadastrados."); return; }
    setSaving(true);
    const { error } = await db.from("sst_courses").insert(missing.map((c) => ({ ...c, tenant_id: effectiveTenantId, active: true })));
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success(`${missing.length} curso(s) cadastrado(s): NR-35 e NR-10 com as cargas da norma.`);
    setTab("cursos");
    load();
  };

  // ---------------------------------------------------------------- turmas
  const saveTraining = async () => {
    const f = trainingForm;
    if (!f) return;
    if (f.kind === "training" && !f.course_id) { toast.error("Escolha o curso."); return; }
    if (f.kind === "event" && !f.title?.trim()) { toast.error("Informe o nome do evento."); return; }
    if (!f.start) { toast.error("Informe a data e a hora."); return; }
    const problem = f.kind === "training" ? modalityProblem(course(f.course_id ?? null)?.nr, f.modality ?? "presencial", f.start ? new Date(f.start).toISOString() : null) : null;
    if (problem) { toast.error(problem); return; }
    setSaving(true);
    const values = {
      kind: f.kind, modality: f.kind === "training" ? f.modality ?? "presencial" : "presencial", course_id: f.kind === "training" ? f.course_id : null, title: f.kind === "event" ? f.title?.trim() : null, company_id: f.company_id || null,
      starts_at: new Date(f.start).toISOString(), ends_at: f.end ? new Date(f.end).toISOString() : null, place: f.place || null,
      instructor_id: f.instructor_id || null, instructor_name: f.instructor_name || null, seats: f.seats ? Number(f.seats) : null,
      price: f.price ? Number(f.price.replace(",", ".")) : null, cost: f.cost ? Number(f.cost.replace(",", ".")) : null, remind: f.remind ?? true, notes: f.notes || null,
    };
    const res = f.id ? await db.from("sst_trainings").update(values).eq("id", f.id).select("id").single() : await db.from("sst_trainings").insert({ ...values, tenant_id: effectiveTenantId }).select("id").single();
    setSaving(false);
    if (res.error) { toast.error(res.error.message); return; }
    toast.success(f.id ? "Turma salva." : "Turma criada e colocada na Agenda.");
    setTrainingForm(null);
    await load();
    if (!f.id) { setTab("turmas"); setOpenId((res.data as { id: string }).id); }
  };

  const setTrainingStatus = async (t: SstTraining, s: SstTraining["status"]) => {
    const { error } = await db.from("sst_trainings").update({ status: s }).eq("id", t.id);
    if (error) { toast.error(error.message); return; }
    toast.success(s === "done" ? "Turma concluída. Certificados emitidos para os presentes aprovados." : s === "canceled" ? "Turma cancelada." : "Turma reaberta.");
    load();
  };

  const bill = async (t: SstTraining) => {
    const n = partsOf(t.id).filter((p) => p.status !== "absent").length;
    if (!n) { toast.error("Nenhum participante para cobrar."); return; }
    if (!window.confirm(`Lançar em Contas a Receber ${brl(n * Number(t.price ?? 0))} (${n} participante(s)), uma conta por empresa?`)) return;
    const { error } = await db.from("sst_trainings").update({ billed: true }).eq("id", t.id);
    if (error) { toast.error(error.message); return; }
    toast.success("Cobrança lançada em Contas a Receber.");
    load();
  };

  const saveEnroll = async () => {
    if (!open || !enroll?.employees.length) { toast.error("Escolha ao menos um funcionário."); return; }
    setSaving(true);
    let n = 0;
    for (const id of enroll.employees) {
      const e = emp(id);
      const { error } = await db.from("sst_training_participants").insert({ tenant_id: effectiveTenantId, training_id: open.id, employee_id: id, company_id: e?.company_id });
      if (error) { toast.error(`${e?.name}: ${error.message}`); break; }
      n++;
    }
    setSaving(false);
    if (n) toast.success(`${n} inscrito(s).`);
    setEnroll(null);
    load();
  };

  const updatePart = async (p: SstParticipant, values: Partial<SstParticipant>) => {
    const { error } = await db.from("sst_training_participants").update(values).eq("id", p.id);
    if (error) { toast.error(error.message); return; }
    load();
  };

  const saveSign = async () => {
    if (!sign) return;
    if (!pad.current || pad.current.isEmpty()) { toast.error("Peça ao participante para assinar no quadro."); return; }
    setSaving(true);
    try {
      const blob = await pad.current.toBlob();
      if (!blob) throw new Error("Não foi possível ler a assinatura.");
      const path = `${effectiveTenantId}/treinamentos/${crypto.randomUUID()}.png`;
      const up = await db.storage.from("sst-docs").upload(path, blob, { contentType: "image/png" });
      if (up.error) throw new Error(up.error.message);
      const { error } = await db.from("sst_training_participants").update({ signature_url: `/files/sst-docs/${path}` }).eq("id", sign.id);
      if (error) throw new Error(error.message);
      toast.success("Presença assinada.");
      setSign(null);
      load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (table: "sst_courses" | "sst_trainings" | "sst_training_participants", id: string, what: string) => {
    if (!window.confirm(`Excluir ${what}?`)) return;
    const { error } = await db.from(table).delete().eq("id", id);
    if (error) { toast.error(error.message); return; }
    if (table === "sst_trainings") setOpenId(null);
    load();
  };

  const newTraining = (preset?: Partial<TrainingForm>) => setTrainingForm({ kind: "training", modality: "presencial", remind: true, ...preset });
  const enrollFromPending = (employeeId: string, courseId: string, presential = false) => {
    const e = emp(employeeId);
    const t = upcoming.find((x) => x.course_id === courseId && (!x.company_id || x.company_id === e?.company_id) && (!presential || (x.modality ?? "presencial") === "presencial"));
    if (!t) { newTraining({ course_id: courseId, company_id: e?.company_id }); toast.info(`Nenhuma turma${presential ? " presencial" : ""} prevista deste curso: crie uma.`); return; }
    setTab("turmas");
    setOpenId(t.id);
    setEnroll({ company_id: e?.company_id, employees: [employeeId] });
  };

  const stat = (label: string, value: number, tone = "", onClick?: () => void) => (
    <Card className={onClick ? "cursor-pointer hover:bg-muted/40" : ""} onClick={onClick}><CardContent className="p-4"><p className="text-xs text-muted-foreground">{label}</p><p className={cn("text-2xl font-semibold", value ? tone : "")}>{value}</p></CardContent></Card>
  );
  const taken = open ? partsOf(open.id).length : 0;
  const enrollCompany = open?.company_id ?? enroll?.company_id;
  const enrollEmps = enrollCompany ? emps.filter((e) => e.company_id === enrollCompany && e.status !== "dismissed" && !(open && partsOf(open.id).some((p) => p.employee_id === e.id))) : [];
  const needs = (e: Emp) => !!open?.course_id && status.some((s) => s.employee_id === e.id && s.course_id === open.course_id && s.state !== "ok");

  return (
    <AppLayout>
      <div className="p-4 md:p-8 space-y-6 max-w-7xl mx-auto">
        <PageHeader icon={GraduationCap} title="Treinamentos" description="Cursos exigidos por cargo, turmas e eventos com vagas, lista de presença, certificado com QR Code e cobrança."
          actions={<div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={addStandard} disabled={saving}><ClipboardList className="h-4 w-4 mr-2" />Cursos das NRs</Button>
            <Button variant="outline" onClick={() => setCourseForm({ active: true, reqs: [] })}><Plus className="h-4 w-4 mr-2" />Novo curso</Button>
            <Button onClick={() => newTraining()}><CalendarPlus className="h-4 w-4 mr-2" />Nova turma ou evento</Button>
          </div>} />
        {loading ? <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin" /></div> : (
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList className="flex-wrap h-auto">
              <TabsTrigger value="painel">Painel</TabsTrigger>
              <TabsTrigger value="turmas">Turmas e eventos</TabsTrigger>
              <TabsTrigger value="cursos">Cursos</TabsTrigger>
              <TabsTrigger value="financeiro">Financeiro</TabsTrigger>
            </TabsList>

            <TabsContent value="painel" className="space-y-4">
              {regularize.length > 0 && (
                <Card className="border-amber-500/60">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-600" />NR-35: {regularize.length} certificado(s) de turma não presencial</CardTitle>
                    <CardDescription>Desde 16/07/2026 a NR-35 só aceita treinamento presencial (Portaria MTE nº 1.259/2026). Quem fez o treinamento a distância ou semipresencial precisa refazer ou completar a parte presencial até {fmtDate(NR35_REGULARIZE_UNTIL)}.</CardDescription>
                  </CardHeader>
                  <CardContent className="p-0">
                    <Table>
                      <TableHeader><TableRow><TableHead>Funcionário</TableHead><TableHead>Empresa</TableHead><TableHead>Turma</TableHead><TableHead /></TableRow></TableHeader>
                      <TableBody>{regularize.map(({ participant: p, training: t }) => (
                        <TableRow key={p.id}>
                          <TableCell className="font-medium">{emp(p.employee_id)?.name}</TableCell>
                          <TableCell className="text-sm text-muted-foreground">{companyName(p.company_id)}</TableCell>
                          <TableCell className="text-sm">{fmtDate(t.starts_at.slice(0, 10))} · {MODALITY[t.modality ?? "presencial"]}</TableCell>
                          <TableCell className="text-right"><Button size="sm" variant="outline" onClick={() => enrollFromPending(p.employee_id, t.course_id!, true)}><UserPlus className="h-4 w-4 mr-1" />Inscrever em turma presencial</Button></TableCell>
                        </TableRow>
                      ))}</TableBody>
                    </Table>
                  </CardContent>
                </Card>
              )}
              <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
                {stat("Sem o treinamento exigido", count("missing"), "text-destructive")}
                {stat("Certificado vencido", count("expired"), "text-destructive")}
                {stat("Vence em até 60 dias", count("soon"), "text-amber-600")}
                {stat("Turmas previstas", upcoming.length, "", () => setTab("turmas"))}
              </div>
              <Card>
                <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
                  <CardTitle className="text-base">Treinamentos pendentes por funcionário</CardTitle>
                  <Select value={filterCompany} onValueChange={setFilterCompany}>
                    <SelectTrigger className="w-56"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="all">Todas as empresas</SelectItem>{companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.trade_name || c.name}</SelectItem>)}</SelectContent>
                  </Select>
                </CardHeader>
                <CardContent className="p-0">
                  {!reqs.length ? <p className="p-6 text-sm text-muted-foreground">Diga em <b>Cursos</b> quais treinamentos cada empresa ou cargo exige; aqui aparecem os funcionários sem o certificado em dia.</p>
                    : !pending.length ? <p className="p-6 text-sm text-emerald-600 flex items-center gap-2"><CheckCircle2 className="h-4 w-4" />Todos os funcionários com os treinamentos exigidos em dia.</p> : (
                    <Table>
                      <TableHeader><TableRow><TableHead>Funcionário</TableHead><TableHead>Empresa</TableHead><TableHead>Curso</TableHead><TableHead>Situação</TableHead><TableHead /></TableRow></TableHeader>
                      <TableBody>{pending.map((s) => {
                        const e = emp(s.employee_id); const c = course(s.course_id);
                        return (
                          <TableRow key={`${s.employee_id}|${s.course_id}`}>
                            <TableCell className="font-medium">{e?.name}</TableCell>
                            <TableCell className="text-sm text-muted-foreground">{companyName(e?.company_id ?? null)}</TableCell>
                            <TableCell>{c?.name}{c?.nr && <span className="text-xs text-muted-foreground whitespace-nowrap"> · {c.nr}</span>}</TableCell>
                            <TableCell><Badge variant={s.state === "soon" ? "outline" : "destructive"} className={s.state === "soon" ? "border-amber-500 text-amber-700" : ""}>{COMPLIANCE[s.state]}</Badge>
                              {s.valid_until && <span className="text-xs text-muted-foreground ml-2">{fmtDate(s.valid_until)}</span>}</TableCell>
                            <TableCell className="text-right"><Button size="sm" variant="outline" onClick={() => enrollFromPending(s.employee_id, s.course_id)}><UserPlus className="h-4 w-4 mr-1" />Inscrever</Button></TableCell>
                          </TableRow>
                        );
                      })}</TableBody>
                    </Table>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="turmas">
              <Card><CardContent className="p-0">
                {!trainings.length ? <p className="p-6 text-sm text-muted-foreground">Nenhuma turma ou evento. Crie a primeira em <b>Nova turma ou evento</b>.</p> : (
                  <Table>
                    <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Turma ou evento</TableHead><TableHead>Empresa</TableHead><TableHead>Vagas</TableHead><TableHead>Situação</TableHead><TableHead /></TableRow></TableHeader>
                    <TableBody>{trainings.map((t) => {
                      const n = partsOf(t.id).length;
                      return (
                        <TableRow key={t.id} className="cursor-pointer" onClick={() => setOpenId(t.id)}>
                          <TableCell className="whitespace-nowrap">{fmtWhen(t.starts_at)}</TableCell>
                          <TableCell><div className="font-medium">{title(t)}</div><div className="text-xs text-muted-foreground">{t.kind === "event" ? "Evento" : `Treinamento ${MODALITY[t.modality ?? "presencial"].toLowerCase()}`}{t.place ? ` · ${t.place}` : ""}{t.instructor_name ? ` · ${t.instructor_name}` : ""}</div></TableCell>
                          <TableCell className="text-sm">{t.company_id ? companyName(t.company_id) : <span className="text-muted-foreground">Turma aberta</span>}</TableCell>
                          <TableCell className={cn("whitespace-nowrap", t.seats && n >= t.seats ? "text-amber-600 font-medium" : "")}>{n}{t.seats ? ` / ${t.seats}` : ""}</TableCell>
                          <TableCell>{statusBadge(t.status)}</TableCell>
                          <TableCell className="text-right"><Button size="sm" variant="ghost"><Users className="h-4 w-4 mr-1" />Abrir</Button></TableCell>
                        </TableRow>
                      );
                    })}</TableBody>
                  </Table>
                )}
              </CardContent></Card>
            </TabsContent>

            <TabsContent value="cursos">
              <Card><CardContent className="p-0">
                {!courses.length ? <p className="p-6 text-sm text-muted-foreground">Cadastre os cursos (ex.: NR-35 Trabalho em altura, 8 h, reciclagem a cada 24 meses) e diga quais empresas ou cargos os exigem.</p> : (
                  <Table>
                    <TableHeader><TableRow><TableHead>Curso</TableHead><TableHead>Norma</TableHead><TableHead>Carga</TableHead><TableHead>Reciclagem</TableHead><TableHead>Exigido em</TableHead><TableHead /></TableRow></TableHeader>
                    <TableBody>{courses.map((c) => {
                      const rs = reqs.filter((r) => r.course_id === c.id);
                      return (
                        <TableRow key={c.id} className={c.active ? "" : "opacity-60"}>
                          <TableCell className="font-medium">{c.name}</TableCell>
                          <TableCell>{c.nr}</TableCell>
                          <TableCell>{c.hours ? `${String(Number(c.hours)).replace(".", ",")} h` : ""}</TableCell>
                          <TableCell>{c.validity_months ? `a cada ${c.validity_months} meses` : "sem reciclagem"}</TableCell>
                          <TableCell className="text-sm text-muted-foreground">{rs.length ? rs.slice(0, 3).map((r) => `${companyName(r.company_id)}${r.role_id ? ` · ${roles.find((x) => x.id === r.role_id)?.name ?? ""}` : ""}`).join("; ") + (rs.length > 3 ? ` e mais ${rs.length - 3}` : "") : "—"}</TableCell>
                          <TableCell className="text-right whitespace-nowrap">
                            <Button size="icon" variant="ghost" title="Nova turma" onClick={() => newTraining({ course_id: c.id })}><CalendarPlus className="h-4 w-4" /></Button>
                            <Button size="icon" variant="ghost" title="Editar" onClick={() => setCourseForm({ ...c, hours: c.hours != null ? String(c.hours) : "", validity_months: c.validity_months != null ? String(c.validity_months) : "", reqs: rs.map((r) => ({ company_id: r.company_id, role_id: r.role_id })) })}><Pencil className="h-4 w-4" /></Button>
                            <Button size="icon" variant="ghost" title="Excluir" onClick={() => remove("sst_courses", c.id, `o curso ${c.name}`)}><Trash2 className="h-4 w-4" /></Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}</TableBody>
                  </Table>
                )}
              </CardContent></Card>
            </TabsContent>

            <TabsContent value="financeiro">
              <Card><CardContent className="p-0">
                {(() => {
                  const rows = trainings.filter((t) => t.status !== "canceled" && (t.price || t.cost));
                  if (!rows.length) return <p className="p-6 text-sm text-muted-foreground">Informe o valor por participante e o custo nas turmas para acompanhar a receita e o resultado.</p>;
                  let rev = 0, cost = 0;
                  const body = rows.map((t) => {
                    const n = partsOf(t.id).filter((p) => p.status !== "absent").length;
                    const r = n * Number(t.price ?? 0); const c = Number(t.cost ?? 0);
                    rev += r; cost += c;
                    return (
                      <TableRow key={t.id}>
                        <TableCell className="whitespace-nowrap">{fmtDate(t.starts_at.slice(0, 10))}</TableCell>
                        <TableCell className="font-medium">{title(t)}</TableCell>
                        <TableCell>{n}</TableCell>
                        <TableCell className="whitespace-nowrap">{t.price ? brl(Number(t.price)) : "—"}</TableCell>
                        <TableCell className="whitespace-nowrap">{brl(r)}</TableCell>
                        <TableCell className="whitespace-nowrap">{brl(c)}</TableCell>
                        <TableCell className={cn("whitespace-nowrap", r - c < 0 ? "text-destructive" : "text-emerald-600")}>{brl(r - c)}</TableCell>
                        <TableCell className="text-right">{t.billed ? <Badge variant="secondary" className="whitespace-nowrap">Cobrado {t.billed_at ? fmtDate(t.billed_at.slice(0, 10)) : ""}</Badge>
                          : t.price ? <Button size="sm" variant="outline" onClick={() => bill(t)}><Receipt className="h-4 w-4 mr-1" />Cobrar</Button> : null}</TableCell>
                      </TableRow>
                    );
                  });
                  return (
                    <Table>
                      <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Turma</TableHead><TableHead>Participantes</TableHead><TableHead>Valor</TableHead><TableHead>Receita</TableHead><TableHead>Custo</TableHead><TableHead>Resultado</TableHead><TableHead /></TableRow></TableHeader>
                      <TableBody>{body}
                        <TableRow className="font-semibold"><TableCell colSpan={4}>Total</TableCell><TableCell className="whitespace-nowrap">{brl(rev)}</TableCell><TableCell className="whitespace-nowrap">{brl(cost)}</TableCell><TableCell className={cn("whitespace-nowrap", rev - cost < 0 ? "text-destructive" : "text-emerald-600")}>{brl(rev - cost)}</TableCell><TableCell /></TableRow>
                      </TableBody>
                    </Table>
                  );
                })()}
              </CardContent></Card>
            </TabsContent>
          </Tabs>
        )}
      </div>

      {/* Curso */}
      <Dialog open={!!courseForm} onOpenChange={(o) => !o && setCourseForm(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{courseForm?.id ? "Editar curso" : "Novo curso"}</DialogTitle><DialogDescription>O conteúdo programático vai no certificado. A reciclagem define a validade.</DialogDescription></DialogHeader>
          {courseForm && <div className="grid gap-3">
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2"><Label>Nome</Label><Input value={courseForm.name ?? ""} onChange={(e) => setCourseForm({ ...courseForm, name: e.target.value })} placeholder="Trabalho em altura" /></div>
              <div><Label>Norma</Label><Input value={courseForm.nr ?? ""} onChange={(e) => setCourseForm({ ...courseForm, nr: e.target.value })} placeholder="NR-35" /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Carga horária (h)</Label><Input inputMode="decimal" value={courseForm.hours ?? ""} onChange={(e) => setCourseForm({ ...courseForm, hours: e.target.value })} /></div>
              <div><Label>Reciclagem (meses)</Label><Input inputMode="numeric" value={courseForm.validity_months ?? ""} onChange={(e) => setCourseForm({ ...courseForm, validity_months: e.target.value.replace(/\D/g, "") })} placeholder="vazio: não vence" /></div>
            </div>
            <div><Label>Conteúdo programático</Label><Textarea rows={4} value={courseForm.content ?? ""} onChange={(e) => setCourseForm({ ...courseForm, content: e.target.value })} /></div>
            <div className="space-y-2">
              <div className="flex items-center justify-between"><Label>Exigido para</Label>
                <Button size="sm" variant="outline" onClick={() => setCourseForm({ ...courseForm, reqs: [...(courseForm.reqs ?? []), { company_id: "", role_id: null }] })}><Plus className="h-4 w-4 mr-1" />Empresa ou cargo</Button></div>
              {(courseForm.reqs ?? []).map((r, i) => {
                const set = (v: Partial<{ company_id: string; role_id: string | null }>) => setCourseForm({ ...courseForm, reqs: courseForm.reqs!.map((x, j) => (j === i ? { ...x, ...v } : x)) });
                return (
                  <div key={i} className="flex gap-2">
                    <Select value={r.company_id || undefined} onValueChange={(v) => set({ company_id: v, role_id: null })}>
                      <SelectTrigger className="flex-1"><SelectValue placeholder="Empresa" /></SelectTrigger>
                      <SelectContent>{companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.trade_name || c.name}</SelectItem>)}</SelectContent>
                    </Select>
                    <Select value={r.role_id ?? "all"} onValueChange={(v) => set({ role_id: v === "all" ? null : v })} disabled={!r.company_id}>
                      <SelectTrigger className="flex-1"><SelectValue /></SelectTrigger>
                      <SelectContent><SelectItem value="all">Todos os cargos</SelectItem>{roles.filter((x) => x.company_id === r.company_id).map((x) => <SelectItem key={x.id} value={x.id}>{x.name}</SelectItem>)}</SelectContent>
                    </Select>
                    <Button size="icon" variant="ghost" onClick={() => setCourseForm({ ...courseForm, reqs: courseForm.reqs!.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                );
              })}
            </div>
            <label className="flex items-center gap-2 text-sm"><Checkbox checked={courseForm.active ?? true} onCheckedChange={(v) => setCourseForm({ ...courseForm, active: !!v })} />Ativo</label>
          </div>}
          <DialogFooter><Button variant="outline" onClick={() => setCourseForm(null)}>Cancelar</Button><Button onClick={saveCourse} disabled={saving}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Salvar</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Turma ou evento */}
      <Dialog open={!!trainingForm} onOpenChange={(o) => !o && setTrainingForm(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{trainingForm?.id ? "Editar turma" : "Nova turma ou evento"}</DialogTitle><DialogDescription>Vai para a Agenda; os inscritos com WhatsApp recebem lembrete na véspera.</DialogDescription></DialogHeader>
          {trainingForm && <div className="grid gap-3">
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Tipo</Label>
                <Select value={trainingForm.kind} onValueChange={(v) => setTrainingForm({ ...trainingForm, kind: v as SstTraining["kind"] })} disabled={!!trainingForm.id}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="training">Turma de curso</SelectItem><SelectItem value="event">Evento (palestra, SIPAT, simulado)</SelectItem></SelectContent>
                </Select></div>
              {trainingForm.kind === "event"
                ? <div><Label>Nome do evento</Label><Input value={trainingForm.title ?? ""} onChange={(e) => setTrainingForm({ ...trainingForm, title: e.target.value })} placeholder="SIPAT 2027" /></div>
                : <div><Label>Curso</Label>
                  <Select value={trainingForm.course_id ?? undefined} onValueChange={(v) => setTrainingForm({ ...trainingForm, course_id: v })}>
                    <SelectTrigger><SelectValue placeholder="Escolha" /></SelectTrigger>
                    <SelectContent>{courses.filter((c) => c.active || c.id === trainingForm.course_id).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}{c.nr ? ` · ${c.nr}` : ""}</SelectItem>)}</SelectContent>
                  </Select></div>}
            </div>
            {trainingForm.kind === "training" && <div><Label>Modalidade</Label>
              <Select value={trainingForm.modality ?? "presencial"} onValueChange={(v) => setTrainingForm({ ...trainingForm, modality: v as Modality })}>
                <SelectTrigger aria-label="Modalidade"><SelectValue /></SelectTrigger>
                <SelectContent>{(Object.keys(MODALITY) as Modality[]).map((m) => <SelectItem key={m} value={m}>{MODALITY[m]}</SelectItem>)}</SelectContent>
              </Select>
              {(() => { const w = modalityProblem(course(trainingForm.course_id ?? null)?.nr, trainingForm.modality ?? "presencial", trainingForm.start ? new Date(trainingForm.start).toISOString() : null); return w ? <p className="text-xs text-destructive mt-1">{w}</p> : null; })()}
            </div>}
            <div><Label>Empresa</Label>
              <Select value={trainingForm.company_id ?? "open"} onValueChange={(v) => setTrainingForm({ ...trainingForm, company_id: v === "open" ? null : v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="open">Turma aberta (várias empresas)</SelectItem>{companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.trade_name || c.name}</SelectItem>)}</SelectContent>
              </Select></div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Início</Label><Input type="datetime-local" value={trainingForm.start ?? ""} onChange={(e) => setTrainingForm({ ...trainingForm, start: e.target.value })} /></div>
              <div><Label>Fim</Label><Input type="datetime-local" value={trainingForm.end ?? ""} onChange={(e) => setTrainingForm({ ...trainingForm, end: e.target.value })} placeholder="pela carga horária" /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Local</Label><Input value={trainingForm.place ?? ""} onChange={(e) => setTrainingForm({ ...trainingForm, place: e.target.value })} /></div>
              <div><Label>Instrutor</Label>
                <Select value={trainingForm.instructor_id ?? "other"} onValueChange={(v) => setTrainingForm({ ...trainingForm, instructor_id: v === "other" ? null : v, instructor_name: v === "other" ? trainingForm.instructor_name : profs.find((p) => p.id === v)?.name ?? null })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="other">Outro (digitar)</SelectItem>{profs.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
                </Select>
                {!trainingForm.instructor_id && <Input className="mt-2" value={trainingForm.instructor_name ?? ""} onChange={(e) => setTrainingForm({ ...trainingForm, instructor_name: e.target.value })} placeholder="Nome do instrutor" />}
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div><Label>Vagas</Label><Input inputMode="numeric" value={trainingForm.seats ?? ""} onChange={(e) => setTrainingForm({ ...trainingForm, seats: e.target.value.replace(/\D/g, "") })} placeholder="sem limite" /></div>
              <div><Label>Valor por participante</Label><Input inputMode="decimal" value={trainingForm.price ?? ""} onChange={(e) => setTrainingForm({ ...trainingForm, price: e.target.value })} placeholder="R$" disabled={!!trainingForm.billed} /></div>
              <div><Label>Custo da turma</Label><Input inputMode="decimal" value={trainingForm.cost ?? ""} onChange={(e) => setTrainingForm({ ...trainingForm, cost: e.target.value })} placeholder="R$" /></div>
            </div>
            <div><Label>Observações</Label><Textarea rows={2} value={trainingForm.notes ?? ""} onChange={(e) => setTrainingForm({ ...trainingForm, notes: e.target.value })} /></div>
            <label className="flex items-center gap-2 text-sm"><Checkbox checked={trainingForm.remind ?? true} onCheckedChange={(v) => setTrainingForm({ ...trainingForm, remind: !!v })} />Lembrete no WhatsApp na véspera</label>
          </div>}
          <DialogFooter><Button variant="outline" onClick={() => setTrainingForm(null)}>Cancelar</Button><Button onClick={saveTraining} disabled={saving}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Salvar</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Turma aberta: participantes, presença e certificados */}
      <Dialog open={!!open && !trainingForm && !sign && !enroll} onOpenChange={(o) => !o && setOpenId(null)}>
        <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
          {open && <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 flex-wrap">{title(open)} {statusBadge(open.status)}</DialogTitle>
              <DialogDescription>{fmtWhen(open.starts_at)}{open.ends_at ? ` a ${fmtWhen(open.ends_at)}` : ""}{open.place ? ` · ${open.place}` : ""}{open.instructor_name ? ` · Instrutor: ${open.instructor_name}` : ""} · {open.company_id ? companyName(open.company_id) : "Turma aberta"} · {taken}{open.seats ? ` de ${open.seats} vagas` : " inscrito(s)"}</DialogDescription>
            </DialogHeader>
            <div className="flex flex-wrap gap-2">
              {open.status === "planned" && <Button size="sm" onClick={() => setEnroll({ company_id: open.company_id ?? undefined, employees: [] })} disabled={!!open.seats && taken >= open.seats}><UserPlus className="h-4 w-4 mr-1" />Inscrever</Button>}
              <Button size="sm" variant="outline" onClick={() => attendance(open)}><ClipboardList className="h-4 w-4 mr-1" />Lista de presença</Button>
              {open.status === "done" && <Button size="sm" variant="outline" onClick={() => certificates(open)}><Award className="h-4 w-4 mr-1" />Certificados</Button>}
              {open.status === "planned" && <Button size="sm" variant="outline" onClick={() => setTrainingStatus(open, "done")}><CheckCircle2 className="h-4 w-4 mr-1" />Concluir turma</Button>}
              {open.status !== "planned" && <Button size="sm" variant="ghost" onClick={() => setTrainingStatus(open, "planned")}>Reabrir</Button>}
              <Button size="sm" variant="ghost" onClick={() => setTrainingForm({ ...open, seats: open.seats != null ? String(open.seats) : "", price: open.price != null ? String(open.price) : "", cost: open.cost != null ? String(open.cost) : "", start: toLocal(open.starts_at), end: toLocal(open.ends_at) })}><Pencil className="h-4 w-4 mr-1" />Editar</Button>
              {open.status === "planned" && <Button size="sm" variant="ghost" onClick={() => setTrainingStatus(open, "canceled")}>Cancelar turma</Button>}
              <Button size="sm" variant="ghost" className="text-destructive" onClick={() => remove("sst_trainings", open.id, "esta turma e as inscrições")}><Trash2 className="h-4 w-4 mr-1" />Excluir</Button>
            </div>
            {!partsOf(open.id).length ? <p className="text-sm text-muted-foreground py-6">Nenhum inscrito. Use <b>Inscrever</b>.</p> : (
              <Table>
                <TableHeader><TableRow><TableHead>Participante</TableHead><TableHead>Presença</TableHead><TableHead className="w-24">Nota</TableHead><TableHead>Aprovado</TableHead><TableHead>Assinatura</TableHead><TableHead>Certificado</TableHead><TableHead /></TableRow></TableHeader>
                <TableBody>{rowsOf(open).map(({ p, e }) => (
                  <TableRow key={p.id}>
                    <TableCell><div className="font-medium">{e.name}</div><div className="text-xs text-muted-foreground">{e.company}{p.reminder_id ? " · lembrete agendado" : ""}</div></TableCell>
                    <TableCell>
                      <Select value={p.status} onValueChange={(v) => updatePart(p, { status: v as ParticipantStatus })} disabled={open.status === "canceled"}>
                        <SelectTrigger className="w-32 h-8"><SelectValue /></SelectTrigger>
                        <SelectContent>{(Object.keys(PARTICIPANT_STATUS) as ParticipantStatus[]).map((k) => <SelectItem key={k} value={k}>{PARTICIPANT_STATUS[k]}</SelectItem>)}</SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell><Input className="h-8" inputMode="decimal" defaultValue={p.score ?? ""} onBlur={(ev) => { const v = ev.target.value.trim(); const n = v === "" ? null : Number(v.replace(",", ".")); if (n !== (p.score == null ? null : Number(p.score))) updatePart(p, { score: n }); }} /></TableCell>
                    <TableCell><Checkbox checked={!!p.passed} disabled={p.status !== "present"} onCheckedChange={(v) => updatePart(p, { passed: !!v })} /></TableCell>
                    <TableCell>{p.signature_url ? <img src={p.signature_url} alt="Assinatura" className="h-8 max-w-[120px] object-contain" /> : open.status !== "canceled" && p.status !== "absent" ? <Button size="sm" variant="outline" onClick={() => setSign(p)}><Signature className="h-4 w-4 mr-1" />Assinar</Button> : null}</TableCell>
                    <TableCell>{p.cert_code ? <button className="text-left" onClick={() => certificates(open, p)}><Badge variant="secondary" className="whitespace-nowrap"><Award className="h-3 w-3 mr-1" />{p.cert_code}</Badge>{p.valid_until && <div className="text-xs text-muted-foreground">até {fmtDate(p.valid_until)}</div>}</button> : <span className="text-xs text-muted-foreground">{open.status === "done" ? "—" : "ao concluir"}</span>}</TableCell>
                    <TableCell className="text-right">{!p.cert_code && <Button size="icon" variant="ghost" title="Retirar da turma" onClick={() => remove("sst_training_participants", p.id, `${e.name} da turma`)}><Trash2 className="h-4 w-4" /></Button>}</TableCell>
                  </TableRow>
                ))}</TableBody>
              </Table>
            )}
          </>}
        </DialogContent>
      </Dialog>

      {/* Inscrição */}
      <Dialog open={!!enroll} onOpenChange={(o) => !o && setEnroll(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Inscrever na turma</DialogTitle><DialogDescription>{open ? title(open) : ""}{open?.seats ? ` · ${Math.max(0, open.seats - taken)} vaga(s)` : ""}</DialogDescription></DialogHeader>
          {enroll && <div className="grid gap-3">
            {!open?.company_id && <div><Label>Empresa</Label>
              <Select value={enroll.company_id} onValueChange={(v) => setEnroll({ company_id: v, employees: [] })}>
                <SelectTrigger><SelectValue placeholder="Escolha" /></SelectTrigger>
                <SelectContent>{companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.trade_name || c.name}</SelectItem>)}</SelectContent>
              </Select></div>}
            {enrollCompany && <div>
              <div className="flex items-center justify-between"><Label>Funcionários ({enroll.employees.length})</Label>
                {open?.course_id && <button className="text-sm font-medium" onClick={() => setEnroll({ ...enroll, employees: enrollEmps.filter(needs).map((e) => e.id) })}>Só quem precisa</button>}</div>
              <div className="border rounded-md max-h-64 overflow-y-auto p-2 mt-1 space-y-1">
                {!enrollEmps.length ? <p className="text-sm text-muted-foreground p-2">Todos os funcionários desta empresa já estão inscritos.</p> : enrollEmps.map((e) => (
                  <label key={e.id} className="flex items-center gap-2 text-sm py-0.5">
                    <Checkbox checked={enroll.employees.includes(e.id)} onCheckedChange={(v) => setEnroll({ ...enroll, employees: v ? [...enroll.employees, e.id] : enroll.employees.filter((x) => x !== e.id) })} />
                    {e.name}{needs(e) && <Badge variant="outline" className="ml-auto text-[10px] border-amber-500 text-amber-700">precisa</Badge>}
                  </label>
                ))}
              </div>
            </div>}
          </div>}
          <DialogFooter><Button variant="outline" onClick={() => setEnroll(null)}>Cancelar</Button><Button onClick={saveEnroll} disabled={saving}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Inscrever</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Assinatura da presença */}
      <Dialog open={!!sign} onOpenChange={(o) => !o && setSign(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Assinar presença</DialogTitle><DialogDescription>{sign ? `${emp(sign.employee_id)?.name} · ${open ? title(open) : ""}` : ""}. A data e a hora são as do servidor.</DialogDescription></DialogHeader>
          <SignaturePad ref={pad} />
          <DialogFooter><Button variant="outline" onClick={() => setSign(null)}>Cancelar</Button><Button onClick={saveSign} disabled={saving}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Confirmar presença</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
