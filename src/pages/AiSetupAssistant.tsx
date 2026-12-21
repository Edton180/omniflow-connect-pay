/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Assistente de configuração: o administrador pede em linguagem natural e a IA da empresa
 * (qualquer provedor de Chatbot › Provedores de IA) monta um plano. Nada muda antes de
 * conferir e clicar em Aplicar (ai-setup).
 */
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { db } from "@/lib/db";
import { useTenantAccess } from "@/hooks/useTenantAccess";
import { TenantSelector } from "@/components/common/TenantSelector";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { toast } from "sonner";
import { CheckCircle2, CircleSlash, Loader2, Search, Send, Sparkles, UserRound, Wand2, XCircle } from "lucide-react";

type PlanAction = { type: string; params: Record<string, unknown>; summary: string };
type Lookup = { type: string; query: string; results: { id: string; name: string; phone?: string | null; email?: string | null; value?: number | null; stage?: string | null }[] };
type Result = { type: string; summary: string; status: "done" | "skipped" | "error"; message?: string };
type Line =
  | { role: "user"; text: string }
  | { role: "assistant"; text: string; actions: PlanAction[]; lookups: Lookup[]; rejected: string[]; request: string; selected: boolean[]; results?: Result[]; model?: string };

const SUGGESTIONS = [
  "Monte o atendimento de uma loja de roupas: filas, etapas do CRM, respostas rápidas e mensagem de boas-vindas.",
  "Crie um agente de IA para vendas que passa para a fila Vendas quando o cliente quiser fechar.",
  "Adicione à base de conhecimento: entregamos em toda a cidade em até 2 horas e aceitamos Pix e cartão.",
  "Encontre o contato Maria",
];

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.functions.invoke("ai-setup", { body });
  if (error) throw error;
  return data as T;
}

