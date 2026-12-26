/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Tela do portal de SST, igual para o portal público (link da empresa ou código do funcionário) e para a
 * empresa cliente que ligou a conta dela à da clínica. Funcionário: ASO, certificados, ficha e assinatura
 * de EPI, laudos, exames, pesquisa psicossocial, atestado e conversa. Empresa: exames a vencer, agenda,
 * plano de ação, treinamentos, funcionários, documentos, eSocial, pedidos e conversa.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { fmtDate } from "@/lib/sst";
import { ASO_KINDS, ASO_RESULTS, printAso, type AsoKind } from "@/lib/sst-pcmso";
import { PROGRAM_KINDS, printProgram, type ProgramKind } from "@/lib/sst-programs";
import { ACTION_STATUS } from "@/lib/sst-risk";
import { STATUS as ESOCIAL_STATUS } from "@/lib/sst-esocial";
import { DELIVERY_REASONS } from "@/lib/sst-ppe";
import {
  DOC_CATEGORIES, REQUEST_KINDS, REQUEST_STATUS, blobToDataUrl, fmtWhenShort, shrinkPhoto,
  type CompanyPortal, type EmployeePortal, type PortalApi, type PortalData, type RequestKind,
} from "@/lib/sst-portal";
import { toast } from "sonner";
import { Camera, CheckCircle2, Download, ExternalLink, FileText, Loader2, MessageSquare, PenLine, Printer, Send } from "lucide-react";

const msg = (e: unknown) => (e as Error)?.message || "Não foi possível concluir.";
const day = (v: string | null | undefined) => (v ? fmtDate(v.slice(0, 10)) : "");

