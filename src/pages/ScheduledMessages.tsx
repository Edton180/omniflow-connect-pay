/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Mensagens agendadas: uma mensagem para um contato, enviada pelo servidor no dia e hora marcados
 * (lembretes, cobranças, retornos). Funciona com o sistema fechado.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { SuperAdminTenantBar } from "@/components/common/SuperAdminTenantBar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AppLayout } from "@/components/layout/AppLayout";
import { ScheduleMessageDialog, QUICK_DATES, toLocalInput } from "@/components/scheduled/ScheduleMessageDialog";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { CalendarClock, Clock, Loader2, Plus, Search, Workflow, X } from "lucide-react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";

type Contact = { id: string; name: string | null; phone: string | null; email: string | null };
type Channel = { id: string; name: string; type: string };
type Scheduled = {
  id: string; body: string | null; send_at: string; status: string; error_message: string | null; sent_at: string | null;
  ticket_id: string | null; contact: Contact | null; channel: Channel | null; flow: { id: string; name: string } | null;
};

const STATUS: Record<string, [string, "default" | "secondary" | "destructive" | "outline"]> = {
  pending: ["Agendada", "outline"],
  sending: ["Enviando", "default"],
  sent: ["Enviada", "default"],
  failed: ["Falhou", "destructive"],
  cancelled: ["Cancelada", "secondary"],
};

