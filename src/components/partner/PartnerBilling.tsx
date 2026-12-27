/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Revenda › Meus clientes: planos e preços do parceiro e as faturas dos clientes dele
 * (partner-clients: plans, save_plan, invoices, mark_paid).
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { db } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { ALL_MODULES, isOptionalModule } from "@/hooks/useFeatureAccess";
import { toast } from "sonner";
import { CheckCircle2, Loader2, Pencil, Plus } from "lucide-react";

export type PartnerPlan = {
  id: string; name: string; description: string | null; price: number; currency: string; billing_period: "monthly" | "yearly";
  max_users: number | null; max_tickets: number | null; is_active: boolean; clients: number;
  modules: Record<string, boolean>;
};
type Payout = {
  mode: "own_gateway" | "split"; accounts: Record<string, string>; fee_percent: number | null;
  split_gateways: { gateway_name: string; name: string }[];
};
type PlansResponse = { plans: PartnerPlan[]; gateways: string[]; payout: Payout; optional_modules?: { key: string; label: string }[] };
type Invoice = {
  id: string; client_id: string; client_name: string | null; amount: number; currency: string; status: string;
  due_date: string | null; paid_at: string | null; description: string | null; gateway: string | null;
};

export async function partnerCall<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.functions.invoke("partner-clients", { body });
  if (error) throw error;
  return data as T;
}

export const money = (v: number, currency = "BRL") => v.toLocaleString("pt-BR", { style: "currency", currency });
export const period = (p: string) => (p === "yearly" ? "por ano" : "por mês");

export function usePartnerPlans(partnerId: string | undefined) {
  return useQuery({
    queryKey: ["partner-plans", partnerId],
    queryFn: () => partnerCall<PlansResponse>({ action: "plans", tenant_id: partnerId }),
    enabled: !!partnerId,
  });
}

/** Hint of what the partner types for each gateway's split account. */
const ACCOUNT_HINT: Record<string, string> = {
  asaas: "walletId da sua conta Asaas (Minha conta › Integrações)",
  stripe: "ID da sua conta conectada (acct_...)",
  openpix: "Chave Pix da sua subconta OpenPix/Woovi",
};