export function PortalView({ api, data, reload }: { api: PortalApi; data: PortalData; reload: () => Promise<void> }) {
  const brand = data.clinic;
  const isEmp = data.kind === "employee";

  const openBlank = () => {
    // A janela abre já no clique: depois de esperar os dados o navegador bloquearia o pop-up
    const w = window.open("", "_blank", "width=900,height=1000");
    if (!w) toast.error("Libere as janelas pop-up para abrir o documento.");
    else w.document.write("<p style='font-family:sans-serif'>Abrindo o documento…</p>");
    return w;
  };
  const printAsoDoc = async (id: string) => {
    const w = openBlank();
    if (!w) return;
    try { const a = await api.aso(id); w.document.open(); await printAso(w, a, brand); } catch (e) { w.close(); toast.error(msg(e)); }
  };
  const openProgram = async (id: string, external: boolean) => {
    const w = openBlank();
    if (!w) return;
    try {
      if (external) { w.location.href = URL.createObjectURL(await api.file("laudo", id)); return; }
      const { program, history } = await api.program(id);
      w.document.open();
      printProgram(w, program, program.snapshot, brand, history);
    } catch (e) { w.close(); toast.error(msg(e)); }
  };
  const openDoc = async (id: string) => {
    const w = openBlank();
    if (!w) return;
    try { w.location.href = URL.createObjectURL(await api.file("documento", id)); } catch (e) { w.close(); toast.error(msg(e)); }
  };

  const documents = (
    <div className="space-y-4">
      {isEmp && <AsoCard rows={(data as EmployeePortal).asos} onPrint={printAsoDoc} />}
      {!isEmp && <AsoCard rows={(data as CompanyPortal).asos} onPrint={printAsoDoc} withEmployee />}
      {isEmp && (data as EmployeePortal).certificates.length > 0 && (
        <Card><CardHeader><CardTitle className="text-base">Certificados de treinamento</CardTitle></CardHeader><CardContent className="space-y-2">
          {(data as EmployeePortal).certificates.map((c) => (
            <div key={c.cert_code} className="flex flex-wrap items-center gap-2 border rounded-lg p-3 text-sm">
              <div className="flex-1 min-w-0"><b>{c.kind === "event" ? c.title : c.course}</b>{c.nr && <span className="text-muted-foreground"> · {c.nr}</span>}
                <div className="text-xs text-muted-foreground">Em {day(c.starts_at)}{c.valid_until ? ` · válido até ${day(c.valid_until)}` : ""}</div></div>
              <Button size="sm" variant="outline" asChild><a href={`/validar/${c.cert_code}`} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4 mr-1" />Ver</a></Button>
            </div>
          ))}
        </CardContent></Card>
      )}
      <Card><CardHeader><CardTitle className="text-base">Programas e laudos</CardTitle><CardDescription>{isEmp ? "Você tem direito de conhecer os riscos do seu trabalho e os laudos de insalubridade e periculosidade (NR-1, NR-15 e NR-16)." : "Documentos emitidos e em vigor."}</CardDescription></CardHeader>
        <CardContent className="space-y-2">
          {data.programs.length === 0 && <p className="text-sm text-muted-foreground">Nenhum documento emitido ainda.</p>}
          {data.programs.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center gap-2 border rounded-lg p-3 text-sm">
              <div className="flex-1 min-w-0"><b>{p.title || PROGRAM_KINDS[p.kind as ProgramKind]?.label}</b> <Badge variant="outline" className="ml-1">{PROGRAM_KINDS[p.kind as ProgramKind]?.label ?? p.kind.toUpperCase()}</Badge>
                <div className="text-xs text-muted-foreground">Versão {p.version} · emitido em {day(p.issued_at)}{p.valid_until ? ` · válido até ${day(p.valid_until)}` : ""}</div></div>
              <Button size="sm" variant="outline" onClick={() => openProgram(p.id, !!Number(p.external))}><Printer className="h-4 w-4 mr-1" />Abrir</Button>
            </div>
          ))}
        </CardContent></Card>
      <Card><CardHeader><CardTitle className="text-base">Outros documentos</CardTitle></CardHeader><CardContent className="space-y-2">
        {data.documents.length === 0 && <p className="text-sm text-muted-foreground">Nenhum documento liberado.</p>}
        {data.documents.map((d) => (
          <div key={d.id} className="flex flex-wrap items-center gap-2 border rounded-lg p-3 text-sm">
            <FileText className="h-4 w-4 text-muted-foreground" />
            <div className="flex-1 min-w-0"><b>{d.title}</b> <Badge variant="outline" className="ml-1">{DOC_CATEGORIES[d.category] ?? d.category}</Badge>
              <div className="text-xs text-muted-foreground">Versão {d.version} · {day(d.created_at)}{d.employee ? ` · ${d.employee}` : ""}{d.valid_until ? ` · válido até ${day(d.valid_until)}` : ""}</div></div>
            <Button size="sm" variant="outline" onClick={() => openDoc(d.id)}><Download className="h-4 w-4 mr-1" />Abrir</Button>
          </div>
        ))}
      </CardContent></Card>
    </div>
  );

  return (
    <Tabs defaultValue={isEmp ? "docs" : "summary"}>
      <TabsList className="flex-wrap h-auto">
        {!isEmp && <TabsTrigger value="summary">Resumo</TabsTrigger>}
        <TabsTrigger value="docs">Documentos</TabsTrigger>
        {isEmp && <TabsTrigger value="ppe">EPI</TabsTrigger>}
        <TabsTrigger value="exams">Exames</TabsTrigger>
        {!isEmp && <TabsTrigger value="employees">Funcionários</TabsTrigger>}
        {!isEmp && <TabsTrigger value="esocial">eSocial</TabsTrigger>}
        <TabsTrigger value="requests">{isEmp ? "Atestado" : "Pedidos"}</TabsTrigger>
        <TabsTrigger value="chat">Conversa</TabsTrigger>
      </TabsList>
      {!isEmp && <TabsContent value="summary"><CompanySummary d={data as CompanyPortal} /></TabsContent>}
      <TabsContent value="docs">{documents}</TabsContent>
      {isEmp && <TabsContent value="ppe"><PpeTab d={data as EmployeePortal} api={api} reload={reload} /></TabsContent>}
      <TabsContent value="exams"><ExamsTab d={data} /></TabsContent>
      {!isEmp && <TabsContent value="employees"><EmployeesTab d={data as CompanyPortal} /></TabsContent>}
      {!isEmp && <TabsContent value="esocial"><EsocialTab d={data as CompanyPortal} /></TabsContent>}
      <TabsContent value="requests"><RequestsTab d={data} api={api} reload={reload} /></TabsContent>
      <TabsContent value="chat"><ChatTab d={data} api={api} reload={reload} /></TabsContent>
    </Tabs>
  );
}

