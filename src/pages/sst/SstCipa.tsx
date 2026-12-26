/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Segurança do Trabalho › CIPA e brigada: mandato da CIPA com candidaturas, eleição online com voto
 * secreto (link de cada funcionário no WhatsApp), apuração, membros, calendário de reuniões com ata,
 * brigada de incêndio e ordens de serviço da NR-1 com a ciência assinada de cada funcionário.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { format } from "date-fns";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
  BRIGADE_ROLES, MEMBER_ROLES, SIDES, TERM_STATUS, WO_STATUS, printMinutes, printTally, printWorkOrder, workOrderText,
  type BrigadeMember, type BrigadeRole, type CipaCandidate, type CipaMeeting, type CipaMember, type CipaTerm, type CipaVoter, type MemberRole, type WorkOrder, type WorkOrderSign,
} from "@/lib/sst-cipa";
import { toast } from "sonner";
import { CalendarPlus, ClipboardList, Copy, FileText, Flame, Loader2, Pencil, Plus, ShieldCheck, Signature, Trash2, Users, Vote, Wand2 } from "lucide-react";

type Emp = { id: string; name: string; company_id: string; role_id: string | null; sector_id: string | null; status: string; cpf: string | null };
type Company = { id: string; name: string; trade_name: string | null };
type Role = { id: string; name: string; company_id: string };

const toLocal = (iso: string | null | undefined) => (iso ? format(new Date(iso), "yyyy-MM-dd'T'HH:mm") : "");
const termBadge = (s: CipaTerm["status"]) => <Badge variant={s === "active" ? "secondary" : s === "closed" ? "outline" : "default"} className="whitespace-nowrap">{TERM_STATUS[s]}</Badge>;

