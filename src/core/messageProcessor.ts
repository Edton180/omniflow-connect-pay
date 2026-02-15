import { normalizeIncoming, type NormalizedIncomingMessage } from "./normalizeMessage";
import { evaluateBusinessHours, getOfflineMessageByChannel } from "../../supabase/functions/_shared/business-hours.ts";
import { processMenuRouting } from "../../supabase/functions/_shared/menu-routing.ts";

interface ProcessorContext {
  supabaseAdmin: any;
  payload: Record<string, unknown>;
  sendMessage: (message: string) => Promise<void>;
}

interface ConversationRecord {
  id: string;
  ticket_id: string;
  contact_id: string;
  state: "idle" | "in_menu" | "waiting_option" | "routed_to_queue" | "assigned_to_agent" | "bot_active" | "closed";
}

async function getOrCreateConversation(ctx: ProcessorContext, normalized: NormalizedIncomingMessage): Promise<ConversationRecord> {
  const { supabaseAdmin } = ctx;

  let contact = null;
  if (normalized.contact_id) {
    const { data } = await supabaseAdmin.from("contacts").select("*").eq("id", normalized.contact_id).maybeSingle();
    contact = data;
  }

  if (!contact) {
    const { data } = await supabaseAdmin.from("contacts")
      .select("*")
      .eq("tenant_id", normalized.tenant_id)
      .or(`phone.eq.${normalized.external_user_id},metadata->>external_user_id.eq.${normalized.external_user_id}`)
      .maybeSingle();
    contact = data;
  }

  if (!contact) {
    const { data, error } = await supabaseAdmin.from("contacts").insert({
      tenant_id: normalized.tenant_id,
      name: normalized.external_user_id,
      phone: normalized.external_user_id,
      avatar_url: normalized.profile_picture,
      profile_picture_url: normalized.profile_picture,
      metadata: {
        external_user_id: normalized.external_user_id,
        source: "message_processor",
      },
    }).select().single();
    if (error) throw error;
    contact = data;
  } else if (normalized.profile_picture && normalized.profile_picture !== contact.profile_picture_url) {
    await supabaseAdmin.from("contacts").update({
      avatar_url: normalized.profile_picture,
      profile_picture_url: normalized.profile_picture,
    }).eq("id", contact.id);
  }

  const { data: existingTicket } = await supabaseAdmin.from("tickets")
    .select("*")
    .eq("contact_id", contact.id)
    .in("status", ["open", "in_progress", "pending"])
    .maybeSingle();

  let ticket = existingTicket;
  if (!ticket) {
    const { data, error } = await supabaseAdmin.from("tickets").insert({
      tenant_id: normalized.tenant_id,
      contact_id: contact.id,
      channel: String((normalized.raw_payload.channel as string) || "unknown"),
      status: "open",
      priority: "medium",
      last_message: normalized.content,
    }).select().single();
    if (error) throw error;
    ticket = data;
  } else {
    await supabaseAdmin.from("tickets").update({
      last_message: normalized.content,
      updated_at: new Date().toISOString(),
    }).eq("id", ticket.id);
  }

  const { data: existingConversation } = await supabaseAdmin.from("conversations")
    .select("*")
    .eq("channel_id", normalized.channel_id)
    .eq("contact_id", contact.id)
    .maybeSingle();

  if (existingConversation) {
    await supabaseAdmin.from("conversations").update({
      ticket_id: ticket.id,
      last_message_id: normalized.message_id,
      last_message_at: normalized.timestamp,
      updated_at: new Date().toISOString(),
    }).eq("id", existingConversation.id);

    return {
      id: existingConversation.id,
      ticket_id: ticket.id,
      contact_id: contact.id,
      state: existingConversation.state,
    };
  }

  const { data: createdConversation, error: conversationError } = await supabaseAdmin.from("conversations").insert({
    tenant_id: normalized.tenant_id,
    channel_id: normalized.channel_id,
    contact_id: contact.id,
    ticket_id: ticket.id,
    external_user_id: normalized.external_user_id,
    state: "in_menu",
    last_message_id: normalized.message_id,
    last_message_at: normalized.timestamp,
  }).select().single();

  if (conversationError) throw conversationError;

  return {
    id: createdConversation.id,
    ticket_id: ticket.id,
    contact_id: contact.id,
    state: createdConversation.state,
  };
}

export async function validateBusinessHours(
  supabaseAdmin: any,
  channelId: string,
  tenantId: string,
  sendMessage: (message: string) => Promise<void>,
): Promise<boolean> {
  const { data: channel } = await supabaseAdmin.from("channels")
    .select("*")
    .eq("id", channelId)
    .eq("tenant_id", tenantId)
    .maybeSingle();

  if (!channel) return false;

  const { withinBusinessHours } = evaluateBusinessHours(channel);
  if (!withinBusinessHours) {
    await sendMessage(getOfflineMessageByChannel(channel));
    return false;
  }

  return true;
}

