/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Segurança do Trabalho › Portais: acessos sem senha da empresa cliente (link) e do funcionário (código),
 * mandados pelo WhatsApp; pedidos feitos pelos portais para aprovar; conversas; documentos com versões
 * (GED) liberados para a empresa ou o funcionário; e ligação com a conta da empresa cliente no sistema.
 */
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { useSstAiStatus } from "@/components/sst/SstAi";
import { fmtDate } from "@/lib/sst";
import { ASO_KINDS, type AsoKind } from "@/lib/sst-pcmso";
import { LEAVE_REASONS } from "@/lib/sst-leaves";
import { DOC_CATEGORIES, REQUEST_KINDS, REQUEST_STATUS, fmtWhenShort, type PortalMessage, type RequestKind } from "@/lib/sst-portal";
import { toast } from "sonner";
import { Check, Copy, DoorOpen, ExternalLink, FileUp, History, KeyRound, Link2, Loader2, MessageSquare, Send, Sparkles, Trash2, X } from "lucide-react";

type Company = { id: string; name: string; trade_name: string | null };
type Employee = { id: string; name: string; company_id: string; status: string };
type Access = { id: string; kind: "company" | "employee"; name: string; employee_id: string | null; hint: string | null; last_used_at: string | null; created_at: string; employee: string | null };
type Req = { id: string; kind: RequestKind; payload: Record<string, any>; status: string; reason: string | null; author: string; company: string; trade_name: string | null; employee: string | null; file_url: string | null; created_at: string; decided_at: string | null };
type Thread = { company_id: string; employee_id: string | null; company: string; trade_name: string | null; employee: string | null; last_at: string; unread: number | string };
type Doc = { id: string; company_id: string; employee_id: string | null; group_id: string; version: number; title: string; category: string; file_url: string; file_name: string | null; share_company: boolean; share_employee: boolean; valid_until: string | null; notes: string | null; created_at: string };
type LinkRow = { id: string; company_id: string; status: string; company: string; trade_name: string | null; client: string | null; linked_at: string | null; invite_expires_at: string | null };

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.functions.invoke("sst-portal", { body });
  if (error) throw error;
  return data as T;
}
const msg = (e: unknown) => (e as Error)?.message || "Não foi possível concluir.";
const day = (v: string | null | undefined) => (v ? fmtDate(v.slice(0, 10)) : "");
const copy = (v: string) => navigator.clipboard.writeText(v).then(() => toast.success("Copiado."));

export default function SstPortalsPage() {
  const { effectiveTenantId } = useAuth();
  const tenant = effectiveTenantId ?? "";
  const [companies, setCompanies] = useState<Company[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [company, setCompany] = useState("");
  const [denied, setDenied] = useState(false);
  const [pending, setPending] = useState(0);
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    if (!tenant) return;
    Promise.all([
      db.from("sst_companies").select("id, name, trade_name").eq("tenant_id", tenant).eq("is_active", true).order("name"),
      db.from("sst_employees").select("id, name, company_id, status").eq("tenant_id", tenant).order("name"),
    ]).then(([c, e]) => {
      setCompanies((c.data as Company[]) ?? []);
      setEmployees((e.data as Employee[]) ?? []);
      setCompany((cur) => cur || (c.data as Company[])?.[0]?.id || "");
    });
  }, [tenant]);

  const cname = (c: { company?: string; trade_name?: string | null; name?: string }) => c.trade_name || c.company || c.name || "";
  const props = { tenant, companies, employees, company, setCompany, cname, setDenied };

  return (
    <AppLayout>
      <div className="p-4 md:p-8 space-y-6 max-w-7xl mx-auto">
        <PageHeader icon={DoorOpen} title="Portais" description="Portal da empresa cliente e do funcionário: acesso sem senha pelo WhatsApp, pedidos para aprovar, conversas, documentos e ligação entre contas." />
        {denied ? <Card><CardContent className="py-10 text-center text-muted-foreground">Só administradores e gerentes cuidam dos portais.</CardContent></Card> : (
          <Tabs defaultValue="requests">
            <TabsList className="flex-wrap h-auto">
              <TabsTrigger value="requests">Pedidos{pending ? ` (${pending})` : ""}</TabsTrigger>
              <TabsTrigger value="chat">Conversas{unread ? ` (${unread})` : ""}</TabsTrigger>
              <TabsTrigger value="access">Acessos</TabsTrigger>
              <TabsTrigger value="docs">Documentos</TabsTrigger>
              <TabsTrigger value="links">Contas ligadas</TabsTrigger>
            </TabsList>
            <TabsContent value="requests"><RequestsTab {...props} onCount={setPending} /></TabsContent>
            <TabsContent value="chat"><ChatTab {...props} onCount={setUnread} /></TabsContent>
            <TabsContent value="access"><AccessTab {...props} /></TabsContent>
            <TabsContent value="docs"><DocsTab {...props} /></TabsContent>
            <TabsContent value="links"><LinksTab {...props} /></TabsContent>
          </Tabs>
        )}
      </div>
    </AppLayout>
  );
}

