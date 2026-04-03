import { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Save, Brain } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';

type ProviderKey = 'openai' | 'google' | 'xai' | 'anthropic' | 'deepseek' | 'mistral' | 'cohere' | 'groq';

interface AIConfig {
  id?: string;
  provider: ProviderKey;
  api_key_encrypted: string;
  is_active: boolean;
}

const PROVIDERS: Array<{ key: ProviderKey; label: string; description: string; placeholder: string }> = [
  { key: 'openai', label: 'OpenAI (ChatGPT)', description: 'Configure a API Key do OpenAI para usar GPT-4, GPT-5 e modelos compatíveis.', placeholder: 'sk-...' },
  { key: 'google', label: 'Google Gemini', description: 'Configure a API Key do Google para usar Gemini Pro, Flash e variantes de texto.', placeholder: 'AIza...' },
  { key: 'xai', label: 'xAI Grok', description: 'Configure a API Key do xAI para usar Grok em todos os fluxos do sistema.', placeholder: 'xai-...' },
  { key: 'anthropic', label: 'Anthropic Claude', description: 'Configure a API Key da Anthropic para usar Claude 3.5 e Claude 4.', placeholder: 'sk-ant-...' },
  { key: 'deepseek', label: 'DeepSeek', description: 'Configure a API Key do DeepSeek para V3, R1 e modelos de raciocínio.', placeholder: 'sk-...' },
  { key: 'mistral', label: 'Mistral AI', description: 'Configure a API Key da Mistral para modelos Large, Medium e compactos.', placeholder: '...' },
  { key: 'cohere', label: 'Cohere', description: 'Configure a API Key da Cohere para Command e tarefas avançadas de linguagem.', placeholder: '...' },
  { key: 'groq', label: 'Groq', description: 'Configure a API Key da Groq para inferência textual ultrarrápida.', placeholder: 'gsk_...' },
];

const getDefaultConfigs = (): Record<ProviderKey, AIConfig> => ({
  openai: { provider: 'openai', api_key_encrypted: '', is_active: false },
  google: { provider: 'google', api_key_encrypted: '', is_active: false },
  xai: { provider: 'xai', api_key_encrypted: '', is_active: false },
  anthropic: { provider: 'anthropic', api_key_encrypted: '', is_active: false },
  deepseek: { provider: 'deepseek', api_key_encrypted: '', is_active: false },
  mistral: { provider: 'mistral', api_key_encrypted: '', is_active: false },
  cohere: { provider: 'cohere', api_key_encrypted: '', is_active: false },
  groq: { provider: 'groq', api_key_encrypted: '', is_active: false },
});

export function AIConfigSection() {
  const { roles, effectiveTenantId } = useAuth();
  const [loading, setLoading] = useState(false);
  const [configs, setConfigs] = useState<Record<ProviderKey, AIConfig>>(getDefaultConfigs());

  const tenantId = roles?.find((r) => r.tenant_id)?.tenant_id || effectiveTenantId;

  useEffect(() => {
    loadConfigs();
  }, [tenantId]);

  const loadConfigs = async () => {
    if (!tenantId) return;

    try {
      const { data, error } = await supabase
        .from('ai_configs')
        .select('*')
        .eq('tenant_id', tenantRole.tenant_id);

      if (error) throw error;

      const configMap = getDefaultConfigs();
      data?.forEach((config) => {
        if (config.provider in configMap) {
          configMap[config.provider as ProviderKey] = config as AIConfig;
        }
      });
      setConfigs(configMap);
    } catch (error: any) {
      console.error('Error loading AI configs:', error);
    }
  };

  const saveConfig = async (provider: ProviderKey) => {
    const tenantRole = roles?.find((r) => r.tenant_id);
    if (!tenantRole?.tenant_id) {
      toast.error('Tenant não identificado');
      return;
    }

    const config = configs[provider];
    if (!config.api_key_encrypted.trim()) {
      toast.error('Por favor, insira a API Key');
      return;
    }

    setLoading(true);
    try {
      const configData = {
        tenant_id: tenantRole.tenant_id,
        provider,
        api_key_encrypted: config.api_key_encrypted,
        is_active: config.is_active,
      };

      if (config.id) {
        const { error } = await supabase
          .from('ai_configs')
          .update(configData)
          .eq('id', config.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('ai_configs').insert(configData);
        if (error) throw error;
      }

      toast.success('Configuração de IA salva com sucesso!');
      await loadConfigs();
    } catch (error: any) {
      toast.error('Erro ao salvar: ' + error.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {PROVIDERS.map((provider) => (
        <Card key={provider.key}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Brain className="h-5 w-5" />
              {provider.label}
            </CardTitle>
            <CardDescription>{provider.description}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor={`${provider.key}-key`}>API Key</Label>
              <Input
                id={`${provider.key}-key`}
                type="password"
                placeholder={provider.placeholder}
                value={configs[provider.key].api_key_encrypted}
                onChange={(e) =>
                  setConfigs((prev) => ({
                    ...prev,
                    [provider.key]: { ...prev[provider.key], api_key_encrypted: e.target.value },
                  }))
                }
              />
            </div>
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Switch
                  id={`${provider.key}-active`}
                  checked={configs[provider.key].is_active}
                  onCheckedChange={(checked) =>
                    setConfigs((prev) => ({ ...prev, [provider.key]: { ...prev[provider.key], is_active: checked } }))
                  }
                />
                <Label htmlFor={`${provider.key}-active`}>Ativar {provider.label}</Label>
              </div>
              <Button onClick={() => saveConfig(provider.key)} disabled={loading}>
                <Save className="mr-2 h-4 w-4" />
                Salvar
              </Button>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}