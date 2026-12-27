/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Segurança do Trabalho › Faturamento: contratos das empresas atendidas (mensalidade, valor por vida e
 * tabela de preços), pré-faturamento do mês (prévia, ajuste e lançamento em Contas a receber com centro
 * de custo) e propostas comerciais mandadas por link no WhatsApp, que viram contrato quando aceitas.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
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
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { fmtDate } from "@/lib/sst";
import { brl } from "@/lib/rtc";
import { PROGRAM_KINDS, type ProgramKind } from "@/lib/sst-programs";
import { toast } from "sonner";
import { Copy, FileSignature, FileText, Loader2, Pencil, Plus, Receipt, RefreshCw, Send, Trash2, X } from "lucide-react";

type Opt = { id: string; name: string };
type Company = Opt & { trade_name: string | null };
type PriceKind = "exam" | "training" | "program" | "other";
type Price = { kind: PriceKind; exam_id?: string | null; course_id?: string | null; program_kind?: string | null; description?: string | null; price: number | string };
type Contract = { id: string; company_id: string; company: string; trade_name: string | null; title: string | null; status: string; monthly_fee: string; price_per_life: string; min_lives: number;
  starts_on: string; ends_on: string | null; billing_day: number; due_days: number; category_id: string | null; cost_center_id: string | null; category_name: string | null; cost_center_name: string | null;
  notes: string | null; prices: Price[] };
type Item = { kind: string; description: string; quantity: number; unit_price: number; total: number; refs?: string[] };
type Bill = { id: string; status: "draft" | "billed"; items: Item[]; total: string; due_date: string | null; receivable_id: string | null;
  nfse?: { status: string | null; numero: string | null; pdf: string | null; mensagem: string | null } | null };
type Row = { contract: { id: string; title: string | null; company: string; trade_name: string | null; status: string }; billing: Bill | null; preview: { items: Item[]; total: number; lives: number; due_date: string } | null };
type Quote = { id: string; number: string; company_id: string | null; company: string | null; prospect_name: string; prospect_document: string | null; contact_name: string | null; phone: string | null; email: string | null;
  lives: number; monthly_fee: string; price_per_life: string; items: Price[]; monthly_total: string; valid_until: string; status: string; viewed_at: string | null; decided_at: string | null; decided_name: string | null;
  reject_reason: string | null; contract_id: string | null; notes: string | null; created_at: string };

async function call<T>(tenant: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.functions.invoke("sst-billing", { body: { ...body, tenant_id: tenant } });
  if (error) throw error;
  return data as T;
}
const msg = (e: unknown) => (e as Error)?.message || "Não foi possível concluir.";
const day = (v: string | null | undefined) => (v ? fmtDate(v.slice(0, 10)) : "");
const num = (v: unknown) => Number(v) || 0;
const KIND_LABEL: Record<string, string> = { fee: "Mensalidade", lives: "Vidas", exam: "Exame", training: "Treinamento", program: "Programa ou laudo", other: "Avulso" };
const PRICE_KINDS: { value: PriceKind; label: string }[] = [
  { value: "exam", label: "Exame" }, { value: "training", label: "Treinamento" }, { value: "program", label: "Programa ou laudo" }, { value: "other", label: "Outro serviço" },
];
const QUOTE_STATUS: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  draft: { label: "Rascunho", variant: "outline" }, sent: { label: "Enviada", variant: "secondary" }, accepted: { label: "Aceita", variant: "default" }, rejected: { label: "Recusada", variant: "destructive" },
};

type Refs = { companies: Company[]; exams: Opt[]; courses: Opt[]; categories: Opt[]; centers: Opt[] };

