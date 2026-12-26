import { createContext, useContext } from "react";
import { Handle, Position, type NodeProps, type Node } from "@xyflow/react";
import { Play, MessageSquare, Image, HelpCircle, ListOrdered, GitBranch, Users, UserCheck, Tag, CircleStop, MapPin, Contact, QrCode, Timer, Clock, Bot, BotOff, Workflow, Webhook, Sparkles, Kanban, StickyNote, CalendarClock, Star, ListTodo, FileText, BadgeCheck, type LucideIcon } from "lucide-react";

/** Dados de um bloco do fluxo; cada tipo usa só os campos que precisa. */
export type BlockData = {
  text?: string;
  /** Mensagem: outros jeitos de dizer o mesmo texto; um é sorteado a cada envio */
  variations?: string[];
  url?: string;
  media_type?: string;
  caption?: string;
  variable?: string;
  save_to?: string;
  options?: { id: string; label: string }[];
  op?: string;
  value?: string;
  queue_id?: string;
  agent_id?: string;
  tags?: string;
  reason?: string;
  test_phone?: string;
  style?: string;
  button?: string;
  name?: string;
  address?: string;
  latitude?: string;
  longitude?: string;
  phone?: string;
  key?: string;
  key_type?: string;
  minutes?: number;
  days?: number[];
  start?: string;
  end?: string;
  ai_agent_id?: string;
  flow_id?: string;
  method?: string;
  path?: string;
  send?: boolean;
  column_id?: string;
  sequence_id?: string;
  validate?: string;
  hours?: number;
  priority?: string;
  /** Menu com opções de outro sistema: endereço (GET), caminho da lista e campos de texto e valor */
  source_url?: string;
  source_path?: string;
  source_label?: string;
  source_value?: string;
  /** Modelo do WhatsApp oficial: conexão, nome, idioma e variáveis do corpo */
  channel_id?: string;
  template_name?: string;
  template_language?: string;
  params?: Record<string, string>;
};

export type FlowNode = Node<BlockData>;

type BlockDef = {
  label: string;
  icon: LucideIcon;
  color: string;
  group: "Mensagens" | "Perguntas" | "Lógica" | "Atendimento" | "Integrações";
  /** Saídas com nome (menu e condição); sem isso, uma saída só. */
  outputs?: (d: BlockData) => { id: string; label: string }[];
  /** Bloco que termina o robô (não tem saída). */
  final?: boolean;
  summary: (d: BlockData, ctx: SummaryCtx) => string;
  initial: () => BlockData;
};

export type SummaryCtx = { queues: Record<string, string>; agents: Record<string, string>; aiAgents?: Record<string, string>; flows?: Record<string, string>; columns?: Record<string, string>; forms?: Record<string, string>; sequences?: Record<string, string> };

/** Nomes de filas e atendentes para o resumo dos blocos. */
export const SummaryContext = createContext<SummaryCtx>({ queues: {}, agents: {} });

