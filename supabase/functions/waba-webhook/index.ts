/**
 * WhatsApp Business API Webhook Handler
 * OmniFlow v8.9.7 - Self-contained (shared modules inlined)
 * Updated to Graph API v24.0
 */

import { serve } from "https://deno.land/std@0.208.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.74.0";

// ==================== INLINED: business-hours + menu-routing ====================
const DEFAULT_OFFLINE_MESSAGE = "🌙 Estamos fora do horário de atendimento.";
const CHANNEL_OFFLINE_DEFAULTS: Record<string, string> = { telegram: "🌙 Estamos offline no momento.", evolution: "🌙 Nosso atendimento via WhatsApp está fora do horário.", waba: "🌙 Nosso atendimento via WhatsApp está fora do horário.", whatsapp: "🌙 Nosso atendimento via WhatsApp está fora do horário.", facebook: "🌙 Estamos fora do horário no Messenger.", instagram: "🌙 Estamos fora do horário no Instagram.", twilio: "🌙 Atendimento indisponível no momento." };
function evaluateBusinessHours(channel: any, now = new Date()) { const bh = channel?.business_hours || channel?.chatbot_config?.business_hours || null; if (!bh?.enabled) return { businessHours: bh, withinBusinessHours: true }; const dn = ["sunday","monday","tuesday","wednesday","thursday","friday","saturday"]; const ds = bh?.[dn[now.getDay()]]; if (!ds?.enabled) return { businessHours: bh, withinBusinessHours: false }; const [sh,sm] = String(ds.start||"00:00").split(":").map(Number); const [eh,em] = String(ds.end||"23:59").split(":").map(Number); const cm = now.getHours()*60+now.getMinutes(); return { businessHours: bh, withinBusinessHours: cm >= sh*60+sm && cm <= eh*60+em }; }
function getOfflineMessageByChannel(channel: any): string { const ct = (channel?.type||"").toLowerCase(); return channel?.chatbot_config?.offline_message || channel?.config?.offline_message || CHANNEL_OFFLINE_DEFAULTS[ct] || DEFAULT_OFFLINE_MESSAGE; }
async function recordDecisionMetadata(params: { supabaseAdmin: any; ticketId: string; channelId: string; contactId: string; decision: { stage: string; outcome: string; details?: Record<string, any> } }) { const { supabaseAdmin, ticketId, channelId, contactId, decision } = params; try { const { data: cur } = await supabaseAdmin.from("conversation_metadata").select("id, metadata").eq("ticket_id", ticketId).order("created_at", { ascending: false }).limit(1).maybeSingle(); const meta = { ...(cur?.metadata||{}), channel_decision: { ...(cur?.metadata?.channel_decision||{}), stage: decision.stage, outcome: decision.outcome, details: decision.details||{}, updated_at: new Date().toISOString() } }; if (cur?.id) { await supabaseAdmin.from("conversation_metadata").update({ metadata: meta }).eq("id", cur.id); } else { await supabaseAdmin.from("conversation_metadata").insert({ ticket_id: ticketId, channel_id: channelId, contact_id: contactId, metadata: meta }); } const { data: ct } = await supabaseAdmin.from("tickets").select("bot_state").eq("id", ticketId).maybeSingle(); await supabaseAdmin.from("tickets").update({ bot_state: { ...(ct?.bot_state||{}), channel_decision: { stage: decision.stage, outcome: decision.outcome, details: decision.details||{}, updated_at: new Date().toISOString() } } }).eq("id", ticketId); } catch (e) { console.log("⚠️ recordDecisionMetadata error:", e); } }
function isUuid(v: string|null|undefined): boolean { if (!v) return false; return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v); }
function normalizeChoice(input: string): string { return (input||"").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[\u20E3]/g,"").replace(/[^\p{L}\p{N}\s._-]/gu,"").trim().toLowerCase(); }
function normalizeTextValue(input: unknown): string { if (typeof input!=="string") return ""; const v=input.trim(); if (!v) return ""; const l=v.toLowerCase(); if (l==="undefined"||l==="null") return ""; return v; }
function normalizeActionType(at: string|null|undefined): string { const n=normalizeChoice(at||""); const a: Record<string,string>={queue:"forward_to_queue",assistant:"assistant_gpt",message:"send_message",file:"send_file",webhook:"send_message"}; return a[n]||n; }
function parseIncomingChoice(raw: string): string[] { const c=normalizeChoice(raw); if (!c) return []; const np=c.match(/(\d+)/)?.[1]; const nc=[c]; if (np&&np!==c) nc.push(normalizeChoice(np)); return Array.from(new Set(nc)); }
function getResolvedOptionLabel(item: any, fm: Record<string,string>): string { const dl=normalizeTextValue(item.option_label||item.label||item.name); if (dl) return dl; if (item.target_id) { const ml=normalizeTextValue(fm[item.target_id]); if (ml) return ml; } return "Opção"; }
async function buildMenuText(sa: any, menu: any): Promise<string> { const items=(menu.menu_items||[]).filter((i:any)=>i.is_active!==false).sort((a:any,b:any)=>(a.position??0)-(b.position??0)); const fm: Record<string,string>={}; const qIds=Array.from(new Set(items.filter((i:any)=>normalizeActionType(i.action_type)==="forward_to_queue"&&i.target_id).map((i:any)=>i.target_id))); if (qIds.length>0){const{data:qs}=await sa.from("queues").select("id, name").in("id",qIds);for(const q of qs||[]){const n=normalizeTextValue(q.name);if(q.id&&n)fm[q.id]=n;}} console.log(`[menu-routing] buildMenuText: ${items.length} items, labels: ${JSON.stringify(items.map((i:any)=>({key:i.option_key,label:i.option_label,name:i.name})))}`); const body=items.map((i:any)=>`${i.option_key??"-"}. ${getResolvedOptionLabel(i,fm)}`).join("\n"); return body?`📋 Escolha uma opção:\n\n${body}`:""; }
async function getActiveMenu(sa: any, cid: string, mid?: string|null) { let q=sa.from("channel_menus").select("*, menu_items(*)").eq("channel_id",cid).eq("is_active",true); if(mid)q=q.eq("id",mid);else q=q.order("level",{ascending:true}).order("position",{ascending:true}).limit(1); const{data}=await q.maybeSingle(); return data; }
async function upsertConversationMetadata(sa: any, p: Record<string,any>, tid: string) { const{data:cur,error:se}=await sa.from("conversation_metadata").select("id").eq("ticket_id",tid).order("created_at",{ascending:false}).limit(1).maybeSingle(); if(se)console.error("[menu-routing] metadata select error:",se); if(cur?.id){const{error}=await sa.from("conversation_metadata").update(p).eq("id",cur.id);if(error)console.error("[menu-routing] metadata update error:",error);}else{const{error}=await sa.from("conversation_metadata").insert({...p,ticket_id:tid});if(error)console.error("[menu-routing] metadata insert error:",error);} }
async function processMenuRouting(ctx: {supabaseAdmin:any;channelId:string;tenantId:string;ticketId:string;contactId:string;messageContent:string;isNewTicket:boolean;senderDisplayName?:string;sendMessage:(m:string)=>Promise<void>}): Promise<boolean> { const{supabaseAdmin:sa,channelId,ticketId,contactId,messageContent,isNewTicket,sendMessage,senderDisplayName}=ctx; const ic=parseIncomingChoice(messageContent); const{data:md}=await sa.from("conversation_metadata").select("*").eq("ticket_id",ticketId).order("created_at",{ascending:false}).limit(1).maybeSingle(); const am=await getActiveMenu(sa,channelId,md?.menu_id||null); if(!am)return false; const mt=await buildMenuText(sa,am); if(isNewTicket){if(am.greeting_message){const pg=senderDisplayName?am.greeting_message.replace("{name}",senderDisplayName):am.greeting_message;await sendMessage(`✨ ${pg}`);}if(mt)await sendMessage(mt);await upsertConversationMetadata(sa,{channel_id:channelId,contact_id:contactId,menu_id:am.id,conversation_state:"in_menu"},ticketId);return true;} if(ic.length===0)return false; const mis=(am.menu_items||[]).filter((i:any)=>i.is_active!==false).sort((a:any,b:any)=>(a.position??0)-(b.position??0)); const si=mis.find((i:any)=>{const k=normalizeChoice(String(i.option_key));const l=normalizeChoice(normalizeTextValue(i.option_label||i.label||i.name));return ic.includes(k)||ic.includes(l);}); if(!si)return false; const at=normalizeActionType(si.action_type); await upsertConversationMetadata(sa,{channel_id:channelId,contact_id:contactId,menu_id:am.id,menu_item_id:si.id,user_choice:messageContent,routed_via:"menu"},ticketId); if(at==="forward_to_queue"&&si.target_id){if(!isUuid(si.target_id)){await sendMessage("❌ Fila inválida.");return true;}const{data:queue}=await sa.from("queues").select("id, name, routing_message, is_active").eq("id",si.target_id).maybeSingle();if(!queue?.id||queue.is_active===false){await sendMessage("⚠️ Fila indisponível.");return true;}try{await sa.rpc("route_ticket_transaction",{p_ticket_id:ticketId,p_queue_id:queue.id,p_conversation_id:md?.conversation_id||null,p_metadata:{routed_via:"menu",menu_item_id:si.id}});}catch(rpcErr){console.log("[menu-routing] RPC fallback:",rpcErr);await sa.from("tickets").update({queue_id:queue.id,updated_at:new Date().toISOString()}).eq("id",ticketId);}await upsertConversationMetadata(sa,{routed_to:"queue",routed_target_id:queue.id,conversation_state:"routed_to_queue"},ticketId);const rn=normalizeTextValue(queue.name)||normalizeTextValue(si.option_label||si.label||si.name)||"fila";await sendMessage(`✅ ${(queue.routing_message||"🔀 Você foi direcionado para a fila {queue_name}.").replace(/\{queue_name\}/g,()=>rn)}`);return true;} if(at==="submenu"&&si.target_id){const sub=await getActiveMenu(sa,channelId,si.target_id);if(sub){await upsertConversationMetadata(sa,{menu_id:sub.id,menu_item_id:si.id},ticketId);if(sub.greeting_message)await sendMessage(`📚 ${sub.greeting_message}`);const st=await buildMenuText(sa,sub);if(st)await sendMessage(st);return true;}} if(at==="send_message"){await sendMessage(si.target_data?.message||"💬 Mensagem enviada.");return true;} if(at==="send_file"){const mu=si.target_data?.media_url;const mtx=si.target_data?.message||"📎 Arquivo solicitado.";await sendMessage(mu?`${mtx}\n${mu}`:mtx);return true;} if(at==="end_conversation"){await sa.from("tickets").update({status:"closed",updated_at:new Date().toISOString()}).eq("id",ticketId);await sendMessage("👋 Conversa encerrada.");return true;} if(["forward_to_agent","forward_to_bot","assistant_gpt","assistant_gemini","assistant_grok","send_evaluation"].includes(at)){const fb:Record<string,string>={forward_to_agent:"👨‍💼 Encaminhando para atendente.",forward_to_bot:"🤖 Transferindo para bot.",assistant_gpt:"🧠 GPT acionado.",assistant_gemini:"✨ Gemini acionado.",assistant_grok:"🚀 Grok acionado.",send_evaluation:"⭐ Avalie nosso atendimento!"};await sendMessage(si.target_data?.message||fb[at]||"✅ Opção processada.");return true;} return false; }
// ==================== END INLINED ====================

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Helper function to download media from WhatsApp Cloud API (Graph API v24.0)
async function downloadWhatsAppMedia(mediaId: string, accessToken: string): Promise<{ buffer: ArrayBuffer; mimeType: string } | null> {
  try {
    console.log(`📥 Fetching media URL for ID: ${mediaId}`);
    const mediaResponse = await fetch(
      `https://graph.facebook.com/v24.0/${mediaId}`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );

    if (!mediaResponse.ok) {
      console.error("Failed to get media URL:", await mediaResponse.text());
      return null;
    }

    const mediaInfo = await mediaResponse.json();
    console.log("📍 Media URL obtained:", mediaInfo.url);

    const downloadResponse = await fetch(mediaInfo.url, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });

    if (!downloadResponse.ok) {
      console.error("Failed to download media:", await downloadResponse.text());
      return null;
    }

    const buffer = await downloadResponse.arrayBuffer();
    const mimeType = downloadResponse.headers.get("content-type") || "application/octet-stream";

    console.log(`✅ Media downloaded successfully. Size: ${buffer.byteLength} bytes, Type: ${mimeType}`);
    return { buffer, mimeType };
  } catch (error) {
    console.error("Error downloading media:", error);
    return null;
  }
}

