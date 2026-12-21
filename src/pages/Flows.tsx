import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Copy, GitFork, Import, Loader2, Plus, Trash2 } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { TenantSelector } from "@/components/common/TenantSelector";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useTenantAccess } from "@/hooks/useTenantAccess";
import { db } from "@/lib/db";
import { FlowEditor, type FlowRow } from "@/components/flows/FlowEditor";
import { autoLayout, type FlowNode } from "@/components/flows/flowBlocks";
import type { Edge } from "@xyflow/react";

const START: FlowNode[] = [{ id: "start", type: "start", position: { x: 0, y: 0 }, data: {} }];

/** Converte o menu de uma conexão (tela antiga de menu) em blocos do fluxo. */
async function menuToFlow(channelId: string): Promise<{ nodes: FlowNode[]; edges: Edge[] } | null> {
  const { data: menus } = await db.from("channel_menus").select("*").eq("channel_id", channelId).order("position");
  if (!menus?.length) return null;
  const { data: items } = await db.from("menu_items").select("*").in("menu_id", menus.map((m: { id: string }) => m.id)).order("position");
  const nodes: FlowNode[] = [...START];
  const edges: Edge[] = [];
  const link = (source: string, target: string, sourceHandle?: string) => edges.push({ id: crypto.randomUUID(), source, target, sourceHandle: sourceHandle || null });
  const menuNode = (m: { id: string }) => `menu-${m.id}`;
  for (const m of menus) {
    const opts = (items || []).filter((i: { menu_id: string; is_active: boolean }) => i.menu_id === m.id && i.is_active !== false);
    nodes.push({ id: menuNode(m), type: "menu", position: { x: 0, y: 0 }, data: { text: m.greeting_message || m.name || "Escolha uma opção:", options: opts.map((o: { id: string; option_label: string }) => ({ id: o.id.slice(0, 8), label: o.option_label })) } });
    for (const o of opts) {
      const t = o.target_data || {};
      const id = `item-${o.id}`;
      const handle = o.id.slice(0, 8);
      const action = String(o.action_type || "");
      if (action === "submenu" && o.target_id && menus.some((x: { id: string }) => x.id === o.target_id)) {
        link(menuNode(m), `menu-${o.target_id}`, handle);
        continue;
      }
      const map: Record<string, FlowNode["data"] & { type: string }> = {
        forward_to_queue: { type: "queue", queue_id: o.target_id, text: t.message || "" },
        queue: { type: "queue", queue_id: o.target_id, text: t.message || "" },
        forward_to_agent: { type: "agent", agent_id: o.target_id || t.agent_id, text: t.message || "" },
        send_message: { type: "message", text: t.message || "" },
        message: { type: "message", text: t.message || "" },
        send_file: { type: "media", url: t.media_url || "", media_type: t.media_type || "document", caption: t.message || "" },
        file: { type: "media", url: t.media_url || "", media_type: t.media_type || "document", caption: t.message || "" },
        end_conversation: { type: "end", text: t.message || "" },
        add_tag: { type: "tag", tags: t.tags || "" },
        collect_field: { type: "question", text: t.message || `Por favor, informe ${t.label || t.field}:`, variable: t.field, save_to: ["name", "email"].includes(t.field) ? t.field : "" },
      };
      const { type, ...data } = map[action] || { type: "message", text: `${t.message || ""}\n(Opção "${o.option_label}": ajuste esta ação no fluxo)`.trim() };
      nodes.push({ id, type, position: { x: 0, y: 0 }, data });
      link(menuNode(m), id, handle);
    }
  }
  const root = menus.find((m: { parent_menu_id: string | null }) => !m.parent_menu_id) || menus[0];
  link("start", menuNode(root));
  return { nodes: autoLayout(nodes, edges), edges };
}

