import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { db } from "@/lib/db";
import { CSAT_STYLES, CsatStyle } from "@/lib/csat";
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";

interface Survey {
  id?: string;
  name: string;
  active: boolean;
  channel_ids: string[];
  queue_ids: string[];
  style: CsatStyle;
  message: string;
  thank_you_message: string;
  ask_comment: boolean;
}

interface Item { id: string; name: string }

const MAX = 20;
const empty: Survey = { name: "", active: true, channel_ids: [], queue_ids: [], style: "humor", message: "", thank_you_message: "", ask_comment: false };

/**
 * Pesquisas próprias por canal e por equipe. Vale a mais específica (canal e equipe marcados,
 * depois só um deles); sem nenhuma que combine, vale a configuração geral acima.
 */
export function CsatSurveysCard({ tenantId }: { tenantId: string }) {
  const { toast } = useToast();
  const [surveys, setSurveys] = useState<Survey[]>([]);
  const [channels, setChannels] = useState<Item[]>([]);
  const [queues, setQueues] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Survey | null>(null);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    const [s, c, q] = await Promise.all([
      db.from("csat_surveys").select("*").eq("tenant_id", tenantId).order("created_at"),
      db.from("channels").select("id, name").eq("tenant_id", tenantId).order("name"),
      db.from("queues").select("id, name").eq("tenant_id", tenantId).order("name"),
    ]);
    setSurveys(((s.data as Survey[] | null) ?? []).map((r) => ({ ...r, channel_ids: r.channel_ids ?? [], queue_ids: r.queue_ids ?? [] })));
    setChannels((c.data as Item[] | null) ?? []);
    setQueues((q.data as Item[] | null) ?? []);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, [tenantId]);

  const names = (ids: string[], list: Item[], all: string) =>
    ids.length ? ids.map((id) => list.find((i) => i.id === id)?.name ?? "—").join(", ") : all;

  const save = async () => {
    if (!editing?.name.trim()) {
      toast({ title: "Dê um nome à pesquisa", variant: "destructive" });
      return;
    }
    setSaving(true);
    const { id, ...row } = editing;
    const res = id
      ? await db.from("csat_surveys").update({ ...row, name: row.name.trim() }).eq("id", id)
      : await db.from("csat_surveys").insert({ ...row, name: row.name.trim(), tenant_id: tenantId });
    setSaving(false);
    if (res.error) {
      toast({ title: "Erro ao salvar", description: res.error.message, variant: "destructive" });
      return;
    }
    setEditing(null);
    load();
  };

  const remove = async (s: Survey) => {
    const { error } = await db.from("csat_surveys").delete().eq("id", s.id!);
    if (error) toast({ title: "Erro ao excluir", description: error.message, variant: "destructive" });
    load();
  };

  const toggle = (key: "channel_ids" | "queue_ids", id: string, on: boolean) =>
    editing && setEditing({ ...editing, [key]: on ? [...editing[key], id] : editing[key].filter((x) => x !== id) });

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
        <div>
          <CardTitle>Pesquisas por canal e equipe</CardTitle>
          <CardDescription>
            Cada canal ou equipe pode ter a própria pergunta e estilo de nota. Vale a mais específica; sem nenhuma, vale a configuração acima.
          </CardDescription>
        </div>
        <Button size="sm" onClick={() => setEditing({ ...empty })} disabled={surveys.length >= MAX}>
          <Plus className="mr-1 h-4 w-4" /> Nova pesquisa
        </Button>
      </CardHeader>
      <CardContent className="space-y-2">
        {loading ? (
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        ) : surveys.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma pesquisa própria. Todos os atendimentos usam a configuração geral.</p>
        ) : (
          surveys.map((s) => (
            <div key={s.id} className="flex items-center justify-between gap-3 rounded-md border p-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-medium">{s.name}</span>
                  <Badge variant={s.active ? "default" : "secondary"}>{s.active ? "Ativa" : "Inativa"}</Badge>
                  <Badge variant="outline">{CSAT_STYLES[s.style]?.label ?? s.style}</Badge>
                </div>
                <p className="truncate text-xs text-muted-foreground">
                  Canais: {names(s.channel_ids, channels, "todos")} · Equipes: {names(s.queue_ids, queues, "todas")}
                </p>
              </div>
              <div className="flex shrink-0 gap-1">
                <Button variant="ghost" size="icon" aria-label="Editar" onClick={() => setEditing(s)}>
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button variant="ghost" size="icon" aria-label="Excluir" onClick={() => remove(s)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))
        )}
      </CardContent>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing?.id ? "Editar pesquisa" : "Nova pesquisa"}</DialogTitle>
          </DialogHeader>
          {editing && (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="csat-name">Nome</Label>
                <Input id="csat-name" value={editing.name} maxLength={80} onChange={(e) => setEditing({ ...editing, name: e.target.value })} placeholder="Ex.: Pós-venda" />
              </div>
              <div className="flex items-center justify-between">
                <Label htmlFor="csat-active">Ativa</Label>
                <Switch id="csat-active" checked={editing.active} onCheckedChange={(v) => setEditing({ ...editing, active: v })} />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>Canais (nenhum = todos)</Label>
                  <div className="max-h-36 space-y-1 overflow-y-auto rounded-md border p-2">
                    {channels.map((c) => (
                      <label key={c.id} className="flex items-center gap-2 text-sm">
                        <Checkbox checked={editing.channel_ids.includes(c.id)} onCheckedChange={(v) => toggle("channel_ids", c.id, !!v)} />
                        {c.name}
                      </label>
                    ))}
                  </div>
                </div>
                <div className="space-y-2">
                  <Label>Equipes (nenhuma = todas)</Label>
                  <div className="max-h-36 space-y-1 overflow-y-auto rounded-md border p-2">
                    {queues.map((q) => (
                      <label key={q.id} className="flex items-center gap-2 text-sm">
                        <Checkbox checked={editing.queue_ids.includes(q.id)} onCheckedChange={(v) => toggle("queue_ids", q.id, !!v)} />
                        {q.name}
                      </label>
                    ))}
                  </div>
                </div>
              </div>
              <div className="space-y-2">
                <Label>Estilo da nota</Label>
                <Select value={editing.style} onValueChange={(v) => setEditing({ ...editing, style: v as CsatStyle })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(Object.keys(CSAT_STYLES) as CsatStyle[]).map((k) => (
                      <SelectItem key={k} value={k}>{CSAT_STYLES[k].label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="csat-msg">Pergunta (vazio = a da configuração geral)</Label>
                <Textarea id="csat-msg" rows={2} value={editing.message} onChange={(e) => setEditing({ ...editing, message: e.target.value })} placeholder="Como você avalia o atendimento da nossa equipe?" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="csat-thanks">Agradecimento (vazio = o da configuração geral)</Label>
                <Textarea id="csat-thanks" rows={2} value={editing.thank_you_message} onChange={(e) => setEditing({ ...editing, thank_you_message: e.target.value })} />
              </div>
              <div className="flex items-center justify-between">
                <Label htmlFor="csat-comment">Pedir comentário depois da nota</Label>
                <Switch id="csat-comment" checked={editing.ask_comment} onCheckedChange={(v) => setEditing({ ...editing, ask_comment: v })} />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancelar</Button>
            <Button onClick={save} disabled={saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
