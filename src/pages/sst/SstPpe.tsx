/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Segurança do Trabalho › EPI e EPC: catálogo de EPI com o CA e a validade (atualizada pela base
 * pública), entrega com assinatura na tela e selfie, baixa no Estoque, devolução, troca periódica,
 * ficha de EPI, etiquetas com QR Code e manutenção de EPC com tarefa.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { format } from "date-fns";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
  DELIVERY_REASONS, PPE_CATEGORIES, RETURN_REASONS, caState, changeDue, parseCaepi, printFicha, printLabels,
  type DeliveryReason, type PpeCategory, type ReturnReason, type SstEpc, type SstPpe, type SstPpeDelivery,
} from "@/lib/sst-ppe";
import { toast } from "sonner";
import { Camera, FileText, HardHat, Loader2, Pencil, Plus, QrCode, RefreshCw, RotateCcw, Signature, Trash2, Upload, Wrench } from "lucide-react";

type Emp = { id: string; name: string; company_id: string; status: string; cpf: string | null; registration: string | null };
type Company = { id: string; name: string; trade_name: string | null };
type Product = { id: string; name: string; stock_quantity: number | null; stock_min: number | null };
type DeliveryForm = { company_id?: string; employees: string[]; ppe_id?: string; quantity: string; reason: DeliveryReason; when: string; notes?: string };
type ReturnForm = { d: SstPpeDelivery; when: string; reason: ReturnReason; toStock: boolean };

const nowLocal = () => format(new Date(), "yyyy-MM-dd'T'HH:mm");
const caBadge = (p: SstPpe) => {
  const s = caState(p);
  if (s === "expired") return <Badge variant="destructive">CA vencido</Badge>;
  if (s === "soon") return <Badge className="bg-amber-500 hover:bg-amber-500">Vence em breve</Badge>;
  if (s === "ok") return <Badge variant="secondary">Válido</Badge>;
  return <Badge variant="outline">Sem validade</Badge>;
};

