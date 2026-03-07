import { serve } from "https://deno.land/std@0.208.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.74.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-n8n-signature, x-n8n-api-key, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    const { event, data, tenant_id } = await req.json();
    console.log(`N8N Webhook: ${event}`, { tenant_id, data });

    if (!tenant_id) throw new Error("tenant_id é obrigatório");

    // ALWAYS require API key
    const providedKey = req.headers.get("x-n8n-api-key");
    if (!providedKey) {
      return new Response(JSON.stringify({ error: "API Key obrigatória no header x-n8n-api-key" }), {
        status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: n8nConfig } = await supabase
      .from("n8n_configs").select("api_key, is_active, tenant_id")
      .eq("tenant_id", tenant_id).eq("is_active", true).maybeSingle();

    if (!n8nConfig || n8nConfig.api_key !== providedKey) {
      return new Response(JSON.stringify({ error: "API Key inválida para este tenant" }), {
        status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Log webhook execution
    const logExecution = async (eventType: string, success: boolean, responseData: any) => {
      try {
        await supabase.from("webhook_logs").insert({
          gateway: "n8n", event_type: eventType, event_id: `n8n_${Date.now()}_${Math.random().toString(36).substr(2,6)}`,
          payload: { tenant_id, event: eventType, data }, status: success ? "success" : "failed",
          error_message: success ? null : JSON.stringify(responseData),
        });
      } catch (e) { console.log("Log error:", e); }
    };

    const respond = (result: any, status = 200) => {
      logExecution(event, status < 400, result);
      return new Response(JSON.stringify(result), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    };

    switch (event) {
      // ============ TICKETS ============
      case "create_ticket": {
        const { contact_id, channel, message, priority } = data;
        if (!contact_id || !channel) throw new Error("contact_id e channel obrigatórios");
        const { data: ticket, error } = await supabase.from("tickets")
          .insert({ tenant_id, contact_id, channel, status: "open", priority: priority || "medium", last_message: message })
          .select().single();
        if (error) throw error;
        if (message && ticket) await supabase.from("messages").insert({ ticket_id: ticket.id, content: message, is_from_contact: false });
        return respond({ success: true, ticket });
      }

      case "update_ticket": {
        const { ticket_id, status, priority, assigned_to } = data;
        if (!ticket_id) throw new Error("ticket_id obrigatório");
        const updates: any = {};
        if (status) updates.status = status;
        if (priority) updates.priority = priority;
        if (assigned_to) updates.assigned_to = assigned_to;
        const { data: ticket, error } = await supabase.from("tickets").update(updates).eq("id", ticket_id).eq("tenant_id", tenant_id).select().single();
        if (error) throw error;
        return respond({ success: true, ticket });
      }

      case "close_ticket": {
        const { ticket_id } = data;
        if (!ticket_id) throw new Error("ticket_id obrigatório");
        const { data: ticket, error } = await supabase.from("tickets").update({ status: "closed", closed_at: new Date().toISOString() }).eq("id", ticket_id).eq("tenant_id", tenant_id).select().single();
        if (error) throw error;
        return respond({ success: true, ticket });
      }

      case "assign_ticket": {
        const { ticket_id, agent_id } = data;
        if (!ticket_id || !agent_id) throw new Error("ticket_id e agent_id obrigatórios");
        const { data: ticket, error } = await supabase.from("tickets").update({ assigned_to: agent_id }).eq("id", ticket_id).eq("tenant_id", tenant_id).select().single();
        if (error) throw error;
        return respond({ success: true, ticket });
      }

      case "get_ticket": {
        const { ticket_id } = data;
        if (!ticket_id) throw new Error("ticket_id obrigatório");
        const { data: ticket, error } = await supabase.from("tickets").select("*, contact:contacts(*), messages(*)").eq("id", ticket_id).eq("tenant_id", tenant_id).single();
        if (error) throw error;
        return respond({ success: true, ticket });
      }

      case "get_tickets": {
        const { status, limit = 50, offset = 0 } = data || {};
        let query = supabase.from("tickets").select("*, contact:contacts(id, name, phone, email)").eq("tenant_id", tenant_id).order("created_at", { ascending: false }).range(offset, offset + limit - 1);
        if (status) query = query.eq("status", status);
        const { data: tickets, error, count } = await query;
        if (error) throw error;
        return respond({ success: true, tickets, count });
      }

      case "get_ticket_messages": {
        const { ticket_id, limit = 100 } = data;
        if (!ticket_id) throw new Error("ticket_id obrigatório");
        const { data: messages, error } = await supabase.from("messages").select("*").eq("ticket_id", ticket_id).order("created_at", { ascending: true }).limit(limit);
        if (error) throw error;
        return respond({ success: true, messages });
      }

      case "transfer_to_queue": {
        const { ticket_id, queue_id } = data;
        if (!ticket_id || !queue_id) throw new Error("ticket_id e queue_id obrigatórios");
        try {
          await supabase.rpc("route_ticket_transaction", { p_ticket_id: ticket_id, p_queue_id: queue_id });
        } catch {
          await supabase.from("tickets").update({ queue_id, updated_at: new Date().toISOString() }).eq("id", ticket_id).eq("tenant_id", tenant_id);
        }
        return respond({ success: true, message: "Ticket transferido para fila" });
      }

      // ============ MESSAGES ============
      case "send_message": {
        const { ticket_id, content, sender_id, media_url, media_type } = data;
        if (!ticket_id || !content) throw new Error("ticket_id e content obrigatórios");
        const { data: message, error } = await supabase.from("messages").insert({ ticket_id, content, sender_id, is_from_contact: false, media_url, media_type }).select().single();
        if (error) throw error;
        await supabase.from("tickets").update({ last_message: content }).eq("id", ticket_id);
        return respond({ success: true, message });
      }

      // ============ CONTACTS ============
      case "create_contact": {
        const { name, phone, email, tags, metadata } = data;
        if (!name) throw new Error("name obrigatório");
        const { data: contact, error } = await supabase.from("contacts").insert({ tenant_id, name, phone, email, tags: tags || [], metadata: metadata || {} }).select().single();
        if (error) throw error;
        return respond({ success: true, contact });
      }

      case "update_contact": {
        const { contact_id, name, phone, email, tags, metadata } = data;
        if (!contact_id) throw new Error("contact_id obrigatório");
        const updates: any = {};
        if (name !== undefined) updates.name = name;
        if (phone !== undefined) updates.phone = phone;
        if (email !== undefined) updates.email = email;
        if (tags !== undefined) updates.tags = tags;
        if (metadata !== undefined) updates.metadata = metadata;
        const { data: contact, error } = await supabase.from("contacts").update(updates).eq("id", contact_id).eq("tenant_id", tenant_id).select().single();
        if (error) throw error;
        return respond({ success: true, contact });
      }

      case "get_contact": {
        const { contact_id, phone, email } = data;
        let query = supabase.from("contacts").select("*").eq("tenant_id", tenant_id);
        if (contact_id) query = query.eq("id", contact_id);
        else if (phone) query = query.eq("phone", phone);
        else if (email) query = query.eq("email", email);
        else throw new Error("contact_id, phone ou email obrigatório");
        const { data: contact, error } = await query.maybeSingle();
        if (error) throw error;
        return respond({ success: true, contact });
      }

      case "get_contacts": {
        const { limit = 100, offset = 0, search } = data || {};
        let query = supabase.from("contacts").select("*", { count: "exact" }).eq("tenant_id", tenant_id).order("name").range(offset, offset + limit - 1);
        if (search) query = query.or(`name.ilike.%${search}%,phone.ilike.%${search}%,email.ilike.%${search}%`);
        const { data: contacts, error, count } = await query;
        if (error) throw error;
        return respond({ success: true, contacts, count });
      }

      // ============ TAGS ============
      case "add_tags": {
        const { contact_id, tags } = data;
        if (!contact_id || !tags || !Array.isArray(tags)) throw new Error("contact_id e tags (array) obrigatórios");
        const { data: contact } = await supabase.from("contacts").select("tags").eq("id", contact_id).eq("tenant_id", tenant_id).single();
        const existingTags = contact?.tags || [];
        const mergedTags = Array.from(new Set([...existingTags, ...tags]));
        const { error } = await supabase.from("contacts").update({ tags: mergedTags }).eq("id", contact_id).eq("tenant_id", tenant_id);
        if (error) throw error;
        return respond({ success: true, tags: mergedTags });
      }

      case "remove_tags": {
        const { contact_id, tags } = data;
        if (!contact_id || !tags || !Array.isArray(tags)) throw new Error("contact_id e tags (array) obrigatórios");
        const { data: contact } = await supabase.from("contacts").select("tags").eq("id", contact_id).eq("tenant_id", tenant_id).single();
        const existingTags = contact?.tags || [];
        const filteredTags = existingTags.filter((t: string) => !tags.includes(t));
        const { error } = await supabase.from("contacts").update({ tags: filteredTags }).eq("id", contact_id).eq("tenant_id", tenant_id);
        if (error) throw error;
        return respond({ success: true, tags: filteredTags });
      }

      // ============ INVOICES ============
      case "create_invoice": {
        const { amount, currency, due_date, description, subscription_id } = data;
        if (!amount) throw new Error("amount obrigatório");
        const { data: invoice, error } = await supabase.from("invoices").insert({
          tenant_id, amount, currency: currency || "BRL", due_date: due_date || new Date(Date.now() + 30 * 86400000).toISOString(),
          description: description || "Fatura N8N", status: "pending", subscription_id: subscription_id || null,
        }).select().single();
        if (error) throw error;
        return respond({ success: true, invoice });
      }

      case "list_invoices": {
        const { status, limit = 50 } = data || {};
        let query = supabase.from("invoices").select("*").eq("tenant_id", tenant_id).order("created_at", { ascending: false }).limit(limit);
        if (status) query = query.eq("status", status);
        const { data: invoices, error } = await query;
        if (error) throw error;
        return respond({ success: true, invoices });
      }

      // ============ AGENTS & QUEUES ============
      case "get_agents": {
        const { data: profiles, error } = await supabase.from("profiles").select("id, full_name, avatar_url, current_ticket_count, max_concurrent_tickets").eq("tenant_id", tenant_id);
        if (error) throw error;
        return respond({ success: true, agents: profiles });
      }

      case "get_queues": {
        const { data: queues, error } = await supabase.from("queues").select("*").eq("tenant_id", tenant_id);
        if (error) throw error;
        return respond({ success: true, queues });
      }

      // ============ TEST ============
      case "webhook_test":
        return respond({ success: true, message: "N8N conectado com sucesso!", timestamp: new Date().toISOString(), tenant_id });

      default:
        throw new Error(`Evento desconhecido: ${event}. Eventos suportados: create_ticket, update_ticket, close_ticket, assign_ticket, get_ticket, get_tickets, get_ticket_messages, transfer_to_queue, send_message, create_contact, update_contact, get_contact, get_contacts, add_tags, remove_tags, create_invoice, list_invoices, get_agents, get_queues, webhook_test`);
    }
  } catch (error) {
    console.error("Erro N8N:", error);
    const errorMessage = error instanceof Error ? error.message : "Erro desconhecido";
    return new Response(JSON.stringify({ error: errorMessage }), {
      status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
