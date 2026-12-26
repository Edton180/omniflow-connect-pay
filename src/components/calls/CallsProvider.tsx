/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Softphone global: acompanha as chamadas da empresa (tabela calls, em tempo real), toca
 * no navegador de todos os atendentes e deixa o primeiro atender. A chamada fica com quem
 * atendeu até desligar ou transferir. O áudio e o vídeo passam pela API WhatsApp BOB.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import { db } from "@/lib/db";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/hooks/useLanguage";
import { CallUnsupportedError, preparePhone, ringTone, setCamera, setMuted, type CallPhone } from "@/lib/callsRtc";

export interface CallRow {
  id: string;
  tenant_id: string;
  channel_id: string;
  contact_id: string | null;
  ticket_id: string | null;
  user_id: string | null;
  transfer_to: string | null;
  direction: "inbound" | "outbound";
  is_video: boolean;
  status: "ringing" | "connected" | "ended" | "missed" | "rejected" | "failed";
  reason: string | null;
  phone: string;
  contact_name: string | null;
  muted: boolean;
  camera: boolean;
  started_at: string | null;
  answered_at: string | null;
  /** bob ou meta (API oficial do WhatsApp) */
  provider?: string | null;
  /** API oficial: oferta (recebida) ou resposta (feita) de mídia da Meta */
  remote_sdp?: string | null;
}

export interface CallChannel {
  id: string;
  name: string;
  tenant_id: string;
  status: string | null;
  calls_enabled: boolean;
  /** bob (voz e vídeo) ou meta (WhatsApp oficial: só voz, com permissão do contato) */
  provider?: "bob" | "meta";
  /** false quando o administrador escolheu outros atendentes para receber as chamadas do canal */
  can_receive?: boolean;
}

interface ActiveCall {
  id: string;
  phone: CallPhone;
  muted: boolean;
  camera: boolean;
  remote: MediaStream | null;
}

interface CallsContextValue {
  enabled: boolean;
  channels: CallChannel[];
  calls: CallRow[];
  active: ActiveCall | null;
  activeRow: CallRow | null;
  busy: boolean;
  me: string | null;
  canCall: (channelId?: string | null) => boolean;
  /** Chamadas recebidas deste canal tocam para este atendente? */
  canReceive: (channelId?: string | null) => boolean;
  start: (channelId: string, phone: string, video: boolean) => Promise<void>;
  answer: (call: CallRow, video: boolean) => Promise<void>;
  reject: (call: CallRow) => Promise<void>;
  hangup: (call?: CallRow) => Promise<void>;
  toggleMute: () => Promise<void>;
  toggleCamera: () => Promise<void>;
  transfer: (userId: string) => Promise<void>;
  take: (call: CallRow) => Promise<void>;
  refreshChannels: () => Promise<void>;
}

const CallsContext = createContext<CallsContextValue | null>(null);

const LIVE = ["ringing", "connected"];
// Uma chamada tocando há mais que isso já caiu no WhatsApp, mesmo que o evento final se perca
const RING_LIMIT_MS = 90_000;

/** Datas do banco chegam em UTC, às vezes sem o "Z". */
export function callTime(value: string | null | undefined): number {
  if (!value) return 0;
  let v = value.replace(" ", "T").replace(/(\.\d{3})\d+/, "$1");
  if (!/[zZ]|[+-]\d\d:?\d\d$/.test(v)) v += "Z";
  const ms = Date.parse(v);
  return Number.isNaN(ms) ? 0 : ms;
}

function normalize(row: Record<string, unknown>): CallRow {
  return { ...(row as unknown as CallRow), is_video: !!row.is_video, muted: !!row.muted, camera: !!row.camera };
}

