/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Chaves de IA do sistema (Super admin › IA global): as empresas sem chave própria usam estas,
 * com limite mensal de respostas por empresa (ai-shared).
 */
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { db } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import { KeyRound, Loader2, Save, Trash2 } from "lucide-react";

const PROVIDERS: { key: string; label: string; hint: string }[] = [
  { key: "openai", label: "OpenAI", hint: "sk-..." },
  { key: "google", label: "Google Gemini", hint: "AIza..." },
  { key: "anthropic", label: "Anthropic Claude", hint: "sk-ant-..." },
  { key: "xai", label: "xAI Grok", hint: "xai-..." },
  { key: "deepseek", label: "DeepSeek", hint: "sk-..." },
  { key: "mistral", label: "Mistral", hint: "" },
  { key: "cohere", label: "Cohere", hint: "" },
  { key: "groq", label: "Groq", hint: "gsk_..." },
];

interface SharedStatus {
  enabled: boolean;
  monthly_limit: number;
  keys: Record<string, string>;
  tenants: { id: string; name: string; used: number; limit: number | null; own_keys: number }[];
}

export function SharedAIKeys() {
  const queryClient = useQueryClient();
  const [enabled, setEnabled] = useState(false);
  const [limit, setLimit] = useState("0");
  const [keys, setKeys] = useState<Record<string, string>>({});
  const [tenantLimits, setTenantLimits] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["ai-shared"],
    queryFn: async () => {
      const { data, error } = await db.functions.invoke("ai-shared", { body: { action: "status" } });
      if (error) throw error;
      return data as SharedStatus;
    },
  });

  useEffect(() => {
    if (!data) return;
    setEnabled(data.enabled);
    setLimit(String(data.monthly_limit));
    setTenantLimits(Object.fromEntries(data.tenants.filter((t) => t.limit != null).map((t) => [t.id, String(t.limit)])));
    setKeys({});
  }, [data]);

  const save = async (extraKeys: Record<string, string> = {}) => {
    setSaving(true);
    const { data: res, error } = await db.functions.invoke("ai-shared", {
      body: { action: "save", enabled, monthly_limit: Number(limit || 0), keys: { ...keys, ...extraKeys }, tenant_limits: tenantLimits },
    });
    setSaving(false);
    if (error) return toast.error("Não foi possível salvar", { description: error.message });
    queryClient.setQueryData(["ai-shared"], res);
    toast.success("Chaves do sistema salvas");
  };

  if (isLoading || !data) return <Skeleton className="h-64 w-full" />;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><KeyRound className="h-5 w-5" /> Chaves de IA do sistema</CardTitle>
          <CardDescription>
            Empresas sem chave própria usam estas chaves no chatbot, nos agentes de IA e nas sugestões do atendimento. A chave própria da empresa sempre tem prioridade. As chaves nunca aparecem para as empresas.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex items-center justify-between gap-4 rounded-lg border p-4">
            <div>
              <Label>Liberar as chaves do sistema para as empresas</Label>
              <p className="text-sm text-muted-foreground">Desligado, cada empresa precisa cadastrar a própria chave em Chatbot › Provedores de IA.</p>
            </div>
            <Switch checked={enabled} onCheckedChange={setEnabled} />
          </div>
          <div className="max-w-xs space-y-1">
            <Label>Limite de respostas por empresa no mês</Label>
            <Input type="number" min={0} value={limit} onChange={(e) => setLimit(e.target.value)} />
            <p className="text-xs text-muted-foreground">0 = sem limite. Passou do limite, o agente de IA passa a conversa para um atendente.</p>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {PROVIDERS.map((p) => (
              <div key={p.key} className="space-y-1">
                <Label className="flex items-center gap-2">
                  {p.label} {data.keys[p.key] && <Badge variant="secondary">{data.keys[p.key]}</Badge>}
                </Label>
                <div className="flex gap-2">
                  <Input type="password" autoComplete="off" placeholder={data.keys[p.key] ? "Deixe vazio para manter" : p.hint || "Chave de API"}
                    value={keys[p.key] ?? ""} onChange={(e) => setKeys({ ...keys, [p.key]: e.target.value })} />
                  {data.keys[p.key] && (
                    <Button type="button" size="icon" variant="ghost" title="Remover chave" onClick={() => window.confirm(`Remover a chave de ${p.label}?`) && save({ [p.key]: "-" })}>
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
          <Button onClick={() => save()} disabled={saving}>
            {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />} Salvar
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Uso por empresa neste mês</CardTitle>
          <CardDescription>Respostas da IA feitas com as chaves do sistema. Deixe o limite vazio para usar o padrão.</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Empresa</TableHead>
                <TableHead>Chave própria</TableHead>
                <TableHead className="w-[220px]">Uso</TableHead>
                <TableHead className="w-[140px]">Limite próprio</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.tenants.map((t) => {
                const cap = Number(tenantLimits[t.id] ?? "") || Number(limit || 0);
                return (
                  <TableRow key={t.id}>
                    <TableCell className="font-medium">{t.name}</TableCell>
                    <TableCell>{t.own_keys > 0 ? <Badge>Sim</Badge> : <Badge variant="outline">Não</Badge>}</TableCell>
                    <TableCell>
                      <div className="text-sm">{t.used}{cap ? ` de ${cap}` : ""}</div>
                      {cap > 0 && <Progress value={Math.min(100, (t.used / cap) * 100)} className="h-1.5 mt-1" />}
                    </TableCell>
                    <TableCell>
                      <Input type="number" min={0} placeholder="Padrão" value={tenantLimits[t.id] ?? ""}
                        onChange={(e) => setTenantLimits({ ...tenantLimits, [t.id]: e.target.value })} />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
