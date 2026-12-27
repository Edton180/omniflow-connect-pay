/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Segurança do Trabalho › Credenciados: clínicas e laboratórios parceiros, a tabela de preço de cada um
 * por exame e o repasse do mês, lançado em Contas a pagar.
 */
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { cn } from "@/lib/utils";
import { brl } from "@/lib/rtc";
import { fmtDate } from "@/lib/sst";
import { toast } from "sonner";
import { Building2, HandCoins, Loader2, Pencil, Plus, Trash2 } from "lucide-react";

type Provider = { id: string; name: string; document: string | null; city: string | null; state: string | null; phone: string | null; email: string | null; address: string | null; notes: string | null; is_active: boolean };
type Price = { id?: string; exam_id: string; price: number | string };
type Exam = { id: string; name: string };
type Open = { provider_id: string; name: string; exams: number; total: number; no_price: number };
type Payout = { id: string; provider_id: string; name: string; exams: number; total: string; due_date: string | null; payable_id: string | null; created_at: string; paid: boolean };

const thisMonth = () => new Date().toLocaleDateString("sv-SE").slice(0, 7);

export default function SstProviders() {
  const { effectiveTenantId: tenant, hasRole, isSuperAdmin } = useAuth();
  const manager = isSuperAdmin || hasRole?.("tenant_admin") || hasRole?.("manager");
  const [providers, setProviders] = useState<Provider[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [edit, setEdit] = useState<(Partial<Provider> & { prices: Price[] }) | null>(null);

  const load = useCallback(async () => {
    if (!tenant) return;
    const [p, e, x] = await Promise.all([
      db.from("sst_providers").select("*").eq("tenant_id", tenant).order("name"),
      db.from("sst_exams").select("id, name").eq("tenant_id", tenant).eq("is_active", true).order("name"),
      db.from("sst_employee_exams").select("provider_id").eq("tenant_id", tenant).not("provider_id", "is", null),
    ]);
    setProviders((p.data as Provider[]) ?? []);
    setExams((e.data as Exam[]) ?? []);
    setCounts(((x.data as { provider_id: string }[]) ?? []).reduce<Record<string, number>>((m, r) => ({ ...m, [r.provider_id]: (m[r.provider_id] ?? 0) + 1 }), {}));
    setLoading(false);
  }, [tenant]);
  useEffect(() => { load(); }, [load]);

  const openEdit = async (p?: Provider) => {
    const prices = p ? (((await db.from("sst_provider_prices").select("id, exam_id, price").eq("provider_id", p.id)).data as Price[]) ?? []) : [];
    setEdit({ ...(p ?? { is_active: true }), prices });
  };

  const save = async () => {
    if (!edit?.name?.trim()) { toast.error("Dê um nome ao credenciado."); return; }
    const values = { name: edit.name.trim(), document: (edit.document ?? "").replace(/\D/g, "") || null, city: edit.city || null, state: (edit.state ?? "").toUpperCase().slice(0, 2) || null,
      phone: (edit.phone ?? "").replace(/\D/g, "") || null, email: edit.email || null, address: edit.address || null, notes: edit.notes || null, is_active: edit.is_active ?? true };
    const r = edit.id ? await db.from("sst_providers").update(values).eq("id", edit.id).select("id").single() : await db.from("sst_providers").insert({ ...values, tenant_id: tenant }).select("id").single();
    if (r.error) { toast.error(r.error.message); return; }
    const id = (r.data as { id: string }).id;
    // Tabela de preço: grava os preços preenchidos e apaga os que ficaram em branco
    for (const pr of edit.prices) {
      const price = String(pr.price).replace(",", ".");
      if (pr.id && price === "") { await db.from("sst_provider_prices").delete().eq("id", pr.id); continue; }
      if (price === "") continue;
      const { error } = pr.id ? await db.from("sst_provider_prices").update({ price: Number(price) }).eq("id", pr.id) : await db.from("sst_provider_prices").insert({ tenant_id: tenant, provider_id: id, exam_id: pr.exam_id, price: Number(price) });
      if (error) { toast.error(error.message); return; }
    }
    toast.success("Credenciado salvo.");
    setEdit(null);
    load();
  };

  const remove = async (p: Provider) => {
    if (!window.confirm(`Excluir o credenciado "${p.name}"?`)) return;
    await db.from("sst_provider_prices").delete().eq("provider_id", p.id);
    const { error } = await db.from("sst_providers").delete().eq("id", p.id);
    if (error) { toast.error(error.message); return; }
    load();
  };

  const price = (examId: string) => edit?.prices.find((p) => p.exam_id === examId);
  const setPrice = (examId: string, v: string) => {
    if (!edit) return;
    const has = price(examId);
    setEdit({ ...edit, prices: has ? edit.prices.map((p) => (p.exam_id === examId ? { ...p, price: v } : p)) : [...edit.prices, { exam_id: examId, price: v }] });
  };

  return (
    <AppLayout>
      <div className="p-4 md:p-8 space-y-6 max-w-6xl mx-auto">
        <PageHeader icon={Building2} title="Credenciados" description="Clínicas e laboratórios parceiros, a tabela de preço de cada um e o repasse do mês."
          actions={<Button onClick={() => openEdit()}><Plus className="h-4 w-4 mr-2" />Novo credenciado</Button>} />
        {loading ? <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin" /></div> : (
          <Tabs defaultValue="list">
            <TabsList><TabsTrigger value="list"><Building2 className="h-4 w-4 mr-1.5" />Credenciados</TabsTrigger>{manager && <TabsTrigger value="payouts"><HandCoins className="h-4 w-4 mr-1.5" />Repasses</TabsTrigger>}</TabsList>
            <TabsContent value="list" className="mt-4">
              <Card><CardContent className="p-0 divide-y">
                {!providers.length && <p className="p-6 text-sm text-muted-foreground">Nenhum credenciado. Cadastre as clínicas e os laboratórios que fazem exames para você e a tabela de preço de cada um.</p>}
                {providers.map((p) => (
                  <div key={p.id} className={cn("flex flex-wrap items-center gap-3 px-5 py-3 text-sm", !p.is_active && "opacity-60")}>
                    <div className="flex-1 min-w-56"><div className="font-medium">{p.name}</div>
                      <div className="text-xs text-muted-foreground">{[p.city && `${p.city}${p.state ? `/${p.state}` : ""}`, p.phone, p.email].filter(Boolean).join(" · ")}</div></div>
                    <span className="text-xs text-muted-foreground">{counts[p.id] ?? 0} exame(s) feitos</span>
                    <Button size="icon" variant="ghost" aria-label="Editar credenciado" onClick={() => openEdit(p)}><Pencil className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" aria-label="Excluir credenciado" onClick={() => remove(p)}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                ))}
              </CardContent></Card>
              <p className="text-xs text-muted-foreground mt-3">Na sala de atendimento, cada exame do dia tem o campo <b>Feito por</b>: escolha o credenciado e o custo sai da tabela de preço dele.</p>
            </TabsContent>
            {manager && <TabsContent value="payouts" className="mt-4"><Payouts tenant={tenant!} /></TabsContent>}
          </Tabs>
        )}
      </div>

      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{edit?.id ? "Editar credenciado" : "Novo credenciado"}</DialogTitle></DialogHeader>
          {edit && <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1 sm:col-span-2"><Label htmlFor="pv-name">Nome *</Label><Input id="pv-name" value={edit.name ?? ""} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></div>
            <div className="space-y-1"><Label htmlFor="pv-doc">CNPJ</Label><Input id="pv-doc" value={edit.document ?? ""} onChange={(e) => setEdit({ ...edit, document: e.target.value })} /></div>
            <div className="space-y-1"><Label htmlFor="pv-phone">Telefone</Label><Input id="pv-phone" value={edit.phone ?? ""} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /></div>
            <div className="space-y-1"><Label htmlFor="pv-city">Cidade</Label><Input id="pv-city" value={edit.city ?? ""} onChange={(e) => setEdit({ ...edit, city: e.target.value })} /></div>
            <div className="space-y-1"><Label htmlFor="pv-uf">UF</Label><Input id="pv-uf" maxLength={2} value={edit.state ?? ""} onChange={(e) => setEdit({ ...edit, state: e.target.value })} /></div>
            <div className="space-y-1"><Label htmlFor="pv-email">E-mail</Label><Input id="pv-email" type="email" value={edit.email ?? ""} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></div>
            <div className="space-y-1"><Label htmlFor="pv-addr">Endereço</Label><Input id="pv-addr" value={edit.address ?? ""} onChange={(e) => setEdit({ ...edit, address: e.target.value })} /></div>
            <div className="space-y-1 sm:col-span-2"><Label htmlFor="pv-notes">Observações</Label><Textarea id="pv-notes" rows={2} value={edit.notes ?? ""} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} /></div>
            <label className="flex items-center gap-2 text-sm sm:col-span-2"><Checkbox checked={edit.is_active ?? true} onCheckedChange={(v) => setEdit({ ...edit, is_active: !!v })} />Ativo</label>
            <div className="sm:col-span-2 space-y-2"><Label>Tabela de preço (R$ por exame; em branco, não faz)</Label>
              <div className="rounded-md border divide-y">{exams.map((e) => (
                <div key={e.id} className="flex items-center gap-3 px-3 py-1.5 text-sm"><span className="flex-1">{e.name}</span>
                  <Input aria-label={`Preço de ${e.name}`} className="w-28 h-8" inputMode="decimal" placeholder="—" value={String(price(e.id)?.price ?? "")} onChange={(ev) => setPrice(e.id, ev.target.value)} /></div>
              ))}</div></div>
          </div>}
          <DialogFooter><Button variant="outline" onClick={() => setEdit(null)}>Cancelar</Button><Button onClick={save}>Salvar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}

function Payouts({ tenant }: { tenant: string }) {
  const [period, setPeriod] = useState(thisMonth());
  const [data, setData] = useState<{ open: Open[]; payouts: Payout[] } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(async () => {
    const { data: d, error } = await db.functions.invoke("sst-billing", { body: { tenant_id: tenant, action: "payouts", period } });
    if (error) { toast.error(error.message); return; }
    setData(d as { open: Open[]; payouts: Payout[] });
  }, [tenant, period]);
  useEffect(() => { load(); }, [load]);

  const pay = async (o: Open) => {
    setBusy(o.provider_id);
    const { error } = await db.functions.invoke("sst-billing", { body: { tenant_id: tenant, action: "payout", provider_id: o.provider_id, period } });
    setBusy(null);
    if (error) { toast.error(error.message); return; }
    toast.success(`Repasse de ${brl(o.total)} lançado em Contas a pagar.`);
    load();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-end gap-3"><div className="space-y-1"><Label htmlFor="po-month">Mês</Label><Input id="po-month" type="month" className="w-44" value={period} onChange={(e) => setPeriod(e.target.value || thisMonth())} /></div></div>
      <Card><CardHeader><CardTitle className="text-base">A repassar</CardTitle></CardHeader><CardContent className="p-0 divide-y">
        {!data ? <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin" /></div>
          : !data.open.length ? <p className="px-6 pb-6 text-sm text-muted-foreground">Nenhum exame de credenciado sem repasse neste mês.</p>
          : data.open.map((o) => (
            <div key={o.provider_id} className="flex flex-wrap items-center gap-3 px-6 py-3 text-sm">
              <span className="flex-1 font-medium">{o.name}</span>
              <span className="text-muted-foreground">{o.exams} exame(s)</span>
              {o.no_price > 0 && <Badge variant="outline" className="border-amber-500 text-amber-600">{o.no_price} sem preço na tabela</Badge>}
              <span className="font-semibold w-28 text-right">{brl(o.total)}</span>
              <Button size="sm" disabled={busy === o.provider_id} onClick={() => pay(o)}>{busy === o.provider_id && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}Lançar repasse</Button>
            </div>
          ))}
      </CardContent></Card>
      <Card><CardHeader><CardTitle className="text-base">Repasses lançados</CardTitle></CardHeader><CardContent className="p-0 divide-y">
        {!data?.payouts.length ? <p className="px-6 pb-6 text-sm text-muted-foreground">Nenhum repasse lançado neste mês.</p> : data.payouts.map((p) => (
          <div key={p.id} className="flex flex-wrap items-center gap-3 px-6 py-3 text-sm">
            <span className="flex-1 font-medium">{p.name}</span>
            <span className="text-muted-foreground">{p.exams} exame(s) · vence {fmtDate(p.due_date)}</span>
            <Badge className={p.paid ? "bg-emerald-600 hover:bg-emerald-600" : ""} variant={p.paid ? "default" : "outline"}>{p.paid ? "Pago" : "A pagar"}</Badge>
            <span className="font-semibold w-28 text-right">{brl(Number(p.total))}</span>
            <Button size="sm" variant="outline" asChild><Link to="/financeiro?aba=pagar">Contas a pagar</Link></Button>
          </div>
        ))}
      </CardContent></Card>
    </div>
  );
}
