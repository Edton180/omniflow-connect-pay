import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Sparkles, Check, Zap, Globe } from "lucide-react";
import { useLanguage } from "@/hooks/useLanguage";
import { availableModels, externalAIProviders, externalProviderModels } from "@/hooks/useGlobalAIConfig";

export function LovableAICard() {
  const { t } = useLanguage();

  const textModels = availableModels.filter(m => m.type === "text");

  return (
    <Card className="border-primary/50 bg-gradient-to-br from-primary/5 to-primary/10">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-primary" />
          Lovable AI
          <Badge className="ml-2 bg-primary">{t('chatbot.recommended')}</Badge>
        </CardTitle>
        <CardDescription>
          Gateway integrado com acesso a modelos Google Gemini e OpenAI GPT sem necessidade de API key externa.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center gap-2 p-3 rounded-lg bg-green-500/10 border border-green-500/20">
          <Check className="h-5 w-5 text-green-500" />
          <div>
            <p className="text-sm font-medium text-green-600 dark:text-green-400">
              {t('chatbot.autoConfigured')}
            </p>
            <p className="text-xs text-muted-foreground">
              {t('chatbot.readyToUse')}
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <h4 className="text-sm font-medium flex items-center gap-2">
            <Globe className="h-4 w-4" />
            {textModels.length} Modelos de Texto Disponíveis
          </h4>
          <div className="grid grid-cols-2 gap-2">
            {textModels.map((model) => (
              <div
                key={model.id}
                className={`p-2 rounded-lg border ${
                  model.recommended ? "border-primary/50 bg-primary/5" : "border-border"
                }`}
              >
                <div className="flex items-center gap-1">
                  <span className="text-sm font-medium">{model.name}</span>
                  {model.recommended && (
                    <Badge variant="outline" className="text-[10px] px-1 py-0">
                      Padrão
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">{model.description}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <h4 className="text-sm font-medium">Provedores Externos ({externalProviderModels.length} modelos com API Key própria)</h4>
          <div className="flex flex-wrap gap-1">
            {externalAIProviders.map(p => {
              const modelCount = externalProviderModels.filter(m => m.providerKey === p.id).length;
              return (
                <Badge key={p.id} variant="outline" className="text-xs">
                  {p.icon} {p.name} ({modelCount})
                </Badge>
              );
            })}
          </div>
        </div>

        <div className="flex items-start gap-2 p-3 rounded-lg bg-muted/50">
          <Zap className="h-4 w-4 text-primary mt-0.5" />
          <div className="text-xs text-muted-foreground">
            <p className="font-medium text-foreground mb-1">Vantagens:</p>
            <ul className="list-disc list-inside space-y-0.5">
              <li>Sem custo de API key externa</li>
              <li>Latência otimizada</li>
              <li>Modelos sempre atualizados</li>
              <li>Fallback automático entre modelos</li>
              <li>Raciocínio avançado com reasoning</li>
              <li>Mapeamento por canal de atendimento</li>
            </ul>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
