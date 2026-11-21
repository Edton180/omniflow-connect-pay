/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Mensagens agendadas: uma mensagem para um contato, enviada pelo servidor no dia e hora marcados
 * (lembretes, cobranças, retornos). Funciona com o sistema fechado.
 */
import { useCallback, useEffect, useState } from "react";
import { SuperAdminTenantBar } from "@/components/common/SuperAdminTenantBar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AppLayout } from "@/components/layout/AppLayout";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { CalendarClock, Loader2, Plus, Search, X } from "lucide-react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";

type Contact = { id: string; name: string | null; phone: string | null; email: string | null };
type Channel = { id: string; name: string; type: string };
type Scheduled = {
  id: string; body: string | null; send_at: string; status: string; error_message: string | null; sent_at: string | null;
  ticket_id: string | null; contact: Contact | null; channel: Channel | null;
};

const STATUS: Record<string, [string, "default" | "secondary" | "destructive" | "outline"]> = {
  pending: ["Agendada", "outline"],
  sending: ["Enviando", "default"],
  sent: ["Enviada", "default"],
  failed: ["Falhou", "destructive"],
  cancelled: ["Cancelada", "secondary"],
};

export default function ScheduledMessages() {
  const { user, effectiveTenantId } = useAuth();
  const [items, setItems] = useState<Scheduled[] | null>(null);
  const [filter, setFilter] = useState("pending");
  const [channels, setChannels] = useState<Channel[]>([]);
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<Contact[]>([]);
  const [contact, setContact] = useState<Contact | null>(null);
  const [channelId, setChannelId] = useState("");
  const [sendAt, setSendAt] = useState("");
  const [body, setBody] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!effectiveTenantId) return;
    let q = db.from("scheduled_messages")
      .select("id, body, send_at, status, error_message, sent_at, ticket_id, contact:contacts(id, name, phone, email), channel:channels(id, name, type)")
      .eq("tenant_id", effectiveTenantId)
      .order("send_at", { ascending: filter === "pending" })
      .limit(200);
    q = filter === "pending" ? q.in("status", ["pending", "sending"]) : filter === "all" ? q : q.eq("status", filter);
    const { data, error } = await q;
    if (error) toast.error(error.message);
    setItems((data as Scheduled[]) || []);
  }, [effectiveTenantId, filter]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!effectiveTenantId) return;
    db.from("channels").select("id, name, type").eq("tenant_id", effectiveTenantId).eq("status", "active").order("name")
      .then(({ data }) => {
        const list = ((data as Channel[]) || []).filter((c) => c.type !== "webchat");
        setChannels(list);
        if (list[0]) setChannelId((v) => v || list[0].id);
      });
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

  const save = async () => {
    if (!contact || !channelId || !sendAt || !body.trim()) return;
    const when = new Date(sendAt);
    if (when.getTime() < Date.now() - 60000) {
      toast.error("Escolha uma data e hora no futuro.");
      return;
    }
    setSaving(true);
    const { error } = await db.from("scheduled_messages").insert({
      tenant_id: effectiveTenantId, contact_id: contact.id, channel_id: channelId, body: body.trim(),
      send_at: when.toISOString(), status: "pending", created_by: user?.id,
    });
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`Agendada para ${format(when, "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}`);
    setBody(""); setSendAt(""); setContact(null); setSearch("");
    setFilter("pending");
    load();
  };

  const cancel = async (id: string) => {
    const { error } = await db.from("scheduled_messages").update({ status: "cancelled" }).eq("id", id).eq("status", "pending");
    if (error) toast.error(error.message);
    else { toast.success("Agendamento cancelado"); load(); }
  };

  return (
    <AppLayout>
      <div className="p-4 md:p-8 space-y-6 max-w-6xl">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><CalendarClock className="h-6 w-6" /> Mensagens agendadas</h1>
          <p className="text-muted-foreground">Agende lembretes, cobranças e retornos. O servidor envia no horário, mesmo com o sistema fechado.</p>
        </div>
        <SuperAdminTenantBar />

        <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
          <Card className="h-fit">
            <CardHeader>
              <CardTitle className="text-base">Nova mensagem agendada</CardTitle>
              <CardDescription>Variáveis: {"{{nome}}"} e {"{{primeiro_nome}}"} não são trocadas aqui; escreva a mensagem final.</CardDescription>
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
              <div>
                <Label>Canal</Label>
                <Select value={channelId} onValueChange={setChannelId}>
                  <SelectTrigger><SelectValue placeholder={channels.length ? "Escolha o canal" : "Nenhum canal ativo"} /></SelectTrigger>
                  <SelectContent>
                    {channels.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="send-at">Data e hora</Label>
                <Input id="send-at" type="datetime-local" value={sendAt} onChange={(e) => setSendAt(e.target.value)} min={format(new Date(), "yyyy-MM-dd'T'HH:mm")} />
              </div>
              <div>
                <Label htmlFor="body">Mensagem</Label>
                <Textarea id="body" rows={5} value={body} onChange={(e) => setBody(e.target.value)} maxLength={4096} placeholder="Olá! Passando para lembrar do seu horário amanhã às 14h." />
              </div>
              <Button className="w-full" onClick={save} disabled={saving || !contact || !channelId || !sendAt || !body.trim()}>
                {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Plus className="h-4 w-4 mr-2" />} Agendar
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
              <CardTitle className="text-base">Agendamentos</CardTitle>
              <Tabs value={filter} onValueChange={setFilter}>
                <TabsList>
                  <TabsTrigger value="pending">Próximas</TabsTrigger>
                  <TabsTrigger value="sent">Enviadas</TabsTrigger>
                  <TabsTrigger value="failed">Falhas</TabsTrigger>
                  <TabsTrigger value="all">Todas</TabsTrigger>
                </TabsList>
              </Tabs>
            </CardHeader>
            <CardContent>
              {!items ? (
                <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div>
              ) : items.length === 0 ? (
                <p className="text-sm text-muted-foreground py-6 text-center">Nada por aqui.</p>
              ) : (
                <div className="divide-y">
                  {items.map((m) => {
                    const [label, variant] = STATUS[m.status] || [m.status, "secondary"];
                    return (
                      <div key={m.id} className="py-3 flex flex-wrap gap-3 items-start">
                        <div className="w-28 shrink-0 text-sm">
                          <div className="font-medium">{format(new Date(m.send_at), "dd/MM/yyyy")}</div>
                          <div className="text-muted-foreground">{format(new Date(m.send_at), "HH:mm")}</div>
                        </div>
                        <div className="flex-1 min-w-[200px]">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-medium">{m.contact?.name || m.contact?.phone || "Contato excluído"}</span>
                            <Badge variant={variant}>{label}</Badge>
                            {m.channel && <span className="text-xs text-muted-foreground">{m.channel.name}</span>}
                          </div>
                          <p className="text-sm text-muted-foreground line-clamp-2">{m.body}</p>
                          {m.error_message && <p className="text-xs text-red-600">{m.error_message}</p>}
                          {m.ticket_id && <a className="text-xs text-primary underline" href={`/tickets/${m.ticket_id}`}>Abrir conversa</a>}
                        </div>
                        {m.status === "pending" && (
                          <Button size="sm" variant="ghost" onClick={() => cancel(m.id)}><X className="h-4 w-4 mr-1" /> Cancelar</Button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </AppLayout>
  );
}
