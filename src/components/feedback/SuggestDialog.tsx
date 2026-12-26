import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import { db } from "@/lib/db";

export const SUGGESTION_CATEGORIES: Record<string, string> = { melhoria: "Ideia de melhoria", problema: "Algo não funciona", elogio: "Elogio" };
export const SUGGESTION_STATUS: Record<string, string> = { nova: "Recebida", analise: "Em análise", planejada: "Planejada", feita: "Feita", recusada: "Não vamos fazer" };

type Mine = { id: string; category: string; message: string; status: string; reply: string | null; created_at: string };

/** Botão "Sugerir melhoria": a pessoa manda a ideia (com a tela em que estava) e acompanha a resposta. */
export function SuggestDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { pathname } = useLocation();
  const [category, setCategory] = useState("melhoria");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [mine, setMine] = useState<Mine[] | null>(null);

  useEffect(() => {
    if (!open) return;
    db.functions.invoke("suggestions", { body: { action: "mine" } }).then(({ data }) => setMine(data?.suggestions || []));
  }, [open]);

  const send = async () => {
    setBusy(true);
    const { error } = await db.functions.invoke("suggestions", { body: { action: "create", category, message, page: pathname } });
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Obrigado! Sua sugestão chegou para a equipe.");
    setMessage("");
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Sugerir melhoria</DialogTitle>
          <DialogDescription>Conte o que facilitaria o seu dia. A equipe lê todas e responde por aqui.</DialogDescription>
        </DialogHeader>
        <Tabs defaultValue="nova">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="nova">Nova sugestão</TabsTrigger>
            <TabsTrigger value="minhas">Minhas sugestões{mine?.length ? ` (${mine.length})` : ""}</TabsTrigger>
          </TabsList>
          <TabsContent value="nova" className="space-y-3">
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Tipo">
              {Object.entries(SUGGESTION_CATEGORIES).map(([k, label]) => (
                <Button key={k} type="button" size="sm" role="radio" aria-checked={category === k} variant={category === k ? "default" : "outline"} onClick={() => setCategory(k)}>{label}</Button>
              ))}
            </div>
            <div className="space-y-1">
              <Label htmlFor="suggest-msg">Sua sugestão</Label>
              <Textarea id="suggest-msg" rows={5} maxLength={3000} value={message} onChange={(e) => setMessage(e.target.value)}
                placeholder="Ex.: Queria filtrar o relatório de atendimentos por etiqueta." />
              <p className="text-xs text-muted-foreground">Vai junto a tela em que você está ({pathname}).</p>
            </div>
            <DialogFooter>
              <Button onClick={send} disabled={busy || message.trim().length < 5}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Enviar</Button>
            </DialogFooter>
          </TabsContent>
          <TabsContent value="minhas" className="max-h-80 space-y-2 overflow-y-auto">
            {!mine ? <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /> : mine.length === 0 ? (
              <p className="text-sm text-muted-foreground">Você ainda não mandou sugestões.</p>
            ) : mine.map((s) => (
              <div key={s.id} className="rounded-md border p-3 text-sm">
                <div className="mb-1 flex items-center gap-2">
                  <Badge variant={s.status === "feita" ? "default" : "outline"}>{SUGGESTION_STATUS[s.status] || s.status}</Badge>
                  <span className="text-xs text-muted-foreground">{format(new Date(s.created_at), "dd/MM/yyyy")}</span>
                </div>
                <p className="whitespace-pre-wrap">{s.message}</p>
                {s.reply && <p className="mt-2 rounded bg-muted p-2 text-xs"><b>Resposta:</b> {s.reply}</p>}
              </div>
            ))}
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
