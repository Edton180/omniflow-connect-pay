import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';

export interface GlobalAIConfig {
  defaultModel: string;
  fallbackEnabled: boolean;
  fallbackModel: string;
  globalPersonality: string;
  defaultTone: string;
  maxTokens: number;
  temperature: number;
  rateLimitPerTenant: number;
  enableLogging: boolean;
  channelModelMapping: Record<string, string>;
  reasoningEnabled: boolean;
  reasoningEffort: string;
}

const defaultConfig: GlobalAIConfig = {
  defaultModel: 'ext:openai/gpt-4.1-mini',
  fallbackEnabled: true,
  fallbackModel: 'ext:google/gemini-2.5-flash',
  globalPersonality: 'Você é um assistente virtual profissional e prestativo. Responda de forma clara e objetiva.',
  defaultTone: 'professional',
  maxTokens: 1000,
  temperature: 0.7,
  rateLimitPerTenant: 100,
  enableLogging: true,
  channelModelMapping: {},
  reasoningEnabled: false,
  reasoningEffort: 'medium',
};

export function useGlobalAIConfig() {
  const [config, setConfig] = useState<GlobalAIConfig>(defaultConfig);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadConfig();
  }, []);

  const loadConfig = async () => {
    try {
      const { data } = await supabase
        .from('system_secrets')
        .select('*')
        .eq('secret_name', 'global_ai_config')
        .maybeSingle();

      if (data?.secret_value) {
        try {
          const savedConfig = JSON.parse(data.secret_value);
          setConfig({ ...defaultConfig, ...savedConfig });
        } catch (e) {
          console.error('Error parsing global AI config:', e);
        }
      }
    } catch (error) {
      console.error('Error loading global AI config:', error);
    } finally {
      setLoading(false);
    }
  };

  const saveConfig = async (newConfig: GlobalAIConfig) => {
    try {
      const { data: existing } = await supabase
        .from('system_secrets')
        .select('id')
        .eq('secret_name', 'global_ai_config')
        .maybeSingle();

      if (existing) {
        await supabase
          .from('system_secrets')
          .update({
            secret_value: JSON.stringify(newConfig),
            updated_at: new Date().toISOString(),
          })
          .eq('secret_name', 'global_ai_config');
      } else {
        await supabase
          .from('system_secrets')
          .insert({
            secret_name: 'global_ai_config',
            secret_value: JSON.stringify(newConfig),
          });
      }

      setConfig(newConfig);
      return { success: true };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  };

  return { config, loading, saveConfig, refetch: loadConfig };
}

// Catálogo de modelos. Cada modelo usa a chave de API do próprio provedor,
// cadastrada pelo administrador em Inteligência Artificial › Provedores.
export const externalProviderModels = [
  // OpenAI
  { id: "ext:openai/gpt-4.1-mini", name: "GPT-4.1 Mini", provider: "OpenAI", providerKey: "openai", description: "Rápido e econômico, ótimo para atendimento", tier: "fast", type: "text", recommended: true },
  { id: "ext:openai/gpt-4.1", name: "GPT-4.1", provider: "OpenAI", providerKey: "openai", description: "Alta qualidade para respostas detalhadas", tier: "premium", type: "text" },
  { id: "ext:openai/gpt-4o", name: "GPT-4o", provider: "OpenAI", providerKey: "openai", description: "Multimodal rápido e eficiente", tier: "standard", type: "text" },
  { id: "ext:openai/gpt-4o-mini", name: "GPT-4o Mini", provider: "OpenAI", providerKey: "openai", description: "Versão compacta do GPT-4o", tier: "fast", type: "text" },
  // Google Gemini
  { id: "ext:google/gemini-2.5-flash", name: "Gemini 2.5 Flash", provider: "Google", providerKey: "google", description: "Equilíbrio entre custo, velocidade e qualidade", tier: "standard", type: "text" },
  { id: "ext:google/gemini-2.5-flash-lite", name: "Gemini 2.5 Flash Lite", provider: "Google", providerKey: "google", description: "O mais barato do Gemini, para alto volume", tier: "fast", type: "text" },
  { id: "ext:google/gemini-2.5-pro", name: "Gemini 2.5 Pro", provider: "Google", providerKey: "google", description: "Raciocínio avançado e contexto longo", tier: "premium", type: "text" },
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

export const DEFAULT_AI_MODEL = "ext:openai/gpt-4.1-mini";

// Lista os modelos, filtrando pelos provedores que têm chave cadastrada (quando informados)
export const getAllModels = (activeExternalProviders?: string[]) => {
  const list = activeExternalProviders && activeExternalProviders.length > 0
    ? availableModels.filter(m => activeExternalProviders.includes(m.providerKey))
    : availableModels;
  return list.map(m => ({ ...m }));
};

export const externalAIProviders = [
  { id: "openai", name: "OpenAI (ChatGPT)", description: "GPT-4o, GPT-4 Turbo e outros modelos da OpenAI", placeholder: "sk-...", icon: "🤖" },
  { id: "google", name: "Google Gemini", description: "Gemini Pro, Flash e outros modelos do Google", placeholder: "AIza...", icon: "✨" },
  { id: "xai", name: "xAI Grok", description: "Grok-2, Grok-3 e outros modelos da xAI", placeholder: "xai-...", icon: "⚡" },
  { id: "anthropic", name: "Anthropic Claude", description: "Claude 4, Claude 3.5 Sonnet e outros", placeholder: "sk-ant-...", icon: "🧠" },
  { id: "deepseek", name: "DeepSeek", description: "DeepSeek V3, R1 e modelos de raciocínio profundo", placeholder: "sk-...", icon: "🔬" },
  { id: "mistral", name: "Mistral AI", description: "Mistral Large, Medium e modelos europeus", placeholder: "...", icon: "🌊" },
  { id: "cohere", name: "Cohere", description: "Command R+, Embed e NLP avançado", placeholder: "...", icon: "📊" },
  { id: "groq", name: "Groq", description: "Inferência ultra-rápida com LPU", placeholder: "gsk_...", icon: "🚀" },
];

export const modelTiers = [
  { value: "fast", label: "Rápido", description: "Baixa latência, menor custo", color: "bg-green-500" },
  { value: "standard", label: "Padrão", description: "Equilíbrio entre custo e qualidade", color: "bg-blue-500" },
  { value: "premium", label: "Premium", description: "Máxima qualidade, maior custo", color: "bg-purple-500" },
];

export const toneOptions = [
  { value: "professional", label: "Profissional", description: "Tom formal e direto" },
  { value: "friendly", label: "Amigável", description: "Tom casual e acolhedor" },
  { value: "technical", label: "Técnico", description: "Tom preciso e detalhado" },
  { value: "empathetic", label: "Empático", description: "Tom compreensivo e paciente" },
  { value: "sales", label: "Vendas", description: "Tom persuasivo e orientado a conversão" },
];

export const channelList = [
  { id: "whatsapp", label: "WhatsApp", icon: "📱" },
  { id: "telegram", label: "Telegram", icon: "✈️" },
  { id: "webchat", label: "WebChat", icon: "💬" },
  { id: "email", label: "E-mail", icon: "📧" },
  { id: "instagram", label: "Instagram", icon: "📸" },
  { id: "facebook", label: "Facebook", icon: "👤" },
];
