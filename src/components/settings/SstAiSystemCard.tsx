/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Super admin › Configurações: liga ou desliga a IA da Segurança do Trabalho no sistema todo.
 * Por empresa: Super admin › Empresas › Funcionalidades ("IA da Segurança do Trabalho"); por plano: Planos › Módulos.
 */
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Sparkles } from "lucide-react";
import { db } from "@/lib/db";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";

export function SstAiSystemCard() {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    db.functions.invoke("system-settings", { body: { action: "get" } }).then(({ data }) => setOn(data?.settings?.sst_ai_enabled !== false));
  }, []);
  const save = async (v: boolean) => {
    setOn(v);
    const { data, error } = await db.functions.invoke("system-settings", { body: { action: "save", settings: { sst_ai_enabled: v } } });
    if (error || !data?.success) { setOn(!v); toast.error(error?.message || "Não foi possível salvar."); return; }
    toast.success(v ? "IA da Segurança do Trabalho oferecida às empresas." : "IA da Segurança do Trabalho desligada em todas as empresas.");
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Sparkles className="h-5 w-5" />IA da Segurança do Trabalho</CardTitle>
        <CardDescription>
          Sugestão de exames, rascunho do PCMSO, riscos pela foto, leitura de atestado e resumo dos indicadores. Cada empresa usa a própria chave de IA
          (Chatbot › Provedores de IA). Para desligar só em algumas empresas, use Empresas › Funcionalidades; para um plano, Planos › Módulos.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex items-center justify-between gap-4">
        <Label htmlFor="sst-ai-system">Oferecer a IA do SST no sistema</Label>
        <Switch id="sst-ai-system" checked={!!on} disabled={on === null} onCheckedChange={save} />
      </CardContent>
    </Card>
  );
}
