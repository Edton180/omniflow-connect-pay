/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Agentes de IA do chatbot: conversam com o cliente com o histórico do atendimento e a base de
 * conhecimento, e passam para um atendente quando preciso (ai-agents).
 */
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { db } from "@/lib/db";
import { useTenantAccess } from "@/hooks/useTenantAccess";
import { availableModels } from "@/lib/aiModels";
import { TenantSelector } from "@/components/common/TenantSelector";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { Bot, History, Info, Loader2, MessageCircle, Pencil, Plus, Send, Trash2, UserRound, Users, Zap } from "lucide-react";
import { AgentTeamFields } from "@/components/ai/AgentTeamFields";
import { SKILLS, type TeamFields } from "@/components/ai/agentSkills";
import { AgentHistory } from "@/components/ai/AgentHistory";

export interface AiAgent extends TeamFields {
  id: string;
  name: string;
  instructions: string | null;
  model: string | null;
  channel_ids: string[];
  handoff_queue_id: string | null;
  handoff_message: string | null;
  handoff_keywords: string | null;
  max_replies: number;
  use_knowledge: boolean;
  temperature: number;
  is_active: boolean;
  knowledge_categories: string[];
}

type Draft = Omit<AiAgent, "id"> & { id?: string };
type ChatLine = { role: "cliente" | "agente"; text: string; handoff?: boolean; note?: boolean };

const DEFAULT_KEYWORDS = "atendente, humano, pessoa, falar com alguem, falar com alguém, suporte humano";

const newDraft = (): Draft => ({
  name: "",
  instructions: "",
  model: null,
  channel_ids: [],
  handoff_queue_id: null,
  handoff_message: "",
  handoff_keywords: DEFAULT_KEYWORDS,
  max_replies: 10,
  use_knowledge: true,
  temperature: 0.4,
  is_active: true,
  description: "",
  role: "agent",
  team_ids: [],
  skills: [],
  tone: "friendly",
  reply_length: "short",
  split_messages: false,
  silent: false,
  follow_up: null,
  knowledge_categories: [],
});

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.functions.invoke("ai-agents", { body });
  if (error) throw error;
  return data as T;
}

