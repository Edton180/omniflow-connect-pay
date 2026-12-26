import { useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Loader2, Megaphone } from "lucide-react";
import { db } from "@/lib/db";
import { PLATFORM_LABEL } from "@/lib/origin";
import { AdAccountsCard } from "@/components/marketing/AdAccountsCard";

interface Metrics {
  tickets: number;
  leads: number;
  won: number;
  revenue: number;
  spend: number;
  clicks: number;
  impressions: number;
  cost_per_ticket: number | null;
  cpl: number | null;
  roas: number | null;
  ctr: number | null;
}
interface Row extends Metrics {
  platform: string;
  campaign: string | null;
  ad?: string | null;
  adset?: string | null;
  source?: string | null;
  ads?: number;
}
export interface AdsReport {
  days: number;
  tickets_total: number;
  tickets_with_origin: number;
  totals: Metrics;
  platforms: Row[];
  campaigns: Row[];
  ads: Row[];
  accounts: number;
  accounts_with_error: number;
  currency: string;
  synced_at: string | null;
}

/** Relatórios › Anúncios: atendimentos e cards por campanha e anúncio, com investimento, CPL e ROAS. */
export function AdsReportPanel({ tenantId, days }: { tenantId: string | undefined | null; days: number }) {
  const [platform, setPlatform] = useState("all");
  const [data, setData] = useState<AdsReport | null>(null);
  const [loading, setLoading] = useState(true);
  const load = useCallback(() => {
    if (!tenantId) return;
    setLoading(true);
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    db.functions
      .invoke("ads-report", { body: { tenantId, days, tz, platform: platform === "all" ? null : platform } })
      .then(({ data: r, error }) => setData(error || !r?.success ? null : (r as AdsReport)))
      .finally(() => setLoading(false));
  }, [tenantId, days, platform]);
  useEffect(load, [load]);

  const money = (v: number | null | undefined) =>
    v == null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: data?.currency || "BRL" });
  const roas = (v: number | null) => (v == null ? "—" : `${v.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}x`);
  const t = data?.totals;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          De onde vieram as conversas e os cards do CRM no período, com o investimento das contas de anúncio conectadas.
        </p>
        <Select value={platform} onValueChange={setPlatform}>
          <SelectTrigger className="w-48" aria-label="Plataforma"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas as plataformas</SelectItem>
            <SelectItem value="meta">Meta Ads</SelectItem>
            <SelectItem value="google">Google Ads</SelectItem>
            <SelectItem value="other">Outras origens</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {loading && !data ? (
        <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      ) : !data || !t ? (
        <p className="py-8 text-center text-sm text-muted-foreground">Não foi possível carregar o relatório de anúncios.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
            <Kpi title="Investimento" value={money(t.spend)} hint={data.accounts ? "das contas conectadas" : "conecte uma conta abaixo"} />
            <Kpi title="Conversas de anúncio" value={String(t.tickets)} hint={`de ${data.tickets_total} no período`} />
            <Kpi title="Custo por conversa" value={money(t.cost_per_ticket)} hint="investimento ÷ conversas" />
            <Kpi title="Cards no CRM" value={String(t.leads)} hint={`${t.won} ganho(s)`} />
            <Kpi title="Custo por card (CPL)" value={money(t.cpl)} hint="investimento ÷ cards" />
            <Kpi title="Retorno (ROAS)" value={roas(t.roas)} hint={`vendas ${money(t.revenue)}`} />
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Campanhas</CardTitle>
              <CardDescription>Soma dos anúncios de cada campanha. Vendas = valor dos cards ganhos com essa origem.</CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <MetricsTable rows={data.campaigns} money={money} roas={roas} first="Campanha" />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Anúncios</CardTitle>
              <CardDescription>Cada anúncio com as conversas que abriu. Anúncios do Meta chegam pelo clique para o WhatsApp; os do Google e do site, pela UTM.</CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <MetricsTable rows={data.ads} money={money} roas={roas} first="Anúncio" />
            </CardContent>
          </Card>
        </>
      )}

      <AdAccountsCard tenantId={tenantId} onChanged={load} />
    </div>
  );
}

function Kpi({ title, value, hint }: { title: string; value: string; hint: string }) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-xs text-muted-foreground">{title}</p>
        <p className="mt-1 text-xl font-semibold">{value}</p>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </CardContent>
    </Card>
  );
}

function MetricsTable({ rows, money, roas, first }: { rows: Row[]; money: (v: number | null) => string; roas: (v: number | null) => string; first: string }) {
  if (!rows.length) {
    return (
      <div className="flex flex-col items-center gap-2 py-8 text-center text-sm text-muted-foreground">
        <Megaphone className="h-6 w-6" aria-hidden />
        Nenhuma conversa de anúncio no período.
      </div>
    );
  }
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{first}</TableHead>
          <TableHead className="text-right">Investimento</TableHead>
          <TableHead className="text-right">Cliques</TableHead>
          <TableHead className="text-right">Conversas</TableHead>
          <TableHead className="text-right">Custo/conversa</TableHead>
          <TableHead className="text-right">Cards</TableHead>
          <TableHead className="text-right">CPL</TableHead>
          <TableHead className="text-right">Vendas</TableHead>
          <TableHead className="text-right">ROAS</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r, i) => (
          <TableRow key={i}>
            <TableCell className="max-w-72">
              <div className="flex items-center gap-2">
                <Badge variant="outline" className="shrink-0 text-[10px]">{PLATFORM_LABEL[r.platform] || r.platform}</Badge>
                <span className="truncate">{(first === "Anúncio" ? r.ad : r.campaign) || "Sem nome"}</span>
              </div>
              {first === "Anúncio" && r.campaign && <p className="truncate text-xs text-muted-foreground">{r.campaign}{r.adset ? ` › ${r.adset}` : ""}</p>}
            </TableCell>
            <TableCell className="text-right">{r.spend ? money(r.spend) : "—"}</TableCell>
            <TableCell className="text-right">{r.clicks || "—"}</TableCell>
            <TableCell className="text-right">{r.tickets}</TableCell>
            <TableCell className="text-right">{money(r.cost_per_ticket)}</TableCell>
            <TableCell className="text-right">{r.leads}</TableCell>
            <TableCell className="text-right">{money(r.cpl)}</TableCell>
            <TableCell className="text-right">{r.revenue ? money(r.revenue) : "—"}</TableCell>
            <TableCell className="text-right font-medium">{roas(r.roas)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