function AsoCard({ rows, onPrint, withEmployee }: { rows: { id: string; kind: string; exam_date: string; result: string | null; employee?: string }[]; onPrint: (id: string) => void; withEmployee?: boolean }) {
  return (
    <Card><CardHeader><CardTitle className="text-base">ASO (atestados de saúde ocupacional)</CardTitle></CardHeader><CardContent>
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum ASO emitido ainda.</p> : (
        <Table><TableHeader><TableRow>{withEmployee && <TableHead>Funcionário</TableHead>}<TableHead>Tipo</TableHead><TableHead>Data</TableHead><TableHead>Conclusão</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>{rows.map((a) => (
            <TableRow key={a.id}>
              {withEmployee && <TableCell>{a.employee}</TableCell>}
              <TableCell>{ASO_KINDS[a.kind as AsoKind] ?? a.kind}</TableCell><TableCell>{day(a.exam_date)}</TableCell>
              <TableCell>{a.result && <span className={`rounded px-2 py-0.5 text-xs ${ASO_RESULTS[a.result as keyof typeof ASO_RESULTS]?.tone}`}>{ASO_RESULTS[a.result as keyof typeof ASO_RESULTS]?.label}</span>}</TableCell>
              <TableCell className="text-right"><Button size="sm" variant="outline" onClick={() => onPrint(a.id)}><Printer className="h-4 w-4 mr-1" />PDF</Button></TableCell>
            </TableRow>
          ))}</TableBody></Table>
      )}
    </CardContent></Card>
  );
}

function CompanySummary({ d }: { d: CompanyPortal }) {
  const late = d.exams_due.filter((x) => x.late).length;
  const kpi = (label: string, value: number, tone = "") => <Card><CardContent className="py-4"><div className={`text-2xl font-semibold ${tone}`}>{value}</div><div className="text-xs text-muted-foreground">{label}</div></CardContent></Card>;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {kpi("Funcionários ativos", d.employees.filter((e) => e.status !== "dismissed").length)}
        {kpi("Exames vencidos", late, late ? "text-destructive" : "")}
        {kpi("Exames agendados", d.schedules.length)}
        {kpi("Ações em aberto", d.actions.length)}
      </div>
      <Card><CardHeader><CardTitle className="text-base">Plano de ação</CardTitle><CardDescription>O que falta fazer para controlar os riscos (PGR).</CardDescription></CardHeader><CardContent>
        {d.actions.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma ação em aberto.</p> : (
          <Table><TableHeader><TableRow><TableHead>Ação</TableHead><TableHead>Responsável</TableHead><TableHead>Prazo</TableHead><TableHead>Situação</TableHead></TableRow></TableHeader>
            <TableBody>{d.actions.map((a) => (
              <TableRow key={a.id}><TableCell>{a.title}</TableCell><TableCell>{a.responsible}</TableCell>
                <TableCell className={a.due_date && a.due_date < new Date().toISOString().slice(0, 10) ? "text-destructive" : ""}>{day(a.due_date)}</TableCell>
                <TableCell><span className={`rounded px-2 py-0.5 text-xs ${ACTION_STATUS[a.status]?.tone}`}>{ACTION_STATUS[a.status]?.label}</span></TableCell></TableRow>
            ))}</TableBody></Table>
        )}
      </CardContent></Card>
      <Card><CardHeader><CardTitle className="text-base">Treinamentos</CardTitle></CardHeader><CardContent className="space-y-3 text-sm">
        {d.trainings.length === 0 && d.certificates_due.length === 0 && <p className="text-muted-foreground">Nada previsto nem vencendo.</p>}
        {d.trainings.map((t) => <div key={t.id} className="flex justify-between gap-2 border-b pb-2"><span><b>{t.kind === "event" ? t.title : t.course}</b>{t.nr ? ` · ${t.nr}` : ""}{t.place ? ` · ${t.place}` : ""}</span><span>{fmtWhenShort(t.starts_at)}</span></div>)}
        {d.certificates_due.length > 0 && <>
          <p className="font-medium pt-2">Certificados vencidos ou vencendo em 60 dias</p>
          {d.certificates_due.map((c, i) => <div key={i} className="flex justify-between gap-2"><span>{c.employee} · {c.course ?? c.title}</span><span className={c.valid_until < new Date().toISOString().slice(0, 10) ? "text-destructive" : ""}>{day(c.valid_until)}</span></div>)}
        </>}
      </CardContent></Card>
    </div>
  );
}

