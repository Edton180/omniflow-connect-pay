/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * WebRTC do softphone. O navegador monta a oferta com todos os candidatos (sem trickle),
 * manda ao OmniFlow, que repassa à API WhatsApp BOB, e recebe a resposta na mesma requisição.
 * Na API oficial do WhatsApp o navegador fala direto com a Meta: responde à oferta dela na
 * ligação recebida e, na feita, recebe a resposta pelo tempo real da chamada.
 * O áudio e o vídeo vão direto entre o navegador e a BOB; nada é gravado.
 */

export interface CallPhone {
  pc: RTCPeerConnection;
  stream: MediaStream;
  videoSender: RTCRtpSender;
  remote: MediaStream;
  camera: boolean;
  close: () => void;
}

export class CallUnsupportedError extends Error {}

/** Microfone (e câmera, se pedida), RTCPeerConnection e a oferta SDP pronta para enviar. */
export async function preparePhone(iceServers: RTCIceServer[], video: boolean, onRemote: (s: MediaStream) => void, onFailed: () => void, opts: { audioOnly?: boolean; offer?: string } = {}): Promise<{ phone: CallPhone; sdp: string }> {
  if (typeof RTCPeerConnection === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    throw new CallUnsupportedError("calls.unsupported");
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    video: video ? { width: 640, height: 480 } : false,
  });
  const pc = new RTCPeerConnection({ iceServers });
  const remote = new MediaStream();
  pc.addTrack(stream.getAudioTracks()[0], stream);
  // O transceptor de vídeo existe sempre: a câmera pode ligar depois sem renegociar.
  // Na API oficial (só voz, uma faixa de áudio) ele fica de fora.
  const videoSender = opts.audioOnly ? ({ replaceTrack: async () => undefined } as unknown as RTCRtpSender) : pc.addTransceiver("video", { direction: "sendrecv" }).sender;
  if (video && stream.getVideoTracks()[0]) await videoSender.replaceTrack(stream.getVideoTracks()[0]);
  pc.ontrack = (e) => {
    remote.getTracks().filter((t) => t.kind === e.track.kind).forEach((t) => remote.removeTrack(t));
    remote.addTrack(e.track);
    onRemote(remote);
  };
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === "failed") onFailed();
  };
  // Ligação recebida pela API oficial: a Meta manda a oferta e o navegador responde
  if (opts.offer) {
    await pc.setRemoteDescription({ type: "offer", sdp: opts.offer });
    await pc.setLocalDescription(await pc.createAnswer());
  } else {
    await pc.setLocalDescription(await pc.createOffer());
  }
  await new Promise<void>((done) => {
    if (pc.iceGatheringState === "complete") return done();
    const timer = setTimeout(done, 4000);
    pc.addEventListener("icegatheringstatechange", () => {
      if (pc.iceGatheringState === "complete") {
        clearTimeout(timer);
        done();
      }
    });
  });
  const phone: CallPhone = {
    pc,
    stream,
    videoSender,
    remote,
    camera: video,
    close: () => {
      stream.getTracks().forEach((t) => t.stop());
      pc.close();
    },
  };
  return { phone, sdp: pc.localDescription?.sdp ?? "" };
}

/** Liga ou desliga a câmera sem renegociar (troca a faixa do transceptor de vídeo). */
export async function setCamera(phone: CallPhone, on: boolean): Promise<void> {
  if (on) {
    let track = phone.stream.getVideoTracks()[0];
    if (!track) {
      const cam = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } });
      track = cam.getVideoTracks()[0];
      phone.stream.addTrack(track);
    }
    track.enabled = true;
    await phone.videoSender.replaceTrack(track);
  } else {
    await phone.videoSender.replaceTrack(null);
    phone.stream.getVideoTracks().forEach((t) => {
      t.stop();
      phone.stream.removeTrack(t);
    });
  }
  phone.camera = on;
}

export function setMuted(phone: CallPhone, muted: boolean) {
  phone.stream.getAudioTracks().forEach((t) => (t.enabled = !muted));
}

/** Toque de chamada gerado no navegador (sem arquivo de áudio). Devolve a função que para. */
export function ringTone(): () => void {
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return () => undefined;
  let ctx: AudioContext | null = null;
  try {
    ctx = new Ctx();
  } catch {
    return () => undefined;
  }
  const beep = () => {
    if (!ctx || ctx.state === "closed") return;
    const now = ctx.currentTime;
    [0, 0.4].forEach((offset) => {
      const osc = ctx!.createOscillator();
      const gain = ctx!.createGain();
      osc.frequency.value = 440;
      osc.connect(gain);
      gain.connect(ctx!.destination);
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.15, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.3);
      osc.start(now + offset);
      osc.stop(now + offset + 0.32);
    });
  };
  beep();
  const timer = setInterval(beep, 3000);
  return () => {
    clearInterval(timer);
    ctx?.close().catch(() => undefined);
    ctx = null;
  };
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
