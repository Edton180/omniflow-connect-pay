/**
 * WebChat Webhook Handler
 * OmniFlow v9.2 - Fixed CORS + message IDs for dedup
 */
import { serve } from "https://deno.land/std@0.208.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.74.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

// ==================== INLINED: business-hours ====================
const CHANNEL_OFFLINE_DEFAULTS: Record<string, string> = { webchat: "🌙 Estamos fora do horário de atendimento. Deixe sua mensagem!" };
function evaluateBusinessHours(channel: any, now = new Date()) { const bh = channel?.business_hours || channel?.chatbot_config?.business_hours || null; if (!bh?.enabled) return { businessHours: bh, withinBusinessHours: true }; const dn = ["sunday","monday","tuesday","wednesday","thursday","friday","saturday"]; const ds = bh?.[dn[now.getDay()]]; if (!ds?.enabled) return { businessHours: bh, withinBusinessHours: false }; const [sh,sm] = String(ds.start||"00:00").split(":").map(Number); const [eh,em] = String(ds.end||"23:59").split(":").map(Number); const cm = now.getHours()*60+now.getMinutes(); return { businessHours: bh, withinBusinessHours: cm >= sh*60+sm && cm <= eh*60+em }; }
function getOfflineMessageByChannel(channel: any): string { return channel?.chatbot_config?.offline_message || channel?.config?.offline_message || CHANNEL_OFFLINE_DEFAULTS.webchat || "🌙 Estamos fora do horário."; }

