// Catálogo de modelos. Cada modelo usa a chave de API do próprio provedor,
// cadastrada pelo administrador em Inteligência Artificial › Provedores.
export const externalProviderModels = [
  // OpenAI (GPT-4.1 e GPT-4o saem da API em 14/01/2027)
  { id: "ext:openai/gpt-6-luna", name: "GPT-6 Luna", provider: "OpenAI", providerKey: "openai", description: "Rápido e econômico, ótimo para atendimento", tier: "fast", type: "text", recommended: true },
  { id: "ext:openai/gpt-6.2-sol", name: "GPT-6.2 Sol", provider: "OpenAI", providerKey: "openai", description: "Equilíbrio entre qualidade e custo", tier: "standard", type: "text" },
  { id: "ext:openai/gpt-6.2-astra", name: "GPT-6.2 Astra", provider: "OpenAI", providerKey: "openai", description: "Máxima qualidade de raciocínio", tier: "premium", type: "text" },
  { id: "ext:openai/gpt-4.1-mini", name: "GPT-4.1 Mini (sai em 14/01/2027)", provider: "OpenAI", providerKey: "openai", description: "Antigo: troque pelo GPT-6 Luna", tier: "fast", type: "text" },
  { id: "ext:openai/gpt-4o-mini", name: "GPT-4o Mini (sai em 14/01/2027)", provider: "OpenAI", providerKey: "openai", description: "Antigo: troque pelo GPT-6 Luna", tier: "fast", type: "text" },
  // Google Gemini
  { id: "ext:google/gemini-3.5-flash", name: "Gemini 3.5 Flash", provider: "Google", providerKey: "google", description: "Equilíbrio entre custo, velocidade e qualidade", tier: "standard", type: "text" },
  { id: "ext:google/gemini-3.1-flash-lite", name: "Gemini 3.1 Flash-Lite", provider: "Google", providerKey: "google", description: "O mais barato do Gemini, para alto volume", tier: "fast", type: "text" },
  { id: "ext:google/gemini-3.1-pro-preview", name: "Gemini 3.1 Pro (prévia)", provider: "Google", providerKey: "google", description: "Raciocínio avançado e contexto longo", tier: "premium", type: "text" },
  // Anthropic Claude
  { id: "ext:anthropic/claude-haiku-5-5", name: "Claude Haiku 5.5", provider: "Anthropic", providerKey: "anthropic", description: "Rápido e econômico", tier: "fast", type: "text" },
  { id: "ext:anthropic/claude-sonnet-5-5", name: "Claude Sonnet 5.5", provider: "Anthropic", providerKey: "anthropic", description: "Equilíbrio entre qualidade e custo", tier: "standard", type: "text" },
  { id: "ext:anthropic/claude-opus-5-5", name: "Claude Opus 5.5", provider: "Anthropic", providerKey: "anthropic", description: "Máxima qualidade de raciocínio", tier: "premium", type: "text" },
  // xAI Grok
  { id: "ext:xai/grok-3", name: "Grok 3", provider: "xAI", providerKey: "xai", description: "Modelo principal da xAI", tier: "premium", type: "text" },
  { id: "ext:xai/grok-3-mini", name: "Grok 3 Mini", provider: "xAI", providerKey: "xai", description: "Versão compacta do Grok 3", tier: "standard", type: "text" },
  // DeepSeek
  { id: "ext:deepseek/deepseek-chat", name: "DeepSeek Chat", provider: "DeepSeek", providerKey: "deepseek", description: "Conversação com ótimo custo-benefício", tier: "fast", type: "text" },
  { id: "ext:deepseek/deepseek-reasoner", name: "DeepSeek Reasoner", provider: "DeepSeek", providerKey: "deepseek", description: "Raciocínio profundo", tier: "premium", type: "text" },
  // Mistral AI
  { id: "ext:mistral/mistral-large-latest", name: "Mistral Large", provider: "Mistral", providerKey: "mistral", description: "Modelo principal europeu", tier: "premium", type: "text" },
  { id: "ext:mistral/mistral-small-latest", name: "Mistral Small", provider: "Mistral", providerKey: "mistral", description: "Rápido e econômico", tier: "fast", type: "text" },
  // Cohere
  { id: "ext:cohere/command-r-plus", name: "Command R+", provider: "Cohere", providerKey: "cohere", description: "Avançado para RAG e busca", tier: "premium", type: "text" },
  { id: "ext:cohere/command-r", name: "Command R", provider: "Cohere", providerKey: "cohere", description: "Versátil para tarefas de linguagem", tier: "standard", type: "text" },
  // Groq
  { id: "ext:groq/llama-3.3-70b-versatile", name: "Llama 3.3 70B", provider: "Groq", providerKey: "groq", description: "Inferência ultrarrápida", tier: "standard", type: "text" },
  { id: "ext:groq/llama-3.1-8b-instant", name: "Llama 3.1 8B", provider: "Groq", providerKey: "groq", description: "Compacto e muito rápido", tier: "fast", type: "text" },
];

// Mantido com o mesmo nome para as telas que listam "todos os modelos".
export const availableModels = externalProviderModels.map(m => ({ ...m, recommended: !!m.recommended, source: "external" }));

export const DEFAULT_AI_MODEL = "ext:openai/gpt-6-luna";
