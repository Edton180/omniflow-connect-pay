/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Chamadas: discador do softphone, chamadas em andamento e histórico de voz e vídeo do
 * WhatsApp (API WhatsApp BOB e WhatsApp oficial). O áudio só é gravado com a gravação ligada no canal.
 */
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { PhoneCall, Phone, Video, Activity, PhoneIncoming, PhoneOutgoing, PhoneMissed, Loader2, MessageSquare } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/hooks/useLanguage";
import { db } from "@/lib/db";
import { api } from "@/lib/api";
import { toast } from "sonner";
import { formatDuration, preparePhone } from "@/lib/callsRtc";
import { callTime, useCalls, type CallRow } from "@/components/calls/CallsProvider";
import { CallDetailsDialog, type TranscriptLine } from "@/components/calls/CallDetailsDialog";

const STATUS_VARIANT: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  ringing: "secondary", connected: "default", ended: "outline", missed: "destructive", rejected: "secondary", failed: "destructive",
};

export default function Calls() {
  const { effectiveTenantId, isSuperAdmin } = useAuth();
  const { t, language } = useLanguage();
  const calls = useCalls();
  const tr = (key: string) => t(`calls.${key}`);
  const [channelId, setChannelId] = useState("");
  const [phone, setPhone] = useState("");
  const [status, setStatus] = useState("all");
  const [rows, setRows] = useState<(CallRow & { duration_seconds?: number; recording_url?: string | null; transcript?: TranscriptLine[] | null; user?: { full_name: string | null } | null })[]>([]);
  const [loading, setLoading] = useState(true);
  const callChannels = (calls?.channels || []).filter((c) => c.calls_enabled);
  // Canais da BOB com as chamadas desligadas: liga daqui mesmo, sem procurar em Canais › Conexão
  const offChannels = (calls?.channels || []).filter((c) => !c.calls_enabled && c.provider !== "meta");
  const [enabling, setEnabling] = useState<string | null>(null);
  const enableCalls = async (id: string) => {
    setEnabling(id);
    try {
      await api(`/channels/${id}/whatsapp-bob/calls`, { method: "PUT", body: { enabled: true } });
      toast.success(t("calls.enabledNow"));
      await calls?.refreshChannels();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setEnabling(null);
    }
  };

  // Teste sem ligar para ninguém: o áudio deste navegador chega à porta das chamadas da BOB?
  const [testing, setTesting] = useState(false);
  const testCalls = async () => {
    if (!channelId) return;
    setTesting(true);
    let close = () => {};
    try {
      const { iceServers } = await api<{ iceServers: RTCIceServer[] }>(`/calls/ice-servers?channel_id=${encodeURIComponent(channelId)}`);
      const { phone, sdp } = await preparePhone(iceServers || [], false, () => undefined, () => undefined);
      close = phone.close;
      const res = await api<{ sdp: string }>("/calls/test", { method: "POST", body: { channel_id: channelId, sdp } });
      await phone.pc.setRemoteDescription({ type: "answer", sdp: res.sdp });
      const okConn = await new Promise<boolean>((done) => {
        const check = () => {
          if (phone.pc.connectionState === "connected") done(true);
          else if (phone.pc.connectionState === "failed") done(false);
        };
        phone.pc.addEventListener("connectionstatechange", check);
        check();
        setTimeout(() => done(phone.pc.connectionState === "connected"), 12000);
      });
      if (okConn) toast.success(tr("testOk"));
      else toast.error(tr("testFail"), { duration: 15000 });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      close();
      setTesting(false);
    }
  };

  useEffect(() => {
    if (!channelId && callChannels[0]) setChannelId(callChannels[0].id);
  }, [channelId, callChannels]);

  // Ao abrir a página, confere os canais de novo (as chamadas podem ter sido ligadas agora)
  const refreshCallChannels = calls?.refreshChannels;
  useEffect(() => {
    refreshCallChannels?.();
  }, [refreshCallChannels]);

  const load = useCallback(async () => {
    if (!effectiveTenantId) return;
    setLoading(true);
    // Super admin: histórico de todas as empresas (os canais dele também são de todas)
    let q = db.from("calls").select("*, user:profiles!calls_user_id_fkey(full_name)");
    if (!isSuperAdmin) q = q.eq("tenant_id", effectiveTenantId);
    if (status !== "all") q = q.eq("status", status);
    const { data } = await q.order("started_at", { ascending: false }).limit(100);
    setRows((data as typeof rows) || []);
    setLoading(false);
  }, [effectiveTenantId, status, isSuperAdmin]);

  useEffect(() => {
    load();
  }, [load]);

  // Atualiza o histórico quando uma chamada da empresa muda (tocando, atendida, encerrada)
  useEffect(() => {
    if (!effectiveTenantId) return;
    const channel = db.channel(`calls-history-${effectiveTenantId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "calls", ...(isSuperAdmin ? {} : { filter: `tenant_id=eq.${effectiveTenantId}` }) }, () => load())
      .subscribe();
    return () => {
      db.removeChannel(channel);
    };
  }, [effectiveTenantId, load, isSuperAdmin]);

  const fmt = (v: string | null) => (v ? new Date(callTime(v)).toLocaleString(language.code) : "");
  const digits = phone.replace(/\D/g, "");
  const canDial = !!calls && !!channelId && digits.length >= 8 && !calls.active && !calls.busy;
  // WhatsApp oficial: só voz, e o teste de porta é da BOB
  const official = callChannels.find((c) => c.id === channelId)?.provider === "meta";

  return (
    <AppLayout>
      <div className="mx-auto max-w-5xl space-y-6 p-4 md:p-8">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold"><PhoneCall className="h-6 w-6" />{tr("pageTitle")}</h1>
          <p className="text-sm text-muted-foreground">{tr("pageDesc")}</p>
        </div>

        <Card>
          <CardHeader><CardTitle className="text-base">{tr("dial")}</CardTitle></CardHeader>
          <CardContent>
            {callChannels.length === 0 && offChannels.length > 0 ? (
              <div className="space-y-2" data-testid="calls-off-channels">
                <p className="text-sm text-muted-foreground">{tr("offChannels")}</p>
                {offChannels.map((c) => (
                  <div key={c.id} className="flex items-center justify-between gap-3 rounded-md border p-2">
                    <span className="text-sm font-medium">{c.name}</span>
                    <Button size="sm" disabled={!!enabling} onClick={() => enableCalls(c.id)}>
                      {enabling === c.id ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <PhoneCall className="mr-1 h-4 w-4" />}
                      {tr("enableCalls")}
                    </Button>
                  </div>
                ))}
              </div>
            ) : callChannels.length === 0 ? (
              <p className="text-sm text-muted-foreground">{tr("noChannels")}</p>
            ) : (
              <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); if (canDial) calls!.start(channelId, digits, false); }}>
                <div className="min-w-[180px] flex-1 space-y-1">
                  <Label>{tr("channel")}</Label>
                  <Select value={channelId} onValueChange={setChannelId}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{callChannels.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="min-w-[180px] flex-1 space-y-1">
                  <Label htmlFor="call-phone">{tr("number")}</Label>
                  <Input id="call-phone" inputMode="tel" placeholder="5511999998888" value={phone} onChange={(e) => setPhone(e.target.value)} />
                </div>
                <Button type="submit" disabled={!canDial}><Phone className="mr-1 h-4 w-4" />{tr("voiceCall")}</Button>
                {!official && <Button type="button" variant="outline" disabled={!canDial} onClick={() => calls!.start(channelId, digits, true)}><Video className="mr-1 h-4 w-4" />{tr("videoCall")}</Button>}
                {!official && <Button type="button" variant="ghost" disabled={!channelId || testing || !!calls?.active} onClick={testCalls} data-testid="calls-test">
                  {testing ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Activity className="mr-1 h-4 w-4" />}{tr("testCalls")}
                </Button>}
              </form>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
            <CardTitle className="text-base">{tr("history")}</CardTitle>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger className="w-48" aria-label={tr("filter")}><SelectValue /></SelectTrigger>
              <SelectContent>
                {["all", "missed", "failed", "ended", "rejected", "connected", "ringing"].map((s) => <SelectItem key={s} value={s}>{tr(`status.${s}`)}</SelectItem>)}
              </SelectContent>
            </Select>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
            ) : rows.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">{tr("empty")}</p>
            ) : (
              <ul className="divide-y" data-testid="calls-history">
                {rows.map((c) => {
                  const Icon = c.status === "missed" ? PhoneMissed : c.direction === "outbound" ? PhoneOutgoing : PhoneIncoming;
                  return (
                    <li key={c.id} className="flex flex-wrap items-center gap-3 py-3">
                      <Icon className={`h-5 w-5 ${c.status === "missed" ? "text-destructive" : "text-muted-foreground"}`} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{c.contact_name || `+${c.phone}`} {c.is_video ? <Video className="ml-1 inline h-3.5 w-3.5 text-muted-foreground" /> : null}</p>
                        <p className="text-xs text-muted-foreground">
                          +{c.phone} · {fmt(c.started_at)}{c.user?.full_name ? ` · ${c.user.full_name}` : ""}
                        </p>
                        {c.status === "failed" && c.reason === "browser_unreachable" && <p className="text-xs text-destructive">{tr("browserUnreachable")}</p>}
                      </div>
                      {!!c.duration_seconds && <span className="text-sm tabular-nums text-muted-foreground">{formatDuration(c.duration_seconds)}</span>}
                      <Badge variant={STATUS_VARIANT[c.status] || "outline"}>{tr(`status.${c.status}`)}</Badge>
                      {(c.recording_url || (Array.isArray(c.transcript) && c.transcript.length > 0)) && (
                        <CallDetailsDialog title={`${c.contact_name || `+${c.phone}`} · ${fmt(c.started_at)}`} recordingUrl={c.recording_url} transcript={c.transcript} />
                      )}
                      {c.ticket_id && (
                        <Button asChild size="icon" variant="ghost" aria-label={tr("openTicket")} title={tr("openTicket")}>
                          <Link to={`/tickets/${c.ticket_id}`}><MessageSquare className="h-4 w-4" /></Link>
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