function ExamsTab({ d }: { d: PortalData }) {
  const withEmp = d.kind === "company";
  return (
    <div className="space-y-4">
      <Card><CardHeader><CardTitle className="text-base">Exames agendados</CardTitle></CardHeader><CardContent>
        {d.schedules.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum exame agendado.</p> : (
          <Table><TableHeader><TableRow>{withEmp && <TableHead>Funcionário</TableHead>}<TableHead>Tipo</TableHead><TableHead>Quando</TableHead><TableHead>Local</TableHead></TableRow></TableHeader>
            <TableBody>{d.schedules.map((s) => (
              <TableRow key={s.id}>{withEmp && <TableCell>{(s as CompanyPortal["schedules"][number]).employee}</TableCell>}<TableCell>{ASO_KINDS[s.kind as AsoKind] ?? s.kind}</TableCell><TableCell>{fmtWhenShort(s.scheduled_at)}</TableCell><TableCell>{s.place}</TableCell></TableRow>
            ))}</TableBody></Table>
        )}
      </CardContent></Card>
      <Card><CardHeader><CardTitle className="text-base">Exames vencidos ou vencendo em 60 dias</CardTitle></CardHeader><CardContent>
        {d.exams_due.length === 0 ? <p className="text-sm text-muted-foreground">Todos os exames em dia.</p> : (
          <Table><TableHeader><TableRow>{withEmp && <TableHead>Funcionário</TableHead>}<TableHead>Exame</TableHead><TableHead>Vence em</TableHead></TableRow></TableHeader>
            <TableBody>{d.exams_due.map((x, i) => (
              <TableRow key={i}>{withEmp && <TableCell>{x.employee}</TableCell>}<TableCell>{x.exam}</TableCell><TableCell className={x.late ? "text-destructive font-medium" : ""}>{day(x.next_due)}{x.late ? " (vencido)" : ""}</TableCell></TableRow>
            ))}</TableBody></Table>
        )}
      </CardContent></Card>
      {d.kind === "employee" && d.surveys.length > 0 && (
        <Card><CardHeader><CardTitle className="text-base">Pesquisa sobre o ambiente de trabalho</CardTitle><CardDescription>É anônima: ninguém fica sabendo quem respondeu nem o que respondeu.</CardDescription></CardHeader>
          <CardContent className="space-y-2">{d.surveys.map((s) => (
            <div key={s.url} className="flex flex-wrap items-center gap-2 border rounded-lg p-3 text-sm"><span className="flex-1"><b>{s.title}</b>{s.closes_on ? ` · até ${day(s.closes_on)}` : ""}</span>
              <Button size="sm" asChild><a href={s.url} target="_blank" rel="noreferrer">Responder</a></Button></div>
          ))}</CardContent></Card>
      )}
    </div>
  );
}

