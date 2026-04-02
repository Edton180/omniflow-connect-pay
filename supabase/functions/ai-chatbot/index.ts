import { serve } from "https://deno.land/std@0.208.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.74.0";

/**
 * AI Chatbot - OmniFlow v9.7.0
 * Multi-provider intelligent chatbot with knowledge base, channel-specific models,
 * reasoning support, and automatic fallback chain.
 */

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const fetchWithTimeout = async (url: string, options: RequestInit, timeoutMs = 30000): Promise<Response> => {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    clearTimeout(timeoutId);
    return response;
  } catch (error: any) {
    clearTimeout(timeoutId);
    if (error.name === 'AbortError') throw new Error(`AI request timeout after ${timeoutMs}ms`);
    throw error;
  }
};

interface ChatbotIntent {
  id: string;
  name: string;
  examples: string[];
  response: string | null;
  action: string;
  confidence_threshold: number;
}

interface AIConfig {
  provider: string;
  api_key_encrypted: string;
  is_active: boolean;
}

// ─── Provider Callers ───────────────────────────────────

async function callLovableAI(apiKey: string, systemPrompt: string, userMessage: string, model = "google/gemini-3-flash-preview", options: { reasoning?: { effort: string } } = {}): Promise<string> {
  const body: any = {
    model,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userMessage }
    ],
  };
  if (options.reasoning) body.reasoning = options.reasoning;

  const response = await fetchWithTimeout(
    "https://ai.gateway.lovable.dev/v1/chat/completions",
    {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    },
    30000
  );

  if (!response.ok) {
    if (response.status === 429) throw new Error("Rate limit exceeded");
    if (response.status === 402) throw new Error("Payment required - add credits");
    const text = await response.text();
    throw new Error(`Lovable AI error [${response.status}]: ${text}`);
  }

  const data = await response.json();
  return data.choices?.[0]?.message?.content || "";
}

async function callOpenAI(apiKey: string, systemPrompt: string, userMessage: string, model = "gpt-4o"): Promise<string> {
  const response = await fetchWithTimeout(
    "https://api.openai.com/v1/chat/completions",
    {
      method: "POST",
      headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages: [{ role: "system", content: systemPrompt }, { role: "user", content: userMessage }],
        max_tokens: 500,
        temperature: 0.7,
      }),
    },
    30000
  );
  if (!response.ok) {
    const t = await response.text();
    throw new Error(`OpenAI error [${response.status}]: ${t}`);
  }
  const data = await response.json();
  return data.choices?.[0]?.message?.content || "";
}

async function callGemini(apiKey: string, systemPrompt: string, userMessage: string): Promise<string> {
  const response = await fetchWithTimeout(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: `${systemPrompt}\n\nMensagem do usuário: ${userMessage}` }] }]
      }),
    },
    30000
  );
  if (!response.ok) throw new Error(`Gemini error: ${response.status}`);
  const data = await response.json();
  return data.candidates?.[0]?.content?.parts?.[0]?.text || "";
}

async function callGrok(apiKey: string, systemPrompt: string, userMessage: string, model = "grok-3"): Promise<string> {
  const response = await fetchWithTimeout(
    "https://api.x.ai/v1/chat/completions",
    {
      method: "POST",
      headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages: [{ role: "system", content: systemPrompt }, { role: "user", content: userMessage }],
        max_tokens: 500,
      }),
    },
    30000
  );
  if (!response.ok) throw new Error(`Grok error: ${response.status}`);
  const data = await response.json();
  return data.choices?.[0]?.message?.content || "";
}

async function callAnthropic(apiKey: string, systemPrompt: string, userMessage: string, model = "claude-3-5-sonnet-latest"): Promise<string> {
  const response = await fetchWithTimeout(
    "https://api.anthropic.com/v1/messages",
    {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        system: systemPrompt,
        messages: [{ role: "user", content: userMessage }],
        max_tokens: 500,
      }),
    },
    30000
  );
  if (!response.ok) throw new Error(`Anthropic error: ${response.status}`);
  const data = await response.json();
  return data.content?.[0]?.text || "";
}

async function callDeepSeek(apiKey: string, systemPrompt: string, userMessage: string, model = "deepseek-chat"): Promise<string> {
  const response = await fetchWithTimeout(
    "https://api.deepseek.com/v1/chat/completions",
    {
      method: "POST",
      headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages: [{ role: "system", content: systemPrompt }, { role: "user", content: userMessage }],
        max_tokens: 500,
      }),
    },
    30000
  );
  if (!response.ok) throw new Error(`DeepSeek error: ${response.status}`);
  const data = await response.json();
  return data.choices?.[0]?.message?.content || "";
}

