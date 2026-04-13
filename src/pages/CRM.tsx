import { useState, useCallback } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTenantAccess } from "@/hooks/useTenantAccess";
import { useLanguage } from "@/hooks/useLanguage";
import { Plus, Loader2, TrendingUp, Settings2, Trash2, Pencil, X, MessageSquare, Users2, DollarSign, Target, GripVertical } from "lucide-react";
import { useNavigate } from "react-router-dom";

const DEFAULT_COLUMNS = [
  { name: "Prospecção", color: "#6366F1", position: 0 },
  { name: "Qualificação", color: "#8B5CF6", position: 1 },
  { name: "Proposta", color: "#3B82F6", position: 2 },
  { name: "Negociação", color: "#F59E0B", position: 3 },
  { name: "Fechamento", color: "#10B981", position: 4 },
];

export default function CRM() {
  const { toast } = useToast();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const { tenantId } = useTenantAccess();
  const queryClient = useQueryClient();
  const [leadDialog, setLeadDialog] = useState(false);
  const [columnDialog, setColumnDialog] = useState(false);
  const [editingLead, setEditingLead] = useState<any>(null);
  const [selectedColumnId, setSelectedColumnId] = useState("");
  const [draggedLead, setDraggedLead] = useState<any>(null);
  const [formData, setFormData] = useState({ name: "", email: "", phone: "", value: "", notes: "" });
  const [columnForm, setColumnForm] = useState({ name: "", color: "#6366F1" });

  // Fetch columns
  const { data: columns = [], isLoading } = useQuery({
    queryKey: ["crm_columns", tenantId],
    queryFn: async () => {
      if (!tenantId) return [];
      const { data, error } = await supabase.from("crm_columns").select("*").eq("tenant_id", tenantId).order("position");
      if (error) throw error;
      return data || [];
    },
    enabled: !!tenantId,
  });

  // Fetch leads
  const { data: leads = [] } = useQuery({
    queryKey: ["crm_leads", tenantId],
    queryFn: async () => {
      if (!tenantId) return [];
      const { data, error } = await supabase.from("crm_leads").select("*").eq("tenant_id", tenantId).order("position");
      if (error) throw error;
      return data || [];
    },
    enabled: !!tenantId,
  });

  // Fetch contacts for linking
  const { data: contacts = [] } = useQuery({
    queryKey: ["contacts_crm", tenantId],
    queryFn: async () => {
      if (!tenantId) return [];
      const { data } = await supabase.from("contacts").select("id, name, phone, email").eq("tenant_id", tenantId).order("name").limit(200);
      return data || [];
    },
    enabled: !!tenantId,
  });

  // Init default columns
  const initColumnsMutation = useMutation({
    mutationFn: async () => {
      if (!tenantId) throw new Error("No tenant");
      const { error } = await supabase.from("crm_columns").insert(DEFAULT_COLUMNS.map(c => ({ ...c, tenant_id: tenantId })));
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["crm_columns"] });
      toast({ title: "Colunas criadas com sucesso!" });
    },
  });

  // Add column
  const addColumnMutation = useMutation({
    mutationFn: async () => {
      if (!tenantId || !columnForm.name.trim()) throw new Error("Missing data");
      const { error } = await supabase.from("crm_columns").insert({
        tenant_id: tenantId,
        name: columnForm.name.trim(),
        color: columnForm.color,
        position: columns.length,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["crm_columns"] });
      setColumnForm({ name: "", color: "#6366F1" });
      toast({ title: "Coluna adicionada!" });
    },
  });

  // Delete column
  const deleteColumnMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("crm_columns").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["crm_columns"] });
      queryClient.invalidateQueries({ queryKey: ["crm_leads"] });
      toast({ title: "Coluna removida!" });
    },
  });

  // Save lead
  const saveLeadMutation = useMutation({
    mutationFn: async () => {
      if (!tenantId || !selectedColumnId || !formData.name.trim()) throw new Error("Missing data");
      const data = {
        tenant_id: tenantId,
        column_id: selectedColumnId,
        name: formData.name.trim(),
        email: formData.email?.trim() || null,
        phone: formData.phone?.trim() || null,
        value: parseFloat(formData.value) || null,
        notes: formData.notes?.trim() || null,
        position: editingLead ? editingLead.position : leads.filter(l => l.column_id === selectedColumnId).length,
      };
      if (editingLead) {
        const { error } = await supabase.from("crm_leads").update(data).eq("id", editingLead.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("crm_leads").insert(data);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["crm_leads"] });
      toast({ title: editingLead ? "Lead atualizado!" : "Lead criado!" });
      resetLeadForm();
    },
    onError: (err: any) => toast({ title: "Erro", description: err.message, variant: "destructive" }),
  });

  // Move lead (drag-drop)
  const moveLeadMutation = useMutation({
    mutationFn: async ({ leadId, columnId }: { leadId: string; columnId: string }) => {
      const { error } = await supabase.from("crm_leads").update({ column_id: columnId }).eq("id", leadId);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["crm_leads"] }),
  });

  // Delete lead
  const deleteLeadMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("crm_leads").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["crm_leads"] });
      toast({ title: "Lead removido!" });
    },
  });

  const resetLeadForm = () => {
    setLeadDialog(false);
    setEditingLead(null);
    setSelectedColumnId("");
    setFormData({ name: "", email: "", phone: "", value: "", notes: "" });
  };

  const openNewLead = (columnId: string) => {
    resetLeadForm();
    setSelectedColumnId(columnId);
    setLeadDialog(true);
  };

  const openEditLead = (lead: any) => {
    setEditingLead(lead);
    setSelectedColumnId(lead.column_id);
    setFormData({
      name: lead.name || "",
      email: lead.email || "",
      phone: lead.phone || "",
      value: lead.value?.toString() || "",
      notes: lead.notes || "",
    });
    setLeadDialog(true);
  };

  const handleDragStart = (lead: any) => setDraggedLead(lead);
  const handleDragOver = (e: React.DragEvent) => e.preventDefault();
  const handleDrop = (columnId: string) => {
    if (draggedLead && draggedLead.column_id !== columnId) {
      moveLeadMutation.mutate({ leadId: draggedLead.id, columnId });
    }
    setDraggedLead(null);
  };

  // Pipeline metrics
  const totalPipeline = leads.reduce((s, l: any) => s + (Number(l.value) || 0), 0);
  const totalLeads = leads.length;

  if (isLoading) {
    return (
      <AppLayout>
        <div className="flex justify-center items-center h-64">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      </AppLayout>
    );
  }

  if (columns.length === 0) {
    return (
      <AppLayout>
        <div className="p-6 flex flex-col items-center justify-center h-[60vh] gap-4">
          <Users2 className="h-16 w-16 text-muted-foreground" />
          <h2 className="text-xl font-semibold">CRM & Funil de Vendas</h2>
          <p className="text-muted-foreground text-center max-w-md">
            Gerencie seus leads e oportunidades de venda em um pipeline visual.
            Crie as colunas padrão para começar.
          </p>
          <Button onClick={() => initColumnsMutation.mutate()} disabled={initColumnsMutation.isPending}>
            {initColumnsMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            Criar Pipeline Padrão
          </Button>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="p-4 md:p-6 space-y-4">
        {/* Header */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <Target className="h-6 w-6 text-primary" />
              CRM & Funil de Vendas
            </h1>
            <p className="text-muted-foreground text-sm">Gerencie leads, oportunidades e pipeline de vendas</p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setColumnDialog(true)}>
              <Settings2 className="h-4 w-4 mr-2" /> Gerenciar Colunas
            </Button>
            <Button size="sm" onClick={() => { resetLeadForm(); setSelectedColumnId(columns[0]?.id || ""); setLeadDialog(true); }}>
              <Plus className="h-4 w-4 mr-2" /> Novo Lead
            </Button>
          </div>
        </div>

        {/* Metrics */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Card>
            <CardContent className="p-4 text-center">
              <div className="text-2xl font-bold">{totalLeads}</div>
              <div className="text-xs text-muted-foreground">Total de Leads</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 text-center">
              <div className="text-2xl font-bold text-primary">R$ {totalPipeline.toLocaleString("pt-BR", { minimumFractionDigits: 0 })}</div>
              <div className="text-xs text-muted-foreground">Pipeline Total</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 text-center">
              <div className="text-2xl font-bold">{columns.length}</div>
              <div className="text-xs text-muted-foreground">Etapas</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 text-center">
              <div className="text-2xl font-bold text-green-600">
                {leads.filter((l: any) => l.column_id === columns[columns.length - 1]?.id).length}
              </div>
              <div className="text-xs text-muted-foreground">Em Fechamento</div>
            </CardContent>
          </Card>
        </div>

        {/* Kanban Board */}
        <div className="flex gap-3 overflow-x-auto pb-4">
          {columns.map((col: any) => {
            const colLeads = leads.filter((l: any) => l.column_id === col.id);
            const colTotal = colLeads.reduce((s: number, l: any) => s + (Number(l.value) || 0), 0);
            return (
              <div
                key={col.id}
                className="flex-shrink-0 w-72"
                onDragOver={handleDragOver}
                onDrop={() => handleDrop(col.id)}
              >
                {/* Column Header */}
                <div
                  className="rounded-t-lg p-3 text-white font-semibold flex items-center justify-between"
                  style={{ backgroundColor: col.color }}
                >
                  <div className="flex items-center gap-2">
                    <span>{col.name}</span>
                    <Badge variant="secondary" className="bg-white/20 text-white text-xs">
                      {colLeads.length}
                    </Badge>
                  </div>
                  {colTotal > 0 && (
                    <span className="text-xs opacity-80">R$ {colTotal.toLocaleString("pt-BR", { minimumFractionDigits: 0 })}</span>
                  )}
                </div>

                {/* Cards */}
                <div className="bg-muted/50 rounded-b-lg p-2 space-y-2 min-h-[200px]">
                  {colLeads.map((lead: any) => (
                    <Card
                      key={lead.id}
                      className="cursor-grab hover:shadow-md transition-shadow group active:cursor-grabbing"
                      draggable
                      onDragStart={() => handleDragStart(lead)}
                    >
                      <CardContent className="p-3 space-y-2">
                        <div className="flex items-start justify-between gap-1">
                          <div className="flex-1 min-w-0">
                            <h4 className="font-medium text-sm truncate">{lead.name}</h4>
                            {lead.email && <p className="text-xs text-muted-foreground truncate">{lead.email}</p>}
                            {lead.phone && <p className="text-xs text-muted-foreground">{lead.phone}</p>}
                          </div>
                          <div className="flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                            <Button variant="ghost" size="icon" className="h-6 w-6" onClick={(e) => { e.stopPropagation(); openEditLead(lead); }}>
                              <Pencil className="h-3 w-3" />
                            </Button>
                            {lead.ticket_id && (
                              <Button variant="ghost" size="icon" className="h-6 w-6" onClick={(e) => { e.stopPropagation(); navigate(`/tickets/${lead.ticket_id}`); }}>
                                <MessageSquare className="h-3 w-3" />
                              </Button>
                            )}
                            <Button variant="ghost" size="icon" className="h-6 w-6 text-destructive" onClick={(e) => { e.stopPropagation(); if (confirm("Excluir este lead?")) deleteLeadMutation.mutate(lead.id); }}>
                              <X className="h-3 w-3" />
                            </Button>
                          </div>
                        </div>

                        {(lead.value || lead.ticket_id) && (
                          <div className="flex items-center justify-between pt-1 border-t">
                            {lead.value ? (
                              <span className="text-sm font-semibold text-green-600 flex items-center gap-1">
                                <DollarSign className="h-3 w-3" />
                                R$ {Number(lead.value).toLocaleString("pt-BR", { minimumFractionDigits: 0 })}
                              </span>
                            ) : <span />}
                            {lead.ticket_id && (
                              <Badge variant="outline" className="text-xs">Ticket ativo</Badge>
                            )}
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  ))}

                  <Button variant="ghost" size="sm" className="w-full text-muted-foreground" onClick={() => openNewLead(col.id)}>
                    <Plus className="h-3 w-3 mr-1" /> Adicionar
                  </Button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Column Management Dialog */}
        <Dialog open={columnDialog} onOpenChange={setColumnDialog}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>Gerenciar Colunas</DialogTitle>
              <DialogDescription>Adicione, edite ou remova etapas do seu pipeline</DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              {columns.map((col: any) => (
                <div key={col.id} className="flex items-center gap-2">
                  <div className="w-4 h-4 rounded-full flex-shrink-0" style={{ backgroundColor: col.color }} />
                  <span className="flex-1 text-sm font-medium">{col.name}</span>
                  <Badge variant="outline" className="text-xs">{leads.filter((l: any) => l.column_id === col.id).length} leads</Badge>
                  {columns.length > 1 && (
                    <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => { if (confirm(`Excluir coluna "${col.name}"? Os leads serão removidos.`)) deleteColumnMutation.mutate(col.id); }}>
                      <Trash2 className="h-3.5 w-3.5 text-destructive" />
                    </Button>
                  )}
                </div>
              ))}
              <div className="flex items-center gap-2 pt-3 border-t">
                <input type="color" value={columnForm.color} onChange={(e) => setColumnForm({ ...columnForm, color: e.target.value })} className="w-8 h-8 rounded cursor-pointer border-0" />
                <Input value={columnForm.name} onChange={(e) => setColumnForm({ ...columnForm, name: e.target.value })} placeholder="Nome da nova coluna" className="flex-1" />
                <Button size="sm" onClick={() => addColumnMutation.mutate()} disabled={!columnForm.name.trim() || addColumnMutation.isPending}>
                  <Plus className="h-4 w-4 mr-1" /> Adicionar
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        {/* Lead Dialog */}
        <Dialog open={leadDialog} onOpenChange={setLeadDialog}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>{editingLead ? "Editar Lead" : "Novo Lead"}</DialogTitle>
              <DialogDescription>Preencha os dados do lead / oportunidade</DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Nome *</Label>
                <Input value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} placeholder="Nome do lead ou oportunidade" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>E-mail</Label>
                  <Input type="email" value={formData.email} onChange={(e) => setFormData({ ...formData, email: e.target.value })} placeholder="email@exemplo.com" />
                </div>
                <div className="space-y-2">
                  <Label>Telefone</Label>
                  <Input value={formData.phone} onChange={(e) => setFormData({ ...formData, phone: e.target.value })} placeholder="(11) 99999-9999" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Valor (R$)</Label>
                  <Input type="number" step="0.01" value={formData.value} onChange={(e) => setFormData({ ...formData, value: e.target.value })} placeholder="0,00" />
                </div>
                <div className="space-y-2">
                  <Label>Etapa</Label>
                  <Select value={selectedColumnId} onValueChange={setSelectedColumnId}>
                    <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                    <SelectContent>
                      {columns.map((c: any) => (
                        <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-2">
                <Label>Observações</Label>
                <Textarea value={formData.notes} onChange={(e) => setFormData({ ...formData, notes: e.target.value })} rows={2} placeholder="Notas sobre o lead..." />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={resetLeadForm}>Cancelar</Button>
                <Button onClick={() => saveLeadMutation.mutate()} disabled={!formData.name.trim() || !selectedColumnId || saveLeadMutation.isPending}>
                  {saveLeadMutation.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
                  {editingLead ? "Salvar" : "Criar Lead"}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </AppLayout>
  );
}
