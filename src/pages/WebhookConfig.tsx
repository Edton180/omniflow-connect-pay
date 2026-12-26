/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Integrações › Config. Webhooks: webhooks de saída. O sistema avisa um endereço
 * seu (ERP, Make, Zapier, n8n, sistema próprio) quando algo acontece.
 */
import { useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AppLayout } from "@/components/layout/AppLayout";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { Loader2, Pencil, Plus, Send, Trash2, Webhook } from "lucide-react";
import { format } from "date-fns";

export const WEBHOOK_EVENTS: [string, string][] = [
  ["ticket.created", "Novo ticket"],
  ["message.received", "Mensagem recebida do cliente"],
  ["ticket.status_changed", "Status do ticket mudou"],
  ["ticket.closed", "Ticket encerrado"],
  ["ticket.assigned", "Ticket atribuído a um atendente"],
  ["ticket.transferred", "Ticket transferido de fila"],
  ["contact.created", "Novo contato"],
  ["evaluation.received", "Avaliação recebida"],
  ["task.created", "Nova tarefa"],
  ["sale.completed", "Venda finalizada no PDV"],
  ["order.status_changed", "Situação do pedido/OS mudou"],
  ["sale.returned", "Devolução ou troca no PDV"],
  ["invoice.paid", "Fatura paga"],
  ["note.created", "Nota interna no atendimento"],
  ["contact.tags_changed", "Etiquetas do contato mudaram"],
  ["lead.created", "Card criado no CRM"],
  ["lead.stage_changed", "Card mudou de etapa"],
  ["lead.won", "Card ganho"],
  ["lead.lost", "Card perdido"],
  ["template.created", "Modelo de mensagem criado"],
];

type Filters = { channel_ids?: string[]; queue_ids?: string[] };

type Hook = {
  id: string; name: string | null; webhook_url: string; webhook_token: string | null; is_active: boolean;
  events: string[] | null; filters: Filters | null; last_status: number | null; last_error: string | null; last_sent_at: string | null;
};

const empty = { id: "", name: "", webhook_url: "", webhook_token: "", is_active: true, events: ["ticket.created", "message.received"] as string[], filters: {} as Filters };

const newToken = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, "0")).join("");

