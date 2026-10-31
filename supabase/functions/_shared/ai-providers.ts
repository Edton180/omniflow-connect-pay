/**
 * Chamada direta aos provedores de IA, cada um com a chave de API cadastrada
 * pela empresa em Chatbot › Provedores de IA (tabela ai_configs).
 */

export const AI_PROVIDERS = ["openai", "google", "anthropic", "xai", "deepseek", "mistral", "cohere", "groq"] as const;
export type AIProvider = typeof AI_PROVIDERS[number];

export const DEFAULT_MODELS: Record<AIProvider, string> = {
  openai: "gpt-4.1-mini",
  google: "gemini-2.5-flash",
  anthropic: "claude-sonnet-5-5",
  xai: "grok-3-mini",
  deepseek: "deepseek-chat",
  mistral: "mistral-small-latest",
  cohere: "command-r",
  groq: "llama-3.3-70b-versatile",
};

const OPENAI_COMPATIBLE: Partial<Record<AIProvider, string>> = {
  openai: "https://api.openai.com/v1/chat/completions",
  xai: "https://api.x.ai/v1/chat/completions",
  deepseek: "https://api.deepseek.com/v1/chat/completions",
  mistral: "https://api.mistral.ai/v1/chat/completions",
  groq: "https://api.groq.com/openai/v1/chat/completions",
};

export interface AICallOptions {
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
}

export interface AIConfigRow {
  provider: string;
  api_key_encrypted: string;
  is_active: boolean;
}

/** "ext:openai/gpt-4.1-mini" → { provider: "openai", model: "gpt-4.1-mini" } */
export function parseModelId(modelId?: string | null): { provider: AIProvider | null; model: string | null } {
  if (!modelId) return { provider: null, model: null };
  const clean = modelId.replace(/^ext:/, "");
  const slash = clean.indexOf("/");
  if (slash === -1) return { provider: null, model: clean };
  const provider = clean.substring(0, slash) as AIProvider;
  return {
    provider: (AI_PROVIDERS as readonly string[]).includes(provider) ? provider : null,
    model: clean.substring(slash + 1),
  };
}

async function fetchWithTimeout(url: string, options: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (error) {
    if ((error as Error).name === "AbortError") throw new Error(`Tempo esgotado após ${timeoutMs} ms`);
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function readError(provider: string, response: Response): Promise<Error> {
  const text = await response.text().catch(() => "");
  let detail = text;
  try {
    const json = JSON.parse(text);
    detail = json?.error?.message || json?.message || text;
  } catch { /* resposta não é JSON */ }
  return new Error(`${provider} [${response.status}]: ${String(detail).slice(0, 300)}`);
}

/** Envia o prompt ao provedor e devolve o texto da resposta. */
export async function callAI(
  provider: AIProvider,
  apiKey: string,
  model: string | null,
  systemPrompt: string,
  userMessage: string,
  options: AICallOptions = {},
): Promise<string> {
  const maxTokens = options.maxTokens ?? 1000;
  const temperature = options.temperature ?? 0.7;
  const timeoutMs = options.timeoutMs ?? 30000;
  const useModel = model || DEFAULT_MODELS[provider];

  const compatibleUrl = OPENAI_COMPATIBLE[provider];
  if (compatibleUrl) {
    const response = await fetchWithTimeout(compatibleUrl, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: useModel,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userMessage },
        ],
        max_tokens: maxTokens,
        temperature,
      }),
    }, timeoutMs);
    if (!response.ok) throw await readError(provider, response);
    const data = await response.json();
    return data.choices?.[0]?.message?.content || "";
  }

  if (provider === "google") {
    const response = await fetchWithTimeout(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(useModel)}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: userMessage }] }],
          generationConfig: { maxOutputTokens: maxTokens, temperature },
        }),
      },
      timeoutMs,
    );
    if (!response.ok) throw await readError(provider, response);
    const data = await response.json();
    return data.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || "").join("") || "";
  }

  if (provider === "anthropic") {
    const response = await fetchWithTimeout("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: useModel,
        system: systemPrompt,
        messages: [{ role: "user", content: userMessage }],
        max_tokens: maxTokens,
      }),
    }, timeoutMs);
    if (!response.ok) throw await readError(provider, response);
    const data = await response.json();
    return (data.content || [])
      .filter((b: { type: string }) => b.type === "text")
      .map((b: { text: string }) => b.text)
      .join("");
  }

  if (provider === "cohere") {
    const response = await fetchWithTimeout("https://api.cohere.com/v2/chat", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: useModel,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userMessage },
        ],
        max_tokens: maxTokens,
        temperature,
      }),
    }, timeoutMs);
    if (!response.ok) throw await readError(provider, response);
    const data = await response.json();
    return data.message?.content?.[0]?.text || "";
  }

  throw new Error(`Provedor de IA não suportado: ${provider}`);
}

/**
 * Monta a ordem de tentativa: primeiro o provedor do modelo escolhido (ou o
 * provedor preferido da empresa), depois o modelo de reserva e, por fim, os
 * demais provedores com chave ativa.
 */
export function buildAttemptChain(
  configs: AIConfigRow[],
  preferredModel?: string | null,
  preferredProvider?: string | null,
  fallbackModel?: string | null,
): Array<{ provider: AIProvider; apiKey: string; model: string | null }> {
  const active = configs.filter((c) => c.is_active && c.api_key_encrypted && (AI_PROVIDERS as readonly string[]).includes(c.provider));
  const keyFor = (p: string) => active.find((c) => c.provider === p)?.api_key_encrypted;
  const chain: Array<{ provider: AIProvider; apiKey: string; model: string | null }> = [];
  const add = (provider: AIProvider | null, model: string | null) => {
    if (!provider) return;
    const apiKey = keyFor(provider);
    if (!apiKey || chain.some((c) => c.provider === provider && c.model === model)) return;
    chain.push({ provider, apiKey, model });
  };

  const preferred = parseModelId(preferredModel);
  add(preferred.provider, preferred.model);
  if (preferredProvider && (AI_PROVIDERS as readonly string[]).includes(preferredProvider)) {
    add(preferredProvider as AIProvider, preferred.provider === preferredProvider ? preferred.model : null);
  }
  const fallback = parseModelId(fallbackModel);
  add(fallback.provider, fallback.model);
  for (const c of active) add(c.provider as AIProvider, null);
  return chain;
}

/** Tenta cada provedor da cadeia até um responder. */
export async function callWithFallback(
  chain: Array<{ provider: AIProvider; apiKey: string; model: string | null }>,
  systemPrompt: string,
  userMessage: string,
  options: AICallOptions = {},
): Promise<{ text: string; provider: AIProvider; model: string }> {
  if (chain.length === 0) {
    throw new Error("Nenhum provedor de IA configurado. Cadastre uma chave em Chatbot › Provedores de IA.");
  }
  const errors: string[] = [];
  for (const attempt of chain) {
    try {
      const text = await callAI(attempt.provider, attempt.apiKey, attempt.model, systemPrompt, userMessage, options);
      return { text, provider: attempt.provider, model: attempt.model || DEFAULT_MODELS[attempt.provider] };
    } catch (error) {
      errors.push((error as Error).message);
      console.error(`IA ${attempt.provider} falhou:`, (error as Error).message);
    }
  }
  throw new Error(errors.join(" | "));
}