async function callMistral(apiKey: string, systemPrompt: string, userMessage: string, model = "mistral-large-latest"): Promise<string> {
  const response = await fetchWithTimeout(
    "https://api.mistral.ai/v1/chat/completions",
    {
      method: "POST",
      headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages: [{ role: "system", content: systemPrompt }, { role: "user", content: userMessage }],
        max_tokens: 500,
      }),
    },
    30000
  );
  if (!response.ok) throw new Error(`Mistral error: ${response.status}`);
  const data = await response.json();
  return data.choices?.[0]?.message?.content || "";
}

async function callCohere(apiKey: string, systemPrompt: string, userMessage: string, model = "command-r-plus"): Promise<string> {
  const response = await fetchWithTimeout(
    "https://api.cohere.com/v2/chat",
    {
      method: "POST",
      headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userMessage }
        ],
      }),
    },
    30000
  );
  if (!response.ok) throw new Error(`Cohere error: ${response.status}`);
  const data = await response.json();
  return data.message?.content?.[0]?.text || "";
}

async function callGroq(apiKey: string, systemPrompt: string, userMessage: string, model = "llama-3.3-70b-versatile"): Promise<string> {
  const response = await fetchWithTimeout(
    "https://api.groq.com/openai/v1/chat/completions",
    {
      method: "POST",
      headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages: [{ role: "system", content: systemPrompt }, { role: "user", content: userMessage }],
        max_tokens: 500,
      }),
    },
    30000
  );
  if (!response.ok) throw new Error(`Groq error: ${response.status}`);
  const data = await response.json();
  return data.choices?.[0]?.message?.content || "";
}

// Helper to strip ext: prefix and provider prefix from model ID
function sanitizeModelId(modelId: string): string {
  let clean = modelId.replace(/^ext:/, "");
  // Remove provider prefix like "openai/", "anthropic/", etc.
  const slashIdx = clean.indexOf("/");
  if (slashIdx > -1) clean = clean.substring(slashIdx + 1);
  return clean;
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
    const selectedModel = channelModelMapping[channel] || globalConfig?.defaultModel || settings.default_model || "google/gemini-3-flash-preview";
    const aiProvider = settings.ai_provider || "lovable";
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

    // ─── AI Call with Fallback Chain ────────────────────
    let aiContent = "";
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");

    const callAI = async (): Promise<string> => {
      // Try tenant-configured provider first
      if (aiProvider !== "lovable") {
        const activeConfig = aiConfigs.find((c: AIConfig) => c.provider === aiProvider && c.is_active);
        if (activeConfig) {
          const cleanModel = sanitizeModelId(selectedModel);
          if (aiProvider === "openai") return await callOpenAI(activeConfig.api_key_encrypted, systemPrompt, userMessage, cleanModel);
          if (aiProvider === "xai") return await callGrok(activeConfig.api_key_encrypted, systemPrompt, userMessage, cleanModel);
          if (aiProvider === "google") return await callGemini(activeConfig.api_key_encrypted, systemPrompt, userMessage);
          if (aiProvider === "anthropic") return await callAnthropic(activeConfig.api_key_encrypted, systemPrompt, userMessage, cleanModel);
          if (aiProvider === "deepseek") return await callDeepSeek(activeConfig.api_key_encrypted, systemPrompt, userMessage, cleanModel);
          if (aiProvider === "mistral") return await callMistral(activeConfig.api_key_encrypted, systemPrompt, userMessage, cleanModel);
          if (aiProvider === "cohere") return await callCohere(activeConfig.api_key_encrypted, systemPrompt, userMessage, cleanModel);
          if (aiProvider === "groq") return await callGroq(activeConfig.api_key_encrypted, systemPrompt, userMessage, cleanModel);
        }
      }

      // Use Lovable AI (primary or fallback)
      if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY not configured");

      const reasoningOpts = globalConfig?.reasoningEnabled
        ? { reasoning: { effort: globalConfig.reasoningEffort || "medium" } }
        : {};

      return await callLovableAI(LOVABLE_API_KEY, systemPrompt, userMessage, selectedModel, reasoningOpts);
    };

    try {
      aiContent = await callAI();
    } catch (primaryError: any) {
      console.error("❌ Primary AI failed:", primaryError.message);

      // Fallback chain
      if (LOVABLE_API_KEY && aiProvider !== "lovable") {
        try {
          const fallbackModel = globalConfig?.fallbackModel || "google/gemini-2.5-flash";
          console.log("🔄 Fallback to Lovable AI:", fallbackModel);
          aiContent = await callLovableAI(LOVABLE_API_KEY, systemPrompt, userMessage, fallbackModel);
        } catch (fallbackError) {
          console.error("❌ Fallback also failed:", fallbackError);
          return new Response(JSON.stringify({
            shouldRespond: true, response: settings.fallback_message,
            transferToAgent: true, intent: null, confidence: 0, error: "AI unavailable"
          }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
        }
      } else {
        return new Response(JSON.stringify({
          shouldRespond: true, response: settings.fallback_message,
          transferToAgent: true, intent: null, confidence: 0
        }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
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
