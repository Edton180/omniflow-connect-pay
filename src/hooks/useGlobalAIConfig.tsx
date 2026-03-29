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
  // Google Models - Text only
  { id: "google/gemini-3-flash-preview", name: "Gemini 3 Flash Preview", provider: "Google", recommended: true, description: "Rápido e eficiente, melhor custo-benefício", tier: "fast", type: "text" },
  { id: "google/gemini-3.1-pro-preview", name: "Gemini 3.1 Pro Preview", provider: "Google", recommended: false, description: "Última geração de raciocínio avançado", tier: "premium", type: "text" },
  { id: "google/gemini-2.5-pro", name: "Gemini 2.5 Pro", provider: "Google", recommended: false, description: "Top-tier: melhor para raciocínio complexo e multimodal", tier: "premium", type: "text" },
  { id: "google/gemini-2.5-flash", name: "Gemini 2.5 Flash", provider: "Google", recommended: false, description: "Balanceado: custo e latência baixos, boa qualidade", tier: "standard", type: "text" },
  { id: "google/gemini-2.5-flash-lite", name: "Gemini 2.5 Flash Lite", provider: "Google", recommended: false, description: "Mais rápido e barato, ideal para tarefas simples", tier: "fast", type: "text" },
  // OpenAI Models
  { id: "openai/gpt-5.2", name: "GPT-5.2", provider: "OpenAI", recommended: false, description: "Último modelo da OpenAI, raciocínio avançado", tier: "premium", type: "text" },
  { id: "openai/gpt-5", name: "GPT-5", provider: "OpenAI", recommended: false, description: "Poderoso, excelente raciocínio, mais caro", tier: "premium", type: "text" },
  { id: "openai/gpt-5-mini", name: "GPT-5 Mini", provider: "OpenAI", recommended: false, description: "Custo médio, mantém qualidade", tier: "standard", type: "text" },
  { id: "openai/gpt-5-nano", name: "GPT-5 Nano", provider: "OpenAI", recommended: false, description: "Mais rápido e econômico para alto volume", tier: "fast", type: "text" },
];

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