export function CallsProvider({ children }: { children: ReactNode }) {
  const { user, effectiveTenantId, isSuperAdmin } = useAuth();
  const { t } = useLanguage();
  const me = user?.id ?? null;
  const [channels, setChannels] = useState<CallChannel[]>([]);
  const [rows, setRows] = useState<Record<string, CallRow>>({});
  const [active, setActive] = useState<ActiveCall | null>(null);
  const [busy, setBusy] = useState(false);
  const activeRef = useRef<ActiveCall | null>(null);
  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  const tr = useCallback((key: string, vars?: Record<string, string>) => {
    let text = t(`calls.${key}`);
    Object.entries(vars ?? {}).forEach(([k, v]) => (text = text.replace(`{${k}}`, v)));
    return text;
  }, [t]);

  const fail = useCallback((err: unknown) => {
    if (err instanceof CallUnsupportedError) return toast.error(tr("unsupported"));
    if (err instanceof DOMException && (err.name === "NotAllowedError" || err.name === "SecurityError")) return toast.error(tr("micDenied"));
    if (err instanceof DOMException && err.name === "NotFoundError") return toast.error(tr("noMic"));
    toast.error(err instanceof Error ? err.message : String(err));
  }, [tr]);

  const enabled = channels.some((c) => c.calls_enabled);

  const refreshChannels = useCallback(async () => {
    if (!me || !effectiveTenantId) return setChannels([]);
    try {
      const res = await api<{ channels: CallChannel[] }>("/calls/channels");
      // O super admin vê os canais de todas as empresas (a API já devolve só o que ele pode ver):
      // antes valia só a empresa escolhida no seletor, e o canal de outra empresa não tocava nem discava.
      setChannels((res.channels || []).filter((c) => isSuperAdmin || c.tenant_id === effectiveTenantId));
    } catch {
      setChannels([]);
    }
  }, [me, effectiveTenantId, isSuperAdmin]);

  useEffect(() => {
    refreshChannels();
    // Outra aba ou outro administrador pode ligar as chamadas: confere de novo ao voltar à janela
    // e a cada minuto, para o softphone começar a tocar sem recarregar a página.
    const onFocus = () => refreshChannels();
    window.addEventListener("focus", onFocus);
    const timer = setInterval(refreshChannels, 60_000);
    return () => {
      window.removeEventListener("focus", onFocus);
      clearInterval(timer);
    };
  }, [refreshChannels]);

  // Chamadas ao vivo da empresa: carga inicial e depois em tempo real
  useEffect(() => {
    if (!me || !effectiveTenantId || !enabled) {
      setRows({});
      return;
    }
    let stopped = false;
    let live = db.from("calls").select("*").in("status", LIVE);
    if (!isSuperAdmin) live = live.eq("tenant_id", effectiveTenantId);
    live.order("started_at", { ascending: false }).limit(20)
      .then(({ data }) => {
        if (stopped || !data) return;
        const next: Record<string, CallRow> = {};
        (data as Record<string, unknown>[]).forEach((r) => (next[r.id as string] = normalize(r)));
        setRows(next);
      });
    const channel = db.channel(`calls-${effectiveTenantId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "calls", ...(isSuperAdmin ? {} : { filter: `tenant_id=eq.${effectiveTenantId}` }) }, (payload: { new: Record<string, unknown> }) => {
        if (!payload.new?.id) return;
        const row = normalize(payload.new);
        setRows((prev) => ({ ...prev, [row.id]: row }));
      })
      .subscribe();
    return () => {
      stopped = true;
      db.removeChannel(channel);
    };
  }, [me, effectiveTenantId, enabled, isSuperAdmin]);

  const endLocal = useCallback((message?: string) => {
    const cur = activeRef.current;
    if (!cur) return;
    cur.phone.close();
    activeRef.current = null;
    setActive(null);
    if (message) toast(message);
  }, []);

  // A chamada deste navegador terminou ou passou para outro atendente
  useEffect(() => {
    if (!active) return;
    const row = rows[active.id];
    if (!row) return;
    if (row.status === "failed" && row.reason === "browser_unreachable") {
      endLocal();
      toast.error(tr("browserUnreachable"));
    } else if (!LIVE.includes(row.status)) endLocal(tr("ended"));
    else if (row.user_id && me && row.user_id !== me) endLocal(tr("transferredAway"));
  }, [rows, active, me, endLocal, tr]);

  // Fecha o microfone e a câmera ao sair da página
  useEffect(() => () => activeRef.current?.phone.close(), []);

  const calls = useMemo(() => {
    const now = Date.now();
    return Object.values(rows)
      .filter((r) => LIVE.includes(r.status) && !(r.status === "ringing" && now - callTime(r.started_at) > RING_LIMIT_MS))
      .sort((a, b) => callTime(b.started_at) - callTime(a.started_at));
  }, [rows]);

  const canReceive = useCallback((channelId?: string | null) => channels.find((c) => c.id === channelId)?.can_receive !== false, [channels]);
  const ringing = calls.filter((c) => c.status === "ringing" && c.direction === "inbound" && !c.user_id && canReceive(c.channel_id));

  // Toque e aviso do navegador enquanto alguma chamada recebida toca (e este atendente está livre)
  const ringKey = active ? "" : ringing.map((c) => c.id).join(",");
  useEffect(() => {
    if (!ringKey) return;
    const stop = ringTone();
    if (document.hidden && "Notification" in window && Notification.permission === "granted") {
      const first = ringing[0];
      try {
        new Notification(first?.is_video ? tr("incomingVideo") : tr("incoming"), { body: first?.contact_name || first?.phone || "", tag: `call-${first?.id}` });
      } catch {
        /* navegador sem suporte a Notification fora de um service worker */
      }
    }
    return stop;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ringKey]);

  const iceFor = useCallback(async (channelId: string) => {
    const res = await api<{ iceServers: RTCIceServer[] }>(`/calls/ice-servers?channel_id=${encodeURIComponent(channelId)}`);
    return res.iceServers || [];
  }, []);

  const isOfficial = useCallback((channelId: string) => channels.find((c) => c.id === channelId)?.provider === "meta", [channels]);

  /**
   * Monta o WebRTC, chama a rota e liga a resposta. BOB: a resposta vem na mesma requisição.
   * API oficial: na recebida o navegador já respondeu à oferta da Meta (offer); na feita a
   * resposta da Meta chega depois pelo tempo real (remote_sdp), tratada no efeito abaixo.
   */
  const connect = useCallback(async (channelId: string, video: boolean, send: (sdp: string) => Promise<{ call: Record<string, unknown>; sdp: string }>, offer?: string) => {
    if (activeRef.current) throw new Error(tr("busy"));
    const official = isOfficial(channelId);
    const ice = await iceFor(channelId);
    const { phone, sdp } = await preparePhone(ice, video && !official,
      (remote) => setActive((prev) => (prev && prev.phone === phone ? { ...prev, remote } : prev)),
      () => toast.error(tr("failed")), { audioOnly: official, offer });
    try {
      const res = await send(sdp);
      if (!official && !res.sdp) throw new Error(tr("failed"));
      if (!offer && res.sdp) await phone.pc.setRemoteDescription({ type: "answer", sdp: res.sdp });
      const row = normalize(res.call);
      setRows((prev) => ({ ...prev, [row.id]: row }));
      const current: ActiveCall = { id: row.id, phone, muted: false, camera: video, remote: phone.remote.getTracks().length ? phone.remote : null };
      activeRef.current = current;
      setActive(current);
    } catch (err) {
      phone.close();
      throw err;
    }
  }, [iceFor, isOfficial, tr]);

  // API oficial, ligação feita: a resposta da Meta chega pelo webhook e vem no tempo real da chamada
  const pendingSdp = active && !active.phone.pc.remoteDescription ? rows[active.id]?.remote_sdp ?? "" : "";
  useEffect(() => {
    const cur = activeRef.current;
    if (!cur || !pendingSdp || cur.phone.pc.remoteDescription) return;
    cur.phone.pc.setRemoteDescription({ type: "answer", sdp: pendingSdp }).catch(() => toast.error(tr("failed")));
  }, [pendingSdp, tr]);

  const run = useCallback(async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) toast.error(err.message || tr("taken"));
      else fail(err);
    } finally {
      setBusy(false);
    }
  }, [fail, tr]);

  const start = useCallback((channelId: string, phoneNumber: string, video: boolean) => run(async () => {
    await connect(channelId, video, (sdp) => api("/calls/start", { method: "POST", body: { channel_id: channelId, phone: phoneNumber, video, sdp } }));
    toast(tr("calling"));
  }), [run, connect, tr]);

  const answer = useCallback((call: CallRow, video: boolean) => run(async () => {
    if (call.provider === "meta") {
      const { sdp: offer } = await api<{ sdp: string }>(`/calls/${call.id}/offer`);
      await connect(call.channel_id, false, (sdp) => api(`/calls/${call.id}/answer`, { method: "POST", body: { sdp } }), offer);
      return;
    }
    await connect(call.channel_id, video, (sdp) => api(`/calls/${call.id}/answer`, { method: "POST", body: { sdp } }));
    if (video) await api(`/calls/${call.id}/camera`, { method: "POST", body: { on: true } }).catch(() => undefined);
  }), [run, connect]);

  const take = useCallback((call: CallRow) => run(async () => {
    await connect(call.channel_id, false, (sdp) => api(`/calls/${call.id}/take`, { method: "POST", body: { sdp } }));
  }), [run, connect]);

  const reject = useCallback((call: CallRow) => run(async () => {
    await api(`/calls/${call.id}/reject`, { method: "POST" });
    setRows((prev) => ({ ...prev, [call.id]: { ...call, status: "rejected" } }));
  }), [run]);

  const hangup = useCallback((call?: CallRow) => run(async () => {
    const id = call?.id ?? activeRef.current?.id;
    if (!id) return;
    const res = await api<{ call: Record<string, unknown> }>(`/calls/${id}/hangup`, { method: "POST" }).catch((err) => {
      if (activeRef.current?.id === id) return null; // desliga aqui mesmo assim
      throw err;
    });
    if (res?.call) setRows((prev) => ({ ...prev, [id]: normalize(res.call) }));
    if (activeRef.current?.id === id) endLocal(tr("ended"));
  }), [run, endLocal, tr]);

  const toggleMute = useCallback(() => run(async () => {
    const cur = activeRef.current;
    if (!cur) return;
    const muted = !cur.muted;
    setMuted(cur.phone, muted);
    await api(`/calls/${cur.id}/mute`, { method: "POST", body: { muted } });
    setActive((prev) => (prev && prev.id === cur.id ? { ...prev, muted } : prev));
  }), [run]);

  const toggleCamera = useCallback(() => run(async () => {
    const cur = activeRef.current;
    if (!cur) return;
    const on = !cur.camera;
    await setCamera(cur.phone, on);
    await api(`/calls/${cur.id}/camera`, { method: "POST", body: { on } });
    setActive((prev) => (prev && prev.id === cur.id ? { ...prev, camera: on } : prev));
  }), [run]);

  const transfer = useCallback((userId: string) => run(async () => {
    const cur = activeRef.current;
    if (!cur) return;
    const res = await api<{ call: Record<string, unknown> }>(`/calls/${cur.id}/transfer`, { method: "POST", body: { user_id: userId } });
    if (res.call) setRows((prev) => ({ ...prev, [cur.id]: normalize(res.call) }));
    toast(tr("transferSent"));
  }), [run, tr]);

  const canCall = useCallback((channelId?: string | null) => !!channelId && channels.some((c) => c.id === channelId && c.calls_enabled), [channels]);

  const value: CallsContextValue = {
    enabled,
    channels,
    calls,
    active,
    activeRow: active ? rows[active.id] ?? null : null,
    busy,
    me,
    canCall,
    canReceive,
    start,
    answer,
    reject,
    hangup,
    toggleMute,
    toggleCamera,
    transfer,
    take,
    refreshChannels,
  };

  return <CallsContext.Provider value={value}>{children}</CallsContext.Provider>;
}

export function useCalls(): CallsContextValue | null {
  return useContext(CallsContext);
}
