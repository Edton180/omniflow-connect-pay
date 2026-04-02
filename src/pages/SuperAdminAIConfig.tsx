import { useState, useEffect } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { useGlobalAIConfig, availableModels, toneOptions, channelList, modelTiers, getAllModels, externalProviderModels } from "@/hooks/useGlobalAIConfig";
import { useLanguage } from "@/hooks/useLanguage";
import { 
  Bot, Sparkles, Zap, Shield, Activity, CheckCircle, TrendingUp, 
  MessageSquare, Cpu, Save, RefreshCw, Radio, BrainCircuit
} from "lucide-react";

export default function SuperAdminAIConfig() {
  const { toast } = useToast();
  const { t } = useLanguage();
  const { config, loading: configLoading, saveConfig: saveGlobalConfig } = useGlobalAIConfig();
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [localConfig, setLocalConfig] = useState(config);
  const [aiStats, setAIStats] = useState({
    totalRequests: 0, successfulRequests: 0, failedRequests: 0, avgResponseTime: 0,
  });

  useEffect(() => { setLocalConfig(config); }, [config]);
  useEffect(() => { loadStats(); }, []);

  const loadStats = async () => {
    setAIStats({
      totalRequests: Math.floor(Math.random() * 10000),
      successfulRequests: Math.floor(Math.random() * 9000),
      failedRequests: Math.floor(Math.random() * 100),
      avgResponseTime: Math.floor(Math.random() * 500) + 200,
    });
  };

  const handleSaveConfig = async () => {
    setSaving(true);
    try {
      const result = await saveGlobalConfig(localConfig);
      if (result.success) {
        toast({ title: "Configurações salvas", description: "As configurações globais de IA foram atualizadas." });
      } else {
        throw new Error(result.error);
      }
    } catch (error: any) {
      toast({ title: "Erro", description: error.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const testAI = async () => {
    setTesting(true);
    try {
      const { data, error } = await supabase.functions.invoke('test-ai-provider', {
        body: { model: localConfig.defaultModel, message: "Olá, este é um teste. Responda brevemente." }
      });
      if (error) throw error;
      if (data?.success) {
        toast({ title: "Teste bem-sucedido", description: `Tempo: ${data?.responseTime || 'N/A'}ms` });
      } else {
        throw new Error(data?.message || "Falha no teste");
      }
    } catch (error: any) {
      toast({ title: "Erro no teste", description: error.message, variant: "destructive" });
    } finally {
      setTesting(false);
    }
  };

  const updateChannelModel = (channelId: string, modelId: string) => {
    setLocalConfig(prev => ({
      ...prev,
      channelModelMapping: {
        ...prev.channelModelMapping,
        [channelId]: modelId === "default" ? "" : modelId,
      }
    }));
  };

  return (
    <AppLayout>
      <div className="p-8 max-w-7xl mx-auto">
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="h-12 w-12 rounded-xl bg-gradient-to-br from-purple-500 to-pink-500 flex items-center justify-center">
              <Bot className="h-6 w-6 text-white" />
            </div>
            <div>
              <h1 className="text-3xl font-bold">Configuração Global de IA</h1>
              <p className="text-muted-foreground">Gerencie modelos, personalidade e integrações de IA para todo o sistema</p>
            </div>
          </div>
        </div>

        {/* Stats */}
        <div className="grid gap-4 md:grid-cols-4 mb-8">
          <Card className="border-green-500/20 bg-green-500/5">
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">Status</p>
                  <div className="flex items-center gap-2 mt-1">
                    <CheckCircle className="h-5 w-5 text-green-500" />
                    <span className="font-semibold text-green-500">Ativo</span>
                  </div>
                </div>
                <Sparkles className="h-8 w-8 text-green-500/50" />
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">Requisições Hoje</p>
                  <p className="text-2xl font-bold">{aiStats.totalRequests.toLocaleString()}</p>
                </div>
                <TrendingUp className="h-8 w-8 text-muted-foreground/50" />
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">Taxa de Sucesso</p>
                  <p className="text-2xl font-bold">
                    {aiStats.totalRequests > 0 ? Math.round((aiStats.successfulRequests / aiStats.totalRequests) * 100) : 100}%
                  </p>
                </div>
                <Activity className="h-8 w-8 text-muted-foreground/50" />
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">Tempo Médio</p>
                  <p className="text-2xl font-bold">{aiStats.avgResponseTime}ms</p>
                </div>
                <Cpu className="h-8 w-8 text-muted-foreground/50" />
              </div>
            </CardContent>
          </Card>
        </div>

        <Tabs defaultValue="general" className="space-y-6">
          <TabsList className="grid w-full grid-cols-5">
            <TabsTrigger value="general">Geral</TabsTrigger>
            <TabsTrigger value="models">Modelos</TabsTrigger>
            <TabsTrigger value="channels">Canais × IA</TabsTrigger>
            <TabsTrigger value="personality">Personalidade</TabsTrigger>
            <TabsTrigger value="limits">Limites</TabsTrigger>
          </TabsList>

          {/* General Tab */}
          <TabsContent value="general" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-purple-500" />
                  Lovable AI Gateway
                </CardTitle>
                <CardDescription>
                  Gateway integrado com acesso a modelos Google Gemini e OpenAI GPT sem necessidade de API key externa.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="flex items-center justify-between p-4 border rounded-lg bg-gradient-to-r from-purple-500/10 to-pink-500/10">
                  <div className="flex items-center gap-4">
                    <div className="h-12 w-12 rounded-full bg-gradient-to-br from-purple-500 to-pink-500 flex items-center justify-center">
                      <Zap className="h-6 w-6 text-white" />
                    </div>
                    <div>
                      <h3 className="font-semibold">Lovable AI</h3>
                      <p className="text-sm text-muted-foreground">
                        Acesso unificado a {availableModels.length} modelos de IA
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    <Badge variant="default" className="bg-green-500">Configurado</Badge>
                    <Switch 
                      checked={localConfig.lovableAIEnabled}
                      onCheckedChange={(checked) => setLocalConfig({...localConfig, lovableAIEnabled: checked})}
                    />
                  </div>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label>Modelo Padrão</Label>
                    <Select value={localConfig.defaultModel} onValueChange={(value) => setLocalConfig({...localConfig, defaultModel: value})}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__header_lovable" disabled><span className="font-bold text-xs text-muted-foreground">── Lovable AI Gateway ──</span></SelectItem>
                        {availableModels.map(model => (
                          <SelectItem key={model.id} value={model.id}>
                            <div className="flex items-center gap-2">
                              🌟 {model.name}
                              {model.recommended && <Badge variant="secondary" className="text-xs">Recomendado</Badge>}
                            </div>
                          </SelectItem>
                        ))}
                        <SelectItem value="__header_ext" disabled><span className="font-bold text-xs text-muted-foreground">── Provedores Externos (API Key) ──</span></SelectItem>
                        {externalProviderModels.map(model => (
                          <SelectItem key={model.id} value={model.id}>
                            <div className="flex items-center gap-2">
                              {model.name} <span className="text-xs text-muted-foreground">({model.provider})</span>
                            </div>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label>Fallback Automático</Label>
                      <Switch checked={localConfig.fallbackEnabled} onCheckedChange={(checked) => setLocalConfig({...localConfig, fallbackEnabled: checked})} />
                    </div>
                    {localConfig.fallbackEnabled && (
                      <Select value={localConfig.fallbackModel} onValueChange={(value) => setLocalConfig({...localConfig, fallbackModel: value})}>
                        <SelectTrigger><SelectValue placeholder="Modelo de fallback" /></SelectTrigger>
                        <SelectContent>
                          {availableModels.filter(m => m.id !== localConfig.defaultModel).map(model => (
                            <SelectItem key={model.id} value={model.id}>🌟 {model.name}</SelectItem>
                          ))}
                          {externalProviderModels.filter(m => m.id !== localConfig.defaultModel).map(model => (
                            <SelectItem key={model.id} value={model.id}>{model.name} ({model.provider})</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                </div>

                {/* Reasoning */}
                <div className="p-4 border rounded-lg space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <BrainCircuit className="h-5 w-5 text-orange-500" />
                      <Label className="text-base font-semibold">Raciocínio Avançado</Label>
                    </div>
                    <Switch checked={localConfig.reasoningEnabled} onCheckedChange={(checked) => setLocalConfig({...localConfig, reasoningEnabled: checked})} />
                  </div>
                  <p className="text-sm text-muted-foreground">Permite que o modelo pense mais profundamente antes de responder. Ideal para questões complexas.</p>
                  {localConfig.reasoningEnabled && (
                    <Select value={localConfig.reasoningEffort} onValueChange={(value) => setLocalConfig({...localConfig, reasoningEffort: value})}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="low">Baixo — respostas rápidas</SelectItem>
                        <SelectItem value="medium">Médio — equilíbrio</SelectItem>
                        <SelectItem value="high">Alto — análise profunda</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                </div>

                <div className="flex gap-3">
                  <Button onClick={testAI} disabled={testing} variant="outline">
                    {testing ? <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> : <Activity className="mr-2 h-4 w-4" />}
                    Testar Conexão
                  </Button>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Models Tab */}
          <TabsContent value="models" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Modelos Lovable AI Gateway</CardTitle>
                <CardDescription>Modelos acessíveis sem API key externa</CardDescription>
              </CardHeader>
              <CardContent>
                {modelTiers.map(tier => (
                  <div key={tier.value} className="mb-6">
                    <div className="flex items-center gap-2 mb-3">
                      <div className={`w-3 h-3 rounded-full ${tier.color}`} />
                      <h3 className="font-semibold">{tier.label}</h3>
                      <span className="text-sm text-muted-foreground">— {tier.description}</span>
                    </div>
                    <div className="grid gap-3 md:grid-cols-2">
                      {availableModels.filter(m => m.tier === tier.value).map(model => (
                        <div 
                          key={model.id} 
                          className={`p-4 border rounded-lg transition-all cursor-pointer ${
                            localConfig.defaultModel === model.id ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'hover:border-primary/50'
                          }`}
                          onClick={() => setLocalConfig({...localConfig, defaultModel: model.id})}
                        >
                          <div className="flex items-start justify-between mb-1">
                            <div>
                              <h4 className="font-semibold">🌟 {model.name}</h4>
                              <p className="text-xs text-muted-foreground">{model.provider}</p>
                            </div>
                            {localConfig.defaultModel === model.id && <Badge variant="outline">Padrão</Badge>}
                          </div>
                          <p className="text-sm text-muted-foreground">{model.description}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Modelos de Provedores Externos</CardTitle>
                <CardDescription>Disponíveis quando o tenant configura sua própria API Key</CardDescription>
              </CardHeader>
              <CardContent>
                {["openai", "xai", "anthropic", "google", "deepseek", "mistral", "cohere", "groq"].map(providerKey => {
                  const models = externalProviderModels.filter(m => m.providerKey === providerKey);
                  if (models.length === 0) return null;
                  const providerName = models[0].provider;
                  return (
                    <div key={providerKey} className="mb-6">
                      <h3 className="font-semibold mb-3">{providerName}</h3>
                      <div className="grid gap-3 md:grid-cols-2">
                        {models.map(model => (
                          <div 
                            key={model.id} 
                            className={`p-4 border rounded-lg transition-all cursor-pointer ${
                              localConfig.defaultModel === model.id ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'hover:border-primary/50'
                            }`}
                            onClick={() => setLocalConfig({...localConfig, defaultModel: model.id})}
                          >
                            <div className="flex items-start justify-between mb-1">
                              <div>
                                <h4 className="font-semibold">{model.name}</h4>
                                <p className="text-xs text-muted-foreground">{model.provider} • Requer API Key</p>
                              </div>
                              {localConfig.defaultModel === model.id && <Badge variant="outline">Padrão</Badge>}
                            </div>
                            <p className="text-sm text-muted-foreground">{model.description}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
                          <p className="text-sm text-muted-foreground">{model.description}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </TabsContent>

          {/* Channel × AI Mapping Tab */}
          <TabsContent value="channels" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Radio className="h-5 w-5" />
                  Mapeamento Canal × Modelo
                </CardTitle>
                <CardDescription>
                  Defina qual modelo de IA será usado em cada canal de atendimento. Canais sem modelo específico usarão o modelo padrão.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {channelList.map(channel => {
                    const currentModel = localConfig.channelModelMapping?.[channel.id] || "";
                    return (
                      <div key={channel.id} className="flex items-center gap-4 p-4 border rounded-lg">
                        <span className="text-2xl">{channel.icon}</span>
                        <div className="flex-1">
                          <p className="font-medium">{channel.label}</p>
                          <p className="text-xs text-muted-foreground">
                            {currentModel
                              ? `Usando: ${availableModels.find(m => m.id === currentModel)?.name || currentModel}`
                              : `Usando modelo padrão (${availableModels.find(m => m.id === localConfig.defaultModel)?.name})`
                            }
                          </p>
                        </div>
                        <Select value={currentModel || "default"} onValueChange={(v) => updateChannelModel(channel.id, v)}>
                          <SelectTrigger className="w-[220px]"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="default">🔄 Modelo Padrão</SelectItem>
                            {availableModels.map(model => (
                              <SelectItem key={model.id} value={model.id}>
                                🌟 {model.name}
                              </SelectItem>
                            ))}
                            {externalProviderModels.map(model => (
                              <SelectItem key={model.id} value={model.id}>
                                {model.name} ({model.provider})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Personality Tab */}
          <TabsContent value="personality" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <MessageSquare className="h-5 w-5" />
                  Personalidade Global
                </CardTitle>
                <CardDescription>
                  Define o comportamento padrão da IA para todos os tenants
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="space-y-2">
                  <Label>Prompt do Sistema</Label>
                  <Textarea 
                    value={localConfig.globalPersonality}
                    onChange={(e) => setLocalConfig({...localConfig, globalPersonality: e.target.value})}
                    placeholder="Defina a personalidade e comportamento do assistente..."
                    className="min-h-32"
                  />
                  <p className="text-xs text-muted-foreground">
                    Este prompt será prepended a todas as interações. Tenants podem sobrescrevê-lo.
                  </p>
                </div>

                <div className="space-y-2">
                  <Label>Tom Padrão</Label>
                  <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                    {toneOptions.map(tone => (
                      <div 
                        key={tone.value}
                        className={`p-4 border rounded-lg cursor-pointer transition-all ${
                          localConfig.defaultTone === tone.value ? 'border-primary bg-primary/5' : 'hover:border-primary/50'
                        }`}
                        onClick={() => setLocalConfig({...localConfig, defaultTone: tone.value})}
                      >
                        <div className="flex items-center gap-2">
                          <div className={`w-3 h-3 rounded-full ${localConfig.defaultTone === tone.value ? 'bg-primary' : 'bg-muted'}`} />
                          <span className="font-medium">{tone.label}</span>
                        </div>
                        <p className="text-sm text-muted-foreground mt-1">{tone.description}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Limits Tab */}
          <TabsContent value="limits" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Shield className="h-5 w-5" />
                  Limites e Controles
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="grid gap-6 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label>Max Tokens</Label>
                    <Input type="number" value={localConfig.maxTokens} onChange={(e) => setLocalConfig({...localConfig, maxTokens: parseInt(e.target.value) || 1000})} min={100} max={4000} />
                    <p className="text-xs text-muted-foreground">Limite de tokens por resposta (100-4000)</p>
                  </div>
                  <div className="space-y-2">
                    <Label>Temperatura ({localConfig.temperature})</Label>
                    <Input type="number" value={localConfig.temperature} onChange={(e) => setLocalConfig({...localConfig, temperature: parseFloat(e.target.value) || 0.7})} min={0} max={2} step={0.1} />
                    <p className="text-xs text-muted-foreground">0 = determinístico, 2 = criativo</p>
                  </div>
                  <div className="space-y-2">
                    <Label>Rate Limit por Tenant</Label>
                    <Input type="number" value={localConfig.rateLimitPerTenant} onChange={(e) => setLocalConfig({...localConfig, rateLimitPerTenant: parseInt(e.target.value) || 100})} min={10} max={1000} />
                    <p className="text-xs text-muted-foreground">Requisições por minuto por tenant</p>
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label>Logging de IA</Label>
                      <Switch checked={localConfig.enableLogging} onCheckedChange={(checked) => setLocalConfig({...localConfig, enableLogging: checked})} />
                    </div>
                    <p className="text-xs text-muted-foreground">Registrar todas as interações para auditoria</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        <div className="flex justify-end mt-6">
          <Button onClick={handleSaveConfig} disabled={saving} size="lg">
            {saving ? <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
            Salvar Configurações
          </Button>
        </div>
      </div>
    </AppLayout>
  );
}
