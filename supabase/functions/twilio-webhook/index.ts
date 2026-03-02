/**
 * Twilio WhatsApp Webhook Handler
 * OmniFlow v8.9.8 - Self-contained (shared modules inlined)
 */
import { serve } from "https://deno.land/std@0.208.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.74.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-twilio-signature",
};

// ==================== INLINED: business-hours ====================
const DEFAULT_OFFLINE_MESSAGE = "🌙 Estamos fora do horário de atendimento.";
const CHANNEL_OFFLINE_DEFAULTS: Record<string, string> = { telegram: "🌙 Estamos offline.", evolution: "🌙 WhatsApp fora do horário.", waba: "🌙 WhatsApp fora do horário.", whatsapp: "🌙 WhatsApp fora do horário.", facebook: "🌙 Messenger fora do horário.", instagram: "🌙 Instagram fora do horário.", twilio: "🌙 Atendimento indisponível no momento. Retornaremos no próximo horário útil.", webchat: "🌙 Estamos fora do horário." };
function evaluateBusinessHours(channel: any, now = new Date()) { const bh = channel?.business_hours || channel?.chatbot_config?.business_hours || null; if (!bh?.enabled) return { businessHours: bh, withinBusinessHours: true }; const dn = ["sunday","monday","tuesday","wednesday","thursday","friday","saturday"]; const ds = bh?.[dn[now.getDay()]]; if (!ds?.enabled) return { businessHours: bh, withinBusinessHours: false }; const [sh,sm] = String(ds.start||"00:00").split(":").map(Number); const [eh,em] = String(ds.end||"23:59").split(":").map(Number); const cm = now.getHours()*60+now.getMinutes(); return { businessHours: bh, withinBusinessHours: cm >= sh*60+sm && cm <= eh*60+em }; }
function getOfflineMessageByChannel(channel: any): string { const ct = (channel?.type||"").toLowerCase(); return channel?.chatbot_config?.offline_message || channel?.config?.offline_message || CHANNEL_OFFLINE_DEFAULTS[ct] || DEFAULT_OFFLINE_MESSAGE; }

