// Catálogo de modelos. Cada modelo usa a chave de API do próprio provedor,
// cadastrada pelo administrador em Inteligência Artificial › Provedores.
export const externalProviderModels = [
  // OpenAI
  { id: "ext:openai/gpt-6-luna", name: "GPT-6 Luna", provider: "OpenAI", providerKey: "openai", description: "Rápido e econômico, ótimo para atendimento", tier: "fast", type: "text", recommended: true },
  { id: "ext:openai/gpt-6.2-sol", name: "GPT-6.2 Sol", provider: "OpenAI", providerKey: "openai", description: "Equilíbrio entre qualidade e custo", tier: "standard", type: "text" },
  { id: "ext:openai/gpt-6.3-astra", name: "GPT-6.3 Astra", provider: "OpenAI", providerKey: "openai", description: "O mais avançado da OpenAI", tier: "premium", type: "text" },
  // Google Gemini
  { id: "ext:google/gemini-3.5-flash-lite", name: "Gemini 3.5 Flash-Lite", provider: "Google", providerKey: "google", description: "O mais barato do Gemini, para alto volume", tier: "fast", type: "text" },
  { id: "ext:google/gemini-4-hydrogen", name: "Gemini 4 Hydrogen", provider: "Google", providerKey: "google", description: "Uso geral, equilíbrio entre custo e qualidade", tier: "standard", type: "text" },
  { id: "ext:google/gemini-4-carbon", name: "Gemini 4 Carbon", provider: "Google", providerKey: "google", description: "O mais avançado do Gemini", tier: "premium", type: "text" },
  // Anthropic Claude
  { id: "ext:anthropic/claude-haiku-5-5", name: "Claude Haiku 5.5", provider: "Anthropic", providerKey: "anthropic", description: "Rápido e econômico", tier: "fast", type: "text" },
  { id: "ext:anthropic/claude-sonnet-5-6", name: "Claude Sonnet 5.6", provider: "Anthropic", providerKey: "anthropic", description: "Equilíbrio entre qualidade e custo", tier: "standard", type: "text" },
  { id: "ext:anthropic/claude-opus-5-6", name: "Claude Opus 5.6", provider: "Anthropic", providerKey: "anthropic", description: "Máxima qualidade de raciocínio", tier: "premium", type: "text" },
  { id: "ext:anthropic/claude-fable-5-2", name: "Claude Fable 5.2", provider: "Anthropic", providerKey: "anthropic", description: "O mais avançado da Anthropic", tier: "premium", type: "text" },
  // xAI Grok
  { id: "ext:xai/grok-4.3", name: "Grok 4.3", provider: "xAI", providerKey: "xai", description: "Econômico, para o dia a dia", tier: "standard", type: "text" },
  { id: "ext:xai/grok-4.7", name: "Grok 4.7", provider: "xAI", providerKey: "xai", description: "O mais avançado da xAI", tier: "premium", type: "text" },
  // DeepSeek
  { id: "ext:deepseek/deepseek-flash", name: "DeepSeek V4.1 Flash", provider: "DeepSeek", providerKey: "deepseek", description: "Rápido e com ótimo custo-benefício", tier: "fast", type: "text" },
  { id: "ext:deepseek/deepseek-v4-pro", name: "DeepSeek V4 Pro", provider: "DeepSeek", providerKey: "deepseek", description: "Raciocínio profundo", tier: "premium", type: "text" },
  // Mistral AI (apelidos que sempre apontam para a versão mais nova)
  { id: "ext:mistral/mistral-small-latest", name: "Mistral Small", provider: "Mistral", providerKey: "mistral", description: "Rápido e econômico", tier: "fast", type: "text" },
  { id: "ext:mistral/mistral-medium-latest", name: "Mistral Medium", provider: "Mistral", providerKey: "mistral", description: "Equilíbrio entre qualidade e custo", tier: "standard", type: "text" },
  { id: "ext:mistral/mistral-large-latest", name: "Mistral Large", provider: "Mistral", providerKey: "mistral", description: "O mais avançado da Mistral", tier: "premium", type: "text" },
  // Cohere
  { id: "ext:cohere/command-r7b-12-2024", name: "Command R7B", provider: "Cohere", providerKey: "cohere", description: "Pequeno e rápido", tier: "fast", type: "text" },
  { id: "ext:cohere/command-a-03-2025", name: "Command A", provider: "Cohere", providerKey: "cohere", description: "Versátil para atendimento e busca", tier: "standard", type: "text" },
  { id: "ext:cohere/command-a-plus-05-2026", name: "Command A+", provider: "Cohere", providerKey: "cohere", description: "O mais avançado da Cohere", tier: "premium", type: "text" },
  // Groq (modelos abertos com resposta muito rápida)
  { id: "ext:groq/openai/gpt-oss-20b", name: "GPT-OSS 20B (Groq)", provider: "Groq", providerKey: "groq", description: "Compacto e muito rápido", tier: "fast", type: "text" },
  { id: "ext:groq/openai/gpt-oss-120b", name: "GPT-OSS 120B (Groq)", provider: "Groq", providerKey: "groq", description: "Modelo aberto grande, ultrarrápido", tier: "standard", type: "text" },
];

// Mantido com o mesmo nome para as telas que listam "todos os modelos".
export const availableModels = externalProviderModels.map(m => ({ ...m, recommended: !!m.recommended, source: "external" }));

export const DEFAULT_AI_MODEL = "ext:openai/gpt-6-luna";