/** O arquivo da base de CA costuma vir em Windows-1252; se não for UTF-8 válido, lê nessa codificação. */
async function readText(file: File) {
  const buf = await file.arrayBuffer();
  try { return new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch { return new TextDecoder("windows-1252").decode(buf); }
}

export default function SstPpePage() {
  const { effectiveTenantId } = useAuth();
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState("painel");
  const [ppe, setPpe] = useState<SstPpe[]>([]);
  const [deliveries, setDeliveries] = useState<SstPpeDelivery[]>([]);
  const [epcs, setEpcs] = useState<SstEpc[]>([]);
  const [emps, setEmps] = useState<Emp[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [ppeForm, setPpeForm] = useState<Partial<SstPpe> | null>(null);
  const [batch, setBatch] = useState<string | null>(null);
  const [delivery, setDelivery] = useState<DeliveryForm | null>(null);
  const [sign, setSign] = useState<SstPpeDelivery | null>(null);
  const [selfie, setSelfie] = useState<File | null>(null);
  const [ret, setRet] = useState<ReturnForm | null>(null);
  const [epcForm, setEpcForm] = useState<Partial<SstEpc> | null>(null);
  const [filterCompany, setFilterCompany] = useState("all");
  const [search, setSearch] = useState("");
  const pad = useRef<SignaturePadHandle>(null);
  const caFile = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    if (!effectiveTenantId) return;
    const [p, d, e, c, x, pr] = await Promise.all([
      db.from("sst_ppe").select("*").eq("tenant_id", effectiveTenantId).order("name"),
      db.from("sst_ppe_deliveries").select("*").eq("tenant_id", effectiveTenantId).order("delivered_at", { ascending: false }),
      db.from("sst_employees").select("id, name, company_id, status, cpf, registration").eq("tenant_id", effectiveTenantId).order("name"),
      db.from("sst_companies").select("id, name, trade_name").eq("tenant_id", effectiveTenantId).order("name"),
      db.from("sst_epcs").select("*").eq("tenant_id", effectiveTenantId).order("name"),
      db.from("products").select("id, name, stock_quantity, stock_min").eq("tenant_id", effectiveTenantId).order("name"),
    ]);
    if (p.error) toast.error(p.error.message);
    setPpe((p.data as SstPpe[]) || []);
    setDeliveries((d.data as SstPpeDelivery[]) || []);
    setEmps((e.data as Emp[]) || []);
    setCompanies((c.data as Company[]) || []);
    setEpcs((x.data as SstEpc[]) || []);
    setProducts((pr.data as Product[]) || []);
    setLoading(false);
  }, [effectiveTenantId]);
  useEffect(() => { load(); }, [load]);

  // QR Code da etiqueta: /sst/epi?entregar=<EPI> abre a entrega já com o EPI escolhido
  useEffect(() => {
    const id = params.get("entregar");
    if (!id || loading) return;
    setTab("entregas");
    setDelivery({ employees: [], ppe_id: id, quantity: "1", reason: "entrega", when: nowLocal() });
    params.delete("entregar");
    setParams(params, { replace: true });
  }, [params, loading, setParams]);

  const today = todayIso();
  const emp = (id: string) => emps.find((x) => x.id === id);
  const ppeOf = (id: string) => ppe.find((x) => x.id === id);
  const product = (id: string | null) => (id ? products.find((x) => x.id === id) : undefined);
  const companyName = (id: string) => { const c = companies.find((x) => x.id === id); return c?.trade_name || c?.name || ""; };

  const caExpired = ppe.filter((p) => p.active && caState(p, today) === "expired");
  const caSoon = ppe.filter((p) => p.active && caState(p, today) === "soon");
  const changes = deliveries.filter((d) => changeDue(d, today));
  const lowStock = ppe.filter((p) => { const pr = product(p.product_id); return p.active && pr && pr.stock_min != null && Number(pr.stock_quantity ?? 0) <= Number(pr.stock_min); });
  const epcLate = epcs.filter((x) => x.active && x.next_due_on && x.next_due_on.slice(0, 10) <= today);
  const unsigned = deliveries.filter((d) => !d.signed_at && !d.returned_at);

  const shown = useMemo(() => deliveries.filter((d) => (filterCompany === "all" || d.company_id === filterCompany)
    && (!search || (emp(d.employee_id)?.name ?? "").toLowerCase().includes(search.toLowerCase()) || (ppeOf(d.ppe_id)?.name ?? "").toLowerCase().includes(search.toLowerCase()))),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [deliveries, filterCompany, search, emps, ppe]);

  const brand = async () => {
    const { data } = await db.from("tenants").select("name, logo_url").eq("id", effectiveTenantId).maybeSingle();
    return { name: (data as any)?.name ?? "", logo_url: (data as any)?.logo_url ?? null };
  };

  const savePpe = async () => {
    const f = ppeForm;
    if (!f?.name?.trim()) { toast.error("Informe o nome do EPI."); return; }
    setSaving(true);
    const values = {
      name: f.name.trim(), category: f.category || null, ca_number: f.ca_number || null, ca_expires_on: f.ca_expires_on || null, manufacturer: f.manufacturer || null,
      product_id: f.product_id || null, replace_days: f.replace_days ? Number(f.replace_days) : null, shared: !!f.shared, active: f.active ?? true, notes: f.notes || null,
    };
    const { error } = f.id ? await db.from("sst_ppe").update(values).eq("id", f.id) : await db.from("sst_ppe").insert({ ...values, tenant_id: effectiveTenantId });
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success("EPI salvo.");
    setPpeForm(null);
    load();
  };

  // Cadastro em lote: uma linha por EPI, "Nome; CA; validade do CA; troca em dias"
  const saveBatch = async () => {
    const rows = (batch ?? "").split(/\r?\n/).map((l) => l.split(/[;\t]/).map((c) => c.trim())).filter((c) => c[0]);
    if (!rows.length) { toast.error("Cole ao menos uma linha."); return; }
    setSaving(true);
    const toIso = (v?: string) => { const m = v?.match(/^(\d{2})\/(\d{2})\/(\d{4})$/); return m ? `${m[3]}-${m[2]}-${m[1]}` : /^\d{4}-\d{2}-\d{2}$/.test(v ?? "") ? v! : null; };
    const values = rows.map(([name, ca, exp, days]) => ({ tenant_id: effectiveTenantId, name, ca_number: ca || null, ca_expires_on: toIso(exp), replace_days: Number(days) > 0 ? Number(days) : null }));
    const { error } = await db.from("sst_ppe").insert(values);
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success(`${values.length} EPI(s) cadastrado(s).`);
    setBatch(null);
    load();
  };

  const importCa = async (file: File | undefined) => {
    if (!file) return;
    const wanted = new Set(ppe.map((p) => p.ca_number).filter(Boolean) as string[]);
    if (!wanted.size) { toast.error("Nenhum EPI com número de CA cadastrado."); return; }
    setSaving(true);
    const found = parseCaepi(await readText(file), wanted);
    let n = 0;
    for (const p of ppe) {
      const info = p.ca_number ? found.get(p.ca_number) : undefined;
      if (!info) continue;
      const { error } = await db.from("sst_ppe").update({
        ca_expires_on: info.expires, ca_status: info.status, ca_checked_at: new Date().toISOString(), ...(p.manufacturer ? {} : { manufacturer: info.manufacturer }),
      }).eq("id", p.id);
      if (!error) n++;
    }
    setSaving(false);
    if (caFile.current) caFile.current.value = "";
    toast.success(n ? `${n} EPI(s) atualizado(s) pela base de CA.` : "Nenhum CA do catálogo foi encontrado no arquivo.");
    load();
  };

  const labels = async (items: SstPpe[]) => {
    const w = window.open("", "_blank", "width=900,height=1000");
    if (!w) { toast.error("Libere as janelas pop-up para imprimir."); return; }
    const b = await brand();
    w.document.open();
    await printLabels(w, items, window.location.origin, b);
  };

  const saveDelivery = async () => {
    const f = delivery;
    if (!f?.company_id || !f.ppe_id || !f.employees.length) { toast.error("Escolha a empresa, o EPI e ao menos um funcionário."); return; }
    const qty = Number(f.quantity);
    if (!(qty >= 1)) { toast.error("Informe a quantidade."); return; }
    setSaving(true);
    const created: SstPpeDelivery[] = [];
    for (const employee_id of f.employees) {
      const { data, error } = await db.from("sst_ppe_deliveries").insert({
        tenant_id: effectiveTenantId, company_id: f.company_id, employee_id, ppe_id: f.ppe_id, quantity: qty, reason: f.reason,
        delivered_at: new Date(f.when).toISOString(), notes: f.notes || null,
      }).select("*").single();
      if (error) { setSaving(false); toast.error(`${emp(employee_id)?.name}: ${error.message}`); load(); return; }
      created.push(data as SstPpeDelivery);
    }
    setSaving(false);
    setDelivery(null);
    toast.success(created.length > 1 ? `${created.length} entregas registradas. Colha as assinaturas na lista.` : "Entrega registrada. Colha a assinatura.");
    await load();
    if (created.length === 1) openSign(created[0]);
  };

  const openSign = (d: SstPpeDelivery) => { setSelfie(null); setSign(d); };

  const upload = async (blob: Blob, ext: string, type: string) => {
    const path = `${effectiveTenantId}/epi/${crypto.randomUUID()}.${ext}`;
    const { error } = await db.storage.from("sst-docs").upload(path, blob, { contentType: type });
    if (error) throw new Error(error.message);
    return `/files/sst-docs/${path}`;
  };

  const position = () => new Promise<string | null>((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition((p) => resolve(`${p.coords.latitude.toFixed(5)},${p.coords.longitude.toFixed(5)}`), () => resolve(null), { timeout: 6000, maximumAge: 60000 });
  });

  const saveSign = async () => {
    if (!sign) return;
    if (!pad.current || pad.current.isEmpty()) { toast.error("Peça ao funcionário para assinar no quadro."); return; }
    setSaving(true);
    try {
      const sig = await pad.current.toBlob();
      if (!sig) throw new Error("Não foi possível ler a assinatura.");
      const [signature_url, photo_url, geo] = await Promise.all([
        upload(sig, "png", "image/png"),
        selfie ? upload(selfie, (selfie.name.split(".").pop() || "jpg").toLowerCase().slice(0, 4), selfie.type || "image/jpeg") : Promise.resolve(null),
        position(),
      ]);
      const { error } = await db.from("sst_ppe_deliveries").update({ signature_url, photo_url, geo }).eq("id", sign.id);
      if (error) throw new Error(error.message);
      toast.success("Entrega assinada.");
      setSign(null);
      load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const saveReturn = async () => {
    if (!ret) return;
    setSaving(true);
    const { error } = await db.from("sst_ppe_deliveries").update({ returned_at: new Date(ret.when).toISOString(), return_reason: ret.reason, returned_to_stock: ret.toStock }).eq("id", ret.d.id);
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success(ret.toStock ? "Devolução registrada e o EPI voltou ao estoque." : "Devolução registrada.");
    setRet(null);
    load();
  };

  const ficha = async (employeeId: string) => {
    const w = window.open("", "_blank", "width=1000,height=1000");
    if (!w) { toast.error("Libere as janelas pop-up para imprimir."); return; }
    const e = emp(employeeId);
    if (!e) { w.close(); return; }
    const b = await brand();
    const rows = deliveries.filter((d) => d.employee_id === employeeId).sort((a, z) => a.delivered_at.localeCompare(z.delivered_at)).map((d) => ({ d, ppe: ppeOf(d.ppe_id) }));
    w.document.open();
    printFicha(w, e, companyName(e.company_id), rows, b);
  };

  const remove = async (table: "sst_ppe" | "sst_ppe_deliveries" | "sst_epcs", id: string, what: string) => {
    if (!window.confirm(`Excluir ${what}?`)) return;
    const { error } = await db.from(table).delete().eq("id", id);
    if (error) { toast.error(error.message); return; }
    load();
  };

  const saveEpc = async () => {
    const f = epcForm;
    if (!f?.company_id || !f.name?.trim()) { toast.error("Escolha a empresa e informe o nome do EPC."); return; }
    setSaving(true);
    const values = { company_id: f.company_id, name: f.name.trim(), location: f.location || null, every_days: f.every_days ? Number(f.every_days) : null, last_done_on: f.last_done_on || null, active: f.active ?? true, notes: f.notes || null };
    const { error } = f.id ? await db.from("sst_epcs").update(values).eq("id", f.id) : await db.from("sst_epcs").insert({ ...values, tenant_id: effectiveTenantId });
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success(values.every_days ? "EPC salvo. A próxima manutenção está em Tarefas." : "EPC salvo.");
    setEpcForm(null);
    load();
  };

  const maintain = async (x: SstEpc) => {
    const { error } = await db.from("sst_epcs").update({ last_done_on: today }).eq("id", x.id);
    if (error) { toast.error(error.message); return; }
    toast.success("Manutenção registrada. A próxima foi agendada em Tarefas.");
    load();
  };

  const stat = (label: string, value: number, tone = "", onClick?: () => void) => (
    <Card className={onClick ? "cursor-pointer hover:bg-muted/40" : ""} onClick={onClick}><CardContent className="p-4"><p className="text-xs text-muted-foreground">{label}</p><p className={cn("text-2xl font-semibold", value ? tone : "")}>{value}</p></CardContent></Card>
  );
  const companyEmps = delivery?.company_id ? emps.filter((e) => e.company_id === delivery.company_id && e.status !== "dismissed") : [];
  const deliveryPpe = delivery?.ppe_id ? ppeOf(delivery.ppe_id) : undefined;

  return (
    <AppLayout>
      <div className="p-4 md:p-8 space-y-6 max-w-7xl mx-auto">
        <PageHeader icon={HardHat} title="EPI e EPC" description="Catálogo com CA, entregas com assinatura e selfie, troca periódica, ficha de EPI e manutenção de EPC."
          actions={<div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setPpeForm({ active: true })}><Plus className="h-4 w-4 mr-2" />Novo EPI</Button>
            <Button onClick={() => { setTab("entregas"); setDelivery({ employees: [], quantity: "1", reason: "entrega", when: nowLocal() }); }}><Plus className="h-4 w-4 mr-2" />Entregar EPI</Button>
          </div>} />
        {loading ? <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin" /></div> : (
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList className="flex-wrap h-auto">
              <TabsTrigger value="painel">Painel</TabsTrigger>
              <TabsTrigger value="catalogo">Catálogo de EPI</TabsTrigger>
              <TabsTrigger value="entregas">Entregas</TabsTrigger>
              <TabsTrigger value="epc">EPC</TabsTrigger>
            </TabsList>

            <TabsContent value="painel" className="space-y-4">
              <div className="grid gap-3 grid-cols-2 lg:grid-cols-5">
                {stat("CA vencido", caExpired.length, "text-destructive", () => setTab("catalogo"))}
                {stat("CA vence em 30 dias", caSoon.length, "text-amber-600", () => setTab("catalogo"))}
                {stat("Trocas nos próximos 7 dias", changes.length, "text-amber-600")}
                {stat("Estoque abaixo do mínimo", lowStock.length, "text-destructive")}
                {stat("EPC com manutenção vencida", epcLate.length, "text-destructive", () => setTab("epc"))}
              </div>
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-base">Alertas</CardTitle></CardHeader>
                <CardContent className="space-y-2 text-sm">
                  {[...caExpired, ...caSoon, ...lowStock].length + changes.length + epcLate.length + unsigned.length === 0 && <p className="text-muted-foreground">Nenhum alerta. Tudo em dia.</p>}
                  {caExpired.map((p) => <div key={"e" + p.id} className="flex flex-wrap justify-between gap-2 border-b last:border-0 pb-2"><span><b>{p.name}</b>: CA {p.ca_number} vencido em {fmtDate(p.ca_expires_on)}. Não pode ser entregue.</span><Button size="sm" variant="outline" onClick={() => setPpeForm(p)}>Atualizar CA</Button></div>)}
                  {caSoon.map((p) => <div key={"s" + p.id} className="border-b last:border-0 pb-2"><b>{p.name}</b>: CA {p.ca_number} vence em {fmtDate(p.ca_expires_on)}.</div>)}
                  {lowStock.map((p) => { const pr = product(p.product_id)!; return <div key={"l" + p.id} className="flex flex-wrap justify-between gap-2 border-b last:border-0 pb-2"><span><b>{p.name}</b>: {Number(pr.stock_quantity ?? 0)} em estoque (mínimo {pr.stock_min}).</span><Button size="sm" variant="outline" asChild><Link to="/products">Abrir Estoque</Link></Button></div>; })}
                  {changes.map((d) => <div key={"c" + d.id} className="flex flex-wrap justify-between gap-2 border-b last:border-0 pb-2"><span><b>{emp(d.employee_id)?.name}</b>: troca de {ppeOf(d.ppe_id)?.name} {d.next_change_on! < today ? "atrasada desde" : "em"} {fmtDate(d.next_change_on)}.</span>
                    <Button size="sm" variant="outline" onClick={() => { setTab("entregas"); setDelivery({ company_id: d.company_id, employees: [d.employee_id], ppe_id: d.ppe_id, quantity: String(d.quantity), reason: "troca", when: nowLocal() }); }}><RefreshCw className="h-4 w-4 mr-1" />Trocar</Button></div>)}
                  {epcLate.map((x) => <div key={"m" + x.id} className="flex flex-wrap justify-between gap-2 border-b last:border-0 pb-2"><span><b>{x.name}</b> ({companyName(x.company_id)}): manutenção prevista para {fmtDate(x.next_due_on)}.</span><Button size="sm" variant="outline" onClick={() => maintain(x)}><Wrench className="h-4 w-4 mr-1" />Registrar manutenção</Button></div>)}
                  {unsigned.length > 0 && <div className="flex flex-wrap justify-between gap-2"><span>{unsigned.length} entrega(s) sem assinatura do funcionário.</span><Button size="sm" variant="outline" onClick={() => setTab("entregas")}>Ver entregas</Button></div>}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="catalogo" className="space-y-3">
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => setBatch("")}><Plus className="h-4 w-4 mr-1" />Cadastro em lote</Button>
                <Button variant="outline" size="sm" disabled={saving} onClick={() => caFile.current?.click()}><Upload className="h-4 w-4 mr-1" />Atualizar CAs pelo arquivo do Ministério</Button>
                <input ref={caFile} type="file" accept=".txt,.csv" className="hidden" onChange={(e) => importCa(e.target.files?.[0])} />
                <Button variant="outline" size="sm" disabled={!ppe.some((p) => p.active)} onClick={() => labels(ppe.filter((p) => p.active))}><QrCode className="h-4 w-4 mr-1" />Etiquetas com QR Code</Button>
              </div>
              <p className="text-xs text-muted-foreground">A validade dos CAs é conferida toda semana na base pública do Ministério do Trabalho. Se o servidor não alcançar a base, baixe o arquivo da base de CA (texto) no site do Ministério e envie aqui.</p>
              <Card><CardContent className="p-0">
                {ppe.length === 0 ? <p className="p-6 text-sm text-muted-foreground">Nenhum EPI cadastrado.</p> : (
                  <Table>
                    <TableHeader><TableRow><TableHead>EPI</TableHead><TableHead className="hidden md:table-cell">Grupo</TableHead><TableHead>CA</TableHead><TableHead>Validade do CA</TableHead><TableHead className="hidden md:table-cell">Troca</TableHead><TableHead className="hidden md:table-cell">Estoque</TableHead><TableHead /></TableRow></TableHeader>
                    <TableBody>{ppe.map((p) => { const pr = product(p.product_id); return (
                      <TableRow key={p.id} className={p.active ? "" : "opacity-60"}>
                        <TableCell className="font-medium">{p.name}{p.shared && <span className="ml-2 text-xs text-muted-foreground">rodízio</span>}{p.manufacturer && <div className="text-xs text-muted-foreground">{p.manufacturer}</div>}</TableCell>
                        <TableCell className="hidden md:table-cell">{p.category ? PPE_CATEGORIES[p.category] : ""}</TableCell>
                        <TableCell>{p.ca_number}</TableCell>
                        <TableCell><div className="flex flex-col gap-1 items-start">{caBadge(p)}<span className="text-xs">{fmtDate(p.ca_expires_on)}</span></div></TableCell>
                        <TableCell className="hidden md:table-cell">{p.replace_days ? `a cada ${p.replace_days} dias` : ""}</TableCell>
                        <TableCell className="hidden md:table-cell">{pr ? `${Number(pr.stock_quantity ?? 0)}${pr.stock_min != null ? ` (mín. ${pr.stock_min})` : ""}` : <span className="text-xs text-muted-foreground">sem produto</span>}</TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          <Button size="icon" variant="ghost" aria-label="Etiqueta com QR Code" onClick={() => labels([p])}><QrCode className="h-4 w-4" /></Button>
                          <Button size="icon" variant="ghost" aria-label="Editar EPI" onClick={() => setPpeForm(p)}><Pencil className="h-4 w-4" /></Button>
                          <Button size="icon" variant="ghost" aria-label="Excluir EPI" onClick={() => remove("sst_ppe", p.id, p.name)}><Trash2 className="h-4 w-4" /></Button>
                        </TableCell>
                      </TableRow>
                    ); })}</TableBody>
                  </Table>
                )}
              </CardContent></Card>
            </TabsContent>

            <TabsContent value="entregas" className="space-y-3">
              <div className="flex flex-wrap gap-2">
                <Select value={filterCompany} onValueChange={setFilterCompany}>
                  <SelectTrigger className="w-56"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="all">Todas as empresas</SelectItem>{companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.trade_name || c.name}</SelectItem>)}</SelectContent>
                </Select>
                <Input className="w-64" placeholder="Buscar funcionário ou EPI" value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
              <Card><CardContent className="p-0">
                {shown.length === 0 ? <p className="p-6 text-sm text-muted-foreground">Nenhuma entrega registrada.</p> : (
                  <Table>
                    <TableHeader><TableRow><TableHead>Entrega</TableHead><TableHead>Funcionário</TableHead><TableHead>EPI</TableHead><TableHead className="hidden md:table-cell">Motivo</TableHead><TableHead className="hidden md:table-cell">Próxima troca</TableHead><TableHead>Assinatura</TableHead><TableHead /></TableRow></TableHeader>
                    <TableBody>{shown.map((d) => { const p = ppeOf(d.ppe_id); return (
                      <TableRow key={d.id} className={d.returned_at ? "opacity-60" : ""}>
                        <TableCell className="whitespace-nowrap">{fmtWhen(d.delivered_at)}</TableCell>
                        <TableCell className="font-medium">{emp(d.employee_id)?.name}<div className="text-xs text-muted-foreground">{companyName(d.company_id)}</div></TableCell>
                        <TableCell>{d.quantity}× {p?.name}{d.ca_number && <div className="text-xs text-muted-foreground">CA {d.ca_number}</div>}</TableCell>
                        <TableCell className="hidden md:table-cell">{DELIVERY_REASONS[d.reason]}{d.returned_at && <div className="text-xs">Devolvido em {fmtDate(d.returned_at)}{d.return_reason ? ` (${RETURN_REASONS[d.return_reason]})` : ""}</div>}</TableCell>
                        <TableCell className={cn("hidden md:table-cell", changeDue(d, today) && "text-amber-600 font-medium")}>{d.returned_at ? "" : fmtDate(d.next_change_on)}</TableCell>
                        <TableCell>{d.signed_at ? <Badge variant="secondary" className="whitespace-nowrap">Assinada {fmtDate(d.signed_at)}</Badge> : d.returned_at ? "" : <Button size="sm" variant="outline" onClick={() => openSign(d)}><Signature className="h-4 w-4 mr-1" />Assinar</Button>}</TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          {!d.returned_at && <Button size="icon" variant="ghost" aria-label="Registrar devolução" onClick={() => setRet({ d, when: nowLocal(), reason: "troca", toStock: false })}><RotateCcw className="h-4 w-4" /></Button>}
                          <Button size="icon" variant="ghost" aria-label="Ficha de EPI do funcionário" onClick={() => ficha(d.employee_id)}><FileText className="h-4 w-4" /></Button>
                          {!d.signed_at && <Button size="icon" variant="ghost" aria-label="Excluir entrega" onClick={() => remove("sst_ppe_deliveries", d.id, "esta entrega")}><Trash2 className="h-4 w-4" /></Button>}
                        </TableCell>
                      </TableRow>
                    ); })}</TableBody>
                  </Table>
                )}
              </CardContent></Card>
            </TabsContent>

            <TabsContent value="epc" className="space-y-3">
              <Button size="sm" variant="outline" onClick={() => setEpcForm({ active: true })}><Plus className="h-4 w-4 mr-1" />Novo EPC</Button>
              <Card><CardContent className="p-0">
                {epcs.length === 0 ? <p className="p-6 text-sm text-muted-foreground">Nenhum equipamento de proteção coletiva cadastrado.</p> : (
                  <Table>
                    <TableHeader><TableRow><TableHead>EPC</TableHead><TableHead className="hidden md:table-cell">Empresa</TableHead><TableHead className="hidden md:table-cell">Manutenção</TableHead><TableHead>Última</TableHead><TableHead>Próxima</TableHead><TableHead /></TableRow></TableHeader>
                    <TableBody>{epcs.map((x) => (
                      <TableRow key={x.id} className={x.active ? "" : "opacity-60"}>
                        <TableCell className="font-medium">{x.name}{x.location && <div className="text-xs text-muted-foreground">{x.location}</div>}</TableCell>
                        <TableCell className="hidden md:table-cell">{companyName(x.company_id)}</TableCell>
                        <TableCell className="hidden md:table-cell">{x.every_days ? `a cada ${x.every_days} dias` : "sem período"}</TableCell>
                        <TableCell>{fmtDate(x.last_done_on)}</TableCell>
                        <TableCell className={cn(x.active && x.next_due_on && x.next_due_on.slice(0, 10) <= today && "text-destructive font-medium")}>{fmtDate(x.next_due_on)}</TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          {x.active && <Button size="sm" variant="outline" onClick={() => maintain(x)}><Wrench className="h-4 w-4 mr-1" />Registrar manutenção</Button>}
                          <Button size="icon" variant="ghost" aria-label="Editar EPC" onClick={() => setEpcForm(x)}><Pencil className="h-4 w-4" /></Button>
                          <Button size="icon" variant="ghost" aria-label="Excluir EPC" onClick={() => remove("sst_epcs", x.id, x.name)}><Trash2 className="h-4 w-4" /></Button>
                        </TableCell>
                      </TableRow>
                    ))}</TableBody>
                  </Table>
                )}
              </CardContent></Card>
            </TabsContent>
          </Tabs>
        )}
      </div>

      <Dialog open={!!ppeForm} onOpenChange={(o) => !o && setPpeForm(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{ppeForm?.id ? "Editar EPI" : "Novo EPI"}</DialogTitle></DialogHeader>
          {ppeForm && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2"><Label>Nome</Label><Input value={ppeForm.name ?? ""} onChange={(e) => setPpeForm({ ...ppeForm, name: e.target.value })} placeholder="Ex.: Luva de vaqueta" /></div>
              <div className="space-y-1"><Label>Grupo (NR-6)</Label>
                <Select value={ppeForm.category ?? ""} onValueChange={(v) => setPpeForm({ ...ppeForm, category: v as PpeCategory })}>
                  <SelectTrigger><SelectValue placeholder="Escolha" /></SelectTrigger>
                  <SelectContent>{Object.entries(PPE_CATEGORIES).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
                </Select></div>
              <div className="space-y-1"><Label>Número do CA</Label><Input inputMode="numeric" value={ppeForm.ca_number ?? ""} onChange={(e) => setPpeForm({ ...ppeForm, ca_number: e.target.value.replace(/\D/g, "") })} /></div>
              <div className="space-y-1"><Label>Validade do CA</Label><Input type="date" value={ppeForm.ca_expires_on?.slice(0, 10) ?? ""} onChange={(e) => setPpeForm({ ...ppeForm, ca_expires_on: e.target.value })} /></div>
              <div className="space-y-1"><Label>Troca a cada (dias)</Label><Input type="number" min="0" value={ppeForm.replace_days ?? ""} onChange={(e) => setPpeForm({ ...ppeForm, replace_days: e.target.value ? Number(e.target.value) : null })} /></div>
              <div className="space-y-1 sm:col-span-2"><Label>Fabricante</Label><Input value={ppeForm.manufacturer ?? ""} onChange={(e) => setPpeForm({ ...ppeForm, manufacturer: e.target.value })} /></div>
              <div className="space-y-1 sm:col-span-2"><Label>Produto do Estoque (baixa na entrega)</Label>
                <Select value={ppeForm.product_id ?? "none"} onValueChange={(v) => setPpeForm({ ...ppeForm, product_id: v === "none" ? null : v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="none">Sem controle de estoque</SelectItem>{products.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">A entrada do EPI no estoque é feita em Produtos e Estoque, inclusive pelo XML da nota de compra.</p></div>
              <label className="flex items-center gap-2 text-sm"><Checkbox checked={!!ppeForm.shared} onCheckedChange={(v) => setPpeForm({ ...ppeForm, shared: !!v })} />Uso em rodízio (compartilhado)</label>
              <label className="flex items-center gap-2 text-sm"><Checkbox checked={ppeForm.active ?? true} onCheckedChange={(v) => setPpeForm({ ...ppeForm, active: !!v })} />Ativo</label>
              <div className="space-y-1 sm:col-span-2"><Label>Observações</Label><Textarea rows={2} value={ppeForm.notes ?? ""} onChange={(e) => setPpeForm({ ...ppeForm, notes: e.target.value })} /></div>
            </div>
          )}
          <DialogFooter><Button variant="outline" onClick={() => setPpeForm(null)}>Cancelar</Button><Button disabled={saving} onClick={savePpe}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Salvar</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={batch !== null} onOpenChange={(o) => !o && setBatch(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Cadastro de EPI em lote</DialogTitle><DialogDescription>Uma linha por EPI: nome; CA; validade do CA; troca em dias. Pode colar direto da planilha.</DialogDescription></DialogHeader>
          <Textarea rows={8} value={batch ?? ""} onChange={(e) => setBatch(e.target.value)} placeholder={"Luva de vaqueta; 12345; 31/12/2027; 30\nProtetor auricular plug; 5745; 15/06/2028; 15"} />
          <DialogFooter><Button variant="outline" onClick={() => setBatch(null)}>Cancelar</Button><Button disabled={saving} onClick={saveBatch}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Cadastrar</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!delivery} onOpenChange={(o) => !o && setDelivery(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Entregar EPI</DialogTitle><DialogDescription>Escolha um ou vários funcionários (entrega em lote). Cada entrega pede a assinatura do funcionário.</DialogDescription></DialogHeader>
          {delivery && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2"><Label>EPI</Label>
                <Select value={delivery.ppe_id ?? ""} onValueChange={(v) => setDelivery({ ...delivery, ppe_id: v })}>
                  <SelectTrigger><SelectValue placeholder="Escolha o EPI" /></SelectTrigger>
                  <SelectContent>{ppe.filter((p) => p.active).map((p) => <SelectItem key={p.id} value={p.id}>{p.name}{p.ca_number ? ` · CA ${p.ca_number}` : ""}</SelectItem>)}</SelectContent>
                </Select>
                {deliveryPpe && caState(deliveryPpe, today) === "expired" && <p className="text-xs text-destructive">CA vencido em {fmtDate(deliveryPpe.ca_expires_on)}: este EPI não pode ser entregue.</p>}</div>
              <div className="space-y-1 sm:col-span-2"><Label>Empresa</Label>
                <Select value={delivery.company_id ?? ""} onValueChange={(v) => setDelivery({ ...delivery, company_id: v, employees: [] })}>
                  <SelectTrigger><SelectValue placeholder="Escolha a empresa" /></SelectTrigger>
                  <SelectContent>{companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.trade_name || c.name}</SelectItem>)}</SelectContent>
                </Select></div>
              {delivery.company_id && (
                <div className="space-y-1 sm:col-span-2">
                  <div className="flex items-center justify-between"><Label>Funcionários ({delivery.employees.length})</Label>
                    <Button type="button" size="sm" variant="ghost" onClick={() => setDelivery({ ...delivery, employees: delivery.employees.length === companyEmps.length ? [] : companyEmps.map((e) => e.id) })}>{delivery.employees.length === companyEmps.length ? "Limpar" : "Todos"}</Button></div>
                  <div className="max-h-40 overflow-auto rounded-md border p-2 space-y-1">
                    {companyEmps.length === 0 ? <p className="text-xs text-muted-foreground">Nenhum funcionário ativo nesta empresa.</p> : companyEmps.map((e) => (
                      <label key={e.id} className="flex items-center gap-2 text-sm"><Checkbox checked={delivery.employees.includes(e.id)} onCheckedChange={(v) => setDelivery({ ...delivery, employees: v ? [...delivery.employees, e.id] : delivery.employees.filter((x) => x !== e.id) })} />{e.name}</label>
                    ))}
                  </div>
                </div>
              )}
              <div className="space-y-1"><Label>Quantidade</Label><Input type="number" min="1" value={delivery.quantity} onChange={(e) => setDelivery({ ...delivery, quantity: e.target.value })} /></div>
              <div className="space-y-1"><Label>Motivo</Label>
                <Select value={delivery.reason} onValueChange={(v) => setDelivery({ ...delivery, reason: v as DeliveryReason })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{Object.entries(DELIVERY_REASONS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
                </Select></div>
              <div className="space-y-1 sm:col-span-2"><Label>Data e hora</Label><Input type="datetime-local" value={delivery.when} onChange={(e) => setDelivery({ ...delivery, when: e.target.value })} /></div>
              {delivery.reason === "troca" && <p className="text-xs text-muted-foreground sm:col-span-2">Na troca, a entrega anterior do mesmo EPI fica registrada como devolvida.</p>}
            </div>
          )}
          <DialogFooter><Button variant="outline" onClick={() => setDelivery(null)}>Cancelar</Button><Button disabled={saving} onClick={saveDelivery}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Registrar entrega</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!sign} onOpenChange={(o) => !o && setSign(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Assinatura da entrega</DialogTitle>
            <DialogDescription>{sign && `${emp(sign.employee_id)?.name} recebe ${sign.quantity}× ${ppeOf(sign.ppe_id)?.name}${sign.ca_number ? ` (CA ${sign.ca_number})` : ""}.`} A data, a hora e o local ficam gravados.</DialogDescription></DialogHeader>
          {sign && (
            <div className="space-y-3">
              <p className="text-xs text-muted-foreground">Declaro ter recebido o EPI gratuitamente, em perfeito estado, e o treinamento sobre o uso, a guarda e a conservação (NR-6).</p>
              <SignaturePad ref={pad} />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Button type="button" size="sm" variant="ghost" onClick={() => pad.current?.clear()}>Limpar assinatura</Button>
                <Label className="flex items-center gap-2 cursor-pointer text-sm"><Camera className="h-4 w-4" />{selfie ? "Trocar foto" : "Foto do rosto (selfie)"}
                  <input type="file" accept="image/*" capture="user" className="hidden" onChange={(e) => setSelfie(e.target.files?.[0] ?? null)} /></Label>
              </div>
              {selfie && <img src={URL.createObjectURL(selfie)} alt="Foto do funcionário" className="h-24 w-24 rounded-md object-cover" />}
            </div>
          )}
          <DialogFooter><Button variant="outline" onClick={() => setSign(null)}>Depois</Button><Button disabled={saving} onClick={saveSign}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Confirmar assinatura</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!ret} onOpenChange={(o) => !o && setRet(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Devolução de EPI</DialogTitle></DialogHeader>
          {ret && (
            <div className="space-y-3">
              <div className="space-y-1"><Label>Data e hora</Label><Input type="datetime-local" value={ret.when} onChange={(e) => setRet({ ...ret, when: e.target.value })} /></div>
              <div className="space-y-1"><Label>Motivo</Label>
                <Select value={ret.reason} onValueChange={(v) => setRet({ ...ret, reason: v as ReturnReason })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{Object.entries(RETURN_REASONS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
                </Select></div>
              {ret.d.stock_moved && <label className="flex items-center gap-2 text-sm"><Checkbox checked={ret.toStock} onCheckedChange={(v) => setRet({ ...ret, toStock: !!v })} />Voltar ao estoque (EPI em condições de uso, como no rodízio)</label>}
            </div>
          )}
          <DialogFooter><Button variant="outline" onClick={() => setRet(null)}>Cancelar</Button><Button disabled={saving} onClick={saveReturn}>Registrar devolução</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!epcForm} onOpenChange={(o) => !o && setEpcForm(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{epcForm?.id ? "Editar EPC" : "Novo EPC"}</DialogTitle><DialogDescription>Equipamento de proteção coletiva, como exaustor, guarda-corpo, extintor ou chuveiro de emergência.</DialogDescription></DialogHeader>
          {epcForm && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2"><Label>Empresa</Label>
                <Select value={epcForm.company_id ?? ""} onValueChange={(v) => setEpcForm({ ...epcForm, company_id: v })}>
                  <SelectTrigger><SelectValue placeholder="Escolha a empresa" /></SelectTrigger>
                  <SelectContent>{companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.trade_name || c.name}</SelectItem>)}</SelectContent>
                </Select></div>
              <div className="space-y-1 sm:col-span-2"><Label>Nome</Label><Input value={epcForm.name ?? ""} onChange={(e) => setEpcForm({ ...epcForm, name: e.target.value })} /></div>
              <div className="space-y-1 sm:col-span-2"><Label>Local</Label><Input value={epcForm.location ?? ""} onChange={(e) => setEpcForm({ ...epcForm, location: e.target.value })} /></div>
              <div className="space-y-1"><Label>Manutenção a cada (dias)</Label><Input type="number" min="0" value={epcForm.every_days ?? ""} onChange={(e) => setEpcForm({ ...epcForm, every_days: e.target.value ? Number(e.target.value) : null })} /></div>
              <div className="space-y-1"><Label>Última manutenção</Label><Input type="date" value={epcForm.last_done_on?.slice(0, 10) ?? ""} onChange={(e) => setEpcForm({ ...epcForm, last_done_on: e.target.value })} /></div>
              <label className="flex items-center gap-2 text-sm"><Checkbox checked={epcForm.active ?? true} onCheckedChange={(v) => setEpcForm({ ...epcForm, active: !!v })} />Ativo</label>
              <div className="space-y-1 sm:col-span-2"><Label>Observações</Label><Textarea rows={2} value={epcForm.notes ?? ""} onChange={(e) => setEpcForm({ ...epcForm, notes: e.target.value })} /></div>
            </div>
          )}
          <DialogFooter><Button variant="outline" onClick={() => setEpcForm(null)}>Cancelar</Button><Button disabled={saving} onClick={saveEpc}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Salvar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
