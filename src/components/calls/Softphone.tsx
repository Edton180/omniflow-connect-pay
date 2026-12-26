/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Janela flutuante do softphone: chamadas tocando (atender ou recusar), transferências
 * recebidas e a chamada deste navegador (tempo, microfone, câmera, transferir e desligar).
 */
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Mic, MicOff, Phone, PhoneForwarded, PhoneIncoming, PhoneOff, PhoneOutgoing, Video, VideoOff, Minimize2, Maximize2, MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { db } from "@/lib/db";
import { useLanguage } from "@/hooks/useLanguage";
import { formatDuration } from "@/lib/callsRtc";
import { callTime, useCalls, type CallRow } from "./CallsProvider";

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

function MediaBox({ stream, muted, className }: { stream: MediaStream | null; muted?: boolean; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream;
  }, [stream]);
  return <video ref={ref} autoPlay playsInline muted={muted} className={className} />;
}

function RemoteAudio({ stream }: { stream: MediaStream | null }) {
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream;
  }, [stream]);
  return <audio ref={ref} autoPlay className="hidden" />;
}

export function Softphone() {
  const calls = useCalls();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [small, setSmall] = useState(false);
  const [agents, setAgents] = useState<{ id: string; full_name: string | null }[]>([]);
  const [transferTo, setTransferTo] = useState("");
  const activeRow = calls?.activeRow ?? null;
  const official = activeRow?.provider === "meta";
  const now = useNow(!!calls?.active || !!calls?.calls.length);

  const tenantId = activeRow?.tenant_id;
  useEffect(() => {
    if (!tenantId) return;
    db.from("profiles").select("id, full_name").eq("tenant_id", tenantId).order("full_name")
      .then(({ data }) => setAgents((data as { id: string; full_name: string | null }[]) || []));
  }, [tenantId]);

  if (!calls || !calls.enabled) return null;
  const tr = (key: string) => t(`calls.${key}`);
  const { active, me, busy } = calls;
  const name = (c: CallRow) => c.contact_name || `+${c.phone}`;
  const agentName = (id: string | null) => agents.find((a) => a.id === id)?.full_name || tr("agent");

  const incoming = active ? [] : calls.calls.filter((c) => c.status === "ringing" && c.direction === "inbound" && !c.user_id && calls.canReceive(c.channel_id)).slice(0, 3);
  const transfers = active ? [] : calls.calls.filter((c) => c.status === "connected" && c.transfer_to === me);
  if (!active && !incoming.length && !transfers.length) return null;

  const since = activeRow?.status === "connected" ? callTime(activeRow.answered_at) || callTime(activeRow.started_at) : 0;
  const hasRemoteVideo = !!active?.remote?.getVideoTracks().length && (activeRow?.is_video || active?.camera);
  const showVideo = !!active && (hasRemoteVideo || active.camera) && !small;
  const statusLabel = activeRow?.status === "connected" ? tr("connected") : activeRow?.direction === "outbound" ? tr("calling") : tr("connecting");

  return (
    <div className="fixed bottom-4 right-4 z-[60] flex w-[min(360px,calc(100vw-2rem))] flex-col gap-3" aria-live="polite">
      {incoming.map((c) => (
        <div key={c.id} role="alertdialog" aria-label={c.is_video ? tr("incomingVideo") : tr("incoming")} className="rounded-xl border bg-card p-4 shadow-xl">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 animate-pulse items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600">
              {c.is_video ? <Video className="h-5 w-5" /> : <PhoneIncoming className="h-5 w-5" />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted-foreground">{c.is_video ? tr("incomingVideo") : tr("incoming")}</p>
              <p className="truncate font-semibold">{name(c)}</p>
              <p className="truncate text-xs text-muted-foreground">+{c.phone} · {calls.channels.find((ch) => ch.id === c.channel_id)?.name}</p>
            </div>
          </div>
          <div className="mt-3 flex gap-2">
            <Button size="sm" className="flex-1 bg-emerald-600 text-white hover:bg-emerald-700" disabled={busy} onClick={() => calls.answer(c, false)}>
              <Phone className="mr-1 h-4 w-4" />{tr("answer")}
            </Button>
            {c.is_video && (
              <Button size="sm" variant="outline" disabled={busy} onClick={() => calls.answer(c, true)} aria-label={tr("answerVideo")} title={tr("answerVideo")}>
                <Video className="h-4 w-4" />
              </Button>
            )}
            <Button size="sm" variant="destructive" disabled={busy} onClick={() => calls.reject(c)}>
              <PhoneOff className="mr-1 h-4 w-4" />{tr("reject")}
            </Button>
          </div>
        </div>
      ))}

      {transfers.map((c) => (
        <div key={c.id} role="alertdialog" className="rounded-xl border bg-card p-4 shadow-xl">
          <p className="text-xs text-muted-foreground">{tr("transferIncoming")}</p>
          <p className="truncate font-semibold">{name(c)}</p>
          <Button size="sm" className="mt-3 w-full" disabled={busy} onClick={() => calls.take(c)}>
            <PhoneForwarded className="mr-1 h-4 w-4" />{tr("take")}
          </Button>
        </div>
      ))}

      {active && (
        <div className="overflow-hidden rounded-xl border bg-card shadow-2xl" role="region" aria-label={tr("title")}>
          <RemoteAudio stream={active.remote} />
          <div className="flex items-center gap-3 p-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 text-primary">
              {activeRow?.direction === "outbound" ? <PhoneOutgoing className="h-4 w-4" /> : <PhoneIncoming className="h-4 w-4" />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{activeRow ? name(activeRow) : "…"}</p>
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Badge variant={activeRow?.status === "connected" ? "default" : "secondary"} className="px-1.5 py-0 text-[10px]">{statusLabel}</Badge>
                {since > 0 && <span className="tabular-nums">{formatDuration((now - since) / 1000)}</span>}
              </div>
            </div>
            {activeRow?.ticket_id && (
              <Button size="icon" variant="ghost" onClick={() => navigate(`/tickets/${activeRow.ticket_id}`, { state: { from: "softphone" } })} aria-label={tr("openTicket")} title={tr("openTicket")}>
                <MessageSquare className="h-4 w-4" />
              </Button>
            )}
            <Button size="icon" variant="ghost" onClick={() => setSmall((s) => !s)} aria-label={small ? tr("expand") : tr("minimize")} title={small ? tr("expand") : tr("minimize")}>
              {small ? <Maximize2 className="h-4 w-4" /> : <Minimize2 className="h-4 w-4" />}
            </Button>
          </div>

          {showVideo && (
            <div className="relative aspect-video bg-black">
              <MediaBox stream={hasRemoteVideo ? active.remote : null} muted className="h-full w-full object-contain" />
              {active.camera && <MediaBox stream={active.phone.stream} muted className="absolute bottom-2 right-2 h-20 w-28 rounded-md border border-white/40 object-cover" />}
            </div>
          )}

          {!small && activeRow?.transfer_to && (
            <p className="px-3 pb-2 text-xs text-muted-foreground">{tr("transferWaiting").replace("{name}", agentName(activeRow.transfer_to))}</p>
          )}

          <div className="flex items-center gap-2 border-t p-3">
            <Button size="icon" variant={active.muted ? "destructive" : "outline"} disabled={busy} onClick={calls.toggleMute}
              aria-pressed={active.muted} aria-label={active.muted ? tr("unmute") : tr("mute")} title={active.muted ? tr("unmute") : tr("mute")}>
              {active.muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </Button>
            {!official && <Button size="icon" variant={active.camera ? "default" : "outline"} disabled={busy || activeRow?.status !== "connected"} onClick={calls.toggleCamera}
              aria-pressed={active.camera} aria-label={active.camera ? tr("cameraOff") : tr("cameraOn")} title={active.camera ? tr("cameraOff") : tr("cameraOn")}>
              {active.camera ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
            </Button>}
            {/* Na API oficial a ligação fica com quem atendeu: a Meta não passa o áudio para outro navegador */}
            {!small && !official && activeRow?.status === "connected" && (
              <div className="flex min-w-0 flex-1 items-center gap-1">
                <Select value={transferTo} onValueChange={setTransferTo}>
                  <SelectTrigger className="h-9 min-w-0 flex-1 text-xs" aria-label={tr("transferTo")}><SelectValue placeholder={tr("transferTo")} /></SelectTrigger>
                  <SelectContent className="z-[70]">
                    {agents.filter((a) => a.id !== me).map((a) => <SelectItem key={a.id} value={a.id}>{a.full_name || a.id.slice(0, 8)}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Button size="icon" variant="outline" disabled={busy || !transferTo} onClick={() => calls.transfer(transferTo)} aria-label={tr("transfer")} title={tr("transfer")}>
                  <PhoneForwarded className="h-4 w-4" />
                </Button>
              </div>
            )}
            <Button size="icon" variant="destructive" className="ml-auto" onClick={() => calls.hangup()} aria-label={tr("hangup")} title={tr("hangup")}>
              <PhoneOff className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
