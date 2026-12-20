/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Apagar uma conversa (atendimento) inteira para liberar espaço: mensagens, arquivos de mídia
 * e registros ligados saem do OmniFlow; o contato continua. Vale para qualquer canal.
 * Só administradores da empresa (e super admin / revenda) veem o botão; o servidor confere de novo.
 */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { Loader2, Trash2 } from "lucide-react";

export function useCanDeleteConversation(): boolean {
  const { hasRole } = useAuth();
  return hasRole("tenant_admin") || hasRole("super_admin");
}

/** Chama o servidor; mostra o erro e devolve false se não deu. */
export async function deleteConversation(ticketId: string): Promise<boolean> {
  const { data, error } = await db.functions.invoke("message-action", { body: { action: "delete_conversation", ticketId } });
  if (error || data?.success === false || data?.error) {
    toast.error(error?.message || data?.error || "Não foi possível apagar a conversa.");
    return false;
  }
  toast.success("Conversa apagada. As mensagens e os arquivos dela saíram do sistema.");
  return true;
}

export function DeleteConversationButton({ ticketId, contactName, onDeleted, compact }: { ticketId: string; contactName?: string | null; onDeleted: () => void; compact?: boolean }) {
  const canDelete = useCanDeleteConversation();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!canDelete) return null;

  const confirm = async () => {
    setBusy(true);
    const ok = await deleteConversation(ticketId);
    setBusy(false);
    if (ok) {
      setOpen(false);
      onDeleted();
    }
  };

  return (
    <>
      <Button variant="outline" size={compact ? "icon" : "sm"} onClick={() => setOpen(true)} title="Apagar conversa" aria-label="Apagar conversa" data-testid="delete-conversation" className="text-destructive">
        <Trash2 className={compact ? "h-4 w-4" : "h-4 w-4 mr-1"} />
        {!compact && "Apagar"}
      </Button>
      <AlertDialog open={open} onOpenChange={(o) => !busy && setOpen(o)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Apagar esta conversa?</AlertDialogTitle>
            <AlertDialogDescription>
              Todas as mensagens e os arquivos (fotos, áudios, vídeos e documentos) da conversa com {contactName || "este contato"} serão apagados do OmniFlow para liberar espaço.
              O contato continua cadastrado e o celular dele não é alterado. Essa ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); confirm(); }} disabled={busy} className="bg-destructive text-destructive-foreground hover:bg-destructive/90" data-testid="delete-conversation-confirm">
              {busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />} Apagar conversa
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
