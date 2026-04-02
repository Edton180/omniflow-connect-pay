import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';

export interface GlobalAIConfig {
  lovableAIEnabled: boolean;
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
  lovableAIEnabled: true,
  defaultModel: 'google/gemini-3-flash-preview',
  fallbackEnabled: true,
  fallbackModel: 'google/gemini-2.5-flash',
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

export const availableModels = [
  // Google Models via Lovable AI Gateway
  { id: "google/gemini-3-flash-preview", name: "Gemini 3 Flash Preview", provider: "Google", recommended: true, description: "Rápido e eficiente, melhor custo-benefício", tier: "fast", type: "text", source: "lovable" },
  { id: "google/gemini-3.1-pro-preview", name: "Gemini 3.1 Pro Preview", provider: "Google", recommended: false, description: "Última geração de raciocínio avançado", tier: "premium", type: "text", source: "lovable" },
  { id: "google/gemini-2.5-pro", name: "Gemini 2.5 Pro", provider: "Google", recommended: false, description: "Top-tier: melhor para raciocínio complexo e multimodal", tier: "premium", type: "text", source: "lovable" },
  { id: "google/gemini-2.5-flash", name: "Gemini 2.5 Flash", provider: "Google", recommended: false, description: "Balanceado: custo e latência baixos, boa qualidade", tier: "standard", type: "text", source: "lovable" },
  { id: "google/gemini-2.5-flash-lite", name: "Gemini 2.5 Flash Lite", provider: "Google", recommended: false, description: "Mais rápido e barato, ideal para tarefas simples", tier: "fast", type: "text", source: "lovable" },
  // OpenAI Models via Lovable AI Gateway
  { id: "openai/gpt-5.2", name: "GPT-5.2", provider: "OpenAI", recommended: false, description: "Último modelo da OpenAI, raciocínio avançado", tier: "premium", type: "text", source: "lovable" },
  { id: "openai/gpt-5", name: "GPT-5", provider: "OpenAI", recommended: false, description: "Poderoso, excelente raciocínio, mais caro", tier: "premium", type: "text", source: "lovable" },
  { id: "openai/gpt-5-mini", name: "GPT-5 Mini", provider: "OpenAI", recommended: false, description: "Custo médio, mantém qualidade", tier: "standard", type: "text", source: "lovable" },
  { id: "openai/gpt-5-nano", name: "GPT-5 Nano", provider: "OpenAI", recommended: false, description: "Mais rápido e econômico para alto volume", tier: "fast", type: "text", source: "lovable" },
];

// Modelos disponíveis quando o tenant configura API Key própria do provedor
export const externalProviderModels = [
  // OpenAI (com API Key própria)
  { id: "ext:openai/gpt-4o", name: "GPT-4o", provider: "OpenAI", providerKey: "openai", description: "Multimodal rápido e eficiente", tier: "standard", type: "text" },
  { id: "ext:openai/gpt-4o-mini", name: "GPT-4o Mini", provider: "OpenAI", providerKey: "openai", description: "Versão compacta do GPT-4o", tier: "fast", type: "text" },
  { id: "ext:openai/gpt-4-turbo", name: "GPT-4 Turbo", provider: "OpenAI", providerKey: "openai", description: "GPT-4 com contexto expandido", tier: "premium", type: "text" },
  { id: "ext:openai/o1", name: "O1", provider: "OpenAI", providerKey: "openai", description: "Modelo de raciocínio avançado", tier: "premium", type: "text" },
  { id: "ext:openai/o1-mini", name: "O1 Mini", provider: "OpenAI", providerKey: "openai", description: "Raciocínio eficiente e rápido", tier: "standard", type: "text" },
  // Google Gemini (com API Key própria)
  { id: "ext:google/gemini-2.0-flash", name: "Gemini 2.0 Flash", provider: "Google", providerKey: "google", description: "Flash rápido para uso direto", tier: "fast", type: "text" },
  { id: "ext:google/gemini-1.5-pro", name: "Gemini 1.5 Pro", provider: "Google", providerKey: "google", description: "Contexto de 1M tokens", tier: "premium", type: "text" },
  // xAI Grok
  { id: "ext:xai/grok-3", name: "Grok 3", provider: "xAI", providerKey: "xai", description: "Último modelo da xAI, raciocínio profundo", tier: "premium", type: "text" },
  { id: "ext:xai/grok-3-mini", name: "Grok 3 Mini", provider: "xAI", providerKey: "xai", description: "Versão compacta do Grok 3", tier: "standard", type: "text" },
  { id: "ext:xai/grok-2", name: "Grok 2", provider: "xAI", providerKey: "xai", description: "Modelo versátil da xAI", tier: "standard", type: "text" },
  // Anthropic Claude
  { id: "ext:anthropic/claude-4-sonnet", name: "Claude 4 Sonnet", provider: "Anthropic", providerKey: "anthropic", description: "Último Claude, equilíbrio ideal", tier: "premium", type: "text" },
  { id: "ext:anthropic/claude-3.5-sonnet", name: "Claude 3.5 Sonnet", provider: "Anthropic", providerKey: "anthropic", description: "Excelente para código e análise", tier: "standard", type: "text" },
  { id: "ext:anthropic/claude-3.5-haiku", name: "Claude 3.5 Haiku", provider: "Anthropic", providerKey: "anthropic", description: "Rápido e econômico", tier: "fast", type: "text" },
  { id: "ext:anthropic/claude-3-opus", name: "Claude 3 Opus", provider: "Anthropic", providerKey: "anthropic", description: "Máxima capacidade de raciocínio", tier: "premium", type: "text" },
  // DeepSeek
  { id: "ext:deepseek/deepseek-r1", name: "DeepSeek R1", provider: "DeepSeek", providerKey: "deepseek", description: "Raciocínio profundo, competitivo com GPT-4", tier: "premium", type: "text" },
  { id: "ext:deepseek/deepseek-v3", name: "DeepSeek V3", provider: "DeepSeek", providerKey: "deepseek", description: "Modelo principal, excelente custo-benefício", tier: "standard", type: "text" },
  { id: "ext:deepseek/deepseek-chat", name: "DeepSeek Chat", provider: "DeepSeek", providerKey: "deepseek", description: "Otimizado para conversação", tier: "fast", type: "text" },
  // Mistral AI
  { id: "ext:mistral/mistral-large", name: "Mistral Large", provider: "Mistral", providerKey: "mistral", description: "Modelo flagship europeu", tier: "premium", type: "text" },
  { id: "ext:mistral/mistral-medium", name: "Mistral Medium", provider: "Mistral", providerKey: "mistral", description: "Equilíbrio custo/qualidade", tier: "standard", type: "text" },
  { id: "ext:mistral/mistral-small", name: "Mistral Small", provider: "Mistral", providerKey: "mistral", description: "Rápido e econômico", tier: "fast", type: "text" },
  { id: "ext:mistral/codestral", name: "Codestral", provider: "Mistral", providerKey: "mistral", description: "Especializado em código", tier: "standard", type: "text" },
  // Cohere
  { id: "ext:cohere/command-r-plus", name: "Command R+", provider: "Cohere", providerKey: "cohere", description: "Modelo avançado para RAG e busca", tier: "premium", type: "text" },
  { id: "ext:cohere/command-r", name: "Command R", provider: "Cohere", providerKey: "cohere", description: "Versátil para tarefas de linguagem", tier: "standard", type: "text" },
  // Groq
  { id: "ext:groq/llama-3.3-70b", name: "Llama 3.3 70B", provider: "Groq", providerKey: "groq", description: "Meta Llama via inferência ultrarrápida", tier: "standard", type: "text" },
  { id: "ext:groq/llama-3.1-8b", name: "Llama 3.1 8B", provider: "Groq", providerKey: "groq", description: "Compacto e muito rápido", tier: "fast", type: "text" },
  { id: "ext:groq/mixtral-8x7b", name: "Mixtral 8x7B", provider: "Groq", providerKey: "groq", description: "MoE via Groq, alta velocidade", tier: "standard", type: "text" },
  { id: "ext:groq/gemma2-9b", name: "Gemma 2 9B", provider: "Groq", providerKey: "groq", description: "Google Gemma via Groq", tier: "fast", type: "text" },
];

// Combina modelos Lovable AI + externos para seletores completos
export const getAllModels = (activeExternalProviders?: string[]) => {
  const models: Array<{ id: string; name: string; provider: string; recommended: boolean; description: string; tier: string; type: string; source: string; providerKey: string }> = [
    ...availableModels.map(m => ({ ...m, source: 'lovable', providerKey: '' }))
  ];
  if (activeExternalProviders && activeExternalProviders.length > 0) {
    const extModels = externalProviderModels.filter(m => activeExternalProviders.includes(m.providerKey));
    models.push(...extModels.map(m => ({ ...m, source: 'external', recommended: false })));
  }
  return models;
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
