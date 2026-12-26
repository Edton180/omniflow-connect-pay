/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Sequências (aba de Disparos): mensagens em etapas para cada contato inscrito, com intervalo entre
 * as etapas, janela de horário e dias, saída quando o cliente responde e recomeço opcional.
 */
import { TemplatePicker } from "@/components/templates/TemplatePicker";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { ListOrdered, Loader2, Pencil, Plus, Trash2, UserPlus, Users } from "lucide-react";

type Channel = { id: string; name: string; type?: string; status?: string };
type Tpl = { name: string; language: string; status: string; components?: { type: string; format?: string; text?: string }[] };
type Contact = { id: string; name: string; phone?: string; tags?: string[] };
type Unit = "minutes" | "hours" | "days";
type StepDraft = { id?: string; amount: number; unit: Unit; mode: "text" | "flow"; message: string; flow_id: string; template: string; params: Record<string, string>; sent_count?: number };
type Sequence = {
  id: string; name: string; channel_id: string | null; is_active: boolean; exit_on_reply: boolean; on_finish: string;
  window_start: string; window_end: string; days: number[] | null;
  steps?: { id: string; position: number; delay_minutes: number; message: string | null; flow_id: string | null; template_name: string | null; template_language: string | null; template_params: Record<string, string> | null; sent_count: number }[];
};
type Enrollment = { id: string; step: number; status: string; next_at: string | null; last_error: string | null; contact: { name: string; phone: string | null } | null };

const DAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const UNIT_MIN: Record<Unit, number> = { minutes: 1, hours: 60, days: 1440 };
const STATUS: Record<string, { label: string; cls: string }> = {
  active: { label: "Em andamento", cls: "bg-blue-100 text-blue-800" },
  finished: { label: "Concluiu", cls: "bg-green-100 text-green-800" },
  replied: { label: "Respondeu", cls: "bg-amber-100 text-amber-800" },
  removed: { label: "Tirado", cls: "bg-muted text-muted-foreground" },
  failed: { label: "Falhou", cls: "bg-red-100 text-red-800" },
};

const toDraft = (minutes: number): Pick<StepDraft, "amount" | "unit"> =>
  minutes && minutes % 1440 === 0 ? { amount: minutes / 1440, unit: "days" } : minutes && minutes % 60 === 0 ? { amount: minutes / 60, unit: "hours" } : { amount: minutes, unit: "minutes" };
const delayLabel = (minutes: number) => {
  if (!minutes) return "na hora";
  const { amount, unit } = toDraft(minutes);
  return `${amount} ${unit === "days" ? (amount === 1 ? "dia" : "dias") : unit === "hours" ? (amount === 1 ? "hora" : "horas") : "min"}`;
};
const hhmm = (t: string) => (t || "").slice(0, 5);
const OFFICIAL = ["waba", "whatsapp"];
const tplBody = (t?: Tpl) => (t?.components || []).find((c) => String(c.type).toUpperCase() === "BODY")?.text || "";
const tplVars = (text: string) => Array.from(new Set(Array.from(text.matchAll(/\{\{\s*([\w]+)\s*\}\}/g), (m) => m[1])));
// Só modelos sem mídia e sem variável no cabeçalho: a sequência preenche apenas o corpo
const plainHeader = (t: Tpl) => {
  const h = (t.components || []).find((c) => String(c.type).toUpperCase() === "HEADER");
  return !h || ((!h.format || String(h.format).toUpperCase() === "TEXT") && !tplVars(h.text || "").length);
};

type Props = { tenantId: string | null; channels: Channel[]; contacts: Contact[]; tags: string[] };

