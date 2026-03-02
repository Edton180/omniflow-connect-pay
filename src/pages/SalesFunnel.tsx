import { useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTenantAccess } from "@/hooks/useTenantAccess";
import { useLanguage } from "@/hooks/useLanguage";
import { Plus, Loader2, TrendingUp, Settings2, Trash2, ArrowUp, ArrowDown } from "lucide-react";

const DEFAULT_STAGES = [
  { name: "Prospecção", color: "#6366F1", position: 0 },
  { name: "Qualificação", color: "#8B5CF6", position: 1 },
  { name: "Proposta", color: "#3B82F6", position: 2 },
  { name: "Negociação", color: "#F59E0B", position: 3 },
  { name: "Fechamento", color: "#10B981", position: 4 },
];

export default function SalesFunnel() {
  const { toast } = useToast();
  const { t } = useLanguage();
  const { tenantId } = useTenantAccess();
  const queryClient = useQueryClient();
  const [oppDialog, setOppDialog] = useState(false);
  const [stageDialog, setStageDialog] = useState(false);
  const [editingOpp, setEditingOpp] = useState<any>(null);
  const [selectedStageId, setSelectedStageId] = useState("");
  const [formData, setFormData] = useState({ title: "", value: "", probability: "50", notes: "", expected_close_date: "", contact_id: "" });
  const [newStageName, setNewStageName] = useState("");
  const [newStageColor, setNewStageColor] = useState("#6366F1");

  const { data: stages = [], isLoading: stagesLoading } = useQuery({
    queryKey: ["sales_funnel_stages", tenantId],
    queryFn: async () => {
      if (!tenantId) return [];
      const { data, error } = await supabase.from("sales_funnel_stages").select("*").eq("tenant_id", tenantId).eq("is_active", true).order("position");
      if (error) throw error;
      return data || [];
    },
    enabled: !!tenantId,
  });

  const { data: opportunities = [] } = useQuery({
    queryKey: ["sales_opportunities", tenantId],
    queryFn: async () => {
      if (!tenantId) return [];
      const { data, error } = await supabase.from("sales_opportunities").select("*, contacts(name, phone, email)").eq("tenant_id", tenantId).eq("status", "open").order("created_at", { ascending: false });
      if (error) throw error;
      return data || [];
    },
    enabled: !!tenantId,
  });

  const { data: contacts = [] } = useQuery({
    queryKey: ["contacts_for_funnel", tenantId],
    queryFn: async () => {
      if (!tenantId) return [];
      const { data } = await supabase.from("contacts").select("id, name").eq("tenant_id", tenantId).order("name").limit(200);
      return data || [];
    },
    enabled: !!tenantId,
  });

  const initStagesMutation = useMutation({
    mutationFn: async () => {
      if (!tenantId) throw new Error("No tenant");
      const { error } = await supabase.from("sales_funnel_stages").insert(DEFAULT_STAGES.map((s) => ({ ...s, tenant_id: tenantId })));
      if (error) throw error;
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["sales_funnel_stages"] }); toast({ title: t("salesFunnel.stageCreated") }); },
  });

  const addStageMutation = useMutation({
    mutationFn: async () => {
      if (!tenantId || !newStageName.trim()) throw new Error("Missing data");
      const maxPos = stages.length > 0 ? Math.max(...stages.map((s: any) => s.position)) + 1 : 0;
      const { error } = await supabase.from("sales_funnel_stages").insert({ tenant_id: tenantId, name: newStageName, color: newStageColor, position: maxPos });
      if (error) throw error;
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["sales_funnel_stages"] }); toast({ title: t("salesFunnel.stageCreated") }); setNewStageName(""); },
  });

  const updateStageMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: any }) => {
      const { error } = await supabase.from("sales_funnel_stages").update(data).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["sales_funnel_stages"] }); toast({ title: t("salesFunnel.stageUpdated") }); },
  });

  const deleteStageMutation = useMutation({
    mutationFn: async (id: string) => {
      // Move opportunities to first stage if needed
      const firstStage = stages.find((s: any) => s.id !== id);
      if (firstStage) {
        await supabase.from("sales_opportunities").update({ stage_id: firstStage.id }).eq("stage_id", id);
      }
      const { error } = await supabase.from("sales_funnel_stages").update({ is_active: false }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["sales_funnel_stages"] }); queryClient.invalidateQueries({ queryKey: ["sales_opportunities"] }); toast({ title: t("salesFunnel.stageDeleted") }); },
  });

  const saveOppMutation = useMutation({
    mutationFn: async () => {
      if (!tenantId || !selectedStageId) throw new Error("Missing data");
      const data = { tenant_id: tenantId, stage_id: selectedStageId, title: formData.title, value: parseFloat(formData.value) || 0, probability: parseInt(formData.probability) || 50, notes: formData.notes || null, expected_close_date: formData.expected_close_date || null, contact_id: formData.contact_id || null, status: "open" as const };
      if (editingOpp) { const { error } = await supabase.from("sales_opportunities").update(data).eq("id", editingOpp.id); if (error) throw error; }
      else { const { error } = await supabase.from("sales_opportunities").insert(data); if (error) throw error; }
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["sales_opportunities"] }); toast({ title: editingOpp ? t("salesFunnel.opportunityUpdated") : t("salesFunnel.opportunityCreated") }); resetOppForm(); },
    onError: (err: any) => toast({ title: t("common.error"), description: err.message, variant: "destructive" }),
  });

  const moveOpportunity = useMutation({
    mutationFn: async ({ oppId, newStageId }: { oppId: string; newStageId: string }) => {
      const { error } = await supabase.from("sales_opportunities").update({ stage_id: newStageId }).eq("id", oppId);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["sales_opportunities"] }),
  });

  const markWonLost = useMutation({
    mutationFn: async ({ oppId, status }: { oppId: string; status: string }) => {
      const { error } = await supabase.from("sales_opportunities").update({ status }).eq("id", oppId);
      if (error) throw error;
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["sales_opportunities"] }); toast({ title: t("salesFunnel.statusUpdated") }); },
  });

  const resetOppForm = () => { setOppDialog(false); setEditingOpp(null); setSelectedStageId(""); setFormData({ title: "", value: "", probability: "50", notes: "", expected_close_date: "", contact_id: "" }); };
  const openNewOpp = (stageId: string) => { resetOppForm(); setSelectedStageId(stageId); setOppDialog(true); };
  const openEditOpp = (opp: any) => { setEditingOpp(opp); setSelectedStageId(opp.stage_id); setFormData({ title: opp.title, value: opp.value?.toString() || "", probability: opp.probability?.toString() || "50", notes: opp.notes || "", expected_close_date: opp.expected_close_date ? opp.expected_close_date.split("T")[0] : "", contact_id: opp.contact_id || "" }); setOppDialog(true); };

  const totalPipeline = opportunities.reduce((s: number, o: any) => s + (Number(o.value) || 0), 0);
  const weightedPipeline = opportunities.reduce((s: number, o: any) => s + (Number(o.value) || 0) * ((o.probability || 0) / 100), 0);

  if (stagesLoading) return <AppLayout><div className="flex justify-center items-center h-64"><Loader2 className="h-8 w-8 animate-spin" /></div></AppLayout>;

  if (stages.length === 0) {
    return (
      <AppLayout>
        <div className="p-6 flex flex-col items-center justify-center h-[60vh] gap-4">
          <TrendingUp className="h-16 w-16 text-muted-foreground" />
          <h2 className="text-xl font-semibold">{t("salesFunnel.title")}</h2>
          <p className="text-muted-foreground text-center max-w-md">{t("salesFunnel.setupMessage")}</p>
          <Button onClick={() => initStagesMutation.mutate()} disabled={initStagesMutation.isPending}>
            {initStagesMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />} {t("salesFunnel.createDefaultFunnel")}
          </Button>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="p-4 md:p-6 space-y-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2"><TrendingUp className="h-6 w-6 text-primary" /> {t("salesFunnel.title")}</h1>
            <p className="text-muted-foreground text-sm">{t("salesFunnel.subtitle")}</p>
          </div>
          <Button variant="outline" onClick={() => setStageDialog(true)}><Settings2 className="h-4 w-4 mr-2" /> {t("salesFunnel.stageSettings")}</Button>
        </div>

        <div className="grid grid-cols-3 gap-4">
          <Card><CardContent className="p-4 text-center"><div className="text-2xl font-bold">{opportunities.length}</div><div className="text-xs text-muted-foreground">{t("salesFunnel.opportunities")}</div></CardContent></Card>
          <Card><CardContent className="p-4 text-center"><div className="text-2xl font-bold text-primary">R$ {totalPipeline.toFixed(0)}</div><div className="text-xs text-muted-foreground">{t("salesFunnel.totalPipeline")}</div></CardContent></Card>
          <Card><CardContent className="p-4 text-center"><div className="text-2xl font-bold text-green-600">R$ {weightedPipeline.toFixed(0)}</div><div className="text-xs text-muted-foreground">{t("salesFunnel.weightedPipeline")}</div></CardContent></Card>
        </div>

        <div className="flex gap-4 overflow-x-auto pb-4">
          {stages.map((stage: any) => {
            const stageOpps = opportunities.filter((o: any) => o.stage_id === stage.id);
            const stageTotal = stageOpps.reduce((s: number, o: any) => s + (Number(o.value) || 0), 0);
            return (
              <div key={stage.id} className="flex-shrink-0 w-72">
                <div className="rounded-t-lg p-3 text-white font-semibold flex items-center justify-between" style={{ backgroundColor: stage.color }}>
                  <span>{stage.name} ({stageOpps.length})</span>
                  <span className="text-xs opacity-80">R$ {stageTotal.toFixed(0)}</span>
                </div>
                <div className="bg-muted/50 rounded-b-lg p-2 space-y-2 min-h-[200px]">
                  {stageOpps.map((opp: any) => (
                    <Card key={opp.id} className="cursor-pointer hover:shadow-md transition-shadow" onClick={() => openEditOpp(opp)}>
                      <CardContent className="p-3 space-y-2">
                        <h4 className="font-medium text-sm truncate">{opp.title}</h4>
                        {opp.contacts && <p className="text-xs text-muted-foreground">{opp.contacts.name}</p>}
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-semibold text-green-600">R$ {Number(opp.value || 0).toFixed(0)}</span>
                          <Badge variant="outline" className="text-xs">{opp.probability}%</Badge>
                        </div>
                        <div className="flex gap-1 flex-wrap">
                          {stages.filter((s: any) => s.id !== opp.stage_id).slice(0, 3).map((s: any) => (
                            <Button key={s.id} variant="ghost" size="sm" className="text-xs h-6 px-2" onClick={(e) => { e.stopPropagation(); moveOpportunity.mutate({ oppId: opp.id, newStageId: s.id }); }}>
                              → {s.name.substring(0, 8)}
                            </Button>
                          ))}
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                  <Button variant="ghost" size="sm" className="w-full" onClick={() => openNewOpp(stage.id)}><Plus className="h-3 w-3 mr-1" /> {t("salesFunnel.add")}</Button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Stage Management Dialog */}
        <Dialog open={stageDialog} onOpenChange={setStageDialog}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>{t("salesFunnel.manageStages")}</DialogTitle>
              <DialogDescription>{t("salesFunnel.manageStagesDesc")}</DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              {stages.map((stage: any, idx: number) => (
                <div key={stage.id} className="flex items-center gap-2">
                  <input type="color" value={stage.color} onChange={(e) => updateStageMutation.mutate({ id: stage.id, data: { color: e.target.value } })} className="w-8 h-8 rounded cursor-pointer border-0" />
                  <Input defaultValue={stage.name} onBlur={(e) => { if (e.target.value !== stage.name) updateStageMutation.mutate({ id: stage.id, data: { name: e.target.value } }); }} className="flex-1" />
                  <Button variant="ghost" size="icon" disabled={idx === 0} onClick={() => { updateStageMutation.mutate({ id: stage.id, data: { position: stages[idx - 1].position } }); updateStageMutation.mutate({ id: stages[idx - 1].id, data: { position: stage.position } }); }}><ArrowUp className="h-4 w-4" /></Button>
                  <Button variant="ghost" size="icon" disabled={idx === stages.length - 1} onClick={() => { updateStageMutation.mutate({ id: stage.id, data: { position: stages[idx + 1].position } }); updateStageMutation.mutate({ id: stages[idx + 1].id, data: { position: stage.position } }); }}><ArrowDown className="h-4 w-4" /></Button>
                  {stages.length > 1 && <Button variant="ghost" size="icon" onClick={() => { if (confirm(t("salesFunnel.deleteStageConfirm"))) deleteStageMutation.mutate(stage.id); }}><Trash2 className="h-4 w-4 text-destructive" /></Button>}
                </div>
              ))}
              <div className="flex items-center gap-2 pt-2 border-t">
                <input type="color" value={newStageColor} onChange={(e) => setNewStageColor(e.target.value)} className="w-8 h-8 rounded cursor-pointer border-0" />
                <Input value={newStageName} onChange={(e) => setNewStageName(e.target.value)} placeholder={t("salesFunnel.stageName")} className="flex-1" />
                <Button size="sm" onClick={() => addStageMutation.mutate()} disabled={!newStageName.trim()}><Plus className="h-4 w-4 mr-1" /> {t("salesFunnel.addStage")}</Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        {/* Opportunity Dialog */}
        <Dialog open={oppDialog} onOpenChange={setOppDialog}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>{editingOpp ? t("salesFunnel.editOpportunity") : t("salesFunnel.newOpportunity")}</DialogTitle>
              <DialogDescription>{t("salesFunnel.opportunityDetails")}</DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2"><Label>{t("salesFunnel.titleField")} *</Label><Input value={formData.title} onChange={(e) => setFormData({ ...formData, title: e.target.value })} /></div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2"><Label>{t("salesFunnel.value")}</Label><Input type="number" step="0.01" value={formData.value} onChange={(e) => setFormData({ ...formData, value: e.target.value })} /></div>
                <div className="space-y-2"><Label>{t("salesFunnel.probability")}</Label><Input type="number" min="0" max="100" value={formData.probability} onChange={(e) => setFormData({ ...formData, probability: e.target.value })} /></div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2"><Label>{t("salesFunnel.stage")}</Label>
                  <Select value={selectedStageId} onValueChange={setSelectedStageId}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{stages.map((s: any) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent></Select>
                </div>
                <div className="space-y-2"><Label>{t("salesFunnel.contact")}</Label>
                  <Select value={formData.contact_id} onValueChange={(v) => setFormData({ ...formData, contact_id: v })}><SelectTrigger><SelectValue placeholder={t("calendar.selectContact")} /></SelectTrigger><SelectContent>{contacts.map((c: any) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent></Select>
                </div>
              </div>
              <div className="space-y-2"><Label>{t("salesFunnel.closeForecast")}</Label><Input type="date" value={formData.expected_close_date} onChange={(e) => setFormData({ ...formData, expected_close_date: e.target.value })} /></div>
              <div className="space-y-2"><Label>{t("salesFunnel.notes")}</Label><Textarea value={formData.notes} onChange={(e) => setFormData({ ...formData, notes: e.target.value })} rows={2} /></div>
              <div className="flex justify-between pt-4">
                <div className="flex gap-2">
                  {editingOpp && (
                    <>
                      <Button variant="outline" size="sm" className="text-green-600" onClick={() => { markWonLost.mutate({ oppId: editingOpp.id, status: "won" }); setOppDialog(false); }}>✓ {t("salesFunnel.won")}</Button>
                      <Button variant="outline" size="sm" className="text-red-600" onClick={() => { markWonLost.mutate({ oppId: editingOpp.id, status: "lost" }); setOppDialog(false); }}>✗ {t("salesFunnel.lost")}</Button>
                    </>
                  )}
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" onClick={resetOppForm}>{t("salesFunnel.cancel")}</Button>
                  <Button onClick={() => saveOppMutation.mutate()} disabled={saveOppMutation.isPending || !formData.title.trim()}>
                    {saveOppMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                    {editingOpp ? t("salesFunnel.update") : t("salesFunnel.create")}
                  </Button>
                </div>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </AppLayout>
  );
}