export default function AiAgents() {
  const { tenantId, tenants, isSuperAdmin, setSelectedTenantId, loading: tenantLoading } = useTenantAccess();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [chat, setChat] = useState<ChatLine[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const [history, setHistory] = useState(false);
  const chatEnd = useRef<HTMLDivElement>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["ai-agents", tenantId],
    queryFn: () => call<{ agents: AiAgent[]; own_keys: string[] }>({ action: "list", tenant_id: tenantId }),
    enabled: !!tenantId,
  });

  const { data: channels = [] } = useQuery({
    queryKey: ["ai-agent-channels", tenantId],
    queryFn: async () => {
      const { data } = await db.from("channels").select("id, name, type").eq("tenant_id", tenantId).order("name");
      return (data ?? []) as { id: string; name: string; type: string }[];
    },
    enabled: !!tenantId,
  });

  const { data: queues = [] } = useQuery({
    queryKey: ["ai-agent-queues", tenantId],
    queryFn: async () => {
      const { data } = await db.from("queues").select("id, name").eq("tenant_id", tenantId).order("name");
      return (data ?? []) as { id: string; name: string }[];
    },
    enabled: !!tenantId,
  });

  const { data: kbCategories = [] } = useQuery({
    queryKey: ["ai-agent-kb-categories", tenantId],
    queryFn: async () => {
      const { data } = await db.from("ai_knowledge_base").select("category").eq("tenant_id", tenantId);
      return [...new Set(((data ?? []) as { category: string | null }[]).map((r) => r.category).filter((c): c is string => !!c))].sort();
    },
    enabled: !!tenantId,
  });

  useEffect(() => { chatEnd.current?.scrollIntoView({ behavior: "smooth" }); }, [chat]);

  const agents = data?.agents ?? [];
  const noKey = data && data.own_keys.length === 0;
  const channelName = (id: string) => channels.find((c) => c.id === id)?.name ?? "Canal removido";

  const open = (a?: AiAgent) => {
    setChat([]);
    setChatInput("");
    setDraft(a ? { ...a, description: a.description ?? "", instructions: a.instructions ?? "", handoff_message: a.handoff_message ?? "", handoff_keywords: a.handoff_keywords ?? DEFAULT_KEYWORDS } : newDraft());
  };

  const save = async () => {
    if (!draft) return;
    if (!draft.name.trim()) return toast.error("Dê um nome ao agente");
    setSaving(true);
    try {
      const { id, ...agent } = draft;
      await call({ action: "save", tenant_id: tenantId, id, agent });
      toast.success("Agente salvo");
      setDraft(null);
      queryClient.invalidateQueries({ queryKey: ["ai-agents"] });
    } catch (e) {
      toast.error("Não foi possível salvar", { description: (e as Error).message });
    } finally {
      setSaving(false);
    }
  };

  const remove = async (a: AiAgent) => {
    if (!window.confirm(`Apagar o agente "${a.name}"? As conversas em andamento passam para o agente padrão do canal.`)) return;
    try {
      await call({ action: "delete", tenant_id: tenantId, id: a.id });
      queryClient.invalidateQueries({ queryKey: ["ai-agents"] });
    } catch (e) {
      toast.error("Não foi possível apagar", { description: (e as Error).message });
    }
  };

  const toggle = async (a: AiAgent, is_active: boolean) => {
    const { id, ...agent } = a;
    try {
      await call({ action: "save", tenant_id: tenantId, id, agent: { ...agent, is_active } });
      queryClient.invalidateQueries({ queryKey: ["ai-agents"] });
    } catch (e) {
      toast.error("Não foi possível alterar", { description: (e as Error).message });
    }
  };

  const sendTest = async () => {
    if (!draft || !chatInput.trim() || thinking) return;
    const lines: ChatLine[] = [...chat, { role: "cliente", text: chatInput.trim() }];
    setChat(lines);
    setChatInput("");
    setThinking(true);
    try {
      const res = await call<{ reply: string | null; handoff: boolean; parts?: string[]; actions?: { type: string }[]; routed_to?: string | null }>({
        action: "test",
        tenant_id: tenantId,
        id: draft.id,
        agent: draft,
        messages: lines.filter((l) => !l.handoff && !l.note).map(({ role, text }) => ({ role, text })),
      });
      const next = [...lines];
      if (res.routed_to) next.push({ role: "agente", text: `➜ O supervisor passou para ${res.routed_to}.`, note: true });
      if (res.reply && !draft.silent) (res.parts?.length ? res.parts : [res.reply]).forEach((p) => next.push({ role: "agente", text: p }));
      for (const a of res.actions ?? []) {
        next.push({ role: "agente", text: `⚙ Usaria: ${SKILLS.find((s) => s.type === a.type)?.label ?? a.type} ${JSON.stringify(a)}`, note: true });
      }
      if (res.handoff) next.push({ role: "agente", text: "➜ Aqui a conversa passaria para um atendente.", handoff: true });
      setChat(next);
    } catch (e) {
      toast.error("A IA não respondeu", { description: (e as Error).message });
    } finally {
      setThinking(false);
    }
  };

  return (
    <AppLayout>
      <div className="space-y-6 p-4 md:p-6">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2"><Bot className="h-6 w-6" /> Agentes de IA</h1>
            <p className="text-muted-foreground">Robôs que conversam com o cliente pelos canais, usando a base de conhecimento, e chamam um atendente quando preciso.</p>
          </div>
          <div className="flex gap-2 flex-wrap">
            {isSuperAdmin && tenants.length > 0 && <TenantSelector tenants={tenants} value={tenantId} onChange={setSelectedTenantId} />}
            <Button variant="outline" onClick={() => setHistory(true)} disabled={!tenantId}><History className="h-4 w-4 mr-2" /> Histórico da IA</Button>
            <Button onClick={() => open()} disabled={!tenantId}><Plus className="h-4 w-4 mr-2" /> Novo agente</Button>
          </div>
        </div>

        <Alert>
          <Info className="h-4 w-4" />
          <AlertTitle>Como o agente entra na conversa</AlertTitle>
          <AlertDescription className="space-y-1 text-sm">
            <p>Com menu no canal, o agente responde depois que o cliente escolhe a opção "Encaminhar para o chatbot". Sem menu, o primeiro agente ativo do canal responde direto.</p>
            <p>Ele passa para um atendente quando o cliente pede (palavras como "atendente"), quando não sabe responder ou depois do limite de respostas. O atendente pode devolver a conversa para a IA pelo botão no atendimento.</p>
            <p>As respostas usam a base de conhecimento (Chatbot › Base de conhecimento): quanto mais completa, melhor o agente.</p>
            <p>Monte uma equipe: um supervisor entende o que o cliente quer e passa para o agente certo. Cada agente pode ganhar habilidades (etiquetas, transferir, concluir, CRM, contato, sequência), e tudo fica no Histórico da IA.</p>
          </AlertDescription>
        </Alert>

        {noKey && (
          <Alert variant="destructive">
            <AlertTitle>Nenhuma chave de IA</AlertTitle>
            <AlertDescription>Cadastre a chave de um provedor em Chatbot › Provedores de IA para o agente responder.</AlertDescription>
          </Alert>
        )}
        {tenantLoading || isLoading ? (
          <Skeleton className="h-40 w-full" />
        ) : agents.length === 0 ? (
          <Card><CardContent className="py-10 text-center text-muted-foreground">Nenhum agente ainda. Crie o primeiro e teste a conversa antes de ativar.</CardContent></Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {agents.map((a) => (
              <Card key={a.id}>
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <CardTitle className="text-lg flex items-center gap-2">{a.role === "supervisor" ? <Users className="h-5 w-5 text-primary" /> : <Bot className="h-5 w-5 text-primary" />} {a.name}</CardTitle>
                    <Switch checked={a.is_active} onCheckedChange={(v) => toggle(a, v)} title={a.is_active ? "Ativo" : "Desativado"} />
                  </div>
                  <CardDescription className="line-clamp-2">{a.description || a.instructions || "Sem instruções próprias: usa a personalidade do chatbot."}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex flex-wrap gap-1">
                    {a.role === "supervisor" && <Badge>Supervisor · {a.team_ids.length} na equipe</Badge>}
                    {a.skills.length > 0 && <Badge variant="secondary"><Zap className="h-3 w-3 mr-1" />{a.skills.length} habilidade{a.skills.length > 1 ? "s" : ""}</Badge>}
                    {a.silent && <Badge variant="outline">Silencioso</Badge>}
                    {a.channel_ids.length === 0 ? <Badge variant="secondary">Todos os canais</Badge> : a.channel_ids.map((c) => <Badge key={c} variant="outline">{channelName(c)}</Badge>)}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Até {a.max_replies} respostas por conversa{a.handoff_queue_id ? ` · passa para a fila ${queues.find((q) => q.id === a.handoff_queue_id)?.name ?? ""}` : ""}
                  </p>
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => open(a)}><Pencil className="h-4 w-4 mr-1" /> Editar e testar</Button>
                    <Button size="sm" variant="ghost" onClick={() => remove(a)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Dialog open={!!draft} onOpenChange={(o) => !o && setDraft(null)}>
        <DialogContent className="max-w-5xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{draft?.id ? "Editar agente" : "Novo agente"}</DialogTitle>
            <DialogDescription>Escreva como o agente deve atender e teste ao lado. O teste não envia nada ao cliente.</DialogDescription>
          </DialogHeader>
          {draft && (
            <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label>Nome do agente</Label>
                    <Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Luna" />
                  </div>
                  <div className="space-y-1">
                    <Label>Modelo de IA</Label>
                    <Select value={draft.model ?? "default"} onValueChange={(v) => setDraft({ ...draft, model: v === "default" ? null : v })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="default">Padrão do sistema</SelectItem>
                        {availableModels.map((m) => <SelectItem key={m.id} value={m.id}>{m.name} ({m.provider})</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="space-y-1">
                  <Label>Instruções (como atender)</Label>
                  <Textarea rows={6} value={draft.instructions ?? ""} onChange={(e) => setDraft({ ...draft, instructions: e.target.value })}
                    placeholder="Você atende a Pizzaria Bella. Ajude com cardápio, horários e pedidos. Para pedidos, pergunte sabor, tamanho e endereço. Seja simpático e use emojis com moderação." />
                </div>
                <AgentTeamFields<Draft> tenantId={tenantId} draft={draft} setDraft={setDraft} agents={agents} queues={queues} />
                <div className="space-y-2">
                  <Label>Canais onde o agente responde</Label>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {channels.map((c) => (
                      <label key={c.id} className="flex items-center gap-2 text-sm">
                        <Checkbox checked={draft.channel_ids.includes(c.id)}
                          onCheckedChange={(v) => setDraft({ ...draft, channel_ids: v ? [...draft.channel_ids, c.id] : draft.channel_ids.filter((x) => x !== c.id) })} />
                        {c.name} <span className="text-muted-foreground">({c.type})</span>
                      </label>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground">Nenhum marcado = todos os canais.</p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label>Passar para a fila</Label>
                    <Select value={draft.handoff_queue_id ?? "none"} onValueChange={(v) => setDraft({ ...draft, handoff_queue_id: v === "none" ? null : v })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Manter a fila atual</SelectItem>
                        {queues.map((q) => <SelectItem key={q.id} value={q.id}>{q.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label>Máximo de respostas por conversa</Label>
                    <Input type="number" min={1} max={100} value={draft.max_replies} onChange={(e) => setDraft({ ...draft, max_replies: Number(e.target.value) || 1 })} />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label>Mensagem ao passar para um atendente</Label>
                  <Input value={draft.handoff_message ?? ""} onChange={(e) => setDraft({ ...draft, handoff_message: e.target.value })} placeholder="Vou chamar um atendente para continuar com você. Um momento, por favor." />
                </div>
                <div className="space-y-1">
                  <Label>Palavras que chamam um atendente</Label>
                  <Input value={draft.handoff_keywords ?? ""} onChange={(e) => setDraft({ ...draft, handoff_keywords: e.target.value })} />
                  <p className="text-xs text-muted-foreground">Separadas por vírgula.</p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="flex items-center justify-between gap-2 rounded-md border p-3">
                    <Label>Usar a base de conhecimento</Label>
                    <Switch checked={draft.use_knowledge} onCheckedChange={(v) => setDraft({ ...draft, use_knowledge: v })} />
                  </div>
                  {draft.use_knowledge && kbCategories.length > 0 && (
                    <div className="space-y-1 sm:col-span-2 rounded-md border p-3" data-testid="agent-kb-categories">
                      <Label>Categorias da base que este agente usa</Label>
                      <div className="flex flex-wrap gap-3">
                        {kbCategories.map((c) => (
                          <label key={c} className="flex items-center gap-2 text-sm">
                            <Checkbox checked={draft.knowledge_categories.includes(c)}
                              onCheckedChange={(v) => setDraft({ ...draft, knowledge_categories: v ? [...draft.knowledge_categories, c] : draft.knowledge_categories.filter((x) => x !== c) })} />
                            {c}
                          </label>
                        ))}
                      </div>
                      <p className="text-xs text-muted-foreground">Nenhuma marcada = toda a base. Arquivos e tabelas entram só no trecho ligado à conversa.</p>
                    </div>
                  )}
                  <div className="space-y-1">
                    <Label>Criatividade ({draft.temperature.toFixed(1)})</Label>
                    <input type="range" min={0} max={1} step={0.1} value={draft.temperature} className="w-full"
                      onChange={(e) => setDraft({ ...draft, temperature: Number(e.target.value) })} />
                    <p className="text-xs text-muted-foreground">Mais baixo = respostas mais previsíveis.</p>
                  </div>
                </div>
              </div>

              <div className="flex flex-col rounded-lg border bg-muted/30">
                <div className="border-b p-3 text-sm font-medium flex items-center gap-2"><MessageCircle className="h-4 w-4" /> Testar conversa</div>
                <div className="flex-1 min-h-[300px] max-h-[420px] overflow-y-auto p-3 space-y-2">
                  {chat.length === 0 && <p className="text-sm text-muted-foreground text-center py-8">Escreva como se fosse o cliente.</p>}
                  {chat.map((l, i) => (
                    <div key={i} className={`flex ${l.role === "cliente" ? "justify-end" : "justify-start"}`}>
                      <div className={`max-w-[85%] rounded-lg px-3 py-2 text-sm whitespace-pre-wrap break-words ${l.note ? "bg-sky-500/10 text-xs text-muted-foreground" : l.handoff ? "bg-amber-500/15 text-foreground" : l.role === "cliente" ? "bg-primary text-primary-foreground" : "bg-background border"}`}>
                        {l.role === "agente" && !l.handoff && !l.note && <Bot className="h-3 w-3 inline mr-1" />}
                        {l.role === "cliente" && <UserRound className="h-3 w-3 inline mr-1" />}
                        {l.text}
                      </div>
                    </div>
                  ))}
                  {thinking && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
                  <div ref={chatEnd} />
                </div>
                <form className="border-t p-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); sendTest(); }}>
                  <Input value={chatInput} onChange={(e) => setChatInput(e.target.value)} placeholder="Mensagem do cliente" />
                  <Button type="submit" size="icon" disabled={thinking || !chatInput.trim()}><Send className="h-4 w-4" /></Button>
                </form>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDraft(null)}>Fechar</Button>
            <Button onClick={save} disabled={saving}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />} Salvar agente</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <AgentHistory tenantId={tenantId} agents={agents} open={history} onOpenChange={setHistory} />
    </AppLayout>
  );
}
