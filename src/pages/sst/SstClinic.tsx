/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Segurança do Trabalho › Sala de atendimento: chegada dos funcionários (pelo agendamento do dia ou sem
 * agendamento), senha e fila, chamada para a sala (aparece no painel da TV), prontuário do atendimento e
 * as fichas clínicas (anamnese e exame físico) que a clínica monta do seu jeito.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { todayIso } from "@/lib/sst-leaves";
import { ASO_KINDS, type AsoKind, type SstExamSchedule } from "@/lib/sst-pcmso";
import { CONSULTATION_STATUS, DEFAULT_FORM, FIELD_TYPES, type ClinicalForm, type Consultation, type ConsultationStatus, type FieldType, type FormField } from "@/lib/sst-clinic";
import { ConsultationDialog } from "@/components/sst/ConsultationDialog";
import { EmployeeRecordButton } from "@/components/sst/EmployeeRecord";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, ClipboardList, Clock, DoorOpen, Megaphone, MonitorPlay, Pencil, Plus, Stethoscope, Trash2, UserCheck, UserX, Users } from "lucide-react";

type Emp = { id: string; name: string; company_id: string };
type Company = { id: string; name: string; trade_name: string | null };
const ROOMS_KEY = "sst-rooms";
const minutes = (from: string | null, to?: string | null) => (from ? Math.max(0, Math.round(((to ? new Date(to) : new Date()).getTime() - new Date(from).getTime()) / 60000)) : null);

