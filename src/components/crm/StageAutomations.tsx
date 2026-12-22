/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * CRM: o que acontece quando o card entra numa etapa e o follow-up de quem fica parado nela.
 */
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { Loader2, Plus, Trash2 } from "lucide-react";

type Action =
  | { type: "message"; text: string }
  | { type: "sequence"; sequence_id: string }
  | { type: "task"; title: string; days: number }
  | { type: "tag"; tag: string };
type Stage = { id: string; name: string; automations?: Action[] | null; follow_up_days?: number | null; follow_up_message?: string | null };

const LABELS: Record<Action["type"], string> = {
  message: "Mandar mensagem ao cliente",
  sequence: "Inscrever em sequência",
  task: "Criar tarefa",
  tag: "Pôr etiqueta no contato",
};
const BLANK: Record<Action["type"], Action> = {
  message: { type: "message", text: "" },
  sequence: { type: "sequence", sequence_id: "" },
  task: { type: "task", title: "", days: 1 },
  tag: { type: "tag", tag: "" },
};

/** Número de automações da etapa, para o selo na lista de etapas. */
export const automationCount = (s: Stage) => (s.automations?.length || 0) + (s.follow_up_days ? 1 : 0);

export function StageAutomationsDialog({ stage, tenantId, onClose, onSaved }: { stage: Stage | null; tenantId: string; onClose: () => void; onSaved: () => void }) {
  const [actions, setActions] = useState<Action[]>([]);
  const [followDays, setFollowDays] = useState("");
  const [followText, setFollowText] = useState("");
  const [sequences, setSequences] = useState<{ id: string; name: string }[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!stage) return;
    setActions(stage.automations || []);
    setFollowDays(stage.follow_up_days ? String(stage.follow_up_days) : "");
    setFollowText(stage.follow_up_message || "");
    db.from("sequences").select("id, name").eq("tenant_id", tenantId).order("name").then(({ data }) => setSequences(data || []));
  }, [stage, tenantId]);

  const set = (i: number, patch: Partial<Action>) => setActions((a) => a.map((x, j) => (j === i ? ({ ...x, ...patch } as Action) : x)));
  const save = async () => {
    setBusy(true);
    const days = Number(followDays) || null;
    const { error } = await db.from("crm_columns").update({
      automations: actions.length ? actions : null,
      follow_up_days: days && followText.trim() ? days : null,
      follow_up_message: days && followText.trim() ? followText.trim() : null,
    }).eq("id", stage!.id);
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Automações da etapa salvas");
    onSaved();
  };

  return (
    <Dialog open={!!stage} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Automações de "{stage?.name}"</DialogTitle>
          <DialogDescription>
            Acontecem quando o card entra nesta etapa. Mensagens saem pelo canal da última conversa do contato e aparecem em
            Mensagens agendadas. Ao sair da etapa, o cliente sai das sequências dela.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          {actions.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma automação nesta etapa.</p>}
          {actions.map((a, i) => (
            <div key={i} className="rounded-lg border p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">{LABELS[a.type]}</span>
                <Button size="icon" variant="ghost" aria-label="Tirar automação" onClick={() => setActions((x) => x.filter((_, j) => j !== i))}>
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              </div>
              {a.type === "message" && (
                <Textarea rows={2} aria-label="Mensagem" placeholder="Oi {{primeiro_nome}}, enviei sua proposta!" value={a.text} onChange={(e) => set(i, { text: e.target.value })} />
              )}
              {a.type === "sequence" && (
                <Select value={a.sequence_id} onValueChange={(v) => set(i, { sequence_id: v })}>
                  <SelectTrigger aria-label="Sequência"><SelectValue placeholder={sequences.length ? "Escolha a sequência" : "Crie uma sequência em Disparo em massa › Sequências"} /></SelectTrigger>
                  <SelectContent>{sequences.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
                </Select>
              )}
              {a.type === "task" && (
                <div className="flex gap-2">
                  <Input aria-label="Título da tarefa" placeholder="Ligar para o cliente" value={a.title} onChange={(e) => set(i, { title: e.target.value })} />
                  <Input aria-label="Prazo da tarefa em dias" className="w-28" type="number" min={0} max={365} value={a.days} onChange={(e) => set(i, { days: Number(e.target.value) })} />
                  <span className="self-center text-xs text-muted-foreground whitespace-nowrap">dia(s)</span>
                </div>
              )}
              {a.type === "tag" && <Input aria-label="Etiqueta" placeholder="proposta" value={a.tag} onChange={(e) => set(i, { tag: e.target.value })} />}
            </div>
          ))}
          <Select value="" onValueChange={(v) => setActions((a) => [...a, BLANK[v as Action["type"]]])}>
            <SelectTrigger aria-label="Adicionar automação" className="w-64"><Plus className="h-4 w-4 mr-1" /><SelectValue placeholder="Adicionar automação" /></SelectTrigger>
            <SelectContent>{Object.entries(LABELS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
          </Select>
        </div>

        <div className="space-y-2 border-t pt-3">
          <Label className="font-medium">Follow-up automático</Label>
          <p className="text-xs text-muted-foreground">Se o card ficar parado nesta etapa e o cliente não mandar nada, envia esta mensagem uma vez.</p>
          <div className="flex items-center gap-2 text-sm">
            Depois de
            <Input aria-label="Dias para o follow-up" className="w-20" type="number" min={1} max={90} value={followDays} onChange={(e) => setFollowDays(e.target.value)} placeholder="3" />
            dia(s) parado
          </div>
          <Textarea rows={2} aria-label="Mensagem de follow-up" placeholder="Oi {{primeiro_nome}}, conseguiu ver a proposta? Fico à disposição." value={followText} onChange={(e) => setFollowText(e.target.value)} />
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={save} disabled={busy}>{busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Salvar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