function EmployeesTab({ d }: { d: CompanyPortal }) {
  const [q, setQ] = useState("");
  const rows = d.employees.filter((e) => !q || e.name.toLowerCase().includes(q.toLowerCase()) || e.cpf.includes(q.replace(/\D/g, "") || "-"));
  return (
    <Card><CardHeader><CardTitle className="text-base">Funcionários</CardTitle><CardDescription>Para incluir alguém, use Pedidos › Novo funcionário: a clínica confere e cadastra.</CardDescription></CardHeader><CardContent className="space-y-3">
      <Input placeholder="Buscar por nome ou CPF" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-sm" aria-label="Buscar funcionário" />
      <Table><TableHeader><TableRow><TableHead>Nome</TableHead><TableHead>Cargo</TableHead><TableHead>Setor</TableHead><TableHead>Admissão</TableHead><TableHead>Situação</TableHead></TableRow></TableHeader>
        <TableBody>{rows.map((e) => (
          <TableRow key={e.id}><TableCell>{e.name}</TableCell><TableCell>{e.role}</TableCell><TableCell>{e.sector}</TableCell><TableCell>{day(e.admission_date)}</TableCell>
            <TableCell>{e.status === "dismissed" ? "Desligado" : e.status === "away" ? "Afastado" : "Ativo"}</TableCell></TableRow>
        ))}</TableBody></Table>
    </CardContent></Card>
  );
}

function EsocialTab({ d }: { d: CompanyPortal }) {
  return (
    <Card><CardHeader><CardTitle className="text-base">Eventos de SST no eSocial</CardTitle><CardDescription>CAT, ASO, exame toxicológico e condições ambientais enviados pela clínica.</CardDescription></CardHeader><CardContent>
      {d.esocial.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum evento ainda.</p> : (
        <Table><TableHeader><TableRow><TableHead>Evento</TableHead><TableHead>Funcionário</TableHead><TableHead>Situação</TableHead><TableHead>Recibo</TableHead><TableHead>Data</TableHead></TableRow></TableHeader>
          <TableBody>{d.esocial.map((v) => (
            <TableRow key={v.id}><TableCell className="font-mono">{v.event}</TableCell><TableCell>{v.employee}</TableCell>
              <TableCell><Badge variant={ESOCIAL_STATUS[v.status as keyof typeof ESOCIAL_STATUS]?.variant ?? "outline"}>{ESOCIAL_STATUS[v.status as keyof typeof ESOCIAL_STATUS]?.label ?? v.status}</Badge></TableCell>
              <TableCell className="font-mono text-xs">{v.receipt}</TableCell><TableCell>{day(v.sent_at ?? v.created_at)}</TableCell></TableRow>
          ))}</TableBody></Table>
      )}
    </CardContent></Card>
  );
}