export default function SstCipaPage() {
  const { effectiveTenantId } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState("cipa");
  const [terms, setTerms] = useState<CipaTerm[]>([]);
  const [cands, setCands] = useState<CipaCandidate[]>([]);
  const [voters, setVoters] = useState<CipaVoter[]>([]);
  const [ballots, setBallots] = useState<{ term_id: string; candidate_id: string | null }[]>([]);
  const [members, setMembers] = useState<CipaMember[]>([]);
  const [meetings, setMeetings] = useState<CipaMeeting[]>([]);
  const [brigade, setBrigade] = useState<BrigadeMember[]>([]);
  const [orders, setOrders] = useState<WorkOrder[]>([]);
  const [signs, setSigns] = useState<WorkOrderSign[]>([]);
  const [emps, setEmps] = useState<Emp[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [fire, setFire] = useState<Map<string, string | null>>(new Map()); // funcionário -> validade do certificado NR-23
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [termForm, setTermForm] = useState<(Partial<CipaTerm> & { seatsS?: string; altS?: string }) | null>(null);
  const [openTerm, setOpenTerm] = useState<string | null>(null);
  const [election, setElection] = useState<{ ends: string } | null>(null);
  const [addCand, setAddCand] = useState<string | null>(null);
  const [memberForm, setMemberForm] = useState<{ employee_id?: string; side: CipaMember["side"]; role: MemberRole } | null>(null);
  const [meetForm, setMeetForm] = useState<(Partial<CipaMeeting> & { when?: string }) | null>(null);
  const [brigadeForm, setBrigadeForm] = useState<Partial<BrigadeMember> | null>(null);
  const [filterCompany, setFilterCompany] = useState("all");
  const [orderForm, setOrderForm] = useState<Partial<WorkOrder> | null>(null);
  const [openOrder, setOpenOrder] = useState<string | null>(null);
  const [signFor, setSignFor] = useState<{ order: WorkOrder; employee_id: string } | null>(null);
  const pad = useRef<SignaturePadHandle>(null);

  const load = useCallback(async () => {
    if (!effectiveTenantId) return;
    const t = effectiveTenantId;
    const [a, b, c, d, e, f, g, h, i, j, k, l, m] = await Promise.all([
      db.from("sst_cipa_terms").select("*").eq("tenant_id", t).order("created_at", { ascending: false }),
      db.from("sst_cipa_candidates").select("*").eq("tenant_id", t).order("number"),
      db.from("sst_cipa_voters").select("id, term_id, employee_id, voted_at, message_id").eq("tenant_id", t),
      db.from("sst_cipa_ballots").select("term_id, candidate_id").eq("tenant_id", t),
      db.from("sst_cipa_members").select("*").eq("tenant_id", t),
      db.from("sst_cipa_meetings").select("*").eq("tenant_id", t).order("scheduled_at"),
      db.from("sst_brigade_members").select("*").eq("tenant_id", t),
      db.from("sst_work_orders").select("*").eq("tenant_id", t).order("created_at", { ascending: false }),
      db.from("sst_work_order_signs").select("*").eq("tenant_id", t),
      db.from("sst_employees").select("id, name, company_id, role_id, sector_id, status, cpf").eq("tenant_id", t).order("name"),
      db.from("sst_companies").select("id, name, trade_name").eq("tenant_id", t).order("name"),
      db.from("sst_roles").select("id, name, company_id").eq("tenant_id", t).order("name"),
      db.from("sst_training_participants").select("employee_id, valid_until, training:sst_trainings(course:sst_courses(nr))").eq("tenant_id", t).not("cert_code", "is", null),
    ]);
    if (a.error) toast.error(a.error.message);
    setTerms((a.data as CipaTerm[]) || []); setCands((b.data as CipaCandidate[]) || []); setVoters((c.data as CipaVoter[]) || []);
    setBallots((d.data as any[]) || []); setMembers((e.data as CipaMember[]) || []); setMeetings((f.data as CipaMeeting[]) || []);
    setBrigade((g.data as BrigadeMember[]) || []); setOrders((h.data as WorkOrder[]) || []); setSigns((i.data as WorkOrderSign[]) || []);
    setEmps((j.data as Emp[]) || []); setCompanies((k.data as Company[]) || []); setRoles((l.data as Role[]) || []);
    const fm = new Map<string, string | null>();
    for (const p of (m.data as any[]) || []) {
      if (!/NR-?23/i.test(p.training?.course?.nr ?? "")) continue;
      const cur = fm.get(p.employee_id);
      if (cur === undefined || (cur && (!p.valid_until || p.valid_until > cur))) fm.set(p.employee_id, p.valid_until);
    }
    setFire(fm);
    setLoading(false);
  }, [effectiveTenantId]);
  useEffect(() => { load(); }, [load]);

  const today = todayIso();
  const emp = (id: string) => emps.find((x) => x.id === id);
  const companyName = (id: string | null) => { const c = companies.find((x) => x.id === id); return c ? c.trade_name || c.name : ""; };
  const roleName = (id: string | null) => (id ? roles.find((x) => x.id === id)?.name ?? "" : null);
  const term = terms.find((x) => x.id === openTerm) ?? null;
  const order = orders.find((x) => x.id === openOrder) ?? null;
  const termCands = term ? cands.filter((c) => c.term_id === term.id).sort((a, z) => (term.status === "planning" ? (a.number ?? 0) - (z.number ?? 0) : (z.votes ?? 0) - (a.votes ?? 0))) : [];
  const termVoters = term ? voters.filter((v) => v.term_id === term.id) : [];
  const termMembers = term ? members.filter((m) => m.term_id === term.id).sort((a, z) => Object.keys(MEMBER_ROLES).indexOf(a.role) - Object.keys(MEMBER_ROLES).indexOf(z.role)) : [];
  const termMeetings = term ? meetings.filter((m) => m.term_id === term.id) : [];
  const companyEmps = (companyId?: string | null) => emps.filter((e) => e.company_id === companyId && e.status !== "dismissed");

  const brand = async () => {
    const { data } = await db.from("tenants").select("name, logo_url").eq("id", effectiveTenantId).maybeSingle();
    return { name: (data as any)?.name ?? "", logo_url: (data as any)?.logo_url ?? null };
  };
  const printWin = () => { const w = window.open("", "_blank", "width=1000,height=900"); if (!w) toast.error("Libere as janelas pop-up para imprimir."); else w.document.open(); return w; };
  const run = async (p: PromiseLike<{ error: { message: string } | null }>, ok?: string) => {
    setSaving(true);
    const { error } = await p;
    setSaving(false);
    if (error) { toast.error(error.message); return false; }
    if (ok) toast.success(ok);
    await load();
    return true;
  };
  const del = async (table: string, id: string, what: string) => { if (window.confirm(`Excluir ${what}?`)) await run(db.from(table).delete().eq("id", id)); };

  // ---------------------------------------------------------------- CIPA
  const saveTerm = async () => {
    const f = termForm;
    if (!f?.company_id || !f.title?.trim()) { toast.error("Escolha a empresa e dê um nome ao mandato."); return; }
    const values = { company_id: f.company_id, title: f.title.trim(), starts_on: f.starts_on || null, ends_on: f.ends_on || null, seats: Number(f.seatsS || 1), alternates: Number(f.altS || 0), notes: f.notes || null };
    const res = f.id ? await db.from("sst_cipa_terms").update(values).eq("id", f.id).select("id").single() : await db.from("sst_cipa_terms").insert({ ...values, tenant_id: effectiveTenantId }).select("id").single();
    if (res.error) { toast.error(res.error.message); return; }
    setTermForm(null);
    await load();
    setOpenTerm((res.data as { id: string }).id);
  };
  const setStatus = (t: CipaTerm, status: CipaTerm["status"], extra: Record<string, unknown> = {}, ok?: string) => run(db.from("sst_cipa_terms").update({ status, ...extra }).eq("id", t.id), ok);
  const openElection = async () => {
    if (!term || !election?.ends) { toast.error("Informe quando a votação termina."); return; }
    if (await setStatus(term, "election", { election_ends_at: new Date(election.ends).toISOString() }, "Votação aberta. Os funcionários com WhatsApp receberam o link para votar.")) setElection(null);
  };
  const tally = (t: CipaTerm) => { if (window.confirm("Encerrar a votação e apurar os votos? Depois disso ninguém mais vota.")) setStatus(t, "active", {}, "Votos apurados. Os eleitos entraram como membros."); };
  // O link fica só com o funcionário: gerar um novo invalida o anterior
  const copyLink = async (v: CipaVoter) => {
    const { data, error } = await db.functions.invoke("sst-cipa", { body: { action: "link", voter_id: v.id } });
    if (error) { toast.error(error.message); return; }
    await navigator.clipboard?.writeText(`${window.location.origin}${new URL(data.url).pathname}`);
    toast.success(v.message_id ? "Novo link copiado. O enviado pelo WhatsApp deixou de valer." : "Link copiado. Envie só para este funcionário.");
  };
  const tallyPdf = async (t: CipaTerm) => {
    const w = printWin(); if (!w) return;
    const rows = cands.filter((c) => c.term_id === t.id).sort((a, z) => (z.votes ?? 0) - (a.votes ?? 0)).map((c) => ({ name: emp(c.employee_id)?.name ?? "", number: c.number, votes: c.votes ?? 0, result: c.result }));
    const vs = voters.filter((v) => v.term_id === t.id);
    printTally(w, t, companyName(t.company_id), rows, { voters: vs.length, voted: vs.filter((v) => v.voted_at).length, blank: ballots.filter((b) => b.term_id === t.id && !b.candidate_id).length }, await brand());
  };
  const calendar = async (t: CipaTerm) => {
    if (!t.starts_on) { toast.error("Informe o início do mandato."); return; }
    const [y, mo] = t.starts_on.split("-").map(Number);
    const rows = Array.from({ length: 12 }, (_, i) => ({ tenant_id: effectiveTenantId, term_id: t.id, company_id: t.company_id, kind: "ordinaria", scheduled_at: new Date(y, mo - 1 + i, 10, 9, 0).toISOString(), place: "Sala de reuniões", agenda: i === 0 ? "Posse, calendário anual e plano de trabalho" : "Acompanhamento do plano de trabalho e das medidas de prevenção" }));
    await run(db.from("sst_cipa_meetings").insert(rows), "Calendário com 12 reuniões ordinárias criado e colocado na Agenda.");
  };
  const saveMeeting = async () => {
    const f = meetForm;
    if (!term || !f?.when) { toast.error("Informe a data e a hora."); return; }
    const values = { kind: f.kind ?? "ordinaria", scheduled_at: new Date(f.when).toISOString(), place: f.place || null, agenda: f.agenda || null, minutes: f.minutes || null, status: f.status ?? "planned" };
    if (await run(f.id ? db.from("sst_cipa_meetings").update(values).eq("id", f.id) : db.from("sst_cipa_meetings").insert({ ...values, tenant_id: effectiveTenantId, term_id: term.id, company_id: term.company_id }), "Reunião salva.")) setMeetForm(null);
  };
  const minutesPdf = async (m: CipaMeeting) => {
    if (!term) return;
    const w = printWin(); if (!w) return;
    printMinutes(w, term, companyName(term.company_id), m, termMembers.map((x) => ({ name: emp(x.employee_id)?.name ?? "", role: MEMBER_ROLES[x.role] })), await brand());
  };
  const sipat = async (t: CipaTerm) => {
    const year = (t.starts_on ?? today).slice(0, 4);
    const { error } = await db.from("sst_trainings").insert({ tenant_id: effectiveTenantId, kind: "event", title: `SIPAT ${year}`, company_id: t.company_id, starts_at: new Date(Date.now() + 30 * 864e5).toISOString(), remind: true });
    if (error) { toast.error(error.message); return; }
    toast.success("SIPAT criada em Treinamentos. Ajuste a data e inscreva os participantes.");
    navigate("/sst/treinamentos");
  };

  // ---------------------------------------------------------------- Ordem de serviço
  const draftText = async (f: Partial<WorkOrder>) => {
    if (!f.company_id) { toast.error("Escolha a empresa."); return; }
    const roleEmps = emps.filter((e) => e.company_id === f.company_id && (!f.role_id || e.role_id === f.role_id));
    const sectors = [...new Set(roleEmps.map((e) => e.sector_id).filter(Boolean))] as string[];
    let q = db.from("sst_risks").select("hazard, source, damage, controls, role_id, sector_id").eq("company_id", f.company_id).eq("is_active", true);
    const { data } = await q;
    const risks = ((data as any[]) || []).filter((r) => !f.role_id || r.role_id === f.role_id || (!r.role_id && (!r.sector_id || sectors.includes(r.sector_id))));
    const ids = roleEmps.map((e) => e.id);
    q = db.from("sst_ppe_deliveries").select("employee_id, ppe:sst_ppe(name, ca_number)").eq("company_id", f.company_id).is("returned_at", null);
    const pd = await q;
    const ppe = [...new Set(((pd.data as any[]) || []).filter((d) => ids.includes(d.employee_id) && d.ppe).map((d) => `${d.ppe.name}${d.ppe.ca_number ? ` (CA ${d.ppe.ca_number})` : ""}`))];
    setOrderForm({ ...f, content: workOrderText({ company: companyName(f.company_id), role: roleName(f.role_id ?? null), risks, ppe }) });
  };
  const saveOrder = async (issue = false) => {
    const f = orderForm;
    if (!f?.company_id || !f.title?.trim()) { toast.error("Escolha a empresa e informe o título."); return; }
    const values = { company_id: f.company_id, role_id: f.role_id || null, title: f.title.trim(), content: f.content || null, ...(issue ? { status: "issued" } : {}) };
    const res = f.id ? await db.from("sst_work_orders").update(values).eq("id", f.id).select("id").single() : await db.from("sst_work_orders").insert({ ...values, tenant_id: effectiveTenantId }).select("id").single();
    if (res.error) { toast.error(res.error.message); return; }
    toast.success(issue ? "Ordem de serviço emitida. Colha a ciência dos funcionários." : "Rascunho salvo.");
    setOrderForm(null);
    await load();
    if (issue) setOpenOrder((res.data as { id: string }).id);
  };
  const orderEmps = (o: WorkOrder) => emps.filter((e) => e.company_id === o.company_id && (!o.role_id || e.role_id === o.role_id) && e.status !== "dismissed");
  const signOf = (o: WorkOrder, employeeId: string) => signs.find((s) => s.order_id === o.id && s.employee_id === employeeId);
  const saveSign = async () => {
    if (!signFor) return;
    if (!pad.current || pad.current.isEmpty()) { toast.error("Peça ao funcionário para assinar no quadro."); return; }
    setSaving(true);
    try {
      const blob = await pad.current.toBlob();
      if (!blob) throw new Error("Não foi possível ler a assinatura.");
      const path = `${effectiveTenantId}/os/${crypto.randomUUID()}.png`;
      const up = await db.storage.from("sst-docs").upload(path, blob, { contentType: "image/png" });
      if (up.error) throw new Error(up.error.message);
      const url = `/files/sst-docs/${path}`;
      const cur = signOf(signFor.order, signFor.employee_id);
      const res = cur ? await db.from("sst_work_order_signs").update({ signature_url: url }).eq("id", cur.id)
        : await db.from("sst_work_order_signs").insert({ tenant_id: effectiveTenantId, order_id: signFor.order.id, company_id: signFor.order.company_id, employee_id: signFor.employee_id, signature_url: url });
      if (res.error) throw new Error(res.error.message);
      toast.success("Ciência registrada.");
      setSignFor(null);
      load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  const orderPdf = async (o: WorkOrder) => {
    const w = printWin(); if (!w) return;
    printWorkOrder(w, o, companyName(o.company_id), roleName(o.role_id), orderEmps(o).map((e) => ({ name: e.name, cpf: e.cpf, sign: signOf(o, e.id) })), await brand());
  };

  const brigadeShown = useMemo(() => brigade.filter((b) => filterCompany === "all" || b.company_id === filterCompany), [brigade, filterCompany]);
  const fireBadge = (id: string) => {
    if (!fire.has(id)) return <Badge variant="destructive">Sem curso NR-23</Badge>;
    const v = fire.get(id);
    if (!v) return <Badge variant="secondary">Treinado</Badge>;
    return v.slice(0, 10) < today ? <Badge variant="destructive">Vencido {fmtDate(v)}</Badge> : <Badge variant="secondary">Válido até {fmtDate(v)}</Badge>;
  };

  return (
    <AppLayout>
      <div className="p-4 md:p-8 space-y-6 max-w-7xl mx-auto">
        <PageHeader icon={ShieldCheck} title="CIPA e brigada" description="Eleição online da CIPA com voto secreto, reuniões com ata, brigada de incêndio e ordens de serviço com ciência."
          actions={<div className="flex flex-wrap gap-2">
            {tab === "cipa" && <Button onClick={() => setTermForm({ seatsS: "2", altS: "2" })}><Plus className="h-4 w-4 mr-2" />Novo mandato</Button>}
            {tab === "brigada" && <Button onClick={() => setBrigadeForm({ role: "brigadista", active: true })}><Plus className="h-4 w-4 mr-2" />Novo brigadista</Button>}
            {tab === "os" && <Button onClick={() => setOrderForm({})}><Plus className="h-4 w-4 mr-2" />Nova ordem de serviço</Button>}
          </div>} />
        {loading ? <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin" /></div> : (
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList className="flex-wrap h-auto">
              <TabsTrigger value="cipa">CIPA</TabsTrigger>
              <TabsTrigger value="brigada">Brigada de incêndio</TabsTrigger>
              <TabsTrigger value="os">Ordens de serviço</TabsTrigger>
            </TabsList>

            <TabsContent value="cipa">
              <Card><CardContent className="p-0">
                {!terms.length ? <p className="p-6 text-sm text-muted-foreground">Nenhum mandato. Clique em <b>Novo mandato</b> para começar o processo eleitoral da CIPA de uma empresa.</p> : (
                  <Table>
                    <TableHeader><TableRow><TableHead>Mandato</TableHead><TableHead>Empresa</TableHead><TableHead>Período</TableHead><TableHead>Situação</TableHead><TableHead>Membros</TableHead><TableHead /></TableRow></TableHeader>
                    <TableBody>{terms.map((t) => {
                      const vs = voters.filter((v) => v.term_id === t.id);
                      return (
                        <TableRow key={t.id} className="cursor-pointer" onClick={() => setOpenTerm(t.id)}>
                          <TableCell className="font-medium">{t.title}</TableCell>
                          <TableCell>{companyName(t.company_id)}</TableCell>
                          <TableCell className="whitespace-nowrap">{t.starts_on ? `${fmtDate(t.starts_on)} a ${fmtDate(t.ends_on)}` : "—"}</TableCell>
                          <TableCell>{termBadge(t.status)}{t.status === "election" && <span className="text-xs text-muted-foreground ml-2">{vs.filter((v) => v.voted_at).length} de {vs.length} votaram</span>}</TableCell>
                          <TableCell>{members.filter((m) => m.term_id === t.id).length}</TableCell>
                          <TableCell className="text-right"><Button size="sm" variant="ghost"><Users className="h-4 w-4 mr-1" />Abrir</Button></TableCell>
                        </TableRow>
                      );
                    })}</TableBody>
                  </Table>
                )}
              </CardContent></Card>
            </TabsContent>

            <TabsContent value="brigada" className="space-y-3">
              <Select value={filterCompany} onValueChange={setFilterCompany}>
                <SelectTrigger className="w-64"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="all">Todas as empresas</SelectItem>{companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.trade_name || c.name}</SelectItem>)}</SelectContent>
              </Select>
              <Card><CardContent className="p-0">
                {!brigadeShown.length ? <p className="p-6 text-sm text-muted-foreground">Nenhum brigadista. Cadastre a brigada de cada empresa; a validade vem do certificado do curso NR-23 em Treinamentos.</p> : (
                  <Table>
                    <TableHeader><TableRow><TableHead>Brigadista</TableHead><TableHead>Empresa</TableHead><TableHead>Função</TableHead><TableHead>Turno</TableHead><TableHead>Treinamento NR-23</TableHead><TableHead /></TableRow></TableHeader>
                    <TableBody>{brigadeShown.map((b) => (
                      <TableRow key={b.id} className={b.active ? "" : "opacity-60"}>
                        <TableCell className="font-medium">{emp(b.employee_id)?.name}</TableCell>
                        <TableCell>{companyName(b.company_id)}</TableCell>
                        <TableCell>{BRIGADE_ROLES[b.role]}</TableCell>
                        <TableCell>{b.shift}</TableCell>
                        <TableCell>{fireBadge(b.employee_id)}</TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          <Button size="icon" variant="ghost" title="Editar" onClick={() => setBrigadeForm(b)}><Pencil className="h-4 w-4" /></Button>
                          <Button size="icon" variant="ghost" title="Excluir" onClick={() => del("sst_brigade_members", b.id, "da brigada")}><Trash2 className="h-4 w-4" /></Button>
                        </TableCell>
                      </TableRow>
                    ))}</TableBody>
                  </Table>
                )}
              </CardContent></Card>
            </TabsContent>

            <TabsContent value="os">
              <Card><CardContent className="p-0">
                {!orders.length ? <p className="p-6 text-sm text-muted-foreground">Nenhuma ordem de serviço. A NR-1 pede que cada empregado receba a ordem de serviço com os riscos do cargo e as medidas de prevenção.</p> : (
                  <Table>
                    <TableHeader><TableRow><TableHead>Ordem de serviço</TableHead><TableHead>Empresa</TableHead><TableHead>Cargo</TableHead><TableHead>Situação</TableHead><TableHead>Ciência</TableHead><TableHead /></TableRow></TableHeader>
                    <TableBody>{orders.map((o) => {
                      const es = orderEmps(o); const n = es.filter((e) => signOf(o, e.id)?.signed_at).length;
                      return (
                        <TableRow key={o.id} className="cursor-pointer" onClick={() => (o.status === "draft" ? setOrderForm(o) : setOpenOrder(o.id))}>
                          <TableCell className="font-medium">{o.title}</TableCell>
                          <TableCell>{companyName(o.company_id)}</TableCell>
                          <TableCell>{roleName(o.role_id) ?? "Todos os cargos"}</TableCell>
                          <TableCell><Badge variant={o.status === "issued" ? "secondary" : "outline"}>{WO_STATUS[o.status]}</Badge></TableCell>
                          <TableCell className={cn(o.status === "issued" && n < es.length ? "text-amber-600" : "")}>{o.status === "issued" ? `${n} de ${es.length}` : "—"}</TableCell>
                          <TableCell className="text-right"><Button size="sm" variant="ghost">{o.status === "draft" ? <><Pencil className="h-4 w-4 mr-1" />Editar</> : <><Signature className="h-4 w-4 mr-1" />Ciência</>}</Button></TableCell>
                        </TableRow>
                      );
                    })}</TableBody>
                  </Table>
                )}
              </CardContent></Card>
            </TabsContent>
          </Tabs>
        )}
      </div>

      {/* Mandato: cadastro */}
      <Dialog open={!!termForm} onOpenChange={(o) => !o && setTermForm(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{termForm?.id ? "Editar mandato" : "Novo mandato da CIPA"}</DialogTitle><DialogDescription>O número de titulares e suplentes eleitos segue o quadro da NR-5 para o grau de risco e o número de empregados.</DialogDescription></DialogHeader>
          {termForm && <div className="grid gap-3">
            <div><Label>Empresa</Label>
              <Select value={termForm.company_id} onValueChange={(v) => setTermForm({ ...termForm, company_id: v })} disabled={!!termForm.id && termForm.status !== "planning"}>
                <SelectTrigger><SelectValue placeholder="Escolha" /></SelectTrigger>
                <SelectContent>{companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.trade_name || c.name}</SelectItem>)}</SelectContent>
              </Select></div>
            <div><Label>Nome</Label><Input value={termForm.title ?? ""} onChange={(e) => setTermForm({ ...termForm, title: e.target.value })} placeholder="CIPA 2027/2028" /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Início do mandato</Label><Input type="date" value={termForm.starts_on ?? ""} onChange={(e) => setTermForm({ ...termForm, starts_on: e.target.value })} /></div>
              <div><Label>Fim do mandato</Label><Input type="date" value={termForm.ends_on ?? ""} onChange={(e) => setTermForm({ ...termForm, ends_on: e.target.value })} /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Titulares eleitos</Label><Input inputMode="numeric" value={termForm.seatsS ?? ""} onChange={(e) => setTermForm({ ...termForm, seatsS: e.target.value.replace(/\D/g, "") })} disabled={!!termForm.id && termForm.status !== "planning"} /></div>
              <div><Label>Suplentes</Label><Input inputMode="numeric" value={termForm.altS ?? ""} onChange={(e) => setTermForm({ ...termForm, altS: e.target.value.replace(/\D/g, "") })} disabled={!!termForm.id && termForm.status !== "planning"} /></div>
            </div>
            <div><Label>Observações</Label><Textarea rows={2} value={termForm.notes ?? ""} onChange={(e) => setTermForm({ ...termForm, notes: e.target.value })} placeholder="Comissão eleitoral, edital, datas de inscrição" /></div>
          </div>}
          <DialogFooter><Button variant="outline" onClick={() => setTermForm(null)}>Cancelar</Button><Button onClick={saveTerm} disabled={saving}>Salvar</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Mandato aberto */}
      <Dialog open={!!term && !termForm && !election && !addCand && !memberForm && !meetForm} onOpenChange={(o) => !o && setOpenTerm(null)}>
        <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
          {term && <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 flex-wrap">{term.title} {termBadge(term.status)}</DialogTitle>
              <DialogDescription>{companyName(term.company_id)}{term.starts_on ? ` · ${fmtDate(term.starts_on)} a ${fmtDate(term.ends_on)}` : ""} · {term.seats} titular(es) e {term.alternates} suplente(s) eleitos</DialogDescription>
            </DialogHeader>
            <div className="flex flex-wrap gap-2">
              {term.status === "planning" && <>
                <Button size="sm" variant="outline" onClick={() => setAddCand("")}><Plus className="h-4 w-4 mr-1" />Inscrever candidato</Button>
                <Button size="sm" onClick={() => setElection({ ends: toLocal(new Date(Date.now() + 7 * 864e5).toISOString()) })} disabled={!termCands.length}><Vote className="h-4 w-4 mr-1" />Abrir votação</Button>
              </>}
              {term.status === "election" && <>
                <Button size="sm" onClick={() => tally(term)}><ClipboardList className="h-4 w-4 mr-1" />Encerrar e apurar</Button>
                {!termVoters.some((v) => v.voted_at) && <Button size="sm" variant="ghost" onClick={() => setStatus(term, "planning", {}, "Votação cancelada.")}>Cancelar votação</Button>}
              </>}
              {(term.status === "active" || term.status === "closed") && <Button size="sm" variant="outline" onClick={() => tallyPdf(term)}><FileText className="h-4 w-4 mr-1" />Ata da apuração</Button>}
              {term.status !== "planning" && term.status !== "election" && <>
                <Button size="sm" variant="outline" onClick={() => setMemberForm({ side: "employer", role: "titular" })}><Plus className="h-4 w-4 mr-1" />Membro</Button>
                <Button size="sm" variant="outline" onClick={() => setMeetForm({ kind: "ordinaria", status: "planned" })}><CalendarPlus className="h-4 w-4 mr-1" />Reunião</Button>
                {!termMeetings.length && <Button size="sm" variant="outline" onClick={() => calendar(term)}><CalendarPlus className="h-4 w-4 mr-1" />Gerar calendário anual</Button>}
                <Button size="sm" variant="outline" onClick={() => sipat(term)}><Flame className="h-4 w-4 mr-1" />Marcar SIPAT</Button>
              </>}
              <Button size="sm" variant="ghost" onClick={() => setTermForm({ ...term, seatsS: String(term.seats), altS: String(term.alternates) })}><Pencil className="h-4 w-4 mr-1" />Editar</Button>
              {term.status === "active" && <Button size="sm" variant="ghost" onClick={() => setStatus(term, "closed", {}, "Mandato encerrado.")}>Encerrar mandato</Button>}
              {term.status === "planning" && <Button size="sm" variant="ghost" className="text-destructive" onClick={async () => { await del("sst_cipa_terms", term.id, "este mandato"); setOpenTerm(null); }}><Trash2 className="h-4 w-4 mr-1" />Excluir</Button>}
            </div>

            {term.status === "election" && (
              <Card><CardHeader className="py-3"><CardTitle className="text-sm">Votação até {term.election_ends_at ? fmtWhen(term.election_ends_at) : ""} · {termVoters.filter((v) => v.voted_at).length} de {termVoters.length} votaram</CardTitle></CardHeader>
                <CardContent className="pt-0 text-sm text-muted-foreground">Cada funcionário recebeu um link pessoal no WhatsApp. Quem não tem WhatsApp: copie o link e entregue só a ele. O voto é secreto: aqui aparece só quem já votou, nunca em quem.
                  <div className="mt-3 grid sm:grid-cols-2 gap-1 max-h-56 overflow-y-auto">{termVoters.map((v) => (
                    <div key={v.id} className="flex items-center justify-between gap-2 border rounded px-2 py-1">
                      <span className="truncate text-foreground">{emp(v.employee_id)?.name}</span>
                      {v.voted_at ? <Badge variant="secondary">Votou</Badge> : <Button size="sm" variant="ghost" className="h-7" onClick={() => copyLink(v)}><Copy className="h-3.5 w-3.5 mr-1" />{v.message_id ? "Novo link" : "Sem WhatsApp: copiar link"}</Button>}
                    </div>
                  ))}</div>
                </CardContent></Card>
            )}

            <h4 className="font-medium mt-2">Candidatos</h4>
            {!termCands.length ? <p className="text-sm text-muted-foreground">Nenhum candidato inscrito.</p> : (
              <Table>
                <TableHeader><TableRow><TableHead className="w-16">Nº</TableHead><TableHead>Candidato</TableHead><TableHead>Cargo</TableHead>{term.tallied_at && <><TableHead>Votos</TableHead><TableHead>Resultado</TableHead></>}<TableHead /></TableRow></TableHeader>
                <TableBody>{termCands.map((c) => { const e = emp(c.employee_id); return (
                  <TableRow key={c.id}>
                    <TableCell>{c.number}</TableCell><TableCell className="font-medium">{e?.name}</TableCell><TableCell>{roleName(e?.role_id ?? null)}</TableCell>
                    {term.tallied_at && <><TableCell>{c.votes ?? 0}</TableCell><TableCell>{c.result === "elected" ? <Badge>Eleito</Badge> : c.result === "alternate" ? <Badge variant="secondary">Suplente</Badge> : null}</TableCell></>}
                    <TableCell className="text-right">{term.status === "planning" && <Button size="icon" variant="ghost" title="Retirar" onClick={() => del("sst_cipa_candidates", c.id, `a candidatura de ${e?.name}`)}><Trash2 className="h-4 w-4" /></Button>}</TableCell>
                  </TableRow>
                ); })}</TableBody>
              </Table>
            )}

            {(term.status === "active" || term.status === "closed") && <>
              <h4 className="font-medium mt-2">Membros</h4>
              {!termMembers.length ? <p className="text-sm text-muted-foreground">Inclua os indicados pela empresa (o presidente é um deles) e escolha o vice entre os eleitos.</p> : (
                <Table>
                  <TableHeader><TableRow><TableHead>Membro</TableHead><TableHead>Função</TableHead><TableHead>Representação</TableHead><TableHead /></TableRow></TableHeader>
                  <TableBody>{termMembers.map((m) => (
                    <TableRow key={m.id}>
                      <TableCell className="font-medium">{emp(m.employee_id)?.name}</TableCell>
                      <TableCell>
                        <Select value={m.role} onValueChange={(v) => run(db.from("sst_cipa_members").update({ role: v }).eq("id", m.id))}>
                          <SelectTrigger className="h-8 w-40"><SelectValue /></SelectTrigger>
                          <SelectContent>{(Object.keys(MEMBER_ROLES) as MemberRole[]).map((k) => <SelectItem key={k} value={k}>{MEMBER_ROLES[k]}</SelectItem>)}</SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">{SIDES[m.side]}</TableCell>
                      <TableCell className="text-right"><Button size="icon" variant="ghost" onClick={() => del("sst_cipa_members", m.id, "este membro")}><Trash2 className="h-4 w-4" /></Button></TableCell>
                    </TableRow>
                  ))}</TableBody>
                </Table>
              )}
              <h4 className="font-medium mt-2">Reuniões</h4>
              {!termMeetings.length ? <p className="text-sm text-muted-foreground">Gere o calendário anual (12 reuniões ordinárias) ou marque uma reunião. Elas vão para a Agenda.</p> : (
                <Table>
                  <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Tipo</TableHead><TableHead>Pauta</TableHead><TableHead>Situação</TableHead><TableHead /></TableRow></TableHeader>
                  <TableBody>{termMeetings.map((m) => (
                    <TableRow key={m.id}>
                      <TableCell className="whitespace-nowrap">{fmtWhen(m.scheduled_at)}</TableCell>
                      <TableCell>{m.kind === "extraordinaria" ? "Extraordinária" : "Ordinária"}</TableCell>
                      <TableCell className="text-sm text-muted-foreground max-w-xs truncate">{m.agenda}</TableCell>
                      <TableCell>{m.status === "done" ? <Badge variant="secondary">Realizada</Badge> : m.status === "canceled" ? <Badge variant="outline">Cancelada</Badge> : m.scheduled_at.slice(0, 10) < today ? <Badge variant="destructive">Sem ata</Badge> : <Badge variant="outline">Prevista</Badge>}</TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        <Button size="sm" variant="ghost" onClick={() => setMeetForm({ ...m, when: toLocal(m.scheduled_at) })}><Pencil className="h-4 w-4 mr-1" />{m.status === "done" ? "Ata" : "Registrar"}</Button>
                        <Button size="icon" variant="ghost" title="Imprimir ata" onClick={() => minutesPdf(m)}><FileText className="h-4 w-4" /></Button>
                      </TableCell>
                    </TableRow>
                  ))}</TableBody>
                </Table>
              )}
            </>}
          </>}
        </DialogContent>
      </Dialog>

      {/* Abrir votação */}
      <Dialog open={!!election} onOpenChange={(o) => !o && setElection(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Abrir votação</DialogTitle><DialogDescription>Cada funcionário ativo da empresa recebe no WhatsApp um link pessoal para votar uma vez. As candidaturas fecham.</DialogDescription></DialogHeader>
          {election && <div><Label>Votação até</Label><Input type="datetime-local" value={election.ends} onChange={(e) => setElection({ ends: e.target.value })} /></div>}
          <DialogFooter><Button variant="outline" onClick={() => setElection(null)}>Cancelar</Button><Button onClick={openElection} disabled={saving}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Abrir votação</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Candidato */}
      <Dialog open={addCand !== null} onOpenChange={(o) => !o && setAddCand(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Inscrever candidato</DialogTitle><DialogDescription>O número na cédula é dado pela ordem de inscrição.</DialogDescription></DialogHeader>
          <div><Label>Funcionário</Label>
            <Select value={addCand || undefined} onValueChange={setAddCand}>
              <SelectTrigger><SelectValue placeholder="Escolha" /></SelectTrigger>
              <SelectContent>{companyEmps(term?.company_id).filter((e) => !termCands.some((c) => c.employee_id === e.id)).map((e) => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}</SelectContent>
            </Select></div>
          <DialogFooter><Button variant="outline" onClick={() => setAddCand(null)}>Cancelar</Button>
            <Button disabled={!addCand || saving} onClick={async () => { if (term && addCand && await run(db.from("sst_cipa_candidates").insert({ tenant_id: effectiveTenantId, term_id: term.id, company_id: term.company_id, employee_id: addCand }), "Candidato inscrito.")) setAddCand(null); }}>Inscrever</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Membro */}
      <Dialog open={!!memberForm} onOpenChange={(o) => !o && setMemberForm(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Incluir membro</DialogTitle><DialogDescription>O presidente é indicado pela empresa; o vice é escolhido entre os eleitos.</DialogDescription></DialogHeader>
          {memberForm && <div className="grid gap-3">
            <div><Label>Funcionário</Label>
              <Select value={memberForm.employee_id} onValueChange={(v) => setMemberForm({ ...memberForm, employee_id: v })}>
                <SelectTrigger><SelectValue placeholder="Escolha" /></SelectTrigger>
                <SelectContent>{companyEmps(term?.company_id).filter((e) => !termMembers.some((m) => m.employee_id === e.id)).map((e) => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}</SelectContent>
              </Select></div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Representação</Label>
                <Select value={memberForm.side} onValueChange={(v) => setMemberForm({ ...memberForm, side: v as CipaMember["side"] })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="employer">Indicado pela empresa</SelectItem><SelectItem value="employees">Eleito pelos empregados</SelectItem></SelectContent>
                </Select></div>
              <div><Label>Função</Label>
                <Select value={memberForm.role} onValueChange={(v) => setMemberForm({ ...memberForm, role: v as MemberRole })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{(Object.keys(MEMBER_ROLES) as MemberRole[]).map((k) => <SelectItem key={k} value={k}>{MEMBER_ROLES[k]}</SelectItem>)}</SelectContent>
                </Select></div>
            </div>
          </div>}
          <DialogFooter><Button variant="outline" onClick={() => setMemberForm(null)}>Cancelar</Button>
            <Button disabled={!memberForm?.employee_id || saving} onClick={async () => { if (term && memberForm && await run(db.from("sst_cipa_members").insert({ tenant_id: effectiveTenantId, term_id: term.id, company_id: term.company_id, ...memberForm }), "Membro incluído.")) setMemberForm(null); }}>Incluir</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reunião */}
      <Dialog open={!!meetForm} onOpenChange={(o) => !o && setMeetForm(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>{meetForm?.id ? "Reunião da CIPA" : "Nova reunião"}</DialogTitle><DialogDescription>Registre a ata e marque como realizada depois da reunião.</DialogDescription></DialogHeader>
          {meetForm && <div className="grid gap-3">
            <div className="grid grid-cols-3 gap-3">
              <div><Label>Tipo</Label>
                <Select value={meetForm.kind} onValueChange={(v) => setMeetForm({ ...meetForm, kind: v as CipaMeeting["kind"] })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="ordinaria">Ordinária</SelectItem><SelectItem value="extraordinaria">Extraordinária</SelectItem></SelectContent>
                </Select></div>
              <div><Label>Data e hora</Label><Input type="datetime-local" value={meetForm.when ?? ""} onChange={(e) => setMeetForm({ ...meetForm, when: e.target.value })} /></div>
              <div><Label>Situação</Label>
                <Select value={meetForm.status} onValueChange={(v) => setMeetForm({ ...meetForm, status: v as CipaMeeting["status"] })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="planned">Prevista</SelectItem><SelectItem value="done">Realizada</SelectItem><SelectItem value="canceled">Cancelada</SelectItem></SelectContent>
                </Select></div>
            </div>
            <div><Label>Local</Label><Input value={meetForm.place ?? ""} onChange={(e) => setMeetForm({ ...meetForm, place: e.target.value })} /></div>
            <div><Label>Pauta</Label><Textarea rows={2} value={meetForm.agenda ?? ""} onChange={(e) => setMeetForm({ ...meetForm, agenda: e.target.value })} /></div>
            <div><Label>Ata</Label><Textarea rows={6} value={meetForm.minutes ?? ""} onChange={(e) => setMeetForm({ ...meetForm, minutes: e.target.value })} placeholder="Assuntos tratados, decisões, responsáveis e prazos" /></div>
          </div>}
          <DialogFooter>
            {meetForm?.id && <Button variant="ghost" className="mr-auto text-destructive" onClick={async () => { await del("sst_cipa_meetings", meetForm.id!, "esta reunião"); setMeetForm(null); }}>Excluir</Button>}
            <Button variant="outline" onClick={() => setMeetForm(null)}>Cancelar</Button><Button onClick={saveMeeting} disabled={saving}>Salvar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Brigada */}
      <Dialog open={!!brigadeForm} onOpenChange={(o) => !o && setBrigadeForm(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{brigadeForm?.id ? "Editar brigadista" : "Novo brigadista"}</DialogTitle><DialogDescription>O treinamento vem do curso NR-23 feito em Treinamentos.</DialogDescription></DialogHeader>
          {brigadeForm && <div className="grid gap-3">
            {!brigadeForm.id && <>
              <div><Label>Empresa</Label>
                <Select value={brigadeForm.company_id} onValueChange={(v) => setBrigadeForm({ ...brigadeForm, company_id: v, employee_id: undefined })}>
                  <SelectTrigger><SelectValue placeholder="Escolha" /></SelectTrigger>
                  <SelectContent>{companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.trade_name || c.name}</SelectItem>)}</SelectContent>
                </Select></div>
              <div><Label>Funcionário</Label>
                <Select value={brigadeForm.employee_id} onValueChange={(v) => setBrigadeForm({ ...brigadeForm, employee_id: v })} disabled={!brigadeForm.company_id}>
                  <SelectTrigger><SelectValue placeholder="Escolha" /></SelectTrigger>
                  <SelectContent>{companyEmps(brigadeForm.company_id).filter((e) => !brigade.some((b) => b.employee_id === e.id)).map((e) => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}</SelectContent>
                </Select></div>
            </>}
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Função</Label>
                <Select value={brigadeForm.role} onValueChange={(v) => setBrigadeForm({ ...brigadeForm, role: v as BrigadeRole })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{(Object.keys(BRIGADE_ROLES) as BrigadeRole[]).map((k) => <SelectItem key={k} value={k}>{BRIGADE_ROLES[k]}</SelectItem>)}</SelectContent>
                </Select></div>
              <div><Label>Turno</Label><Input value={brigadeForm.shift ?? ""} onChange={(e) => setBrigadeForm({ ...brigadeForm, shift: e.target.value })} placeholder="Manhã" /></div>
            </div>
          </div>}
          <DialogFooter><Button variant="outline" onClick={() => setBrigadeForm(null)}>Cancelar</Button>
            <Button disabled={saving} onClick={async () => {
              const f = brigadeForm; if (!f) return;
              if (!f.id && (!f.company_id || !f.employee_id)) { toast.error("Escolha a empresa e o funcionário."); return; }
              const values = { role: f.role, shift: f.shift || null, active: f.active ?? true };
              if (await run(f.id ? db.from("sst_brigade_members").update(values).eq("id", f.id) : db.from("sst_brigade_members").insert({ ...values, tenant_id: effectiveTenantId, company_id: f.company_id, employee_id: f.employee_id }), "Brigada atualizada.")) setBrigadeForm(null);
            }}>Salvar</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Ordem de serviço: rascunho */}
      <Dialog open={!!orderForm} onOpenChange={(o) => !o && setOrderForm(null)}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{orderForm?.id ? "Ordem de serviço (rascunho)" : "Nova ordem de serviço"}</DialogTitle><DialogDescription>Gere o texto pelos riscos do cargo e os EPIs entregues, revise e emita. Depois de emitida, ela não muda.</DialogDescription></DialogHeader>
          {orderForm && <div className="grid gap-3">
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Empresa</Label>
                <Select value={orderForm.company_id} onValueChange={(v) => setOrderForm({ ...orderForm, company_id: v, role_id: null })}>
                  <SelectTrigger><SelectValue placeholder="Escolha" /></SelectTrigger>
                  <SelectContent>{companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.trade_name || c.name}</SelectItem>)}</SelectContent>
                </Select></div>
              <div><Label>Cargo</Label>
                <Select value={orderForm.role_id ?? "all"} onValueChange={(v) => { const r = v === "all" ? null : v; setOrderForm({ ...orderForm, role_id: r, title: orderForm.title || `Ordem de serviço · ${roleName(r) ?? "Todos os cargos"}` }); }} disabled={!orderForm.company_id}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="all">Todos os cargos</SelectItem>{roles.filter((r) => r.company_id === orderForm.company_id).map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}</SelectContent>
                </Select></div>
            </div>
            <div><Label>Título</Label><Input value={orderForm.title ?? ""} onChange={(e) => setOrderForm({ ...orderForm, title: e.target.value })} /></div>
            <div><div className="flex items-center justify-between"><Label>Conteúdo</Label><Button size="sm" variant="outline" onClick={() => draftText(orderForm)}><Wand2 className="h-4 w-4 mr-1" />Gerar texto</Button></div>
              <Textarea rows={14} className="mt-1 font-mono text-xs" value={orderForm.content ?? ""} onChange={(e) => setOrderForm({ ...orderForm, content: e.target.value })} /></div>
          </div>}
          <DialogFooter>
            {orderForm?.id && <Button variant="ghost" className="mr-auto text-destructive" onClick={async () => { await del("sst_work_orders", orderForm.id!, "este rascunho"); setOrderForm(null); }}>Excluir</Button>}
            <Button variant="outline" onClick={() => saveOrder(false)} disabled={saving}>Salvar rascunho</Button>
            <Button onClick={() => saveOrder(true)} disabled={saving}>Emitir</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Ordem de serviço emitida: ciência */}
      <Dialog open={!!order && !signFor && !orderForm} onOpenChange={(o) => !o && setOpenOrder(null)}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          {order && <>
            <DialogHeader><DialogTitle>{order.title}</DialogTitle><DialogDescription>{companyName(order.company_id)} · {roleName(order.role_id) ?? "Todos os cargos"} · emitida em {order.issued_at ? fmtWhen(order.issued_at) : ""}</DialogDescription></DialogHeader>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => orderPdf(order)}><FileText className="h-4 w-4 mr-1" />Imprimir com as ciências</Button>
              {order.status === "issued" && <Button size="sm" variant="ghost" onClick={() => run(db.from("sst_work_orders").update({ status: "canceled" }).eq("id", order.id), "Ordem de serviço cancelada.")}>Cancelar</Button>}
              <Button size="sm" variant="ghost" onClick={() => setOrderForm({ company_id: order.company_id, role_id: order.role_id, title: `${order.title} (nova versão)`, content: order.content })}>Nova versão</Button>
            </div>
            <Table>
              <TableHeader><TableRow><TableHead>Funcionário</TableHead><TableHead>Ciência</TableHead><TableHead /></TableRow></TableHeader>
              <TableBody>{orderEmps(order).map((e) => { const s = signOf(order, e.id); return (
                <TableRow key={e.id}>
                  <TableCell className="font-medium">{e.name}</TableCell>
                  <TableCell>{s?.signed_at ? <span className="flex items-center gap-2"><img src={s.signature_url ?? ""} alt="Assinatura" className="h-8 max-w-[120px] object-contain" /><span className="text-xs text-muted-foreground">{fmtWhen(s.signed_at)}</span></span> : <span className="text-xs text-amber-600">Pendente</span>}</TableCell>
                  <TableCell className="text-right">{!s?.signed_at && order.status === "issued" && <Button size="sm" variant="outline" onClick={() => setSignFor({ order, employee_id: e.id })}><Signature className="h-4 w-4 mr-1" />Assinar</Button>}</TableCell>
                </TableRow>
              ); })}</TableBody>
            </Table>
          </>}
        </DialogContent>
      </Dialog>

      <Dialog open={!!signFor} onOpenChange={(o) => !o && setSignFor(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Ciência da ordem de serviço</DialogTitle><DialogDescription>{signFor ? emp(signFor.employee_id)?.name : ""} declara que recebeu, leu e entendeu a ordem de serviço.</DialogDescription></DialogHeader>
          <SignaturePad ref={pad} />
          <DialogFooter><Button variant="outline" onClick={() => setSignFor(null)}>Cancelar</Button><Button onClick={saveSign} disabled={saving}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Confirmar ciência</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