export default function ScheduledMessages() {
  const { effectiveTenantId } = useAuth();
  const [items, setItems] = useState<Scheduled[] | null>(null);
  const [filter, setFilter] = useState("pending");
  const [channels, setChannels] = useState<Channel[]>([]);
  const [channelFilter, setChannelFilter] = useState("all");
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<Contact[]>([]);
  const [contact, setContact] = useState<Contact | null>(null);
  const [dialog, setDialog] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [moving, setMoving] = useState<Scheduled | null>(null);
  const [moveAt, setMoveAt] = useState("");

  const load = useCallback(async () => {
    if (!effectiveTenantId) return;
    let q = db.from("scheduled_messages")
      .select("id, body, send_at, status, error_message, sent_at, ticket_id, contact:contacts(id, name, phone, email), channel:channels(id, name, type), flow:flows(id, name)")
      .eq("tenant_id", effectiveTenantId)
      .order("send_at", { ascending: filter === "pending" })
      .limit(500);
    q = filter === "pending" ? q.in("status", ["pending", "sending"]) : filter === "all" ? q : q.eq("status", filter);
    if (channelFilter !== "all") q = q.eq("channel_id", channelFilter);
    const { data, error } = await q;
    if (error) toast.error(error.message);
    setItems((data as Scheduled[]) || []);
    setSelected([]);
  }, [effectiveTenantId, filter, channelFilter]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!effectiveTenantId) return;
    db.from("channels").select("id, name, type").eq("tenant_id", effectiveTenantId).order("name")
      .then(({ data }) => setChannels(((data as Channel[]) || []).filter((c) => c.type !== "webchat")));
  }, [effectiveTenantId]);

  useEffect(() => {
    const term = search.trim();
    if (!effectiveTenantId || term.length < 2 || contact) { setResults([]); return; }
    const timer = setTimeout(async () => {
      const { data } = await db.from("contacts").select("id, name, phone, email").eq("tenant_id", effectiveTenantId)
        .or(`name.ilike.%${term}%,phone.ilike.%${term}%,email.ilike.%${term}%`).order("name").limit(8);
      setResults((data as Contact[]) || []);
    }, 300);
    return () => clearTimeout(timer);
  }, [search, effectiveTenantId, contact]);

  // Busca local: nome, telefone ou texto da mensagem
  const shown = useMemo(() => {
    const t = text.trim().toLowerCase();
    if (!items || !t) return items;
    return items.filter((m) => [m.contact?.name, m.contact?.phone, m.body, m.flow?.name].some((v) => (v || "").toLowerCase().includes(t)));
  }, [items, text]);
  const pendingIds = (shown || []).filter((m) => m.status === "pending").map((m) => m.id);

  const cancel = async (ids: string[]) => {
    if (!ids.length) return;
    const { error } = await db.from("scheduled_messages").update({ status: "cancelled" }).in("id", ids).eq("status", "pending");
    if (error) toast.error(error.message);
    else { toast.success(ids.length > 1 ? `${ids.length} agendamentos cancelados` : "Agendamento cancelado"); load(); }
  };

  const reschedule = async () => {
    if (!moving || !moveAt) return;
    const when = new Date(moveAt);
    if (when.getTime() < Date.now() - 60000) { toast.error("Escolha uma data e hora no futuro."); return; }
    // Falhou ou foi cancelada: reagendar volta para a fila
    const { error } = await db.from("scheduled_messages").update({ send_at: when.toISOString(), status: "pending", error_message: null })
      .eq("id", moving.id).in("status", ["pending", "failed", "cancelled"]);
    if (error) { toast.error(error.message); return; }
    toast.success(`Reagendada para ${format(when, "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}`);
    setMoving(null);
    load();
  };

  return (
    <AppLayout>
      <div className="p-4 md:p-8 space-y-6 max-w-6xl">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><CalendarClock className="h-6 w-6" /> Mensagens agendadas</h1>
          <p className="text-muted-foreground">Agende lembretes, cobranças, retornos ou um fluxo do robô. O servidor envia no horário, mesmo com o sistema fechado.</p>
        </div>
        <SuperAdminTenantBar />

        <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
          <Card className="h-fit">
            <CardHeader>
              <CardTitle className="text-base">Nova mensagem agendada</CardTitle>
              <CardDescription>Escolha o contato. Também dá para agendar direto da conversa e do card do CRM.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label>Contato</Label>
                {contact ? (
                  <div className="flex items-center gap-2 border rounded-md px-3 py-2">
                    <div className="flex-1 min-w-0">
                      <div className="font-medium truncate">{contact.name || contact.phone}</div>
                      <div className="text-xs text-muted-foreground truncate">{contact.phone || contact.email}</div>
                    </div>
                    <Button size="icon" variant="ghost" onClick={() => setContact(null)} title="Trocar"><X className="h-4 w-4" /></Button>
                  </div>
                ) : (
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Nome, telefone ou e-mail" />
                    {results.length > 0 && (
                      <div className="absolute z-10 mt-1 w-full rounded-md border bg-popover shadow-md max-h-64 overflow-auto">
                        {results.map((c) => (
                          <button key={c.id} type="button" className="w-full text-left px-3 py-2 hover:bg-muted" onClick={() => { setContact(c); setResults([]); }}>
                            <div className="text-sm font-medium">{c.name || c.phone}</div>
                            <div className="text-xs text-muted-foreground">{c.phone || c.email}</div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
              <Button className="w-full" onClick={() => setDialog(true)} disabled={!contact}>
                <Plus className="h-4 w-4 mr-2" /> Agendar
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <CardTitle className="text-base">Agendamentos</CardTitle>
                <Tabs value={filter} onValueChange={setFilter}>
                  <TabsList>
                    <TabsTrigger value="pending">Próximas</TabsTrigger>
                    <TabsTrigger value="sent">Enviadas</TabsTrigger>
                    <TabsTrigger value="failed">Falhas</TabsTrigger>
                    <TabsTrigger value="cancelled">Canceladas</TabsTrigger>
                    <TabsTrigger value="all">Todas</TabsTrigger>
                  </TabsList>
                </Tabs>
              </div>
              <div className="flex flex-wrap gap-2 items-center">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input className="pl-9" value={text} onChange={(e) => setText(e.target.value)} placeholder="Buscar contato ou mensagem" />
                </div>
                <Select value={channelFilter} onValueChange={setChannelFilter}>
                  <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos os canais</SelectItem>
                    {channels.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                  </SelectContent>
                </Select>
                {pendingIds.length > 0 && (
                  <div className="flex items-center gap-2">
                    <Checkbox
                      aria-label="Selecionar todas"
                      checked={selected.length > 0 && selected.length === pendingIds.length}
                      onCheckedChange={(v) => setSelected(v ? pendingIds : [])}
                    />
                    <Button size="sm" variant="destructive" disabled={!selected.length} onClick={() => { if (confirm(`Cancelar ${selected.length} agendamento(s)?`)) cancel(selected); }}>
                      Cancelar selecionadas{selected.length ? ` (${selected.length})` : ""}
                    </Button>
                  </div>
                )}
              </div>
            </CardHeader>
            <CardContent>
              {!shown ? (
                <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div>
              ) : shown.length === 0 ? (
                <p className="text-sm text-muted-foreground py-6 text-center">Nada por aqui.</p>
              ) : (
                <div className="divide-y">
                  {shown.map((m) => {
                    const [label, variant] = STATUS[m.status] || [m.status, "secondary"];
                    return (
                      <div key={m.id} className="py-3 flex flex-wrap gap-3 items-start">
                        <div className="w-5 pt-1">
                          {m.status === "pending" && (
                            <Checkbox aria-label="Selecionar" checked={selected.includes(m.id)}
                              onCheckedChange={(v) => setSelected((s) => (v ? [...s, m.id] : s.filter((x) => x !== m.id)))} />
                          )}
                        </div>
                        <div className="w-24 shrink-0 text-sm">
                          <div className="font-medium">{format(new Date(m.send_at), "dd/MM/yyyy")}</div>
                          <div className="text-muted-foreground">{format(new Date(m.send_at), "HH:mm")}</div>
                        </div>
                        <div className="flex-1 min-w-[200px]">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-medium">{m.contact?.name || m.contact?.phone || "Contato excluído"}</span>
                            <Badge variant={variant}>{label}</Badge>
                            {m.channel && <span className="text-xs text-muted-foreground">{m.channel.name}</span>}
                          </div>
                          {m.flow ? (
                            <p className="text-sm text-muted-foreground flex items-center gap-1"><Workflow className="h-3.5 w-3.5" /> Fluxo: {m.flow.name}</p>
                          ) : (
                            <p className="text-sm text-muted-foreground line-clamp-2">{m.body}</p>
                          )}
                          {m.error_message && <p className="text-xs text-red-600">{m.error_message}</p>}
                          {m.ticket_id && <a className="text-xs text-primary underline" href={`/tickets/${m.ticket_id}`}>Abrir conversa</a>}
                        </div>
                        <div className="flex gap-1">
                          {["pending", "failed", "cancelled"].includes(m.status) && (
                            <Button size="sm" variant="ghost" onClick={() => { setMoving(m); setMoveAt(toLocalInput(QUICK_DATES[1].when())); }}>
                              <Clock className="h-4 w-4 mr-1" /> Reagendar
                            </Button>
                          )}
                          {m.status === "pending" && (
                            <Button size="sm" variant="ghost" onClick={() => cancel([m.id])}><X className="h-4 w-4 mr-1" /> Cancelar</Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <ScheduleMessageDialog open={dialog} onOpenChange={setDialog} contact={contact} onSaved={() => { setContact(null); setSearch(""); setFilter("pending"); load(); }} />

      <Dialog open={!!moving} onOpenChange={(o) => !o && setMoving(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reagendar</DialogTitle>
            <DialogDescription>{moving?.contact?.name || moving?.contact?.phone}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_DATES.map((q) => (
              <Button key={q.label} type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={() => setMoveAt(toLocalInput(q.when()))}>{q.label}</Button>
            ))}
          </div>
          <Input type="datetime-local" value={moveAt} onChange={(e) => setMoveAt(e.target.value)} min={toLocalInput(new Date())} aria-label="Nova data e hora" />
          <DialogFooter>
            <Button variant="outline" onClick={() => setMoving(null)}>Voltar</Button>
            <Button onClick={reschedule} disabled={!moveAt}>Reagendar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
