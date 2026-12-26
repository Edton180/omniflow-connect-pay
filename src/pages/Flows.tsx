import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Copy, GitFork, Loader2, Plus, Trash2 } from "lucide-react";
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
import { triggerLabel } from "@/components/flows/flowTriggers";
import type { Edge } from "@xyflow/react";

const START: FlowNode[] = [{ id: "start", type: "start", position: { x: 0, y: 0 }, data: {} }];

export default function Flows() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { tenantId, tenants, isSuperAdmin, setSelectedTenantId, loading: tenantLoading } = useTenantAccess();
  const [flows, setFlows] = useState<FlowRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<FlowRow | null>(null);

  const load = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    const { data } = await db.from("flows").select("*").eq("tenant_id", tenantId).order("updated_at", { ascending: false });
    setFlows((data as FlowRow[]) || []);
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
    await create({ name: `${f.name} (cópia)`, trigger_type: f.trigger_type, trigger_value: f.trigger_value, trigger_options: f.trigger_options, channel_ids: f.channel_ids, nodes: f.nodes, edges: f.edges });
  };

  const remove = async (f: FlowRow) => {
    if (!window.confirm(`Apagar o fluxo "${f.name}"?`)) return;
    const { error } = await db.from("flows").delete().eq("id", f.id);
    if (error) toast({ title: "Não foi possível apagar", description: error.message, variant: "destructive" });
    load();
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
                        {triggerLabel(f.trigger_type, f.trigger_value)}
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

    </AppLayout>
  );
}
