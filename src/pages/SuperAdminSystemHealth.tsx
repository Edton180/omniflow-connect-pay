/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Super admin › Saúde do sistema: disco, memória, CPU, banco e fila; guardião do disco; prazos de
 * retenção dos dados (0 = guardar para sempre) e afinação do servidor para o hardware atual.
 */
import { useCallback, useEffect, useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { Archive, Cpu, Database, Gauge, HardDrive, HeartPulse, ListOrdered, Loader2, MemoryStick, RefreshCw, ShieldAlert, Terminal, Trash2, Wrench } from "lucide-react";
import { db } from "@/lib/db";

type Settings = {
  retention_media_days: number;
  retention_messages_days: number;
  retention_webhook_logs_days: number;
  retention_failed_jobs_days: number;
  guardian_alert_percent: number;
  guardian_emergency_percent: number;
  hardware_auto_tune: boolean;
};

type Tuning = Record<string, number>;

type Health = {
  at: string;
  agent_available: boolean;
  settings: Settings;
  disk: { total: number; free: number; used_percent: number | null; inodes_percent: number | null };
  memory: { total: number | null; available: number | null; used_percent: number | null };
  cpu: { cores: number; load: number[] };
  database: { size?: number; tables?: { name: string; rows: number; bytes: number }[]; innodb_buffer_pool_size?: number; max_connections?: number; error?: string };
  queue: { pending: number | null; failed: number | null; oldest_pending_seconds: number | null };
  storage: { media: number; logs: number; backups: number };
  hardware: { cores: number; memory: number; disk: number; changed: boolean; last_applied: { tuning?: Tuning; applied_at?: string } | null; agent_status: { state: string; message: string; updated_at?: string } | null };
  tuning: Tuning;
  guardian: { at: string; level: "ok" | "alert" | "emergency"; message: string } | null;
  retention: { at: string; result: Record<string, number>; emergency: boolean } | null;
};

const bytes = (n?: number | null) => {
  if (!n) return "0 B";
  const u = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  return `${(n / 1024 ** i).toFixed(i > 1 ? 1 : 0)} ${u[i]}`;
};
const when = (s?: string | null) => (s ? new Date(s).toLocaleString() : "nunca");

const tuningRows: [string, string][] = [
  ["php_max_children", "Processos do PHP"],
  ["db_buffer_pool_mb", "Cache do banco (MB)"],
  ["db_max_connections", "Conexões do banco"],
  ["queue_workers", "Workers da fila"],
];

const retentionFields: [keyof Settings, string, string][] = [
  ["retention_media_days", "Mídias das conversas", "O arquivo é apagado e a mensagem continua, com o aviso \"Mídia expirada\"."],
  ["retention_messages_days", "Mensagens de atendimentos fechados", "Atendimentos abertos nunca perdem mensagens."],
  ["retention_webhook_logs_days", "Registros de webhooks processados", "Webhooks com erro ficam para reenvio."],
  ["retention_failed_jobs_days", "Falhas da fila", "Envios que falharam e já foram registrados."],
];

function Meter({ icon: Icon, label, percent, detail }: { icon: typeof HardDrive; label: string; percent: number | null; detail: string }) {
  const p = percent ?? 0;
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardDescription className="flex items-center gap-2"><Icon className="h-4 w-4" />{label}</CardDescription>
        <CardTitle className="text-2xl">{percent === null ? "—" : `${p}%`}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        <Progress value={p} className={p >= 90 ? "[&>div]:bg-destructive" : p >= 80 ? "[&>div]:bg-yellow-500" : ""} />
        <p className="text-xs text-muted-foreground">{detail}</p>
      </CardContent>
    </Card>
  );
}

