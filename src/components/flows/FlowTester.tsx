/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Botão Testar do editor: conversa com o fluxo como se fosse o cliente, sem salvar e sem enviar nada.
 * Cada mensagem refaz a conversa inteira no servidor (flow-test), com o desenho atual do quadro.
 */
import { useEffect, useRef, useState } from "react";
import type { Edge } from "@xyflow/react";
import { Loader2, RotateCcw, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { db } from "@/lib/db";
import type { FlowNode } from "./flowBlocks";

type Line = { from: "client" | "bot" | "action"; text: string };
type Result = { replies: { after: number; text: string }[]; status: string; variables: Record<string, string> };

const STATUS: Record<string, string> = { waiting: "Esperando a resposta do cliente", done: "Fluxo terminou", delayed: "Parado num bloco Esperar", stopped: "Fluxo parado" };

export function FlowTester({ open, onOpenChange, tenantId, nodes, edges }: { open: boolean; onOpenChange: (v: boolean) => void; tenantId: string; nodes: FlowNode[]; edges: Edge[] }) {
  const [sent, setSent] = useState<string[]>([]);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  const run = async (messages: string[]) => {
    setBusy(true);
    setError("");
    const { data, error: err } = await db.functions.invoke("flow-test", { body: {
      tenant_id: tenantId, messages,
      nodes: nodes.map(({ id, type, data: d }) => ({ id, type, data: d })),
      edges: edges.map(({ id, source, target, sourceHandle }) => ({ id, source, target, sourceHandle: sourceHandle || null })),
    } });
    setBusy(false);
    if (err || data?.success === false) {
      setError(err?.message || data?.error || "Não foi possível testar.");
      return;
    }
    setSent(messages);
    setResult(data as Result);
  };

  const submit = () => {
    const t = text.trim();
    if (!t || busy) return;
    setText("");
    void run([...sent, t]);
  };

  const restart = () => {
    setSent([]);
    setResult(null);
    setError("");
  };

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [result, busy]);

  const lines: Line[] = [];
  sent.forEach((m, i) => {
    lines.push({ from: "client", text: m });
    for (const r of result?.replies.filter((x) => x.after === i) || []) lines.push({ from: r.text.startsWith("⚙️") ? "action" : "bot", text: r.text.replace(/^⚙️\s*/, "") });
  });
  const vars = Object.entries(result?.variables || {});

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col sm:max-w-md" data-testid="flow-tester">
        <SheetHeader>
          <SheetTitle>Testar o fluxo</SheetTitle>
          <SheetDescription>Escreva como se fosse o cliente. Usa o desenho atual, mesmo sem salvar. Nada é enviado nem gravado; ações como transferir e etiquetar só aparecem descritas.</SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto rounded-lg border bg-muted/30 p-3">
          {!lines.length && <p className="pt-8 text-center text-sm text-muted-foreground">Mande a primeira mensagem (ex.: "oi") para começar.</p>}
          {lines.map((l, i) => l.from === "action" ? (
            <p key={i} className="mx-auto w-fit rounded-full bg-amber-100 px-3 py-1 text-center text-xs text-amber-900 dark:bg-amber-900/30 dark:text-amber-200">⚙️ {l.text}</p>
          ) : (
            <div key={i} className={`flex ${l.from === "client" ? "justify-end" : "justify-start"}`}>
              <p className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-sm shadow-sm ${l.from === "client" ? "bg-primary text-primary-foreground" : "bg-background"}`}>{l.text}</p>
            </div>
          ))}
          {busy && <Loader2 className="mx-auto h-4 w-4 animate-spin text-muted-foreground" />}
          <div ref={end} />
        </div>
        {result && <p className="text-xs text-muted-foreground">{STATUS[result.status] || result.status}{vars.length ? ` · Variáveis: ${vars.map(([k, v]) => `${k} = ${v}`).join(", ")}` : ""}</p>}
        {error && <p className="text-xs text-destructive">{error}</p>}
        <div className="flex gap-2">
          <Button variant="outline" size="icon" aria-label="Recomeçar" onClick={restart}><RotateCcw className="h-4 w-4" /></Button>
          <Input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") submit(); }} placeholder={result?.status === "done" ? "Fluxo terminou: clique em recomeçar" : "Mensagem do cliente"} disabled={busy || result?.status === "done"} />
          <Button size="icon" aria-label="Enviar" onClick={submit} disabled={busy || !text.trim() || result?.status === "done"}><Send className="h-4 w-4" /></Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
