/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Modelos de mensagem (tabela quick_replies): onde cada um pode ser usado e o filtro por fila.
 */
import { db } from "@/lib/db";

export type TemplateUse = "service" | "campaign" | "sequence" | "scheduled";

export interface MessageTemplate {
  id: string;
  tenant_id: string;
  shortcut: string;
  title: string | null;
  message: string;
  uses: TemplateUse[] | null;
  queue_ids: string[] | null;
  media_url: string | null;
  media_type: string | null;
  created_by: string | null;
}

export const USE_LABEL: Record<TemplateUse, string> = {
  service: "Atendimento",
  campaign: "Campanhas",
  sequence: "Sequências",
  scheduled: "Agendadas",
};

/** Vazio = vale em todo lugar / em todas as filas. */
export function fits(t: MessageTemplate, use?: TemplateUse, queueId?: string | null): boolean {
  if (use && t.uses?.length && !t.uses.includes(use)) return false;
  if (use === "service" && queueId && t.queue_ids?.length && !t.queue_ids.includes(queueId)) return false;
  return true;
}

export async function loadTemplates(tenantId: string): Promise<MessageTemplate[]> {
  const { data } = await db.from("quick_replies").select("*").eq("tenant_id", tenantId).order("shortcut").limit(500);
  return (data as MessageTemplate[]) || [];
}

export const templateName = (t: MessageTemplate) => t.title || `/${t.shortcut}`;