export default function SuperAdminSystemHealth() {
  const { toast } = useToast();
  const [data, setData] = useState<Health | null>(null);
  const [form, setForm] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const call = useCallback(async (body: Record<string, unknown>) => {
    const { data, error } = await db.functions.invoke("system-health", { body });
    if (error || data?.success === false) throw new Error(error?.message || data?.error || "Falha na operação");
    return data;
  }, []);

  const load = useCallback(async (fresh = false) => {
    setLoading(true);
    try {
      const res = (await call({ action: "details", fresh })) as Health;
      setData(res);
      setForm((f) => f ?? res.settings);
    } catch (e) {
      toast({ title: "Não foi possível ler a saúde do sistema", description: (e as Error).message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [call, toast]);

  useEffect(() => { load(); }, [load]);

  const agentBusy = ["pending", "running"].includes(data?.hardware.agent_status?.state || "");
  useEffect(() => {
    if (!agentBusy) return;
    const t = setInterval(() => load(true), 5000);
    return () => clearInterval(t);
  }, [agentBusy, load]);

  const run = async (key: string, body: Record<string, unknown>, ok: string) => {
    setBusy(key);
    try {
      const res = await call(body);
      if (res?.settings) setForm(res.settings);
      toast({ title: ok });
      await load(true);
    } catch (e) {
      toast({ title: "Erro", description: (e as Error).message, variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  const setNum = (k: keyof Settings, v: string) => form && setForm({ ...form, [k]: Math.max(0, Number(v) || 0) });

  return (
    <AppLayout>
      <div className="space-y-6 p-4 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold"><HeartPulse className="h-6 w-6" />Saúde do sistema</h1>
            <p className="text-sm text-muted-foreground">Recursos do servidor, guardião do disco, retenção dos dados e afinação para o hardware.</p>
          </div>
          <Button variant="outline" onClick={() => load(true)} disabled={loading}>
            {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}Atualizar
          </Button>
        </div>

        {!data ? (
          <div className="flex justify-center py-16"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>
        ) : (
          <>
            {data.guardian && data.guardian.level !== "ok" && (
              <Alert variant={data.guardian.level === "emergency" ? "destructive" : "default"}>
                <ShieldAlert className="h-4 w-4" />
                <AlertTitle>{data.guardian.level === "emergency" ? "Disco quase cheio" : "Atenção ao disco"}</AlertTitle>
                <AlertDescription>{data.guardian.message} (verificado em {when(data.guardian.at)})</AlertDescription>
              </Alert>
            )}

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Meter icon={HardDrive} label="Disco" percent={data.disk.used_percent} detail={`${bytes(data.disk.free)} livres de ${bytes(data.disk.total)}${data.disk.inodes_percent !== null ? ` · inodes ${data.disk.inodes_percent}%` : ""}`} />
              <Meter icon={MemoryStick} label="Memória" percent={data.memory.used_percent} detail={`${bytes(data.memory.available)} livres de ${bytes(data.memory.total)}`} />
              <Meter icon={Cpu} label="Carga da CPU" percent={Math.min(100, Math.round(((data.cpu.load[0] || 0) / data.cpu.cores) * 100))} detail={`${data.cpu.cores} núcleo(s) · carga ${data.cpu.load.join(" / ")}`} />
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription className="flex items-center gap-2"><ListOrdered className="h-4 w-4" />Fila de envios</CardDescription>
                  <CardTitle className="text-2xl">{data.queue.pending ?? "—"}</CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground space-y-1">
                  <p>pendentes · {data.queue.failed ?? 0} falha(s) registradas</p>
                  {!!data.queue.oldest_pending_seconds && data.queue.oldest_pending_seconds > 600 && <Badge variant="destructive">Mais antigo há {Math.round(data.queue.oldest_pending_seconds / 60)} min</Badge>}
                </CardContent>
              </Card>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-lg"><Database className="h-5 w-5" />Banco e arquivos</CardTitle>
                  <CardDescription>
                    Banco: {bytes(data.database.size)} · mídias {bytes(data.storage.media)} · logs {bytes(data.storage.logs)} · backups {bytes(data.storage.backups)}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {data.database.error ? (
                    <p className="text-sm text-destructive">{data.database.error}</p>
                  ) : (
                    <Table>
                      <TableHeader><TableRow><TableHead>Tabela</TableHead><TableHead className="text-right">Linhas</TableHead><TableHead className="text-right">Tamanho</TableHead></TableRow></TableHeader>
                      <TableBody>
                        {(data.database.tables || []).map((t) => (
                          <TableRow key={t.name}><TableCell className="font-mono text-xs">{t.name}</TableCell><TableCell className="text-right">{t.rows.toLocaleString()}</TableCell><TableCell className="text-right">{bytes(t.bytes)}</TableCell></TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-lg"><Gauge className="h-5 w-5" />Afinação para o hardware</CardTitle>
                  <CardDescription>
                    PHP, banco e fila ajustados à memória e aos núcleos. {data.hardware.changed && <Badge className="ml-1">Hardware mudou</Badge>}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <Table>
                    <TableHeader><TableRow><TableHead>Item</TableHead><TableHead className="text-right">Recomendado</TableHead><TableHead className="text-right">Aplicado</TableHead></TableRow></TableHeader>
                    <TableBody>
                      {tuningRows.map(([k, label]) => (
                        <TableRow key={k}><TableCell>{label}</TableCell><TableCell className="text-right">{data.tuning[k]}</TableCell><TableCell className="text-right">{data.hardware.last_applied?.tuning?.[k] ?? "—"}</TableCell></TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  {data.hardware.agent_status && (
                    <p className="text-sm text-muted-foreground">
                      {agentBusy && <Loader2 className="mr-1 inline h-3 w-3 animate-spin" />}
                      {data.hardware.agent_status.message} ({when(data.hardware.agent_status.updated_at)})
                    </p>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Switch id="autotune" checked={!!form?.hardware_auto_tune} onCheckedChange={(v) => form && setForm({ ...form, hardware_auto_tune: v })} />
                      <Label htmlFor="autotune" className="text-sm">Reajustar sozinho após upgrade da VPS</Label>
                    </div>
                    <Button onClick={() => run("tune", { action: "tune" }, "Afinação pedida: o servidor aplica em até 1 minuto")} disabled={!data.agent_available || agentBusy || busy === "tune"}>
                      {busy === "tune" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Wrench className="mr-2 h-4 w-4" />}Aplicar afinação
                    </Button>
                  </div>
                  {!data.agent_available && <p className="text-xs text-muted-foreground">Na hospedagem compartilhada, PHP e banco são controlados pela hospedagem.</p>}
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg"><Archive className="h-5 w-5" />Retenção dos dados</CardTitle>
                <CardDescription>
                  Prazo em dias (0 = guardar para sempre). A limpeza roda todo dia às 03:30, em lotes pequenos, sem travar o sistema.
                  Última: {when(data.retention?.at)}{data.retention && ` · ${data.retention.result.media || 0} mídia(s), ${data.retention.result.messages || 0} mensagem(ns), ${data.retention.result.webhook_logs || 0} registro(s)`}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {form && (
                  <div className="grid gap-4 md:grid-cols-2">
                    {retentionFields.map(([k, label, hint]) => (
                      <div key={k} className="space-y-1">
                        <Label htmlFor={k}>{label}</Label>
                        <Input id={k} type="number" min={0} value={Number(form[k])} onChange={(e) => setNum(k, e.target.value)} />
                        <p className="text-xs text-muted-foreground">{hint}</p>
                      </div>
                    ))}
                    <div className="space-y-1">
                      <Label htmlFor="alert">Alerta do guardião (% do disco)</Label>
                      <Input id="alert" type="number" min={50} max={98} value={form.guardian_alert_percent} onChange={(e) => setNum("guardian_alert_percent", e.target.value)} />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="emergency">Emergência (% do disco)</Label>
                      <Input id="emergency" type="number" min={51} max={99} value={form.guardian_emergency_percent} onChange={(e) => setNum("guardian_emergency_percent", e.target.value)} />
                      <p className="text-xs text-muted-foreground">Na emergência, o guardião apaga logs antigos e encurta só os prazos de registros. Conversas e conexões nunca são apagadas por ele.</p>
                    </div>
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => form && run("save", { action: "settings", settings: form }, "Configuração salva")} disabled={busy === "save"}>
                    {busy === "save" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Salvar
                  </Button>
                  <Button variant="outline" onClick={() => run("prune", { action: "prune" }, "Limpeza iniciada")} disabled={busy === "prune"}>
                    <Trash2 className="mr-2 h-4 w-4" />Limpar agora
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle className="flex items-center gap-2 text-lg"><Terminal className="h-5 w-5" />Pelo terminal</CardTitle></CardHeader>
              <CardContent className="space-y-1 font-mono text-xs">
                <p>php artisan system:guardian</p>
                <p>php artisan data:prune</p>
                <p>sudo bash scripts/otimizar-hardware.sh mostrar | aplicar</p>
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </AppLayout>
  );
}