// ==================== INLINED: menu-routing ====================
function isUuid(v: string|null|undefined): boolean { if (!v) return false; return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v); }
function normalizeChoice(input: string): string { return (input||"").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[\u20E3]/g,"").replace(/[^\p{L}\p{N}\s._-]/gu,"").trim().toLowerCase(); }
function normalizeTextValue(input: unknown): string { if (typeof input!=="string") return ""; const v=input.trim(); if (!v) return ""; const l=v.toLowerCase(); if (l==="undefined"||l==="null") return ""; return v; }
function normalizeActionType(at: string|null|undefined): string { const n=normalizeChoice(at||""); const a: Record<string,string>={queue:"forward_to_queue",assistant:"assistant_gpt",message:"send_message",file:"send_file",webhook:"send_message"}; return a[n]||n; }
function parseIncomingChoice(raw: string): string[] { const c=normalizeChoice(raw); if (!c) return []; const np=c.match(/(\d+)/)?.[1]; const nc=[c]; if (np&&np!==c) nc.push(normalizeChoice(np)); return Array.from(new Set(nc)); }
function getResolvedOptionLabel(item: any, fm: Record<string,string>): string { const dl=normalizeTextValue(item.option_label||item.label||item.name); if (dl) return dl; if (item.target_id) { const ml=normalizeTextValue(fm[item.target_id]); if (ml) return ml; } return "Opção"; }
async function buildMenuText(sa: any, menu: any): Promise<string> { const items=(menu.menu_items||[]).filter((i:any)=>i.is_active!==false).sort((a:any,b:any)=>(a.position??0)-(b.position??0)); const fm: Record<string,string>={}; const qIds=Array.from(new Set(items.filter((i:any)=>normalizeActionType(i.action_type)==="forward_to_queue"&&i.target_id).map((i:any)=>i.target_id))); if(qIds.length>0){const{data:qs}=await sa.from("queues").select("id, name").in("id",qIds);for(const q of qs||[]){const n=normalizeTextValue(q.name);if(q.id&&n)fm[q.id]=n;}} console.log(`[menu-routing] buildMenuText: ${items.length} items, labels: ${JSON.stringify(items.map((i:any)=>({key:i.option_key,label:i.option_label,name:i.name})))}`); const body=items.map((i:any)=>`${i.option_key??"-"}. ${getResolvedOptionLabel(i,fm)}`).join("\n"); return body?`📋 Escolha uma opção:\n\n${body}`:""; }
async function getActiveMenu(sa: any, cid: string, mid?: string|null) { let q=sa.from("channel_menus").select("*, menu_items(*)").eq("channel_id",cid).eq("is_active",true); if(mid)q=q.eq("id",mid);else q=q.order("level",{ascending:true}).order("position",{ascending:true}).limit(1); const{data}=await q.maybeSingle(); return data; }
async function upsertConversationMetadata(sa: any, p: Record<string,any>, tid: string) { const{data:cur}=await sa.from("conversation_metadata").select("id").eq("ticket_id",tid).order("created_at",{ascending:false}).limit(1).maybeSingle(); if(cur?.id)await sa.from("conversation_metadata").update(p).eq("id",cur.id);else await sa.from("conversation_metadata").insert({...p,ticket_id:tid}); }
async function processMenuRouting(ctx: {supabaseAdmin:any;channelId:string;tenantId:string;ticketId:string;contactId:string;messageContent:string;isNewTicket:boolean;senderDisplayName?:string;sendMessage:(m:string)=>Promise<void>}): Promise<boolean> { const{supabaseAdmin:sa,channelId,ticketId,contactId,messageContent,isNewTicket,sendMessage,senderDisplayName}=ctx; const ic=parseIncomingChoice(messageContent); const{data:md}=await sa.from("conversation_metadata").select("*").eq("ticket_id",ticketId).order("created_at",{ascending:false}).limit(1).maybeSingle(); const am=await getActiveMenu(sa,channelId,md?.menu_id||null); if(!am)return false; const mt=await buildMenuText(sa,am); if(isNewTicket){if(am.greeting_message){const pg=senderDisplayName?am.greeting_message.replace("{name}",senderDisplayName):am.greeting_message;await sendMessage(`✨ ${pg}`);}if(mt)await sendMessage(mt);await upsertConversationMetadata(sa,{channel_id:channelId,contact_id:contactId,menu_id:am.id,conversation_state:"in_menu"},ticketId);return true;} if(ic.length===0)return false; const mis=(am.menu_items||[]).filter((i:any)=>i.is_active!==false).sort((a:any,b:any)=>(a.position??0)-(b.position??0)); const si=mis.find((i:any)=>{const k=normalizeChoice(String(i.option_key));const l=normalizeChoice(normalizeTextValue(i.option_label||i.label||i.name));return ic.includes(k)||ic.includes(l);}); if(!si)return false; const at=normalizeActionType(si.action_type); await upsertConversationMetadata(sa,{channel_id:channelId,contact_id:contactId,menu_id:am.id,menu_item_id:si.id,user_choice:messageContent,routed_via:"menu"},ticketId); if(at==="forward_to_queue"&&si.target_id){if(!isUuid(si.target_id)){await sendMessage("❌ Fila inválida.");return true;}const{data:queue}=await sa.from("queues").select("id, name, routing_message, is_active").eq("id",si.target_id).maybeSingle();if(!queue?.id||queue.is_active===false){await sendMessage("⚠️ Fila indisponível.");return true;}try{await sa.rpc("route_ticket_transaction",{p_ticket_id:ticketId,p_queue_id:queue.id,p_conversation_id:md?.conversation_id||null,p_metadata:{routed_via:"menu",menu_item_id:si.id}});}catch(rpcErr){console.log("[menu-routing] RPC fallback:",rpcErr);await sa.from("tickets").update({queue_id:queue.id,updated_at:new Date().toISOString()}).eq("id",ticketId);}await upsertConversationMetadata(sa,{routed_to:"queue",routed_target_id:queue.id,conversation_state:"routed_to_queue"},ticketId);const rn=normalizeTextValue(queue.name)||normalizeTextValue(si.option_label||si.label||si.name)||"fila";await sendMessage(`✅ ${(queue.routing_message||"🔀 Você foi direcionado para a fila {queue_name}.").replace(/\{queue_name\}/g,()=>rn)}`);return true;} if(at==="submenu"&&si.target_id){const sub=await getActiveMenu(sa,channelId,si.target_id);if(sub){await upsertConversationMetadata(sa,{menu_id:sub.id,menu_item_id:si.id},ticketId);if(sub.greeting_message)await sendMessage(`📚 ${sub.greeting_message}`);const st=await buildMenuText(sa,sub);if(st)await sendMessage(st);return true;}} if(at==="send_message"){await sendMessage(si.target_data?.message||"💬 Mensagem enviada.");return true;} if(at==="send_file"){const mu=si.target_data?.media_url;const mtx=si.target_data?.message||"📎 Arquivo solicitado.";await sendMessage(mu?`${mtx}\n${mu}`:mtx);return true;} if(at==="end_conversation"){await sa.from("tickets").update({status:"closed",updated_at:new Date().toISOString()}).eq("id",ticketId);await sendMessage("👋 Conversa encerrada.");return true;} if(["forward_to_agent","forward_to_bot","assistant_gpt","assistant_gemini","assistant_grok","send_evaluation"].includes(at)){const fb:Record<string,string>={forward_to_agent:"👨‍💼 Encaminhando para atendente.",forward_to_bot:"🤖 Transferindo para bot.",assistant_gpt:"🧠 GPT acionado.",assistant_gemini:"✨ Gemini acionado.",assistant_grok:"🚀 Grok acionado.",send_evaluation:"⭐ Avalie nosso atendimento!"};await sendMessage(si.target_data?.message||fb[at]||"✅ Opção processada.");return true;} return false; }
// ==================== END INLINED ====================

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const supabaseAdmin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");
    const rawBody = await req.text();

    const contentType = req.headers.get("content-type") || "";
    let formData: Record<string, string> = {};
    if (contentType.includes("application/x-www-form-urlencoded")) {
      const params = new URLSearchParams(rawBody);
      params.forEach((value, key) => { formData[key] = value; });
    }

    const { MessageStatus, SmsSid, From, To, Body, MessageSid, ProfileName, ProfilePicUrl, AvatarUrl, ButtonText, ButtonPayload, ListId, ListTitle } = formData;

    // Handle status updates
    if (MessageStatus && SmsSid) {
      let status = MessageStatus.toLowerCase();
      if (!["sent", "delivered", "read", "failed"].includes(status)) status = status === "undelivered" ? "failed" : "sent";
      // Update message status
      const { data: msgs } = await supabaseAdmin.from("messages").select("id").eq("external_id", SmsSid).limit(1);
      if (msgs && msgs.length > 0) {
        await supabaseAdmin.from("messages").update({ status }).eq("id", msgs[0].id);
      }
      return new Response("OK", { status: 200 });
    }

    if (!From || !To) return new Response("OK", { status: 200 });

    const fromNumber = From.replace("whatsapp:", "").replace("+", "");
    const toNumber = To.replace("whatsapp:", "").replace("+", "");

    // Find matching Twilio channel
    const { data: channels } = await supabaseAdmin.from("channels").select("*").eq("type", "twilio").eq("status", "active");
    const channel = channels?.find((c: any) => {
      const config = c.config as { whatsapp_number?: string };
      return config?.whatsapp_number?.replace(/[\s\-\(\)\+whatsapp:]/g, "") === toNumber;
    });
    if (!channel) return new Response("OK", { status: 200 });

    const tenantId = channel.tenant_id;
    let messageContent = Body || "";
    if (ButtonText || ButtonPayload) messageContent = ButtonText || ButtonPayload;
    if (ListId || ListTitle) messageContent = ListTitle || ListId;

    console.log(`📨 [Twilio] Message from ${fromNumber}: "${messageContent}"`);

    // Find or create contact
    let contact;
    const { data: existingContact } = await supabaseAdmin.from("contacts").select("*").eq("tenant_id", tenantId).eq("phone", fromNumber).maybeSingle();

    if (existingContact) {
      contact = existingContact;
      const shouldUpdate = ProfileName && ProfileName !== contact.name;
      const shouldUpdateAvatar = (ProfilePicUrl || AvatarUrl) && contact.avatar_url !== (ProfilePicUrl || AvatarUrl);
      if (shouldUpdate || shouldUpdateAvatar) {
        await supabaseAdmin.from("contacts").update({
          name: shouldUpdate ? ProfileName : contact.name,
          avatar_url: shouldUpdateAvatar ? (ProfilePicUrl || AvatarUrl) : contact.avatar_url,
          metadata: { ...contact.metadata, last_seen: new Date().toISOString(), source: "twilio" },
        }).eq("id", contact.id);
      }
    } else {
      const { data: newContact } = await supabaseAdmin.from("contacts").insert({
        tenant_id: tenantId,
        name: ProfileName || fromNumber,
        phone: fromNumber,
        avatar_url: ProfilePicUrl || AvatarUrl || null,
        metadata: { source: "twilio", created_via: "twilio_webhook" },
      }).select().single();
      contact = newContact;
      console.log(`✅ New Twilio contact created: ${contact?.id}`);
    }

    if (!contact) return new Response("OK", { status: 200 });

    // Find or create ticket
    let ticket;
    let isNewTicket = false;
    const { data: existingTicket } = await supabaseAdmin.from("tickets").select("*").eq("contact_id", contact.id).in("status", ["open", "in_progress", "pending"]).maybeSingle();

    if (existingTicket) {
      ticket = existingTicket;
      await supabaseAdmin.from("tickets").update({ last_message: messageContent || "[Mídia]", updated_at: new Date().toISOString() }).eq("id", ticket.id);
    } else {
      isNewTicket = true;
      const { data: newTicket } = await supabaseAdmin.from("tickets").insert({
        tenant_id: tenantId, contact_id: contact.id, channel: "twilio", status: "open", priority: "medium", last_message: messageContent || "[Mídia]",
      }).select().single();
      ticket = newTicket;
      console.log(`✅ New Twilio ticket created: ${ticket?.id}`);
    }

    if (!ticket) return new Response("OK", { status: 200 });

    // Save message
    await supabaseAdmin.from("messages").insert({
      ticket_id: ticket.id, contact_id: contact.id, content: messageContent || "[Mídia recebida]",
      is_from_contact: true, status: "received", external_id: MessageSid || null,
    });

    // Business hours check
    const { withinBusinessHours } = evaluateBusinessHours(channel);
    if (!withinBusinessHours) {
      await supabaseAdmin.functions.invoke("send-twilio-message", {
        body: { channelId: channel.id, to: fromNumber, message: getOfflineMessageByChannel(channel) },
      });
      return new Response('<?xml version="1.0" encoding="UTF-8"?><Response></Response>', { status: 200, headers: { "Content-Type": "text/xml" } });
    }

    // Menu routing (works for both new and existing tickets)
    const sendMessage = async (text: string) => {
      await supabaseAdmin.functions.invoke("send-twilio-message", {
        body: { channelId: channel.id, to: fromNumber, message: text },
      });
    };

    let menuHandled = false;
    try {
      menuHandled = await processMenuRouting({
        supabaseAdmin, channelId: channel.id, tenantId, ticketId: ticket.id,
        contactId: contact.id, messageContent, isNewTicket,
        senderDisplayName: ProfileName || contact.name, sendMessage,
      });
    } catch (menuError) { console.log("⚠️ Menu routing error:", menuError); }

    if (menuHandled) {
      return new Response('<?xml version="1.0" encoding="UTF-8"?><Response></Response>', { status: 200, headers: { "Content-Type": "text/xml" } });
    }

    // Chatbot/auto-message for new tickets only
    if (isNewTicket) {
      try {
        const chatbotResponse = await supabaseAdmin.functions.invoke("ai-chatbot", {
          body: { message: messageContent, tenantId, contactId: contact.id, ticketId: ticket.id, channel: "twilio" },
        });
        if (chatbotResponse.data?.shouldRespond && chatbotResponse.data?.response) {
          await sendMessage(chatbotResponse.data.response);
        } else {
          await supabaseAdmin.functions.invoke("send-auto-message", {
            body: { channelId: channel.id, contactId: contact.id, ticketId: ticket.id, messageType: "greeting" },
          });
        }
      } catch (e) { console.log("⚠️ Chatbot/auto-message error:", e); }
    }

    return new Response('<?xml version="1.0" encoding="UTF-8"?><Response></Response>', { status: 200, headers: { "Content-Type": "text/xml" } });
  } catch (error) {
    console.error("❌ Error processing Twilio webhook:", error);
    return new Response("OK", { status: 200 });
  }
});