// Helper function to get file extension from mime type
function getExtensionFromMimeType(mimeType: string): string {
  const mimeMap: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/gif": "gif",
    "image/webp": "webp",
    "video/mp4": "mp4",
    "video/3gpp": "3gp",
    "audio/aac": "aac",
    "audio/mp4": "m4a",
    "audio/mpeg": "mp3",
    "audio/amr": "amr",
    "audio/ogg": "ogg",
    "application/pdf": "pdf",
    "application/msword": "doc",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
    "application/vnd.ms-excel": "xls",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  };
  return mimeMap[mimeType] || "bin";
}


function extractContactAvatar(contactPayload: Record<string, any> | undefined): string | null {
  if (!contactPayload) return null;

  const profile = contactPayload.profile || {};
  const candidates = [
    profile.photo,
    profile.picture,
    profile.avatar,
    profile.profile_photo,
    profile.profile_picture,
    contactPayload.photo,
    contactPayload.picture,
    contactPayload.avatar,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === "string") {
      const value = candidate.trim();
      if (value && value.toLowerCase() !== "undefined" && value.toLowerCase() !== "null") {
        return value;
      }
    }
  }

  return null;
}

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const url = new URL(req.url);

  try {
    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    );

    // GET request - Webhook verification from Meta
    if (req.method === "GET") {
      const mode = url.searchParams.get("hub.mode");
      const token = url.searchParams.get("hub.verify_token");
      const challenge = url.searchParams.get("hub.challenge");

      console.log("🔐 WABA webhook verification:", { mode, token });

      // Get verify token from channel_configs - check multiple configs
      const { data: configs } = await supabaseAdmin
        .from("channel_configs")
        .select("config")
        .eq("config_type", "waba")
        .eq("is_active", true);

      if (!configs || configs.length === 0) {
        console.error("❌ No active WABA config found");
        return new Response("No active WABA config", { status: 403 });
      }

      // Check all configs for matching verify token
      const matchingConfig = configs.find(c => c.config?.verify_token === token);

      if (mode === "subscribe" && matchingConfig) {
        console.log("✅ WABA webhook verified successfully");
        return new Response(challenge, { status: 200 });
      }

      return new Response("Forbidden", { status: 403 });
    }

    // POST request - Process incoming webhook
    // IMPORTANT: Always return 200 OK to Meta to prevent retry loops
    let body;
    try {
      body = await req.json();
    } catch (parseError) {
      console.error("❌ Failed to parse webhook body:", parseError);
      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      });
    }
    
    console.log("📨 WABA webhook received:", JSON.stringify(body));

    // Process WhatsApp message
    if (body.entry && body.entry[0]?.changes) {
      for (const change of body.entry[0].changes) {
        const phoneNumberId = change.value?.metadata?.phone_number_id;
        const displayPhoneNumber = change.value?.metadata?.display_phone_number;

        // Process incoming messages
        if (change.value?.messages) {
          for (const message of change.value.messages) {
            const phoneNumber = message.from;
            const messageText = message.text?.body || message.caption || "";
            const messageType = message.type;
            const wabaMessageId = message.id;

            console.log(`📱 Processing message from ${phoneNumber}, type: ${messageType}, waba_id: ${wabaMessageId}`);

            // Find the correct channel by phone_number_id
            let channel = null;
            const { data: channels } = await supabaseAdmin
              .from("channels")
              .select("*, config")
              .in("type", ["whatsapp", "waba"])
              .eq("status", "active");

            if (channels && channels.length > 0) {
              // Try to find channel by phone_number_id in config
              channel = channels.find(c => {
                const config = c.config as Record<string, any>;
                return config?.phone_number_id === phoneNumberId;
              });

              // Fallback to first active channel
              if (!channel) {
                channel = channels[0];
                console.log("⚠️ Channel matched by fallback (first active)");
              } else {
                console.log("✅ Channel matched by phone_number_id");
              }
            }

            if (!channel) {
              console.log("⚠️ No active WhatsApp channel found");
              continue;
            }

            const tenantId = channel.tenant_id;
            const webhookContactPayload = change.value.contacts?.[0] as Record<string, any> | undefined;
            const webhookAvatarUrl = extractContactAvatar(webhookContactPayload);

            // Find or create contact
            let contact;
            const { data: existingContact } = await supabaseAdmin
              .from("contacts")
              .select("*")
              .eq("tenant_id", tenantId)
              .eq("phone", phoneNumber)
              .maybeSingle();

            if (existingContact) {
              contact = existingContact;
              // Update contact metadata with latest profile info
              const profileName = webhookContactPayload?.profile?.name;
              const shouldUpdateName = !!profileName && profileName !== contact.name;
              const shouldUpdateAvatar = !!webhookAvatarUrl && webhookAvatarUrl !== contact.avatar_url;

              if (shouldUpdateName || shouldUpdateAvatar) {
                await supabaseAdmin
                  .from("contacts")
                  .update({
                    name: shouldUpdateName ? profileName : contact.name,
                    avatar_url: shouldUpdateAvatar ? webhookAvatarUrl : contact.avatar_url,
                    metadata: {
                      ...contact.metadata,
                      waba_profile: webhookContactPayload?.profile,
                      last_seen: new Date().toISOString(),
                    },
                  })
                  .eq("id", contact.id);
              }
            } else {
              const { data: newContact, error: contactError } = await supabaseAdmin
                .from("contacts")
                .insert({
                  tenant_id: tenantId,
                  name: webhookContactPayload?.profile?.name || phoneNumber,
                  phone: phoneNumber,
                  avatar_url: webhookAvatarUrl,
                  metadata: {
                    waba_profile: webhookContactPayload?.profile,
                    source: "whatsapp",
                    created_via: "waba_webhook",
                    phone_number_id: phoneNumberId,
                  },
                })
                .select()
                .single();

              if (contactError) {
                console.error("❌ Error creating contact:", contactError);
                continue;
              }
              contact = newContact;
              console.log(`✅ New contact created: ${contact.id}`);
            }

            // Find or create ticket
            let ticket;
            let isNewTicket = false;
            const { data: existingTicket } = await supabaseAdmin
              .from("tickets")
              .select("*")
              .eq("contact_id", contact.id)
              .in("status", ["open", "in_progress", "pending"])
              .maybeSingle();

            if (existingTicket) {
              ticket = existingTicket;
              await supabaseAdmin
                .from("tickets")
                .update({ 
                  last_message: messageText || `[${messageType}]`, 
                  updated_at: new Date().toISOString() 
                })
                .eq("id", ticket.id);
            } else {
              isNewTicket = true;
              const { data: newTicket, error: ticketError } = await supabaseAdmin
                .from("tickets")
                .insert({
                  tenant_id: tenantId,
                  contact_id: contact.id,
                  channel: "whatsapp",
                  status: "open",
                  priority: "medium",
                  last_message: messageText || `[${messageType}]`,
                })
                .select()
                .single();

              if (ticketError) {
                console.error("❌ Error creating ticket:", ticketError);
                continue;
              }
              ticket = newTicket;
              console.log(`✅ New ticket created: ${ticket.id}`);
            }

            // Process interactive responses (button replies, list replies)
            let interactiveData = null;
            if (message.type === "interactive") {
              if (message.interactive?.button_reply) {
                interactiveData = {
                  type: "button_reply",
                  id: message.interactive.button_reply.id,
                  title: message.interactive.button_reply.title,
                };
              } else if (message.interactive?.list_reply) {
                interactiveData = {
                  type: "list_reply",
                  id: message.interactive.list_reply.id,
                  title: message.interactive.list_reply.title,
                  description: message.interactive.list_reply.description,
                };
              }
            }

            // Create message
            const messageData: Record<string, any> = {
              ticket_id: ticket.id,
              contact_id: contact.id,
              content: interactiveData 
                ? `[${interactiveData.type}] ${interactiveData.title}` 
                : (messageText || `[${messageType}]`),
              is_from_contact: true,
              status: "received",
            };

            // Handle media - Download and upload to Supabase Storage
            let mediaId: string | null = null;
            let mediaTypeToProcess: string | null = null;

            if (message.type === "image" && message.image) {
              mediaId = message.image.id;
              mediaTypeToProcess = "image";
              messageData.media_type = "image";
            } else if (message.type === "video" && message.video) {
              mediaId = message.video.id;
              mediaTypeToProcess = "video";
              messageData.media_type = "video";
            } else if (message.type === "audio" && message.audio) {
              mediaId = message.audio.id;
              mediaTypeToProcess = "audio";
              messageData.media_type = "audio";
            } else if (message.type === "document" && message.document) {
              mediaId = message.document.id;
              mediaTypeToProcess = "document";
              messageData.media_type = "document";
              if (message.document.filename) {
                messageData.content = message.document.filename;
              }
            } else if (message.type === "sticker" && message.sticker) {
              mediaId = message.sticker.id;
              mediaTypeToProcess = "sticker";
              messageData.media_type = "image";
            }

            // Get access token from channel config for media downloads
            const channelConfig = channel.config as Record<string, any>;
            const accessToken = channelConfig?.access_token || channelConfig?.token || null;

            // Download and upload media if present
            if (mediaId && accessToken) {
              console.log(`🔄 Processing ${mediaTypeToProcess} media: ${mediaId}`);
              const mediaResult = await downloadWhatsAppMedia(mediaId, accessToken);

              if (mediaResult) {
                const extension = getExtensionFromMimeType(mediaResult.mimeType);
                const fileName = `${tenantId}/${ticket.id}/${Date.now()}.${extension}`;

                const { data: uploadData, error: uploadError } = await supabaseAdmin.storage
                  .from("ticket-media")
                  .upload(fileName, mediaResult.buffer, {
                    contentType: mediaResult.mimeType,
                    cacheControl: "3600",
                  });

                if (uploadError) {
                  console.error("❌ Error uploading media to storage:", uploadError);
                  messageData.media_url = mediaId; // Fallback to media ID
                } else {
                  const { data: publicUrlData } = supabaseAdmin.storage
                    .from("ticket-media")
                    .getPublicUrl(fileName);

                  messageData.media_url = publicUrlData.publicUrl;
                  console.log(`✅ Media uploaded successfully: ${messageData.media_url}`);
                }
              } else {
                messageData.media_url = mediaId;
                console.log("⚠️ Could not download media, storing media ID");
              }
            }

            await supabaseAdmin.from("messages").insert(messageData);
            console.log(`✅ Message saved for ticket ${ticket.id}`);

            const { withinBusinessHours } = evaluateBusinessHours(channel);
            if (!withinBusinessHours) {
              await supabaseAdmin.functions.invoke("send-waba-message", {
                body: {
                  channelId: channel.id,
                  to: phoneNumber,
                  message: getOfflineMessageByChannel(channel),
                },
              });

              await recordDecisionMetadata({
                supabaseAdmin,
                ticketId: ticket.id,
                channelId: channel.id,
                contactId: contact.id,
                decision: {
                  stage: "business_hours",
                  outcome: "outside_hours",
                  details: { channel: "waba", offlineMessageSent: true },
                },
              });
              continue;
            }

            let menuHandled = false;
            try {
              menuHandled = await processMenuRouting({
                supabaseAdmin,
                channelId: channel.id,
                tenantId,
                ticketId: ticket.id,
                contactId: contact.id,
                messageContent: interactiveData?.title || messageText,
                isNewTicket,
                senderDisplayName: change.value.contacts?.[0]?.profile?.name,
                sendMessage: async (text: string) => {
                  await supabaseAdmin.functions.invoke("send-waba-message", {
                    body: {
                      channelId: channel.id,
                      to: phoneNumber,
                      message: text,
                    },
                  });
                },
              });
            } catch (menuError) {
              console.log("⚠️ Menu routing not applied:", menuError);
            }

            if (menuHandled) {
              await recordDecisionMetadata({
                supabaseAdmin,
                ticketId: ticket.id,
                channelId: channel.id,
                contactId: contact.id,
                decision: {
                  stage: "menu_routing",
                  outcome: "handled",
                  details: { channel: "waba" },
                },
              });
              continue;
            }

            // Send auto message if new ticket - try AI chatbot first
            if (isNewTicket) {
              console.log("🤖 New ticket detected, trying AI chatbot...");
              
              try {
                const chatbotResponse = await supabaseAdmin.functions.invoke("ai-chatbot", {
                  body: {
                    message: messageText,
                    tenantId: tenantId,
                    contactId: contact.id,
                    ticketId: ticket.id,
                    channel: "whatsapp"
                  }
                });
                
                if (chatbotResponse.data?.shouldRespond && chatbotResponse.data?.response) {
                  console.log("🤖 AI Chatbot responded:", chatbotResponse.data.intent);
                  
                  await supabaseAdmin.functions.invoke("send-waba-message", {
                    body: {
                      channelId: channel.id,
                      to: phoneNumber,
                      message: chatbotResponse.data.response,
                    },
                  });
                  
                  await recordDecisionMetadata({
                    supabaseAdmin,
                    ticketId: ticket.id,
                    channelId: channel.id,
                    contactId: contact.id,
                    decision: {
                      stage: "chatbot",
                      outcome: "responded",
                      details: { channel: "waba" },
                    },
                  });
                } else {
                  await supabaseAdmin.functions.invoke("send-auto-message", {
                    body: {
                      channelId: channel.id,
                      contactId: contact.id,
                      ticketId: ticket.id,
                      messageType: "greeting",
                    },
                  });
                  await recordDecisionMetadata({
                    supabaseAdmin,
                    ticketId: ticket.id,
                    channelId: channel.id,
                    contactId: contact.id,
                    decision: {
                      stage: "fallback",
                      outcome: "greeting_message",
                      details: { channel: "waba" },
                    },
                  });
                }
              } catch (chatbotError) {
                console.log("⚠️ AI Chatbot not available, using standard flow:", chatbotError);
                await supabaseAdmin.functions.invoke("send-auto-message", {
                  body: {
                    channelId: channel.id,
                    contactId: contact.id,
                    ticketId: ticket.id,
                    messageType: "greeting",
                  },
                });
                await recordDecisionMetadata({
                  supabaseAdmin,
                  ticketId: ticket.id,
                  channelId: channel.id,
                  contactId: contact.id,
                  decision: {
                    stage: "chatbot",
                    outcome: "error",
                    details: { channel: "waba" },
                  },
                });
              }
            }
          }
        }

        // Handle message status updates (sent, delivered, read, failed)
        if (change.value?.statuses) {
          for (const status of change.value.statuses) {
            const wabaMessageId = status.id;
            const statusType = status.status; // sent, delivered, read, failed
            const recipientPhone = status.recipient_id;
            const timestamp = status.timestamp;
            const errorInfo = status.errors?.[0];

            console.log(`📊 Status update: ${wabaMessageId} -> ${statusType}`);

            // Update message status in messages table
            if (statusType === "sent" || statusType === "delivered" || statusType === "read" || statusType === "failed") {
              // Try to find message by looking at recent messages to the recipient
              // This is a best-effort approach since we may not have stored waba_message_id
              
              // Update broadcast_recipients if this is a broadcast message
              const updateData: Record<string, any> = {};
              
              if (statusType === "delivered") {
                updateData.delivered_at = new Date(parseInt(timestamp) * 1000).toISOString();
              } else if (statusType === "read") {
                updateData.read_at = new Date(parseInt(timestamp) * 1000).toISOString();
              } else if (statusType === "failed") {
                updateData.status = "failed";
                updateData.error_message = errorInfo?.message || "Unknown error";
              }

              if (Object.keys(updateData).length > 0) {
                await supabaseAdmin
                  .from("broadcast_recipients")
                  .update(updateData)
                  .eq("waba_message_id", wabaMessageId);
              }
            }
          }
        }
      }
    }

    // Always return 200 to Meta
    return new Response(JSON.stringify({ ok: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (error) {
    console.error("❌ Error processing WABA webhook:", error);
    // Always return 200 to prevent Meta from retrying
    return new Response(JSON.stringify({ ok: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  }
});