type Props = {
  tenant: string; companies: Company[]; employees: Employee[]; company: string; setCompany: (v: string) => void;
  cname: (c: { company?: string; trade_name?: string | null; name?: string }) => string; setDenied: (v: boolean) => void;
};

function CompanyPicker({ companies, company, setCompany }: Pick<Props, "companies" | "company" | "setCompany">) {
  return (
    <Select value={company} onValueChange={setCompany}><SelectTrigger className="w-72" aria-label="Empresa"><SelectValue placeholder="Escolha a empresa" /></SelectTrigger>
      <SelectContent>{companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.trade_name || c.name}</SelectItem>)}</SelectContent></Select>
  );
}

function RequestsTab({ tenant, setDenied, cname, onCount }: Props & { onCount: (n: number) => void }) {
  const ai = useSstAiStatus(tenant);
  const [status, setStatus] = useState("pending");
  const [rows, setRows] = useState<Req[] | null>(null);
  const [open, setOpen] = useState<{ r: Req; approve: boolean } | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!tenant) return;
    try {
      const r = await call<{ requests: Req[]; pending: number }>({ action: "requests", tenant_id: tenant, status });
      setRows(r.requests); onCount(r.pending);
    } catch { setDenied(true); }
  }, [tenant, status, setDenied, onCount]);
  useEffect(() => { load(); }, [load]);

  const start = (r: Req, approve: boolean) => {
    setForm(approve && r.kind === "exam" ? { scheduled_at: r.payload.preferred_date ? `${r.payload.preferred_date}T08:00` : "" } : approve && r.kind === "atestado" ? { leave_reason: "doenca" } : {});
    setOpen({ r, approve });
  };
  const decide = async () => {
    if (!open) return;
    setBusy(true);
    try {
      const { reason, scheduled_at, place, ...data } = form;
      await call({ action: "decide", tenant_id: tenant, id: open.r.id, approve: open.approve, reason, data: { ...data, scheduled_at, place, reason: data.leave_reason } });
      toast.success(open.approve ? "Pedido aprovado." : "Pedido recusado.");
      setOpen(null); await load();
    } catch (e) { toast.error(msg(e)); } finally { setBusy(false); }
  };
  const [reading, setReading] = useState(false);
  const readAtestado = async (r: Req) => {
    setReading(true);
    try {
      const { data, error } = await db.functions.invoke("sst-ai", { body: { action: "atestado", tenant_id: tenant, request_id: r.id } });
      if (error) throw error;
      const a = (data as { result: { cid: string | null; days: number | null; starts_on: string | null; notes: string } }).result;
      setForm((f) => ({ ...f, ...(a.starts_on ? { starts_on: a.starts_on } : {}), ...(a.days ? { days: String(a.days) } : {}), ...(a.cid ? { cid: a.cid } : {}) }));
      toast.success(a.notes ? `Atestado lido. ${a.notes}` : "Atestado lido: confira os campos.");
    } catch (e) { toast.error(msg(e)); } finally { setReading(false); }
  };
  const seeFile = async (r: Req) => {
    try { const f = await call<{ url: string }>({ action: "request_file", tenant_id: tenant, id: r.id }); window.open(f.url, "_blank", "noopener"); } catch (e) { toast.error(msg(e)); }
  };
  const detail = (r: Req) => {
    const p = r.payload || {};
    const parts: string[] = [];
    if (r.kind === "atestado") parts.push(`a partir de ${day(p.starts_on)}, ${p.days} dia(s)`, p.cid ? `CID ${p.cid}` : "");
    else if (r.kind === "exam") parts.push(p.name || "funcionário cadastrado", ASO_KINDS[p.kind as AsoKind] ?? "", p.preferred_date ? `de preferência em ${day(p.preferred_date)}` : "");
    else parts.push(p.name, p.cpf ? `CPF ${p.cpf}` : "", p.cbo ? `CBO ${p.cbo}` : "");
    if (p.notes) parts.push(`"${p.notes}"`);
    return parts.filter(Boolean).join(" · ");
  };

  return (
    <Card><CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2"><div><CardTitle className="text-base">Pedidos dos portais</CardTitle>
      <CardDescription>A empresa pede setor, cargo, funcionário ou exame (até de quem ainda não está cadastrado); o funcionário manda atestado. Ao aprovar, o cadastro, o agendamento ou o afastamento é criado e a resposta aparece na conversa do portal.</CardDescription></div>
      <Select value={status} onValueChange={setStatus}><SelectTrigger className="w-48" aria-label="Situação"><SelectValue /></SelectTrigger>
        <SelectContent>{Object.entries(REQUEST_STATUS).map(([k, v]) => <SelectItem key={k} value={k}>{k === "pending" ? "Aguardando" : v.label}</SelectItem>)}</SelectContent></Select>
    </CardHeader><CardContent>
      {!rows ? <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin" /></div> : rows.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum pedido.</p> : (
        <Table><TableHeader><TableRow><TableHead>Pedido</TableHead><TableHead>Empresa</TableHead><TableHead>Detalhe</TableHead><TableHead>Quem pediu</TableHead><TableHead>Quando</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>{rows.map((r) => (
            <TableRow key={r.id}>
              <TableCell><Badge variant="outline" className="whitespace-nowrap">{REQUEST_KINDS[r.kind]}</Badge></TableCell>
              <TableCell>{cname(r)}{r.employee ? <div className="text-xs text-muted-foreground">{r.employee}</div> : null}</TableCell>
              <TableCell className="text-sm max-w-md">{detail(r)}{r.reason && <div className="text-xs text-muted-foreground">Motivo: {r.reason}</div>}</TableCell>
              <TableCell className="text-sm">{r.author}</TableCell>
              <TableCell className="text-sm">{fmtWhenShort(r.created_at)}</TableCell>
              <TableCell className="text-right whitespace-nowrap space-x-1">
                {r.file_url && <Button size="sm" variant="ghost" onClick={() => seeFile(r)}><ExternalLink className="h-4 w-4 mr-1" />Arquivo</Button>}
                {r.status === "pending" ? <>
                  <Button size="sm" onClick={() => start(r, true)}><Check className="h-4 w-4 mr-1" />Aprovar</Button>
                  <Button size="sm" variant="outline" onClick={() => start(r, false)}><X className="h-4 w-4 mr-1" />Recusar</Button>
                </> : <Badge variant={REQUEST_STATUS[r.status]?.variant}>{REQUEST_STATUS[r.status]?.label}</Badge>}
              </TableCell>
            </TableRow>
          ))}</TableBody></Table>
      )}
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{open?.approve ? "Aprovar" : "Recusar"}: {open && REQUEST_KINDS[open.r.kind]}</DialogTitle><DialogDescription>{open && detail(open.r)}</DialogDescription></DialogHeader>
          <div className="space-y-3">
            {open?.approve && open.r.kind === "exam" && <>
              <div className="space-y-1"><Label htmlFor="dc-when">Data e hora do exame</Label><Input id="dc-when" type="datetime-local" value={form.scheduled_at ?? ""} onChange={(e) => setForm((f) => ({ ...f, scheduled_at: e.target.value }))} /></div>
              <div className="space-y-1"><Label htmlFor="dc-place">Local</Label><Input id="dc-place" value={form.place ?? ""} onChange={(e) => setForm((f) => ({ ...f, place: e.target.value }))} /></div>
              {!open.r.payload.employee_id && <p className="text-xs text-muted-foreground">O funcionário ainda não está cadastrado: ele entra no cadastro da empresa junto com o agendamento.</p>}
            </>}
            {open?.approve && open.r.kind === "atestado" && <>
              {open.r.file_url && ai?.enabled && <Button type="button" variant="outline" size="sm" onClick={() => readAtestado(open.r)} disabled={reading}>{reading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Sparkles className="h-4 w-4 mr-2" />}Ler o atestado com IA</Button>}
              <div className="space-y-1"><Label>Motivo do afastamento</Label>
                <Select value={form.leave_reason || "doenca"} onValueChange={(v) => setForm((f) => ({ ...f, leave_reason: v }))}><SelectTrigger aria-label="Motivo do afastamento"><SelectValue /></SelectTrigger>
                  <SelectContent>{Object.entries(LEAVE_REASONS).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent></Select></div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1"><Label htmlFor="dc-start">Início</Label><Input id="dc-start" type="date" value={form.starts_on ?? open.r.payload.starts_on ?? ""} onChange={(e) => setForm((f) => ({ ...f, starts_on: e.target.value }))} /></div>
                <div className="space-y-1"><Label htmlFor="dc-days">Dias</Label><Input id="dc-days" type="number" min={1} value={form.days ?? open.r.payload.days ?? ""} onChange={(e) => setForm((f) => ({ ...f, days: e.target.value }))} /></div>
              </div>
              <div className="space-y-1"><Label htmlFor="dc-cid">CID</Label><Input id="dc-cid" value={form.cid ?? open.r.payload.cid ?? ""} onChange={(e) => setForm((f) => ({ ...f, cid: e.target.value }))} /></div>
            </>}
            {!open?.approve && <div className="space-y-1"><Label htmlFor="dc-reason">Motivo (aparece no portal)</Label><Textarea id="dc-reason" rows={3} value={form.reason ?? ""} onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))} /></div>}
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setOpen(null)}>Cancelar</Button>
            <Button variant={open?.approve ? "default" : "destructive"} onClick={decide} disabled={busy}>{busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}{open?.approve ? "Aprovar" : "Recusar"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </CardContent></Card>
  );
}

