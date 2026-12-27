/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Auditoria: quem fez o quê, quando e de onde. Alterações de dados (antes → depois),
 * acessos (login, falhas, bloqueios), backups, atualizações e exportações.
 */
import { Fragment, useCallback, useEffect, useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { ChevronDown, ChevronRight, Download, FileText, Loader2, RefreshCw, ShieldAlert, Trash2, Activity, X } from "lucide-react";

type Log = {
  id: string; created_at: string; action: string; entity_type: string | null; entity_id: string | null;
  user_name: string | null; user_email: string | null; tenant_name: string | null; ip_address: string | null; user_agent: string | null;
  old_data: Record<string, unknown> | null; new_data: Record<string, unknown> | null;
};

const ACTION_LABEL: Record<string, string> = {
  INSERT: "Criou", UPDATE: "Alterou", DELETE: "Excluiu", STATUS_CHANGE: "Mudou status",
  "auth.login": "Entrou no sistema", "auth.logout": "Saiu do sistema", "auth.login_failed": "Errou a senha",
  "auth.impersonate_start": "Super admin entrou como o usuário", "auth.impersonate_stop": "Super admin voltou à própria conta",
  "auth.login_blocked": "Login bloqueado (tentativas)", "auth.account_changed": "Mudou e-mail/senha",
  "backup.created": "Gerou backup", "backup.downloaded": "Baixou backup", "backup.uploaded": "Enviou backup",
  "backup.deleted": "Apagou backup", "backup.restore_started": "Iniciou restauração", "backup.restored": "Restaurou backup",
  "system.update_started": "Iniciou atualização", "system.updated": "Atualizou o sistema", "system.update_failed": "Atualização falhou",
  "audit.exported": "Exportou auditoria", SYSTEM_RESET: "Reiniciou o sistema",
};
const ACTION_GROUPS: [string, string][] = [
  ["INSERT", "Criações"], ["UPDATE", "Alterações"], ["DELETE", "Exclusões"], ["STATUS_CHANGE", "Mudanças de status"],
  ["auth.*", "Acessos (login/logout)"], ["auth.login_failed", "Senhas erradas"], ["backup.*", "Backups"], ["system.*", "Sistema e atualizações"],
];
const ENTITY_LABEL: Record<string, string> = {
  tickets: "Tickets", contacts: "Contatos", channels: "Canais", channel_menus: "Menus do canal", menu_items: "Itens de menu",
  queues: "Filas", departments: "Departamentos", tenants: "Empresas", profiles: "Usuários", user_roles: "Permissões",
  invoices: "Faturas", payments: "Pagamentos", payment_gateways: "Gateways", accounts_receivable: "Contas a receber",
  service_orders: "Vendas/OS", products: "Produtos", stores: "Lojas", cash_registers: "Caixas", fiscal_config: "Fiscal",
  crm_leads: "CRM", webhook_configs: "Webhooks", n8n_configs: "n8n", system_settings: "Configurações", broadcast_campaigns: "Disparos",
  waba_templates: "Templates", auth: "Acesso", backup: "Backup", system: "Sistema", audit: "Auditoria", pdv_permissions: "Permissões do PDV",
  contact_fields: "Campos de contato", tasks: "Tarefas", help_articles: "Central de ajuda", flows: "Fluxos", ai_configs: "IA",
  chatbot_settings: "Chatbot", evaluation_settings: "Avaliações",
};

const badgeColor = (a: string) =>
  a === "DELETE" || a.includes("failed") || a.includes("blocked") ? "bg-red-600"
    : a === "INSERT" || a === "auth.login" ? "bg-green-600"
    : a === "UPDATE" || a === "STATUS_CHANGE" ? "bg-blue-600"
    : a.startsWith("backup") || a.startsWith("system") ? "bg-purple-600" : "bg-slate-600";

const show = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v));

function Diff({ log }: { log: Log }) {
  const keys = Array.from(new Set([...Object.keys(log.old_data || {}), ...Object.keys(log.new_data || {})]));
  if (!keys.length) return <p className="text-sm text-muted-foreground">Sem detalhes.</p>;
  const both = !!log.old_data && !!log.new_data;
  return (
    <div className="space-y-2">
      <div className="grid gap-1 text-sm">
        {keys.map((k) => (
          <div key={k} className="grid grid-cols-[160px_1fr] gap-2 border-b border-border/50 py-1">
            <span className="font-mono text-xs text-muted-foreground">{k}</span>
            <span className="break-all">
              {both ? (
                <><span className="line-through text-red-600/80">{show(log.old_data?.[k])}</span> <span className="mx-1">→</span> <span className="text-green-700 dark:text-green-400">{show(log.new_data?.[k])}</span></>
              ) : show((log.new_data || log.old_data)?.[k])}
            </span>
          </div>
        ))}
      </div>
      {log.user_agent && <p className="text-xs text-muted-foreground break-all">Navegador: {log.user_agent}</p>}
    </div>
  );
}

