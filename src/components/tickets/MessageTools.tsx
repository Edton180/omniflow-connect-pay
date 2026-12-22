/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Recursos das APIs dos canais na conversa: responder citando, reagir, editar,
 * apagar (quando o canal permite), encaminhar, cancelar no tempo de segurança,
 * tocar áudio em outra velocidade e enviar template aprovado do WhatsApp oficial.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { Copy, FileText, FileX, Forward, Loader2, MoreVertical, Pencil, Reply, Search, Timer, Trash2 } from "lucide-react";

export type Capabilities = { local: boolean; react: boolean; delete: boolean; edit: boolean; read: boolean; channel_type: string | null };

const REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

export const messagePayload = (m: any): Record<string, any> => {
  if (!m?.payload) return {};
  if (typeof m.payload === "string") {
    try { return JSON.parse(m.payload) || {}; } catch { return {}; }
  }
  return m.payload;
};

/** O que o canal do ticket permite fazer com as mensagens. */
export function useMessageCapabilities(ticketId?: string) {
  const [caps, setCaps] = useState<Capabilities | null>(null);
  useEffect(() => {
    if (!ticketId) return;
    db.functions.invoke("message-action", { body: { action: "capabilities", ticketId } }).then(({ data }) => {
      if (data?.success) setCaps(data as Capabilities);
    });
  }, [ticketId]);
  return caps;
}

const act = async (body: Record<string, unknown>) => {
  const { data, error } = await db.functions.invoke("message-action", { body });
  if (error) { toast.error(error.message); return false; }
  if (data?.success === false || data?.error) { toast.error(data.error || "Não foi possível concluir."); return false; }
  return true;
};