export default function AiSetupAssistant() {
  const { tenantId, tenants, isSuperAdmin, setSelectedTenantId } = useTenantAccess();
  const queryClient = useQueryClient();
  const [lines, setLines] = useState<Line[]>([]);
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const [applying, setApplying] = useState<number | null>(null);
  const end = useRef<HTMLDivElement>(null);

  const { data: keys } = useQuery({
    queryKey: ["ai-setup-keys", tenantId],
    queryFn: async () => {
      const { data } = await db.from("ai_configs").select("provider").eq("tenant_id", tenantId).eq("is_active", true);
      return (data ?? []) as { provider: string }[];
    },
    enabled: !!tenantId,
  });

  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [lines, thinking]);
  useEffect(() => setLines([]), [tenantId]);

  const send = async (text?: string) => {
    const message = (text ?? input).trim();
    if (!message || thinking || !tenantId) return;
    const history = lines.map((l) => ({ role: l.role, text: l.text }));
    setLines((prev) => [...prev, { role: "user", text: message }]);
    setInput("");
    setThinking(true);
    try {
      const res = await call<{ reply: string; actions: PlanAction[]; lookups: Lookup[]; rejected: string[]; provider: string; model: string }>({
        action: "plan", tenant_id: tenantId, message, history,
      });
      setLines((prev) => [...prev, {
        role: "assistant", text: res.reply || (res.actions.length ? "Preparei o plano abaixo." : "Não entendi. Pode explicar de outro jeito?"),
        actions: res.actions, lookups: res.lookups ?? [], rejected: res.rejected ?? [], request: message,
        selected: res.actions.map(() => true), model: [res.provider, res.model].filter(Boolean).join(" · "),
      }]);
    } catch (e) {
      toast.error("A IA não respondeu", { description: (e as Error).message });
      setLines((prev) => prev.slice(0, -1));
      setInput(message);
    } finally {
      setThinking(false);
    }
  };

  const toggle = (i: number, j: number) => setLines((prev) => prev.map((l, k) => (k === i && l.role === "assistant" ? { ...l, selected: l.selected.map((s, n) => (n === j ? !s : s)) } : l)));

  const apply = async (i: number) => {
    const line = lines[i];
    if (line.role !== "assistant") return;
    const actions = line.actions.filter((_, j) => line.selected[j]);
    if (!actions.length) return toast.error("Marque pelo menos uma ação.");
    setApplying(i);
    try {
      const { results } = await call<{ results: Result[] }>({ action: "apply", tenant_id: tenantId, actions, request: line.request });
      setLines((prev) => prev.map((l, k) => (k === i && l.role === "assistant" ? { ...l, results } : l)));
      const done = results.filter((r) => r.status === "done").length;
      const failed = results.filter((r) => r.status === "error").length;
      if (failed) toast.warning(`${done} aplicada(s), ${failed} com erro`);
      else toast.success(`${done} ação(ões) aplicada(s)`);
      queryClient.invalidateQueries();
    } catch (e) {
      toast.error("Não foi possível aplicar", { description: (e as Error).message });
    } finally {
      setApplying(null);
    }
  };

  const noKey = keys && keys.length === 0;

  return (
    <AppLayout>
      <div className="space-y-4 p-4 md:p-6 max-w-5xl mx-auto">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2"><Wand2 className="h-6 w-6 text-primary" /> Assistente de configuração</h1>
            <p className="text-muted-foreground">Peça em português o que quer configurar. A IA monta um plano e você confere antes de aplicar.</p>
          </div>
          {isSuperAdmin && tenants.length > 0 && <TenantSelector tenants={tenants} value={tenantId} onChange={setSelectedTenantId} />}
        </div>

        {noKey && (
          <Alert variant="destructive">
            <AlertTitle>Nenhuma chave de IA cadastrada</AlertTitle>
            <AlertDescription>
              Cadastre a chave de qualquer provedor (OpenAI, Gemini, Claude, Grok, DeepSeek, Mistral, Cohere ou Groq) em{" "}
              <Link to="/chatbot-settings" className="underline">Chatbot › Provedores de IA</Link>. O assistente usa a chave da sua empresa.
            </AlertDescription>
          </Alert>
        )}

        <Card>
          <CardContent className="p-4 space-y-4 min-h-[360px]">
            {lines.length === 0 && (
              <div className="space-y-3 py-6 text-center">
                <Sparkles className="h-10 w-10 mx-auto text-primary" />
                <p className="text-muted-foreground">Ele cria filas, etapas e negócios do CRM, respostas rápidas, base de conhecimento, intenções do chatbot, agentes de IA, campos e contatos, produtos e tarefas. Também encontra contatos e negócios.</p>
                <div className="flex flex-wrap gap-2 justify-center">
                  {SUGGESTIONS.map((s) => (
                    <Button key={s} variant="outline" size="sm" className="h-auto whitespace-normal text-left" disabled={!tenantId || thinking} onClick={() => send(s)}>{s}</Button>
                  ))}
                </div>
              </div>
            )}

            {lines.map((l, i) => l.role === "user" ? (
              <div key={i} className="flex justify-end">
                <div className="bg-primary text-primary-foreground rounded-2xl rounded-br-sm px-4 py-2 max-w-[85%] whitespace-pre-wrap flex gap-2"><UserRound className="h-4 w-4 mt-1 shrink-0" />{l.text}</div>
              </div>
            ) : (
              <div key={i} className="space-y-3 max-w-[95%]">
                <div className="bg-muted rounded-2xl rounded-bl-sm px-4 py-2 whitespace-pre-wrap">{l.text}</div>

                {l.lookups.map((lk, j) => (
                  <div key={j} className="border rounded-lg p-3 text-sm space-y-1">
                    <p className="font-medium flex items-center gap-2"><Search className="h-4 w-4" /> {lk.type === "find_contact" ? "Contatos" : "Negócios no CRM"} com "{lk.query}"</p>
                    {lk.results.length === 0 ? <p className="text-muted-foreground">Nada encontrado.</p> : lk.results.map((r) => (
                      <p key={r.id}>
                        <Link to={lk.type === "find_contact" ? "/contacts" : "/crm"} className="underline">{r.name}</Link>
                        {[r.phone, r.email, r.stage, r.value != null ? `R$ ${r.value.toLocaleString("pt-BR")}` : null].filter(Boolean).map((v) => ` · ${v}`)}
                      </p>
                    ))}
                  </div>
                ))}

                {l.actions.length > 0 && (
                  <div className="border rounded-lg p-3 space-y-2">
                    <p className="text-sm font-medium">Plano ({l.actions.length} ações){l.model && <span className="text-xs text-muted-foreground font-normal"> · {l.model}</span>}</p>
                    {l.actions.map((a, j) => {
                      const r = l.results?.[l.actions.filter((_, n) => l.selected[n]).indexOf(a)];
                      return (
                        <label key={j} className="flex items-start gap-2 text-sm">
                          {l.results ? (
                            !l.selected[j] ? <CircleSlash className="h-4 w-4 mt-0.5 text-muted-foreground" />
                              : r?.status === "done" ? <CheckCircle2 className="h-4 w-4 mt-0.5 text-green-600" />
                              : r?.status === "skipped" ? <CircleSlash className="h-4 w-4 mt-0.5 text-amber-600" />
                              : <XCircle className="h-4 w-4 mt-0.5 text-destructive" />
                          ) : (
                            <Checkbox checked={l.selected[j]} onCheckedChange={() => toggle(i, j)} className="mt-0.5" />
                          )}
                          <span>{a.summary}{r?.message && <span className="text-muted-foreground"> · {r.message}</span>}</span>
                        </label>
                      );
                    })}
                    {l.rejected.length > 0 && <p className="text-xs text-muted-foreground">Ignorado: {l.rejected.join(" ")}</p>}
                    {!l.results && (
                      <Button size="sm" onClick={() => apply(i)} disabled={applying !== null}>
                        {applying === i ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <CheckCircle2 className="h-4 w-4 mr-2" />} Aplicar selecionadas
                      </Button>
                    )}
                    {l.results && <Badge variant="secondary">Aplicado · registrado na auditoria</Badge>}
                  </div>
                )}
              </div>
            ))}
            {thinking && <p className="text-sm text-muted-foreground flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Montando o plano…</p>}
            <div ref={end} />
          </CardContent>
        </Card>

        <div className="flex gap-2">
          <Textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
            placeholder="Ex.: crie as etapas Novo lead, Proposta, Fechado no CRM e uma resposta rápida /pix"
            rows={2}
            disabled={!tenantId}
          />
          <Button onClick={() => send()} disabled={!input.trim() || thinking || !tenantId} className="self-end"><Send className="h-4 w-4" /></Button>
        </div>
      </div>
    </AppLayout>
  );
}
