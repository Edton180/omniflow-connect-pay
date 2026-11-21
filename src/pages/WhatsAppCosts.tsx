import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { db } from "@/lib/db";
import { useTenantAccess } from "@/hooks/useTenantAccess";
import { TenantSelector } from "@/components/common/TenantSelector";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Progress } from "@/components/ui/progress";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { AlertTriangle, Coins, Info, Loader2, RefreshCw, Save } from "lucide-react";

interface CostCategory {
  category: string;
  label: string;
  messages: number;
  billable: number;
  price: number;
  cost: number;
}

interface CostSummary {
  period: string;
  currency: string;
  prices: Record<string, number>;
  categories: CostCategory[];
  total_messages: number;
  total_billable: number;
  estimated_cost: number;
  spent: number;
  free_service_limit: number;
  service_used: number;
  service_left: number;
  service_pct: number;
  monthly_budget: number | null;
  budget_pct: number | null;
  block_on_budget: boolean;
  blocked: boolean;
  analytics: { period: string; total_cost: number; volume: number; categories: { category: string; label: string; volume: number; cost: number }[] } | null;
  analytics_at: string | null;
  alerts: string[];
}

const PRICE_FIELDS: { key: string; label: string; hint: string }[] = [
  { key: "marketing", label: "Marketing", hint: "Promoções, ofertas, novidades" },
  { key: "utility", label: "Utilidade", hint: "Pedido, boleto, lembrete (grátis dentro da janela)" },
  { key: "authentication", label: "Autenticação", hint: "Códigos de acesso" },
  { key: "service", label: "Atendimento", hint: "Respostas na janela de 24 h, depois das grátis do mês" },
];

const ALERT_TEXT: Record<string, string> = {
  service_80: "O número já usou 80% das respostas grátis do mês.",
  service_100: "Acabaram as respostas grátis do mês: cada resposta agora é cobrada pela Meta.",
  budget_80: "Os gastos chegaram a 80% do limite do mês.",
  budget_100: "O limite de gastos do mês foi atingido.",
};