function PpeTab({ d, api, reload }: { d: EmployeePortal; api: PortalApi; reload: () => Promise<void> }) {
  const [sign, setSign] = useState<EmployeePortal["ppe"][number] | null>(null);
  const [selfie, setSelfie] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const pad = useRef<SignaturePadHandle>(null);
  const pending = d.ppe.filter((p) => !p.signed_at && !p.returned_at);

  const position = () => new Promise<string | null>((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition((p) => resolve(`${p.coords.latitude.toFixed(5)},${p.coords.longitude.toFixed(5)}`), () => resolve(null), { timeout: 6000, maximumAge: 60000 });
  });
  const confirm = async () => {
    if (!sign || !api.sign) return;
    if (pad.current?.isEmpty()) { toast.error("Assine no quadro."); return; }
    setBusy(true);
    try {
      const blob = await pad.current!.toBlob();
      const [sig, photo, geo] = await Promise.all([blobToDataUrl(blob!), selfie ? shrinkPhoto(selfie) : Promise.resolve(null), position()]);
      await api.sign(sign.id, sig, photo, geo);
      toast.success("Entrega assinada.");
      setSign(null); setSelfie(null);
      await reload();
    } catch (e) { toast.error(msg(e)); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      {pending.length > 0 && (
        <Card className="border-amber-300 bg-amber-50 dark:bg-amber-950/30"><CardContent className="py-4 text-sm flex items-center gap-2"><PenLine className="h-5 w-5 text-amber-600" />
          Você tem {pending.length} entrega(s) de EPI para assinar.</CardContent></Card>
      )}
      <Card><CardHeader><CardTitle className="text-base">Minha ficha de EPI</CardTitle></CardHeader><CardContent>
        {d.ppe.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma entrega registrada.</p> : (
          <div className="space-y-2">{d.ppe.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center gap-2 border rounded-lg p-3 text-sm">
              <div className="flex-1 min-w-[12rem]"><b>{p.quantity > 1 ? `${p.quantity} × ` : ""}{p.name}</b>{p.ca_number && <span className="text-muted-foreground"> · CA {p.ca_number}</span>}
                <div className="text-xs text-muted-foreground">{DELIVERY_REASONS[p.reason as keyof typeof DELIVERY_REASONS] ?? p.reason} em {day(p.delivered_at)}{p.next_change_on ? ` · trocar em ${day(p.next_change_on)}` : ""}{p.returned_at ? ` · devolvido em ${day(p.returned_at)}` : ""}</div></div>
              {p.signed_at ? <span className="text-emerald-700 dark:text-emerald-400 text-xs flex items-center gap-1"><CheckCircle2 className="h-4 w-4" />Assinado em {fmtWhenShort(p.signed_at)}</span>
                : p.returned_at ? null : api.sign ? <Button size="sm" onClick={() => { setSelfie(null); setSign(p); }}><PenLine className="h-4 w-4 mr-1" />Assinar</Button> : <span className="text-xs text-muted-foreground">Assinatura pendente</span>}
            </div>
          ))}</div>
        )}
      </CardContent></Card>
      <Dialog open={!!sign} onOpenChange={(o) => !o && setSign(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Assinar a entrega</DialogTitle><DialogDescription>{sign?.quantity && sign.quantity > 1 ? `${sign.quantity} × ` : ""}{sign?.name}{sign?.ca_number ? ` · CA ${sign.ca_number}` : ""} · entregue em {day(sign?.delivered_at)}</DialogDescription></DialogHeader>
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">Declaro ter recebido o EPI gratuitamente, em perfeito estado, e o treinamento sobre o uso, a guarda e a conservação (NR-6).</p>
            <SignaturePad ref={pad} />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button type="button" size="sm" variant="ghost" onClick={() => pad.current?.clear()}>Limpar assinatura</Button>
              <Label className="flex items-center gap-2 cursor-pointer text-sm"><Camera className="h-4 w-4" />{selfie ? "Trocar foto" : "Foto do rosto (opcional)"}
                <input type="file" accept="image/*" capture="user" className="hidden" onChange={(e) => setSelfie(e.target.files?.[0] ?? null)} /></Label>
            </div>
            <p className="text-xs text-muted-foreground">A data, a hora e o local (se você permitir) ficam registrados com a assinatura.</p>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setSign(null)}>Cancelar</Button><Button onClick={confirm} disabled={busy}>{busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Confirmar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function RequestsTab({ d, api, reload }: { d: PortalData; api: PortalApi; reload: () => Promise<void> }) {
  const isEmp = d.kind === "employee";
  const kinds: RequestKind[] = isEmp ? ["atestado"] : ["employee", "exam", "sector", "role"];
  const [kind, setKind] = useState<RequestKind>(kinds[0]);
  const [f, setF] = useState<Record<string, string>>({});
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((p) => ({ ...p, [k]: e.target.value }));
  const field = (k: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div className="space-y-1"><Label htmlFor={`pr-${k}`}>{label}</Label><Input id={`pr-${k}`} value={f[k] ?? ""} onChange={set(k)} {...props} /></div>
  );
  const pick = (k: string, label: string, items: { id: string; name: string }[]) => (
    <div className="space-y-1"><Label>{label}</Label>
      <Select value={f[k] || "none"} onValueChange={(v) => setF((p) => ({ ...p, [k]: v === "none" ? "" : v }))}><SelectTrigger aria-label={label}><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value="none">—</SelectItem>{items.map((i) => <SelectItem key={i.id} value={i.id}>{i.name}</SelectItem>)}</SelectContent></Select></div>
  );
  const send = async () => {
    setBusy(true);
    try {
      await api.request(kind, f, isEmp ? file : null);
      toast.success("Pedido enviado à clínica.");
      setF({}); setFile(null);
      await reload();
    } catch (e) { toast.error(msg(e)); } finally { setBusy(false); }
  };
  const c = d.kind === "company" ? d : null;
  const summary = (r: PortalData["requests"][number]) => {
    const p = r.payload || {};
    if (r.kind === "atestado") return `${day(p.starts_on)}, ${p.days} dia(s)`;
    if (r.kind === "exam") return `${p.name || c?.employees.find((e) => e.id === p.employee_id)?.name || ""} · ${ASO_KINDS[p.kind as AsoKind] ?? ""}`;
    return p.name;
  };

  return (
    <div className="space-y-4">
      <Card><CardHeader><CardTitle className="text-base">{isEmp ? "Enviar atestado" : "Novo pedido"}</CardTitle>
        <CardDescription>{isEmp ? "Mande a foto ou o PDF do atestado médico. A clínica confere e registra o afastamento." : "A clínica confere e cadastra. Você acompanha aqui e recebe a resposta na conversa."}</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          {!isEmp && (
            <Select value={kind} onValueChange={(v) => { setKind(v as RequestKind); setF({}); }}><SelectTrigger className="w-64" aria-label="Tipo de pedido"><SelectValue /></SelectTrigger>
              <SelectContent>{kinds.map((k) => <SelectItem key={k} value={k}>{REQUEST_KINDS[k]}</SelectItem>)}</SelectContent></Select>
          )}
          <div className="grid sm:grid-cols-2 gap-3">
            {kind === "atestado" && <>
              {field("starts_on", "Primeiro dia de afastamento", { type: "date" })}
              {field("days", "Quantos dias", { type: "number", min: 1, max: 365 })}
              {field("cid", "CID (se estiver no atestado)", { maxLength: 6 })}
              <div className="space-y-1"><Label htmlFor="pr-file">Foto ou PDF do atestado</Label><Input id="pr-file" type="file" accept="image/*,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></div>
            </>}
            {(kind === "sector" || kind === "role") && <>
              {field("name", kind === "sector" ? "Nome do setor" : "Nome do cargo")}
              {kind === "role" && field("cbo", "CBO (6 números, se souber)", { maxLength: 6, inputMode: "numeric" })}
            </>}
            {kind === "employee" && c && <>
              {field("name", "Nome completo")}{field("cpf", "CPF", { inputMode: "numeric" })}
              {field("birth_date", "Nascimento", { type: "date" })}{field("admission_date", "Admissão", { type: "date" })}
              {pick("sector_id", "Setor", c.sectors)}{pick("role_id", "Cargo", c.roles)}
              {field("registration", "Matrícula")}{field("phone", "Celular (WhatsApp)", { inputMode: "tel" })}
            </>}
            {kind === "exam" && c && <>
              <div className="space-y-1"><Label>Tipo do exame</Label>
                <Select value={f.kind || ""} onValueChange={(v) => setF((p) => ({ ...p, kind: v }))}><SelectTrigger aria-label="Tipo do exame"><SelectValue placeholder="Escolha" /></SelectTrigger>
                  <SelectContent>{Object.entries(ASO_KINDS).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent></Select></div>
              {pick("employee_id", "Funcionário (vazio: ainda não cadastrado)", c.employees.filter((e) => e.status !== "dismissed"))}
              {!f.employee_id && <>{field("name", "Nome de quem vai fazer o exame")}{field("cpf", "CPF", { inputMode: "numeric" })}{pick("role_id", "Cargo", c.roles)}{field("phone", "Celular (WhatsApp)", { inputMode: "tel" })}</>}
              {field("preferred_date", "Data desejada", { type: "date" })}
            </>}
          </div>
          <div className="space-y-1"><Label htmlFor="pr-notes">Observações</Label><Textarea id="pr-notes" rows={2} value={f.notes ?? ""} onChange={set("notes")} /></div>
          <Button onClick={send} disabled={busy}>{busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Enviar</Button>
        </CardContent></Card>
      <Card><CardHeader><CardTitle className="text-base">Meus pedidos</CardTitle></CardHeader><CardContent>
        {d.requests.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum pedido ainda.</p> : (
          <Table><TableHeader><TableRow><TableHead>Pedido</TableHead><TableHead>Detalhe</TableHead><TableHead>Enviado</TableHead><TableHead>Situação</TableHead></TableRow></TableHeader>
            <TableBody>{d.requests.map((r) => (
              <TableRow key={r.id}><TableCell>{REQUEST_KINDS[r.kind]}</TableCell><TableCell>{summary(r)}</TableCell><TableCell>{day(r.created_at)}</TableCell>
                <TableCell><Badge variant={REQUEST_STATUS[r.status]?.variant}>{REQUEST_STATUS[r.status]?.label}</Badge>{r.reason && <div className="text-xs text-muted-foreground mt-1">{r.reason}</div>}</TableCell></TableRow>
            ))}</TableBody></Table>
        )}
      </CardContent></Card>
    </div>
  );
}

function ChatTab({ d, api, reload }: { d: PortalData; api: PortalApi; reload: () => Promise<void> }) {
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [d.messages.length]);
  const send = async () => {
    if (!body.trim()) return;
    setBusy(true);
    try { await api.message(body); setBody(""); await reload(); } catch (e) { toast.error(msg(e)); } finally { setBusy(false); }
  };
  return (
    <Card><CardHeader><CardTitle className="text-base flex items-center gap-2"><MessageSquare className="h-4 w-4" />Conversa com a {d.clinic.name}</CardTitle></CardHeader><CardContent className="space-y-3">
      <div className="max-h-[50vh] overflow-y-auto space-y-2 rounded-lg bg-muted/30 p-3">
        {d.messages.length === 0 && <p className="text-sm text-muted-foreground text-center py-6">Nenhuma mensagem ainda.</p>}
        {d.messages.map((m) => {
          const mine = !!Number(m.from_portal);
          return (
            <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[80%] rounded-lg px-3 py-2 text-sm ${mine ? "bg-primary text-primary-foreground" : "bg-background border"}`}>
                <div className="whitespace-pre-wrap break-words">{m.body}</div>
                <div className={`text-[11px] mt-1 ${mine ? "text-primary-foreground/80" : "text-muted-foreground"}`}>{m.author} · {fmtWhenShort(m.created_at)}</div>
              </div>
            </div>
          );
        })}
        <div ref={end} />
      </div>
      <div className="flex gap-2">
        <Textarea rows={2} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Escreva sua mensagem" maxLength={2000} aria-label="Mensagem" />
        <Button onClick={send} disabled={busy || !body.trim()} aria-label="Enviar mensagem">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}</Button>
      </div>
    </CardContent></Card>
  );
}

/** Carrega o portal e devolve [dados, erro, recarregar]. */
export function usePortal(api: PortalApi | null) {
  const [data, setData] = useState<PortalData | null>(null);
  const [error, setError] = useState("");
  const reload = useCallback(async () => {
    if (!api) return;
    try { setData(await api.view()); setError(""); } catch (e) { setError(msg(e)); }
  }, [api]);
  useEffect(() => { reload(); }, [reload]);
  return [data, error, reload] as const;
}
