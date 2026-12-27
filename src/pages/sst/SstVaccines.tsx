/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Segurança do Trabalho › Vacinação: carteira de vacinação dos funcionários (a última dose de cada vacina,
 * com a próxima dose ou o reforço) e o catálogo de vacinas com o esquema de doses.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { AlertTriangle, CalendarClock, ListChecks, Loader2, Pencil, Plus, Search, ShieldCheck, Syringe, Trash2 } from "lucide-react";
import { fmtDate } from "@/lib/sst";
import { dueState } from "@/lib/sst-pcmso";
import { COMMON_VACCINES, vaccineScheme, type SstEmployeeVaccine, type SstVaccine } from "@/lib/sst-clinic";

type Emp = { id: string; name: string; company_id: string; status: string };
type DoseForm = Partial<SstEmployeeVaccine>;

const today = () => new Date().toLocaleDateString("sv-SE");

export default function SstVaccines() {
  const { effectiveTenantId: tenant } = useAuth();
  const [vaccines, setVaccines] = useState<SstVaccine[]>([]);
  const [doses, setDoses] = useState<SstEmployeeVaccine[]>([]);
  const [emps, setEmps] = useState<Emp[]>([]);
  const [companies, setCompanies] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [company, setCompany] = useState("all");
  const [filter, setFilter] = useState<"all" | "late" | "soon">("all");
  const [q, setQ] = useState("");
  const [form, setForm] = useState<DoseForm | null>(null);
  const [edit, setEdit] = useState<Partial<SstVaccine> | null>(null);

  const load = useCallback(async () => {
    if (!tenant) return;
    const [v, d, e, c] = await Promise.all([
      db.from("sst_vaccines").select("*").eq("tenant_id", tenant).order("name"),
      db.from("sst_employee_vaccines").select("*").eq("tenant_id", tenant).order("applied_on", { ascending: false }),
      db.from("sst_employees").select("id, name, company_id, status").eq("tenant_id", tenant).order("name"),
      db.from("sst_companies").select("id, name, trade_name").eq("tenant_id", tenant).order("name"),
    ]);
    if (v.error) toast.error(v.error.message);
    setVaccines((v.data as SstVaccine[]) ?? []);
    setDoses((d.data as SstEmployeeVaccine[]) ?? []);
    setEmps((e.data as Emp[]) ?? []);
    setCompanies(Object.fromEntries(((c.data as { id: string; name: string; trade_name: string | null }[]) ?? []).map((r) => [r.id, r.trade_name || r.name])));
    setLoading(false);
  }, [tenant]);
  useEffect(() => { load(); }, [load]);

  const emp = (id: string) => emps.find((e) => e.id === id);
  const vac = (id: string) => vaccines.find((v) => v.id === id);

  // Carteira: a última dose de cada vacina por funcionário ativo
  const card = useMemo(() => {
    const seen = new Set<string>();
    return doses.filter((d) => {
      const k = `${d.employee_id}:${d.vaccine_id}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return emp(d.employee_id) && emp(d.employee_id)!.status !== "dismissed";
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doses, emps]);
  const late = card.filter((d) => dueState(d.next_due) === "late").length;
  const soon = card.filter((d) => dueState(d.next_due) === "soon").length;
  const year = doses.filter((d) => d.applied_on.slice(0, 4) === today().slice(0, 4)).length;
  const covered = new Set(card.filter((d) => dueState(d.next_due) !== "late").map((d) => d.employee_id)).size;
  const active = emps.filter((e) => e.status !== "dismissed").length;

  const rows = card.filter((d) => (company === "all" || d.company_id === company)
    && (filter === "all" || dueState(d.next_due) === filter)
    && (!q || `${emp(d.employee_id)?.name} ${vac(d.vaccine_id)?.name}`.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => (a.next_due ?? "9999") < (b.next_due ?? "9999") ? -1 : 1);

  const saveDose = async () => {
    if (!form?.employee_id || !form.vaccine_id || !form.applied_on) { toast.error("Escolha o funcionário, a vacina e a data."); return; }
    const values = { employee_id: form.employee_id, company_id: emp(form.employee_id)!.company_id, vaccine_id: form.vaccine_id, dose: Number(form.dose) || 1, applied_on: form.applied_on, lot: form.lot || null, place: form.place || null, notes: form.notes || null };
    const { error } = form.id ? await db.from("sst_employee_vaccines").update(values).eq("id", form.id) : await db.from("sst_employee_vaccines").insert({ ...values, tenant_id: tenant });
    if (error) { toast.error(error.message); return; }
    toast.success("Vacina registrada.");
    setForm(null);
    load();
  };
  const removeDose = async (d: SstEmployeeVaccine) => {
    if (!window.confirm("Excluir este registro de vacina?")) return;
    const { error } = await db.from("sst_employee_vaccines").delete().eq("id", d.id);
    if (error) { toast.error(error.message); return; }
    load();
  };

  // Próxima dose do funcionário nesta vacina, para já sugerir no formulário
  const nextDose = (employeeId?: string, vaccineId?: string) => {
    const last = doses.find((d) => d.employee_id === employeeId && d.vaccine_id === vaccineId);
    return last ? last.dose + 1 : 1;
  };

  const saveVaccine = async () => {
    if (!edit?.name?.trim()) { toast.error("Dê um nome à vacina."); return; }
    const values = { name: edit.name.trim(), doses: Number(edit.doses) || 1, intervals: edit.intervals ?? [], booster_months: edit.booster_months || null, is_active: edit.is_active ?? true };
    const { error } = edit.id ? await db.from("sst_vaccines").update(values).eq("id", edit.id) : await db.from("sst_vaccines").insert({ ...values, tenant_id: tenant });
    if (error) { toast.error(error.message); return; }
    setEdit(null);
    load();
  };
  const addCommon = async () => {
    const have = new Set(vaccines.map((v) => v.name.toLowerCase()));
    const add = COMMON_VACCINES.filter((v) => !have.has(v.name.toLowerCase()));
    if (!add.length) { toast.info("As vacinas comuns já estão no catálogo."); return; }
    for (const v of add) {
      const { error } = await db.from("sst_vaccines").insert({ ...v, tenant_id: tenant, is_active: true });
      if (error) { toast.error(error.message); return; }
    }
    toast.success(`${add.length} vacinas adicionadas.`);
    load();
  };
  const removeVaccine = async (v: SstVaccine) => {
    if (!window.confirm(`Excluir a vacina "${v.name}"?`)) return;
    const { error } = await db.from("sst_vaccines").delete().eq("id", v.id);
    if (error) { toast.error(error.message); return; }
    load();
  };

  return (
    <AppLayout>
      <div className="p-4 md:p-8 space-y-6 max-w-6xl mx-auto">
        <PageHeader icon={Syringe} title="Vacinação" description="Carteira de vacinação dos funcionários, próximas doses, reforços e o catálogo de vacinas."
          actions={<Button onClick={() => setForm({ dose: 1, applied_on: today() })} disabled={!vaccines.length}><Plus className="h-4 w-4 mr-2" />Registrar vacina</Button>} />
        {loading ? <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin" /></div> : (
          <Tabs defaultValue="card">
            <TabsList><TabsTrigger value="card"><ShieldCheck className="h-4 w-4 mr-1.5" />Carteira de vacinação</TabsTrigger><TabsTrigger value="catalog"><ListChecks className="h-4 w-4 mr-1.5" />Vacinas</TabsTrigger></TabsList>
            <TabsContent value="card" className="space-y-4 mt-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Stat icon={AlertTriangle} tone="text-destructive bg-destructive/10" value={late} label="doses atrasadas" onClick={() => setFilter("late")} />
                <Stat icon={CalendarClock} tone="text-amber-600 bg-amber-500/10" value={soon} label="vencem em 30 dias" onClick={() => setFilter("soon")} />
                <Stat icon={Syringe} tone="text-primary bg-primary/10" value={year} label="doses aplicadas no ano" />
                <Stat icon={ShieldCheck} tone="text-emerald-600 bg-emerald-500/10" value={`${covered}/${active}`} label="funcionários com vacinas em dia" />
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <div className="relative"><Search className="h-4 w-4 absolute left-2.5 top-2.5 text-muted-foreground" /><Input className="pl-8 w-64" placeholder="Buscar funcionário ou vacina" value={q} onChange={(e) => setQ(e.target.value)} /></div>
                <Select value={company} onValueChange={setCompany}><SelectTrigger className="w-60" aria-label="Empresa"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="all">Todas as empresas</SelectItem>{Object.entries(companies).map(([id, n]) => <SelectItem key={id} value={id}>{n}</SelectItem>)}</SelectContent></Select>
                <Select value={filter} onValueChange={(v) => setFilter(v as typeof filter)}><SelectTrigger className="w-48" aria-label="Situação"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="all">Todas as situações</SelectItem><SelectItem value="late">Atrasadas</SelectItem><SelectItem value="soon">Vencem em 30 dias</SelectItem></SelectContent></Select>
              </div>
              <Card><CardContent className="p-0">
                {!vaccines.length ? <p className="p-6 text-sm text-muted-foreground">Cadastre as vacinas na aba Vacinas (o botão "Adicionar vacinas comuns" traz as mais usadas).</p>
                  : !rows.length ? <p className="p-6 text-sm text-muted-foreground">Nenhuma vacina registrada com esse filtro.</p> : (
                  <div className="divide-y">
                    {rows.map((d) => {
                      const st = dueState(d.next_due);
                      const v = vac(d.vaccine_id);
                      const booster = v && d.dose >= v.doses;
                      return (
                        <div key={d.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                          <div className="min-w-48"><div className="font-medium">{emp(d.employee_id)?.name}</div>
                            <Link to={`/sst/empresas/${d.company_id}`} className="text-xs text-muted-foreground underline">{companies[d.company_id]}</Link></div>
                          <div className="flex-1 min-w-48"><div>{v?.name}</div><div className="text-xs text-muted-foreground">{d.dose > (v?.doses ?? 1) ? `Reforço` : `${d.dose}ª dose`} em {fmtDate(d.applied_on)}{d.lot ? ` · lote ${d.lot}` : ""}</div></div>
                          {d.next_due
                            ? <Badge variant="outline" className={cn(st === "late" ? "border-destructive text-destructive" : st === "soon" ? "border-amber-500 text-amber-600" : "text-muted-foreground")}>
                                {booster ? "Reforço" : `${d.dose + 1}ª dose`} {st === "late" ? "atrasada desde" : "em"} {fmtDate(d.next_due)}</Badge>
                            : <Badge className="bg-emerald-600 hover:bg-emerald-600">Esquema completo</Badge>}
                          <Button size="sm" variant="outline" onClick={() => setForm({ employee_id: d.employee_id, vaccine_id: d.vaccine_id, dose: d.dose + 1, applied_on: today() })}>Registrar dose</Button>
                          <Button size="icon" variant="ghost" aria-label="Editar" onClick={() => setForm(d)}><Pencil className="h-4 w-4" /></Button>
                          <Button size="icon" variant="ghost" aria-label="Excluir" onClick={() => removeDose(d)}><Trash2 className="h-4 w-4" /></Button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent></Card>
            </TabsContent>
            <TabsContent value="catalog" className="space-y-4 mt-4">
              <div className="flex gap-2"><Button onClick={() => setEdit({ doses: 1, intervals: [], is_active: true })}><Plus className="h-4 w-4 mr-2" />Nova vacina</Button><Button variant="outline" onClick={addCommon}>Adicionar vacinas comuns</Button></div>
              <Card><CardContent className="p-0 divide-y">
                {!vaccines.length && <p className="p-6 text-sm text-muted-foreground">Nenhuma vacina no catálogo.</p>}
                {vaccines.map((v) => (
                  <div key={v.id} className={cn("flex items-center gap-3 px-5 py-3 text-sm", !v.is_active && "opacity-60")}>
                    <div className="flex-1"><div className="font-medium">{v.name}</div><div className="text-xs text-muted-foreground">{vaccineScheme(v)}</div></div>
                    <span className="text-xs text-muted-foreground">{doses.filter((d) => d.vaccine_id === v.id).length} doses aplicadas</span>
                    <Button size="icon" variant="ghost" aria-label="Editar vacina" onClick={() => setEdit(v)}><Pencil className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" aria-label="Excluir vacina" onClick={() => removeVaccine(v)}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                ))}
              </CardContent></Card>
            </TabsContent>
          </Tabs>
        )}
      </div>

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{form?.id ? "Editar vacina aplicada" : "Registrar vacina"}</DialogTitle></DialogHeader>
          {form && <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1 sm:col-span-2"><Label>Funcionário *</Label><Select value={form.employee_id ?? ""} onValueChange={(v) => setForm({ ...form, employee_id: v, dose: nextDose(v, form.vaccine_id) })}><SelectTrigger aria-label="Funcionário"><SelectValue placeholder="Escolha" /></SelectTrigger>
              <SelectContent>{emps.filter((e) => e.status !== "dismissed").map((e) => <SelectItem key={e.id} value={e.id}>{e.name} · {companies[e.company_id]}</SelectItem>)}</SelectContent></Select></div>
            <div className="space-y-1 sm:col-span-2"><Label>Vacina *</Label><Select value={form.vaccine_id ?? ""} onValueChange={(v) => setForm({ ...form, vaccine_id: v, dose: nextDose(form.employee_id, v) })}><SelectTrigger aria-label="Vacina"><SelectValue placeholder="Escolha" /></SelectTrigger>
              <SelectContent>{vaccines.filter((v) => v.is_active).map((v) => <SelectItem key={v.id} value={v.id}>{v.name}</SelectItem>)}</SelectContent></Select>
              {form.vaccine_id && <p className="text-xs text-muted-foreground">{vaccineScheme(vac(form.vaccine_id)!)}</p>}</div>
            <div className="space-y-1"><Label htmlFor="vd-dose">Dose</Label><Input id="vd-dose" type="number" min={1} max={15} value={form.dose ?? 1} onChange={(e) => setForm({ ...form, dose: Number(e.target.value) })} /></div>
            <div className="space-y-1"><Label htmlFor="vd-date">Data da aplicação *</Label><Input id="vd-date" type="date" max={today()} value={form.applied_on ?? ""} onChange={(e) => setForm({ ...form, applied_on: e.target.value })} /></div>
            <div className="space-y-1"><Label htmlFor="vd-lot">Lote</Label><Input id="vd-lot" maxLength={40} value={form.lot ?? ""} onChange={(e) => setForm({ ...form, lot: e.target.value })} /></div>
            <div className="space-y-1"><Label htmlFor="vd-place">Local</Label><Input id="vd-place" maxLength={120} placeholder="Clínica, posto de saúde..." value={form.place ?? ""} onChange={(e) => setForm({ ...form, place: e.target.value })} /></div>
            <div className="space-y-1 sm:col-span-2"><Label htmlFor="vd-notes">Observações</Label><Input id="vd-notes" value={form.notes ?? ""} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
          </div>}
          <DialogFooter><Button variant="outline" onClick={() => setForm(null)}>Cancelar</Button><Button onClick={saveDose}>Salvar</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{edit?.id ? "Editar vacina" : "Nova vacina"}</DialogTitle></DialogHeader>
          {edit && <div className="grid gap-3">
            <div className="space-y-1"><Label htmlFor="v-name">Nome *</Label><Input id="v-name" value={edit.name ?? ""} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></div>
            <div className="space-y-1"><Label htmlFor="v-doses">Doses do esquema</Label><Input id="v-doses" type="number" min={1} max={10} value={edit.doses ?? 1} onChange={(e) => setEdit({ ...edit, doses: Number(e.target.value) })} /></div>
            {Array.from({ length: Math.max(0, (edit.doses ?? 1) - 1) }, (_, i) => (
              <div key={i} className="space-y-1"><Label htmlFor={`v-iv-${i}`}>Dias entre a {i + 1}ª e a {i + 2}ª dose</Label>
                <Input id={`v-iv-${i}`} type="number" min={1} value={edit.intervals?.[i] ?? 30} onChange={(e) => { const iv = [...(edit.intervals ?? [])]; while (iv.length <= i) iv.push(30); iv[i] = Number(e.target.value); setEdit({ ...edit, intervals: iv }); }} /></div>
            ))}
            <div className="space-y-1"><Label htmlFor="v-booster">Reforço a cada (meses)</Label><Input id="v-booster" type="number" min={0} placeholder="Sem reforço" value={edit.booster_months ?? ""} onChange={(e) => setEdit({ ...edit, booster_months: e.target.value ? Number(e.target.value) : null })} /></div>
            <label className="flex items-center gap-2 text-sm"><Checkbox checked={edit.is_active ?? true} onCheckedChange={(v) => setEdit({ ...edit, is_active: !!v })} />Ativa</label>
          </div>}
          <DialogFooter><Button variant="outline" onClick={() => setEdit(null)}>Cancelar</Button><Button onClick={saveVaccine}>Salvar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}

function Stat({ icon: Icon, tone, value, label, onClick }: { icon: typeof Syringe; tone: string; value: string | number; label: string; onClick?: () => void }) {
  return <Card className={cn(onClick && "cursor-pointer hover:shadow-md transition-shadow")} onClick={onClick}><CardContent className="flex items-center gap-3 p-4">
    <div className={cn("rounded-lg p-2", tone)}><Icon className="h-5 w-5" /></div>
    <div><div className="text-2xl font-semibold leading-none">{value}</div><div className="text-sm text-muted-foreground">{label}</div></div></CardContent></Card>;
}