function lastMonths(n: number): string[] {
  const out: string[] = [];
  const d = new Date();
  for (let i = 0; i < n; i++) {
    const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1));
    out.push(`${m.getUTCFullYear()}-${String(m.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return out;
}

function monthLabel(p: string): string {
  const [y, m] = p.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
}

export default function WhatsAppCosts() {
  const { tenantId, tenants, isSuperAdmin, setSelectedTenantId, loading: tenantLoading } = useTenantAccess();
  const queryClient = useQueryClient();
  const [channelId, setChannelId] = useState("");
  const [period, setPeriod] = useState(lastMonths(1)[0]);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ currency: "USD", budget: "", freeLimit: "1000", block: false, prices: {} as Record<string, string> });

  const months = useMemo(() => lastMonths(12), []);

  const { data: channels = [], isLoading: loadingChannels } = useQuery({
    queryKey: ["waba-cost-channels", tenantId],
    queryFn: async () => {
      const { data, error } = await db.functions.invoke("waba-costs", { body: { action: "channels", tenant_id: tenantId } });
      if (error) throw error;
      return (data?.channels ?? []) as { id: string; name: string; status: string }[];
    },
    enabled: !!tenantId,
  });

  useEffect(() => {
    if (channels.length && !channels.some((c) => c.id === channelId)) setChannelId(channels[0].id);
    if (!channels.length) setChannelId("");
  }, [channels, channelId]);

  const { data: summary, isLoading } = useQuery({
    queryKey: ["waba-costs", channelId, period],
    queryFn: async () => {
      const { data, error } = await db.functions.invoke("waba-costs", { body: { action: "summary", channel_id: channelId, period } });
      if (error) throw error;
      return data.summary as CostSummary;
    },
    enabled: !!channelId,
  });

  useEffect(() => {
    if (!summary) return;
    setForm({
      currency: summary.currency,
      budget: summary.monthly_budget != null ? String(summary.monthly_budget) : "",
      freeLimit: String(summary.free_service_limit),
      block: summary.block_on_budget,
      prices: Object.fromEntries(Object.entries(summary.prices).map(([k, v]) => [k, String(v)])),
    });
  }, [summary]);

  const money = (v: number | null | undefined, digits = 2) =>
    `${(v ?? 0).toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: Math.max(digits, 4) })} ${summary?.currency ?? form.currency}`;

  const refresh = async () => {
    setRefreshing(true);
    const { data, error } = await db.functions.invoke("waba-costs", { body: { action: "refresh", channel_id: channelId, period } });
    setRefreshing(false);
    if (error) {
      toast.error("Não foi possível buscar na Meta", { description: error.message });
      return;
    }
    queryClient.setQueryData(["waba-costs", channelId, period], data.summary);
    toast.success("Custo real atualizado com os dados da Meta");
  };

  const save = async () => {
    setSaving(true);
    const { data, error } = await db.functions.invoke("waba-costs", {
      body: {
        action: "save",
        channel_id: channelId,
        period,
        currency: form.currency,
        monthly_budget: form.budget === "" ? null : Number(form.budget.replace(",", ".")),
        free_service_limit: Number(form.freeLimit || 0),
        block_on_budget: form.block,
        prices: Object.fromEntries(Object.entries(form.prices).map(([k, v]) => [k, Number(String(v).replace(",", ".")) || 0])),
      },
    });
    setSaving(false);
    if (error) {
      toast.error("Não foi possível salvar", { description: error.message });
      return;
    }
    queryClient.setQueryData(["waba-costs", channelId, period], data.summary);
    toast.success("Configurações de custo salvas");
  };

  const loading = tenantLoading || loadingChannels;

  return (
    <AppLayout>
      <div className="space-y-6 p-4 md:p-6">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <Coins className="h-6 w-6" /> Custos do WhatsApp oficial
            </h1>
            <p className="text-muted-foreground">
              Quanto a Meta cobra por número no mês, as respostas grátis que restam e o limite de gastos.
            </p>
          </div>
          {isSuperAdmin && tenants.length > 0 && (
            <TenantSelector tenants={tenants} value={tenantId} onChange={setSelectedTenantId} />
          )}
        </div>

        <Alert>
          <Info className="h-4 w-4" />
          <AlertTitle>Como a Meta cobra em 2026</AlertTitle>
          <AlertDescription className="space-y-1 text-sm">
            <p>Cada mensagem de modelo é cobrada pela categoria (marketing, utilidade ou autenticação). Modelos de utilidade dentro da janela de 24 h são grátis.</p>
            <p>Desde 1º de outubro de 2026 as respostas dentro da janela de 24 h são grátis só até 1.000 por número no mês. Depois disso, cada resposta é cobrada.</p>
            <p>Os disparos já conferem a janela: quem escreveu nas últimas 24 h recebe a mensagem livre, os demais recebem o modelo aprovado.</p>
          </AlertDescription>
        </Alert>

        {loading ? (
          <Skeleton className="h-40 w-full" />
        ) : channels.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center text-muted-foreground">
              Nenhum número do WhatsApp oficial (API da Meta) cadastrado. Os outros canais não têm cobrança por mensagem.
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="flex flex-wrap gap-3 items-end">
              <div className="min-w-[220px]">
                <Label>Número</Label>
                <Select value={channelId} onValueChange={setChannelId}>
                  <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                  <SelectContent>
                    {channels.map((c) => (
                      <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-[200px]">
                <Label>Mês</Label>
                <Select value={period} onValueChange={setPeriod}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {months.map((m) => (
                      <SelectItem key={m} value={m} className="capitalize">{monthLabel(m)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button variant="outline" onClick={refresh} disabled={refreshing || !channelId}>
                {refreshing ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <RefreshCw className="h-4 w-4 mr-2" />}
                Buscar custo real na Meta
              </Button>
            </div>

            {isLoading || !summary ? (
              <Skeleton className="h-40 w-full" />
            ) : (
              <>
                {summary.blocked && (
                  <Alert variant="destructive">
                    <AlertTriangle className="h-4 w-4" />
                    <AlertTitle>Limite de gastos atingido</AlertTitle>
                    <AlertDescription>Os disparos com modelo estão pausados. Aumente o limite abaixo ou retome no próximo mês.</AlertDescription>
                  </Alert>
                )}
                {summary.alerts.filter((a) => a !== "budget_100" || !summary.blocked).map((a) => (
                  <Alert key={a}>
                    <AlertTriangle className="h-4 w-4" />
                    <AlertDescription>{ALERT_TEXT[a] ?? a}</AlertDescription>
                  </Alert>
                ))}

                <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4">
                  <Card>
                    <CardHeader className="pb-2">
                      <CardDescription>Respostas grátis no mês</CardDescription>
                      <CardTitle className="text-2xl">{summary.service_used.toLocaleString("pt-BR")} / {summary.free_service_limit.toLocaleString("pt-BR")}</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <Progress value={summary.service_pct} />
                      <p className="text-xs text-muted-foreground mt-2">Restam {summary.service_left.toLocaleString("pt-BR")} respostas sem cobrança.</p>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardHeader className="pb-2">
                      <CardDescription>Mensagens cobradas</CardDescription>
                      <CardTitle className="text-2xl">{summary.total_billable.toLocaleString("pt-BR")}</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <p className="text-xs text-muted-foreground">De {summary.total_messages.toLocaleString("pt-BR")} mensagens com cobrança informada pela Meta.</p>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardHeader className="pb-2">
                      <CardDescription>Gasto do mês</CardDescription>
                      <CardTitle className="text-2xl">{money(summary.spent)}</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <p className="text-xs text-muted-foreground">
                        {summary.analytics ? `Valor real da Meta: ${money(summary.analytics.total_cost)}.` : "Estimado pela tabela de preços abaixo."} Estimativa: {money(summary.estimated_cost)}.
                      </p>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardHeader className="pb-2">
                      <CardDescription>Limite de gastos</CardDescription>
                      <CardTitle className="text-2xl">{summary.monthly_budget ? money(summary.monthly_budget) : "Sem limite"}</CardTitle>
                    </CardHeader>
                    <CardContent>
                      {summary.budget_pct != null ? (
                        <>
                          <Progress value={Math.min(100, summary.budget_pct)} />
                          <p className="text-xs text-muted-foreground mt-2">{summary.budget_pct}% usado.</p>
                        </>
                      ) : (
                        <p className="text-xs text-muted-foreground">Defina um limite para receber avisos em 80% e 100%.</p>
                      )}
                    </CardContent>
                  </Card>
                </div>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-lg">Por categoria</CardTitle>
                    <CardDescription>
                      Contadas pelo sistema a cada mensagem enviada (cada mensagem conta uma vez).
                      {summary.analytics_at && summary.analytics ? ` Dados da Meta de ${new Date(summary.analytics_at).toLocaleString("pt-BR")}.` : ""}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="overflow-x-auto">
                    {summary.categories.length === 0 && !summary.analytics ? (
                      <p className="text-sm text-muted-foreground">Nenhuma mensagem com cobrança neste mês.</p>
                    ) : (
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Categoria</TableHead>
                            <TableHead className="text-right">Mensagens</TableHead>
                            <TableHead className="text-right">Cobradas</TableHead>
                            <TableHead className="text-right">Preço</TableHead>
                            <TableHead className="text-right">Estimado</TableHead>
                            {summary.analytics && <TableHead className="text-right">Real (Meta)</TableHead>}
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {summary.categories.map((c) => {
                            const real = summary.analytics?.categories.find((a) => a.category === c.category);
                            return (
                              <TableRow key={c.category}>
                                <TableCell>{c.label}</TableCell>
                                <TableCell className="text-right">{c.messages.toLocaleString("pt-BR")}</TableCell>
                                <TableCell className="text-right">{c.billable.toLocaleString("pt-BR")}</TableCell>
                                <TableCell className="text-right">{money(c.price, 4)}</TableCell>
                                <TableCell className="text-right">{money(c.cost)}</TableCell>
                                {summary.analytics && <TableCell className="text-right">{real ? money(real.cost) : "-"}</TableCell>}
                              </TableRow>
                            );
                          })}
                          {summary.analytics?.categories
                            .filter((a) => !summary.categories.some((c) => c.category === a.category))
                            .map((a) => (
                              <TableRow key={`meta-${a.category}`}>
                                <TableCell>{a.label}</TableCell>
                                <TableCell className="text-right">{a.volume.toLocaleString("pt-BR")}</TableCell>
                                <TableCell className="text-right">-</TableCell>
                                <TableCell className="text-right">-</TableCell>
                                <TableCell className="text-right">-</TableCell>
                                <TableCell className="text-right">{money(a.cost)}</TableCell>
                              </TableRow>
                            ))}
                        </TableBody>
                      </Table>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-lg">Preços, limite e avisos</CardTitle>
                    <CardDescription>
                      Os preços padrão são aproximados para o Brasil. Confira na sua fatura da Meta e ajuste. Os administradores recebem e-mail em 80% e 100% da franquia e do limite.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
                      {PRICE_FIELDS.map((f) => (
                        <div key={f.key}>
                          <Label>{f.label} (por mensagem)</Label>
                          <Input
                            inputMode="decimal"
                            value={form.prices[f.key] ?? ""}
                            onChange={(e) => setForm({ ...form, prices: { ...form.prices, [f.key]: e.target.value } })}
                          />
                          <p className="text-xs text-muted-foreground mt-1">{f.hint}</p>
                        </div>
                      ))}
                    </div>
                    <div className="grid gap-4 grid-cols-1 sm:grid-cols-3">
                      <div>
                        <Label>Moeda</Label>
                        <Select value={form.currency} onValueChange={(v) => setForm({ ...form, currency: v })}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="USD">Dólar (USD)</SelectItem>
                            <SelectItem value="BRL">Real (BRL)</SelectItem>
                            <SelectItem value="EUR">Euro (EUR)</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div>
                        <Label>Limite de gastos no mês</Label>
                        <Input inputMode="decimal" placeholder="Sem limite" value={form.budget} onChange={(e) => setForm({ ...form, budget: e.target.value })} />
                      </div>
                      <div>
                        <Label>Respostas grátis por mês</Label>
                        <Input inputMode="numeric" value={form.freeLimit} onChange={(e) => setForm({ ...form, freeLimit: e.target.value.replace(/\D/g, "") })} />
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <Switch id="block" checked={form.block} onCheckedChange={(v) => setForm({ ...form, block: v })} />
                      <Label htmlFor="block" className="font-normal">Pausar disparos com modelo quando o limite de gastos for atingido</Label>
                    </div>
                    <Button onClick={save} disabled={saving}>
                      {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}
                      Salvar
                    </Button>
                  </CardContent>
                </Card>
              </>
            )}
          </>
        )}
      </div>
    </AppLayout>
  );
}
