/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Equipe de IA no editor do agente: papel (atendente ou supervisor), equipe do supervisor, tom,
 * tamanho, quebra de textos, modo silencioso e habilidades.
 */
import { useQuery } from "@tanstack/react-query";
import { db } from "@/lib/db";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SKILLS, type AgentApi, type AgentSkill, type SkillType, type TeamFields } from "@/components/ai/agentSkills";
import { Button } from "@/components/ui/button";
import { Plus, Trash2 } from "lucide-react";

type Opt = { id: string; name: string };

export function AgentTeamFields<T extends TeamFields>({ tenantId, draft, setDraft, agents, queues }: {
  tenantId: string | null;
  draft: T;
  setDraft: (d: T) => void;
  agents: (Opt & { role: string })[];
  queues: Opt[];
}) {
  const { data: columns = [] } = useQuery({
    queryKey: ["ai-agent-columns", tenantId],
    queryFn: async () => {
      const [{ data: cols }, { data: pipes }] = await Promise.all([
        db.from("crm_columns").select("id, name, pipeline_id").eq("tenant_id", tenantId).order("position"),
        db.from("crm_pipelines").select("id, name").eq("tenant_id", tenantId),
      ]);
      const pipe = new Map(((pipes ?? []) as Opt[]).map((p) => [p.id, p.name]));
      return ((cols ?? []) as (Opt & { pipeline_id: string | null })[]).map((c) => ({ id: c.id, name: c.pipeline_id && pipe.get(c.pipeline_id) ? `${pipe.get(c.pipeline_id)} › ${c.name}` : c.name })).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    },
    enabled: !!tenantId,
  });
  const { data: sequences = [] } = useQuery({
    queryKey: ["ai-agent-sequences", tenantId],
    queryFn: async () => {
      const { data } = await db.from("sequences").select("id, name").eq("tenant_id", tenantId).order("name");
      return (data ?? []) as Opt[];
    },
    enabled: !!tenantId,
  });
  const { data: flows = [] } = useQuery({
    queryKey: ["ai-agent-flows", tenantId],
    queryFn: async () => {
      const { data } = await db.from("flows").select("id, name").eq("tenant_id", tenantId).order("name");
      return (data ?? []) as Opt[];
    },
    enabled: !!tenantId,
  });
  const others = agents.filter((a) => a.id !== draft.id && a.role !== "supervisor");
  const lists: Record<string, Opt[]> = { queue_ids: queues, agent_ids: others, column_ids: columns, sequence_ids: sequences, flow_ids: flows };
  const skill = (t: SkillType) => draft.skills.find((s) => s.type === t);
  const setSkill = (t: SkillType, s: AgentSkill | null) =>
    setDraft({ ...draft, skills: s ? [...draft.skills.filter((x) => x.type !== t), s] : draft.skills.filter((x) => x.type !== t) });
  const pick = (ids: string[], id: string, on: boolean) => (on ? [...ids, id] : ids.filter((x) => x !== id));

  return (
    <div className="space-y-4" data-testid="agent-team">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-1">
          <Label>Papel</Label>
          <Select value={draft.role} onValueChange={(v) => setDraft({ ...draft, role: v as TeamFields["role"] })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="agent">Atendente</SelectItem>
              <SelectItem value="supervisor">Supervisor (escolhe o agente)</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label>Tom</Label>
          <Select value={draft.tone} onValueChange={(v) => setDraft({ ...draft, tone: v as TeamFields["tone"] })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="friendly">Simpático</SelectItem>
              <SelectItem value="formal">Formal</SelectItem>
              <SelectItem value="neutral">Direto</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label>Tamanho da resposta</Label>
          <Select value={draft.reply_length} onValueChange={(v) => setDraft({ ...draft, reply_length: v as TeamFields["reply_length"] })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="short">Curta</SelectItem>
              <SelectItem value="medium">Média</SelectItem>
              <SelectItem value="long">Completa</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="space-y-1">
        <Label>Descrição (o que este agente resolve)</Label>
        <Textarea rows={2} value={draft.description ?? ""} onChange={(e) => setDraft({ ...draft, description: e.target.value })}
          placeholder="Pedidos, cardápio e orçamentos. O supervisor usa esta descrição para escolher o agente." />
      </div>

      {draft.role === "supervisor" ? (
        <div className="space-y-2 rounded-md border p-3" data-testid="agent-team-members">
          <Label>Equipe do supervisor</Label>
          <p className="text-xs text-muted-foreground">O supervisor entende o que o cliente quer e passa a conversa para o agente certo. Se não der para saber, faz uma pergunta.</p>
          {others.length === 0 && <p className="text-sm text-muted-foreground">Crie antes os agentes atendentes.</p>}
          <div className="grid gap-2 sm:grid-cols-2">
            {others.map((a) => (
              <label key={a.id} className="flex items-center gap-2 text-sm">
                <Checkbox checked={draft.team_ids.includes(a.id)} onCheckedChange={(v) => setDraft({ ...draft, team_ids: pick(draft.team_ids, a.id, !!v) })} />
                {a.name}
              </label>
            ))}
          </div>
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex items-center justify-between gap-2 rounded-md border p-3">
              <div>
                <Label>Quebrar textos longos</Label>
                <p className="text-xs text-muted-foreground">Manda um parágrafo por mensagem.</p>
              </div>
              <Switch checked={draft.split_messages} onCheckedChange={(v) => setDraft({ ...draft, split_messages: v })} />
            </div>
            <div className="flex items-center justify-between gap-2 rounded-md border p-3">
              <div>
                <Label>Modo silencioso</Label>
                <p className="text-xs text-muted-foreground">Só usa as habilidades, sem responder. O atendimento segue normal.</p>
              </div>
              <Switch checked={draft.silent} onCheckedChange={(v) => setDraft({ ...draft, silent: v })} />
            </div>
          </div>
          <FollowUpFields draft={draft} setDraft={setDraft} />
          <div className="space-y-2" data-testid="agent-skills">
            <Label>Habilidades (o que o agente pode fazer)</Label>
            {SKILLS.map((d) => {
              const s = skill(d.type);
              return (
                <div key={d.type} className="rounded-md border p-3 space-y-2">
                  <label className="flex items-start gap-2 text-sm">
                    <Checkbox checked={!!s} onCheckedChange={(v) => setSkill(d.type, v ? { type: d.type, when: "", ...(d.list ? { [d.list]: [] } : {}), ...(d.type === "api" ? { apis: [newApi()] } : {}), ...(d.type === "mcp" ? { url: "", token: "" } : {}) } : null)} />
                    <span><span className="font-medium">{d.label}</span> <span className="text-muted-foreground">· {d.hint}</span></span>
                  </label>
                  {s && d.list && (
                    <div className="grid gap-1 sm:grid-cols-2 pl-6">
                      {lists[d.list].length === 0 && <p className="text-xs text-muted-foreground">Nada cadastrado ainda.</p>}
                      {lists[d.list].map((o) => (
                        <label key={o.id} className="flex items-center gap-2 text-xs">
                          <Checkbox checked={(s[d.list!] ?? []).includes(o.id)} onCheckedChange={(v) => setSkill(d.type, { ...s, [d.list!]: pick(s[d.list!] ?? [], o.id, !!v) })} />
                          {o.name}
                        </label>
                      ))}
                    </div>
                  )}
                  {s && d.type === "api" && (
                    <div className="space-y-2 pl-6" data-testid="agent-apis">
                      {(s.apis ?? []).map((a, i) => {
                        const set = (p: Partial<AgentApi>) => setSkill("api", { ...s, apis: (s.apis ?? []).map((x, j) => (j === i ? { ...x, ...p } : x)) });
                        return (
                          <div key={i} className="grid gap-2 rounded border bg-muted/30 p-2 sm:grid-cols-[120px_90px_1fr_auto]">
                            <Input className="h-8 text-xs" value={a.name} onChange={(e) => set({ name: e.target.value })} placeholder="nome" />
                            <Select value={a.method} onValueChange={(v) => set({ method: v as AgentApi["method"] })}>
                              <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                              <SelectContent><SelectItem value="GET">GET</SelectItem><SelectItem value="POST">POST</SelectItem></SelectContent>
                            </Select>
                            <Input className="h-8 text-xs" value={a.url} onChange={(e) => set({ url: e.target.value })} placeholder="https://seu-sistema.com/api/pedido" />
                            <Button type="button" size="icon" variant="ghost" className="h-8 w-8" onClick={() => setSkill("api", { ...s, apis: (s.apis ?? []).filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4" /></Button>
                            <Input className="h-8 text-xs sm:col-span-2" value={a.header_name ?? ""} onChange={(e) => set({ header_name: e.target.value })} placeholder="Cabeçalho (ex.: Authorization)" />
                            <Input className="h-8 text-xs sm:col-span-2" type="password" value={a.header_value ?? ""} onChange={(e) => set({ header_value: e.target.value })} placeholder="Valor do cabeçalho (chave)" />
                            <Input className="h-8 text-xs sm:col-span-4" value={a.description} onChange={(e) => set({ description: e.target.value })} placeholder="O que ela faz e quais dados pede. Ex.: situação do pedido pelo número (numero)" />
                          </div>
                        );
                      })}
                      {(s.apis ?? []).length < 10 && (
                        <Button type="button" size="sm" variant="outline" onClick={() => setSkill("api", { ...s, apis: [...(s.apis ?? []), newApi()] })}><Plus className="h-3 w-3 mr-1" /> API</Button>
                      )}
                      <p className="text-xs text-muted-foreground">GET manda os dados no endereço; POST manda em JSON com a conversa e o contato. A IA recebe a resposta e responde o cliente com ela.</p>
                    </div>
                  )}
                  {s && d.type === "mcp" && (
                    <div className="grid gap-2 pl-6 sm:grid-cols-2" data-testid="agent-mcp">
                      <Input className="h-8 text-xs" value={s.url ?? ""} onChange={(e) => setSkill("mcp", { ...s, url: e.target.value })} placeholder="https://seu-servidor.com/mcp" />
                      <Input className="h-8 text-xs" type="password" value={s.token ?? ""} onChange={(e) => setSkill("mcp", { ...s, token: e.target.value })} placeholder="Token (opcional)" />
                    </div>
                  )}
                  {s && d.type !== "contact_read" && (
                    <Input className="h-8 text-xs ml-6 w-[calc(100%-1.5rem)]" value={s.when ?? ""} onChange={(e) => setSkill(d.type, { ...s, when: e.target.value })}
                      placeholder="Quando usar (opcional). Ex.: quando o cliente pedir orçamento" />
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

const newApi = (): AgentApi => ({ name: "", description: "", method: "GET", url: "", header_name: "", header_value: "" });

function FollowUpFields<T extends TeamFields>({ draft, setDraft }: { draft: T; setDraft: (d: T) => void }) {
  const f = draft.follow_up ?? { enabled: false, minutes: 30, attempts: 1, final_message: "", close: false };
  const set = (p: Partial<typeof f>) => setDraft({ ...draft, follow_up: { ...f, ...p } });
  return (
    <div className="space-y-3 rounded-md border p-3" data-testid="agent-follow-up">
      <div className="flex items-center justify-between gap-2">
        <div>
          <Label>Follow-up quando o cliente some</Label>
          <p className="text-xs text-muted-foreground">A IA retoma a conversa de onde parou. Depois da última tentativa, manda a mensagem final.</p>
        </div>
        <Switch checked={f.enabled} onCheckedChange={(v) => set({ enabled: v })} />
      </div>
      {f.enabled && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label className="text-xs">Esperar (minutos)</Label>
            <Input type="number" min={5} max={1440} value={f.minutes} onChange={(e) => set({ minutes: Number(e.target.value) || 30 })} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Tentativas</Label>
            <Input type="number" min={1} max={5} value={f.attempts} onChange={(e) => set({ attempts: Number(e.target.value) || 1 })} />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label className="text-xs">Mensagem final</Label>
            <Input value={f.final_message} onChange={(e) => set({ final_message: e.target.value })} placeholder="Vou encerrar por aqui. Quando quiser, é só chamar!" />
          </div>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <Checkbox checked={f.close} onCheckedChange={(v) => set({ close: !!v })} /> Concluir o atendimento depois da mensagem final
          </label>
        </div>
      )}
    </div>
  );
}
