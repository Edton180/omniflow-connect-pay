import { useState, useEffect, useCallback } from "react";
import { db } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { MessageSquare, Paperclip, Plus, Trash2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { fits, loadTemplates, templateName, type MessageTemplate } from "@/lib/message-templates";

interface QuickRepliesProps {
  onSelectReply: (message: string, media?: { url: string; type: string }) => void;
  tenantId: string;
  queueId?: string | null;
}

/** Modelos de mensagem do atendimento: só os marcados para atendimento e para a fila da conversa. */
export function QuickReplies({ onSelectReply, tenantId, queueId }: QuickRepliesProps) {
  const [replies, setReplies] = useState<MessageTemplate[]>([]);
  const [level, setLevel] = useState<"full" | "own" | "use">("use");
  const [userId, setUserId] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isAddingNew, setIsAddingNew] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newShortcut, setNewShortcut] = useState("");
  const [newMessage, setNewMessage] = useState("");
  const { toast } = useToast();

  const loadReplies = useCallback(async () => {
    setReplies((await loadTemplates(tenantId)).filter((t) => fits(t, "service", queueId)));
  }, [tenantId, queueId]);

  useEffect(() => {
    if (!isOpen || !tenantId) return;
    loadReplies();
    db.functions.invoke("broadcast", { body: { action: "access", tenant_id: tenantId } }).then(({ data }) => {
      setLevel(data?.templates ?? "use");
      setUserId(data?.user_id ?? null);
    });
  }, [isOpen, tenantId, loadReplies]);

  const reset = () => { setNewTitle(""); setNewShortcut(""); setNewMessage(""); setIsAddingNew(false); };

  const handleAddReply = async () => {
    if (!newShortcut || !newMessage) {
      toast({ title: "Campos obrigatórios", description: "Preencha o atalho e a mensagem", variant: "destructive" });
      return;
    }
    const { error } = await db.from("quick_replies").insert({ tenant_id: tenantId, title: newTitle.trim() || null, shortcut: newShortcut, message: newMessage,
      uses: ["service"], queue_ids: queueId ? [queueId] : [] });
    if (error) {
      toast({ title: "Erro ao criar modelo", description: /duplicate|unique/i.test(error.message) ? "Já existe um modelo com esse atalho" : error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Modelo criado", description: "Use /" + newShortcut + " para inserir" });
    reset();
    loadReplies();
  };

  const handleDeleteReply = async (id: string) => {
    const { error } = await db.from("quick_replies").delete().eq("id", id);
    if (error) {
      toast({ title: "Erro ao apagar", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Modelo apagado" });
    loadReplies();
  };

  const canEdit = (t: MessageTemplate) => level === "full" || (level === "own" && t.created_by === userId);

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="icon" title="Modelos de mensagem" aria-label="Modelos de mensagem">
          <MessageSquare className="h-4 w-4" />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Modelos de mensagem</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {level !== "use" && !isAddingNew && (
            <Button onClick={() => setIsAddingNew(true)} className="w-full">
              <Plus className="h-4 w-4 mr-2" />
              Novo modelo
            </Button>
          )}

          {isAddingNew && (
            <Card className="p-4 space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-2">
                  <Label>Título</Label>
                  <Input placeholder="Ex: Saudação" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label>Atalho (sem espaços)</Label>
                  <Input placeholder="Ex: saudacao" value={newShortcut} onChange={(e) => setNewShortcut(e.target.value.toLowerCase().replace(/\s/g, ""))} />
                </div>
              </div>
              <div className="space-y-2">
                <Label>Mensagem</Label>
                <Textarea placeholder="Digite a mensagem que será enviada" value={newMessage} onChange={(e) => setNewMessage(e.target.value)} rows={3} />
              </div>
              <p className="text-xs text-muted-foreground">Mídia, onde usar e filas: em Disparo em Massa › Modelos.</p>
              <div className="flex gap-2">
                <Button onClick={handleAddReply}>Salvar</Button>
                <Button variant="outline" onClick={reset}>Cancelar</Button>
              </div>
            </Card>
          )}

          <div className="space-y-2">
            {replies.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-8">Nenhum modelo para este atendimento</p>
            ) : (
              replies.map((reply) => (
                <Card key={reply.id} className="p-3 hover:bg-muted/50 transition-colors">
                  <div className="flex items-start justify-between gap-3">
                    <button type="button" className="flex-1 text-left" onClick={() => {
                      onSelectReply(reply.message, reply.media_url ? { url: reply.media_url, type: reply.media_type || "document" } : undefined);
                      setIsOpen(false);
                    }}>
                      <div className="flex items-center gap-2 mb-1">
                        {reply.title && <span className="text-sm font-medium">{templateName(reply)}</span>}
                        <code className="text-sm font-mono bg-primary/10 px-2 py-0.5 rounded">/{reply.shortcut}</code>
                        {reply.media_url && <Paperclip className="h-3.5 w-3.5 text-muted-foreground" aria-label="Com mídia" />}
                      </div>
                      <p className="text-sm text-muted-foreground">{reply.message}</p>
                    </button>
                    {canEdit(reply) && (
                      <Button variant="ghost" size="icon" aria-label="Apagar modelo" onClick={() => handleDeleteReply(reply.id)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </Card>
              ))
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
