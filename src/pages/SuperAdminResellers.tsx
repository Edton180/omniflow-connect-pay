/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Super admin › Revenda: empresas parceiras (revendedores), quantos clientes cada uma tem, taxa da
 * plataforma, modo de recebimento e saldo da carteira. Daqui o super admin torna uma empresa parceira,
 * muda limite e taxa, desliga a revenda e abre o painel do parceiro (/partner/clients?parceiro=<id>).
 */
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { db } from "@/lib/db";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { StatusBadge } from "@/components/common/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import { ExternalLink, Info, Loader2, Pencil, Plus, Store } from "lucide-react";

type Tenant = {
  id: string; name: string; is_active: boolean; is_partner: boolean; parent_tenant_id: string | null;
  partner_max_clients: number | null; partner_fee_percent: number | null; partner_payout_mode: string | null;
  partner_wallet_balance: number | null; partner_wallet_empty_since: string | null;
};
type Form = { id: string; max: string; fee: string; isNew: boolean };

const money = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export default function SuperAdminResellers() {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);

  const { data: tenants = [], isLoading } = useQuery({
    queryKey: ["admin-resellers"],
    queryFn: async () => {
      const { data, error } = await db.from("tenants")
        .select("id, name, is_active, is_partner, parent_tenant_id, partner_max_clients, partner_fee_percent, partner_payout_mode, partner_wallet_balance, partner_wallet_empty_since")
        .order("name");
      if (error) throw error;
      return (data ?? []) as Tenant[];
    },
  });

  // Ganhos da plataforma (seus) com cada parceiro: taxa da carteira + parte da divisão automática
  const { data: earnings = {} } = useQuery({
    queryKey: ["admin-reseller-earnings"],
    queryFn: async () => {
      const { data, error } = await db.functions.invoke("partner-earnings");
      if (error) throw error;
      return (data?.earnings ?? {}) as Record<string, { month: number; total: number }>;
    },
  });
  const earned = (id: string) => earnings[id] ?? { month: 0, total: 0 };
  const totals = Object.values(earnings).reduce((a, e) => ({ month: a.month + e.month, total: a.total + e.total }), { month: 0, total: 0 });

  const partners = tenants.filter((t) => t.is_partner);
  const clientsOf = useMemo(() => {
    const n: Record<string, number> = {};
    for (const t of tenants) if (t.parent_tenant_id) n[t.parent_tenant_id] = (n[t.parent_tenant_id] ?? 0) + 1;
    return n;
  }, [tenants]);
  // Pode virar parceira: empresa que ainda não é parceira nem cliente de um parceiro
  const candidates = tenants.filter((t) => !t.is_partner && !t.parent_tenant_id);

  const save = async (id: string, changes: Record<string, unknown>, message: string) => {
    setSaving(true);
    try {
      const { error } = await db.from("tenants").update(changes).eq("id", id);
      if (error) throw error;
      toast.success(message);
      queryClient.invalidateQueries({ queryKey: ["admin-resellers"] });
      return true;
    } catch (e) {
      toast.error("Não deu certo", { description: (e as Error).message });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const submit = async () => {
    if (!form?.id) return toast.error("Escolha a empresa.");
    const max = form.max.trim() === "" ? null : parseInt(form.max, 10);
    const fee = form.fee.trim() === "" ? null : Number(form.fee);
    if ((max !== null && (isNaN(max) || max < 0)) || (fee !== null && (isNaN(fee) || fee < 0 || fee > 100))) {
      return toast.error("Limite deve ser um número inteiro e a taxa, entre 0 e 100%.");
    }
    const ok = await save(form.id, { is_partner: true, partner_max_clients: max, partner_fee_percent: fee },
      form.isNew ? "Empresa agora é parceira. O administrador dela vê Revenda › Meus clientes no menu." : "Parceiro atualizado.");
    if (ok) setForm(null);
  };

  const turnOff = (t: Tenant) => {
    if ((clientsOf[t.id] ?? 0) > 0 && !window.confirm(`${t.name} tem ${clientsOf[t.id]} cliente(s). Os clientes continuam funcionando, mas o parceiro perde o painel de revenda. Desligar?`)) return;
    save(t.id, { is_partner: false }, "Revenda desligada para esta empresa.");
  };

  const payoutLabel = (t: Tenant) => (t.partner_payout_mode === "split" ? "Divisão automática" : "Gateway do parceiro");

  return (
    <AppLayout>
      <div className="space-y-6 p-4 md:p-6">
        <PageHeader
          icon={Store}
          title="Revenda"
          description="Empresas parceiras que revendem o sistema com a marca delas, os clientes de cada uma, a taxa da plataforma e a carteira."
          actions={<Button onClick={() => setForm({ id: "", max: "", fee: "", isNew: true })}><Plus className="mr-2 h-4 w-4" /> Nova empresa parceira</Button>}
        />

        <Alert>
          <Info className="h-4 w-4" />
          <AlertDescription className="text-sm">
            A empresa parceira cria e administra as empresas-clientes dela em <b>Revenda › Meus clientes</b>, com planos e preços próprios.
            A taxa da plataforma é a porcentagem de cada fatura paga pelos clientes do parceiro: na divisão automática ela já sai no gateway;
            com o gateway do parceiro, é debitada da carteira pré-paga. Use <b>Abrir painel</b> para ver os clientes, faturas e a carteira de um
            parceiro e ajustar o saldo.
          </AlertDescription>
        </Alert>

        <div className="grid gap-4 sm:grid-cols-3">
          <Card><CardContent className="p-4"><p className="text-sm text-muted-foreground">Seus ganhos com a revenda neste mês</p><p className="text-2xl font-bold">{money(totals.month)}</p></CardContent></Card>
          <Card><CardContent className="p-4"><p className="text-sm text-muted-foreground">Seus ganhos com a revenda (total)</p><p className="text-2xl font-bold">{money(totals.total)}</p></CardContent></Card>
          <Card><CardContent className="p-4"><p className="text-sm text-muted-foreground">Empresas parceiras · clientes delas</p><p className="text-2xl font-bold">{partners.length} · {partners.reduce((n, t) => n + (clientsOf[t.id] ?? 0), 0)}</p></CardContent></Card>
        </div>

        <Card>
          <CardContent className="p-0">
            {isLoading ? (
              <div className="space-y-2 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
            ) : !partners.length ? (
              <p className="p-6 text-sm text-muted-foreground">Nenhuma empresa parceira ainda. Clique em <b>Nova empresa parceira</b> para começar.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Empresa</TableHead>
                    <TableHead>Clientes</TableHead>
                    <TableHead>Taxa</TableHead>
                    <TableHead>Recebimento</TableHead>
                    <TableHead>Carteira</TableHead>
                    <TableHead className="text-right whitespace-nowrap" title="No mês · no total">Seus ganhos</TableHead>
                    <TableHead>Situação</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {partners.map((t) => {
                    const fee = Number(t.partner_fee_percent ?? 0);
                    const wallet = t.partner_payout_mode !== "split" && fee > 0;
                    const balance = Number(t.partner_wallet_balance ?? 0);
                    return (
                      <TableRow key={t.id}>
                        <TableCell className="font-medium">{t.name}</TableCell>
                        <TableCell>{clientsOf[t.id] ?? 0}{t.partner_max_clients != null ? ` de ${t.partner_max_clients}` : ""}</TableCell>
                        <TableCell>{fee ? `${fee}%` : "—"}</TableCell>
                        <TableCell>{payoutLabel(t)}</TableCell>
                        <TableCell>
                          {wallet
                            ? <StatusBadge label={money(balance)} tone={balance <= 0 ? "danger" : balance < 50 ? "warning" : "success"} />
                            : <span className="text-muted-foreground">Não usa</span>}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{money(earned(t.id).month)} · <span className="text-muted-foreground">{money(earned(t.id).total)}</span></TableCell>
                        <TableCell><StatusBadge status={t.is_active ? "active" : "inactive"} label={t.is_active ? "Ativa" : "Inativa"} /></TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-2">
                            <Button size="sm" variant="outline" asChild>
                              <Link to={`/partner/clients?parceiro=${t.id}`}><ExternalLink className="mr-1 h-4 w-4" /> Abrir painel</Link>
                            </Button>
                            <Button size="sm" variant="outline" aria-label={`Editar ${t.name}`}
                              onClick={() => setForm({ id: t.id, max: t.partner_max_clients?.toString() ?? "", fee: t.partner_fee_percent?.toString() ?? "", isNew: false })}>
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button size="sm" variant="ghost" className="text-destructive" disabled={saving} onClick={() => turnOff(t)}>Desligar</Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{form?.isNew ? "Nova empresa parceira" : "Editar parceiro"}</DialogTitle>
            <DialogDescription>O administrador da empresa parceira passa a ver Revenda › Meus clientes no menu dele.</DialogDescription>
          </DialogHeader>
          {form && (
            <div className="space-y-4">
              {form.isNew ? (
                <div className="space-y-1">
                  <Label>Empresa</Label>
                  <Select value={form.id} onValueChange={(v) => setForm({ ...form, id: v })}>
                    <SelectTrigger><SelectValue placeholder="Escolha a empresa" /></SelectTrigger>
                    <SelectContent>
                      {candidates.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">Para cadastrar uma empresa nova, crie-a antes em Todas Empresas.</p>
                </div>
              ) : (
                <p className="text-sm font-medium">{tenants.find((t) => t.id === form.id)?.name}</p>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="reseller-max">Limite de clientes</Label>
                  <Input id="reseller-max" type="number" min={0} placeholder="Sem limite" value={form.max} onChange={(e) => setForm({ ...form, max: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="reseller-fee">Taxa da plataforma (%)</Label>
                  <Input id="reseller-fee" type="number" min={0} max={100} step="0.1" placeholder="0" value={form.fee} onChange={(e) => setForm({ ...form, fee: e.target.value })} />
                </div>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setForm(null)}>Cancelar</Button>
            <Button onClick={submit} disabled={saving}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Salvar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
