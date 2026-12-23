/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Tipos e lista das habilidades dos agentes de IA.
 */
export type SkillType = "tag" | "transfer" | "agent" | "close" | "crm" | "contact" | "contact_read" | "sequence" | "api" | "flow" | "mcp";

export interface AgentApi {
  name: string;
  description: string;
  method: "GET" | "POST";
  url: string;
  header_name?: string;
  header_value?: string;
}

export interface FollowUp {
  enabled: boolean;
  minutes: number;
  attempts: number;
  final_message: string;
  close: boolean;
}

export interface AgentSkill {
  type: SkillType;
  when?: string;
  queue_ids?: string[];
  agent_ids?: string[];
  column_ids?: string[];
  sequence_ids?: string[];
  flow_ids?: string[];
  apis?: AgentApi[];
  url?: string;
  token?: string;
}

export interface TeamFields {
  id?: string;
  description: string | null;
  role: "agent" | "supervisor";
  team_ids: string[];
  skills: AgentSkill[];
  tone: "friendly" | "formal" | "neutral";
  reply_length: "short" | "medium" | "long";
  split_messages: boolean;
  silent: boolean;
  follow_up: FollowUp | null;
}

export const SKILLS: { type: SkillType; label: string; hint: string; list?: "queue_ids" | "agent_ids" | "column_ids" | "sequence_ids" | "flow_ids" }[] = [
  { type: "tag", label: "Pôr e tirar etiquetas", hint: "Ex.: marcar quem pediu orçamento." },
  { type: "transfer", label: "Transferir para uma fila", hint: "Passa a conversa para os atendentes da fila escolhida.", list: "queue_ids" },
  { type: "agent", label: "Passar para outro agente de IA", hint: "Outro agente continua a conversa.", list: "agent_ids" },
  { type: "close", label: "Concluir o atendimento", hint: "Encerra quando o assunto foi resolvido." },
  { type: "crm", label: "Criar e mover card no CRM", hint: "Cria o card do cliente ou move para a etapa.", list: "column_ids" },
  { type: "contact", label: "Alterar dados do contato", hint: "Grava nome, e-mail e campos que o cliente informar." },
  { type: "contact_read", label: "Ler os dados do contato", hint: "O agente vê nome, etiquetas, campos e o negócio no CRM." },
  { type: "sequence", label: "Inscrever em sequência", hint: "Coloca o cliente numa sequência de mensagens.", list: "sequence_ids" },
  { type: "flow", label: "Iniciar fluxo do robô", hint: "Começa um fluxo na conversa e a IA para de responder.", list: "flow_ids" },
  { type: "api", label: "Chamar API", hint: "Consulta um sistema da empresa (pedido, estoque, agenda) e responde com o resultado." },
  { type: "mcp", label: "Consultar servidor MCP", hint: "Usa as ferramentas de um servidor MCP da empresa." },
];

