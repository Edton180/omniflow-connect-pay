import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.74.0";
import { AI_PROVIDERS, AIProvider, callAI, DEFAULT_MODELS, parseModelId } from "../_shared/ai-providers.ts";

/**
 * Testa a conexão com um provedor de IA.
 *  - { provider, api_key }  testa a chave informada (tela Provedores de IA);
 *  - { model }              testa o modelo com a chave já cadastrada pela empresa do usuário.
 */

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const { provider, api_key, model, message } = await req.json();
    const prompt = message || "Olá, este é um teste de conectividade. Responda apenas: OK.";

    let useProvider: AIProvider | null = null;
    let useModel: string | null = null;
    let apiKey: string | null = null;

    if (provider && api_key) {
      if (!(AI_PROVIDERS as readonly string[]).includes(provider)) {
        return json({ success: false, message: "Provedor não suportado" }, 400);
      }
      useProvider = provider as AIProvider;
      useModel = parseModelId(model).model;
      apiKey = api_key;
    } else if (model) {
      const parsed = parseModelId(model);
      if (!parsed.provider) return json({ success: false, message: "Modelo inválido" }, 400);
      useProvider = parsed.provider;
      useModel = parsed.model;

      const authHeader = req.headers.get("Authorization") ?? "";
      const supabase = createClient(
        Deno.env.get("SUPABASE_URL") ?? "",
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      );
      const { data: { user } } = await supabase.auth.getUser(authHeader.replace("Bearer ", ""));
      if (!user) return json({ success: false, message: "Não autenticado" }, 401);

      const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", user.id).maybeSingle();
      if (!profile?.tenant_id) {
        return json({ success: false, message: "Usuário sem empresa vinculada para buscar a chave de API" }, 400);
      }
      const { data: cfg } = await supabase
        .from("ai_configs")
        .select("api_key_encrypted")
        .eq("tenant_id", profile.tenant_id)
        .eq("provider", useProvider)
        .eq("is_active", true)
        .maybeSingle();
      if (!cfg?.api_key_encrypted) {
        return json({ success: false, message: `Cadastre a chave de API de ${useProvider} em Chatbot › Provedores de IA` }, 400);
      }
      apiKey = cfg.api_key_encrypted;
    } else {
      return json({ success: false, message: "Informe o provedor e a chave, ou o modelo" }, 400);
    }

    const started = Date.now();
    const reply = await callAI(useProvider, apiKey!, useModel, "Você é um assistente de teste.", prompt, {
      maxTokens: 50,
      timeoutMs: 20000,
    });
    const responseTime = Date.now() - started;

    return json({
      success: true,
      message: `Conexão com ${useProvider} estabelecida com sucesso!`,
      provider: useProvider,
      model: useModel || DEFAULT_MODELS[useProvider],
      response: reply.slice(0, 200),
      responseTime,
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Erro ao testar conexão";
    console.error("Erro ao testar provedor de IA:", msg);
    return json({ success: false, message: msg }, 200);
  }
});
