/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Câmera do celular como leitor de código de barras (EAN, Code 128, QR...). Usa o leitor do próprio
 * navegador (BarcodeDetector), sem biblioteca: funciona no Chrome e no Edge do Android e do computador.
 * shortcut: o Safari do iPhone ainda não tem BarcodeDetector; lá aparece o aviso para usar leitor USB/Bluetooth.
 */
import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Camera } from "lucide-react";

interface Detector { detect(src: HTMLVideoElement): Promise<{ rawValue: string }[]> }
type DetectorCtor = new (o?: { formats?: string[] }) => Detector;

export const cameraScanSupported = () => typeof window !== "undefined" && "BarcodeDetector" in window && !!navigator.mediaDevices?.getUserMedia;

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** Chamado a cada código lido. Com `keepOpen`, a câmera continua lendo (contagem de estoque). */
  onCode: (code: string) => void;
  keepOpen?: boolean;
  title?: string;
}

export function CameraScanner({ open, onOpenChange, onCode, keepOpen, title = "Ler código pela câmera" }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState("");
  const [last, setLast] = useState("");
  const onCodeRef = useRef(onCode);
  onCodeRef.current = onCode;
  const closeRef = useRef(() => onOpenChange(false));
  closeRef.current = () => onOpenChange(false);

  useEffect(() => {
    if (!open) return;
    setError(""); setLast("");
    if (!cameraScanSupported()) { setError("Este navegador não lê código pela câmera. Use o Chrome (Android ou computador) ou um leitor USB/Bluetooth."); return; }
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setInterval> | undefined;
    let stopped = false;
    let lastCode = ""; let lastAt = 0;
    const Ctor = (window as unknown as { BarcodeDetector: DetectorCtor }).BarcodeDetector;
    const detector = new Ctor();
    navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } }).then((s) => {
      if (stopped) { s.getTracks().forEach((t) => t.stop()); return; }
      stream = s;
      const v = videoRef.current;
      if (!v) return;
      v.srcObject = s;
      v.play().catch(() => undefined);
      timer = setInterval(async () => {
        if (v.readyState < 2) return;
        const found = await detector.detect(v).catch(() => []);
        const code = found[0]?.rawValue?.trim();
        if (!code) return;
        // O mesmo código só conta de novo depois de sair da frente da câmera por 1 s:
        // parado na frente, ele é lido várias vezes por segundo e não pode somar de novo na contagem
        const now = Date.now();
        const again = code === lastCode && now - lastAt < 1000;
        lastCode = code; lastAt = now;
        if (again) return;
        setLast(code);
        navigator.vibrate?.(80);
        onCodeRef.current(code);
        if (!keepOpen) closeRef.current();
      }, 250);
    }).catch(() => setError("Não foi possível abrir a câmera. Libere o acesso à câmera no navegador."));
    return () => { stopped = true; clearInterval(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, [open, keepOpen]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Camera className="h-5 w-5" /> {title}</DialogTitle>
          <DialogDescription>Aponte a câmera para o código de barras.{keepOpen ? " Cada leitura soma 1." : ""}</DialogDescription>
        </DialogHeader>
        {error ? <p className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>
          : <video ref={videoRef} className="aspect-square w-full rounded-lg bg-black object-cover" muted playsInline />}
        {last && <p className="text-center text-sm">Lido: <b className="font-mono">{last}</b></p>}
        <Button variant="outline" onClick={() => onOpenChange(false)}>Fechar</Button>
      </DialogContent>
    </Dialog>
  );
}