export default function SstBillingPage() {
  const { effectiveTenantId } = useAuth();
  const tenant = effectiveTenantId ?? "";
  const [denied, setDenied] = useState(false);
  const [refs, setRefs] = useState<Refs>({ companies: [], exams: [], courses: [], categories: [], centers: [] });

  useEffect(() => {
    if (!tenant) return;
    Promise.all([
      db.from("sst_companies").select("id, name, trade_name").eq("tenant_id", tenant).eq("is_active", true).order("name"),
      db.from("sst_exams").select("id, name").eq("tenant_id", tenant).eq("is_active", true).order("name"),
      db.from("sst_courses").select("id, name").eq("tenant_id", tenant).order("name"),
      db.functions.invoke("finance", { body: { tenant_id: tenant, action: "categories" } }),
      db.functions.invoke("finance", { body: { tenant_id: tenant, action: "cost_centers" } }),
    ]).then(([c, e, k, cat, cc]) => setRefs({
      companies: (c.data as Company[]) ?? [], exams: (e.data as Opt[]) ?? [], courses: (k.data as Opt[]) ?? [],
      categories: ((cat.data?.categories ?? []) as (Opt & { kind: string; is_active: boolean })[]).filter((x) => x.kind === "income" && x.is_active),
      centers: ((cc.data?.cost_centers ?? []) as (Opt & { is_active: boolean })[]).filter((x) => x.is_active),
    }));
  }, [tenant]);

  return (
    <AppLayout>
      <div className="p-4 md:p-8 space-y-6 max-w-7xl mx-auto">
        <PageHeader icon={Receipt} title="Faturamento SST" description="Contratos das empresas atendidas, pré-faturamento do mês lançado em Contas a receber e propostas mandadas pelo WhatsApp." />
        {denied ? <Card><CardContent className="py-10 text-center text-muted-foreground">Só administradores e gerentes cuidam do faturamento.</CardContent></Card> : (
          <Tabs defaultValue="billing">
            <TabsList className="flex-wrap h-auto">
              <TabsTrigger value="billing">Pré-faturamento</TabsTrigger>
              <TabsTrigger value="contracts">Contratos</TabsTrigger>
              <TabsTrigger value="quotes">Propostas</TabsTrigger>
            </TabsList>
            <TabsContent value="billing"><BillingTab tenant={tenant} setDenied={setDenied} /></TabsContent>
            <TabsContent value="contracts"><ContractsTab tenant={tenant} refs={refs} setDenied={setDenied} /></TabsContent>
            <TabsContent value="quotes"><QuotesTab tenant={tenant} refs={refs} setDenied={setDenied} /></TabsContent>
          </Tabs>
        )}
      </div>
    </AppLayout>
  );
}

// ------------------------------------------------------------------ pré-faturamento

function BillingTab({ tenant, setDenied }: { tenant: string; setDenied: (v: boolean) => void }) {
  const [period, setPeriod] = useState(() => new Date().toISOString().slice(0, 7));
  const [data, setData] = useState<{ rows: Row[]; totals: { draft: number; billed: number; preview: number } } | null>(null);
  const [busy, setBusy] = useState("");
  const [edit, setEdit] = useState<Bill | null>(null);

  const load = useCallback(() => {
    if (!tenant || !/^\d{4}-\d{2}$/.test(period)) return;
    call<{ rows: Row[]; totals: { draft: number; billed: number; preview: number } }>(tenant, { action: "billings", period })
      .then(setData).catch((e) => { if ((e as { status?: number }).status === 403 || /administradores/.test(msg(e))) setDenied(true); else toast.error(msg(e)); });
  }, [tenant, period, setDenied]);
  useEffect(load, [load]);

  const run = async (key: string, body: Record<string, unknown>, ok: string) => {
    setBusy(key);
    try {
      const r = await call<{ note?: string | null; sent?: boolean }>(tenant, body);
      toast.success(ok);
      if (r?.note) toast.message(r.note);
      load();
    } catch (e) { toast.error(msg(e)); } finally { setBusy(""); }
  };

  const rows = data?.rows ?? [];
  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="pt-6 flex flex-wrap items-end gap-3">
          <div className="space-y-1"><Label>Mês</Label><Input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} className="w-44" /></div>
          <Button onClick={() => run("gen", { action: "generate", period }, "Rascunhos do mês montados.")} disabled={!!busy || !rows.length}>
            {busy === "gen" ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <RefreshCw className="h-4 w-4 mr-2" />}Montar rascunhos
          </Button>
          <div className="ml-auto flex flex-wrap gap-4 text-sm">
            <span>Prévia: <b>{brl(data?.totals.preview ?? 0)}</b></span>
            <span>Rascunhos: <b>{brl(data?.totals.draft ?? 0)}</b></span>
            <span>Lançado: <b>{brl(data?.totals.billed ?? 0)}</b></span>
          </div>
        </CardContent>
      </Card>
      {!data ? <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div> : !rows.length ? (
        <Card><CardContent className="py-10 text-center text-muted-foreground">Nenhum contrato ativo neste mês. Cadastre um na aba Contratos.</CardContent></Card>
      ) : rows.map((r) => {
        const b = r.billing;
        const items = b?.items ?? r.preview?.items ?? [];
        return (
          <Card key={r.contract.id}>
            <CardHeader className="pb-2 flex flex-row items-start justify-between gap-3 space-y-0">
              <div>
                <CardTitle className="text-base">{r.contract.trade_name || r.contract.company}</CardTitle>
                <CardDescription>{r.contract.title || "Contrato"}{r.preview ? ` · ${r.preview.lives} vidas ativas` : ""} · vence {day(b?.due_date ?? r.preview?.due_date)}</CardDescription>
              </div>
              <div className="flex items-center gap-2">
                {!b && <Badge variant="outline">Prévia</Badge>}
                {b?.status === "draft" && <Badge variant="secondary">Rascunho</Badge>}
                {b?.status === "billed" && <Badge>Lançada</Badge>}
                {b?.nfse?.status === "autorizado" && <Badge className="bg-emerald-600 hover:bg-emerald-600">NFS-e {b.nfse.numero ?? ""}</Badge>}
                {b?.nfse && b.nfse.status !== "autorizado" && <Badge variant="outline" className="border-amber-500 text-amber-600" title={b.nfse.mensagem ?? ""}>NFS-e {b.nfse.status?.startsWith("erro") ? "com erro" : "em processamento"}</Badge>}
                <b className="text-lg">{brl(num(b?.total ?? r.preview?.total))}</b>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {items.length ? <ItemsTable items={items} /> : <p className="text-sm text-muted-foreground">Nada a cobrar neste mês.</p>}
              <div className="flex flex-wrap gap-2 justify-end">
                {!b && <Button size="sm" variant="outline" disabled={!!busy} onClick={() => run(r.contract.id, { action: "generate", period, contract_ids: [r.contract.id] }, "Rascunho montado.")}>Montar rascunho</Button>}
                {b?.status === "billed" && b.nfse?.status !== "autorizado" && <Button size="sm" variant="outline" disabled={!!busy} onClick={() => run(b.id, { action: "nfse", id: b.id }, "Nota enviada ao provedor.")}>
                  {busy === b.id ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <FileText className="h-4 w-4 mr-1" />}{b.nfse ? "Tentar a NFS-e de novo" : "Emitir NFS-e"}</Button>}
                {b?.nfse?.pdf && <Button size="sm" variant="outline" asChild><a href={b.nfse.pdf} target="_blank" rel="noreferrer"><FileText className="h-4 w-4 mr-1" />Ver NFS-e</a></Button>}
                {b?.status === "draft" && <>
                  <Button size="sm" variant="ghost" onClick={() => run(b.id, { action: "billing_cancel", id: b.id }, "Rascunho descartado.")} disabled={!!busy}><X className="h-4 w-4 mr-1" />Descartar</Button>
                  <Button size="sm" variant="outline" onClick={() => setEdit(b)}><Pencil className="h-4 w-4 mr-1" />Ajustar</Button>
                  <Button size="sm" variant="outline" disabled={!!busy} onClick={() => run(b.id, { action: "bill", id: b.id }, "Lançada em Contas a receber.")}>Lançar</Button>
                  <Button size="sm" disabled={!!busy} onClick={() => run(b.id, { action: "bill", id: b.id, send: true }, "Lançada em Contas a receber.")}>
                    {busy === b.id ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Send className="h-4 w-4 mr-1" />}Lançar e avisar no WhatsApp
                  </Button>
                </>}
              </div>
            </CardContent>
          </Card>
        );
      })}
      {edit && <BillDialog tenant={tenant} bill={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} />}
    </div>
  );
}