export function SequencesPanel({ tenantId, channels, contacts, tags }: Props) {
  const [items, setItems] = useState<Sequence[]>([]);
  const [stats, setStats] = useState<Record<string, Record<string, number>>>({});
  const [flows, setFlows] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Sequence | null>(null);
  const [enrollFor, setEnrollFor] = useState<Sequence | null>(null);
  const [peopleFor, setPeopleFor] = useState<Sequence | null>(null);

  const load = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    const [{ data }, { data: fl }, { data: en }] = await Promise.all([
      db.from("sequences").select("*, steps:sequence_steps(id, position, delay_minutes, message, flow_id, template_name, template_language, template_params, sent_count)").eq("tenant_id", tenantId).order("created_at", { ascending: false }),
      db.from("flows").select("id, name").eq("tenant_id", tenantId).order("name"),
      db.from("sequence_enrollments").select("sequence_id, status").eq("tenant_id", tenantId).limit(10000),
    ]);
    const counts: Record<string, Record<string, number>> = {};
    (en || []).forEach((r: { sequence_id: string; status: string }) => {
      counts[r.sequence_id] ??= {};
      counts[r.sequence_id][r.status] = (counts[r.sequence_id][r.status] || 0) + 1;
    });
    setItems(((data || []) as Sequence[]).map((s) => ({ ...s, steps: [...(s.steps || [])].sort((a, b) => a.position - b.position) })));
    setFlows(fl || []);
    setStats(counts);
    setLoading(false);
  }, [tenantId]);

  useEffect(() => { load(); }, [load]);

  const toggle = async (s: Sequence, on: boolean) => {
    const { error } = await db.from("sequences").update({ is_active: on }).eq("id", s.id);
    if (error) return toast.error(error.message);
    setItems((list) => list.map((x) => (x.id === s.id ? { ...x, is_active: on } : x)));
  };

  const remove = async (s: Sequence) => {
    if (!window.confirm(`Apagar a sequência "${s.name}"? Quem está inscrito para de receber.`)) return;
    const { error } = await db.from("sequences").delete().eq("id", s.id);
    if (error) return toast.error(error.message);
    toast.success("Sequência apagada");
    load();
  };

  const flowName = (id: string | null) => flows.find((f) => f.id === id)?.name || "fluxo";

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
          <div>
            <CardTitle className="flex items-center gap-2"><ListOrdered className="h-5 w-5" /> Sequências</CardTitle>
            <CardDescription>
              Mensagens em etapas para cada contato: a primeira sai depois do intervalo dela e cada uma das outras depois da anterior.
              Só envia dentro do horário e dos dias escolhidos e para quando o cliente responde.
            </CardDescription>
          </div>
          <Button onClick={() => setEditing({ id: "", name: "", channel_id: channels.find((c) => c.status === "active")?.id || null, is_active: true, exit_on_reply: true, on_finish: "finish", window_start: "08:00", window_end: "18:00", days: [1, 2, 3, 4, 5], steps: [] })} disabled={!tenantId}>
            <Plus className="h-4 w-4 mr-2" /> Nova sequência
          </Button>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
          ) : items.length === 0 ? (
            <p className="text-sm text-muted-foreground py-8 text-center">Nenhuma sequência ainda. Crie uma para acompanhar clientes depois da compra, do orçamento ou do primeiro contato.</p>
          ) : (
            <div className="space-y-3">
              {items.map((s) => {
                const st = stats[s.id] || {};
                return (
                  <div key={s.id} className="border rounded-lg p-4 space-y-3" data-sequence={s.name}>
                    <div className="flex flex-wrap items-center gap-3 justify-between">
                      <div className="flex items-center gap-3">
                        <Switch checked={s.is_active} onCheckedChange={(v) => toggle(s, v)} aria-label="Ativa" />
                        <div>
                          <p className="font-medium">{s.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {channels.find((c) => c.id === s.channel_id)?.name || "Sem canal"} · {hhmm(s.window_start)} às {hhmm(s.window_end)} ·{" "}
                            {(s.days?.length ? s.days : [0, 1, 2, 3, 4, 5, 6]).map((d) => DAYS[d]).join(", ")}
                            {s.exit_on_reply ? " · para na resposta" : ""}{s.on_finish === "restart" ? " · recomeça no fim" : ""}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" variant="outline" onClick={() => setEnrollFor(s)} disabled={!s.steps?.length}><UserPlus className="h-4 w-4 mr-1" /> Inscrever contatos</Button>
                        <Button size="sm" variant="outline" onClick={() => setPeopleFor(s)}><Users className="h-4 w-4 mr-1" /> Inscritos</Button>
                        <Button size="sm" variant="ghost" onClick={() => setEditing(s)} aria-label="Editar"><Pencil className="h-4 w-4" /></Button>
                        <Button size="sm" variant="ghost" onClick={() => remove(s)} aria-label="Apagar"><Trash2 className="h-4 w-4" /></Button>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2 text-xs">
                      {Object.entries(STATUS).filter(([k]) => st[k]).map(([k, v]) => (
                        <span key={k} className={`px-2 py-0.5 rounded ${v.cls}`}>{v.label}: {st[k]}</span>
                      ))}
                      {!Object.keys(st).length && <span className="text-muted-foreground">Ninguém inscrito ainda.</span>}
                    </div>
                    <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {(s.steps || []).map((step, i) => (
                        <li key={step.id} className="rounded-md bg-muted/50 p-2 text-sm">
                          <div className="flex justify-between text-xs text-muted-foreground mb-1">
                            <span>Etapa {i + 1} · {delayLabel(step.delay_minutes)}{i === 0 ? " após inscrever" : " após a anterior"}</span>
                            <span>{step.sent_count} enviadas</span>
                          </div>
                          <p className="line-clamp-2">{step.flow_id ? `Fluxo: ${flowName(step.flow_id)}` : step.message}</p>
                          {step.template_name && <p className="text-xs text-muted-foreground mt-1">Fora da janela de 24 h: modelo {step.template_name}</p>}
                        </li>
                      ))}
                    </ol>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {editing && <SequenceEditor seq={editing} tenantId={tenantId!} channels={channels} flows={flows} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
      {enrollFor && <EnrollDialog seq={enrollFor} contacts={contacts} tags={tags} onClose={() => setEnrollFor(null)} onDone={() => { setEnrollFor(null); load(); }} />}
      {peopleFor && <EnrolledDialog seq={peopleFor} onClose={() => { setPeopleFor(null); load(); }} />}
    </div>
  );
}

function SequenceEditor({ seq, tenantId, channels, flows, onClose, onSaved }: { seq: Sequence; tenantId: string; channels: Channel[]; flows: { id: string; name: string }[]; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(seq.name);
  const [channelId, setChannelId] = useState(seq.channel_id || "");
  const [start, setStart] = useState(hhmm(seq.window_start));
  const [end, setEnd] = useState(hhmm(seq.window_end));
  const [days, setDays] = useState<number[]>(seq.days?.length ? seq.days : [0, 1, 2, 3, 4, 5, 6]);
  const [exitOnReply, setExitOnReply] = useState(seq.exit_on_reply);
  const [onFinish, setOnFinish] = useState(seq.on_finish || "finish");
  const [steps, setSteps] = useState<StepDraft[]>(
    seq.steps?.length
      ? seq.steps.map((s) => ({ id: s.id, ...toDraft(s.delay_minutes), mode: s.flow_id ? "flow" : "text", message: s.message || "", flow_id: s.flow_id || "",
          template: s.template_name ? `${s.template_name}|${s.template_language || "pt_BR"}` : "", params: s.template_params || {}, sent_count: s.sent_count }))
      : [{ amount: 0, unit: "minutes", mode: "text", message: "", flow_id: "", template: "", params: {} }],
  );
  const [saving, setSaving] = useState(false);
  const [templates, setTemplates] = useState<Tpl[]>([]);
  const official = OFFICIAL.includes(channels.find((c) => c.id === channelId)?.type || "");

  useEffect(() => {
    if (!official) return setTemplates([]);
    db.functions.invoke("manage-waba-templates", { body: { action: "list", channelId } })
      .then(({ data }) => setTemplates(((data?.templates || []) as Tpl[]).filter((t) => t.status === "APPROVED" && plainHeader(t))));
  }, [official, channelId]);

  const patch = (i: number, p: Partial<StepDraft>) => setSteps((list) => list.map((s, k) => (k === i ? { ...s, ...p } : s)));

  const save = async () => {
    if (!name.trim()) return toast.error("Dê um nome para a sequência.");
    if (!channelId) return toast.error("Escolha o canal que vai enviar.");
    if (!days.length) return toast.error("Marque pelo menos um dia.");
    if (start >= end) return toast.error("O horário de início precisa ser antes do fim.");
    if (steps.some((s) => (s.mode === "text" ? !s.message.trim() && !(official && s.template) : !s.flow_id))) return toast.error("Toda etapa precisa de uma mensagem ou de um fluxo.");
    if (official && steps.some((s) => s.template && tplVars(tplBody(templates.find((t) => `${t.name}|${t.language}` === s.template))).some((k) => !s.params[k]?.trim())))
      return toast.error("Preencha as variáveis do modelo.");
    setSaving(true);
    try {
      const values = { name: name.trim(), channel_id: channelId, window_start: start, window_end: end, days: [...days].sort(), exit_on_reply: exitOnReply, on_finish: onFinish };
      let id = seq.id;
      if (id) {
        const { error } = await db.from("sequences").update(values).eq("id", id);
        if (error) throw error;
      } else {
        const { data, error } = await db.from("sequences").insert({ ...values, tenant_id: tenantId, is_active: true }).select("id").single();
        if (error) throw error;
        id = data.id;
      }
      // Etapas: atualiza as que existem (mantém o contador de enviadas), cria as novas e apaga as tiradas
      const keep = steps.filter((s) => s.id).map((s) => s.id!);
      const gone = (seq.steps || []).filter((s) => !keep.includes(s.id)).map((s) => s.id);
      if (gone.length) {
        const { error } = await db.from("sequence_steps").delete().in("id", gone);
        if (error) throw error;
      }
      for (const [position, s] of steps.entries()) {
        const [tName, tLang] = official && s.template ? s.template.split("|") : [null, null];
        const tVars = tName ? tplVars(tplBody(templates.find((t) => `${t.name}|${t.language}` === s.template))) : [];
        const row = {
          position, delay_minutes: Math.max(0, Math.round(Number(s.amount) || 0)) * UNIT_MIN[s.unit], message: s.mode === "text" ? s.message.trim() : null, flow_id: s.mode === "flow" ? s.flow_id : null,
          template_name: tName, template_language: tLang, template_params: tName ? Object.fromEntries(tVars.map((k) => [k, s.params[k] || ""])) : null,
        };
        const { error } = s.id ? await db.from("sequence_steps").update(row).eq("id", s.id) : await db.from("sequence_steps").insert({ ...row, sequence_id: id });
        if (error) throw error;
      }
      toast.success("Sequência salva");
      onSaved();
    } catch (e) {
      toast.error((e as Error).message || "Não foi possível salvar");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{seq.id ? "Editar sequência" : "Nova sequência"}</DialogTitle>
          <DialogDescription>Use {"{{nome}}"}, {"{{primeiro_nome}}"}, {"{{telefone}}"} ou {"{{email}}"} no texto para personalizar.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="seq-name">Nome</Label>
            <Input id="seq-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Pós-venda, Retorno de orçamento" />
          </div>
          <div className="space-y-1.5">
            <Label>Canal que envia</Label>
            <Select value={channelId} onValueChange={setChannelId}>
              <SelectTrigger><SelectValue placeholder="Escolha o canal" /></SelectTrigger>
              <SelectContent>{channels.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5"><Label htmlFor="seq-start">Envia das</Label><Input id="seq-start" type="time" value={start} onChange={(e) => setStart(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="seq-end">até as</Label><Input id="seq-end" type="time" value={end} onChange={(e) => setEnd(e.target.value)} /></div>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Dias</Label>
            <div className="flex flex-wrap gap-3">
              {DAYS.map((d, i) => (
                <label key={d} className="flex items-center gap-1.5 text-sm">
                  <Checkbox checked={days.includes(i)} onCheckedChange={(v) => setDays((list) => (v ? [...list, i] : list.filter((x) => x !== i)))} /> {d}
                </label>
              ))}
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm"><Switch checked={exitOnReply} onCheckedChange={setExitOnReply} /> Parar quando o cliente responder</label>
          <div className="space-y-1.5">
            <Label>No fim da última etapa</Label>
            <Select value={onFinish} onValueChange={setOnFinish}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="finish">Encerrar</SelectItem>
                <SelectItem value="restart">Recomeçar (no mínimo 1 dia depois)</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="space-y-3 pt-2">
          <Label>Etapas</Label>
          {steps.map((s, i) => (
            <div key={i} className="border rounded-md p-3 space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-medium">Etapa {i + 1}</span>
                <span className="text-muted-foreground">sai</span>
                <Input type="number" min={0} className="w-20 h-8" value={s.amount} onChange={(e) => patch(i, { amount: Number(e.target.value) })} aria-label={`Intervalo da etapa ${i + 1}`} />
                <Select value={s.unit} onValueChange={(v) => patch(i, { unit: v as Unit })}>
                  <SelectTrigger className="w-28 h-8"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="minutes">minutos</SelectItem>
                    <SelectItem value="hours">horas</SelectItem>
                    <SelectItem value="days">dias</SelectItem>
                  </SelectContent>
                </Select>
                <span className="text-muted-foreground">{i === 0 ? "após inscrever" : "após a anterior"}</span>
                {s.sent_count ? <Badge variant="secondary" className="ml-auto">{s.sent_count} enviadas</Badge> : null}
                <Button size="icon" variant="ghost" className={s.sent_count ? "" : "ml-auto"} disabled={steps.length === 1} onClick={() => setSteps((list) => list.filter((_, k) => k !== i))} aria-label={`Tirar etapa ${i + 1}`}><Trash2 className="h-4 w-4" /></Button>
              </div>
              <Tabs value={s.mode} onValueChange={(v) => patch(i, { mode: v as "text" | "flow" })}>
                <TabsList className="h-8"><TabsTrigger value="text" className="text-xs">Mensagem</TabsTrigger><TabsTrigger value="flow" className="text-xs">Fluxo do robô</TabsTrigger></TabsList>
              </Tabs>
              {s.mode === "text" ? (
                <div className="space-y-1.5">
                  <TemplatePicker tenantId={tenantId} use="sequence" onPick={(t) => patch(i, { message: t.message })} />
                  <Textarea rows={3} value={s.message} onChange={(e) => patch(i, { message: e.target.value })} placeholder="Oi {{primeiro_nome}}, tudo certo com o pedido?" aria-label={`Mensagem da etapa ${i + 1}`} />
                </div>
              ) : (
                <Select value={s.flow_id} onValueChange={(v) => patch(i, { flow_id: v })}>
                  <SelectTrigger><SelectValue placeholder={flows.length ? "Escolha o fluxo" : "Nenhum fluxo criado"} /></SelectTrigger>
                  <SelectContent>{flows.map((f) => <SelectItem key={f.id} value={f.id}>{f.name}</SelectItem>)}</SelectContent>
                </Select>
              )}
              {official && (
                <div className="space-y-2 rounded-md bg-muted/50 p-2">
                  <Label className="text-xs">Modelo aprovado para quem não escreveu nas últimas 24 h</Label>
                  <Select value={s.template || "none"} onValueChange={(v) => patch(i, { template: v === "none" ? "" : v })}>
                    <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Sem modelo (a etapa falha fora da janela)</SelectItem>
                      {templates.map((t) => <SelectItem key={`${t.name}|${t.language}`} value={`${t.name}|${t.language}`}>{t.name} ({t.language})</SelectItem>)}
                    </SelectContent>
                  </Select>
                  {s.template && tplVars(tplBody(templates.find((t) => `${t.name}|${t.language}` === s.template))).map((k) => (
                    <Input key={k} className="h-8" placeholder={`{{${k}}}: ex.: {{primeiro_nome}}`} value={s.params[k] || ""} onChange={(e) => patch(i, { params: { ...s.params, [k]: e.target.value } })} aria-label={`Variável ${k}`} />
                  ))}
                </div>
              )}
            </div>
          ))}
          <Button variant="outline" size="sm" onClick={() => setSteps((list) => [...list, { amount: 1, unit: "days", mode: "text", message: "", flow_id: "", template: "", params: {} }])}><Plus className="h-4 w-4 mr-1" /> Adicionar etapa</Button>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={save} disabled={saving}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Salvar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EnrollDialog({ seq, contacts, tags, onClose, onDone }: { seq: Sequence; contacts: Contact[]; tags: string[]; onClose: () => void; onDone: () => void }) {
  const [mode, setMode] = useState<"contacts" | "tag">("contacts");
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [tag, setTag] = useState("");
  const [saving, setSaving] = useState(false);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return contacts.filter((c) => !q || c.name?.toLowerCase().includes(q) || c.phone?.includes(q)).slice(0, 200);
  }, [contacts, search]);
  const tagCount = useMemo(() => contacts.filter((c) => tag && c.tags?.includes(tag)).length, [contacts, tag]);

  const submit = async () => {
    setSaving(true);
    const { data, error } = await db.functions.invoke("sequences", { body: mode === "tag" ? { action: "enroll", id: seq.id, tag } : { action: "enroll", id: seq.id, contact_ids: picked } });
    setSaving(false);
    if (error || data?.error) return toast.error(data?.error || error?.message || "Não foi possível inscrever");
    toast.success(data.enrolled ? `${data.enrolled} contato(s) inscrito(s)` : "Esses contatos já estavam na sequência");
    onDone();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Inscrever em "{seq.name}"</DialogTitle>
          <DialogDescription>Quem já está em andamento continua de onde parou. Quem concluiu, respondeu ou foi tirado volta para a primeira etapa.</DialogDescription>
        </DialogHeader>
        <Tabs value={mode} onValueChange={(v) => setMode(v as "contacts" | "tag")}>
          <TabsList><TabsTrigger value="contacts">Escolher contatos</TabsTrigger><TabsTrigger value="tag">Por etiqueta</TabsTrigger></TabsList>
        </Tabs>
        {mode === "contacts" ? (
          <div className="space-y-2">
            <Input placeholder="Buscar por nome ou telefone" value={search} onChange={(e) => setSearch(e.target.value)} />
            <ScrollArea className="h-64 border rounded-md">
              {shown.map((c) => (
                <label key={c.id} className="flex items-center gap-2 px-3 py-2 text-sm border-b last:border-0 cursor-pointer">
                  <Checkbox checked={picked.includes(c.id)} onCheckedChange={(v) => setPicked((list) => (v ? [...list, c.id] : list.filter((x) => x !== c.id)))} />
                  <span className="flex-1">{c.name}</span>
                  <span className="text-muted-foreground text-xs">{c.phone}</span>
                </label>
              ))}
            </ScrollArea>
            <p className="text-xs text-muted-foreground">{picked.length} selecionado(s)</p>
          </div>
        ) : (
          <div className="space-y-2">
            <Select value={tag} onValueChange={setTag}>
              <SelectTrigger><SelectValue placeholder={tags.length ? "Escolha a etiqueta" : "Nenhuma etiqueta nos contatos"} /></SelectTrigger>
              <SelectContent>{tags.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
            </Select>
            {tag && <p className="text-xs text-muted-foreground">{tagCount} contato(s) com essa etiqueta</p>}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={submit} disabled={saving || (mode === "tag" ? !tag : !picked.length)}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Inscrever</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EnrolledDialog({ seq, onClose }: { seq: Sequence; onClose: () => void }) {
  const [rows, setRows] = useState<Enrollment[] | null>(null);
  const [filter, setFilter] = useState("all");

  const load = useCallback(async () => {
    const { data } = await db.from("sequence_enrollments").select("id, step, status, next_at, last_error, contact:contacts(name, phone)").eq("sequence_id", seq.id).order("updated_at", { ascending: false }).limit(500);
    setRows((data || []) as Enrollment[]);
  }, [seq.id]);
  useEffect(() => { load(); }, [load]);

  const takeOut = async (r: Enrollment) => {
    const { error } = await db.from("sequence_enrollments").update({ status: "removed", next_at: null }).eq("id", r.id);
    if (error) return toast.error(error.message);
    load();
  };

  const total = seq.steps?.length || 0;
  const shown = (rows || []).filter((r) => filter === "all" || r.status === filter);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Inscritos em "{seq.name}"</DialogTitle>
          <DialogDescription>Onde cada contato está e quando sai a próxima etapa.</DialogDescription>
        </DialogHeader>
        <Select value={filter} onValueChange={setFilter}>
          <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos</SelectItem>
            {Object.entries(STATUS).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}
          </SelectContent>
        </Select>
        <ScrollArea className="h-80 border rounded-md">
          {rows === null ? (
            <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin" /></div>
          ) : shown.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-10">Ninguém aqui.</p>
          ) : shown.map((r) => (
            <div key={r.id} className="flex items-center gap-3 px-3 py-2 border-b last:border-0 text-sm">
              <div className="flex-1 min-w-0">
                <p className="truncate">{r.contact?.name || "Contato"} <span className="text-xs text-muted-foreground">{r.contact?.phone}</span></p>
                <p className="text-xs text-muted-foreground">
                  {r.status === "active"
                    ? `Etapa ${Math.min(r.step + 1, total)} de ${total}${r.next_at ? ` · ${new Date(r.next_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}` : " · enviando"}`
                    : r.last_error || `${Math.min(r.step, total)} de ${total} etapas enviadas`}
                </p>
              </div>
              <span className={`px-2 py-0.5 rounded text-xs ${STATUS[r.status]?.cls || ""}`}>{STATUS[r.status]?.label || r.status}</span>
              {r.status === "active" && <Button size="sm" variant="ghost" onClick={() => takeOut(r)}>Tirar</Button>}
            </div>
          ))}
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