const OPS: Record<string, string> = { equals: "é igual a", not_equals: "é diferente de", contains: "contém", filled: "está preenchida", empty: "está vazia", has_tag: "tem a etiqueta", not_has_tag: "não tem a etiqueta" };
const fmtMinutes = (m: number) => (m % 1440 === 0 ? `${m / 1440} dia(s)` : m % 60 === 0 ? `${m / 60} h` : `${m} min`);
const DAY_SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export const BLOCKS: Record<string, BlockDef> = {
  start: { label: "Início", icon: Play, color: "#16a34a", group: "Lógica", summary: (d) => (d.test_phone ? `Só para o número de teste ${d.test_phone}` : "Quando a conversa começa"), initial: () => ({}) },
  message: { label: "Mensagem", icon: MessageSquare, color: "#2563eb", group: "Mensagens", summary: (d) => (d.text || "Escreva a mensagem") + (d.variations?.filter((v) => v.trim()).length ? ` (+${d.variations.filter((v) => v.trim()).length} variações)` : ""), initial: () => ({ text: "{greeting}, {first_name}! 👋" }) },
  media: { label: "Arquivo ou mídia", icon: Image, color: "#0891b2", group: "Mensagens", summary: (d) => d.caption || d.url || "Escolha o arquivo", initial: () => ({ media_type: "image", url: "", caption: "" }) },
  template: { label: "Modelo do WhatsApp", icon: BadgeCheck, color: "#16a34a", group: "Mensagens", summary: (d) => (d.template_name ? `Modelo ${d.template_name}` : "Escolha o modelo aprovado"), initial: () => ({ text: "" }) },
  waba_form: { label: "Formulário do WhatsApp", icon: FileText, color: "#15803d", group: "Mensagens", summary: (d, c) => c.forms?.[d.flow_id || ""] || "Escolha o formulário", initial: () => ({ text: "" }) },
  location: { label: "Localização", icon: MapPin, color: "#0284c7", group: "Mensagens", summary: (d) => d.name || d.address || "Informe o endereço e as coordenadas", initial: () => ({ name: "", address: "", latitude: "", longitude: "" }) },
  contact: { label: "Cartão de contato", icon: Contact, color: "#4f46e5", group: "Mensagens", summary: (d) => [d.name, d.phone].filter(Boolean).join(" · ") || "Nome e telefone", initial: () => ({ name: "", phone: "" }) },
  pix: { label: "Cobrança Pix", icon: QrCode, color: "#059669", group: "Mensagens", summary: (d) => d.key ? `Chave ${d.key}` : "Informe a chave Pix", initial: () => ({ text: "Segue a chave Pix para pagamento:", key: "", key_type: "EVP", name: "" }) },
  question: { label: "Pergunta", icon: HelpCircle, color: "#7c3aed", group: "Perguntas", summary: (d) => `${d.text || "Pergunta"} → {${d.variable || "resposta"}}`, initial: () => ({ text: "Qual é o seu nome?", variable: "nome", save_to: "name" }) },
  menu: {
    label: "Menu de opções", icon: ListOrdered, color: "#9333ea", group: "Perguntas",
    outputs: (d) => d.source_url
      ? [{ id: "chosen", label: "Escolheu uma opção" }, { id: "fail", label: "Sem opções" }, { id: "invalid", label: "Não entendeu (3x)" }]
      : [...(d.options || []), { id: "invalid", label: "Não entendeu (3x)" }],
    summary: (d) => `${d.source_url ? "[De outro sistema] " : d.style === "buttons" ? "[Botões] " : d.style === "list" ? "[Lista] " : ""}${d.text || "Escolha uma opção"}`,
    initial: () => ({ style: "text", text: "Como podemos ajudar?", options: [{ id: crypto.randomUUID().slice(0, 8), label: "Vendas" }, { id: crypto.randomUUID().slice(0, 8), label: "Suporte" }] }),
  },
  condition: {
    label: "Condição (se)", icon: GitBranch, color: "#ea580c", group: "Lógica",
    outputs: () => [{ id: "yes", label: "Sim" }, { id: "no", label: "Não" }],
    summary: (d) => d.op === "has_tag" || d.op === "not_has_tag"
      ? `Contato ${OPS[d.op]} "${d.value || ""}"`
      : `{${d.variable || "variável"}} ${OPS[d.op || "equals"]}${d.op === "filled" || d.op === "empty" ? "" : ` "${d.value || ""}"`}`,
    initial: () => ({ variable: "", op: "equals", value: "" }),
  },
  hours: {
    label: "Horário", icon: Clock, color: "#0369a1", group: "Lógica",
    outputs: () => [{ id: "open", label: "Dentro do horário" }, { id: "closed", label: "Fora do horário" }],
    summary: (d) => `${(d.days || [1, 2, 3, 4, 5]).slice().sort().map((i) => DAY_SHORT[i]).join(", ")} · ${d.start || "08:00"} às ${d.end || "18:00"}`,
    initial: () => ({ days: [1, 2, 3, 4, 5], start: "08:00", end: "18:00" }),
  },
  subflow: { label: "Ir para outro fluxo", icon: Workflow, color: "#7c2d12", group: "Lógica", final: true, summary: (d, c) => c.flows?.[d.flow_id || ""] || "Escolha o fluxo", initial: () => ({}) },
  wait: { label: "Esperar", icon: Timer, color: "#64748b", group: "Lógica", summary: (d) => `Espera ${d.minutes || 1} min e continua`, initial: () => ({ minutes: 5 }) },
  queue: { label: "Transferir para fila", icon: Users, color: "#0d9488", group: "Atendimento", final: true, summary: (d, c) => c.queues[d.queue_id || ""] || "Escolha a fila", initial: () => ({ text: "Certo! Vou te passar para {queue_name}." }) },
  agent: { label: "Transferir para atendente", icon: UserCheck, color: "#0f766e", group: "Atendimento", final: true, summary: (d, c) => c.agents[d.agent_id || ""] || "Escolha o atendente", initial: () => ({ text: "Um atendente já vai falar com você." }) },
  ai: { label: "Transferir para IA", icon: Bot, color: "#6d28d9", group: "Atendimento", final: true, summary: (d, c) => c.aiAgents?.[d.ai_agent_id || ""] || "Escolha o agente de IA", initial: () => ({ text: "" }) },
  stop_bot: { label: "Desligar robô", icon: BotOff, color: "#475569", group: "Atendimento", final: true, summary: () => "Nenhum robô responde mais este contato", initial: () => ({ text: "" }) },
  evaluation: { label: "Pesquisa de satisfação", icon: Star, color: "#d97706", group: "Atendimento", final: true, summary: () => "Envia a avaliação e encerra o robô", initial: () => ({}) },
  task: { label: "Criar tarefa", icon: ListTodo, color: "#4d7c0f", group: "Atendimento", summary: (d, c) => `${d.text || "Retornar contato de {name}"} · ${d.hours || 24} h${d.agent_id && c.agents[d.agent_id] ? ` · ${c.agents[d.agent_id]}` : ""}`, initial: () => ({ text: "Retornar contato de {name}", hours: 24, priority: "medium" }) },
  tag: { label: "Etiquetar contato", icon: Tag, color: "#ca8a04", group: "Atendimento", summary: (d) => d.tags || "Etiquetas separadas por vírgula", initial: () => ({ tags: "" }) },
  webhook: {
    label: "Webhook (n8n, Make…)", icon: Webhook, color: "#be185d", group: "Integrações",
    outputs: () => [{ id: "ok", label: "Deu certo" }, { id: "fail", label: "Falhou" }],
    summary: (d) => `${d.method || "POST"} ${d.url || "Informe o endereço"}${d.variable ? ` → {${d.variable}}` : ""}`,
    initial: () => ({ method: "POST", url: "", variable: "", path: "" }),
  },
  ai_reply: { label: "Pergunta à IA", icon: Sparkles, color: "#9333ea", group: "Integrações", summary: (d) => `${d.text || "Escreva o pedido"}${d.variable ? ` → {${d.variable}}` : ""}`, initial: () => ({ text: "Resuma em uma frase o pedido do cliente: {pedido}", variable: "resumo", send: false }) },
  crm: { label: "Oportunidade no CRM", icon: Kanban, color: "#c2410c", group: "Integrações", summary: (d, c) => `${c.columns?.[d.column_id || ""] || "Escolha a coluna"}${d.value ? ` · R$ ${d.value}` : ""}`, initial: () => ({ value: "" }) },
  note: { label: "Anotação no contato", icon: StickyNote, color: "#a16207", group: "Integrações", summary: (d) => d.text || "Escreva a anotação", initial: () => ({ text: "Interesse: {setor}" }) },
  sequence: { label: "Inscrever em sequência", icon: ListOrdered, color: "#7c3aed", group: "Integrações", summary: (d, c) => c.sequences?.[d.sequence_id || ""] || "Escolha a sequência", initial: () => ({}) },
  schedule: { label: "Agendar mensagem", icon: CalendarClock, color: "#0e7490", group: "Integrações", summary: (d) => `Daqui a ${fmtMinutes(d.minutes || 1440)}: ${d.text || "mensagem"}`, initial: () => ({ text: "Oi {first_name}, conseguiu resolver?", minutes: 1440 }) },
  end: { label: "Encerrar atendimento", icon: CircleStop, color: "#dc2626", group: "Atendimento", final: true, summary: (d) => d.reason ? `Motivo: ${d.reason}` : (d.text || "Encerra a conversa"), initial: () => ({ text: "Obrigado pelo contato! 👋", reason: "" }) },
};

