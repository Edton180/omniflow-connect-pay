import { serve } from "https://deno.land/std@0.208.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.74.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { channelId, contactId, ticketId, messageType } = await req.json();

    console.log("📤 Enviando mensagem automática:", { channelId, contactId, ticketId, messageType });

    if (!channelId || !contactId || !ticketId) {
      return new Response(
        JSON.stringify({ error: "Campos obrigatórios ausentes" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    );

    // Buscar configurações do canal
    const { data: channel, error: channelError } = await supabaseAdmin
      .from("channels")
      .select("*")
      .eq("id", channelId)
      .single();

    if (channelError || !channel) {
      console.error("❌ Canal não encontrado:", channelError);
      return new Response(
        JSON.stringify({ error: "Canal não encontrado" }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const chatbotConfig = channel.chatbot_config || {};

    const normalizeText = (value: unknown): string => {
      if (typeof value !== "string") return "";
      const normalized = value.trim();
      if (!normalized) return "";
      const lowered = normalized.toLowerCase();
      if (lowered === "undefined" || lowered === "null") return "";
      return normalized;
    };

    const buildMenuFromChannelMenus = async (): Promise<string> => {
      const { data: menu } = await supabaseAdmin
        .from("channel_menus")
        .select("id, menu_items(*)")
        .eq("channel_id", channelId)
        .eq("is_active", true)
        .order("level", { ascending: true })
        .order("position", { ascending: true })
        .limit(1)
        .maybeSingle();

      const items = (menu?.menu_items || [])
        .filter((item: any) => item.is_active !== false)
        .sort((a: any, b: any) => (a.position ?? 0) - (b.position ?? 0));

      if (items.length === 0) return "";

      const queueIds = Array.from(new Set(
        items
          .filter((item: any) => {
            const actionType = normalizeText(item.action_type).toLowerCase();
            return ["forward_to_queue", "queue"].includes(actionType) && !!item.target_id;
          })
          .map((item: any) => item.target_id),
      ));

      const queueNameMap: Record<string, string> = {};
      if (queueIds.length > 0) {
        const { data: queues } = await supabaseAdmin
          .from("queues")
          .select("id, name")
          .in("id", queueIds);

        for (const queue of queues || []) {
          const queueName = normalizeText(queue.name);
          if (queue.id && queueName) {
            queueNameMap[queue.id] = queueName;
          }
        }
      }

      const options = items
        .map((item: any) => {
          const key = normalizeText(item.option_key) || "-";
          const label = normalizeText(item.option_label)
            || normalizeText(item.label)
            || normalizeText(item.name)
            || normalizeText(item.target_id ? queueNameMap[item.target_id] : "")
            || "Opção";
          return `${key}. ${label}`;
        })
        .join("\n");

      return options ? `📋 Escolha uma opção:\n\n${options}` : "";
    };
    let messageToSend = "";

    // Determinar mensagem baseada no tipo
    switch (messageType) {
      case "greeting":
        messageToSend = chatbotConfig.greeting_message || "👋 Olá! Bem-vindo ao nosso atendimento.";
        break;
      case "menu":
        if (chatbotConfig.main_menu_message) {
          messageToSend = chatbotConfig.main_menu_message;
        } else {
          const channelMenuText = await buildMenuFromChannelMenus();
          if (channelMenuText) {
            messageToSend = channelMenuText;
          }
        }

        if (!messageToSend && chatbotConfig.menu_options && chatbotConfig.menu_options.length > 0) {
          // Construir menu a partir das opções
          let menuText = "📋 Escolha uma opção:\n\n";
          chatbotConfig.menu_options.forEach((opt: any) => {
            const optionKey = normalizeText(opt?.key) || "-";
            const optionLabel = normalizeText(opt?.label) || normalizeText(opt?.name) || "Opção";
            menuText += `${optionKey}. ${optionLabel}\n`;
          });
          messageToSend = menuText;
        }

        if (!messageToSend) {
          messageToSend = "💬 Como posso ajudar você hoje?";
        }
        break;
      case "timeout":
        messageToSend = chatbotConfig.timeout_message || "⏳ Não recebi resposta. Encerrando atendimento.";
        break;
      case "outside_hours":
        messageToSend = chatbotConfig.offline_message || "🌙 Estamos fora do horário de atendimento.";
        break;
      default:
        messageToSend = "🤖 Mensagem automática";
    }

    // Buscar contato para obter informações de envio
    const { data: contact, error: contactError } = await supabaseAdmin
      .from("contacts")
      .select("*")
      .eq("id", contactId)
      .single();

    if (contactError || !contact) {
      console.error("❌ Contato não encontrado:", contactError);
      return new Response(
        JSON.stringify({ error: "Contato não encontrado" }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Registrar mensagem no banco
    const { data: message, error: messageError } = await supabaseAdmin
      .from("messages")
      .insert({
        ticket_id: ticketId,
        content: messageToSend,
        is_from_contact: false,
        status: "sending",
      })
      .select()
      .single();

    if (messageError) {
      console.error("❌ Erro ao registrar mensagem:", messageError);
      throw messageError;
    }

    // Enviar mensagem via canal apropriado
    let sendResult: any = null;

    if (channel.type === "telegram") {
      const chatId = contact.metadata?.telegram_chat_id;
      if (chatId) {
        const { data, error } = await supabaseAdmin.functions.invoke("send-telegram-media", {
          body: {
            chatId: String(chatId),
            message: messageToSend,
            messageId: message.id,
          },
        });
        sendResult = { data, error };
      }
    } else if (channel.type === "whatsapp" || channel.type === "waba") {
      const phoneNumber = contact.phone;
      if (phoneNumber) {
        const { data, error } = await supabaseAdmin.functions.invoke("send-waba-message", {
          body: {
            channelId,
            to: phoneNumber,
            message: messageToSend,
            messageId: message.id,
          },
        });
        sendResult = { data, error };
      }
    } else if (channel.type === "twilio") {
      const phoneNumber = contact.phone;
      if (phoneNumber) {
        const { data, error } = await supabaseAdmin.functions.invoke("send-twilio-message", {
          body: {
            channelId,
            to: phoneNumber,
            message: messageToSend,
            messageId: message.id,
          },
        });
        sendResult = { data, error };
      }
    } else if (channel.type === "evolution") {
      const phoneNumber = contact.phone;
      if (phoneNumber) {
        const { data, error } = await supabaseAdmin.functions.invoke("send-evolution-message", {
          body: {
            channelId,
            to: phoneNumber,
            message: messageToSend,
            messageId: message.id,
          },
        });
        sendResult = { data, error };
      }
    } else if (channel.type === "facebook") {
      const recipientId = contact.metadata?.messenger_id;
      if (recipientId) {
        const { data, error } = await supabaseAdmin.functions.invoke("send-facebook-message", {
          body: {
            recipientId,
            channelId,
            platform: "facebook",
            message: messageToSend,
            messageId: message.id,
          },
        });
        sendResult = { data, error };
      }
    } else if (channel.type === "instagram") {
      const recipientId = contact.metadata?.instagram_id;
      if (recipientId) {
        const { data, error } = await supabaseAdmin.functions.invoke("send-instagram-message", {
          body: {
            recipientId,
            channelId,
            type: "text",
            message: messageToSend,
            messageId: message.id,
          },
        });
        sendResult = { data, error };
      }
    }

    if (sendResult?.error) {
      console.error("❌ Erro ao enviar:", sendResult.error);
      await supabaseAdmin
        .from("messages")
        .update({ status: "failed" })
        .eq("id", message.id);

      return new Response(
        JSON.stringify({ success: false, error: sendResult.error }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 500 }
      );
    }

    // Atualizar status para enviado
    await supabaseAdmin
      .from("messages")
      .update({ status: "sent" })
      .eq("id", message.id);

    console.log("✅ Mensagem automática enviada com sucesso");

    return new Response(
      JSON.stringify({ success: true, message: "Mensagem enviada" }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 }
    );
  } catch (error) {
    console.error("❌ Erro ao enviar mensagem automática:", error);
    const errorMessage = error instanceof Error ? error.message : "Erro desconhecido";
    return new Response(
      JSON.stringify({ error: errorMessage }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 500,
      }
    );
  }
});
