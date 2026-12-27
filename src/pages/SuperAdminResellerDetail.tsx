/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Super admin › Revenda › Ficha do revendedor (/admin/revenda/<id>): dados e regras, clientes (com mover
 * para outro revendedor e vincular empresa existente), ganhos mês a mês, carteira, histórico e anotações
 * internas. Também suspende/reativa a revenda e entra na empresa do revendedor (reseller-admin).
 */
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { db } from "@/lib/db";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { StatusBadge } from "@/components/common/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ResellerSettingsDialog, resellerCall, OPTIONAL_MODULES } from "@/components/admin/ResellerSettingsDialog";
import { enterAs } from "@/components/admin/Impersonation";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { ArrowLeft, ArrowRightLeft, ExternalLink, Link2, Loader2, LogIn, Pause, Pencil, Play, Store, Trash2 } from "lucide-react";

type Client = {
  id: string; name: string; is_active: boolean; subscription_status: string | null; expiry_date: string | null; created_at: string;
  users: number; plan_name: string | null; plan_price: number | null; plan_period: string | null; held: boolean; wallet_held: boolean;
  overdue: number; overdue_amount: number;
};
type Detail = {
  partner: {
    id: string; name: string; is_active: boolean; created_at: string; whatsapp: string | null; cnpj_cpf: string | null; city: string | null;
    state: string | null; custom_domain: string | null; admin_name: string | null; admin_email: string | null; max_clients: number | null;
    fee_percent: number | null; payout_mode: string; grace_days: number | null; low_balance: number | null; default_grace_days: number;
    default_low_balance: number; allowed_modules: string[]; suspended_at: string | null;
    wallet: { applies: boolean; balance: number; empty_since: string | null };
  };
  mrr: number;
  clients: Client[];
  months: Record<string, number>;
  wallet_entries: { kind: string; amount: number; balance_after: number; description: string | null; created_at: string }[];
  history: { action: string; data: Record<string, unknown> | null; created_at: string; user_name: string | null }[];
  notes: { id: string; body: string; created_at: string; user_name: string | null }[];
};

const money = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const date = (v: string | null) => (v ? new Date(v.replace(" ", "T") + (v.includes("Z") || v.includes("+") ? "" : "Z")).toLocaleDateString("pt-BR") : "—");
const dateTime = (v: string) => new Date(v.replace(" ", "T") + (v.includes("Z") || v.includes("+") ? "" : "Z")).toLocaleString("pt-BR");
const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** O que cada registro do histórico quer dizer, em português. */
const ACTIONS: Record<string, string> = {
  "partner.client_created": "Cliente criado",
  "partner.client_activated": "Cliente reativado",
  "partner.client_suspended": "Cliente suspenso",
  "partner.client_plan": "Plano do cliente alterado",
  "partner.brand_applied": "Marca aplicada aos clientes",
  "partner.plan_saved": "Plano salvo",
  "partner.invoice_paid": "Fatura marcada como paga",
  "partner.payout_saved": "Forma de recebimento alterada",
  "partner.wallet_topup_requested": "Recarga da carteira pedida",
  "partner.wallet_adjusted": "Saldo da carteira ajustado",
  "reseller.settings_saved": "Regras da revenda alteradas",
  "reseller.suspended": "Revenda suspensa",
  "reseller.reactivated": "Revenda reativada",
  "reseller.client_moved": "Cliente movido de revendedor",
};
const WALLET_KIND: Record<string, string> = { topup: "Recarga", fee: "Taxa", adjustment: "Ajuste" };

function clientStatus(c: Client) {
  if (c.held) return <StatusBadge label="Suspenso com a revenda" tone="danger" />;
  if (c.wallet_held) return <StatusBadge label="Suspenso pela carteira" tone="danger" />;
  if (!c.is_active || c.subscription_status === "suspended") return <StatusBadge label="Suspenso" tone="danger" />;
  if (c.subscription_status === "trial") return <StatusBadge label="Em teste" tone="warning" />;
  return <StatusBadge status="active" label="Ativo" />;
}

