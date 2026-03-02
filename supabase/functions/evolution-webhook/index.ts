/**
 * Evolution API Webhook Handler
 * OmniFlow v8.9.8 - Self-contained (shared modules inlined)
 * Events: messages.upsert, messages.update, connection.update, qrcode.updated
 */
import { serve } from "https://deno.land/std@0.208.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.74.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-api-key",
};

// ==================== INLINED: business-hours ====================
const DEFAULT_OFFLINE_MESSAGE = "🌙 Estamos fora do horário de atendimento.";
const CHANNEL_OFFLINE_DEFAULTS: Record<string, string> = { telegram: "🌙 Estamos offline.", evolution: "🌙 Nosso atendimento via WhatsApp está fora do horário. Deixe sua mensagem.", waba: "🌙 WhatsApp fora do horário.", whatsapp: "🌙 WhatsApp fora do horário.", facebook: "🌙 Messenger fora do horário.", instagram: "🌙 Instagram fora do horário.", twilio: "🌙 Atendimento indisponível.", webchat: "🌙 Estamos fora do horário." };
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

    let body;
    try { body = await req.json(); } catch {
      console.error("❌ Failed to parse webhook body");
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 });
    }

    console.log("📨 Evolution webhook received:", JSON.stringify(body, null, 2));

    const event = body.event;
    const instance = body.instance;
    const data = body.data;

    const { data: channels } = await supabaseAdmin.from("channels").select("*").eq("type", "evolution").eq("status", "active");
    const channel = channels?.find((c: any) => {
      const config = c.config as { instance_name?: string };
      return config?.instance_name === instance;
    });

    if (!channel) {
      console.log("⚠️ No matching Evolution channel for instance:", instance);
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 });
    }

    const tenantId = channel.tenant_id;
    console.log("📡 Channel found:", channel.id, "Tenant:", tenantId);

    switch (event) {
      case "messages.upsert": {
        const message = data.message;
        if (!message || message.key?.fromMe) break;

        const remoteJid = message.key?.remoteJid;
        if (!remoteJid || remoteJid.includes("@g.us")) break;

        const phoneNumber = remoteJid.replace("@s.whatsapp.net", "").replace("@c.us", "");
        const messageId = message.key?.id || crypto.randomUUID();
        const messageData = message.message || {};

        let messageContent = "[Mensagem recebida]";
        if (messageData?.conversation) messageContent = messageData.conversation;
        else if (messageData?.extendedTextMessage) messageContent = messageData.extendedTextMessage.text;
        else if (messageData?.imageMessage) messageContent = messageData.imageMessage.caption || "[Imagem]";
        else if (messageData?.videoMessage) messageContent = messageData.videoMessage.caption || "[Vídeo]";
        else if (messageData?.audioMessage || messageData?.pttMessage) messageContent = "[Áudio]";
        else if (messageData?.documentMessage) messageContent = messageData.documentMessage.fileName || "[Documento]";

        console.log(`📱 [Evolution] Message from ${phoneNumber}: "${messageContent}"`);

        // Find or create contact
        let contact;
        const { data: existingContact } = await supabaseAdmin.from("contacts").select("*").eq("tenant_id", tenantId).eq("phone", phoneNumber).maybeSingle();

        if (existingContact) {
          contact = existingContact;
          await supabaseAdmin.from("contacts").update({
            metadata: { ...contact.metadata, last_seen: new Date().toISOString(), source: "evolution" },
          }).eq("id", contact.id);
        } else {
          const pushName = message.pushName || phoneNumber;
          const { data: newContact } = await supabaseAdmin.from("contacts").insert({
            tenant_id: tenantId, name: pushName, phone: phoneNumber,
            metadata: { source: "evolution", created_via: "evolution_webhook" },
          }).select().single();
          contact = newContact;
          console.log(`✅ New Evolution contact: ${contact?.id}`);
        }

        if (!contact) break;

        // Find or create ticket
        let ticket;
        let isNewTicket = false;
        const { data: existingTicket } = await supabaseAdmin.from("tickets").select("*").eq("contact_id", contact.id).in("status", ["open", "in_progress", "pending"]).maybeSingle();

        if (existingTicket) {
          ticket = existingTicket;
          await supabaseAdmin.from("tickets").update({ last_message: messageContent, updated_at: new Date().toISOString() }).eq("id", ticket.id);
        } else {
          isNewTicket = true;
          const { data: newTicket } = await supabaseAdmin.from("tickets").insert({
            tenant_id: tenantId, contact_id: contact.id, channel: "evolution", status: "open", priority: "medium", last_message: messageContent,
          }).select().single();
          ticket = newTicket;
          console.log(`✅ New Evolution ticket: ${ticket?.id}`);
        }

        if (!ticket) break;

        // Save message
        await supabaseAdmin.from("messages").insert({
          ticket_id: ticket.id, contact_id: contact.id, content: messageContent,
          is_from_contact: true, status: "received", external_id: messageId,
        });

        // Business hours check
        const { withinBusinessHours } = evaluateBusinessHours(channel);
        if (!withinBusinessHours) {
          await supabaseAdmin.functions.invoke("send-evolution-message", {
            body: { channelId: channel.id, to: phoneNumber, message: getOfflineMessageByChannel(channel) },
          });
          break;
        }

        // Menu routing (all tickets)
        const sendMessage = async (text: string) => {
          await supabaseAdmin.functions.invoke("send-evolution-message", {
            body: { channelId: channel.id, to: phoneNumber, message: text },
          });
        };

        let menuHandled = false;
        try {
          menuHandled = await processMenuRouting({
            supabaseAdmin, channelId: channel.id, tenantId, ticketId: ticket.id,
            contactId: contact.id, messageContent, isNewTicket,
            senderDisplayName: contact.name, sendMessage,
          });
        } catch (menuError) { console.log("⚠️ Menu routing error:", menuError); }

        if (!menuHandled && isNewTicket) {
          try {
            const chatbotResponse = await supabaseAdmin.functions.invoke("ai-chatbot", {
              body: { message: messageContent, tenantId, contactId: contact.id, ticketId: ticket.id, channel: "evolution" },
            });
            if (chatbotResponse.data?.shouldRespond && chatbotResponse.data?.response) {
              await sendMessage(chatbotResponse.data.response);
            } else {
              await supabaseAdmin.functions.invoke("send-auto-message", {
                body: { channelId: channel.id, contactId: contact.id, ticketId: ticket.id, messageType: "greeting" },
              });
            }
          } catch (e) { console.log("⚠️ Chatbot error:", e); }
        }

        break;
      }

      case "messages.update": {
        const updates = Array.isArray(data) ? data : [data];
        for (const update of updates) {
          const statusVal = update.status;
          const messageKey = update.key?.id;
          if (!messageKey) continue;
          let newStatus = statusVal;
          if (statusVal === "DELIVERY_ACK") newStatus = "delivered";
          else if (statusVal === "READ" || statusVal === "PLAYED") newStatus = "read";
          const { data: msgs } = await supabaseAdmin.from("messages").select("id").eq("external_id", messageKey).limit(1);
          if (msgs && msgs.length > 0) {
            await supabaseAdmin.from("messages").update({ status: newStatus }).eq("id", msgs[0].id);
          }
        }
        break;
      }

      case "connection.update": {
        const state = data.state;
        let channelStatus = "inactive";
        if (state === "open") channelStatus = "active";
        else if (state === "connecting") channelStatus = "pending";
        await supabaseAdmin.from("channels").update({
          status: channelStatus,
          config: { ...channel.config, connection_state: state, last_connection_update: new Date().toISOString() },
        }).eq("id", channel.id);
        break;
      }

      case "qrcode.updated": {
        await supabaseAdmin.from("channels").update({
          config: { ...channel.config, qr_code: data.qrcode?.base64, qr_code_updated_at: new Date().toISOString() },
        }).eq("id", channel.id);
        break;
      }

      default:
        console.log(`ℹ️ Unhandled event: ${event}`);
    }

    return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 });
  } catch (error) {
    console.error("❌ Error processing Evolution webhook:", error);
    return new Response(JSON.stringify({ ok: true, error: String(error) }), { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 });
  }
});