// ==================== INLINED: menu-routing ====================
function isUuid(v: string|null|undefined): boolean { if (!v) return false; return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v); }
function normalizeChoice(input: string): string { return (input||"").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[\u20E3]/g,"").replace(/[^\p{L}\p{N}\s._-]/gu,"").trim().toLowerCase(); }
function normalizeTextValue(input: unknown): string { if (typeof input!=="string") return ""; const v=input.trim(); if (!v) return ""; const l=v.toLowerCase(); if (l==="undefined"||l==="null") return ""; return v; }
function normalizeActionType(at: string|null|undefined): string { const n=normalizeChoice(at||""); const a: Record<string,string>={queue:"forward_to_queue",assistant:"assistant_gpt",message:"send_message",file:"send_file",webhook:"send_message"}; return a[n]||n; }
function parseIncomingChoice(raw: string): string[] { const c=normalizeChoice(raw); if (!c) return []; const np=c.match(/(\d+)/)?.[1]; const nc=[c]; if (np&&np!==c) nc.push(normalizeChoice(np)); return Array.from(new Set(nc)); }
function getResolvedOptionLabel(item: any, fm: Record<string,string>): string { const dl=normalizeTextValue(item.option_label||item.label||item.name); if (dl) return dl; if (item.target_id) { const ml=normalizeTextValue(fm[item.target_id]); if (ml) return ml; } return "Opção"; }
async function buildMenuText(sa: any, menu: any): Promise<string> { const items=(menu.menu_items||[]).filter((i:any)=>i.is_active!==false).sort((a:any,b:any)=>(a.position??0)-(b.position??0)); const fm: Record<string,string>={}; const qIds=Array.from(new Set(items.filter((i:any)=>normalizeActionType(i.action_type)==="forward_to_queue"&&i.target_id).map((i:any)=>i.target_id))); if(qIds.length>0){const{data:qs}=await sa.from("queues").select("id, name").in("id",qIds);for(const q of qs||[]){const n=normalizeTextValue(q.name);if(q.id&&n)fm[q.id]=n;}} const body=items.map((i:any)=>`${i.option_key??"-"}. ${getResolvedOptionLabel(i,fm)}`).join("\n"); return body?`📋 Escolha uma opção:\n\n${body}`:""; }
async function getActiveMenu(sa: any, cid: string, mid?: string|null) { let q=sa.from("channel_menus").select("*, menu_items(*)").eq("channel_id",cid).eq("is_active",true); if(mid)q=q.eq("id",mid);else q=q.order("level",{ascending:true}).order("position",{ascending:true}).limit(1); const{data}=await q.maybeSingle(); return data; }
async function upsertConversationMetadata(sa: any, p: Record<string,any>, tid: string) { const{data:cur,error:se}=await sa.from("conversation_metadata").select("id").eq("ticket_id",tid).order("created_at",{ascending:false}).limit(1).maybeSingle(); if(se)console.error("[menu-routing] metadata select error:",se); if(cur?.id){const{error}=await sa.from("conversation_metadata").update(p).eq("id",cur.id);if(error)console.error("[menu-routing] metadata update error:",error);}else{const{error}=await sa.from("conversation_metadata").insert({...p,ticket_id:tid});if(error)console.error("[menu-routing] metadata insert error:",error);} }
async function processMenuRouting(ctx: {supabaseAdmin:any;channelId:string;tenantId:string;ticketId:string;contactId:string;messageContent:string;isNewTicket:boolean;senderDisplayName?:string;sendMessage:(m:string)=>Promise<void>}): Promise<boolean> { const{supabaseAdmin:sa,channelId,ticketId,contactId,messageContent,isNewTicket,sendMessage,senderDisplayName}=ctx; const ic=parseIncomingChoice(messageContent); const{data:md}=await sa.from("conversation_metadata").select("*").eq("ticket_id",ticketId).order("created_at",{ascending:false}).limit(1).maybeSingle(); const am=await getActiveMenu(sa,channelId,md?.menu_id||null); if(!am)return false; const mt=await buildMenuText(sa,am); if(isNewTicket){if(am.greeting_message){const pg=senderDisplayName?am.greeting_message.replace("{name}",senderDisplayName):am.greeting_message;await sendMessage(`✨ ${pg}`);}if(mt)await sendMessage(mt);await upsertConversationMetadata(sa,{channel_id:channelId,contact_id:contactId,menu_id:am.id,conversation_state:"in_menu"},ticketId);return true;} if(ic.length===0)return false; const mis=(am.menu_items||[]).filter((i:any)=>i.is_active!==false).sort((a:any,b:any)=>(a.position??0)-(b.position??0)); const si=mis.find((i:any)=>{const k=normalizeChoice(String(i.option_key));const l=normalizeChoice(normalizeTextValue(i.option_label||i.label||i.name));return ic.includes(k)||ic.includes(l);}); if(!si)return false; const at=normalizeActionType(si.action_type); await upsertConversationMetadata(sa,{channel_id:channelId,contact_id:contactId,menu_id:am.id,menu_item_id:si.id,user_choice:messageContent,routed_via:"menu"},ticketId); if(at==="forward_to_queue"&&si.target_id){if(!isUuid(si.target_id)){await sendMessage("❌ Fila inválida.");return true;}const{data:queue}=await sa.from("queues").select("id, name, routing_message, is_active").eq("id",si.target_id).maybeSingle();if(!queue?.id||queue.is_active===false){await sendMessage("⚠️ Fila indisponível.");return true;}try{await sa.rpc("route_ticket_transaction",{p_ticket_id:ticketId,p_queue_id:queue.id,p_conversation_id:md?.conversation_id||null,p_metadata:{routed_via:"menu",menu_item_id:si.id}});}catch(rpcErr){console.log("[menu-routing] RPC fallback:",rpcErr);await sa.from("tickets").update({queue_id:queue.id,updated_at:new Date().toISOString()}).eq("id",ticketId);}await upsertConversationMetadata(sa,{routed_to:"queue",routed_target_id:queue.id,conversation_state:"routed_to_queue"},ticketId);const rn=normalizeTextValue(queue.name)||normalizeTextValue(si.option_label||si.label||si.name)||"fila";await sendMessage(`✅ ${(queue.routing_message||"🔀 Você foi direcionado para a fila {queue_name}.").replace(/\{queue_name\}/g,()=>rn)}`);return true;} if(at==="submenu"&&si.target_id){const sub=await getActiveMenu(sa,channelId,si.target_id);if(sub){await upsertConversationMetadata(sa,{menu_id:sub.id,menu_item_id:si.id},ticketId);if(sub.greeting_message)await sendMessage(`📚 ${sub.greeting_message}`);const st=await buildMenuText(sa,sub);if(st)await sendMessage(st);return true;}} if(at==="send_message"){await sendMessage(si.target_data?.message||"💬 Mensagem enviada.");return true;} if(at==="send_file"){const mu=si.target_data?.media_url;const mtx=si.target_data?.message||"📎 Arquivo solicitado.";await sendMessage(mu?`${mtx}\n${mu}`:mtx);return true;} if(at==="end_conversation"){await sa.from("tickets").update({status:"closed",updated_at:new Date().toISOString()}).eq("id",ticketId);await sendMessage("👋 Conversa encerrada.");return true;} if(["forward_to_agent","forward_to_bot","assistant_gpt","assistant_gemini","assistant_grok","send_evaluation"].includes(at)){const fb:Record<string,string>={forward_to_agent:"👨‍💼 Encaminhando para atendente.",forward_to_bot:"🤖 Transferindo para bot.",assistant_gpt:"🧠 GPT acionado.",assistant_gemini:"✨ Gemini acionado.",assistant_grok:"🚀 Grok acionado.",send_evaluation:"⭐ Avalie nosso atendimento!"};await sendMessage(si.target_data?.message||fb[at]||"✅ Opção processada.");return true;} return false; }
// ==================== END INLINED ====================

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const supabaseAdmin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");

    // GET - polling for messages and typing
    if (req.method === "GET") {
      const url = new URL(req.url);
      const sessionId = url.searchParams.get("sessionId");
      const tenantId = url.searchParams.get("tenantId");
      const action = url.searchParams.get("action");

      if (!sessionId || !tenantId) {
        return new Response(JSON.stringify({ messages: [] }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }

      if (action === "typing") {
        const { data: typingIndicators } = await supabaseAdmin.from("typing_indicators").select("user_id, updated_at").eq("tenant_id", tenantId).gte("updated_at", new Date(Date.now() - 5000).toISOString());
        const isTyping = typingIndicators && typingIndicators.length > 0;
        let agentName = "Atendente";
        if (isTyping && typingIndicators[0]?.user_id) {
          const { data: profile } = await supabaseAdmin.from("profiles").select("full_name").eq("id", typingIndicators[0].user_id).maybeSingle();
          agentName = profile?.full_name || "Atendente";
        }
        return new Response(JSON.stringify({ typing: isTyping, agentName }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }

      const { data: contact } = await supabaseAdmin.from("contacts").select("id").eq("tenant_id", tenantId).eq("metadata->>webchat_session_id", sessionId).maybeSingle();
      if (!contact) return new Response(JSON.stringify({ messages: [] }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });

      const { data: ticket } = await supabaseAdmin.from("tickets").select("id").eq("contact_id", contact.id).in("status", ["open", "in_progress", "pending"]).maybeSingle();
      if (!ticket) return new Response(JSON.stringify({ messages: [] }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });

      const { data: messages } = await supabaseAdmin.from("messages").select("id, content, is_from_contact, created_at, sender_id, media_url, media_type, is_private").eq("ticket_id", ticket.id).eq("is_private", false).order("created_at", { ascending: true });

      const formattedMessages = await Promise.all(
        (messages || []).map(async (msg: any) => {
          let agentName = "Atendente";
          if (!msg.is_from_contact && msg.sender_id) {
            const { data: profile } = await supabaseAdmin.from("profiles").select("full_name").eq("id", msg.sender_id).maybeSingle();
            agentName = profile?.full_name || "Atendente";
          }
          return {
            id: msg.id, // unique ID for client dedup
            content: msg.content,
            isVisitor: msg.is_from_contact,
            agentName,
            time: msg.created_at,
            mediaUrl: msg.media_url,
            mediaType: msg.media_type,
          };
        })
      );

      return new Response(JSON.stringify({ messages: formattedMessages }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    // POST - new message, contact, typing, offline
    const body = await req.json();
    console.log("📨 WebChat webhook received:", JSON.stringify(body, null, 2));

    const { type, tenantId, sessionId, content, visitorName, visitorEmail, visitorPhone, customFields, mediaUrl, mediaType } = body;

    if (!tenantId || !sessionId) {
      return new Response(JSON.stringify({ error: "Missing tenantId or sessionId" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    // Find or create webchat channel
    let { data: channel } = await supabaseAdmin.from("channels").select("*").eq("tenant_id", tenantId).eq("type", "webchat").eq("status", "active").maybeSingle();
    if (!channel) {
      const { data: newChannel, error: channelError } = await supabaseAdmin.from("channels").insert({
        tenant_id: tenantId, name: "Web Chat", type: "webchat", status: "active",
        config: { welcome_message: "Olá! Como podemos ajudar?", offline_message: "No momento não temos atendentes disponíveis. Deixe sua mensagem!" },
      }).select().single();
      if (channelError) throw channelError;
      channel = newChannel;
    }

    // Find or create contact
    let { data: contact } = await supabaseAdmin.from("contacts").select("*").eq("tenant_id", tenantId).eq("metadata->>webchat_session_id", sessionId).maybeSingle();
    const contactName = visitorName || `Visitante ${sessionId.slice(-6)}`;

    if (!contact) {
      const { data: newContact, error: contactError } = await supabaseAdmin.from("contacts").insert({
        tenant_id: tenantId, name: contactName, email: visitorEmail || null, phone: visitorPhone || null,
        metadata: { webchat_session_id: sessionId, source: "webchat", online: true, last_seen: new Date().toISOString(), custom_fields: customFields || {} },
      }).select().single();
      if (contactError) throw contactError;
      contact = newContact;
      console.log("✅ New WebChat contact:", contact.id);
    } else {
      const updatedMeta = { ...contact.metadata, online: true, last_seen: new Date().toISOString() };
      if (customFields) updatedMeta.custom_fields = { ...updatedMeta.custom_fields, ...customFields };
      await supabaseAdmin.from("contacts").update({ name: visitorName || contact.name, email: visitorEmail || contact.email, phone: visitorPhone || contact.phone, metadata: updatedMeta }).eq("id", contact.id);
    }

    if (type === "typing") {
      return new Response(JSON.stringify({ success: true, typing: true }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    if (type === "contact") {
      return new Response(JSON.stringify({ success: true, contactId: contact.id, channelConfig: { welcomeMessage: channel.config?.welcome_message, offlineMessage: channel.config?.offline_message } }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    if (type === "message" && (content || mediaUrl)) {
      let { data: ticket } = await supabaseAdmin.from("tickets").select("*").eq("contact_id", contact.id).in("status", ["open", "in_progress", "pending"]).maybeSingle();
      let isNewTicket = false;

      if (!ticket) {
        isNewTicket = true;
        const { data: newTicket, error: ticketError } = await supabaseAdmin.from("tickets").insert({
          tenant_id: tenantId, contact_id: contact.id, channel: "webchat", status: "open", priority: "medium", last_message: content || "[Mídia]",
        }).select().single();
        if (ticketError) throw ticketError;
        ticket = newTicket;
        console.log("✅ New WebChat ticket:", ticket.id);
      } else {
        await supabaseAdmin.from("tickets").update({ last_message: content || "[Mídia]", updated_at: new Date().toISOString() }).eq("id", ticket.id);
      }

      // Save visitor message
      await supabaseAdmin.from("messages").insert({
        ticket_id: ticket.id, contact_id: contact.id, content: content || "[Mídia enviada]",
        is_from_contact: true, status: "delivered", media_url: mediaUrl || null, media_type: mediaType || null,
      });

      console.log(`✅ WebChat message saved for ticket ${ticket.id}`);

      const replies: string[] = [];

      const saveBotReply = async (text: string) => {
        replies.push(text);
        await supabaseAdmin.from("messages").insert({ ticket_id: ticket.id, content: text, is_from_contact: false, status: "delivered" });
      };

      // Business hours check
      const { withinBusinessHours } = evaluateBusinessHours(channel);
      if (!withinBusinessHours) {
        const offlineMsg = getOfflineMessageByChannel(channel);
        await saveBotReply(offlineMsg);
        return new Response(JSON.stringify({ success: true, ticketId: ticket.id, replies, isNewTicket }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }

      // Menu routing
      let menuHandled = false;
      try {
        menuHandled = await processMenuRouting({
          supabaseAdmin, channelId: channel.id, tenantId, ticketId: ticket.id,
          contactId: contact.id, messageContent: content || "", isNewTicket,
          senderDisplayName: contactName, sendMessage: saveBotReply,
        });
      } catch (menuError) { console.log("⚠️ WebChat menu routing error:", menuError); }

      if (menuHandled) {
        return new Response(JSON.stringify({ success: true, ticketId: ticket.id, replies, isNewTicket }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }

      // Welcome for new tickets
      if (isNewTicket) {
        const channelConfig = channel.config as any;
        if (channelConfig?.welcome_message) {
          await saveBotReply(channelConfig.welcome_message);
        }
        try {
          await supabaseAdmin.functions.invoke("send-auto-message", {
            body: { channelId: channel.id, contactId: contact.id, ticketId: ticket.id, messageType: "greeting" },
          });
        } catch (e) { console.log("Auto-message not available:", e); }
      }

      return new Response(JSON.stringify({ success: true, ticketId: ticket.id, replies, isNewTicket, reply: replies[0] || null, agentName: "Atendente" }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    if (type === "offline") {
      await supabaseAdmin.from("contacts").update({ metadata: { ...contact.metadata, online: false, last_seen: new Date().toISOString() } }).eq("id", contact.id);
      return new Response(JSON.stringify({ success: true, status: "offline" }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    return new Response(JSON.stringify({ success: true }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (error: any) {
    console.error("❌ WebChat webhook error:", error);
    return new Response(JSON.stringify({ error: error.message }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});