export default function SstClinicPage() {
  const { effectiveTenantId } = useAuth();
  const tenant = effectiveTenantId ?? "";
  return (
    <AppLayout>
      <div className="p-4 md:p-8 space-y-6 max-w-7xl mx-auto">
        <PageHeader icon={Stethoscope} title="Sala de atendimento" description="Chegada, senha, chamada no painel, prontuário do atendimento e fichas clínicas."
          actions={<Button variant="outline" onClick={() => window.open("/sst/painel-chamada", "_blank")}><MonitorPlay className="h-4 w-4 mr-2" />Abrir painel de chamada</Button>} />
        <Tabs defaultValue="fila">
          <TabsList><TabsTrigger value="fila"><Users className="h-4 w-4 mr-1" />Fila do dia</TabsTrigger><TabsTrigger value="fichas"><ClipboardList className="h-4 w-4 mr-1" />Fichas clínicas</TabsTrigger></TabsList>
          <TabsContent value="fila" className="mt-4"><Queue tenant={tenant} /></TabsContent>
          <TabsContent value="fichas" className="mt-4"><Forms tenant={tenant} /></TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
}

function Queue({ tenant }: { tenant: string }) {
  const [day, setDay] = useState(todayIso());
  const [rows, setRows] = useState<Consultation[]>([]);
  const [schedules, setSchedules] = useState<SstExamSchedule[]>([]);
  const [emps, setEmps] = useState<Emp[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [open, setOpen] = useState<Consultation | null>(null);
  const [walkIn, setWalkIn] = useState<{ company_id?: string; employee_id?: string; kind: AsoKind } | null>(null);
  const [rooms, setRooms] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem(ROOMS_KEY) || "") as string[]; } catch { return ["Consultório 1", "Audiometria", "Coleta"]; } });
  const [room, setRoom] = useState(rooms[0] ?? "Consultório 1");
  const [newRoom, setNewRoom] = useState("");

  const load = useCallback(async () => {
    if (!tenant) return;
    const [c, s, e, co] = await Promise.all([
      db.from("sst_consultations").select("*").eq("tenant_id", tenant).eq("day", day).order("queue_number"),
      db.from("sst_exam_schedules").select("*").eq("tenant_id", tenant).gte("scheduled_at", `${day}T00:00:00`).lte("scheduled_at", `${day}T23:59:59`).order("scheduled_at"),
      db.from("sst_employees").select("id, name, company_id").eq("tenant_id", tenant).neq("status", "dismissed").order("name"),
      db.from("sst_companies").select("id, name, trade_name").eq("tenant_id", tenant).eq("is_active", true).order("name"),
    ]);
    setRows((c.data as Consultation[]) ?? []);
    setSchedules((s.data as SstExamSchedule[]) ?? []);
    setEmps((e.data as Emp[]) ?? []);
    setCompanies((co.data as Company[]) ?? []);
  }, [tenant, day]);
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, [load]);

  const emp = (id: string) => emps.find((x) => x.id === id);
  const company = (id: string) => { const c = companies.find((x) => x.id === id); return c?.trade_name || c?.name || ""; };
  const pending = schedules.filter((s) => s.status === "scheduled" && !rows.some((r) => r.schedule_id === s.id && r.status !== "missed"));
  const done = rows.filter((r) => r.status === "done");
  const waits = rows.filter((r) => r.called_at || r.started_at).map((r) => minutes(r.arrived_at, r.called_at ?? r.started_at)).filter((x): x is number => x != null);
  const avgWait = waits.length ? Math.round(waits.reduce((a, b) => a + b, 0) / waits.length) : null;

  const checkIn = async (values: Record<string, unknown>) => {
    const { error } = await db.from("sst_consultations").insert({ tenant_id: tenant, day, ...values });
    if (error) { toast.error(error.message); return; }
    toast.success("Chegada registrada. Senha gerada.");
    setWalkIn(null);
    load();
  };
  const setStatus = async (r: Consultation, status: ConsultationStatus, extra: Record<string, unknown> = {}) => {
    const { error } = await db.from("sst_consultations").update({ status, ...extra }).eq("id", r.id);
    if (error) { toast.error(error.message); return; }
    load();
  };
  const addRoom = () => {
    const n = newRoom.trim(); if (!n || rooms.includes(n)) return;
    const next = [...rooms, n]; setRooms(next); setRoom(n); setNewRoom(""); localStorage.setItem(ROOMS_KEY, JSON.stringify(next));
  };

  const cols: { key: string; label: string; statuses: ConsultationStatus[] }[] = [
    { key: "wait", label: "Aguardando", statuses: ["waiting"] },
    { key: "room", label: "Chamados e em atendimento", statuses: ["called", "in_progress"] },
    { key: "done", label: "Concluídos e faltas", statuses: ["done", "missed"] },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1"><Label htmlFor="day">Dia</Label><Input id="day" type="date" className="w-44" value={day} onChange={(e) => setDay(e.target.value || todayIso())} /></div>
        <div className="space-y-1"><Label>Sala para chamar</Label><Select value={room} onValueChange={setRoom}><SelectTrigger className="w-48" aria-label="Sala"><SelectValue /></SelectTrigger>
          <SelectContent>{rooms.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent></Select></div>
        <div className="flex items-end gap-1"><Input placeholder="Nova sala" className="w-36" value={newRoom} onChange={(e) => setNewRoom(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addRoom()} /><Button variant="outline" size="icon" onClick={addRoom} aria-label="Incluir sala"><Plus className="h-4 w-4" /></Button></div>
        <Button className="ml-auto" onClick={() => setWalkIn({ kind: "periodico" })}><UserCheck className="h-4 w-4 mr-2" />Chegada sem agendamento</Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat icon={Users} value={rows.filter((r) => r.status === "waiting").length} label="aguardando" />
        <Stat icon={Stethoscope} value={rows.filter((r) => r.status === "called" || r.status === "in_progress").length} label="em atendimento" />
        <Stat icon={UserCheck} value={done.length} label="concluídos" />
        <Stat icon={Clock} value={avgWait == null ? "—" : `${avgWait} min`} label="espera média até a chamada" />
      </div>

      {pending.length > 0 && <Card><CardHeader className="pb-2"><CardTitle className="text-base">Agendados para o dia ({pending.length})</CardTitle></CardHeader>
        <CardContent className="flex flex-wrap gap-2">{pending.map((s) => <div key={s.id} className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
          <span className="font-medium">{s.scheduled_at.slice(11, 16)}</span><span>{emp(s.employee_id)?.name ?? "—"}</span><Badge variant="outline">{ASO_KINDS[s.kind]}</Badge>
          <Button size="sm" variant="secondary" onClick={() => checkIn({ company_id: s.company_id, employee_id: s.employee_id, kind: s.kind, schedule_id: s.id })}>Chegou</Button></div>)}</CardContent></Card>}

      <div className="grid gap-4 lg:grid-cols-3">
        {cols.map((col) => {
          const list = rows.filter((r) => col.statuses.includes(r.status));
          return <div key={col.key} className="rounded-xl border bg-muted/30 p-3 space-y-2 min-h-40">
            <div className="flex items-center justify-between text-sm font-semibold"><span>{col.label}</span><Badge variant="secondary">{list.length}</Badge></div>
            {list.map((r) => {
              const wait = minutes(r.arrived_at, r.called_at ?? r.started_at);
              return <Card key={r.id} className="shadow-sm"><CardContent className="p-3 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div><div className="font-semibold">{emp(r.employee_id)?.name ?? "—"}</div><div className="text-xs text-muted-foreground">{company(r.company_id)} · {ASO_KINDS[r.kind]}</div></div>
                  <div className="text-right"><div className="font-mono text-lg font-bold">{String(r.queue_number ?? 0).padStart(3, "0")}</div><Badge className={CONSULTATION_STATUS[r.status].tone} variant="secondary">{CONSULTATION_STATUS[r.status].label}</Badge></div>
                </div>
                <div className="text-xs text-muted-foreground">{[r.room, r.status === "waiting" && wait != null ? `esperando há ${wait} min` : r.finished_at ? `atendido em ${minutes(r.started_at, r.finished_at) ?? "—"} min` : null].filter(Boolean).join(" · ")}</div>
                <div className="flex flex-wrap gap-1">
                  {(r.status === "waiting" || r.status === "called") && <Button size="sm" variant="outline" onClick={() => setStatus(r, "called", { room })}><Megaphone className="h-3.5 w-3.5 mr-1" />{r.status === "called" ? "Chamar de novo" : "Chamar"}</Button>}
                  {r.status !== "missed" && <Button size="sm" onClick={async () => { if (r.status === "waiting" || r.status === "called") await setStatus(r, "in_progress", { room: r.room ?? room }); setOpen({ ...r, status: r.status === "done" ? "done" : "in_progress" }); }}><Stethoscope className="h-3.5 w-3.5 mr-1" />{r.status === "done" ? "Prontuário" : "Atender"}</Button>}
                  {r.status === "waiting" && <Button size="sm" variant="ghost" onClick={() => setStatus(r, "missed")}><UserX className="h-3.5 w-3.5 mr-1" />Faltou</Button>}
                  {r.status === "missed" && <Button size="sm" variant="ghost" onClick={() => setStatus(r, "waiting")}>Voltar à fila</Button>}
                </div>
              </CardContent></Card>;
            })}
            {list.length === 0 && <p className="text-xs text-muted-foreground px-1">Ninguém aqui.</p>}
          </div>;
        })}
      </div>

      {open && <ConsultationDialog tenant={tenant} c={open} onClose={() => setOpen(null)} onSaved={load} />}
      <Dialog open={!!walkIn} onOpenChange={(o) => !o && setWalkIn(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Chegada sem agendamento</DialogTitle></DialogHeader>
          {walkIn && <div className="grid gap-3">
            <div className="space-y-1"><Label>Empresa *</Label><Select value={walkIn.company_id ?? ""} onValueChange={(v) => setWalkIn({ ...walkIn, company_id: v, employee_id: undefined })}><SelectTrigger aria-label="Empresa"><SelectValue placeholder="Escolha" /></SelectTrigger>
              <SelectContent>{companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.trade_name || c.name}</SelectItem>)}</SelectContent></Select></div>
            <div className="space-y-1"><Label>Funcionário *</Label><Select value={walkIn.employee_id ?? ""} onValueChange={(v) => setWalkIn({ ...walkIn, employee_id: v })} disabled={!walkIn.company_id}><SelectTrigger aria-label="Funcionário"><SelectValue placeholder="Escolha" /></SelectTrigger>
              <SelectContent>{emps.filter((e) => e.company_id === walkIn.company_id).map((e) => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}</SelectContent></Select></div>
            <div className="space-y-1"><Label>Tipo de exame</Label><Select value={walkIn.kind} onValueChange={(v) => setWalkIn({ ...walkIn, kind: v as AsoKind })}><SelectTrigger aria-label="Tipo de exame"><SelectValue /></SelectTrigger>
              <SelectContent>{(Object.keys(ASO_KINDS) as AsoKind[]).map((k) => <SelectItem key={k} value={k}>{ASO_KINDS[k]}</SelectItem>)}</SelectContent></Select></div>
            {walkIn.employee_id && <EmployeeRecordButton tenant={tenant} employeeId={walkIn.employee_id} label="Ver prontuário" variant="ghost" />}
          </div>}
          <DialogFooter><Button variant="outline" onClick={() => setWalkIn(null)}>Cancelar</Button>
            <Button disabled={!walkIn?.company_id || !walkIn?.employee_id} onClick={() => walkIn && checkIn({ company_id: walkIn.company_id, employee_id: walkIn.employee_id, kind: walkIn.kind })}>Registrar chegada</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Stat({ icon: Icon, value, label }: { icon: typeof Users; value: string | number; label: string }) {
  return <Card><CardContent className="flex items-center gap-3 p-4"><div className="rounded-lg bg-primary/10 p-2"><Icon className="h-5 w-5 text-primary" /></div>
    <div><div className="text-2xl font-semibold leading-none">{value}</div><div className="text-sm text-muted-foreground">{label}</div></div></CardContent></Card>;
}

function Forms({ tenant }: { tenant: string }) {
  const [forms, setForms] = useState<ClinicalForm[]>([]);
  const [edit, setEdit] = useState<Partial<ClinicalForm> | null>(null);
  const load = useCallback(async () => {
    if (!tenant) return;
    const { data } = await db.from("sst_clinical_forms").select("*").eq("tenant_id", tenant).order("name");
    setForms((data as ClinicalForm[]) ?? []);
  }, [tenant]);
  useEffect(() => { load(); }, [load]);

  const save = async (f: Partial<ClinicalForm>) => {
    const values = { name: f.name, fields: f.fields ?? [], is_active: f.is_active ?? true };
    const { error } = f.id ? await db.from("sst_clinical_forms").update(values).eq("id", f.id) : await db.from("sst_clinical_forms").insert({ ...values, tenant_id: tenant });
    if (error) { toast.error(error.message); return; }
    toast.success("Ficha salva."); setEdit(null); load();
  };
  const remove = async (f: ClinicalForm) => {
    if (!window.confirm(`Excluir a ficha "${f.name}"? Atendimentos já feitos guardam as respostas.`)) return;
    const { error } = await db.from("sst_clinical_forms").delete().eq("id", f.id);
    if (error) toast.error(error.message); else load();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => setEdit({ name: "", fields: [], is_active: true })}><Plus className="h-4 w-4 mr-2" />Nova ficha</Button>
        <Button variant="outline" onClick={() => save({ name: DEFAULT_FORM.name, fields: DEFAULT_FORM.fields.map((f) => ({ ...f, key: "" })), is_active: true })}>Criar a ficha padrão de anamnese</Button>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {forms.map((f) => <Card key={f.id}><CardContent className="flex items-center justify-between gap-3 p-4">
          <div><div className="font-medium">{f.name}</div><div className="text-sm text-muted-foreground">{(f.fields ?? []).filter((x) => x.type !== "section").length} perguntas{!f.is_active && " · desativada"}</div></div>
          <div className="flex gap-1"><Button size="icon" variant="ghost" aria-label="Editar" onClick={() => setEdit(f)}><Pencil className="h-4 w-4" /></Button><Button size="icon" variant="ghost" aria-label="Excluir" onClick={() => remove(f)}><Trash2 className="h-4 w-4" /></Button></div>
        </CardContent></Card>)}
        {forms.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma ficha ainda. Comece pela ficha padrão e ajuste as perguntas.</p>}
      </div>
      {edit && <FormEditor value={edit} onClose={() => setEdit(null)} onSave={save} />}
    </div>
  );
}

function FormEditor({ value, onClose, onSave }: { value: Partial<ClinicalForm>; onClose: () => void; onSave: (f: Partial<ClinicalForm>) => void }) {
  const [f, setF] = useState(value);
  const fields = useMemo(() => f.fields ?? [], [f.fields]);
  const setField = (i: number, p: Partial<FormField>) => setF({ ...f, fields: fields.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  const move = (i: number, d: number) => { const n = [...fields]; const [x] = n.splice(i, 1); n.splice(i + d, 0, x); setF({ ...f, fields: n }); };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{f.id ? "Editar ficha clínica" : "Nova ficha clínica"}</DialogTitle></DialogHeader>
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1 flex-1"><Label htmlFor="ff-name">Nome *</Label><Input id="ff-name" value={f.name ?? ""} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
          <label className="flex items-center gap-2 text-sm h-9"><Switch checked={f.is_active ?? true} onCheckedChange={(v) => setF({ ...f, is_active: v })} />Ativa</label>
        </div>
        <div className="space-y-2">
          {fields.map((x, i) => <div key={i} className={`flex flex-wrap items-center gap-2 rounded-md border p-2 ${x.type === "section" ? "bg-muted/50" : ""}`}>
            <Input className="flex-1 min-w-48" aria-label="Pergunta" value={x.label} onChange={(e) => setField(i, { label: e.target.value })} />
            <Select value={x.type} onValueChange={(v) => setField(i, { type: v as FieldType })}><SelectTrigger className="w-40" aria-label="Tipo"><SelectValue /></SelectTrigger>
              <SelectContent>{(Object.keys(FIELD_TYPES) as FieldType[]).map((t) => <SelectItem key={t} value={t}>{FIELD_TYPES[t]}</SelectItem>)}</SelectContent></Select>
            {x.type === "select" && <Input className="w-full" placeholder="Opções separadas por vírgula" value={(x.options ?? []).join(", ")} onChange={(e) => setField(i, { options: e.target.value.split(",").map((o) => o.trim()).filter(Boolean) })} />}
            <Button size="icon" variant="ghost" aria-label="Subir" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp className="h-4 w-4" /></Button>
            <Button size="icon" variant="ghost" aria-label="Descer" disabled={i === fields.length - 1} onClick={() => move(i, 1)}><ArrowDown className="h-4 w-4" /></Button>
            <Button size="icon" variant="ghost" aria-label="Remover" onClick={() => setF({ ...f, fields: fields.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4" /></Button>
          </div>)}
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setF({ ...f, fields: [...fields, { key: "", label: "", type: "text" }] })}><Plus className="h-4 w-4 mr-1" />Pergunta</Button>
            <Button variant="outline" size="sm" onClick={() => setF({ ...f, fields: [...fields, { key: "", label: "Nova seção", type: "section" }] })}><DoorOpen className="h-4 w-4 mr-1" />Seção</Button>
          </div>
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button disabled={!f.name?.trim()} onClick={() => onSave(f)}>Salvar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
