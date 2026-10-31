import { serve } from "https://deno.land/std@0.208.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.74.0";
import { buildAttemptChain, callWithFallback, DEFAULT_MODELS } from "../_shared/ai-providers.ts";

/**
 * AI Chatbot - OmniFlow
 * Multi-provider intelligent chatbot with knowledge base, channel-specific models,
 * reasoning support, and automatic fallback chain.
 */

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

interface ChatbotIntent {
  id: string;
  name: string;
  examples: string[];
  response: string | null;
  action: string;
  confidence_threshold: number;
}

// ─── Knowledge Base ─────────────────────────────────────

async function getKnowledgeBase(supabaseAdmin: any, tenantId: string): Promise<string> {
  const { data: knowledge } = await supabaseAdmin
    .from("ai_knowledge_base")
    .select("title, question, answer, content, type, category, tags")
    .eq("tenant_id", tenantId)
    .eq("is_active", true)
    .order("priority", { ascending: false })
    .limit(20);

  if (!knowledge || knowledge.length === 0) return "";

  const formatted = knowledge.map((item: any) => {
    if (item.type === "faq") return `[FAQ${item.category ? ` - ${item.category}` : ""}] Q: ${item.question}\nA: ${item.answer}`;
    if (item.type === "document") return `[DOC${item.category ? ` - ${item.category}` : ""}] ${item.title || "Documento"}: ${item.content || ""}`;
    return `[INFO] ${item.title || ""}: ${item.content || ""}`;
  }).join("\n\n---\n\n");

  return `\n\n=== BASE DE CONHECIMENTO ===\nUse as informações abaixo para responder:\n\n${formatted}\n\n=== FIM DA BASE ===`;
}

// ─── Global AI Config ───────────────────────────────────

async function getGlobalAIConfig(supabaseAdmin: any): Promise<any> {
  const { data } = await supabaseAdmin
    .from("system_secrets")
    .select("secret_value")
    .eq("secret_name", "global_ai_config")
    .maybeSingle();

  if (data?.secret_value) {
    try { return JSON.parse(data.secret_value); } catch { return null; }
  }
  return null;
}

