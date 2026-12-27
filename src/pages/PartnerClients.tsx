/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Revenda › Meus clientes: a empresa parceira cria empresas-clientes com a marca dela, entra em
 * cada uma para configurar, suspende e reativa, e define os planos e cobra os clientes (partner-clients).
 */
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { db } from "@/lib/db";
import { usePartner } from "@/hooks/usePartner";
import { useAuth } from "@/hooks/useAuth";
import { enterAs } from "@/components/admin/Impersonation";
import { Link, useSearchParams } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/common/StatusBadge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PartnerInvoices, PartnerPlans, money, period, usePartnerPlans } from "@/components/partner/PartnerBilling";
import { PartnerWalletTab } from "@/components/partner/PartnerWallet";
import { toast } from "sonner";
import { Building2, Info, Loader2, LogIn, Package, Palette, Pause, Play, Plus } from "lucide-react";

type Client = {
  id: string; name: string; is_active: boolean; subscription_status: string | null; whatsapp: string | null;
  created_at: string; users: number; channels: number; admin_email: string | null;
  plan_id: string | null; plan_name: string | null; expiry_date: string | null;
};
type ListResponse = { partner: { id: string; name: string; max_clients: number | null; suspended?: boolean }; clients: Client[] };

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.functions.invoke("partner-clients", { body });
  if (error) throw error;
  return data as T;
}

const EMPTY = { name: "", admin_name: "", admin_email: "", admin_password: "", whatsapp: "", plan_id: "none", trial_days: "0" };
const NO_PLAN = "none";