export default function Flows() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { tenantId, tenants, isSuperAdmin, setSelectedTenantId, loading: tenantLoading } = useTenantAccess();
  const [flows, setFlows] = useState<FlowRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<FlowRow | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [channels, setChannels] = useState<{ id: string; name: string }[]>([]);
  const [channelId, setChannelId] = useState("");

  const load = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    const [{ data }, c] = await Promise.all([
      db.from("flows").select("*").eq("tenant_id", tenantId).order("updated_at", { ascending: false }),
      db.from("channels").select("id, name").eq("tenant_id", tenantId).order("name"),
    ]);
    setFlows((data as FlowRow[]) || []);
    setChannels(c.data || []);
    setLoading(false);
  }, [tenantId]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!id) { setOpen(null); return; }
    db.from("flows").select("*").eq("id", id).maybeSingle().then(({ data }) => setOpen((data as FlowRow) || null));
  }, [id]);

  const create = async (extra: Partial<FlowRow> = {}) => {
    const { data, error } = await db.from("flows").insert({
      tenant_id: tenantId, name: "Novo fluxo", is_active: false, trigger_type: "new_ticket", channel_ids: [], nodes: START, edges: [], execution_count: 0, priority: 0, ...extra,
    }).select().single();
    if (error) {
      toast({ title: "Não foi possível criar", description: error.message, variant: "destructive" });
      return;
    }
    navigate(`/flows/${data.id}`);
  };

  const duplicate = async (f: FlowRow) => {
    await create({ name: `${f.name} (cópia)`, trigger_type: f.trigger_type, trigger_value: f.trigger_value, channel_ids: f.channel_ids, nodes: f.nodes, edges: f.edges });
  };

  const remove = async (f: FlowRow) => {
    if (!window.confirm(`Apagar o fluxo "${f.name}"?`)) return;
    const { error } = await db.from("flows").delete().eq("id", f.id);
    if (error) toast({ title: "Não foi possível apagar", description: error.message, variant: "destructive" });
    load();
  };

  const importMenu = async () => {
    const graph = channelId ? await menuToFlow(channelId) : null;
    if (!graph) {
      toast({ title: "Essa conexão não tem menu", variant: "destructive" });
      return;
    }
    setImportOpen(false);
    const name = channels.find((c) => c.id === channelId)?.name || "conexão";
    await create({ name: `Menu de ${name}`, channel_ids: [channelId], ...graph });
  };

  if (open) {
    return (
      <AppLayout>
        <div className="p-4 md:p-6">
          <FlowEditor key={open.id} flow={open} onBack={() => { navigate("/flows"); load(); }} />
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="container mx-auto space-y-6 p-4 md:p-8">
        <PageHeader
          icon={GitFork}
          title="Fluxos do robô"
          description="Desenhe o caminho da conversa: mensagens, perguntas, menus e para onde o cliente vai"
          actions={
            <>
              <Button variant="outline" onClick={() => setImportOpen(true)} disabled={!tenantId}><Import className="mr-2 h-4 w-4" />Trazer menu de uma conexão</Button>
              <Button onClick={() => create()} disabled={!tenantId}><Plus className="mr-2 h-4 w-4" />Novo fluxo</Button>
            </>
          }
        />
        {isSuperAdmin && tenants.length > 0 && <TenantSelector tenants={tenants} value={tenantId} onChange={setSelectedTenantId} />}

        {tenantLoading || loading ? (
          <div className="flex h-48 items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
        ) : flows.length === 0 ? (
          <Card>
            <CardContent className="flex h-56 flex-col items-center justify-center gap-2 text-center">
              <GitFork className="h-12 w-12 text-muted-foreground" />
              <p className="font-medium">Nenhum fluxo ainda</p>
              <p className="text-sm text-muted-foreground">Crie um do zero ou traga o menu que já existe numa conexão.</p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {flows.map((f) => (
              <Card key={f.id} className="cursor-pointer transition-shadow hover:shadow-md" onClick={() => navigate(`/flows/${f.id}`)}>
                <CardContent className="space-y-3 p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{f.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {f.trigger_type === "keyword" ? `Palavras: ${f.trigger_value}` : "Todo atendimento novo"}
                        {f.channel_ids?.length ? ` · ${f.channel_ids.length} conexão(ões)` : " · todas as conexões"}
                      </p>
                    </div>
                    <Badge variant={f.is_active ? "default" : "secondary"}>{f.is_active ? "Ativo" : "Rascunho"}</Badge>
                  </div>
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>{f.nodes?.length || 0} blocos · {(f as FlowRow & { execution_count?: number }).execution_count || 0} conversas</span>
                    <span className="flex gap-1">
                      <Button variant="ghost" size="icon" aria-label="Duplicar" onClick={(e) => { e.stopPropagation(); duplicate(f); }}><Copy className="h-4 w-4" /></Button>
                      <Button variant="ghost" size="icon" aria-label="Apagar" onClick={(e) => { e.stopPropagation(); remove(f); }}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                    </span>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Trazer menu de uma conexão</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">O menu da conexão vira um fluxo em rascunho. Confira e ative quando estiver pronto: a partir daí o fluxo responde no lugar do menu.</p>
          <Select value={channelId} onValueChange={setChannelId}>
            <SelectTrigger><SelectValue placeholder="Escolha a conexão" /></SelectTrigger>
            <SelectContent>{channels.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
          </Select>
          <DialogFooter><Button onClick={importMenu} disabled={!channelId}>Criar fluxo</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