function ChatTab({ tenant, setDenied, cname, onCount }: Props & { onCount: (n: number) => void }) {
  const [threads, setThreads] = useState<Thread[] | null>(null);
  const [cur, setCur] = useState<Thread | null>(null);
  const [messages, setMessages] = useState<PortalMessage[]>([]);
  const [body, setBody] = useState("");
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    if (!tenant) return;
    try {
      const r = await call<{ threads: Thread[] }>({ action: "threads", tenant_id: tenant });
      setThreads(r.threads); onCount(r.threads.reduce((s, t) => s + Number(t.unread), 0));
    } catch { setDenied(true); }
  }, [tenant, setDenied, onCount]);
  useEffect(() => { load(); }, [load]);
  const open = useCallback(async (t: Thread) => {
    setCur(t);
    try { setMessages((await call<{ messages: PortalMessage[] }>({ action: "thread", tenant_id: tenant, company_id: t.company_id, employee_id: t.employee_id })).messages); load(); } catch (e) { toast.error(msg(e)); }
  }, [tenant, load]);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [messages.length]);
  const send = async () => {
    if (!cur || !body.trim()) return;
    setBusy(true);
    try {
      const r = await call<{ note: string | null }>({ action: "reply", tenant_id: tenant, company_id: cur.company_id, employee_id: cur.employee_id, body, notify });
      if (r.note) toast.warning(r.note);
      setBody(""); await open(cur);
    } catch (e) { toast.error(msg(e)); } finally { setBusy(false); }
  };

  return (
    <div className="grid md:grid-cols-[320px_1fr] gap-4">
      <Card><CardHeader><CardTitle className="text-base">Conversas</CardTitle></CardHeader><CardContent className="space-y-1 p-2">
        {!threads ? <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin" /></div> : threads.length === 0 ? <p className="text-sm text-muted-foreground p-2">Nenhuma mensagem dos portais ainda.</p>
          : threads.map((t) => (
            <button key={`${t.company_id}|${t.employee_id}`} onClick={() => open(t)}
              className={`w-full text-left rounded-lg p-2 text-sm hover:bg-muted ${cur?.company_id === t.company_id && cur?.employee_id === t.employee_id ? "bg-muted" : ""}`}>
              <div className="flex justify-between gap-2"><b className="truncate">{t.employee ?? cname(t)}</b>{Number(t.unread) > 0 && <Badge>{t.unread}</Badge>}</div>
              <div className="text-xs text-muted-foreground truncate">{t.employee ? cname(t) : "Portal da empresa"} · {fmtWhenShort(t.last_at)}</div>
            </button>
          ))}
      </CardContent></Card>
      <Card><CardContent className="p-4 space-y-3">
        {!cur ? <p className="text-sm text-muted-foreground text-center py-12 flex flex-col items-center gap-2"><MessageSquare className="h-6 w-6" />Escolha uma conversa.</p> : <>
          <div className="max-h-[55vh] overflow-y-auto space-y-2 rounded-lg bg-muted/30 p-3">
            {messages.map((m) => {
              const clinic = !Number(m.from_portal);
              return (
                <div key={m.id} className={`flex ${clinic ? "justify-end" : "justify-start"}`}>
                  <div className={`max-w-[80%] rounded-lg px-3 py-2 text-sm ${clinic ? "bg-primary text-primary-foreground" : "bg-background border"}`}>
                    <div className="whitespace-pre-wrap break-words">{m.body}</div>
                    <div className={`text-[11px] mt-1 ${clinic ? "text-primary-foreground/80" : "text-muted-foreground"}`}>{m.author} · {fmtWhenShort(m.created_at)}</div>
                  </div>
                </div>
              );
            })}
            <div ref={end} />
          </div>
          <Textarea rows={2} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Responder" maxLength={2000} aria-label="Resposta" />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label className="flex items-center gap-2 text-sm"><Checkbox checked={notify} onCheckedChange={(v) => setNotify(!!v)} />Avisar pelo WhatsApp que há mensagem nova</Label>
            <Button onClick={send} disabled={busy || !body.trim()}>{busy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Send className="h-4 w-4 mr-2" />}Enviar</Button>
          </div>
        </>}
      </CardContent></Card>
    </div>
  );
}