export default function PartnerClients() {
  const { partner: own, enterPartnerClient } = usePartner();
  const { isSuperAdmin } = useAuth();
  // Super admin entra no cliente como o administrador dele (a troca de empresa abria o painel do próprio super admin)
  const enter = (id: string) => (isSuperAdmin ? enterAs({ tenant_id: id }) : enterPartnerClient(id));
  // Super admin abre o painel de qualquer parceiro por Revenda › Abrir painel (?parceiro=<id>)
  const [params] = useSearchParams();
  const asAdmin = isSuperAdmin ? params.get("parceiro") : null;
  const { data: viewed } = useQuery({
    queryKey: ["partner-viewed", asAdmin],
    queryFn: async () => {
      const { data } = await db.from("tenants").select("id, name, is_partner").eq("id", asAdmin!).maybeSingle();
      return data?.is_partner ? { id: data.id as string, name: data.name as string } : null;
    },
    enabled: !!asAdmin,
  });
  const partner = asAdmin ? viewed ?? null : own;
  const queryClient = useQueryClient();
  const [form, setForm] = useState<typeof EMPTY | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [planFor, setPlanFor] = useState<{ client: Client; plan_id: string; trial_days: string } | null>(null);
  const { data: planData } = usePartnerPlans(partner?.id);
  const activePlans = (planData?.plans ?? []).filter((p) => p.is_active);

  const { data, isLoading } = useQuery({
    queryKey: ["partner-clients", partner?.id],
    queryFn: () => call<ListResponse>({ action: "list", tenant_id: partner!.id }),
    enabled: !!partner,
  });
  const reload = () => queryClient.invalidateQueries({ queryKey: ["partner-clients"] });
  const clients = data?.clients ?? [];
  const max = data?.partner.max_clients ?? null;
  const full = max !== null && clients.length >= max;

  const run = async (key: string, body: Record<string, unknown>) => {
    setBusy(key);
    try {
      const res = await call<{ message?: string }>({ tenant_id: partner!.id, ...body });
      if (res.message) toast.success(res.message);
      reload();
      return true;
    } catch (e) {
      toast.error("Não deu certo", { description: (e as Error).message });
      return false;
    } finally {
      setBusy(null);
    }
  };

  const create = async () => {
    if (!form) return;
    if (!form.name.trim() || !form.admin_name.trim() || !form.admin_email.trim() || form.admin_password.length < 8) {
      return toast.error("Preencha o nome da empresa, o administrador, o e-mail e uma senha de 8 caracteres ou mais.");
    }
    const { plan_id, trial_days, ...rest } = form;
    const plan = plan_id !== NO_PLAN ? { plan_id, trial_days: Number(trial_days) || 0 } : {};
    if (await run("create", { action: "create", ...rest, ...plan })) setForm(null);
  };

  const savePlan = async () => {
    if (!planFor) return;
    const ok = await run("plan", {
      action: "set_plan", client_id: planFor.client.id,
      plan_id: planFor.plan_id === NO_PLAN ? null : planFor.plan_id, trial_days: Number(planFor.trial_days) || 0,
    });
    if (ok) {
      setPlanFor(null);
      queryClient.invalidateQueries({ queryKey: ["partner-invoices"] });
      queryClient.invalidateQueries({ queryKey: ["partner-plans"] });
    }
  };

  const planFields = (value: { plan_id: string; trial_days: string }, change: (v: { plan_id: string; trial_days: string }) => void) => (
    <div className="grid grid-cols-2 gap-3">
      <div className="space-y-1">
        <Label>Plano</Label>
        <Select value={value.plan_id} onValueChange={(v) => change({ ...value, plan_id: v })}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_PLAN}>Sem plano (sem cobrança)</SelectItem>
            {activePlans.map((p) => <SelectItem key={p.id} value={p.id}>{p.name} · {money(p.price, p.currency)} {period(p.billing_period)}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1">
        <Label>Dias de teste grátis</Label>
        <Input type="number" min={0} max={90} disabled={value.plan_id === NO_PLAN} value={value.trial_days} onChange={(e) => change({ ...value, trial_days: e.target.value })} />
      </div>
    </div>
  );

  if (!partner) {
    return (
      <AppLayout>
        <div className="p-6"><Alert><AlertTitle>Sem acesso</AlertTitle><AlertDescription>{isSuperAdmin
          ? <>Escolha o parceiro em <Link to="/admin/revenda" className="underline">Revenda</Link> e clique em Abrir painel.</>
          : "Esta tela é das empresas parceiras (revenda). Fale com o administrador do sistema."}</AlertDescription></Alert></div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="space-y-6 p-4 md:p-6">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2"><Building2 className="h-6 w-6" /> {asAdmin ? `Clientes de ${partner.name}` : "Meus clientes"}</h1>
            <p className="text-muted-foreground">Empresas que usam o sistema com a marca da {partner.name}.{asAdmin && <> <Link to="/admin/revenda" className="underline">Voltar para Revenda</Link></>}</p>
          </div>
          <div className="flex gap-2 flex-wrap">
            <Button variant="outline" disabled={!clients.length || busy !== null} onClick={() => run("brand", { action: "apply_brand" })}>
              <Palette className="h-4 w-4 mr-2" /> Aplicar minha marca a todos
            </Button>
            <Button onClick={() => setForm({ ...EMPTY })} disabled={full}><Plus className="h-4 w-4 mr-2" /> Novo cliente</Button>
          </div>
        </div>

        {data?.partner.suspended && (
          <Alert variant="destructive">
            <AlertTitle>Revenda suspensa</AlertTitle>
            <AlertDescription>A revenda foi suspensa pelo administrador do sistema. Você consulta clientes, faturas e a carteira, mas não pode criar nem alterar nada até ela ser reativada.</AlertDescription>
          </Alert>
        )}

        <Tabs defaultValue="clients">
          <TabsList>
            <TabsTrigger value="clients">Clientes</TabsTrigger>
            <TabsTrigger value="plans">Planos e preços</TabsTrigger>
            <TabsTrigger value="invoices">Faturas</TabsTrigger>
            <TabsTrigger value="wallet">Carteira</TabsTrigger>
          </TabsList>
          <TabsContent value="wallet" className="mt-4"><PartnerWalletTab partnerId={partner.id} /></TabsContent>
          <TabsContent value="plans" className="mt-4"><PartnerPlans partnerId={partner.id} /></TabsContent>
          <TabsContent value="invoices" className="mt-4"><PartnerInvoices partnerId={partner.id} /></TabsContent>
          <TabsContent value="clients" className="mt-4 space-y-6">
        <Alert>
          <Info className="h-4 w-4" />
          <AlertTitle>Como funciona</AlertTitle>
          <AlertDescription className="text-sm space-y-1">
            <p>Cada cliente recebe a sua logo e as suas cores (Marca Branca). Use <b>Entrar</b> para configurar a empresa dele como se fosse o administrador. Para voltar, clique em <b>{isSuperAdmin ? "Voltar ao super admin" : "Voltar para minha empresa"}</b> no topo.</p>
            <p>{max !== null ? `Você usa ${clients.length} de ${max} clientes do seu contrato.` : `Você tem ${clients.length} cliente(s).`} Suspender bloqueia o acesso da empresa do cliente até você reativar.</p>
          </AlertDescription>
        </Alert>

        {isLoading ? <Skeleton className="h-40 w-full" /> : clients.length === 0 ? (
          <Card><CardContent className="py-10 text-center text-muted-foreground">Nenhum cliente ainda. Crie o primeiro em <b>Novo cliente</b>.</CardContent></Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {clients.map((c) => (
              <Card key={c.id} className={c.is_active ? "" : "opacity-70"}>
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <CardTitle className="text-lg">{c.name}</CardTitle>
                    <StatusBadge status={c.is_active ? "active" : "inactive"} label={c.is_active ? "Ativo" : "Suspenso"} />
                  </div>
                  <CardDescription>{c.admin_email ?? "sem administrador"} · desde {new Date(c.created_at).toLocaleDateString("pt-BR")}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <p className="text-sm text-muted-foreground">{c.users} usuário(s) · {c.channels} canal(is)</p>
                  <p className="text-sm">
                    <span className="text-muted-foreground">Plano: </span>{c.plan_name ?? "sem plano"}
                    {c.plan_name && c.expiry_date && <span className="text-muted-foreground"> · {c.subscription_status === "trial" ? "teste até" : "vence"} {new Date(c.expiry_date).toLocaleDateString("pt-BR")}</span>}
                  </p>
                  <div className="flex gap-2 flex-wrap">
                    {/* Cores fixas: com temas de cor clara o botão primário ficava branco e sem texto visível */}
                    <Button size="sm" className="bg-emerald-600 text-white hover:bg-emerald-700" onClick={() => enter(c.id)} disabled={!c.is_active}><LogIn className="h-4 w-4 mr-1" /> Entrar</Button>
                    <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => run(c.id, { action: "set_active", client_id: c.id, is_active: !c.is_active })}>
                      {busy === c.id ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : c.is_active ? <Pause className="h-4 w-4 mr-1" /> : <Play className="h-4 w-4 mr-1" />}
                      {c.is_active ? "Suspender" : "Reativar"}
                    </Button>
                    <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => setPlanFor({ client: c, plan_id: c.plan_id ?? NO_PLAN, trial_days: "0" })}><Package className="h-4 w-4 mr-1" /> Plano</Button>
                    <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => run(c.id + "-brand", { action: "apply_brand", client_id: c.id })} title="Aplicar minha marca"><Palette className="h-4 w-4" /></Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
          </TabsContent>
        </Tabs>
      </div>

      <Dialog open={!!planFor} onOpenChange={(o) => !o && setPlanFor(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Plano de {planFor?.client.name}</DialogTitle>
            <DialogDescription>Com um plano pago, o sistema gera as faturas e o cliente paga pelo seu gateway. Trocar o plano cancela a fatura em aberto do plano antigo.</DialogDescription>
          </DialogHeader>
          {planFor && planFields(planFor, (v) => setPlanFor({ ...planFor, ...v }))}
          {activePlans.length === 0 && <p className="text-sm text-muted-foreground">Crie os seus planos na aba <b>Planos e preços</b>.</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setPlanFor(null)}>Cancelar</Button>
            <Button onClick={savePlan} disabled={busy === "plan"}>{busy === "plan" && <Loader2 className="h-4 w-4 mr-2 animate-spin" />} Salvar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Novo cliente</DialogTitle>
            <DialogDescription>A empresa nasce com a sua marca. Passe o e-mail e a senha para o administrador dela.</DialogDescription>
          </DialogHeader>
          {form && (
            <div className="space-y-3">
              {([
                ["name", "Nome da empresa", "text"], ["admin_name", "Nome do administrador", "text"], ["admin_email", "E-mail do administrador", "email"],
                ["admin_password", "Senha inicial (mínimo 8 caracteres)", "password"], ["whatsapp", "WhatsApp da empresa (opcional)", "text"],
              ] as const).map(([k, label, type]) => (
                <div key={k} className="space-y-1">
                  <Label>{label}</Label>
                  <Input type={type} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} autoComplete={type === "password" ? "new-password" : "off"} />
                </div>
              ))}
              {planFields(form, (v) => setForm({ ...form, ...v }))}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setForm(null)}>Cancelar</Button>
            <Button onClick={create} disabled={busy === "create"}>{busy === "create" && <Loader2 className="h-4 w-4 mr-2 animate-spin" />} Criar cliente</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
