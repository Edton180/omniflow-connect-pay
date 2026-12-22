/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Pergunta de um campo só (nome, motivo, justificativa) numa janela do próprio sistema, no lugar do
 * prompt() do navegador. Uso: const [perguntar, janela] = usePrompt(); ... {janela} ...
 * const texto = await perguntar("Nome da loja"); // null = cancelou
 */
import { useCallback, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

type Opcoes = { inicial?: string; placeholder?: string; minimo?: number; longo?: boolean; confirmar?: string };

export function usePrompt(): [(titulo: string, opcoes?: Opcoes) => Promise<string | null>, ReactNode] {
  const [estado, setEstado] = useState<{ titulo: string; opcoes: Opcoes } | null>(null);
  const [valor, setValor] = useState("");
  const resolver = useRef<((v: string | null) => void) | undefined>(undefined);

  const perguntar = useCallback((titulo: string, opcoes: Opcoes = {}) => {
    setValor(opcoes.inicial ?? "");
    setEstado({ titulo, opcoes });
    return new Promise<string | null>((r) => { resolver.current = r; });
  }, []);

  const fechar = (v: string | null) => { resolver.current?.(v); resolver.current = undefined; setEstado(null); };
  const minimo = estado?.opcoes.minimo ?? 1;
  const ok = valor.trim().length >= minimo;
  const Campo = estado?.opcoes.longo ? Textarea : Input;

  const janela = (
    <Dialog open={!!estado} onOpenChange={(o) => { if (!o) fechar(null); }}>
      {/* Teclas F do PDV (F2 finalizar...) não agem por trás desta janela */}
      <DialogContent className="sm:max-w-md" onKeyDown={(e) => { if (/^F\d+$/.test(e.key)) { e.preventDefault(); e.stopPropagation(); } }}>
        <DialogHeader><DialogTitle className="text-base">{estado?.titulo}</DialogTitle></DialogHeader>
        <form onSubmit={(e) => { e.preventDefault(); if (ok) fechar(valor.trim()); }} className="space-y-4">
          <Campo autoFocus value={valor} placeholder={estado?.opcoes.placeholder} onChange={(e) => setValor(e.target.value)} />
          {minimo > 1 && <p className="text-xs text-muted-foreground">Mínimo de {minimo} caracteres ({valor.trim().length}/{minimo}).</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => fechar(null)}>Cancelar</Button>
            <Button type="submit" disabled={!ok}>{estado?.opcoes.confirmar ?? "Confirmar"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
  return [perguntar, janela];
}
