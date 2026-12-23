/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Tipos e lista das habilidades dos agentes de IA.
 */
export type SkillType = "tag" | "transfer" | "agent" | "close" | "crm" | "contact" | "contact_read" | "sequence";

export interface AgentSkill {
  type: SkillType;
  when?: string;
  queue_ids?: string[];
  agent_ids?: string[];
  column_ids?: string[];
  sequence_ids?: string[];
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
}

export const SKILLS: { type: SkillType; label: string; hint: string; list?: "queue_ids" | "agent_ids" | "column_ids" | "sequence_ids" }[] = [
  { type: "tag", label: "Pôr e tirar etiquetas", hint: "Ex.: marcar quem pediu orçamento." },
  { type: "transfer", label: "Transferir para uma fila", hint: "Passa a conversa para os atendentes da fila escolhida.", list: "queue_ids" },
  { type: "agent", label: "Passar para outro agente de IA", hint: "Outro agente continua a conversa.", list: "agent_ids" },
  { type: "close", label: "Concluir o atendimento", hint: "Encerra quando o assunto foi resolvido." },
  { type: "crm", label: "Criar e mover card no CRM", hint: "Cria o card do cliente ou move para a etapa.", list: "column_ids" },
  { type: "contact", label: "Alterar dados do contato", hint: "Grava nome, e-mail e campos que o cliente informar." },
  { type: "contact_read", label: "Ler os dados do contato", hint: "O agente vê nome, etiquetas, campos e o negócio no CRM." },
  { type: "sequence", label: "Inscrever em sequência", hint: "Coloca o cliente numa sequência de mensagens.", list: "sequence_ids" },
];

