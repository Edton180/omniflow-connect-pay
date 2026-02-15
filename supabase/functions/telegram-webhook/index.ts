import { serve } from "https://deno.land/std@0.208.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.74.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Retry configuration
const MAX_RETRIES = 3;
const RETRY_DELAY = 1000;

async function fetchWithRetry(url: string, options: RequestInit, retries = MAX_RETRIES): Promise<Response> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 30000);
      
      const response = await fetch(url, { ...options, signal: controller.signal });
      clearTimeout(timeoutId);
      
      if (response.ok || attempt === retries) {
        return response;
      }
      
      if (response.status >= 500) {
        const delay = RETRY_DELAY * Math.pow(2, attempt);
        console.log(`⚠️ [Telegram] API error ${response.status}, retrying in ${delay}ms...`);
        await new Promise(resolve => setTimeout(resolve, delay));
        continue;
      }
      
      return response;
    } catch (error: any) {
      if (attempt === retries) throw error;
      const delay = RETRY_DELAY * Math.pow(2, attempt);
      console.log(`⚠️ [Telegram] Fetch error, retrying in ${delay}ms:`, error.message);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  throw new Error('Max retries exceeded');
}

// Função para verificar horário de atendimento
function isWithinBusinessHours(businessHours: any): boolean {
  if (!businessHours?.enabled) return true;
  
  const now = new Date();
  const dayOfWeek = now.getDay();
  const currentTime = now.getHours() * 60 + now.getMinutes();
  
  const dayNames = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const daySchedule = businessHours[dayNames[dayOfWeek]];
  
  if (!daySchedule?.enabled) return false;
  
  const [startHour, startMin] = daySchedule.start.split(':').map(Number);
  const [endHour, endMin] = daySchedule.end.split(':').map(Number);
  const startTime = startHour * 60 + startMin;
  const endTime = endHour * 60 + endMin;
  
  return currentTime >= startTime && currentTime <= endTime;
}