export default function AuditLogs() {
  const { isSuperAdmin } = useAuth();
  const [filters, setFilters] = useState({ q: "", action_filter: "", entity: "", user_id: "", tenant_id: "", from: "", to: "" });
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ logs: Log[]; total: number; summary: Record<string, number> } | null>(null);
  const [options, setOptions] = useState<{ entities: string[]; users: { id: string; name: string }[] }>({ entities: [], users: [] });
  const [tenants, setTenants] = useState<{ id: string; name: string }[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const perPage = 50;

  const body = useCallback(() => Object.fromEntries(Object.entries(filters).filter(([, v]) => v)), [filters]);

  const load = useCallback(async () => {
    setBusy(true);
    const { data: res, error } = await db.functions.invoke("audit-logs", { body: { action: "list", page, per_page: perPage, ...body() } });
    setBusy(false);
    if (error || !res?.success) return toast.error(error?.message || res?.error || "Não foi possível carregar a auditoria.");
    setData(res);
  }, [page, body]);

  useEffect(() => { const t = setTimeout(load, 300); return () => clearTimeout(t); }, [load]);
  useEffect(() => {
    db.functions.invoke("audit-logs", { body: { action: "options" } }).then(({ data: r }) => r?.success && setOptions(r));
    if (isSuperAdmin) db.from("tenants").select("id, name").order("name").then(({ data: t }) => setTenants(t || []));
  }, [isSuperAdmin]);

  const set = (k: keyof typeof filters, v: string) => { setFilters((f) => ({ ...f, [k]: v === "all" ? "" : v })); setPage(1); };
  const clear = () => { setFilters({ q: "", action_filter: "", entity: "", user_id: "", tenant_id: "", from: "", to: "" }); setPage(1); };
  const active = Object.values(filters).some(Boolean);

  const exportCsv = async () => {
    setBusy(true);
    const { data: res, error } = await db.functions.invoke("audit-logs", { body: { action: "export", ...body() } });
    setBusy(false);
    if (error || !res?.success) return toast.error(error?.message || "Falha ao exportar.");
    const url = URL.createObjectURL(new Blob([res.csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = res.filename; a.click();
    URL.revokeObjectURL(url);
    toast.success(`${res.rows} registros exportados.`);
  };

  const totalPages = Math.max(1, Math.ceil((data?.total || 0) / perPage));
  const s = data?.summary || {};

  return (
    <AppLayout>
      <div className="container mx-auto p-6 space-y-6">
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2"><FileText className="h-8 w-8 text-primary" />Auditoria</h1>
            <p className="text-muted-foreground mt-1">Quem fez o quê, quando e de onde. Senhas e chaves nunca aparecem aqui.</p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={load} disabled={busy}><RefreshCw className={`h-4 w-4 mr-2 ${busy ? "animate-spin" : ""}`} />Atualizar</Button>
            <Button onClick={exportCsv} disabled={busy}><Download className="h-4 w-4 mr-2" />Exportar CSV</Button>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Card><CardContent className="pt-6 flex items-center gap-3"><Activity className="h-8 w-8 text-primary" /><div><p className="text-2xl font-bold">{s.last_24h ?? "—"}</p><p className="text-sm text-muted-foreground">Ações nas últimas 24 h</p></div></CardContent></Card>
          <Card className="cursor-pointer" onClick={() => set("action_filter", "auth.login_failed")}><CardContent className="pt-6 flex items-center gap-3"><ShieldAlert className="h-8 w-8 text-red-600" /><div><p className="text-2xl font-bold">{s.failed_logins_24h ?? "—"}</p><p className="text-sm text-muted-foreground">Senhas erradas em 24 h</p></div></CardContent></Card>
          <Card className="cursor-pointer" onClick={() => set("action_filter", "DELETE")}><CardContent className="pt-6 flex items-center gap-3"><Trash2 className="h-8 w-8 text-orange-600" /><div><p className="text-2xl font-bold">{s.deletes_24h ?? "—"}</p><p className="text-sm text-muted-foreground">Exclusões em 24 h</p></div></CardContent></Card>
        </div>

        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-base">Filtros</CardTitle></CardHeader>
          <CardContent className="grid gap-3 md:grid-cols-4">
            <div className="md:col-span-2"><Label>Buscar</Label><Input placeholder="Nome, valor, IP ou ID do registro" value={filters.q} onChange={(e) => set("q", e.target.value)} /></div>
            <div><Label>De</Label><Input type="date" value={filters.from} onChange={(e) => set("from", e.target.value)} /></div>
            <div><Label>Até</Label><Input type="date" value={filters.to} onChange={(e) => set("to", e.target.value)} /></div>
            <div>
              <Label>Ação</Label>
              <Select value={filters.action_filter || "all"} onValueChange={(v) => set("action_filter", v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="all">Todas</SelectItem>{ACTION_GROUPS.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label>Área</Label>
              <Select value={filters.entity || "all"} onValueChange={(v) => set("entity", v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="all">Todas</SelectItem>{options.entities.map((e) => <SelectItem key={e} value={e}>{ENTITY_LABEL[e] || e}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label>Usuário</Label>
              <Select value={filters.user_id || "all"} onValueChange={(v) => set("user_id", v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="all">Todos</SelectItem>{options.users.map((u) => <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            {isSuperAdmin ? (
              <div>
                <Label>Empresa</Label>
                <Select value={filters.tenant_id || "all"} onValueChange={(v) => set("tenant_id", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="all">Todas</SelectItem><SelectItem value="system">Sistema (sem empresa)</SelectItem>{tenants.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            ) : <div />}
            {active && <div className="md:col-span-4"><Button variant="ghost" size="sm" onClick={clear}><X className="h-4 w-4 mr-1" />Limpar filtros</Button></div>}
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-0 overflow-x-auto">
            {!data ? <div className="p-10 flex justify-center"><Loader2 className="h-6 w-6 animate-spin" /></div> : (
              <Table>
                <TableHeader>
                  <TableRow><TableHead className="w-8" /><TableHead>Quando</TableHead><TableHead>Quem</TableHead><TableHead>Ação</TableHead><TableHead>Área</TableHead>{isSuperAdmin && <TableHead>Empresa</TableHead>}<TableHead>IP</TableHead></TableRow>
                </TableHeader>
                <TableBody>
                  {data.logs.length === 0 && <TableRow><TableCell colSpan={7} className="text-center py-10 text-muted-foreground">Nenhum registro encontrado.</TableCell></TableRow>}
                  {data.logs.map((l) => (
                    <Fragment key={l.id}>
                      <TableRow className="cursor-pointer" onClick={() => setOpen(open === l.id ? null : l.id)}>
                        <TableCell>{open === l.id ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</TableCell>
                        <TableCell className="whitespace-nowrap text-sm">{new Date(l.created_at.replace(" ", "T") + (l.created_at.includes("Z") ? "" : "Z")).toLocaleString("pt-BR")}</TableCell>
                        <TableCell className="text-sm">{l.user_name || <span className="text-muted-foreground">Sistema</span>}{l.user_email && <div className="text-xs text-muted-foreground">{l.user_email}</div>}</TableCell>
                        <TableCell><Badge className={`${badgeColor(l.action)} text-white`}>{ACTION_LABEL[l.action] || l.action}</Badge></TableCell>
                        <TableCell className="text-sm">{ENTITY_LABEL[l.entity_type || ""] || l.entity_type}</TableCell>
                        {isSuperAdmin && <TableCell className="text-sm">{l.tenant_name || "—"}</TableCell>}
                        <TableCell className="text-xs font-mono">{l.ip_address || "—"}</TableCell>
                      </TableRow>
                      {open === l.id && (
                        <TableRow><TableCell colSpan={7} className="bg-muted/40">
                          {l.entity_id && <p className="text-xs text-muted-foreground mb-2">Registro: <span className="font-mono">{l.entity_id}</span></p>}
                          <Diff log={l} />
                        </TableCell></TableRow>
                      )}
                    </Fragment>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <div className="flex items-center justify-between text-sm text-muted-foreground flex-wrap gap-2">
          <span>{data?.total ?? 0} registros · guardados por {s.retention_days ? `${s.retention_days} dias` : "tempo ilimitado"}</span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Anterior</Button>
            <span>Página {page} de {totalPages}</span>
            <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Próxima</Button>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