function ItemsTable({ items }: { items: Item[] }) {
  return (
    <Table>
      <TableHeader><TableRow><TableHead>Item</TableHead><TableHead className="w-24 text-right">Qtd.</TableHead><TableHead className="w-32 text-right">Unitário</TableHead><TableHead className="w-32 text-right">Total</TableHead></TableRow></TableHeader>
      <TableBody>
        {items.map((i, n) => (
          <TableRow key={n}>
            <TableCell><span className="text-xs text-muted-foreground mr-2">{KIND_LABEL[i.kind] ?? i.kind}</span>{i.description}</TableCell>
            <TableCell className="text-right">{i.quantity}</TableCell>
            <TableCell className="text-right">{brl(i.unit_price)}</TableCell>
            <TableCell className="text-right">{brl(i.total)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function BillDialog({ tenant, bill, onClose, onSaved }: { tenant: string; bill: Bill; onClose: () => void; onSaved: () => void }) {
  const [items, setItems] = useState<Item[]>(bill.items);
  const [due, setDue] = useState(bill.due_date ?? "");
  const [saving, setSaving] = useState(false);
  const set = (n: number, patch: Partial<Item>) => setItems((cur) => cur.map((i, k) => (k === n ? { ...i, ...patch } : i)));
  const total = items.reduce((s, i) => s + num(i.quantity) * num(i.unit_price), 0);
  const save = async () => {
    setSaving(true);
    try { await call(tenant, { action: "billing_save", id: bill.id, items, due_date: due || null }); toast.success("Fatura ajustada."); onSaved(); } catch (e) { toast.error(msg(e)); } finally { setSaving(false); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>Ajustar fatura</DialogTitle><DialogDescription>Mude quantidades e valores, tire linhas ou ponha um serviço avulso. Linhas avulsas ficam mesmo se o rascunho for montado de novo.</DialogDescription></DialogHeader>
        <div className="space-y-2 max-h-[55vh] overflow-y-auto">
          {items.map((i, n) => (
            <div key={n} className="grid grid-cols-[1fr_80px_110px_auto] gap-2 items-center">
              <Input value={i.description} onChange={(e) => set(n, { description: e.target.value })} aria-label="Descrição" />
              <Input type="number" min={0} step="1" value={i.quantity} onChange={(e) => set(n, { quantity: num(e.target.value) })} aria-label="Quantidade" />
              <Input type="number" min={0} step="0.01" value={i.unit_price} onChange={(e) => set(n, { unit_price: num(e.target.value) })} aria-label="Valor unitário" />
              <Button size="icon" variant="ghost" onClick={() => setItems((cur) => cur.filter((_, k) => k !== n))} aria-label="Tirar linha"><Trash2 className="h-4 w-4" /></Button>
            </div>
          ))}
          <Button size="sm" variant="outline" onClick={() => setItems((cur) => [...cur, { kind: "other", description: "", quantity: 1, unit_price: 0, total: 0 }])}><Plus className="h-4 w-4 mr-1" />Serviço avulso</Button>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1"><Label>Vencimento</Label><Input type="date" value={due} onChange={(e) => setDue(e.target.value)} className="w-44" /></div>
          <span className="ml-auto text-sm">Total: <b>{brl(total)}</b></span>
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Fechar</Button><Button onClick={save} disabled={saving}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Salvar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ------------------------------------------------------------------ tabela de preços (contrato e proposta)

function PricesEditor({ prices, setPrices, refs }: { prices: Price[]; setPrices: (p: Price[]) => void; refs: Refs }) {
  const set = (n: number, patch: Partial<Price>) => setPrices(prices.map((p, k) => (k === n ? { ...p, ...patch } : p)));
  return (
    <div className="space-y-2">
      {prices.map((p, n) => (
        <div key={n} className="grid grid-cols-[180px_1fr_110px_auto] gap-2 items-center">
          <Select value={p.kind} onValueChange={(v) => set(n, { kind: v as PriceKind, exam_id: null, course_id: null, program_kind: null, description: "" })}>
            <SelectTrigger aria-label="Tipo"><SelectValue /></SelectTrigger>
            <SelectContent>{PRICE_KINDS.map((k) => <SelectItem key={k.value} value={k.value}>{k.label}</SelectItem>)}</SelectContent>
          </Select>
          {p.kind === "exam" ? (
            <Select value={p.exam_id ?? ""} onValueChange={(v) => set(n, { exam_id: v })}>
              <SelectTrigger aria-label="Exame"><SelectValue placeholder="Escolha o exame" /></SelectTrigger>
              <SelectContent>{refs.exams.map((e) => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}</SelectContent>
            </Select>
          ) : p.kind === "training" ? (
            <Select value={p.course_id ?? ""} onValueChange={(v) => set(n, { course_id: v })}>
              <SelectTrigger aria-label="Curso"><SelectValue placeholder="Escolha o curso" /></SelectTrigger>
              <SelectContent>{refs.courses.map((e) => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}</SelectContent>
            </Select>
          ) : p.kind === "program" ? (
            <Select value={p.program_kind ?? ""} onValueChange={(v) => set(n, { program_kind: v, description: PROGRAM_KINDS[v as ProgramKind]?.label })}>
              <SelectTrigger aria-label="Programa ou laudo"><SelectValue placeholder="Escolha o documento" /></SelectTrigger>
              <SelectContent>{Object.entries(PROGRAM_KINDS).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}</SelectContent>
            </Select>
          ) : <Input value={p.description ?? ""} placeholder="Ex.: Visita técnica" onChange={(e) => set(n, { description: e.target.value })} aria-label="Serviço" />}
          <Input type="number" min={0} step="0.01" value={p.price} onChange={(e) => set(n, { price: e.target.value })} aria-label="Preço" />
          <Button size="icon" variant="ghost" onClick={() => setPrices(prices.filter((_, k) => k !== n))} aria-label="Tirar preço"><Trash2 className="h-4 w-4" /></Button>
        </div>
      ))}
      <Button size="sm" variant="outline" onClick={() => setPrices([...prices, { kind: "exam", price: "" }])}><Plus className="h-4 w-4 mr-1" />Preço</Button>
    </div>
  );
}

const priceLabel = (p: Price, refs: Refs) =>
  p.description || (p.kind === "exam" ? refs.exams.find((e) => e.id === p.exam_id)?.name : p.kind === "training" ? refs.courses.find((e) => e.id === p.course_id)?.name : p.program_kind?.toUpperCase()) || "";

// ------------------------------------------------------------------ contratos

const blankContract = () => ({ id: "", company_id: "", title: "", status: "active", monthly_fee: "", price_per_life: "", min_lives: "0", starts_on: new Date().toISOString().slice(0, 10), ends_on: "",
  billing_day: "5", due_days: "10", category_id: "", cost_center_id: "", notes: "", prices: [] as Price[] });

function ContractsTab({ tenant, refs, setDenied }: { tenant: string; refs: Refs; setDenied: (v: boolean) => void }) {
  const [list, setList] = useState<Contract[] | null>(null);
  const [form, setForm] = useState<ReturnType<typeof blankContract> | null>(null);
  const [saving, setSaving] = useState(false);
  const load = useCallback(() => {
    if (!tenant) return;
    call<{ contracts: Contract[] }>(tenant, { action: "contracts" }).then((r) => setList(r.contracts))
      .catch((e) => { if (/administradores/.test(msg(e))) setDenied(true); else toast.error(msg(e)); });
  }, [tenant, setDenied]);
  useEffect(load, [load]);

  const open = (k?: Contract) => setForm(k ? {
    id: k.id, company_id: k.company_id, title: k.title ?? "", status: k.status, monthly_fee: String(num(k.monthly_fee)), price_per_life: String(num(k.price_per_life)), min_lives: String(k.min_lives),
    starts_on: k.starts_on, ends_on: k.ends_on ?? "", billing_day: String(k.billing_day), due_days: String(k.due_days), category_id: k.category_id ?? "", cost_center_id: k.cost_center_id ?? "",
    notes: k.notes ?? "", prices: k.prices.map((p) => ({ ...p, price: num(p.price) })),
  } : blankContract());
  const f = form;
  const up = (patch: Partial<ReturnType<typeof blankContract>>) => setForm((cur) => (cur ? { ...cur, ...patch } : cur));
  const save = async () => {
    if (!f) return;
    setSaving(true);
    try {
      await call(tenant, { action: "contract_save", ...f, id: f.id || undefined, ends_on: f.ends_on || null, category_id: f.category_id || null, cost_center_id: f.cost_center_id || null });
      toast.success("Contrato salvo."); setForm(null); load();
    } catch (e) { toast.error(msg(e)); } finally { setSaving(false); }
  };
  const remove = async (k: Contract) => {
    try { const r = await call<{ result: string }>(tenant, { action: "contract_delete", id: k.id }); toast.success(r.result === "ended" ? "Contrato encerrado (já tinha faturas)." : "Contrato excluído."); load(); } catch (e) { toast.error(msg(e)); }
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-end"><Button onClick={() => open()} disabled={!refs.companies.length}><Plus className="h-4 w-4 mr-2" />Novo contrato</Button></div>
      {!list ? <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div> : !list.length ? (
        <Card><CardContent className="py-10 text-center text-muted-foreground">Nenhum contrato. Crie um aqui ou aceite uma proposta para começar a faturar.</CardContent></Card>
      ) : (
        <Card><CardContent className="pt-6">
          <Table>
            <TableHeader><TableRow><TableHead>Empresa</TableHead><TableHead>Valores</TableHead><TableHead>Vigência</TableHead><TableHead>Financeiro</TableHead><TableHead className="w-24" /></TableRow></TableHeader>
            <TableBody>
              {list.map((k) => (
                <TableRow key={k.id}>
                  <TableCell><b>{k.trade_name || k.company}</b><div className="text-xs text-muted-foreground">{k.title}</div>
                    {k.status !== "active" && <Badge variant="outline" className="mt-1">{k.status === "ended" ? "Encerrado" : "Suspenso"}</Badge>}</TableCell>
                  <TableCell className="text-sm">{brl(num(k.monthly_fee))} + {brl(num(k.price_per_life))}/vida{k.min_lives ? ` (mín. ${k.min_lives})` : ""}
                    <div className="text-xs text-muted-foreground">{k.prices.length} preço(s) na tabela</div></TableCell>
                  <TableCell className="text-sm">{day(k.starts_on)}{k.ends_on ? ` a ${day(k.ends_on)}` : ""}<div className="text-xs text-muted-foreground">Fatura dia {k.billing_day}, vence em {k.due_days} dias</div></TableCell>
                  <TableCell className="text-sm">{k.category_name ?? "Sem categoria"}{k.cost_center_name && <div><Badge variant="secondary">{k.cost_center_name}</Badge></div>}</TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    <Button size="icon" variant="ghost" onClick={() => open(k)} aria-label="Editar"><Pencil className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" onClick={() => remove(k)} aria-label="Excluir"><Trash2 className="h-4 w-4" /></Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent></Card>
      )}
      {f && (
        <Dialog open onOpenChange={(o) => !o && setForm(null)}>
          <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
            <DialogHeader><DialogTitle>{f.id ? "Editar contrato" : "Novo contrato"}</DialogTitle><DialogDescription>A fatura do mês soma a mensalidade, as vidas ativas e o que estiver na tabela de preços.</DialogDescription></DialogHeader>
            <div className="grid sm:grid-cols-2 gap-3">
              <div className="space-y-1"><Label>Empresa</Label>
                <Select value={f.company_id} onValueChange={(v) => up({ company_id: v })} disabled={!!f.id}>
                  <SelectTrigger><SelectValue placeholder="Escolha" /></SelectTrigger>
                  <SelectContent>{refs.companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.trade_name || c.name}</SelectItem>)}</SelectContent>
                </Select></div>
              <div className="space-y-1"><Label>Nome do contrato</Label><Input value={f.title} onChange={(e) => up({ title: e.target.value })} placeholder="Ex.: Contrato 2027" /></div>
              <div className="space-y-1"><Label>Mensalidade (R$)</Label><Input type="number" min={0} step="0.01" value={f.monthly_fee} onChange={(e) => up({ monthly_fee: e.target.value })} /></div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1"><Label>Valor por vida (R$)</Label><Input type="number" min={0} step="0.01" value={f.price_per_life} onChange={(e) => up({ price_per_life: e.target.value })} /></div>
                <div className="space-y-1"><Label>Mínimo de vidas</Label><Input type="number" min={0} value={f.min_lives} onChange={(e) => up({ min_lives: e.target.value })} /></div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1"><Label>Início</Label><Input type="date" value={f.starts_on} onChange={(e) => up({ starts_on: e.target.value })} /></div>
                <div className="space-y-1"><Label>Fim (opcional)</Label><Input type="date" value={f.ends_on} onChange={(e) => up({ ends_on: e.target.value })} /></div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-1"><Label>Dia da fatura</Label><Input type="number" min={1} max={28} value={f.billing_day} onChange={(e) => up({ billing_day: e.target.value })} /></div>
                <div className="space-y-1"><Label>Vence em (dias)</Label><Input type="number" min={0} max={90} value={f.due_days} onChange={(e) => up({ due_days: e.target.value })} /></div>
                <div className="space-y-1"><Label>Situação</Label>
                  <Select value={f.status} onValueChange={(v) => up({ status: v })}><SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="active">Ativo</SelectItem><SelectItem value="suspended">Suspenso</SelectItem><SelectItem value="ended">Encerrado</SelectItem></SelectContent>
                  </Select></div>
              </div>
              <div className="space-y-1"><Label>Categoria em Contas a receber</Label>
                <Select value={f.category_id || "none"} onValueChange={(v) => up({ category_id: v === "none" ? "" : v })}><SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="none">Sem categoria</SelectItem>{refs.categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
                </Select></div>
              <div className="space-y-1"><Label>Centro de custo</Label>
                <Select value={f.cost_center_id || "none"} onValueChange={(v) => up({ cost_center_id: v === "none" ? "" : v })}><SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="none">Nenhum</SelectItem>{refs.centers.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
                </Select>
                {!refs.centers.length && <p className="text-xs text-muted-foreground">Crie centros de custo em Financeiro › Categorias.</p>}</div>
            </div>
            <div className="space-y-2"><Label>Tabela de preços</Label><PricesEditor prices={f.prices} setPrices={(p) => up({ prices: p })} refs={refs} /></div>
            <div className="space-y-1"><Label>Observações</Label><Textarea value={f.notes} onChange={(e) => up({ notes: e.target.value })} rows={2} /></div>
            <DialogFooter><Button variant="outline" onClick={() => setForm(null)}>Fechar</Button><Button onClick={save} disabled={saving || !f.company_id}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Salvar</Button></DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ propostas

const blankQuote = () => ({ id: "", company_id: "", prospect_name: "", prospect_document: "", contact_name: "", phone: "", email: "", lives: "0", monthly_fee: "", price_per_life: "",
  valid_until: new Date(Date.now() + 15 * 864e5).toISOString().slice(0, 10), notes: "", items: [] as Price[] });

function QuotesTab({ tenant, refs, setDenied }: { tenant: string; refs: Refs; setDenied: (v: boolean) => void }) {
  const [list, setList] = useState<Quote[] | null>(null);
  const [form, setForm] = useState<ReturnType<typeof blankQuote> | null>(null);
  const [saving, setSaving] = useState(false);
  const [link, setLink] = useState<{ url: string; quote: Quote } | null>(null);
  const load = useCallback(() => {
    if (!tenant) return;
    call<{ quotes: Quote[] }>(tenant, { action: "quotes" }).then((r) => setList(r.quotes))
      .catch((e) => { if (/administradores/.test(msg(e))) setDenied(true); else toast.error(msg(e)); });
  }, [tenant, setDenied]);
  useEffect(load, [load]);

  const f = form;
  const up = (patch: Partial<ReturnType<typeof blankQuote>>) => setForm((cur) => (cur ? { ...cur, ...patch } : cur));
  const monthly = f ? num(f.monthly_fee) + num(f.price_per_life) * num(f.lives) : 0;
  const open = (q?: Quote) => setForm(q ? {
    id: q.id, company_id: q.company_id ?? "", prospect_name: q.prospect_name, prospect_document: q.prospect_document ?? "", contact_name: q.contact_name ?? "", phone: q.phone ?? "", email: q.email ?? "",
    lives: String(q.lives), monthly_fee: String(num(q.monthly_fee)), price_per_life: String(num(q.price_per_life)), valid_until: q.valid_until, notes: q.notes ?? "", items: q.items.map((p) => ({ ...p, price: num(p.price) })),
  } : blankQuote());
  const pickCompany = (id: string) => {
    const c = refs.companies.find((x) => x.id === id);
    up({ company_id: id === "none" ? "" : id, prospect_name: c ? c.trade_name || c.name : f?.prospect_name ?? "" });
  };
  const save = async (andSend: boolean) => {
    if (!f) return;
    setSaving(true);
    try {
      const r = await call<{ quote: Quote }>(tenant, { action: "quote_save", ...f, id: f.id || undefined, company_id: f.company_id || null });
      setForm(null); load();
      if (andSend) await send(r.quote);
      else toast.success("Proposta salva.");
    } catch (e) { toast.error(msg(e)); } finally { setSaving(false); }
  };
  const send = async (q: Quote, wa = false) => {
    try {
      const r = await call<{ url: string; sent: boolean; note: string | null }>(tenant, { action: "quote_send", id: q.id, whatsapp: wa });
      if (wa) { if (r.sent) toast.success("Proposta enviada pelo WhatsApp."); else toast.message(r.note || "Não deu para mandar pelo WhatsApp: copie o link."); }
      setLink({ url: r.url, quote: q }); load();
    } catch (e) { toast.error(msg(e)); }
  };
  const remove = async (q: Quote) => {
    try { await call(tenant, { action: "quote_delete", id: q.id }); toast.success("Proposta excluída."); load(); } catch (e) { toast.error(msg(e)); }
  };

  const counts = useMemo(() => (list ?? []).reduce<Record<string, number>>((a, q) => ({ ...a, [q.status]: (a[q.status] ?? 0) + 1 }), {}), [list]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {Object.entries(QUOTE_STATUS).map(([k, v]) => <Badge key={k} variant={v.variant}>{v.label}: {counts[k] ?? 0}</Badge>)}
        <Button className="ml-auto" onClick={() => open()}><Plus className="h-4 w-4 mr-2" />Nova proposta</Button>
      </div>
      {!list ? <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div> : !list.length ? (
        <Card><CardContent className="py-10 text-center text-muted-foreground">Nenhuma proposta. Monte uma e mande o link pelo WhatsApp: quando a empresa aceitar, o contrato é criado sozinho.</CardContent></Card>
      ) : (
        <Card><CardContent className="pt-6">
          <Table>
            <TableHeader><TableRow><TableHead>Nº</TableHead><TableHead>Empresa</TableHead><TableHead>Mensal</TableHead><TableHead>Situação</TableHead><TableHead className="w-32" /></TableRow></TableHeader>
            <TableBody>
              {list.map((q) => {
                const st = q.status === "sent" && q.valid_until < new Date().toISOString().slice(0, 10) ? { label: "Vencida", variant: "outline" as const } : QUOTE_STATUS[q.status];
                const open_ = ["draft", "sent"].includes(q.status);
                return (
                  <TableRow key={q.id}>
                    <TableCell className="font-mono text-xs">{q.number}</TableCell>
                    <TableCell><b>{q.prospect_name}</b><div className="text-xs text-muted-foreground">{q.contact_name}{q.lives ? ` · ${q.lives} vidas` : ""}</div></TableCell>
                    <TableCell>{brl(num(q.monthly_total))}<div className="text-xs text-muted-foreground">válida até {day(q.valid_until)}</div></TableCell>
                    <TableCell><Badge variant={st.variant}>{st.label}</Badge>
                      <div className="text-xs text-muted-foreground">
                        {q.decided_at ? `${q.decided_name} em ${day(q.decided_at)}` : q.viewed_at ? `Aberta em ${day(q.viewed_at)}` : q.status === "sent" ? "Ainda não aberta" : ""}
                        {q.reject_reason && <div>Motivo: {q.reject_reason}</div>}
                      </div></TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      {open_ && <>
                        <Button size="icon" variant="ghost" onClick={() => send(q, true)} aria-label="Mandar pelo WhatsApp" title="Mandar pelo WhatsApp"><Send className="h-4 w-4" /></Button>
                        <Button size="icon" variant="ghost" onClick={() => send(q)} aria-label="Gerar link" title="Gerar link"><Copy className="h-4 w-4" /></Button>
                        <Button size="icon" variant="ghost" onClick={() => open(q)} aria-label="Editar"><Pencil className="h-4 w-4" /></Button>
                        <Button size="icon" variant="ghost" onClick={() => remove(q)} aria-label="Excluir"><Trash2 className="h-4 w-4" /></Button>
                      </>}
                      {q.status === "accepted" && <Badge variant="secondary"><FileSignature className="h-3 w-3 mr-1" />Contrato criado</Badge>}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent></Card>
      )}
      {f && (
        <Dialog open onOpenChange={(o) => !o && setForm(null)}>
          <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
            <DialogHeader><DialogTitle>{f.id ? "Editar proposta" : "Nova proposta"}</DialogTitle><DialogDescription>Pode ser para uma empresa já atendida ou para um cliente novo. Aceita, ela vira contrato com estes valores.</DialogDescription></DialogHeader>
            <div className="grid sm:grid-cols-2 gap-3">
              <div className="space-y-1"><Label>Empresa já cadastrada</Label>
                <Select value={f.company_id || "none"} onValueChange={pickCompany}><SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="none">Cliente novo</SelectItem>{refs.companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.trade_name || c.name}</SelectItem>)}</SelectContent>
                </Select></div>
              <div className="space-y-1"><Label>Nome da empresa</Label><Input value={f.prospect_name} onChange={(e) => up({ prospect_name: e.target.value })} /></div>
              {!f.company_id && <div className="space-y-1"><Label>CNPJ ou CPF</Label><Input value={f.prospect_document} onChange={(e) => up({ prospect_document: e.target.value })} /></div>}
              <div className="space-y-1"><Label>Contato</Label><Input value={f.contact_name} onChange={(e) => up({ contact_name: e.target.value })} /></div>
              <div className="space-y-1"><Label>WhatsApp</Label><Input value={f.phone} onChange={(e) => up({ phone: e.target.value })} placeholder="DDD + número" /></div>
              <div className="space-y-1"><Label>E-mail</Label><Input type="email" value={f.email} onChange={(e) => up({ email: e.target.value })} /></div>
              <div className="grid grid-cols-3 gap-2 sm:col-span-2">
                <div className="space-y-1"><Label>Vidas</Label><Input type="number" min={0} value={f.lives} onChange={(e) => up({ lives: e.target.value })} /></div>
                <div className="space-y-1"><Label>Mensalidade (R$)</Label><Input type="number" min={0} step="0.01" value={f.monthly_fee} onChange={(e) => up({ monthly_fee: e.target.value })} /></div>
                <div className="space-y-1"><Label>Valor por vida (R$)</Label><Input type="number" min={0} step="0.01" value={f.price_per_life} onChange={(e) => up({ price_per_life: e.target.value })} /></div>
              </div>
              <div className="space-y-1"><Label>Válida até</Label><Input type="date" value={f.valid_until} onChange={(e) => up({ valid_until: e.target.value })} /></div>
              <div className="flex items-end text-sm">Mensal estimado: <b className="ml-1">{brl(monthly)}</b></div>
            </div>
            <div className="space-y-2"><Label>Serviços cobrados à parte</Label><PricesEditor prices={f.items} setPrices={(p) => up({ items: p })} refs={refs} /></div>
            <div className="space-y-1"><Label>Observações para o cliente</Label><Textarea value={f.notes} onChange={(e) => up({ notes: e.target.value })} rows={3} /></div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setForm(null)}>Fechar</Button>
              <Button variant="outline" onClick={() => save(false)} disabled={saving || !f.prospect_name}>Salvar rascunho</Button>
              <Button onClick={() => save(true)} disabled={saving || !f.prospect_name}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Salvar e gerar link</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      {link && (
        <Dialog open onOpenChange={(o) => !o && setLink(null)}>
          <DialogContent>
            <DialogHeader><DialogTitle>Link da proposta {link.quote.number}</DialogTitle><DialogDescription>O cliente vê os valores e aceita ou recusa por este link. Um link novo desativa o anterior.</DialogDescription></DialogHeader>
            <div className="flex gap-2"><Input readOnly value={link.url} onFocus={(e) => e.target.select()} />
              <Button variant="outline" onClick={() => navigator.clipboard.writeText(link.url).then(() => toast.success("Copiado."))}><Copy className="h-4 w-4" /></Button></div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setLink(null)}>Fechar</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
