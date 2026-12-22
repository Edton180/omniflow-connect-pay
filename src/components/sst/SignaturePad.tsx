/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Quadro de assinatura com o dedo ou a caneta (celular, tablet ou mouse). Exporta PNG.
 */
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";

export type SignaturePadHandle = { clear: () => void; isEmpty: () => boolean; toBlob: () => Promise<Blob | null> };

export const SignaturePad = forwardRef<SignaturePadHandle, { className?: string }>(function SignaturePad({ className }, ref) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawn = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    // Resolução real do aparelho, para o traço não sair serrilhado
    const ratio = window.devicePixelRatio || 1;
    c.width = c.offsetWidth * ratio;
    c.height = c.offsetHeight * ratio;
    const ctx = c.getContext("2d")!;
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#111";
  }, []);

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    last.current = point(e);
  };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!last.current) return;
    const ctx = e.currentTarget.getContext("2d")!;
    const p = point(e);
    ctx.beginPath();
    ctx.moveTo(last.current.x, last.current.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last.current = p;
    drawn.current = true;
  };
  const up = () => { last.current = null; };

  useImperativeHandle(ref, () => ({
    clear: () => {
      const c = canvas.current;
      if (!c) return;
      c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
      drawn.current = false;
    },
    isEmpty: () => !drawn.current,
    toBlob: () => new Promise((resolve) => (canvas.current ? canvas.current.toBlob((b) => resolve(b), "image/png") : resolve(null))),
  }));

  return (
    <canvas
      ref={canvas}
      aria-label="Área de assinatura"
      className={className ?? "h-40 w-full touch-none rounded-md border bg-white"}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerLeave={up}
    />
  );
});