function AccessTab({ tenant, companies, employees, company, setCompany, setDenied }: Props) {
  const [rows, setRows] = useState<Access[] | null>(null);
  const [created, setCreated] = useState<{ url: string; code: string | null; note: string | null; sent: boolean } | null>(null);
  const [emp, setEmp] = useState("");
  const [send, setSend] = useState(true);
  const [busy, setBusy] = useState(false);
  const list = useMemo(() => employees.filter((e) => e.company_id === company && e.status !== "dismissed"), [employees, company]);
  const withAccess = useMemo(() => new Set((rows ?? []).map((r) => r.employee_id)), [rows]);

  const load = useCallback(async () => {
    if (!tenant || !company) return;
    try { setRows((await call<{ accesses: Access[] }>({ action: "accesses", tenant_id: tenant, company_id: company })).accesses); } catch { setDenied(true); }
  }, [tenant, company, setDenied]);
  useEffect(() => { load(); }, [load]);

  const create = async (employeeId: string | null) => {
    setBusy(true);
    try {
      const r = await call<{ url: string; code: string | null; sent: boolean; note: string | null }>({ action: "access_create", tenant_id: tenant, company_id: company, employee_id: employeeId, send });
      setCreated(r); await load();
    } catch (e) { toast.error(msg(e)); } finally { setBusy(false); }
  };
  const createMany = async () => {
    const todo = list.filter((e) => !withAccess.has(e.id));
    if (!todo.length || !window.confirm(`Criar o código de ${todo.length} funcionário(s) sem acesso${send ? " e mandar pelo WhatsApp" : ""}?`)) return;
    setBusy(true);
    let ok = 0;
    for (const e of todo) { try { await call({ action: "access_create", tenant_id: tenant, company_id: company, employee_id: e.id, send }); ok++; } catch { /* segue para o próximo */ } }
    setBusy(false); toast.success(`${ok} código(s) criado(s).`); await load();
  };
  const revoke = async (a: Access) => {
    if (!window.confirm(`Cancelar o acesso de ${a.name}? O link ou o código deixa de funcionar na hora.`)) return;
    try { await call({ action: "access_revoke", tenant_id: tenant, id: a.id }); await load(); } catch (e) { toast.error(msg(e)); }
  };

  return (
    <Card><CardHeader><CardTitle className="text-base">Acessos sem senha</CardTitle>
      <CardDescription>A empresa entra por um link; o funcionário, com um código de 10 letras e números em {window.location.origin}/portal. O link e o código aparecem só na hora de criar (o sistema guarda apenas uma impressão digital deles). Um código novo cancela o anterior.</CardDescription></CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <CompanyPicker companies={companies} company={company} setCompany={setCompany} />
          <Label className="flex items-center gap-2 text-sm"><Checkbox checked={send} onCheckedChange={(v) => setSend(!!v)} />Mandar pelo WhatsApp</Label>
        </div>
        {company && <div className="flex flex-wrap items-end gap-2">
          <Button variant="outline" disabled={busy} onClick={() => create(null)}><Link2 className="h-4 w-4 mr-2" />Link da empresa</Button>
          <Select value={emp} onValueChange={setEmp}><SelectTrigger className="w-64" aria-label="Funcionário"><SelectValue placeholder="Funcionário" /></SelectTrigger>
            <SelectContent>{list.map((e) => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}</SelectContent></Select>
          <Button disabled={busy || !emp} onClick={() => create(emp)}><KeyRound className="h-4 w-4 mr-2" />Código do funcionário</Button>
          <Button variant="ghost" disabled={busy} onClick={createMany}>Todos sem acesso</Button>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
        </div>}
        {created && (
          <div className="rounded-lg border bg-muted/40 p-3 text-sm space-y-2">
            {created.code && <div className="flex items-center gap-2">Código: <b className="font-mono text-lg tracking-widest">{created.code}</b><Button size="icon" variant="ghost" onClick={() => copy(created.code!)} aria-label="Copiar código"><Copy className="h-4 w-4" /></Button></div>}
            <div className="flex items-center gap-2 break-all"><span className="font-mono text-xs">{created.url}</span><Button size="icon" variant="ghost" onClick={() => copy(created.url)} aria-label="Copiar link"><Copy className="h-4 w-4" /></Button></div>
            <p className={created.sent ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground"}>{created.sent ? "Mensagem agendada no WhatsApp." : created.note ?? "Copie e mande para a pessoa."}</p>
          </div>
        )}
        {rows && (rows.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum acesso ativo nesta empresa.</p> : (
          <Table><TableHeader><TableRow><TableHead>Quem</TableHead><TableHead>Tipo</TableHead><TableHead>Final</TableHead><TableHead>Criado</TableHead><TableHead>Último uso</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>{rows.map((a) => (
              <TableRow key={a.id}><TableCell>{a.employee ?? a.name}</TableCell><TableCell>{a.kind === "company" ? "Empresa (link)" : "Funcionário (código)"}</TableCell>
                <TableCell className="font-mono text-xs">…{a.hint}</TableCell><TableCell>{day(a.created_at)}</TableCell><TableCell>{a.last_used_at ? fmtWhenShort(a.last_used_at) : "Nunca"}</TableCell>
                <TableCell className="text-right"><Button size="sm" variant="ghost" onClick={() => revoke(a)}><Trash2 className="h-4 w-4 mr-1" />Cancelar</Button></TableCell></TableRow>
            ))}</TableBody></Table>
        ))}
      </CardContent></Card>
  );
}

function DocsTab({ tenant, companies, employees, company, setCompany }: Props) {
  const [docs, setDocs] = useState<Doc[]>([]);
  const [open, setOpen] = useState<{ group?: Doc } | null>(null);
  const [f, setF] = useState({ title: "", category: "documento", employee_id: "", share_company: true, share_employee: false, valid_until: "", notes: "" });
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<string | null>(null);
  const emps = useMemo(() => employees.filter((e) => e.company_id === company), [employees, company]);

  const load = useCallback(async () => {
    if (!company) return;
    const { data } = await db.from("sst_documents").select("*").eq("company_id", company).order("title").order("version", { ascending: false });
    setDocs((data as Doc[]) ?? []);
  }, [company]);
  useEffect(() => { load(); }, [load]);
  const latest = useMemo(() => docs.filter((d) => d.version === Math.max(...docs.filter((x) => x.group_id === d.group_id).map((x) => x.version))), [docs]);

  const start = (group?: Doc) => {
    setFile(null);
    setF(group ? { title: group.title, category: group.category, employee_id: group.employee_id ?? "", share_company: group.share_company, share_employee: group.share_employee, valid_until: "", notes: "" }
      : { title: "", category: "documento", employee_id: "", share_company: true, share_employee: false, valid_until: "", notes: "" });
    setOpen({ group });
  };
  const save = async () => {
    if (!file || !f.title.trim()) { toast.error("Escolha o arquivo e dê um título."); return; }
    if (file.size > 20 * 1024 * 1024) { toast.error("Arquivo de até 20 MB."); return; }
    setBusy(true);
    try {
      const ext = (file.name.split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5);
      const path = `${tenant}/ged/${crypto.randomUUID()}.${ext}`;
      const up = await db.storage.from("sst-docs").upload(path, file, { contentType: file.type || "application/octet-stream" });
      if (up.error) throw new Error(up.error.message);
      const { error } = await db.from("sst_documents").insert({
        tenant_id: tenant, company_id: company, group_id: open?.group?.group_id ?? null, title: f.title.trim(), category: f.category, employee_id: f.employee_id || null,
        file_url: `/files/sst-docs/${path}`, file_name: file.name.slice(0, 200), size: file.size, share_company: f.share_company, share_employee: f.share_employee,
        valid_until: f.valid_until || null, notes: f.notes || null,
      });
      if (error) throw new Error(error.message);
      toast.success(open?.group ? "Nova versão enviada." : "Documento enviado.");
      setOpen(null); await load();
    } catch (e) { toast.error(msg(e)); } finally { setBusy(false); }
  };
  const toggle = async (d: Doc, k: "share_company" | "share_employee") => {
    const { error } = await db.from("sst_documents").update({ [k]: !d[k] }).eq("group_id", d.group_id);
    if (error) toast.error(error.message); else load();
  };
  const remove = async (d: Doc) => {
    if (!window.confirm(`Apagar a versão ${d.version} de "${d.title}"?${d.version > 1 ? " A versão anterior volta a valer." : ""}`)) return;
    const { error } = await db.from("sst_documents").delete().eq("id", d.id);
    if (error) toast.error(error.message); else load();
  };
  const name = (id: string | null) => emps.find((e) => e.id === id)?.name ?? "";

  return (
    <Card><CardHeader><CardTitle className="text-base">Documentos (GED)</CardTitle>
      <CardDescription>Contratos, laudos de outros profissionais, ASO de outra clínica e qualquer arquivo da empresa, com histórico de versões. Escolha o que aparece no portal da empresa e no do funcionário. Programas e laudos emitidos no sistema já aparecem sozinhos.</CardDescription></CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2"><CompanyPicker companies={companies} company={company} setCompany={setCompany} />
          {company && <Button onClick={() => start()}><FileUp className="h-4 w-4 mr-2" />Enviar documento</Button>}</div>
        {latest.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum documento.</p> : (
          <Table><TableHeader><TableRow><TableHead>Documento</TableHead><TableHead>Funcionário</TableHead><TableHead>Versão</TableHead><TableHead>Validade</TableHead><TableHead>Empresa vê</TableHead><TableHead>Funcionário vê</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>{latest.map((d) => (
              <Fragment key={d.id}>
                <TableRow>
                  <TableCell><a href={d.file_url} target="_blank" rel="noreferrer" className="font-medium hover:underline">{d.title}</a><div className="text-xs text-muted-foreground">{DOC_CATEGORIES[d.category] ?? d.category} · {day(d.created_at)}</div></TableCell>
                  <TableCell>{name(d.employee_id)}</TableCell>
                  <TableCell><Button size="sm" variant="ghost" onClick={() => setHistory(history === d.group_id ? null : d.group_id)}><History className="h-4 w-4 mr-1" />v{d.version}</Button></TableCell>
                  <TableCell className={d.valid_until && d.valid_until < new Date().toISOString().slice(0, 10) ? "text-destructive" : ""}>{day(d.valid_until)}</TableCell>
                  <TableCell><Checkbox checked={!!d.share_company} onCheckedChange={() => toggle(d, "share_company")} aria-label="Empresa vê" /></TableCell>
                  <TableCell><Checkbox checked={!!d.share_employee} onCheckedChange={() => toggle(d, "share_employee")} aria-label="Funcionário vê" /></TableCell>
                  <TableCell className="text-right whitespace-nowrap"><Button size="sm" variant="outline" onClick={() => start(d)}>Nova versão</Button>
                    <Button size="icon" variant="ghost" onClick={() => remove(d)} aria-label="Apagar versão"><Trash2 className="h-4 w-4" /></Button></TableCell>
                </TableRow>
                {history === d.group_id && docs.filter((x) => x.group_id === d.group_id && x.id !== d.id).map((x) => (
                  <TableRow key={x.id} className="bg-muted/30"><TableCell colSpan={7} className="text-xs"><a href={x.file_url} target="_blank" rel="noreferrer" className="hover:underline">Versão {x.version}</a> · {day(x.created_at)}{x.notes ? ` · ${x.notes}` : ""}</TableCell></TableRow>
                ))}
              </Fragment>
            ))}</TableBody></Table>
        )}
        <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
          <DialogContent>
            <DialogHeader><DialogTitle>{open?.group ? `Nova versão de "${open.group.title}"` : "Enviar documento"}</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1"><Label htmlFor="dg-file">Arquivo</Label><Input id="dg-file" type="file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></div>
              {!open?.group && <>
                <div className="space-y-1"><Label htmlFor="dg-title">Título</Label><Input id="dg-title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1"><Label>Categoria</Label><Select value={f.category} onValueChange={(v) => setF({ ...f, category: v })}><SelectTrigger aria-label="Categoria"><SelectValue /></SelectTrigger>
                    <SelectContent>{Object.entries(DOC_CATEGORIES).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent></Select></div>
                  <div className="space-y-1"><Label>Funcionário (opcional)</Label><Select value={f.employee_id || "none"} onValueChange={(v) => setF({ ...f, employee_id: v === "none" ? "" : v })}><SelectTrigger aria-label="Funcionário"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="none">Da empresa toda</SelectItem>{emps.map((e) => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}</SelectContent></Select></div>
                </div>
                <div className="flex flex-wrap gap-4">
                  <Label className="flex items-center gap-2 text-sm"><Checkbox checked={f.share_company} onCheckedChange={(v) => setF({ ...f, share_company: !!v })} />Empresa vê no portal</Label>
                  <Label className="flex items-center gap-2 text-sm"><Checkbox checked={f.share_employee} onCheckedChange={(v) => setF({ ...f, share_employee: !!v })} />Funcionário vê no portal</Label>
                </div>
              </>}
              <div className="space-y-1"><Label htmlFor="dg-valid">Válido até (opcional)</Label><Input id="dg-valid" type="date" value={f.valid_until} onChange={(e) => setF({ ...f, valid_until: e.target.value })} /></div>
              <div className="space-y-1"><Label htmlFor="dg-notes">{open?.group ? "O que mudou nesta versão" : "Observações"}</Label><Textarea id="dg-notes" rows={2} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></div>
            </div>
            <DialogFooter><Button variant="outline" onClick={() => setOpen(null)}>Cancelar</Button><Button onClick={save} disabled={busy}>{busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Enviar</Button></DialogFooter>
          </DialogContent>
        </Dialog>
      </CardContent></Card>
  );
}

function LinksTab({ tenant, companies, company, setCompany, cname, setDenied }: Props) {
  const [rows, setRows] = useState<LinkRow[] | null>(null);
  const [invite, setInvite] = useState<{ code: string; url: string } | null>(null);

  const load = useCallback(async () => {
    if (!tenant) return;
    try { setRows((await call<{ links: LinkRow[] }>({ action: "links", tenant_id: tenant })).links); } catch { setDenied(true); }
  }, [tenant, setDenied]);
  useEffect(() => { load(); }, [load]);

  const create = async () => {
    try { setInvite(await call({ action: "invite", tenant_id: tenant, company_id: company })); await load(); } catch (e) { toast.error(msg(e)); }
  };
  const revoke = async (l: LinkRow) => {
    if (!window.confirm(`Desligar a conta da ${cname(l)}? Ela deixa de ver o portal pela conta dela.`)) return;
    try { await call({ action: "link_revoke", id: l.id }); await load(); } catch (e) { toast.error(msg(e)); }
  };

  return (
    <Card><CardHeader><CardTitle className="text-base">Ligação entre contas</CardTitle>
      <CardDescription>Quando a empresa cliente também usa o sistema, ela liga a conta dela à sua e vê o portal da empresa lá dentro (menu Clínica de SST), sem precisar de usuário aqui. Gere o convite e mande para um administrador da empresa: vale 7 dias e só uma vez.</CardDescription></CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2"><CompanyPicker companies={companies} company={company} setCompany={setCompany} />
          <Button disabled={!company} onClick={create}><Link2 className="h-4 w-4 mr-2" />Gerar convite</Button></div>
        {invite && (
          <div className="rounded-lg border bg-muted/40 p-3 text-sm space-y-2">
            <div className="flex items-center gap-2">Convite: <b className="font-mono text-lg tracking-widest">{invite.code}</b><Button size="icon" variant="ghost" onClick={() => copy(invite.code)} aria-label="Copiar convite"><Copy className="h-4 w-4" /></Button></div>
            <div className="flex items-center gap-2 break-all"><span className="font-mono text-xs">{invite.url}</span><Button size="icon" variant="ghost" onClick={() => copy(invite.url)} aria-label="Copiar link do convite"><Copy className="h-4 w-4" /></Button></div>
          </div>
        )}
        {rows && (rows.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma conta ligada.</p> : (
          <Table><TableHeader><TableRow><TableHead>Empresa</TableHead><TableHead>Conta no sistema</TableHead><TableHead>Situação</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>{rows.map((l) => (
              <TableRow key={l.id}><TableCell>{cname(l)}</TableCell><TableCell>{l.client ?? "—"}</TableCell>
                <TableCell>{l.status === "active" ? <Badge>Ligada desde {day(l.linked_at)}</Badge> : <Badge variant="secondary">Convite até {day(l.invite_expires_at)}</Badge>}</TableCell>
                <TableCell className="text-right"><Button size="sm" variant="ghost" onClick={() => revoke(l)}><Trash2 className="h-4 w-4 mr-1" />{l.status === "active" ? "Desligar" : "Cancelar"}</Button></TableCell></TableRow>
            ))}</TableBody></Table>
        ))}
      </CardContent></Card>
  );
}