export default function SuperAdminResellerDetail() {
  const { id = "" } = useParams();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [suspendOpen, setSuspendOpen] = useState(false);
  const [withClients, setWithClients] = useState(false);
  const [moving, setMoving] = useState<{ client: { id: string; name: string }; to: string } | null>(null);
  const [linking, setLinking] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-reseller", id],
    queryFn: () => resellerCall<Detail>({ action: "detail", partner_id: id }),
    enabled: !!id,
  });
  // Outros revendedores (destino ao mover) e empresas sem revendedor (para vincular)
  const { data: tenants = [] } = useQuery({
    queryKey: ["admin-reseller-targets"],
    queryFn: async () => {
      const { data, error } = await db.from("tenants").select("id, name, is_partner, parent_tenant_id").order("name");
      if (error) throw error;
      return (data ?? []) as { id: string; name: string; is_partner: boolean; parent_tenant_id: string | null }[];
    },
  });
  const otherPartners = tenants.filter((t) => t.is_partner && t.id !== id);
  const direct = tenants.filter((t) => !t.is_partner && !t.parent_tenant_id);

  const reload = () => {
    queryClient.invalidateQueries({ queryKey: ["admin-reseller", id] });
    queryClient.invalidateQueries({ queryKey: ["admin-reseller-targets"] });
    queryClient.invalidateQueries({ queryKey: ["admin-resellers"] });
    queryClient.invalidateQueries({ queryKey: ["admin-reseller-overview"] });
  };

  const run = async (key: string, body: Record<string, unknown>) => {
    setBusy(key);
    try {
      const res = await resellerCall<{ message?: string }>(body);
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

  if (isLoading) {
    return <AppLayout><div className="space-y-4 p-6"><Skeleton className="h-10 w-1/3" /><Skeleton className="h-40 w-full" /></div></AppLayout>;
  }
  if (error || !data) {
    return (
      <AppLayout>
        <div className="p-6"><Alert><AlertTitle>Revendedor não encontrado</AlertTitle><AlertDescription><Link to="/admin/revenda" className="underline">Voltar para Revenda</Link></AlertDescription></Alert></div>
      </AppLayout>
    );
  }

  const p = data.partner;
  const months = Object.entries(data.months).map(([k, v]) => ({ month: `${MONTHS[Number(k.slice(5, 7)) - 1]}/${k.slice(2, 4)}`, value: v }));
  const earnedYear = Object.values(data.months).reduce((a, b) => a + b, 0);
  const overdue = data.clients.reduce((a, c) => ({ n: a.n + c.overdue, v: a.v + c.overdue_amount }), { n: 0, v: 0 });
  const active = data.clients.filter((c) => !c.held && !c.wallet_held && c.is_active && c.subscription_status !== "suspended").length;

  return (
    <AppLayout>
      <div className="space-y-6 p-4 md:p-6">
        <PageHeader
          icon={Store}
          title={p.name}
          description={<><Link to="/admin/revenda" className="inline-flex items-center gap-1 underline"><ArrowLeft className="h-3 w-3" /> Revenda</Link> · revendedor desde {date(p.created_at)}</>}
          actions={
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" asChild><Link to={`/partner/clients?parceiro=${p.id}`}><ExternalLink className="mr-2 h-4 w-4" /> Abrir painel</Link></Button>
              <Button variant="outline" onClick={() => enterAs({ tenant_id: p.id })}><LogIn className="mr-2 h-4 w-4" /> Entrar na empresa</Button>
              <Button variant="outline" onClick={() => setEditing(true)}><Pencil className="mr-2 h-4 w-4" /> Regras</Button>
              {p.suspended_at
                ? <Button disabled={busy !== null} onClick={() => run("reactivate", { action: "reactivate", partner_id: p.id })}><Play className="mr-2 h-4 w-4" /> Reativar revenda</Button>
                : <Button variant="destructive" onClick={() => { setWithClients(false); setSuspendOpen(true); }}><Pause className="mr-2 h-4 w-4" /> Suspender revenda</Button>}
            </div>
          }
        />

        {p.suspended_at && (
          <Alert variant="destructive">
            <AlertTitle>Revenda suspensa desde {date(p.suspended_at)}</AlertTitle>
            <AlertDescription>O revendedor só consulta o painel: não cria clientes, não muda planos e não suspende ninguém. Clique em Reativar revenda para liberar.</AlertDescription>
          </Alert>
        )}

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card><CardContent className="p-4"><p className="text-sm text-muted-foreground">Clientes ativos</p><p className="text-2xl font-bold">{active} de {data.clients.length}{p.max_clients != null && <span className="text-base font-normal text-muted-foreground"> · limite {p.max_clients}</span>}</p></CardContent></Card>
          <Card><CardContent className="p-4"><p className="text-sm text-muted-foreground">Faturamento mensal dos clientes</p><p className="text-2xl font-bold">{money(data.mrr)}</p></CardContent></Card>
          <Card><CardContent className="p-4"><p className="text-sm text-muted-foreground">Faturas vencidas dos clientes</p><p className="text-2xl font-bold">{overdue.n} · {money(overdue.v)}</p></CardContent></Card>
          <Card><CardContent className="p-4"><p className="text-sm text-muted-foreground">Seus ganhos (12 meses)</p><p className="text-2xl font-bold">{money(earnedYear)}</p></CardContent></Card>
        </div>

        <Tabs defaultValue="summary">
          <TabsList className="flex-wrap h-auto">
            <TabsTrigger value="summary">Resumo</TabsTrigger>
            <TabsTrigger value="clients">Clientes ({data.clients.length})</TabsTrigger>
            <TabsTrigger value="earnings">Ganhos</TabsTrigger>
            <TabsTrigger value="wallet">Carteira</TabsTrigger>
            <TabsTrigger value="history">Histórico</TabsTrigger>
            <TabsTrigger value="notes">Anotações ({data.notes.length})</TabsTrigger>
          </TabsList>

          <TabsContent value="summary" className="mt-4 grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader><CardTitle className="text-base">Dados do revendedor</CardTitle></CardHeader>
              <CardContent className="space-y-1 text-sm">
                <p><span className="text-muted-foreground">Administrador: </span>{p.admin_name ?? "—"} {p.admin_email && <>· {p.admin_email}</>}</p>
                <p><span className="text-muted-foreground">WhatsApp: </span>{p.whatsapp || "—"}</p>
                <p><span className="text-muted-foreground">CNPJ/CPF: </span>{p.cnpj_cpf || "—"}</p>
                <p><span className="text-muted-foreground">Cidade: </span>{[p.city, p.state].filter(Boolean).join(" / ") || "—"}</p>
                <p><span className="text-muted-foreground">Domínio próprio: </span>{p.custom_domain || "—"}</p>
                <p><span className="text-muted-foreground">Empresa: </span>{p.is_active ? "ativa" : "inativa"}</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle className="text-base">Regras da revenda</CardTitle></CardHeader>
              <CardContent className="space-y-1 text-sm">
                <p><span className="text-muted-foreground">Limite de clientes: </span>{p.max_clients ?? "sem limite"}</p>
                <p><span className="text-muted-foreground">Taxa da plataforma: </span>{p.fee_percent ? `${p.fee_percent}%` : "sem taxa"}</p>
                <p><span className="text-muted-foreground">Recebimento: </span>{p.payout_mode === "split" ? "divisão automática" : "gateway do revendedor"}</p>
                {p.wallet.applies && <>
                  <p><span className="text-muted-foreground">Carteira: </span>{money(p.wallet.balance)}{p.wallet.empty_since && <> · zerada desde {date(p.wallet.empty_since)}</>}</p>
                  <p><span className="text-muted-foreground">Prazo com saldo zerado: </span>{p.grace_days ?? p.default_grace_days} dias · aviso abaixo de {money(p.low_balance ?? p.default_low_balance)}</p>
                </>}
                <p><span className="text-muted-foreground">Módulos opcionais liberados: </span>{OPTIONAL_MODULES.filter((m) => p.allowed_modules.includes(m.key)).map((m) => m.label).join(", ") || "nenhum"}</p>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="clients" className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Select value={linking ?? ""} onValueChange={setLinking}>
                <SelectTrigger className="w-[280px]" aria-label="Empresa para vincular"><SelectValue placeholder="Empresa sem revendedor" /></SelectTrigger>
                <SelectContent>{direct.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}</SelectContent>
              </Select>
              <Button variant="outline" disabled={!linking || busy !== null}
                onClick={async () => { if (await run("link", { action: "move_client", client_id: linking, to_partner_id: p.id })) setLinking(null); }}>
                <Link2 className="mr-2 h-4 w-4" /> Vincular a este revendedor
              </Button>
            </div>
            <Card>
              <CardContent className="p-0">
                {!data.clients.length ? <p className="p-6 text-sm text-muted-foreground">Este revendedor ainda não tem clientes.</p> : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Cliente</TableHead><TableHead>Plano</TableHead><TableHead>Vencimento</TableHead><TableHead>Usuários</TableHead>
                        <TableHead>Vencidas</TableHead><TableHead>Situação</TableHead><TableHead className="text-right">Ações</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.clients.map((c) => (
                        <TableRow key={c.id}>
                          <TableCell className="font-medium">{c.name}<p className="text-xs text-muted-foreground">desde {date(c.created_at)}</p></TableCell>
                          <TableCell>{c.plan_name ? <>{c.plan_name}<p className="text-xs text-muted-foreground">{money(c.plan_price ?? 0)} {c.plan_period === "yearly" ? "por ano" : "por mês"}</p></> : <span className="text-muted-foreground">sem plano</span>}</TableCell>
                          <TableCell>{date(c.expiry_date)}</TableCell>
                          <TableCell>{c.users}</TableCell>
                          <TableCell>{c.overdue ? <StatusBadge label={`${c.overdue} · ${money(c.overdue_amount)}`} tone="danger" /> : "—"}</TableCell>
                          <TableCell>{clientStatus(c)}</TableCell>
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-2">
                              <Button size="sm" variant="outline" onClick={() => enterAs({ tenant_id: c.id })}><LogIn className="mr-1 h-4 w-4" /> Entrar</Button>
                              <Button size="sm" variant="outline" onClick={() => setMoving({ client: c, to: "" })}><ArrowRightLeft className="mr-1 h-4 w-4" /> Mover</Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="earnings" className="mt-4">
            <Card>
              <CardHeader><CardTitle className="text-base">Seus ganhos com este revendedor, mês a mês</CardTitle></CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={months}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="month" fontSize={12} />
                    <YAxis fontSize={12} tickFormatter={(v) => `R$ ${v}`} width={70} />
                    <Tooltip formatter={(v: number) => money(v)} labelFormatter={(l) => `Mês ${l}`} />
                    <Bar dataKey="value" name="Ganhos" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="wallet" className="mt-4">
            <Card>
              <CardContent className="p-0">
                {!p.wallet.applies && <p className="p-4 text-sm text-muted-foreground">Este revendedor não usa a carteira pré-paga (sem taxa ou na divisão automática).</p>}
                {data.wallet_entries.length > 0 && (
                  <Table>
                    <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Tipo</TableHead><TableHead>Descrição</TableHead><TableHead className="text-right">Valor</TableHead><TableHead className="text-right">Saldo</TableHead></TableRow></TableHeader>
                    <TableBody>
                      {data.wallet_entries.map((e, i) => (
                        <TableRow key={i}>
                          <TableCell>{dateTime(e.created_at)}</TableCell>
                          <TableCell>{WALLET_KIND[e.kind] ?? e.kind}</TableCell>
                          <TableCell>{e.description ?? "—"}</TableCell>
                          <TableCell className={`text-right tabular-nums ${e.amount < 0 ? "text-destructive" : ""}`}>{money(e.amount)}</TableCell>
                          <TableCell className="text-right tabular-nums">{money(e.balance_after)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
                {p.wallet.applies && !data.wallet_entries.length && <p className="p-4 text-sm text-muted-foreground">Sem movimentos na carteira.</p>}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="history" className="mt-4">
            <Card>
              <CardContent className="p-0">
                {!data.history.length ? <p className="p-6 text-sm text-muted-foreground">Nada registrado ainda.</p> : (
                  <Table>
                    <TableHeader><TableRow><TableHead>Quando</TableHead><TableHead>O que aconteceu</TableHead><TableHead>Quem</TableHead></TableRow></TableHeader>
                    <TableBody>
                      {data.history.map((h, i) => (
                        <TableRow key={i}>
                          <TableCell className="whitespace-nowrap">{dateTime(h.created_at)}</TableCell>
                          <TableCell>{ACTIONS[h.action] ?? h.action}{typeof h.data?.client === "string" && <span className="text-muted-foreground"> · {h.data.client}</span>}</TableCell>
                          <TableCell>{h.user_name ?? "Sistema"}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="notes" className="mt-4 space-y-3">
            <Card>
              <CardContent className="space-y-2 p-4">
                <Label htmlFor="reseller-note">Nova anotação (só você vê)</Label>
                <Textarea id="reseller-note" rows={3} maxLength={5000} placeholder="Ex.: contrato renovado, combinado de comissão, contato do responsável..." value={note} onChange={(e) => setNote(e.target.value)} />
                <div className="flex justify-end">
                  <Button disabled={!note.trim() || busy !== null} onClick={async () => { if (await run("note", { action: "add_note", partner_id: p.id, body: note })) setNote(""); }}>
                    {busy === "note" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Salvar anotação
                  </Button>
                </div>
              </CardContent>
            </Card>
            {data.notes.map((n) => (
              <Card key={n.id}>
                <CardContent className="flex items-start justify-between gap-3 p-4">
                  <div>
                    <p className="whitespace-pre-wrap text-sm">{n.body}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{dateTime(n.created_at)}{n.user_name && ` · ${n.user_name}`}</p>
                  </div>
                  <Button size="icon" variant="ghost" aria-label="Apagar anotação" disabled={busy !== null}
                    onClick={() => window.confirm("Apagar esta anotação?") && run("del-" + n.id, { action: "delete_note", note_id: n.id })}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </CardContent>
              </Card>
            ))}
          </TabsContent>
        </Tabs>
      </div>

      <ResellerSettingsDialog
        open={editing}
        onOpenChange={setEditing}
        rules={{ id: p.id, name: p.name, max_clients: p.max_clients, fee_percent: p.fee_percent, payout_mode: p.payout_mode, grace_days: p.grace_days, low_balance: p.low_balance, allowed_modules: p.allowed_modules }}
        onSaved={reload}
      />

      <Dialog open={suspendOpen} onOpenChange={setSuspendOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Suspender a revenda de {p.name}</DialogTitle>
            <DialogDescription>O revendedor continua vendo o painel, mas não cria clientes nem altera nada até você reativar.</DialogDescription>
          </DialogHeader>
          <div className="flex items-start gap-2">
            <Checkbox id="suspend-clients" checked={withClients} onCheckedChange={(v) => setWithClients(v === true)} />
            <Label htmlFor="suspend-clients" className="font-normal leading-snug">Suspender também os {data.clients.length} cliente(s) dele. Ao reativar a revenda, cada cliente volta à situação que tinha.</Label>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSuspendOpen(false)}>Cancelar</Button>
            <Button variant="destructive" disabled={busy !== null}
              onClick={async () => { if (await run("suspend", { action: "suspend", partner_id: p.id, suspend_clients: withClients })) setSuspendOpen(false); }}>
              {busy === "suspend" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Suspender
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!moving} onOpenChange={(o) => !o && setMoving(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Mover {moving?.client.name}</DialogTitle>
            <DialogDescription>O plano deste revendedor deixa de valer: o cliente fica sem plano e as faturas em aberto dele são canceladas. Depois, o novo revendedor define o plano.</DialogDescription>
          </DialogHeader>
          {moving && (
            <Select value={moving.to} onValueChange={(v) => setMoving({ ...moving, to: v })}>
              <SelectTrigger aria-label="Revendedor de destino"><SelectValue placeholder="Para onde mover" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="direct">Sem revendedor (atendido direto por você)</SelectItem>
                {otherPartners.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setMoving(null)}>Cancelar</Button>
            <Button disabled={!moving?.to || busy !== null}
              onClick={async () => { if (moving && await run("move", { action: "move_client", client_id: moving.client.id, to_partner_id: moving.to === "direct" ? null : moving.to })) setMoving(null); }}>
              {busy === "move" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Mover
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