// ─── Main Handler ───────────────────────────────────────

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const { message, tenantId, contactId, ticketId, channel } = await req.json();
    console.log("🤖 AI Chatbot processing:", { message: message?.substring(0, 50), tenantId, channel });

    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    );

    // Check AI session for ticket
    if (ticketId) {
      const { data: aiSession } = await supabaseAdmin
        .from("ticket_ai_sessions")
        .select("is_ai_active")
        .eq("ticket_id", ticketId)
        .maybeSingle();

      if (aiSession && !aiSession.is_ai_active) {
        return new Response(JSON.stringify({
          shouldRespond: false, response: null, transferToAgent: false,
          intent: null, confidence: 0, reason: "human_takeover"
        }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
    }

    // Get chatbot settings
    const { data: settings } = await supabaseAdmin
      .from("chatbot_settings")
      .select("*")
      .eq("tenant_id", tenantId)
      .maybeSingle();

    if (!settings?.is_active) {
      return new Response(JSON.stringify({
        shouldRespond: false, response: null, transferToAgent: true, intent: null, confidence: 0
      }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    // Check channel enabled
    const enabledChannels = settings.enabled_channels || [];
    if (channel && !enabledChannels.includes(channel)) {
      return new Response(JSON.stringify({
        shouldRespond: false, response: null, transferToAgent: true, intent: null, confidence: 0
      }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    // Load global AI config, intents, and tenant AI configs in parallel
    const [globalConfig, intentsRes, aiConfigsRes] = await Promise.all([
      getGlobalAIConfig(supabaseAdmin),
      supabaseAdmin.from("chatbot_intents").select("*").eq("tenant_id", tenantId).eq("is_active", true),
      supabaseAdmin.from("ai_configs").select("*").eq("tenant_id", tenantId).eq("is_active", true),
    ]);

    const intents = intentsRes.data || [];
    const aiConfigs = aiConfigsRes.data || [];

    if (intents.length === 0) {
      return new Response(JSON.stringify({
        shouldRespond: true, response: settings.welcome_message,
        transferToAgent: true, intent: null, confidence: 0
      }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    // Determine model based on channel mapping or default
    const channelModelMapping = globalConfig?.channelModelMapping || {};
    const selectedModel = channelModelMapping[channel] || globalConfig?.defaultModel || settings.default_model || `ext:openai/${DEFAULT_MODELS.openai}`;
    const aiProvider = settings.ai_provider && settings.ai_provider !== "lovable" ? settings.ai_provider : null;
    const personality = globalConfig?.globalPersonality || settings.personality_prompt || "";
    const maxTokens = globalConfig?.maxTokens || settings.max_tokens || 1000;
    const temperature = globalConfig?.temperature || settings.temperature || 0.7;

    // Build knowledge base
    const knowledgeBase = await getKnowledgeBase(supabaseAdmin, tenantId);

    const intentContext = intents.map((i: ChatbotIntent) => ({
      name: i.name,
      examples: i.examples || [],
      description: i.response ? i.response.substring(0, 100) : ""
    }));

    const systemPrompt = `${personality}

Você é um assistente virtual inteligente para atendimento ao cliente.
Sua tarefa é:
1. Analisar a mensagem do usuário
2. Classificar em uma das intenções disponíveis
3. Se possível, responder diretamente usando a base de conhecimento

${knowledgeBase}

Intenções disponíveis:
${JSON.stringify(intentContext, null, 2)}

Responda SEMPRE com um JSON válido no formato:
{
  "intent": "nome_da_intencao_ou_null",
  "confidence": 0.0 a 1.0,
  "direct_answer": "resposta_direta_se_possivel_ou_null"
}

Se a base de conhecimento contiver a resposta, inclua em "direct_answer".
Se não conseguir classificar, use "intent": null e "confidence": 0.`;

    const userMessage = `Classifique esta mensagem: "${message}"`;

    console.log("🔄 Calling AI:", { provider: aiProvider, model: selectedModel, channel });

    // ─── Chamada à IA com cadeia de reserva ──────────────
    let aiContent = "";
    const chain = buildAttemptChain(
      aiConfigs,
      selectedModel,
      aiProvider,
      globalConfig?.fallbackEnabled === false ? null : globalConfig?.fallbackModel,
    );

    try {
      const result = await callWithFallback(chain, systemPrompt, userMessage, { maxTokens, temperature });
      aiContent = result.text;
      console.log("✅ IA respondeu:", { provider: result.provider, model: result.model });
    } catch (aiError: any) {
      console.error("❌ IA indisponível:", aiError.message);
      return new Response(JSON.stringify({
        shouldRespond: true, response: settings.fallback_message,
        transferToAgent: true, intent: null, confidence: 0, error: "AI unavailable"
      }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    // Parse AI response
    let classification = { intent: null as string | null, confidence: 0, direct_answer: null as string | null };
    try {
      const jsonMatch = aiContent.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        classification = {
          intent: parsed.intent || null,
          confidence: parsed.confidence || 0,
          direct_answer: parsed.direct_answer || null
        };
      }
    } catch (e) {
      console.error("❌ Parse error:", e);
    }

    console.log("🎯 Classification:", classification);

    // Direct knowledge base answer
    if (classification.direct_answer && classification.confidence >= 0.7) {
      return new Response(JSON.stringify({
        shouldRespond: true, response: classification.direct_answer,
        transferToAgent: false, intent: classification.intent || "knowledge_base",
        confidence: classification.confidence, source: "knowledge_base", model: selectedModel
      }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    // Intent match
    if (classification.intent && classification.confidence >= settings.default_confidence_threshold) {
      const matchedIntent = intents.find((i: ChatbotIntent) => i.name === classification.intent);
      if (matchedIntent) {
        const shouldTransfer = matchedIntent.action === "transfer";
        return new Response(JSON.stringify({
          shouldRespond: true,
          response: shouldTransfer ? settings.transfer_message : matchedIntent.response,
          transferToAgent: shouldTransfer, intent: matchedIntent.name,
          confidence: classification.confidence, source: "intent_match", model: selectedModel
        }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
    }

    // Low confidence fallback
    return new Response(JSON.stringify({
      shouldRespond: true, response: settings.fallback_message,
      transferToAgent: true, intent: classification.intent,
      confidence: classification.confidence, model: selectedModel
    }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });

  } catch (error) {
    console.error("❌ AI Chatbot error:", error);
    return new Response(JSON.stringify({
      error: error instanceof Error ? error.message : "Unknown error",
      shouldRespond: false, transferToAgent: true
    }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