export default function WebhookConfig() {
  const { effectiveTenantId } = useAuth();
  const [hooks, setHooks] = useState<Hook[] | null>(null);
  const [form, setForm] = useState<typeof empty | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [options, setOptions] = useState<{ channels: { id: string; name: string }[]; queues: { id: string; name: string }[] }>({ channels: [], queues: [] });
  useEffect(() => {
    if (!effectiveTenantId) return;
    Promise.all([
      db.from("channels").select("id, name").eq("tenant_id", effectiveTenantId).order("name"),
      db.from("queues").select("id, name").eq("tenant_id", effectiveTenantId).order("name"),
    ]).then(([c, q]) => setOptions({ channels: (c.data as any[]) || [], queues: (q.data as any[]) || [] }));
  }, [effectiveTenantId]);

  const load = useCallback(async () => {
    if (!effectiveTenantId) return;
    const { data, error } = await db.from("webhook_configs").select("*").eq("tenant_id", effectiveTenantId).order("created_at");
    if (error) toast.error(error.message);
    setHooks((data as Hook[]) || []);
  }, [effectiveTenantId]);

  useEffect(() => { load(); }, [load]);

  const save = async () => {
    if (!form || !effectiveTenantId) return;
    if (!/^https?:\/\//.test(form.webhook_url)) return toast.error("Informe um endereço que comece com http:// ou https://");
    if (!form.events.length) return toast.error("Escolha pelo menos um evento.");
    setBusy("save");
    const row = { name: form.name || null, webhook_url: form.webhook_url, webhook_token: form.webhook_token || null, is_active: form.is_active, events: form.events,
      filters: form.filters.channel_ids?.length || form.filters.queue_ids?.length ? form.filters : null };
    const { error } = form.id
      ? await db.from("webhook_configs").update(row).eq("id", form.id)
      : await db.from("webhook_configs").insert({ ...row, tenant_id: effectiveTenantId });
    setBusy(null);
    if (error) return toast.error(error.message);
    toast.success("Webhook salvo.");
    setForm(null);
    load();
  };

  const remove = async (h: Hook) => {
    if (!confirm(`Excluir o webhook ${h.name || h.webhook_url}?`)) return;
    const { error } = await db.from("webhook_configs").delete().eq("id", h.id);
    if (error) return toast.error(error.message);
    load();
  };

  const toggle = async (h: Hook, v: boolean) => {
    await db.from("webhook_configs").update({ is_active: v }).eq("id", h.id);
    load();
  };

  const test = async (h: Hook) => {
    setBusy(h.id);
    const { data, error } = await db.functions.invoke("outgoing-webhooks", { body: { action: "test", id: h.id } });
    setBusy(null);
    if (error) return toast.error(error.message);
    if (data?.ok) toast.success(`Teste entregue (HTTP ${data.status}).`);
    else toast.error(`Falhou: ${data?.error || "HTTP " + data?.status}`);
    load();
  };

  return (
    <AppLayout>
      <div className="container mx-auto p-6 space-y-6">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h1 className="text-2xl font-bold">Webhooks de saída</h1>
            <p className="text-muted-foreground">Avise outro sistema automaticamente quando algo acontecer no OmniFlow.</p>
          </div>
          <Button onClick={() => setForm({ ...empty, webhook_token: newToken() })}><Plus className="h-4 w-4 mr-2" />Novo webhook</Button>
        </div>

        {hooks === null ? (
          <Loader2 className="h-6 w-6 animate-spin" />
        ) : hooks.length === 0 ? (
          <Card><CardContent className="py-10 text-center text-muted-foreground">
            <Webhook className="h-10 w-10 mx-auto mb-2 opacity-50" />Nenhum webhook cadastrado.
          </CardContent></Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {hooks.map((h) => (
              <Card key={h.id}>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-base truncate">{h.name || "Webhook"}</CardTitle>
                    <Switch checked={h.is_active} onCheckedChange={(v) => toggle(h, v)} />
                  </div>
                  <CardDescription className="break-all">{h.webhook_url}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex flex-wrap gap-1">
                    {(h.events || []).map((e) => <Badge key={e} variant="secondary">{WEBHOOK_EVENTS.find(([k]) => k === e)?.[1] || e}</Badge>)}
                    {!h.events?.length && <span className="text-sm text-muted-foreground">Sem eventos: edite para escolher.</span>}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {h.last_sent_at
                      ? <>Último envio {format(new Date(h.last_sent_at), "dd/MM/yyyy HH:mm")}: {h.last_status && h.last_status < 300 ? <span className="text-green-600">HTTP {h.last_status}</span> : <span className="text-destructive">{h.last_status ? `HTTP ${h.last_status}` : "erro"} {h.last_error?.slice(0, 120)}</span>}</>
                      : "Ainda não enviou nada."}
                  </p>
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => test(h)} disabled={busy === h.id}>
                      {busy === h.id ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Send className="h-4 w-4 mr-1" />}Testar
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setForm({ id: h.id, name: h.name || "", webhook_url: h.webhook_url, webhook_token: h.webhook_token || "", is_active: h.is_active, events: h.events || [], filters: h.filters || {} })}>
                      <Pencil className="h-4 w-4 mr-1" />Editar
                    </Button>
                    <Button size="sm" variant="ghost" className="text-destructive" onClick={() => remove(h)}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        <Card>
          <CardHeader><CardTitle className="text-base">Como funciona</CardTitle></CardHeader>
          <CardContent className="text-sm space-y-2 text-muted-foreground">
            <p>Para cada evento escolhido, o OmniFlow faz um <b>POST</b> no seu endereço com o JSON <code>{"{ event, tenant_id, occurred_at, data }"}</code>.</p>
            <p>Para conferir que veio do OmniFlow, calcule o HMAC-SHA256 do corpo com o seu token e compare com o cabeçalho <code>X-OmniFlow-Signature</code> (formato <code>sha256=...</code>).</p>
            <p>O cabeçalho <code>X-OmniFlow-Event</code> traz o nome do evento. Responda com HTTP 2xx em até 10 segundos.</p>
          </CardContent>
        </Card>
      </div>

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{form?.id ? "Editar webhook" : "Novo webhook"}</DialogTitle></DialogHeader>
          {form && (
            <div className="space-y-3">
              <div><Label>Nome</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ex.: ERP da loja" /></div>
              <div><Label>Endereço (URL)</Label><Input value={form.webhook_url} onChange={(e) => setForm({ ...form, webhook_url: e.target.value })} placeholder="https://seu-sistema.com/webhooks/omniflow" /></div>
              <div>
                <Label>Token de assinatura</Label>
                <div className="flex gap-2">
                  <Input value={form.webhook_token} onChange={(e) => setForm({ ...form, webhook_token: e.target.value })} className="font-mono text-xs" />
                  <Button type="button" variant="outline" onClick={() => setForm({ ...form, webhook_token: newToken() })}>Gerar</Button>
                </div>
              </div>
              <div>
                <Label>Eventos</Label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2">
                  {WEBHOOK_EVENTS.map(([k, label]) => (
                    <label key={k} className="flex items-center gap-2 text-sm">
                      <Checkbox checked={form.events.includes(k)} onCheckedChange={(v) => setForm({ ...form, events: v ? [...form.events, k] : form.events.filter((e) => e !== k) })} />
                      {label}
                    </label>
                  ))}
                </div>
              </div>
              {(["channel_ids", "queue_ids"] as const).map((key) => {
                const list = key === "channel_ids" ? options.channels : options.queues;
                if (!list.length) return null;
                const picked = form.filters[key] || [];
                return (
                  <div key={key}>
                    <Label>{key === "channel_ids" ? "Só destes canais (opcional)" : "Só destas filas (opcional)"}</Label>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {list.map((o) => (
                        <label key={o.id} className="flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs">
                          <Checkbox checked={picked.includes(o.id)} onCheckedChange={(v) => setForm({ ...form, filters: { ...form.filters, [key]: v ? [...picked, o.id] : picked.filter((x) => x !== o.id) } })} />
                          {o.name}
                        </label>
                      ))}
                    </div>
                  </div>
                );
              })}
              <p className="text-xs text-muted-foreground">Sem canal ou fila marcados, chegam todos. Eventos sem canal (vendas, cards) chegam sempre.</p>
              <label className="flex items-center gap-2 text-sm"><Switch checked={form.is_active} onCheckedChange={(v) => setForm({ ...form, is_active: v })} />Ativo</label>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setForm(null)}>Cancelar</Button>
            <Button onClick={save} disabled={busy === "save"}>{busy === "save" && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Salvar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
