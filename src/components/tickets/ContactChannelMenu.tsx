/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Funções da API do canal sobre o contato da conversa: verificar número, foto e
 * dados, bloquear, arquivar, fixar, silenciar, marcar como não lida, limpar ou
 * apagar a conversa no aparelho e etiquetas do WhatsApp Business.
 * Só aparecem as funções que o canal oferece (função "channel-manage").
 */
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { Archive, BellOff, Ban, CheckCircle2, Eraser, Image, Info, Loader2, Pin, Settings2, Tag, Trash2, MailWarning } from "lucide-react";

export async function channelManage(body: Record<string, unknown>, silent = false): Promise<any | null> {
  const { data, error } = await db.functions.invoke("channel-manage", { body });
  if (error) { if (!silent) toast.error(error.message); return null; }
  if (data?.success === false || data?.error) { if (!silent) toast.error(data.error || "Não foi possível concluir."); return null; }
  return data;
}

type Label = { id: string; name: string; color?: number | null };

const SIMPLE: { action: string; label: string; icon: ReactNode; done: string }[] = [
  { action: "archive", label: "Arquivar no aparelho", icon: <Archive className="h-4 w-4 mr-2" />, done: "Conversa arquivada." },
  { action: "unarchive", label: "Desarquivar", icon: <Archive className="h-4 w-4 mr-2" />, done: "Conversa desarquivada." },
  { action: "pin", label: "Fixar no aparelho", icon: <Pin className="h-4 w-4 mr-2" />, done: "Conversa fixada." },
  { action: "unpin", label: "Desafixar", icon: <Pin className="h-4 w-4 mr-2" />, done: "Conversa desafixada." },
  { action: "mute", label: "Silenciar", icon: <BellOff className="h-4 w-4 mr-2" />, done: "Conversa silenciada." },
  { action: "unmute", label: "Reativar notificações", icon: <BellOff className="h-4 w-4 mr-2" />, done: "Notificações reativadas." },
  { action: "mark_unread", label: "Marcar como não lida", icon: <MailWarning className="h-4 w-4 mr-2" />, done: "Marcada como não lida." },
];