/** Menu de cada mensagem (aparece ao passar o mouse). */
export function MessageMenu({ message, caps, onReply, onChanged }: { message: any; caps: Capabilities | null; onReply: (m: any) => void; onChanged: () => void }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(message.content || "");
  const [busy, setBusy] = useState(false);
  const [forwarding, setForwarding] = useState(false);
  if (message.deleted_at || message.is_private) return null;
  const mine = !message.is_from_contact;
  const onChannel = !!caps?.local || !!message.external_message_id;
  const age = Date.now() - new Date(message.created_at).getTime();
  // Limites do próprio WhatsApp: editar até 15 min; apagar para todos até cerca de 2 dias
  const editWindow = !!caps?.local || age < 15 * 60 * 1000;
  const deleteWindow = !!caps?.local || age < 48 * 60 * 60 * 1000;
  const canReact = !!caps?.react && onChannel;
  const canEdit = mine && !!caps?.edit && !message.media_url && onChannel && editWindow;
  const canDelete = mine && !!caps?.delete && onChannel && deleteWindow;
  const pending = mine && !caps?.local && !message.external_message_id && message.status !== "failed";

  const run = async (body: Record<string, unknown>, ok: string) => {
    setBusy(true);
    const done = await act({ ...body, messageId: message.id });
    setBusy(false);
    if (done) { toast.success(ok); setEditing(false); onChanged(); }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            // Cor própria: o botão fica fora do balão e não pode herdar o texto branco do balão enviado
            className="h-7 w-7 rounded-full bg-background/90 text-foreground shadow-sm border opacity-70 md:opacity-0 md:group-hover:opacity-100 focus:opacity-100 data-[state=open]:opacity-100"
            aria-label="Ações da mensagem"
          >
            {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <MoreVertical className="h-3 w-3" />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align={mine ? "end" : "start"}>
          <DropdownMenuItem onClick={() => onReply(message)}><Reply className="h-4 w-4 mr-2" />Responder</DropdownMenuItem>
          <DropdownMenuItem onClick={() => setForwarding(true)}><Forward className="h-4 w-4 mr-2" />Encaminhar</DropdownMenuItem>
          {!!message.content && !message.media_url && (
            <DropdownMenuItem onClick={() => navigator.clipboard?.writeText(message.content).then(() => toast.success("Texto copiado."))}>
              <Copy className="h-4 w-4 mr-2" />Copiar
            </DropdownMenuItem>
          )}
          {canReact && (
            <>
              <DropdownMenuSeparator />
              <div className="flex gap-1 px-2 py-1">
                {REACTIONS.map((e) => (
                  <button key={e} type="button" className="text-lg hover:scale-125 transition-transform" onClick={() => run({ action: "react", emoji: messagePayload(message).agent_reaction === e ? "" : e }, "Reação enviada.")}>{e}</button>
                ))}
              </div>
            </>
          )}
          {pending && (
            <p className="px-2 py-1 text-xs text-muted-foreground max-w-56">Aguardando o canal confirmar o envio para liberar reagir, editar e apagar para todos.</p>
          )}
          <DropdownMenuSeparator />
          {canEdit && <DropdownMenuItem onClick={() => { setText(message.content || ""); setEditing(true); }}><Pencil className="h-4 w-4 mr-2" />Editar</DropdownMenuItem>}
          {canDelete && (
            <DropdownMenuItem className="text-destructive" onClick={() => confirm("Apagar esta mensagem para todos?") && run({ action: "delete" }, "Mensagem apagada.")}>
              <Trash2 className="h-4 w-4 mr-2" />Apagar para todos
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={() => confirm("Apagar esta mensagem só no sistema? O cliente continua vendo.") && run({ action: "delete_local" }, "Mensagem apagada para você.")}>
            <Trash2 className="h-4 w-4 mr-2" />Apagar para mim
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {forwarding && <ForwardDialog message={message} onClose={() => setForwarding(false)} />}
      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent>
          <DialogHeader><DialogTitle>Editar mensagem</DialogTitle></DialogHeader>
          <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(false)}>Cancelar</Button>
            <Button disabled={busy || !text.trim()} onClick={() => run({ action: "edit", text }, "Mensagem editada.")}>Salvar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Texto de uma mensagem apagada, conforme quem apagou. */
export const deletedLabel = (message: any) => {
  const scope = messagePayload(message).deleted_scope;
  return scope === "me" ? "Você apagou esta mensagem (só no sistema)" : scope === "cancelled" ? "Envio cancelado" : "Mensagem apagada";
};

/** Escolhe outra conversa da empresa e encaminha o texto e o arquivo da mensagem. */
function ForwardDialog({ message, onClose }: { message: any; onClose: () => void }) {
  const [term, setTerm] = useState("");
  const [rows, setRows] = useState<any[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    const t = setTimeout(async () => {
      let q = db.from("tickets").select("id, status, contact:contacts(name, phone)").neq("id", message.ticket_id)
        .neq("status", "closed").order("updated_at", { ascending: false }).limit(30);
      if (term.trim()) {
        const { data: found } = await db.from("contacts").select("id").ilike("name", `%${term.trim()}%`).limit(50);
        if (!found?.length) { setRows([]); return; }
        q = q.in("contact_id", found.map((c: any) => c.id));
      }
      const { data } = await q;
      setRows((data || []).filter((r: any) => r.contact));
    }, 250);
    return () => clearTimeout(t);
  }, [term, message.ticket_id]);
  const send = async (ticketId: string) => {
    setBusy(ticketId);
    const done = await act({ action: "forward", messageId: message.id, ticketId });
    setBusy(null);
    if (done) { toast.success("Mensagem encaminhada."); onClose(); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Encaminhar mensagem</DialogTitle>
          <DialogDescription>Escolha a conversa em andamento que vai receber a mensagem. Ela sai pelo canal daquela conversa.</DialogDescription>
        </DialogHeader>
        <div className="relative">
          <Search className="h-4 w-4 absolute left-2.5 top-2.5 text-muted-foreground" />
          <Input className="pl-8" placeholder="Buscar pelo nome do contato" value={term} onChange={(e) => setTerm(e.target.value)} autoFocus />
        </div>
        <div className="max-h-72 overflow-y-auto divide-y rounded-md border">
          {rows === null ? <div className="p-4 flex justify-center"><Loader2 className="h-4 w-4 animate-spin" /></div>
            : rows.length === 0 ? <p className="p-4 text-sm text-muted-foreground">Nenhuma conversa em andamento encontrada.</p>
            : rows.map((r) => (
              <button key={r.id} type="button" disabled={!!busy} onClick={() => send(r.id)}
                className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left hover:bg-muted disabled:opacity-60">
                <span className="min-w-0"><span className="block truncate text-sm font-medium">{r.contact.name || r.contact.phone}</span>
                  <span className="block truncate text-xs text-muted-foreground">{r.contact.phone}</span></span>
                {busy === r.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Forward className="h-4 w-4 text-muted-foreground" />}
              </button>
            ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Contagem do tempo de segurança com o botão para cancelar o envio. */
function HeldSend({ message }: { message: any }) {
  const until = Date.parse(messagePayload(message).hold_until);
  const [left, setLeft] = useState(() => Math.ceil((until - Date.now()) / 1000));
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const t = setInterval(() => setLeft(Math.ceil((until - Date.now()) / 1000)), 500);
    return () => clearInterval(t);
  }, [until]);
  if (!Number.isFinite(until) || left <= 0) return null;
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] bg-background/80 text-foreground rounded-full pl-1.5 pr-0.5 py-0.5">
      <Timer className="h-3 w-3" />Envia em {left}s
      <button type="button" disabled={busy} className="rounded-full px-1.5 font-medium text-destructive hover:bg-destructive/10 disabled:opacity-60"
        onClick={async () => { setBusy(true); if (await act({ action: "cancel_send", messageId: message.id })) toast.success("Envio cancelado."); setBusy(false); }}>
        Cancelar envio
      </button>
    </span>
  );
}

const SPEEDS = [1, 1.5, 2];

/** Áudio da conversa com botão de velocidade (1x, 1,5x, 2x). */
export function AudioPlayer({ src }: { src: string }) {
  const [speed, setSpeed] = useState(1);
  const ref = useCallback((el: HTMLAudioElement | null) => { if (el) el.playbackRate = speed; }, [speed]);
  return (
    <div className="flex items-center gap-1">
      <audio ref={ref} controls className="w-full min-w-0" src={src} />
      <button type="button" className="shrink-0 rounded-full bg-background/80 text-foreground text-[11px] font-semibold px-2 py-1"
        title="Velocidade do áudio" onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length])}>
        {String(speed).replace(".", ",")}x
      </button>
    </div>
  );
}

/** Citação, reação, edição e motivo da falha, mostrados dentro do balão. */
export function MessageExtras({ message, all, position }: { message: any; all: any[]; position: "top" | "bottom" }) {
  const p = messagePayload(message);
  if (position === "top") {
    const quoted = p.reply_to_message_id ? all.find((m) => m.id === p.reply_to_message_id) : null;
    // Arquivo apagado pela política de retenção (Super Admin › Saúde do sistema): a mensagem fica
    const expired = p.media_expired && !message.media_url && !message.deleted_at;
    if (!quoted && !expired) return null;
    return (
      <>
        {quoted && (
          <div className="mb-2 border-l-2 border-current/40 pl-2 text-xs opacity-80 line-clamp-2">
            {quoted.deleted_at ? "Mensagem apagada" : quoted.content || "[Mídia]"}
          </div>
        )}
        {expired && (
          <div className="mb-2 flex items-center gap-1.5 rounded border border-dashed border-current/40 px-2 py-1.5 text-xs opacity-80">
            <FileX className="h-3.5 w-3.5 shrink-0" />
            <span>Mídia expirada pela política de retenção</span>
          </div>
        )}
      </>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-1 mt-1">
      {p.agent_reaction && <span className="text-sm bg-background/70 rounded-full px-1.5" title="Sua reação">{p.agent_reaction}</span>}
      {p.contact_reaction && <span className="text-sm bg-background/70 rounded-full px-1.5" title="Reação do cliente">{p.contact_reaction}</span>}
      {p.edited_at && !message.deleted_at && <span className="text-[10px] opacity-70">editada</span>}
      {p.forwarded_from && <span className="text-[10px] opacity-70 inline-flex items-center gap-0.5"><Forward className="h-3 w-3" />encaminhada</span>}
      {message.status === "sending" && !message.deleted_at && p.hold_until && <HeldSend message={message} />}
      {String(message.media_type || "").startsWith("audio") && message.media_url && !message.deleted_at && <Transcription message={message} />}
      {message.status === "failed" && <span className="text-[11px] font-medium text-red-200 dark:text-red-300 bg-red-700/80 rounded px-1.5" title={message.error_message || ""}>Falhou{message.error_message ? `: ${String(message.error_message).slice(0, 140)}` : ""}</span>}
    </div>
  );
}

/** Texto do áudio (IA da empresa): mostra a transcrição ou o botão para pedir. */
function Transcription({ message }: { message: any }) {
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const saved = messagePayload(message).transcription?.text ?? text;
  if (saved !== null && saved !== undefined) {
    return <p className="w-full text-xs italic opacity-80 whitespace-pre-wrap" title="Transcrição feita pela IA">{saved || "(sem fala no áudio)"}</p>;
  }
  const run = async () => {
    setBusy(true);
    const { data, error } = await db.functions.invoke("message-action", { body: { action: "transcribe", messageId: message.id } });
    setBusy(false);
    if (error || data?.success === false) { toast.error(error?.message || data?.error || "Não foi possível transcrever."); return; }
    setText(data.text ?? "");
  };
  return (
    <button type="button" onClick={run} disabled={busy} className="inline-flex items-center gap-1 text-[11px] underline opacity-80 hover:opacity-100 disabled:opacity-50">
      <FileText className="h-3 w-3" />{busy ? "Transcrevendo..." : "Transcrever"}
    </button>
  );
}

type Tpl = { name: string; language: string; status: string; category?: string; components?: any[] };

const bodyOf = (t: Tpl) => (t.components || []).find((c) => String(c.type).toUpperCase() === "BODY")?.text || "";
const headerOf = (t: Tpl) => (t.components || []).find((c) => String(c.type).toUpperCase() === "HEADER");
const varsIn = (text: string) => Array.from(new Set(Array.from(text.matchAll(/\{\{\s*([\w]+)\s*\}\}/g), (m) => m[1])));

/** Envio de template aprovado (obrigatório no WhatsApp oficial fora da janela de 24 h). */
export function TemplateSender({ ticket, onSent, windowOpen }: { ticket: any; onSent: () => void; windowOpen: boolean }) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<Tpl[] | null>(null);
  const [pick, setPick] = useState<string>("");
  const [vars, setVars] = useState<Record<string, string>>({});
  const [headerVars, setHeaderVars] = useState<Record<string, string>>({});
  const [mediaUrl, setMediaUrl] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setList(null);
    const { data, error } = await db.functions.invoke("manage-waba-templates", { body: { action: "list", channelId: ticket.channel_id } });
    if (error || data?.success === false) {
      // Sem acesso à Meta agora: usa a última sincronização
      const { data: rows } = await db.from("waba_templates").select("*").eq("channel_id", ticket.channel_id).eq("status", "APPROVED");
      setList((rows || []).map((r: any) => ({ name: r.template_name, language: r.language, status: r.status, category: r.category, components: typeof r.components === "string" ? JSON.parse(r.components) : r.components })));
      return;
    }
    setList(((data?.templates || []) as Tpl[]).filter((t) => t.status === "APPROVED"));
  }, [ticket.channel_id]);

  useEffect(() => { if (open) load(); }, [open, load]);

  const tpl = useMemo(() => list?.find((t) => `${t.name}|${t.language}` === pick), [list, pick]);
  const body = tpl ? bodyOf(tpl) : "";
  const header = tpl ? headerOf(tpl) : null;
  const bodyVars = varsIn(body);
  const hVars = header?.format === "TEXT" || (!header?.format && header?.text) ? varsIn(header?.text || "") : [];
  const mediaHeader = header && ["IMAGE", "VIDEO", "DOCUMENT"].includes(String(header.format).toUpperCase()) ? String(header.format).toLowerCase() : null;
  const fill = (text: string, v: Record<string, string>) => text.replace(/\{\{\s*([\w]+)\s*\}\}/g, (_, k) => v[k] || `{{${k}}}`);
  const named = (k: string) => !/^\d+$/.test(k);

  const send = async () => {
    if (!tpl) return;
    if (bodyVars.some((k) => !vars[k]?.trim()) || hVars.some((k) => !headerVars[k]?.trim())) return toast.error("Preencha todas as variáveis.");
    if (mediaHeader && !/^https:\/\//.test(mediaUrl)) return toast.error("Informe o link (https) da mídia do cabeçalho.");
    const param = (k: string, v: string) => ({ type: "text", text: v, ...(named(k) ? { parameter_name: k } : {}) });
    const components: any[] = [];
    if (mediaHeader) components.push({ type: "header", parameters: [{ type: mediaHeader, [mediaHeader]: { link: mediaUrl } }] });
    else if (hVars.length) components.push({ type: "header", parameters: hVars.map((k) => param(k, headerVars[k])) });
    if (bodyVars.length) components.push({ type: "body", parameters: bodyVars.map((k) => param(k, vars[k])) });
    setBusy(true);
    const { error } = await db.from("messages").insert({
      ticket_id: ticket.id,
      contact_id: ticket.contact_id,
      content: fill(body, vars) || `[Template ${tpl.name}]`,
      is_from_contact: false,
      status: "sending",
      payload: { rich: { type: "template", templateName: tpl.name, languageCode: tpl.language, components } },
    });
    setBusy(false);
    if (error) return toast.error(error.message);
    await db.from("tickets").update({ last_message: `[Template] ${tpl.name}` }).eq("id", ticket.id);
    toast.success("Template enviado para a fila do WhatsApp.");
    setOpen(false);
    setPick("");
    setVars({});
    setHeaderVars({});
    setMediaUrl("");
    onSent();
  };

  return (
    <>
      <Button type="button" size="sm" variant={windowOpen ? "outline" : "default"} onClick={() => setOpen(true)} title="Enviar template aprovado pela Meta">
        <FileText className="h-4 w-4 mr-1" />Template
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Enviar template do WhatsApp</DialogTitle>
            <DialogDescription>
              {windowOpen ? "Templates aprovados pela Meta podem ser enviados a qualquer momento." : "A janela de 24 horas fechou: a Meta só aceita template aprovado até o cliente responder."}
            </DialogDescription>
          </DialogHeader>
          {list === null ? <Loader2 className="h-5 w-5 animate-spin" /> : list.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum template aprovado neste número. Crie em Canais › Templates WhatsApp e aguarde a aprovação da Meta.</p>
          ) : (
            <div className="space-y-3">
              <Select value={pick} onValueChange={(v) => { setPick(v); setVars({}); setHeaderVars({}); }}>
                <SelectTrigger><SelectValue placeholder="Escolha o template" /></SelectTrigger>
                <SelectContent>
                  {list.map((t) => <SelectItem key={`${t.name}|${t.language}`} value={`${t.name}|${t.language}`}>{t.name} ({t.language}){t.category ? ` · ${t.category}` : ""}</SelectItem>)}
                </SelectContent>
              </Select>
              {tpl && (
                <>
                  {mediaHeader && <div><Label>Link da mídia do cabeçalho ({mediaHeader})</Label><Input value={mediaUrl} onChange={(e) => setMediaUrl(e.target.value)} placeholder="https://..." /></div>}
                  {hVars.map((k) => <div key={`h${k}`}><Label>Cabeçalho {`{{${k}}}`}</Label><Input value={headerVars[k] || ""} onChange={(e) => setHeaderVars({ ...headerVars, [k]: e.target.value })} /></div>)}
                  {bodyVars.map((k) => <div key={k}><Label>Variável {`{{${k}}}`}</Label><Input value={vars[k] || ""} onChange={(e) => setVars({ ...vars, [k]: e.target.value })} /></div>)}
                  <div className="rounded-md bg-muted p-3 text-sm whitespace-pre-wrap">
                    {header?.text && <p className="font-semibold mb-1">{fill(header.text, headerVars)}</p>}
                    {fill(body, vars)}
                    {(tpl.components || []).filter((c) => String(c.type).toUpperCase() === "BUTTONS").flatMap((c) => c.buttons || []).map((b: any, i: number) => (
                      <Badge key={i} variant="outline" className="mr-1 mt-2">{b.text}</Badge>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button>
            <Button onClick={send} disabled={!tpl || busy}>{busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Enviar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