async function processMenuSelection(ctx: ProcessorContext, conversation: ConversationRecord, normalized: NormalizedIncomingMessage) {
  const menuHandled = await processMenuRouting({
    supabaseAdmin: ctx.supabaseAdmin,
    channelId: normalized.channel_id,
    tenantId: normalized.tenant_id,
    ticketId: conversation.ticket_id,
    contactId: conversation.contact_id,
    messageContent: normalized.content,
    isNewTicket: conversation.state === "in_menu",
    sendMessage: ctx.sendMessage,
  });

  if (menuHandled) {
    const { data: ticket } = await ctx.supabaseAdmin.from("tickets").select("queue_id").eq("id", conversation.ticket_id).maybeSingle();
    await ctx.supabaseAdmin.from("conversations").update({
      state: ticket?.queue_id ? "routed_to_queue" : "waiting_option",
      updated_at: new Date().toISOString(),
    }).eq("id", conversation.id);
  }
}

async function assignAgent(ctx: ProcessorContext, conversation: ConversationRecord) {
  const { data: ticket } = await ctx.supabaseAdmin.from("tickets").select("id, queue_id").eq("id", conversation.ticket_id).maybeSingle();
  if (!ticket?.queue_id) return;

  const { data: queue } = await ctx.supabaseAdmin.from("queues").select("id, is_active, last_assigned_agent_id").eq("id", ticket.queue_id).maybeSingle();
  if (!queue?.is_active) return;

  const { data: members } = await ctx.supabaseAdmin.from("user_queues")
    .select("user_id")
    .eq("queue_id", queue.id)
    .order("created_at", { ascending: true });

  const agents = (members || []).map((m: any) => m.user_id);
  if (!agents.length) return;

  const currentIndex = queue.last_assigned_agent_id ? agents.indexOf(queue.last_assigned_agent_id) : -1;
  const nextAgentId = agents[(currentIndex + 1) % agents.length];

  await ctx.supabaseAdmin.rpc("route_ticket_transaction", {
    p_ticket_id: ticket.id,
    p_queue_id: queue.id,
    p_conversation_id: conversation.id,
    p_metadata: {
      assigned_via: "round_robin",
      assigned_to: nextAgentId,
    },
  });

  await ctx.supabaseAdmin.from("tickets").update({
    assigned_to: nextAgentId,
    updated_at: new Date().toISOString(),
  }).eq("id", ticket.id);

  await ctx.supabaseAdmin.from("queues").update({
    last_assigned_agent_id: nextAgentId,
    updated_at: new Date().toISOString(),
  }).eq("id", queue.id);

  await ctx.supabaseAdmin.from("conversations").update({
    state: "assigned_to_agent",
    updated_at: new Date().toISOString(),
  }).eq("id", conversation.id);
}

async function saveMessage(ctx: ProcessorContext, conversation: ConversationRecord, normalized: NormalizedIncomingMessage) {
  await ctx.supabaseAdmin.from("messages").insert({
    ticket_id: conversation.ticket_id,
    contact_id: conversation.contact_id,
    content: normalized.content,
    is_from_contact: true,
    external_message_id: normalized.message_id,
    external_channel: String((normalized.raw_payload.channel as string) || "unknown"),
    status: "received",
  });
}

export async function processIncomingMessage(payload: Record<string, unknown>, context: Omit<ProcessorContext, "payload">) {
  const normalized = normalizeIncoming(payload);

  const { data: processedAlready } = await context.supabaseAdmin
    .from("processed_messages")
    .select("id")
    .eq("channel_id", normalized.channel_id)
    .eq("message_id", normalized.message_id)
    .maybeSingle();

  if (processedAlready?.id) {
    return { ok: true, duplicated: true };
  }

  await context.supabaseAdmin.from("processed_messages").insert({
    tenant_id: normalized.tenant_id,
    channel_id: normalized.channel_id,
    message_id: normalized.message_id,
  });

  const conversation = await getOrCreateConversation({ ...context, payload }, normalized);

  const withinHours = await validateBusinessHours(
    context.supabaseAdmin,
    normalized.channel_id,
    normalized.tenant_id,
    context.sendMessage,
  );

  if (!withinHours) {
    return { ok: true, outside_hours: true };
  }

  if (conversation.state === "in_menu" || conversation.state === "waiting_option") {
    await processMenuSelection({ ...context, payload }, conversation, normalized);
  }

  const { data: updatedConversation } = await context.supabaseAdmin.from("conversations")
    .select("state")
    .eq("id", conversation.id)
    .maybeSingle();

  if (updatedConversation?.state === "routed_to_queue") {
    await assignAgent({ ...context, payload }, conversation);
  }

  await saveMessage({ ...context, payload }, conversation, normalized);

  return { ok: true };
}
