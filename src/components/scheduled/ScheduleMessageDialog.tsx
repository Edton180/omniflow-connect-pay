/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Agendar mensagem para um contato: datas rápidas, texto (ou resposta rápida) ou um fluxo do robô.
 * Usado na conversa, no card do CRM e na tela de Mensagens agendadas.
 */
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { CalendarClock, Loader2 } from "lucide-react";
import { addDays, addHours, format, nextMonday, setHours, startOfHour } from "date-fns";
import { ptBR } from "date-fns/locale";

export type ScheduleContact = { id: string; name: string | null; phone: string | null };

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contact: ScheduleContact | null;
  channelId?: string | null;
  leadId?: string | null;
  onSaved?: () => void;
};

const at9 = (d: Date) => startOfHour(setHours(d, 9));

/** Atalhos de data: o atendente quase sempre agenda para daqui a pouco, amanhã cedo ou semana que vem. */
export const QUICK_DATES: { label: string; when: () => Date }[] = [
  { label: "Em 1 hora", when: () => addHours(new Date(), 1) },
  { label: "Amanhã às 9h", when: () => at9(addDays(new Date(), 1)) },
  { label: "Em 3 dias", when: () => at9(addDays(new Date(), 3)) },
  { label: "Próxima segunda", when: () => at9(nextMonday(new Date())) },
  { label: "Em 30 dias", when: () => at9(addDays(new Date(), 30)) },
];

export const toLocalInput = (d: Date) => format(d, "yyyy-MM-dd'T'HH:mm");

export function ScheduleMessageDialog({ open, onOpenChange, contact, channelId, leadId, onSaved }: Props) {
  const { user, effectiveTenantId } = useAuth();
  const [channels, setChannels] = useState<{ id: string; name: string }[]>([]);
  const [flows, setFlows] = useState<{ id: string; name: string }[]>([]);
  const [replies, setReplies] = useState<{ id: string; shortcut: string; message: string }[]>([]);
  const [channel, setChannel] = useState("");
  const [mode, setMode] = useState<"text" | "flow">("text");
  const [body, setBody] = useState("");
  const [flowId, setFlowId] = useState("");
  const [sendAt, setSendAt] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !effectiveTenantId) return;
    setBody(""); setFlowId(""); setMode("text"); setSendAt(toLocalInput(QUICK_DATES[1].when()));
    Promise.all([
      db.from("channels").select("id, name, type").eq("tenant_id", effectiveTenantId).eq("status", "active").order("name"),
      db.from("flows").select("id, name").eq("tenant_id", effectiveTenantId).order("name"),
      db.from("quick_replies").select("id, shortcut, message").eq("tenant_id", effectiveTenantId).order("shortcut").limit(200),
    ]).then(([c, f, q]) => {
      const list = ((c.data as { id: string; name: string; type: string }[]) || []).filter((x) => x.type !== "webchat");
      setChannels(list);
      setChannel(channelId && list.some((x) => x.id === channelId) ? channelId : list[0]?.id || "");
      setFlows((f.data as { id: string; name: string }[]) || []);
      setReplies((q.data as { id: string; shortcut: string; message: string }[]) || []);
    });
  }, [open, effectiveTenantId, channelId]);

  const ready = !!contact && !!channel && !!sendAt && (mode === "text" ? !!body.trim() : !!flowId);

  const save = async () => {
    if (!ready || !contact) return;
    const when = new Date(sendAt);
    if (when.getTime() < Date.now() - 60000) {
      toast.error("Escolha uma data e hora no futuro.");
      return;
    }
    setSaving(true);
    const { error } = await db.from("scheduled_messages").insert({
      tenant_id: effectiveTenantId, contact_id: contact.id, channel_id: channel, send_at: when.toISOString(), status: "pending", created_by: user?.id,
      body: mode === "text" ? body.trim() : null, flow_id: mode === "flow" ? flowId : null, lead_id: leadId || null,
    });
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`Agendada para ${format(when, "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}`);
    onOpenChange(false);
    onSaved?.();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><CalendarClock className="h-5 w-5" /> Agendar mensagem</DialogTitle>
          <DialogDescription>Para {contact?.name || contact?.phone || "o contato"}. O servidor envia no horário, mesmo com o sistema fechado.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <Label>Quando</Label>
            <div className="flex flex-wrap gap-1.5 my-2">
              {QUICK_DATES.map((q) => (
                <Button key={q.label} type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={() => setSendAt(toLocalInput(q.when()))}>{q.label}</Button>
              ))}
            </div>
            <Input type="datetime-local" value={sendAt} onChange={(e) => setSendAt(e.target.value)} min={toLocalInput(new Date())} aria-label="Data e hora" />
          </div>
          <div>
            <Label>Canal</Label>
            <Select value={channel} onValueChange={setChannel}>
              <SelectTrigger><SelectValue placeholder={channels.length ? "Escolha o canal" : "Nenhum canal ativo"} /></SelectTrigger>
              <SelectContent>{channels.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <Tabs value={mode} onValueChange={(v) => setMode(v as "text" | "flow")}>
            <TabsList className="grid grid-cols-2">
              <TabsTrigger value="text">Mensagem</TabsTrigger>
              <TabsTrigger value="flow">Fluxo do robô</TabsTrigger>
            </TabsList>
          </Tabs>
          {mode === "text" ? (
            <div className="space-y-2">
              {replies.length > 0 && (
                <Select value="" onValueChange={(id) => setBody(replies.find((r) => r.id === id)?.message || "")}>
                  <SelectTrigger><SelectValue placeholder="Usar uma resposta rápida" /></SelectTrigger>
                  <SelectContent>{replies.map((r) => <SelectItem key={r.id} value={r.id}>/{r.shortcut}</SelectItem>)}</SelectContent>
                </Select>
              )}
              <Textarea rows={4} value={body} onChange={(e) => setBody(e.target.value)} maxLength={4096} placeholder="Olá {{primeiro_nome}}! Passando para lembrar do seu horário amanhã." />
              <p className="text-xs text-muted-foreground">Use {"{{nome}}"}, {"{{primeiro_nome}}"}, {"{{telefone}}"} ou {"{{email}}"}: são trocados na hora do envio.</p>
            </div>
          ) : (
            <div className="space-y-2">
              <Select value={flowId} onValueChange={setFlowId}>
                <SelectTrigger><SelectValue placeholder={flows.length ? "Escolha o fluxo" : "Nenhum fluxo criado"} /></SelectTrigger>
                <SelectContent>{flows.map((f) => <SelectItem key={f.id} value={f.id}>{f.name}</SelectItem>)}</SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">No horário, o fluxo começa na conversa do contato (mesmo desligado em Fluxos do robô).</p>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={save} disabled={saving || !ready}>
            {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <CalendarClock className="h-4 w-4 mr-2" />} Agendar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
