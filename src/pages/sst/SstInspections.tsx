/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Segurança do Trabalho › Inspeções e denúncias: checklists, inspeções no celular com fotos (também
 * sem internet, enviadas depois), investigação de acidentes com ações no plano, canal de denúncias
 * anônimo (Lei 14.457/2022) e o quadro de acidentes da NR-4 com as taxas de frequência e gravidade.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { cn } from "@/lib/utils";
import { fmtDate } from "@/lib/sst";
import { ACCIDENT_KINDS, fmtWhen, leaveDays, todayIso, type SstAccident, type SstLeave } from "@/lib/sst-leaves";
import {
  ANSWERS, CATEGORIES, EVENT_KINDS, REPORT_STATUS, TEMPLATES, json, printInspection, printInvestigation, printNr4, queued, rates, saveInspection, shrinkPhoto, syncQueue,
  type Answer, type Checklist, type ChecklistItem, type Inspection, type InspectionAnswer, type Investigation, type Report, type ReportEvent, type ReportStatus,
} from "@/lib/sst-inspections";
import { toast } from "sonner";
import { Camera, ClipboardCheck, CloudOff, Copy, FileText, Link2, Loader2, Megaphone, Pencil, Plus, QrCode, RefreshCw, Search, Trash2, X } from "lucide-react";

type Company = { id: string; name: string; trade_name: string | null; report_key: string | null };
type Emp = { id: string; name: string; sector_id: string | null };
type Action = { id: string; title: string; due_date: string | null; status: string; accident_id: string | null; inspection_id: string | null };
type InspForm = { id?: string; company_id?: string; checklist_id?: string | null; title: string; place: string; inspector_name: string; notes: string; answers: InspectionAnswer[]; client_uid?: string };
type AccRow = SstAccident & { investigation: Investigation | null; investigation_status: "open" | "done" | null; investigated_at: string | null };

const DRAFT_KEY = "omniflow.sst.inspecao.rascunho";
const emptyInv: Investigation = { team: "", sequence: "", immediate: "", whys: ["", "", ""], root_cause: "", conclusion: "" };