/** Desenho de um bloco no quadro. */
export function BlockNode({ type, data, selected }: NodeProps<FlowNode>) {
  const def = BLOCKS[type] || BLOCKS.message;
  const Icon = def.icon;
  const outs = def.outputs?.(data) || [];
  const ctx = useContext(SummaryContext);
  return (
    <div className={`w-60 rounded-xl border bg-card text-card-foreground shadow-sm ${selected ? "ring-2 ring-primary" : ""}`}>
      {type !== "start" && <Handle type="target" position={Position.Top} className="!h-3 !w-3 !bg-muted-foreground" />}
      <div className="flex items-center gap-2 rounded-t-xl px-3 py-2 text-sm font-semibold text-white" style={{ background: def.color }}>
        <Icon className="h-4 w-4" />
        {def.label}
      </div>
      <p className="line-clamp-3 whitespace-pre-wrap px-3 py-2 text-xs text-muted-foreground">{def.summary(data, ctx)}</p>
      {outs.length > 0 ? (
        <div className="space-y-1 border-t px-3 py-2">
          {outs.map((o) => (
            <div key={o.id} className="relative flex items-center justify-end text-[11px] text-foreground">
              <span className="truncate pr-2">{o.label || "Opção"}</span>
              <Handle id={o.id} type="source" position={Position.Right} className="!h-3 !w-3 !bg-primary" style={{ right: -18 }} />
            </div>
          ))}
        </div>
      ) : !def.final ? (
        <Handle type="source" position={Position.Bottom} className="!h-3 !w-3 !bg-primary" />
      ) : null}
    </div>
  );
}

export const nodeTypes = Object.fromEntries(Object.keys(BLOCKS).map((k) => [k, BlockNode]));

/** Organiza os blocos em camadas a partir do Início (cada camada uma linha). */
export function autoLayout(nodes: FlowNode[], edges: { source: string; target: string }[]): FlowNode[] {
  const start = nodes.find((n) => n.type === "start") || nodes[0];
  if (!start) return nodes;
  const level: Record<string, number> = { [start.id]: 0 };
  const queue = [start.id];
  while (queue.length) {
    const id = queue.shift()!;
    for (const e of edges.filter((e) => e.source === id)) {
      if (level[e.target] === undefined) {
        level[e.target] = level[id] + 1;
        queue.push(e.target);
      }
    }
  }
  const maxLevel = Math.max(0, ...Object.values(level));
  const rows: Record<number, string[]> = {};
  for (const n of nodes) {
    const l = level[n.id] ?? maxLevel + 1;
    (rows[l] ||= []).push(n.id);
  }
  return nodes.map((n) => {
    const l = level[n.id] ?? maxLevel + 1;
    const i = rows[l].indexOf(n.id);
    return { ...n, position: { x: (i - (rows[l].length - 1) / 2) * 300, y: l * 200 } };
  });
}
