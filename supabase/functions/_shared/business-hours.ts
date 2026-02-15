interface BusinessHoursWindow {
  enabled?: boolean;
  timezone?: string;
  [key: string]: any;
}

interface DecisionPayload {
  stage: "business_hours" | "menu_routing" | "chatbot" | "fallback";
  outcome: string;
  details?: Record<string, any>;
}

const DEFAULT_OFFLINE_MESSAGE = "🌙 Estamos fora do horário de atendimento.";

const CHANNEL_OFFLINE_DEFAULTS: Record<string, string> = {
  telegram: "🌙 Estamos offline no momento. Em breve retornamos seu atendimento.",
  evolution: "🌙 Nosso atendimento via WhatsApp está fora do horário. Deixe sua mensagem.",
  waba: "🌙 Nosso atendimento via WhatsApp está fora do horário. Deixe sua mensagem.",
  whatsapp: "🌙 Nosso atendimento via WhatsApp está fora do horário. Deixe sua mensagem.",
  facebook: "🌙 Estamos fora do horário no Messenger. Retornaremos assim que possível.",
  instagram: "🌙 Estamos fora do horário no Instagram. Retornaremos assim que possível.",
  twilio: "🌙 Atendimento indisponível no momento. Retornaremos no próximo horário útil.",
};

function getDaySchedule(businessHours: BusinessHoursWindow, now: Date) {
  const dayNames = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  const dayKey = dayNames[now.getDay()];
  return businessHours?.[dayKey];
}

export function isWithinBusinessHoursWindow(businessHours: BusinessHoursWindow | null | undefined, now = new Date()): boolean {
  if (!businessHours?.enabled) return true;

  const daySchedule = getDaySchedule(businessHours, now);
  if (!daySchedule?.enabled) return false;

  const [startHour, startMinute] = String(daySchedule.start || "00:00").split(":").map(Number);
  const [endHour, endMinute] = String(daySchedule.end || "23:59").split(":").map(Number);

  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const startMinutes = startHour * 60 + startMinute;
  const endMinutes = endHour * 60 + endMinute;

  return currentMinutes >= startMinutes && currentMinutes <= endMinutes;
}

export function evaluateBusinessHours(channel: any, now = new Date()) {
  const businessHours = channel?.business_hours || channel?.chatbot_config?.business_hours || null;
  const withinBusinessHours = isWithinBusinessHoursWindow(businessHours, now);

  return {
    businessHours,
    withinBusinessHours,
  };
}

export function getOfflineMessageByChannel(channel: any): string {
  const channelType = (channel?.type || "").toLowerCase();
  const chatbotConfig = channel?.chatbot_config || {};
  const channelConfig = channel?.config || {};

  return chatbotConfig.offline_message
    || channelConfig.offline_message
    || CHANNEL_OFFLINE_DEFAULTS[channelType]
    || DEFAULT_OFFLINE_MESSAGE;
}

export async function recordDecisionMetadata(params: {
  supabaseAdmin: any;
  ticketId: string;
  channelId: string;
  contactId: string;
  decision: DecisionPayload;
}) {
  const { supabaseAdmin, ticketId, channelId, contactId, decision } = params;

  try {
    const { data: currentConversation } = await supabaseAdmin
      .from("conversation_metadata")
      .select("id, metadata")
      .eq("ticket_id", ticketId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const nextMetadata = {
      ...(currentConversation?.metadata || {}),
      channel_decision: {
        ...(currentConversation?.metadata?.channel_decision || {}),
        stage: decision.stage,
        outcome: decision.outcome,
        details: decision.details || {},
        updated_at: new Date().toISOString(),
      },
    };

    if (currentConversation?.id) {
      await supabaseAdmin
        .from("conversation_metadata")
        .update({ metadata: nextMetadata })
        .eq("id", currentConversation.id);
    } else {
      await supabaseAdmin
        .from("conversation_metadata")
        .insert({
          ticket_id: ticketId,
          channel_id: channelId,
          contact_id: contactId,
          metadata: nextMetadata,
        });
    }

    const { data: currentTicket } = await supabaseAdmin
      .from("tickets")
      .select("bot_state")
      .eq("id", ticketId)
      .maybeSingle();

    await supabaseAdmin
      .from("tickets")
      .update({
        bot_state: {
          ...(currentTicket?.bot_state || {}),
          channel_decision: {
            stage: decision.stage,
            outcome: decision.outcome,
            details: decision.details || {},
            updated_at: new Date().toISOString(),
          },
        },
      })
      .eq("id", ticketId);
  } catch (error) {
    console.log("⚠️ Could not record decision metadata:", error);
  }
}