function normalizeChoice(value: string): string {
  return (value || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

function buildMenuMessage(menu: any): string {
  const menuItems = (menu?.menu_items || [])
    .filter((item: any) => item?.is_active !== false)
    .sort((a: any, b: any) => (a.position || 0) - (b.position || 0));

  if (!menuItems.length) return "";

  const lines = menuItems.map((item: any) => {
    const key = item.option_key || "-";
    const label = item.option_label || "Opção";
    return `${key}. ${label}`;
  });

  return `Escolha uma opção:

${lines.join("\n")}`;
}

function findSelectedMenuItem(menu: any, userChoice: string): any | null {
  const normalizedChoice = normalizeChoice(userChoice);
  const menuItems = (menu?.menu_items || []).filter((item: any) => item?.is_active !== false);

  return (
    menuItems.find((item: any) => normalizeChoice(item.option_key || "") === normalizedChoice) ||
    menuItems.find((item: any) => normalizeChoice(item.option_label || "") === normalizedChoice) ||
    null
  );
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const startTime = Date.now();
  console.log("📨 [Telegram] Webhook received at", new Date().toISOString());

  try {
    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    );

    let update;
    try {
      update = await req.json();
    } catch (parseError) {
      console.error("❌ [Telegram] Failed to parse webhook body:", parseError);
      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      });
    }
    
    console.log("📨 [Telegram] Update received:", JSON.stringify(update, null, 2));

    // Process Telegram message
    if (update.message) {
      const message = update.message;
      const chatId = message.chat.id.toString();
      const telegramMessageId = message.message_id;
      const from = message.from;

      console.log("👤 [Telegram] Processing message from chat:", chatId, "user:", from.username || from.first_name);

      // Find active Telegram channel
      const { data: channels, error: channelsError } = await supabaseAdmin
        .from("channels")
        .select("*")
        .eq("type", "telegram")
        .eq("status", "active");

      if (channelsError) {
        console.error("❌ [Telegram] Error fetching channels:", channelsError);
        throw channelsError;
      }

      if (!channels || channels.length === 0) {
        console.log("⚠️ [Telegram] No active Telegram channel found");
        return new Response(JSON.stringify({ ok: true }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const channel = channels[0];
      const tenantId = channel.tenant_id;
      const botToken = channel.config?.bot_token;
      const chatbotConfig = channel.chatbot_config || {};
      
      console.log("📡 [Telegram] Using channel:", channel.id, "tenant:", tenantId);

      // Determine message type and content
      let messageContent = "";
      let mediaUrl: string | null = null;
      let mediaType: string | null = null;
      let fileId: string | null = null;

      if (message.text) {
        messageContent = message.text;
        console.log("💬 [Telegram] Text message received");
      } else if (message.photo && message.photo.length > 0) {
        const photo = message.photo[message.photo.length - 1];
        fileId = photo.file_id;
        mediaType = "image";
        messageContent = message.caption || "[Imagem]";
      } else if (message.audio) {
        fileId = message.audio.file_id;
        mediaType = "audio";
        messageContent = message.caption || "[Áudio]";
      } else if (message.voice) {
        fileId = message.voice.file_id;
        mediaType = "audio";
        messageContent = message.caption || "[Mensagem de voz]";
      } else if (message.document) {
        fileId = message.document.file_id;
        mediaType = "document";
        messageContent = message.caption || `[Documento: ${message.document.file_name || "arquivo"}]`;
      } else if (message.sticker) {
        fileId = message.sticker.file_id;
        mediaType = "sticker";
        messageContent = message.sticker.emoji || "[Figurinha]";
      } else if (message.video) {
        fileId = message.video.file_id;
        mediaType = "video";
        messageContent = message.caption || "[Vídeo]";
      } else {
        messageContent = "[Mensagem não suportada]";
      }

      // Download and upload media to Supabase Storage
      if (fileId && botToken) {
        try {
          console.log("🔄 [Telegram] Getting file via getFile API...");
          const fileResponse = await fetchWithRetry(
            `https://api.telegram.org/bot${botToken}/getFile?file_id=${fileId}`,
            {}
          );
          const fileData = await fileResponse.json();
          
          if (fileData.ok && fileData.result.file_path) {
            const telegramFileUrl = `https://api.telegram.org/file/bot${botToken}/${fileData.result.file_path}`;
            console.log("✅ [Telegram] File URL obtained, downloading...");
            
            const downloadResponse = await fetchWithRetry(telegramFileUrl, {});
            const fileBlob = await downloadResponse.blob();
            const fileBuffer = await fileBlob.arrayBuffer();
            
            const filePath = fileData.result.file_path;
            const fileExtension = filePath.split('.').pop() || 'bin';
            const fileName = `telegram_${Date.now()}_${fileId}.${fileExtension}`;
            const storagePath = `telegram-media/${tenantId}/${fileName}`;
            
            console.log("📤 [Telegram] Uploading to Supabase Storage:", storagePath);
            
            const { data: uploadData, error: uploadError } = await supabaseAdmin
              .storage
              .from('ticket-media')
              .upload(storagePath, fileBuffer, {
                contentType: downloadResponse.headers.get('content-type') || 'application/octet-stream',
                upsert: false
              });
            
            if (uploadError) {
              console.error("❌ [Telegram] Upload error:", uploadError);
              mediaUrl = telegramFileUrl;
            } else {
              const { data: publicUrlData } = supabaseAdmin
                .storage
                .from('ticket-media')
                .getPublicUrl(storagePath);
              
              mediaUrl = publicUrlData.publicUrl;
              console.log("✅ [Telegram] File saved to Storage:", mediaUrl);
            }
          }
        } catch (error) {
          console.error("❌ [Telegram] Error processing file:", error);
        }
      }

      // Find or create contact
      const contactName = from.first_name + (from.last_name ? ` ${from.last_name}` : "");
      const contactPhone = from.username ? `@${from.username}` : chatId;

      let contact;
      const { data: existingContacts } = await supabaseAdmin
        .from("contacts")
        .select("*")
        .eq("tenant_id", tenantId)
        .eq("phone", contactPhone)
        .maybeSingle();

      if (existingContacts) {
        contact = existingContacts;
        console.log("👤 [Telegram] Existing contact found:", contact.id);
        await supabaseAdmin
          .from("contacts")
          .update({
            metadata: {
              ...existingContacts.metadata,
              telegram_chat_id: chatId,
              telegram_username: from.username,
              online: true,
              last_seen: new Date().toISOString(),
            },
          })
          .eq("id", contact.id);
      } else {
        const { data: newContact, error: contactError } = await supabaseAdmin
          .from("contacts")
          .insert({
            tenant_id: tenantId,
            name: contactName,
            phone: contactPhone,
            metadata: {
              telegram_chat_id: chatId,
              telegram_username: from.username,
              online: true,
              last_seen: new Date().toISOString(),
            },
          })
          .select()
          .single();

        if (contactError) {
          console.error("❌ [Telegram] Error creating contact:", contactError);
          throw contactError;
        }
        contact = newContact;
        console.log("✅ [Telegram] New contact created:", contact.id);
      }

      // Check if this is an evaluation response
      const isEvaluationResponse = message.text && /^[1-5]$/.test(message.text.trim());
      
      // Get most recent ticket for evaluation handling
      const { data: recentTickets } = await supabaseAdmin
        .from("tickets")
        .select("*, bot_state")
        .eq("contact_id", contact.id)
        .order("updated_at", { ascending: false })
        .limit(1);
      
      const mostRecentTicket = recentTickets?.[0];
      
      // Handle evaluation response
      if (isEvaluationResponse && mostRecentTicket?.status === "closed") {
        const closedAt = new Date(mostRecentTicket.closed_at);
        const now = new Date();
        const hoursSinceClosed = (now.getTime() - closedAt.getTime()) / (1000 * 60 * 60);
        
        if (hoursSinceClosed < 2) {
          console.log("⭐ [Telegram] Evaluation response detected:", message.text);
          
          const score = parseInt(message.text.trim());
          const { error: evalError } = await supabaseAdmin
            .from("evaluations")
            .insert({
              ticket_id: mostRecentTicket.id,
              contact_id: contact.id,
              agent_id: mostRecentTicket.assigned_to,
              tenant_id: tenantId,
              score: score,
            });
          
          if (!evalError) {
            await supabaseAdmin
              .from("tickets")
              .update({ 
                evaluation_score: score,
                evaluated_at: new Date().toISOString()
              })
              .eq("id", mostRecentTicket.id);
            
            const { data: evalSettings } = await supabaseAdmin
              .from("evaluation_settings")
              .select("thank_you_message")
              .eq("tenant_id", tenantId)
              .maybeSingle();
            
            const thankYouMessage = evalSettings?.thank_you_message || "Obrigado pela sua avaliação!";
            
            try {
              await supabaseAdmin.functions.invoke("send-telegram-media", {
                body: { chatId, message: thankYouMessage },
              });
            } catch (err) {
              console.error("❌ [Telegram] Error sending thank you:", err);
            }
          }
          
          const duration = Date.now() - startTime;
          console.log(`✅ [Telegram] Evaluation processed in ${duration}ms`);
          return new Response(JSON.stringify({ ok: true }), {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
            status: 200,
          });
        }
      }
      
      // Find or create ticket
      let ticket;
      let isNewTicket = false;
      const { data: existingTickets } = await supabaseAdmin
        .from("tickets")
        .select("*, bot_state")
        .eq("contact_id", contact.id)
        .in("status", ["open", "in_progress", "pending"])
        .maybeSingle();

      if (existingTickets) {
        ticket = existingTickets;
        await supabaseAdmin
          .from("tickets")
          .update({ last_message: messageContent, updated_at: new Date().toISOString() })
          .eq("id", ticket.id);
        console.log("📋 [Telegram] Existing ticket updated:", ticket.id);
      } else {
        isNewTicket = true;
        const { data: newTicket, error: ticketError } = await supabaseAdmin
          .from("tickets")
          .insert({
            tenant_id: tenantId,
            contact_id: contact.id,
            channel: "telegram",
            status: "open",
            priority: "medium",
            last_message: messageContent,
            bot_state: { step: "initial", timestamp: new Date().toISOString() }
          })
          .select()
          .single();

        if (ticketError) {
          console.error("❌ [Telegram] Error creating ticket:", ticketError);
          throw ticketError;
        }
        ticket = newTicket;
        console.log("✅ [Telegram] New ticket created:", ticket.id);
      }

      // Create message record
      const { error: messageError } = await supabaseAdmin
        .from("messages")
        .insert({
          ticket_id: ticket.id,
          contact_id: contact.id,
          content: messageContent,
          is_from_contact: true,
          media_url: mediaUrl,
          media_type: mediaType,
          telegram_message_id: telegramMessageId,
          status: "delivered",
        });

      if (messageError) {
        console.error("❌ [Telegram] Error creating message:", messageError);
        throw messageError;
      }

      console.log(`✅ [Telegram] Message processed for ticket ${ticket.id}`);

      // Bot logic: Check business hours
      if (!isWithinBusinessHours(chatbotConfig.business_hours)) {
        console.log("⏰ [Telegram] Outside business hours");
        if (chatbotConfig.offline_message && isNewTicket) {
          try {
            await supabaseAdmin.functions.invoke("send-auto-message", {
              body: {
                channelId: channel.id,
                contactId: contact.id,
                ticketId: ticket.id,
                messageType: "outside_hours",
              },
            });
          } catch (autoError) {
            console.error("⚠️ [Telegram] Error sending offline message:", autoError);
          }
        }
        const duration = Date.now() - startTime;
        console.log(`✅ [Telegram] Webhook processed in ${duration}ms`);
        return new Response(JSON.stringify({ ok: true }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
          status: 200,
        });
      }

      // Check for active menu
      const { data: activeMenu } = await supabaseAdmin
        .from("channel_menus")
        .select("*, menu_items(*)")
        .eq("channel_id", channel.id)
        .eq("is_active", true)
        .maybeSingle();

      // New ticket: send greeting + menu OR AI chatbot
      if (isNewTicket) {
        console.log("🤖 [Telegram] New ticket detected");
        
        // Try AI chatbot first
        try {
          console.log("🤖 [Telegram] Trying AI chatbot...");
          const chatbotResponse = await supabaseAdmin.functions.invoke("ai-chatbot", {
            body: {
              message: messageContent,
              tenantId: tenantId,
              contactId: contact.id,
              ticketId: ticket.id,
              channel: "telegram"
            }
          });
          
          if (chatbotResponse.data?.shouldRespond && chatbotResponse.data?.response) {
            console.log("🤖 [Telegram] AI chatbot responded:", chatbotResponse.data.intent);
            
            await supabaseAdmin.functions.invoke("send-telegram-media", {
              body: {
                chatId: chatId,
                message: chatbotResponse.data.response,
              },
            });
            
            if (!chatbotResponse.data.transferToAgent) {
              const duration = Date.now() - startTime;
              console.log(`✅ [Telegram] Webhook processed in ${duration}ms`);
              return new Response(JSON.stringify({ ok: true }), {
                headers: { ...corsHeaders, "Content-Type": "application/json" },
                status: 200,
              });
            }
          }
        } catch (chatbotError) {
          console.log("⚠️ [Telegram] AI chatbot not available, using default flow:", chatbotError);
        }
        
        // Send menu or welcome message
        try {
          if (activeMenu) {
            console.log("📋 [Telegram] Active menu found:", activeMenu.name);
            
            if (activeMenu.greeting_message) {
              await supabaseAdmin.functions.invoke("send-telegram-media", {
                body: {
                  chatId: chatId,
                  message: activeMenu.greeting_message,
                },
              });
              await new Promise(resolve => setTimeout(resolve, 1000));
            }
            
            const menuMessage = buildMenuMessage(activeMenu);

            if (menuMessage) {
              await supabaseAdmin.functions.invoke("send-telegram-media", {
                body: {
                  chatId: chatId,
                  message: menuMessage,
                },
              });
            }
          } else if (chatbotConfig.welcome_message) {
            await supabaseAdmin.functions.invoke("send-telegram-media", {
              body: {
                chatId: chatId,
                message: chatbotConfig.welcome_message,
              },
            });
          }
        } catch (welcomeError) {
          console.error("⚠️ [Telegram] Error sending welcome:", welcomeError);
        }
      }


      // Existing ticket: process menu choices and routing actions
      if (!isNewTicket && activeMenu && message.text) {
        const selectedItem = findSelectedMenuItem(activeMenu, messageContent);

        if (selectedItem) {
          console.log("📋 [Telegram] Menu option selected:", selectedItem.option_key, selectedItem.action_type);

          // Track conversation metadata
          await supabaseAdmin
            .from("conversation_metadata")
            .insert({
              ticket_id: ticket.id,
              channel_id: channel.id,
              contact_id: contact.id,
              menu_id: activeMenu.id,
              menu_item_id: selectedItem.id,
              user_choice: messageContent,
              routed_to: selectedItem.action_type,
              routed_via: "menu",
              routed_target_id: selectedItem.target_id || null,
              metadata: {
                selected_option: selectedItem.option_label,
                selected_key: selectedItem.option_key,
                selected_at: new Date().toISOString(),
              },
            });

          if (selectedItem.action_type === "forward_to_queue") {
            const queueId = selectedItem.target_id || selectedItem.target_data?.queue_id || null;

            if (queueId) {
              const { data: queue } = await supabaseAdmin
                .from("queues")
                .select("id, name, routing_message")
                .eq("id", queueId)
                .maybeSingle();

              if (queue?.id) {
                await supabaseAdmin
                  .from("tickets")
                  .update({ queue_id: queue.id, updated_at: new Date().toISOString() })
                  .eq("id", ticket.id);

                const routingMessage = (queue.routing_message || "Você foi direcionado para: {queue_name}")
                  .split("{queue_name}").join(queue.name);

                await supabaseAdmin.functions.invoke("send-telegram-media", {
                  body: {
                    chatId,
                    message: routingMessage,
                  },
                });
              }
            }
          } else if (selectedItem.action_type === "send_message") {
            const customMessage = selectedItem.target_data?.message || selectedItem.option_label;
            if (customMessage) {
              await supabaseAdmin.functions.invoke("send-telegram-media", {
                body: {
                  chatId,
                  message: String(customMessage),
                },
              });
            }
          } else if (selectedItem.action_type === "submenu") {
            const submenuId = selectedItem.target_id;
            if (submenuId) {
              const { data: submenu } = await supabaseAdmin
                .from("channel_menus")
                .select("*, menu_items(*)")
                .eq("id", submenuId)
                .eq("is_active", true)
                .maybeSingle();

              if (submenu) {
                if (submenu.greeting_message) {
                  await supabaseAdmin.functions.invoke("send-telegram-media", {
                    body: {
                      chatId,
                      message: submenu.greeting_message,
                    },
                  });
                }

                const submenuMessage = buildMenuMessage(submenu);
                if (submenuMessage) {
                  await supabaseAdmin.functions.invoke("send-telegram-media", {
                    body: {
                      chatId,
                      message: submenuMessage,
                    },
                  });
                }
              }
            }
          }
        }
      }

      const duration = Date.now() - startTime;
      console.log(`✅ [Telegram] Webhook processed in ${duration}ms`);
      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      });
    }

    const duration = Date.now() - startTime;
    console.log(`✅ [Telegram] Webhook processed in ${duration}ms (no message)`);
    return new Response(JSON.stringify({ ok: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (error: any) {
    console.error("❌ [Telegram] Webhook error:", error.message);
    // Always return 200 to prevent Telegram retries
    return new Response(JSON.stringify({ ok: true, error: error.message }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  }
});