function PayoutCard({ partnerId, payout, ownGateways }: { partnerId: string; payout: Payout; ownGateways: string[] }) {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState(payout.mode);
  const [accounts, setAccounts] = useState<Record<string, string>>(payout.accounts ?? {});
  const [saving, setSaving] = useState(false);
  const fee = payout.fee_percent ?? 0;

  const save = async () => {
    setSaving(true);
    try {
      const res = await partnerCall<{ message: string }>({ action: "save_payout", tenant_id: partnerId, mode, accounts });
      toast.success(res.message);
      queryClient.invalidateQueries({ queryKey: ["partner-plans"] });
    } catch (e) {
      toast.error("Não deu certo", { description: (e as Error).message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-lg">Como você recebe</CardTitle>
        <CardDescription>
          Taxa da plataforma: {fee.toLocaleString("pt-BR")}% de cada fatura paga pelos seus clientes.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <Select value={mode} onValueChange={(v) => setMode(v as Payout["mode"])}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="split">Divisão automática: o cliente paga na plataforma e a sua parte cai na sua conta</SelectItem>
            <SelectItem value="own_gateway">Meu gateway: o cliente paga direto para mim</SelectItem>
          </SelectContent>
        </Select>
        {mode === "split" ? (
          payout.split_gateways.length === 0 ? (
            <p className="text-muted-foreground">A plataforma ainda não ativou um gateway com divisão automática (Asaas, Stripe ou OpenPix). Fale com o suporte.</p>
          ) : (
            <>
              <p className="text-muted-foreground">
                Informe a sua conta em pelo menos um gateway. Você recebe {(100 - fee).toLocaleString("pt-BR")}% na hora de cada pagamento.
              </p>
              {payout.split_gateways.map((g) => (
                <div key={g.gateway_name} className="space-y-1">
                  <Label>{g.name}</Label>
                  <Input
                    placeholder={ACCOUNT_HINT[g.gateway_name]}
                    value={accounts[g.gateway_name] ?? ""}
                    onChange={(e) => setAccounts({ ...accounts, [g.gateway_name]: e.target.value })}
                  />
                </div>
              ))}
            </>
          )
        ) : ownGateways.length > 0 ? (
          <p className="text-muted-foreground">Os clientes pagam pelo seu gateway: {ownGateways.join(", ")}.</p>
        ) : (
          <p className="text-muted-foreground">
            Cadastre a sua conta em <Link className="underline" to="/tenant/settings?tab=payments">Configurações › Pagamentos PDV</Link>. Sem gateway, você ainda pode dar baixa manual nas faturas.
          </p>
        )}
        <div className="flex justify-end">
          <Button onClick={save} disabled={saving}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />} Salvar</Button>
        </div>
      </CardContent>
    </Card>
  );
}

const EMPTY_PLAN = { id: "", name: "", description: "", price: "", billing_period: "monthly", max_users: "", max_tickets: "", is_active: true, modules: {} as Record<string, boolean> };
// Mapa completo (módulos comuns ligados): plano com só o opcional marcado desligaria os demais
const STANDARD_MODULES = () => Object.fromEntries(ALL_MODULES.filter((m) => !isOptionalModule(m.key)).map((m) => [m.key, true]));

export function PartnerPlans({ partnerId }: { partnerId: string }) {
  const queryClient = useQueryClient();
  const { data, isLoading } = usePartnerPlans(partnerId);
  const [form, setForm] = useState<typeof EMPTY_PLAN | null>(null);
  const [saving, setSaving] = useState(false);
  const plans = data?.plans ?? [];
  const optional = data?.optional_modules ?? [];

  const save = async () => {
    if (!form) return;
    if (!form.name.trim() || form.price === "" || Number(form.price) < 0) return toast.error("Informe o nome e o preço do plano.");
    setSaving(true);
    try {
      await partnerCall({
        action: "save_plan", tenant_id: partnerId, id: form.id || undefined, name: form.name, description: form.description || null,
        price: Number(form.price), billing_period: form.billing_period, is_active: form.is_active,
        max_users: form.max_users ? Number(form.max_users) : null, max_tickets: form.max_tickets ? Number(form.max_tickets) : null,
        ...(optional.length ? { modules: { ...STANDARD_MODULES(), ...form.modules } } : {}),
      });
      toast.success("Plano salvo.");
      setForm(null);
      queryClient.invalidateQueries({ queryKey: ["partner-plans"] });
    } catch (e) {
      toast.error("Não deu certo", { description: (e as Error).message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {data?.payout && <PayoutCard key={JSON.stringify(data.payout)} partnerId={partnerId} payout={data.payout} ownGateways={data.gateways} />}
      <div className="flex justify-end">
        <Button onClick={() => setForm({ ...EMPTY_PLAN })}><Plus className="h-4 w-4 mr-2" /> Novo plano</Button>
      </div>
      {isLoading ? <Skeleton className="h-32 w-full" /> : plans.length === 0 ? (
        <Card><CardContent className="py-10 text-center text-muted-foreground">Nenhum plano ainda. Crie os planos e preços que você vende aos seus clientes.</CardContent></Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {plans.map((p) => (
            <Card key={p.id} className={p.is_active ? "" : "opacity-60"}>
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="text-lg">{p.name}</CardTitle>
                  {!p.is_active && <Badge variant="secondary">Desativado</Badge>}
                </div>
                <CardDescription>{money(p.price, p.currency)} {period(p.billing_period)}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-sm text-muted-foreground">
                {p.description && <p>{p.description}</p>}
                <p>{p.max_users ? `Até ${p.max_users} usuários` : "Usuários sem limite do plano"} · {p.clients} cliente(s)</p>
                {optional.filter((m) => p.modules?.[m.key]).map((m) => <Badge key={m.key} variant="outline">Inclui {m.label}</Badge>)}
                <Button size="sm" variant="outline" onClick={() => setForm({
                  id: p.id, name: p.name, description: p.description ?? "", price: String(p.price), billing_period: p.billing_period,
                  max_users: p.max_users ? String(p.max_users) : "", max_tickets: p.max_tickets ? String(p.max_tickets) : "", is_active: p.is_active,
                  modules: p.modules ?? {},
                })}><Pencil className="h-4 w-4 mr-1" /> Editar</Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{form?.id ? "Editar plano" : "Novo plano"}</DialogTitle>
            <DialogDescription>O preço que você cobra do cliente. A mudança de preço vale a partir da próxima fatura.</DialogDescription>
          </DialogHeader>
          {form && (
            <div className="space-y-3">
              <div className="space-y-1"><Label>Nome</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              <div className="space-y-1"><Label>Descrição (opcional)</Label><Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1"><Label>Preço (R$)</Label><Input type="number" min={0} step="0.01" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></div>
                <div className="space-y-1">
                  <Label>Cobrança</Label>
                  <Select value={form.billing_period} onValueChange={(v) => setForm({ ...form, billing_period: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="monthly">Mensal</SelectItem><SelectItem value="yearly">Anual</SelectItem></SelectContent>
                  </Select>
                </div>
                <div className="space-y-1"><Label>Limite de usuários</Label><Input type="number" min={1} placeholder="Sem limite" value={form.max_users} onChange={(e) => setForm({ ...form, max_users: e.target.value })} /></div>
                <div className="space-y-1"><Label>Limite de atendimentos</Label><Input type="number" min={1} placeholder="Sem limite" value={form.max_tickets} onChange={(e) => setForm({ ...form, max_tickets: e.target.value })} /></div>
              </div>
              <div className="flex items-center justify-between"><Label>Plano ativo (aparece para escolher)</Label><Switch checked={form.is_active} onCheckedChange={(v) => setForm({ ...form, is_active: v })} /></div>
              {optional.map((m) => (
                <div key={m.key} className="flex items-center justify-between">
                  <Label htmlFor={`mod-${m.key}`}>Incluir o módulo {m.label}</Label>
                  <Switch id={`mod-${m.key}`} checked={!!form.modules[m.key]} onCheckedChange={(v) => setForm({ ...form, modules: { ...form.modules, [m.key]: v } })} />
                </div>
              ))}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setForm(null)}>Cancelar</Button>
            <Button onClick={save} disabled={saving}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />} Salvar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const STATUS: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  pending: { label: "Em aberto", variant: "secondary" },
  overdue: { label: "Vencida", variant: "destructive" },
  pending_verification: { label: "Em análise", variant: "outline" },
  paid: { label: "Paga", variant: "default" },
  cancelled: { label: "Cancelada", variant: "outline" },
};

export function PartnerInvoices({ partnerId }: { partnerId: string }) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ["partner-invoices", partnerId],
    queryFn: () => partnerCall<{ invoices: Invoice[] }>({ action: "invoices", tenant_id: partnerId }),
  });
  const invoices = data?.invoices ?? [];
  const open = invoices.filter((i) => ["pending", "overdue"].includes(i.status)).reduce((s, i) => s + i.amount, 0);
  const paidMonth = invoices.filter((i) => i.status === "paid" && i.paid_at && new Date(i.paid_at).getMonth() === new Date().getMonth()
    && new Date(i.paid_at).getFullYear() === new Date().getFullYear()).reduce((s, i) => s + i.amount, 0);

  const markPaid = async (inv: Invoice) => {
    setBusy(inv.id);
    try {
      const res = await partnerCall<{ message: string }>({ action: "mark_paid", tenant_id: partnerId, invoice_id: inv.id });
      toast.success(res.message);
      queryClient.invalidateQueries({ queryKey: ["partner-invoices"] });
      queryClient.invalidateQueries({ queryKey: ["partner-clients"] });
    } catch (e) {
      toast.error("Não deu certo", { description: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Card><CardHeader className="pb-1"><CardDescription>Em aberto</CardDescription><CardTitle className="text-2xl">{money(open)}</CardTitle></CardHeader></Card>
        <Card><CardHeader className="pb-1"><CardDescription>Recebido neste mês</CardDescription><CardTitle className="text-2xl">{money(paidMonth)}</CardTitle></CardHeader></Card>
      </div>
      {isLoading ? <Skeleton className="h-32 w-full" /> : invoices.length === 0 ? (
        <Card><CardContent className="py-10 text-center text-muted-foreground">Nenhuma fatura ainda. Elas aparecem quando um cliente tem um plano pago.</CardContent></Card>
      ) : (
        <Card>
          <Table>
            <TableHeader>
              <TableRow><TableHead>Cliente</TableHead><TableHead>Valor</TableHead><TableHead>Vencimento</TableHead><TableHead>Situação</TableHead><TableHead /></TableRow>
            </TableHeader>
            <TableBody>
              {invoices.map((i) => {
                const st = STATUS[i.status] ?? { label: i.status, variant: "outline" as const };
                return (
                  <TableRow key={i.id}>
                    <TableCell><div className="font-medium">{i.client_name ?? "—"}</div><div className="text-xs text-muted-foreground">{i.description}</div></TableCell>
                    <TableCell>{money(i.amount, i.currency)}</TableCell>
                    <TableCell>{i.due_date ? new Date(i.due_date).toLocaleDateString("pt-BR") : "—"}</TableCell>
                    <TableCell><Badge variant={st.variant}>{st.label}</Badge></TableCell>
                    <TableCell className="text-right">
                      {["pending", "overdue", "pending_verification"].includes(i.status) && (
                        <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => markPaid(i)} title="Recebeu por fora (dinheiro, transferência)? Dê baixa aqui.">
                          {busy === i.id ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <CheckCircle2 className="h-4 w-4 mr-1" />} Recebi
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      )}
    </div>
  );
}