export default function SstInspectionsPage() {
  const { effectiveTenantId, user } = useAuth();
  const tenant = effectiveTenantId ?? "";
  const [tab, setTab] = useState("inspecoes");
  const [companies, setCompanies] = useState<Company[]>([]);
  const [lists, setLists] = useState<Checklist[]>([]);
  const [insps, setInsps] = useState<Inspection[]>([]);
  const [accs, setAccs] = useState<AccRow[]>([]);
  const [leaves, setLeaves] = useState<SstLeave[]>([]);
  const [actions, setActions] = useState<Action[]>([]);
  const [emps, setEmps] = useState<Emp[]>([]);
  const [sectors, setSectors] = useState<{ id: string; name: string }[]>([]);
  const [reports, setReports] = useState<Report[] | null>(null); // null: sem permissão
  const [events, setEvents] = useState<ReportEvent[]>([]);
  const [people, setPeople] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pending, setPending] = useState(0);
  const [form, setForm] = useState<InspForm | null>(null);
  const [view, setView] = useState<Inspection | null>(null);
  const [listForm, setListForm] = useState<{ id?: string; name: string; description: string; items: ChecklistItem[] } | null>(null);
  const [inv, setInv] = useState<{ acc: AccRow; data: Investigation; action: string; due: string } | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [note, setNote] = useState("");
  const [channel, setChannel] = useState<{ company: Company; qr: string } | null>(null);
  const [nr4, setNr4] = useState({ company: "", from: `${new Date().getFullYear()}-01-01`, to: todayIso(), hours: "" });

  const load = useCallback(async () => {
    if (!tenant) return;
    const [c, l, i, a, lv, ac, e, s, r, ev, pf] = await Promise.all([
      db.from("sst_companies").select("id, name, trade_name, report_key").eq("tenant_id", tenant).eq("is_active", true).order("name"),
      db.from("sst_checklists").select("*").eq("tenant_id", tenant).order("name"),
      db.from("sst_inspections").select("*").eq("tenant_id", tenant).order("created_at", { ascending: false }).limit(500),
      db.from("sst_accidents").select("*").eq("tenant_id", tenant).order("occurred_at", { ascending: false }),
      db.from("sst_leaves").select("*").eq("tenant_id", tenant).not("accident_id", "is", null),
      db.from("sst_actions").select("id, title, due_date, status, accident_id, inspection_id").eq("tenant_id", tenant).or("accident_id.not.is.null,inspection_id.not.is.null"),
      db.from("sst_employees").select("id, name, sector_id").eq("tenant_id", tenant),
      db.from("sst_sectors").select("id, name").eq("tenant_id", tenant),
      db.from("sst_reports").select("*").eq("tenant_id", tenant).order("created_at", { ascending: false }),
      db.from("sst_report_events").select("*").eq("tenant_id", tenant).order("created_at"),
      db.from("profiles").select("id, full_name").eq("tenant_id", tenant),
    ]);
    setCompanies((c.data as Company[]) || []);
    setLists(((l.data as any[]) || []).map((x) => ({ ...x, items: json<ChecklistItem[]>(x.items, []) })));
    setInsps(((i.data as any[]) || []).map((x) => ({ ...x, answers: json<InspectionAnswer[]>(x.answers, []) })));
    setAccs(((a.data as any[]) || []).map((x) => ({ ...x, investigation: json<Investigation | null>(x.investigation, null) })));
    setLeaves((lv.data as SstLeave[]) || []); setActions((ac.data as Action[]) || []); setEmps((e.data as Emp[]) || []); setSectors((s.data as any[]) || []);
    setReports(r.error ? null : (r.data as Report[]) || []); setEvents((ev.data as ReportEvent[]) || []);
    setPeople(Object.fromEntries(((pf.data as any[]) || []).map((x) => [x.id, x.full_name])));
    setPending(queued(tenant).length);
    setLoading(false);
  }, [tenant]);
  useEffect(() => { load(); }, [load]);

  // Fila sem internet: envia ao abrir a tela e quando a conexão volta
  const sync = useCallback(async () => {
    if (!tenant || !queued(tenant).length || !navigator.onLine) return;
    const r = await syncQueue(tenant);
    if (r.sent) toast.success(`${r.sent} inspeção(ões) feita(s) sem internet enviada(s).`);
    if (r.failed) toast.error(`Não foi possível enviar: ${r.failed}`);
    load();
  }, [tenant, load]);
  useEffect(() => { sync(); window.addEventListener("online", sync); return () => window.removeEventListener("online", sync); }, [sync]);
  // Inspeção em andamento fica guardada no aparelho (fechar a aba não perde o que foi preenchido)
  useEffect(() => { if (form && !form.id) localStorage.setItem(DRAFT_KEY, JSON.stringify(form)); }, [form]);

  const companyName = (id: string | null | undefined) => { const c = companies.find((x) => x.id === id); return c ? c.trade_name || c.name : ""; };
  const empName = (id: string) => emps.find((x) => x.id === id)?.name ?? "";
  const brand = async () => {
    const { data } = await db.from("tenants").select("name, logo_url").eq("id", tenant).maybeSingle();
    return { name: (data as any)?.name ?? "", logo_url: (data as any)?.logo_url ?? null };
  };
  const printWin = () => { const w = window.open("", "_blank", "width=1000,height=900"); if (!w) toast.error("Libere as janelas pop-up para imprimir."); else w.document.open(); return w; };

  // ---------------------------------------------------------------- inspeções
  const newInspection = () => {
    const saved = localStorage.getItem(DRAFT_KEY);
    if (saved && window.confirm("Há uma inspeção não salva neste aparelho. Continuar de onde parou?")) { setForm(JSON.parse(saved)); return; }
    localStorage.removeItem(DRAFT_KEY);
    setForm({ title: "", place: "", inspector_name: (user?.id && people[user.id]) || "", notes: "", answers: [] });
  };
  const pickList = (id: string) => {
    const l = lists.find((x) => x.id === id);
    if (!form || !l) return;
    setForm({ ...form, checklist_id: id, title: form.title || l.name, answers: l.items.map((it) => ({ ...it, answer: null, note: null, photos: [], action: true })) });
  };
  const setAnswer = (k: number, patch: Partial<InspectionAnswer>) => form && setForm({ ...form, answers: form.answers.map((a, i) => (i === k ? { ...a, ...patch } : a)) });
  const addPhoto = async (k: number, files: FileList | null) => {
    if (!form || !files?.length) return;
    try {
      const shots = await Promise.all([...files].slice(0, 6).map(shrinkPhoto));
      setAnswer(k, { photos: [...form.answers[k].photos, ...shots].slice(0, 6) });
    } catch (e) { toast.error((e as Error).message); }
  };
  const submit = async (done: boolean) => {
    const f = form;
    if (!f?.company_id || !f.title.trim()) { toast.error("Escolha a empresa e informe o título."); return; }
    if (!f.answers.length) { toast.error("Escolha um checklist ou inclua itens."); return; }
    if (done && f.answers.some((a) => !a.answer)) { toast.error("Responda todos os itens antes de concluir."); return; }
    setSaving(true);
    try {
      const values = { company_id: f.company_id, checklist_id: f.checklist_id ?? null, title: f.title.trim(), place: f.place || null, inspector_name: f.inspector_name || null, notes: f.notes || null, answers: f.answers, status: done ? "done" : "draft", ...(f.client_uid ? { client_uid: f.client_uid } : {}) };
      const r = await saveInspection(tenant, values, f.id);
      localStorage.removeItem(DRAFT_KEY);
      setForm(null);
      toast[r === "queued" ? "warning" : "success"](r === "queued" ? "Sem internet: a inspeção ficou guardada neste aparelho e será enviada quando a conexão voltar." : done ? "Inspeção concluída. Os itens não conformes viraram ações no plano e tarefas." : "Inspeção salva.");
      load();
    } catch (e) { toast.error((e as Error).message); } finally { setSaving(false); }
  };

  // ---------------------------------------------------------------- checklists
  const saveList = async () => {
    const f = listForm; if (!f) return;
    setSaving(true);
    const values = { name: f.name, description: f.description || null, items: f.items.filter((i) => i.text.trim()) };
    const { error } = f.id ? await db.from("sst_checklists").update(values).eq("id", f.id) : await db.from("sst_checklists").insert({ ...values, tenant_id: tenant, active: true });
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Checklist salvo."); setListForm(null); load();
  };
  const newItem = (): ChecklistItem => ({ id: Math.random().toString(36).slice(2, 10), section: null, text: "" });

  // ---------------------------------------------------------------- investigação
  const saveInv = async (done: boolean) => {
    if (!inv) return;
    setSaving(true);
    const { error } = await db.from("sst_accidents").update({ investigation: inv.data, investigation_status: done ? "done" : "open" }).eq("id", inv.acc.id);
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success(done ? "Investigação concluída." : "Investigação salva."); setInv(null); load();
  };
  const addAction = async () => {
    if (!inv || !inv.action.trim()) return;
    const title = inv.action.trim().slice(0, 200);
    const { data: t, error: te } = await db.from("tasks").insert({ tenant_id: tenant, title: `${companyName(inv.acc.company_id)}: ${title}`, description: `Ação da investigação do acidente de ${empName(inv.acc.employee_id)} em ${fmtWhen(inv.acc.occurred_at)}.`, status: "pending", due_at: inv.due ? `${inv.due}T12:00:00` : null, assigned_to: user?.id ?? null, created_by: user?.id ?? null }).select("id").single();
    if (te) { toast.error(te.message); return; }
    const { error } = await db.from("sst_actions").insert({ tenant_id: tenant, company_id: inv.acc.company_id, accident_id: inv.acc.id, title, due_date: inv.due || null, status: "pending", task_id: (t as any).id });
    if (error) { toast.error(error.message); return; }
    toast.success("Ação incluída no plano e em Tarefas."); setInv({ ...inv, action: "" }); load();
  };
  const invPdf = async (a: AccRow) => {
    const w = printWin(); if (!w) return;
    printInvestigation(w, { occurred_at: a.occurred_at, place: a.place, description: a.description, employee: empName(a.employee_id), company: companyName(a.company_id) }, a.investigation ?? emptyInv, actions.filter((x) => x.accident_id === a.id), await brand());
  };

  // ---------------------------------------------------------------- denúncias
  const openReport = async (r: Report) => {
    setReport(r); setNote("");
    await db.from("sst_report_events").insert({ tenant_id: tenant, report_id: r.id, kind: "viewed" }); // auditoria: quem abriu e quando
    load();
  };
  const updReport = async (values: Partial<Pick<Report, "status" | "public_reply">>) => {
    if (!report) return;
    const { error } = await db.from("sst_reports").update(values).eq("id", report.id);
    if (error) { toast.error(error.message); return; }
    toast.success("Denúncia atualizada."); setReport({ ...report, ...values }); load();
  };
  const addNote = async () => {
    if (!report || !note.trim()) return;
    const { error } = await db.from("sst_report_events").insert({ tenant_id: tenant, report_id: report.id, kind: "note", body: note.trim() });
    if (error) { toast.error(error.message); return; }
    setNote(""); load();
  };
  const channelUrl = (c: Company) => `${window.location.origin}/denuncia/${c.report_key}`;
  const openChannel = async (c: Company) => {
    let co = c;
    if (!c.report_key) {
      const { data, error } = await db.from("sst_companies").update({ report_key: "gerar" }).eq("id", c.id).select("id, name, trade_name, report_key").single();
      if (error) { toast.error(error.message); return; }
      co = data as Company; load();
    }
    setChannel({ company: co, qr: await QRCode.toDataURL(channelUrl(co), { width: 360, margin: 1 }) });
  };
  const printPoster = () => {
    if (!channel) return;
    const w = printWin(); if (!w) return;
    w.document.write(`<html><head><title>Canal de denúncias</title></head><body style="font-family:sans-serif;text-align:center;padding:40px">
      <h1>Canal de denúncias</h1><h2>${channel.company.trade_name || channel.company.name}</h2>
      <p style="font-size:18px">Assédio, discriminação, violência ou risco à sua segurança? Conte para nós.<br><b>Você não precisa se identificar.</b></p>
      <img src="${channel.qr}" style="width:320px"><p style="font-size:14px">${channelUrl(channel.company)}</p>
      <p style="font-size:13px;color:#555">Aponte a câmera do celular para o código. Ao enviar, você recebe um protocolo e uma senha para acompanhar a resposta.</p>
      <script>window.onload=()=>window.print()</script></body></html>`);
    w.document.close();
  };

  // ---------------------------------------------------------------- NR-4
  const nr4Rows = useMemo(() => {
    const list = accs.filter((a) => (!nr4.company || a.company_id === nr4.company) && a.occurred_at.slice(0, 10) >= nr4.from && a.occurred_at.slice(0, 10) <= nr4.to && a.kind !== "trajeto");
    const by = new Map<string, { sector: string; total: number; withLeave: number; withoutLeave: number; days: number; deaths: number }>();
    for (const a of list) {
      const sid = emps.find((e) => e.id === a.employee_id)?.sector_id ?? "";
      const name = sectors.find((s) => s.id === sid)?.name ?? "Sem setor";
      const r = by.get(name) ?? { sector: name, total: 0, withLeave: 0, withoutLeave: 0, days: 0, deaths: 0 };
      r.total++; if (a.removal) r.withLeave++; else r.withoutLeave++; if (a.death) r.deaths++;
      r.days += leaves.filter((l) => l.accident_id === a.id).reduce((s, l) => s + leaveDays(l), 0);
      by.set(name, r);
    }
    return [...by.values()].sort((a, z) => a.sector.localeCompare(z.sector));
  }, [accs, emps, sectors, leaves, nr4]);
  const nr4Tot = nr4Rows.reduce((s, r) => ({ withLeave: s.withLeave + r.withLeave, days: s.days + r.days, total: s.total + r.total }), { withLeave: 0, days: 0, total: 0 });
  const nr4Rates = rates(nr4Tot.withLeave, nr4Tot.days, Number(nr4.hours.replace(/\D/g, "")) || 0);

  const reportEvents = report ? events.filter((e) => e.report_id === report.id) : [];
  const openReports = (reports ?? []).filter((r) => r.status === "received" || r.status === "investigating").length;

  return (
    <AppLayout>
      <div className="p-4 md:p-8 space-y-6 max-w-7xl mx-auto">
        <PageHeader icon={ClipboardCheck} title="Inspeções e denúncias" description="Inspeções no celular com fotos, investigação de acidentes, canal de denúncias anônimo e o quadro de acidentes da NR-4."
          actions={<div className="flex flex-wrap gap-2">
            {pending > 0 && <Button variant="outline" onClick={sync}><CloudOff className="h-4 w-4 mr-2" />{pending} para enviar</Button>}
            {tab === "inspecoes" && <Button onClick={newInspection}><Plus className="h-4 w-4 mr-2" />Nova inspeção</Button>}
            {tab === "checklists" && <Button onClick={() => setListForm({ name: "", description: "", items: [newItem()] })}><Plus className="h-4 w-4 mr-2" />Novo checklist</Button>}
          </div>} />
        {loading ? <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin" /></div> : (
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList className="flex-wrap h-auto">
              <TabsTrigger value="inspecoes">Inspeções</TabsTrigger>
              <TabsTrigger value="checklists">Checklists</TabsTrigger>
              <TabsTrigger value="investigacao">Investigação de acidentes</TabsTrigger>
              {reports && <TabsTrigger value="denuncias">Denúncias{openReports ? <Badge variant="destructive" className="ml-2 h-5 px-1.5">{openReports}</Badge> : null}</TabsTrigger>}
              <TabsTrigger value="nr4">Quadro NR-4</TabsTrigger>
            </TabsList>

            <TabsContent value="inspecoes">
              <Card><CardContent className="p-0">
                {!insps.length ? <p className="p-6 text-sm text-muted-foreground">Nenhuma inspeção. Crie um checklist na aba <b>Checklists</b> e clique em <b>Nova inspeção</b>. Funciona no celular, com fotos, e mesmo sem internet.</p> : (
                  <Table>
                    <TableHeader><TableRow><TableHead>Inspeção</TableHead><TableHead>Empresa</TableHead><TableHead>Data</TableHead><TableHead>Conformidade</TableHead><TableHead>Situação</TableHead><TableHead /></TableRow></TableHeader>
                    <TableBody>{insps.map((i) => (
                      <TableRow key={i.id} className="cursor-pointer" onClick={() => (i.status === "draft" ? setForm({ id: i.id, company_id: i.company_id, checklist_id: i.checklist_id, title: i.title, place: i.place ?? "", inspector_name: i.inspector_name ?? "", notes: i.notes ?? "", answers: i.answers }) : setView(i))}>
                        <TableCell className="font-medium">{i.title}{i.place && <span className="block text-xs text-muted-foreground">{i.place}</span>}</TableCell>
                        <TableCell>{companyName(i.company_id)}</TableCell>
                        <TableCell className="whitespace-nowrap">{fmtWhen(i.performed_at ?? i.created_at)}</TableCell>
                        <TableCell>{i.score != null ? <span className={cn("font-medium", i.score < 70 ? "text-destructive" : i.score < 90 ? "text-amber-600" : "text-emerald-600")}>{String(i.score).replace(".", ",")}%</span> : "—"}{i.nok_count ? <span className="text-xs text-muted-foreground ml-2">{i.nok_count} não conforme(s)</span> : null}</TableCell>
                        <TableCell><Badge variant={i.status === "done" ? "secondary" : "outline"}>{i.status === "done" ? "Concluída" : "Em andamento"}</Badge></TableCell>
                        <TableCell className="text-right"><Button size="sm" variant="ghost">{i.status === "done" ? <><FileText className="h-4 w-4 mr-1" />Ver</> : <><Pencil className="h-4 w-4 mr-1" />Continuar</>}</Button></TableCell>
                      </TableRow>
                    ))}</TableBody>
                  </Table>
                )}
              </CardContent></Card>
            </TabsContent>

            <TabsContent value="checklists" className="space-y-3">
              {!lists.length && <Card><CardContent className="p-6 text-sm text-muted-foreground space-y-3"><p>Nenhum checklist. Comece por um modelo pronto e ajuste como quiser:</p>
                <div className="flex flex-wrap gap-2">{TEMPLATES.map((t) => <Button key={t.name} variant="outline" size="sm" onClick={() => setListForm({ name: t.name, description: "", items: t.items.map(([section, text]) => ({ ...newItem(), section, text })) })}><Plus className="h-4 w-4 mr-1" />{t.name}</Button>)}</div></CardContent></Card>}
              {!!lists.length && <Card><CardContent className="p-0"><Table>
                <TableHeader><TableRow><TableHead>Checklist</TableHead><TableHead>Itens</TableHead><TableHead>Inspeções</TableHead><TableHead /></TableRow></TableHeader>
                <TableBody>{lists.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell className="font-medium">{l.name}{l.description && <span className="block text-xs text-muted-foreground">{l.description}</span>}</TableCell>
                    <TableCell>{l.items.length}</TableCell>
                    <TableCell>{insps.filter((i) => i.checklist_id === l.id).length}</TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      <Button size="icon" variant="ghost" title="Editar" onClick={() => setListForm({ id: l.id, name: l.name, description: l.description ?? "", items: l.items })}><Pencil className="h-4 w-4" /></Button>
                      <Button size="icon" variant="ghost" title="Excluir" onClick={async () => { if (window.confirm("Excluir este checklist? As inspeções feitas com ele continuam.")) { const { error } = await db.from("sst_checklists").delete().eq("id", l.id); if (error) toast.error(error.message); else load(); } }}><Trash2 className="h-4 w-4" /></Button>
                    </TableCell>
                  </TableRow>
                ))}</TableBody></Table></CardContent></Card>}
              {!!lists.length && <div className="flex flex-wrap gap-2 text-sm text-muted-foreground items-center">Modelos prontos: {TEMPLATES.map((t) => <Button key={t.name} variant="ghost" size="sm" onClick={() => setListForm({ name: t.name, description: "", items: t.items.map(([section, text]) => ({ ...newItem(), section, text })) })}>{t.name}</Button>)}</div>}
            </TabsContent>

            <TabsContent value="investigacao">
              <Card><CardContent className="p-0">
                {!accs.length ? <p className="p-6 text-sm text-muted-foreground">Nenhum acidente registrado. Os acidentes são registrados em <b>Afastamentos e acidentes</b>.</p> : (
                  <Table>
                    <TableHeader><TableRow><TableHead>Acidente</TableHead><TableHead>Empresa</TableHead><TableHead>Tipo</TableHead><TableHead>Investigação</TableHead><TableHead>Ações</TableHead><TableHead /></TableRow></TableHeader>
                    <TableBody>{accs.map((a) => {
                      const acts = actions.filter((x) => x.accident_id === a.id);
                      return (
                        <TableRow key={a.id}>
                          <TableCell className="font-medium">{empName(a.employee_id)}<span className="block text-xs text-muted-foreground">{fmtWhen(a.occurred_at)}{a.place ? ` · ${a.place}` : ""}</span></TableCell>
                          <TableCell>{companyName(a.company_id)}</TableCell>
                          <TableCell>{ACCIDENT_KINDS[a.kind]}</TableCell>
                          <TableCell>{a.investigation_status === "done" ? <Badge variant="secondary">Concluída {a.investigated_at ? fmtDate(a.investigated_at) : ""}</Badge> : a.investigation_status === "open" ? <Badge variant="outline">Em andamento</Badge> : <Badge variant="destructive">Não iniciada</Badge>}</TableCell>
                          <TableCell>{acts.length ? `${acts.filter((x) => x.status === "done").length} de ${acts.length} concluída(s)` : "—"}</TableCell>
                          <TableCell className="text-right whitespace-nowrap">
                            <Button size="sm" variant="ghost" onClick={() => setInv({ acc: a, data: { ...emptyInv, ...(a.investigation ?? {}), whys: a.investigation?.whys?.length ? [...a.investigation.whys, ""] : ["", "", ""] }, action: "", due: "" })}><Search className="h-4 w-4 mr-1" />Investigar</Button>
                            {a.investigation && <Button size="icon" variant="ghost" title="Relatório" onClick={() => invPdf(a)}><FileText className="h-4 w-4" /></Button>}
                          </TableCell>
                        </TableRow>
                      );
                    })}</TableBody>
                  </Table>
                )}
              </CardContent></Card>
            </TabsContent>

            {reports && <TabsContent value="denuncias" className="space-y-4">
              <Card><CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-2"><Megaphone className="h-4 w-4" />Canal de cada empresa</CardTitle></CardHeader>
                <CardContent className="text-sm text-muted-foreground space-y-3">
                  <p>Cada empresa tem um link e um QR Code para os funcionários denunciarem sem se identificar. O sistema não guarda nome, telefone, IP nem aparelho de quem denuncia. Só administradores e gerentes veem as denúncias, e tudo o que a equipe faz fica no histórico.</p>
                  <div className="flex flex-wrap gap-2">{companies.map((c) => <Button key={c.id} size="sm" variant="outline" onClick={() => openChannel(c)}><QrCode className="h-4 w-4 mr-1" />{c.trade_name || c.name}{!c.report_key && <span className="ml-1 text-xs text-muted-foreground">(ativar)</span>}</Button>)}</div>
                </CardContent></Card>
              <Card><CardContent className="p-0">
                {!reports.length ? <p className="p-6 text-sm text-muted-foreground">Nenhuma denúncia recebida.</p> : (
                  <Table>
                    <TableHeader><TableRow><TableHead>Protocolo</TableHead><TableHead>Assunto</TableHead><TableHead>Empresa</TableHead><TableHead>Recebida</TableHead><TableHead>Situação</TableHead><TableHead /></TableRow></TableHeader>
                    <TableBody>{reports.map((r) => (
                      <TableRow key={r.id} className="cursor-pointer" onClick={() => openReport(r)}>
                        <TableCell className="font-mono">{r.protocol}</TableCell>
                        <TableCell>{CATEGORIES[r.category] ?? r.category}</TableCell>
                        <TableCell>{companyName(r.company_id)}</TableCell>
                        <TableCell className="whitespace-nowrap">{fmtWhen(r.created_at)}</TableCell>
                        <TableCell><Badge variant={r.status === "received" ? "destructive" : r.status === "investigating" ? "default" : "secondary"}>{REPORT_STATUS[r.status]}</Badge></TableCell>
                        <TableCell className="text-right"><Button size="sm" variant="ghost">Abrir</Button></TableCell>
                      </TableRow>
                    ))}</TableBody>
                  </Table>
                )}
              </CardContent></Card>
            </TabsContent>}

            <TabsContent value="nr4" className="space-y-3">
              <div className="flex flex-wrap gap-3 items-end">
                <div><Label>Empresa</Label>
                  <Select value={nr4.company || "all"} onValueChange={(v) => setNr4({ ...nr4, company: v === "all" ? "" : v })}>
                    <SelectTrigger className="w-60"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="all">Todas as empresas</SelectItem>{companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.trade_name || c.name}</SelectItem>)}</SelectContent>
                  </Select></div>
                <div><Label>De</Label><Input type="date" value={nr4.from} onChange={(e) => setNr4({ ...nr4, from: e.target.value })} /></div>
                <div><Label>Até</Label><Input type="date" value={nr4.to} onChange={(e) => setNr4({ ...nr4, to: e.target.value })} /></div>
                <div><Label>Horas trabalhadas no período</Label><Input inputMode="numeric" className="w-48" value={nr4.hours} onChange={(e) => setNr4({ ...nr4, hours: e.target.value.replace(/\D/g, "") })} placeholder="Ex.: 176000" /></div>
                <Button variant="outline" onClick={async () => { const w = printWin(); if (w) printNr4(w, nr4.company ? companyName(nr4.company) : "Todas as empresas", `${fmtDate(nr4.from)} a ${fmtDate(nr4.to)}`, nr4Rows, Number(nr4.hours) || 0, await brand()); }}><FileText className="h-4 w-4 mr-2" />Imprimir</Button>
              </div>
              <div className="grid sm:grid-cols-3 gap-3">
                <Card><CardContent className="p-4"><div className="text-2xl font-semibold">{nr4Tot.total}</div><div className="text-sm text-muted-foreground">acidentes típicos e doenças no período</div></CardContent></Card>
                <Card><CardContent className="p-4"><div className="text-2xl font-semibold">{nr4Rates.frequency == null ? "—" : String(nr4Rates.frequency).replace(".", ",")}</div><div className="text-sm text-muted-foreground">taxa de frequência (acidentes com afastamento por milhão de horas)</div></CardContent></Card>
                <Card><CardContent className="p-4"><div className="text-2xl font-semibold">{nr4Rates.gravity == null ? "—" : String(nr4Rates.gravity).replace(".", ",")}</div><div className="text-sm text-muted-foreground">taxa de gravidade (dias perdidos por milhão de horas)</div></CardContent></Card>
              </div>
              <Card><CardContent className="p-0"><Table>
                <TableHeader><TableRow><TableHead>Setor</TableHead><TableHead>Acidentes</TableHead><TableHead>Com afastamento</TableHead><TableHead>Sem afastamento</TableHead><TableHead>Dias perdidos</TableHead><TableHead>Óbitos</TableHead></TableRow></TableHeader>
                <TableBody>{nr4Rows.length ? nr4Rows.map((r) => <TableRow key={r.sector}><TableCell className="font-medium">{r.sector}</TableCell><TableCell>{r.total}</TableCell><TableCell>{r.withLeave}</TableCell><TableCell>{r.withoutLeave}</TableCell><TableCell>{r.days}</TableCell><TableCell>{r.deaths}</TableCell></TableRow>)
                  : <TableRow><TableCell colSpan={6} className="text-sm text-muted-foreground">Nenhum acidente no período. Acidentes de trajeto não entram no quadro.</TableCell></TableRow>}</TableBody>
              </Table></CardContent></Card>
            </TabsContent>
          </Tabs>
        )}
      </div>

      {/* Inspeção: preenchimento (celular) */}
      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{form?.id ? "Continuar inspeção" : "Nova inspeção"}</DialogTitle><DialogDescription>Marque cada item, anote e tire fotos. Sem internet, a inspeção fica no aparelho e é enviada quando a conexão voltar.</DialogDescription></DialogHeader>
          {form && <div className="grid gap-3">
            <div className="grid sm:grid-cols-2 gap-3">
              <div><Label>Empresa</Label>
                <Select value={form.company_id} onValueChange={(v) => setForm({ ...form, company_id: v })}>
                  <SelectTrigger><SelectValue placeholder="Escolha" /></SelectTrigger>
                  <SelectContent>{companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.trade_name || c.name}</SelectItem>)}</SelectContent>
                </Select></div>
              <div><Label>Checklist</Label>
                <Select value={form.checklist_id ?? undefined} onValueChange={pickList} disabled={!!form.id}>
                  <SelectTrigger><SelectValue placeholder="Escolha" /></SelectTrigger>
                  <SelectContent>{lists.filter((l) => l.active).map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}</SelectContent>
                </Select></div>
              <div><Label>Título</Label><Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
              <div><Label>Local</Label><Input value={form.place} onChange={(e) => setForm({ ...form, place: e.target.value })} placeholder="Setor de usinagem" /></div>
              <div><Label>Inspetor</Label><Input value={form.inspector_name} onChange={(e) => setForm({ ...form, inspector_name: e.target.value })} /></div>
            </div>
            {form.answers.map((a, k) => (
              <div key={a.id} className={cn("rounded-lg border p-3 space-y-2", a.answer === "nok" && "border-destructive/50 bg-destructive/5")}>
                {a.section && (k === 0 || form.answers[k - 1].section !== a.section) && <div className="text-xs font-semibold uppercase text-muted-foreground">{a.section}</div>}
                <div className="text-sm font-medium">{k + 1}. {a.text}</div>
                <div className="flex flex-wrap gap-2">{(Object.keys(ANSWERS) as Answer[]).map((v) => (
                  <Button key={v} type="button" size="sm" variant={a.answer === v ? (v === "nok" ? "destructive" : "default") : "outline"} onClick={() => setAnswer(k, { answer: v })}>{ANSWERS[v]}</Button>
                ))}
                  <label className="inline-flex items-center gap-1 text-sm cursor-pointer border rounded-md px-3 h-9 hover:bg-muted"><Camera className="h-4 w-4" />Foto
                    <input type="file" accept="image/*" capture="environment" multiple className="hidden" onChange={(e) => { addPhoto(k, e.target.files); e.target.value = ""; }} /></label>
                </div>
                {(a.answer === "nok" || a.note) && <Textarea rows={2} value={a.note ?? ""} onChange={(e) => setAnswer(k, { note: e.target.value })} placeholder="O que foi encontrado" />}
                {a.answer === "nok" && <label className="flex items-center gap-2 text-sm"><Checkbox checked={a.action} onCheckedChange={(v) => setAnswer(k, { action: !!v })} />Gerar ação no plano e tarefa</label>}
                {!!a.photos.length && <div className="flex flex-wrap gap-2">{a.photos.map((p, n) => (
                  <div key={n} className="relative"><img src={p} alt="" className="h-16 w-16 object-cover rounded" />
                    <button type="button" className="absolute -top-1 -right-1 rounded-full bg-background border p-0.5" title="Tirar foto" onClick={() => setAnswer(k, { photos: a.photos.filter((_, i) => i !== n) })}><X className="h-3 w-3" /></button></div>
                ))}</div>}
              </div>
            ))}
            <div><Label>Observações gerais</Label><Textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
          </div>}
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => submit(false)} disabled={saving}>Salvar e continuar depois</Button>
            <Button onClick={() => submit(true)} disabled={saving}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Concluir inspeção</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Inspeção concluída */}
      <Dialog open={!!view} onOpenChange={(o) => !o && setView(null)}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          {view && <>
            <DialogHeader><DialogTitle>{view.title}</DialogTitle><DialogDescription>{companyName(view.company_id)}{view.place ? ` · ${view.place}` : ""} · {view.performed_at ? fmtWhen(view.performed_at) : ""}{view.inspector_name ? ` · ${view.inspector_name}` : ""}</DialogDescription></DialogHeader>
            <div className="flex flex-wrap gap-2 items-center">
              <Badge variant="secondary">{view.score != null ? `${String(view.score).replace(".", ",")}% conforme` : "—"}</Badge>
              <span className="text-sm text-muted-foreground">{actions.filter((x) => x.inspection_id === view.id).length} ação(ões) no plano</span>
              <Button size="sm" variant="outline" className="ml-auto" onClick={async () => { const w = printWin(); if (w) printInspection(w, view, companyName(view.company_id), await brand()); }}><FileText className="h-4 w-4 mr-1" />Relatório</Button>
            </div>
            <div className="space-y-2">{view.answers.map((a, k) => (
              <div key={a.id} className={cn("rounded border p-2 text-sm", a.answer === "nok" && "border-destructive/50 bg-destructive/5")}>
                <div className="flex justify-between gap-2"><span>{k + 1}. {a.text}</span><Badge variant={a.answer === "nok" ? "destructive" : "outline"} className="shrink-0">{a.answer ? ANSWERS[a.answer] : "—"}</Badge></div>
                {a.note && <p className="text-muted-foreground mt-1">{a.note}</p>}
                {!!a.photos.length && <div className="flex gap-2 mt-2">{a.photos.map((p) => <a key={p} href={p} target="_blank" rel="noreferrer"><img src={p} alt="" className="h-16 w-16 object-cover rounded" /></a>)}</div>}
              </div>
            ))}</div>
          </>}
        </DialogContent>
      </Dialog>

      {/* Checklist */}
      <Dialog open={!!listForm} onOpenChange={(o) => !o && setListForm(null)}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{listForm?.id ? "Editar checklist" : "Novo checklist"}</DialogTitle><DialogDescription>Agrupe os itens por seção (opcional). Mudar o checklist não altera inspeções já feitas.</DialogDescription></DialogHeader>
          {listForm && <div className="grid gap-3">
            <div><Label>Nome</Label><Input value={listForm.name} onChange={(e) => setListForm({ ...listForm, name: e.target.value })} /></div>
            <div><Label>Descrição</Label><Input value={listForm.description} onChange={(e) => setListForm({ ...listForm, description: e.target.value })} /></div>
            <Label>Itens</Label>
            {listForm.items.map((it, k) => (
              <div key={it.id} className="flex gap-2">
                <Input className="w-40" value={it.section ?? ""} placeholder="Seção" onChange={(e) => setListForm({ ...listForm, items: listForm.items.map((x, i) => (i === k ? { ...x, section: e.target.value || null } : x)) })} />
                <Input value={it.text} placeholder="Item a verificar" onChange={(e) => setListForm({ ...listForm, items: listForm.items.map((x, i) => (i === k ? { ...x, text: e.target.value } : x)) })} />
                <Button size="icon" variant="ghost" onClick={() => setListForm({ ...listForm, items: listForm.items.filter((_, i) => i !== k) })}><Trash2 className="h-4 w-4" /></Button>
              </div>
            ))}
            <Button variant="outline" size="sm" className="w-fit" onClick={() => setListForm({ ...listForm, items: [...listForm.items, { ...newItem(), section: listForm.items[listForm.items.length - 1]?.section ?? null }] })}><Plus className="h-4 w-4 mr-1" />Item</Button>
          </div>}
          <DialogFooter><Button variant="outline" onClick={() => setListForm(null)}>Cancelar</Button><Button onClick={saveList} disabled={saving}>Salvar</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Investigação */}
      <Dialog open={!!inv} onOpenChange={(o) => !o && setInv(null)}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          {inv && <>
            <DialogHeader><DialogTitle>Investigação do acidente</DialogTitle><DialogDescription>{empName(inv.acc.employee_id)} · {fmtWhen(inv.acc.occurred_at)}{inv.acc.place ? ` · ${inv.acc.place}` : ""}. {inv.acc.description}</DialogDescription></DialogHeader>
            <div className="grid gap-3">
              <div><Label>Equipe da investigação</Label><Input value={inv.data.team ?? ""} onChange={(e) => setInv({ ...inv, data: { ...inv.data, team: e.target.value } })} placeholder="Técnico de segurança, supervisor e membro da CIPA" /></div>
              <div><Label>Sequência dos fatos</Label><Textarea rows={3} value={inv.data.sequence ?? ""} onChange={(e) => setInv({ ...inv, data: { ...inv.data, sequence: e.target.value } })} /></div>
              <div><Label>Causas imediatas</Label><Textarea rows={2} value={inv.data.immediate ?? ""} onChange={(e) => setInv({ ...inv, data: { ...inv.data, immediate: e.target.value } })} placeholder="Atos e condições que levaram ao acidente" /></div>
              <div><Label>Por quês (pergunte "por quê?" até chegar à causa raiz)</Label>
                <div className="space-y-2 mt-1">{inv.data.whys.map((w, k) => <Input key={k} value={w} placeholder={`${k + 1}º por quê`} onChange={(e) => { const whys = inv.data.whys.map((x, i) => (i === k ? e.target.value : x)); if (k === whys.length - 1 && e.target.value && whys.length < 5) whys.push(""); setInv({ ...inv, data: { ...inv.data, whys } }); }} />)}</div></div>
              <div><Label>Causa raiz</Label><Input value={inv.data.root_cause ?? ""} onChange={(e) => setInv({ ...inv, data: { ...inv.data, root_cause: e.target.value } })} /></div>
              <div><Label>Conclusão</Label><Textarea rows={2} value={inv.data.conclusion ?? ""} onChange={(e) => setInv({ ...inv, data: { ...inv.data, conclusion: e.target.value } })} /></div>
              <div className="rounded-lg border p-3 space-y-2">
                <div className="text-sm font-medium">Ações para não acontecer de novo</div>
                {actions.filter((x) => x.accident_id === inv.acc.id).map((x) => <div key={x.id} className="flex justify-between text-sm"><span>{x.title}</span><span className="text-muted-foreground">{x.due_date ? fmtDate(x.due_date) : ""} · {x.status === "done" ? "Concluída" : "Pendente"}</span></div>)}
                <div className="flex gap-2"><Input value={inv.action} onChange={(e) => setInv({ ...inv, action: e.target.value })} placeholder="Nova ação" /><Input type="date" className="w-40" value={inv.due} onChange={(e) => setInv({ ...inv, due: e.target.value })} /><Button variant="outline" onClick={addAction} disabled={!inv.action.trim()}><Plus className="h-4 w-4 mr-1" />Incluir</Button></div>
                <p className="text-xs text-muted-foreground">Cada ação entra no plano de ação da empresa e em Tarefas.</p>
              </div>
            </div>
            <DialogFooter><Button variant="outline" onClick={() => saveInv(false)} disabled={saving}>Salvar</Button><Button onClick={() => saveInv(true)} disabled={saving}>Concluir investigação</Button></DialogFooter>
          </>}
        </DialogContent>
      </Dialog>

      {/* Denúncia */}
      <Dialog open={!!report} onOpenChange={(o) => !o && setReport(null)}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          {report && <>
            <DialogHeader><DialogTitle>Denúncia {report.protocol}</DialogTitle><DialogDescription>{CATEGORIES[report.category]} · {companyName(report.company_id)} · recebida em {fmtWhen(report.created_at)}</DialogDescription></DialogHeader>
            <div className="rounded-lg bg-muted/50 p-3 text-sm whitespace-pre-wrap">{report.description}</div>
            {(report.place || report.occurred_on) && <p className="text-sm text-muted-foreground">{report.place ? `Local: ${report.place}. ` : ""}{report.occurred_on ? `Quando: ${fmtDate(report.occurred_on)}.` : ""}</p>}
            <div className="grid sm:grid-cols-2 gap-3">
              <div><Label>Situação</Label>
                <Select value={report.status} onValueChange={(v) => updReport({ status: v as ReportStatus })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{(Object.keys(REPORT_STATUS) as ReportStatus[]).map((s) => <SelectItem key={s} value={s}>{REPORT_STATUS[s]}</SelectItem>)}</SelectContent>
                </Select></div>
            </div>
            <div><Label>Resposta ao denunciante</Label>
              <Textarea rows={3} defaultValue={report.public_reply ?? ""} id="reply" placeholder="Aparece para quem denunciou, ao consultar com o protocolo e a senha" />
              <Button size="sm" variant="outline" className="mt-2" onClick={() => updReport({ public_reply: (document.getElementById("reply") as HTMLTextAreaElement).value || null })}>Enviar resposta</Button></div>
            <div><Label>Anotação interna</Label>
              <div className="flex gap-2"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Só a equipe vê" /><Button variant="outline" onClick={addNote} disabled={!note.trim()}>Anotar</Button></div></div>
            <div><div className="text-sm font-medium mb-1">Histórico (auditoria)</div>
              <div className="space-y-1 text-sm max-h-56 overflow-y-auto">{reportEvents.map((e) => (
                <div key={e.id} className="flex gap-2"><span className="text-muted-foreground whitespace-nowrap">{fmtWhen(e.created_at)}</span><span>{EVENT_KINDS[e.kind]}{e.kind === "status" && e.body ? `: ${REPORT_STATUS[e.body as ReportStatus] ?? e.body}` : e.body && e.kind !== "status" ? `: ${e.body}` : ""}{e.user_id ? <span className="text-muted-foreground"> · {people[e.user_id] ?? "usuário"}</span> : null}</span></div>
              ))}</div></div>
          </>}
        </DialogContent>
      </Dialog>

      {/* Canal: link e QR Code */}
      <Dialog open={!!channel} onOpenChange={(o) => !o && setChannel(null)}>
        <DialogContent className="max-w-md">
          {channel && <>
            <DialogHeader><DialogTitle>Canal de denúncias · {channel.company.trade_name || channel.company.name}</DialogTitle><DialogDescription>Divulgue o link ou imprima o cartaz com o QR Code para os murais da empresa.</DialogDescription></DialogHeader>
            <img src={channel.qr} alt="QR Code do canal" className="mx-auto w-56" />
            <div className="flex gap-2"><Input readOnly value={channelUrl(channel.company)} /><Button size="icon" variant="outline" title="Copiar" onClick={() => { navigator.clipboard?.writeText(channelUrl(channel.company)); toast.success("Link copiado."); }}><Copy className="h-4 w-4" /></Button></div>
            <DialogFooter className="gap-2 sm:justify-between">
              <Button variant="ghost" onClick={async () => { if (!window.confirm("Gerar um link novo? O link e o QR Code atuais deixam de funcionar.")) return; const { data, error } = await db.from("sst_companies").update({ report_key: "gerar" }).eq("id", channel.company.id).select("id, name, trade_name, report_key").single(); if (error) { toast.error(error.message); return; } const co = data as Company; setChannel({ company: co, qr: await QRCode.toDataURL(channelUrl(co), { width: 360, margin: 1 }) }); load(); }}><RefreshCw className="h-4 w-4 mr-1" />Trocar link</Button>
              <div className="flex gap-2"><Button variant="outline" onClick={() => window.open(channelUrl(channel.company), "_blank")}><Link2 className="h-4 w-4 mr-1" />Abrir</Button><Button onClick={printPoster}><FileText className="h-4 w-4 mr-1" />Cartaz</Button></div>
            </DialogFooter>
          </>}
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
