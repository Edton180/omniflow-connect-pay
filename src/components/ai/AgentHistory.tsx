/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Histórico da IA: cada resposta, passagem e habilidade usada pelos agentes (ai_agent_logs).
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { db } from "@/lib/db";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";

type Log = { id: string; agent_id: string | null; ticket_id: string | null; kind: string; summary: string; created_at: string };

const KINDS: Record<string, { label: string; variant: "default" | "secondary" | "outline" | "destructive" }> = {
  reply: { label: "Resposta", variant: "secondary" },
  action: { label: "Habilidade", variant: "default" },
  route: { label: "Supervisor", variant: "outline" },
  handoff: { label: "Para humano", variant: "outline" },
  follow_up: { label: "Follow-up", variant: "secondary" },
  blocked: { label: "Bloqueada", variant: "destructive" },
  error: { label: "Erro", variant: "destructive" },
};

export function AgentHistory({ tenantId, agents, open, onOpenChange }: {
  tenantId: string | null;
  agents: { id: string; name: string }[];
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const [agent, setAgent] = useState("all");
  const { data: logs = [], isLoading } = useQuery({
    queryKey: ["ai-agent-logs", tenantId, agent],
    queryFn: async () => {
      let q = db.from("ai_agent_logs").select("id, agent_id, ticket_id, kind, summary, created_at").eq("tenant_id", tenantId);
      if (agent !== "all") q = q.eq("agent_id", agent);
      const { data } = await q.order("created_at", { ascending: false }).limit(200);
      return (data ?? []) as Log[];
    },
    enabled: open && !!tenantId,
  });
  const name = (id: string | null) => agents.find((a) => a.id === id)?.name ?? "Agente removido";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Histórico da IA</DialogTitle>
          <DialogDescription>Tudo o que os agentes fizeram nas conversas: respostas, habilidades usadas, passagens e erros.</DialogDescription>
        </DialogHeader>
        <Select value={agent} onValueChange={setAgent}>
          <SelectTrigger className="w-60"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos os agentes</SelectItem>
            {agents.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
          </SelectContent>
        </Select>
        {isLoading ? <Skeleton className="h-40 w-full" /> : logs.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">Nada ainda. Quando um agente atender, as ações aparecem aqui.</p>
        ) : (
          <div className="divide-y rounded-md border" data-testid="ai-history">
            {logs.map((l) => {
              const k = KINDS[l.kind] ?? { label: l.kind, variant: "outline" as const };
              return (
                <div key={l.id} className="flex items-start gap-3 p-3 text-sm">
                  <Badge variant={k.variant} className="shrink-0 w-24 justify-center">{k.label}</Badge>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2">{l.summary}</p>
                    <p className="text-xs text-muted-foreground">
                      {name(l.agent_id)} · {new Date(l.created_at).toLocaleString("pt-BR")}
                      {l.ticket_id && <> · <Link className="underline" to={`/view-tickets?ticket=${l.ticket_id}`}>abrir conversa</Link></>}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