export function ContactChannelMenu({ ticketId, contact, onChanged }: { ticketId: string; contact?: any; onChanged?: () => void }) {
  const [actions, setActions] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState<Record<string, unknown> | null>(null);
  const [labels, setLabels] = useState<Label[] | null>(null);
  const [confirm, setConfirm] = useState<null | "block" | "clear_chat" | "delete_chat">(null);
  const blocked = !!contact?.metadata?.blocked;

  useEffect(() => {
    if (!ticketId) return;
    db.functions.invoke("channel-manage", { body: { action: "capabilities", ticketId } }).then(({ data }) => {
      if (data?.success) setActions(data.actions || []);
    });
  }, [ticketId]);

  if (!actions.length) return null;
  const has = (a: string) => actions.includes(a);

  const run = async (action: string, args: Record<string, unknown> = {}, done?: string) => {
    setBusy(true);
    const data = await channelManage({ action, ticketId, args });
    setBusy(false);
    if (data && done) toast.success(done);
    if (data) onChanged?.();
    return data?.result ?? null;
  };

  const check = async () => {
    const r = await run("check_number");
    if (!r) return;
    if (r.exists) toast.success("O número tem WhatsApp.");
    else toast.warning("Este número não tem WhatsApp.");
  };
  const photo = async () => {
    const r = await run("contact_photo");
    if (!r) return;
    if (r.url) toast.success("Foto atualizada.");
    else toast.info("O contato não tem foto visível.");
  };
  const showInfo = async () => {
    const r = await run("contact_info");
    if (r) setInfo(r);
  };
  const openLabels = async () => {
    const r = await run("labels");
    if (r) setLabels(r.items || []);
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" disabled={busy} title="Funções do canal">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Settings2 className="h-4 w-4" />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuLabel>Contato no canal</DropdownMenuLabel>
          {has("check_number") && <DropdownMenuItem onClick={check}><CheckCircle2 className="h-4 w-4 mr-2" />Verificar número</DropdownMenuItem>}
          {has("contact_photo") && <DropdownMenuItem onClick={photo}><Image className="h-4 w-4 mr-2" />Atualizar foto</DropdownMenuItem>}
          {has("contact_info") && <DropdownMenuItem onClick={showInfo}><Info className="h-4 w-4 mr-2" />Dados do perfil</DropdownMenuItem>}
          {has("labels") && <DropdownMenuItem onClick={openLabels}><Tag className="h-4 w-4 mr-2" />Etiquetas do WhatsApp</DropdownMenuItem>}
          {(has("block") || has("unblock")) && (
            blocked
              ? <DropdownMenuItem onClick={() => run("unblock", {}, "Contato desbloqueado.")}><Ban className="h-4 w-4 mr-2" />Desbloquear</DropdownMenuItem>
              : <DropdownMenuItem className="text-destructive" onClick={() => setConfirm("block")}><Ban className="h-4 w-4 mr-2" />Bloquear</DropdownMenuItem>
          )}
          {SIMPLE.some((s) => has(s.action)) && <DropdownMenuSeparator />}
          {SIMPLE.filter((s) => has(s.action)).map((s) => (
            <DropdownMenuItem key={s.action} onClick={() => run(s.action, {}, s.done)}>{s.icon}{s.label}</DropdownMenuItem>
          ))}
          {(has("clear_chat") || has("delete_chat")) && <DropdownMenuSeparator />}
          {has("clear_chat") && <DropdownMenuItem onClick={() => setConfirm("clear_chat")}><Eraser className="h-4 w-4 mr-2" />Limpar conversa no aparelho</DropdownMenuItem>}
          {has("delete_chat") && <DropdownMenuItem className="text-destructive" onClick={() => setConfirm("delete_chat")}><Trash2 className="h-4 w-4 mr-2" />Apagar conversa no aparelho</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm === "block" ? "Bloquear este contato?" : confirm === "clear_chat" ? "Limpar a conversa no aparelho?" : "Apagar a conversa no aparelho?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirm === "block"
                ? "O contato deixa de conseguir enviar mensagens para este número. Dá para desbloquear depois."
                : "Isso vale só para o WhatsApp conectado. O histórico no OmniFlow continua guardado."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => {
              const a = confirm!;
              setConfirm(null);
              run(a, {}, a === "block" ? "Contato bloqueado." : a === "clear_chat" ? "Conversa limpa no aparelho." : "Conversa apagada no aparelho.");
            }}>Confirmar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={!!info} onOpenChange={(o) => !o && setInfo(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Dados do perfil no canal</DialogTitle></DialogHeader>
          <dl className="grid grid-cols-3 gap-2 text-sm">
            {Object.entries(info || {}).filter(([, v]) => v !== null && v !== "" && v !== undefined).map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted-foreground">{({ name: "Nome", status: "Recado", verified_name: "Nome verificado", business: "Conta comercial", username: "Usuário", country: "País", national_format: "Formato nacional" } as Record<string, string>)[k] || k}</dt>
                <dd className="col-span-2 break-words">{typeof v === "boolean" ? (v ? "Sim" : "Não") : String(v)}</dd>
              </div>
            ))}
          </dl>
          {info && Object.values(info).every((v) => v === null || v === "" || v === undefined) && <p className="text-sm text-muted-foreground">O canal não informou dados deste contato.</p>}
        </DialogContent>
      </Dialog>

      <Dialog open={!!labels} onOpenChange={(o) => !o && setLabels(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Etiquetas do WhatsApp Business</DialogTitle>
            <DialogDescription>Marque ou desmarque: a etiqueta muda no aparelho e também nas tags do contato no OmniFlow.</DialogDescription>
          </DialogHeader>
          {labels && labels.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma etiqueta criada no WhatsApp Business deste número.</p>}
          <div className="flex flex-wrap gap-2">
            {(labels || []).map((l) => {
              const on = (contact?.tags || []).includes(l.name);
              return (
                <Badge key={l.id} variant={on ? "default" : "outline"} className="cursor-pointer select-none"
                  onClick={() => run(on ? "label_remove" : "label_add", { label_id: l.id, label_name: l.name }, on ? "Etiqueta removida." : "Etiqueta adicionada.")}>
                  {l.name}
                </Badge>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
