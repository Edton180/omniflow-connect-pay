import { useState, useCallback, useMemo, useRef } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { getReadableForeground } from "@/lib/color-utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/hooks/use-toast";
import { db } from "@/lib/db";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTenantAccess } from "@/hooks/useTenantAccess";
import { useLanguage } from "@/hooks/useLanguage";
import {
  Plus, Loader2, TrendingUp, Settings2, Trash2, Pencil, X, MessageSquare,
  Users2, DollarSign, Target, Search, ArrowRight, Phone, Mail,
  Percent, Award, Filter, UserPlus, AlarmClock, CalendarClock, Trophy, ThumbsDown, Layers, RotateCcw, LayoutGrid, List, CalendarDays, BarChart3, SlidersHorizontal, CalendarX, Zap, Megaphone
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { RecordTasks } from "@/components/tasks/TicketTasks";
import { ScheduleMessageDialog } from "@/components/scheduled/ScheduleMessageDialog";
import { FieldsDialog, FieldInput, LeadsTable, LeadsCalendar, SalesReport, isOverdue, dueOf, fmtDate, type CrmField } from "@/components/crm/CrmViews";
import { StageAutomationsDialog, automationCount } from "@/components/crm/StageAutomations";
import { PipelinesDialog, LoseDialog, TrashDialog, celebrate, createPipeline, type Pipeline } from "@/components/crm/CrmBoards";
import { EditableStatusTabs, TabsEditorDialog, ColumnTitle, ColumnMenu, AddColumnTile, DeleteColumnDialog, pipelineTabs, leadInTab } from "@/components/crm/BoardEditing";
import { OriginBadge } from "@/components/marketing/OriginBadge";
import { OriginEditor } from "@/components/marketing/OriginEditor";
import { parseOrigin, type Origin } from "@/lib/origin";

const PIPELINE_KEY = "crm.pipeline";
const VIEW_KEY = "crm.view";
const EMPTY_FORM = { name: "", email: "", phone: "", value: "", notes: "", contact_id: "", due_date: "", custom: {} as Record<string, unknown>, origin: null as Origin | null };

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
  const [dragOverColumnId, setDragOverColumnId] = useState<string | null>(null);
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [columnForm, setColumnForm] = useState({ name: "", color: "#6366F1" });
  const [searchQuery, setSearchQuery] = useState("");
  const [filterColumn, setFilterColumn] = useState("all");
  const [statusFilter, setStatusFilter] = useState("open");
  const [originFilter, setOriginFilter] = useState("all");
  const [pipelinesOpen, setPipelinesOpen] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
  const [loseLead, setLoseLead] = useState<any>(null);
  const [view, setView] = useState<string>(() => localStorage.getItem(VIEW_KEY) || "board");
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [fieldsOpen, setFieldsOpen] = useState(false);
  const [automationStage, setAutomationStage] = useState<any>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [tabsOpen, setTabsOpen] = useState(false);
  const [renamingColumn, setRenamingColumn] = useState<string | null>(null);
  const [deletingColumn, setDeletingColumn] = useState<any>(null);
  const [pickedPipeline, setPickedPipeline] = useState<string>(() => localStorage.getItem(PIPELINE_KEY) || "");

  const { data: pipelines = [], isLoading: loadingPipelines } = useQuery({
    queryKey: ["crm_pipelines", tenantId],
    queryFn: async () => {
      if (!tenantId) return [];
      const { data, error } = await db.from("crm_pipelines").select("*").eq("tenant_id", tenantId).order("position").order("created_at");
      if (error) throw error;
      return (data || []) as Pipeline[];
    },
    enabled: !!tenantId,
  });
  const activePipelines = pipelines.filter((p) => !p.deleted_at);
  const pipeline = activePipelines.find((p) => p.id === pickedPipeline) || activePipelines[0];
  const isSales = pipeline?.kind !== "management";
  const tabs = useMemo(() => pipelineTabs(pipeline?.status_tabs), [pipeline]);
  const visibleTabs = tabs.filter((t) => !t.hidden);
  const activeTab = visibleTabs.find((t) => t.key === statusFilter) || visibleTabs[0];
  const selectPipeline = (id: string) => {
    localStorage.setItem(PIPELINE_KEY, id);
    setPickedPipeline(id);
    setFilterColumn("all");
  };
  const refreshPipelines = () => {
    queryClient.invalidateQueries({ queryKey: ["crm_pipelines"] });
    queryClient.invalidateQueries({ queryKey: ["crm_columns"] });
  };

  const { data: columns = [], isLoading: loadingColumns } = useQuery({
    queryKey: ["crm_columns", tenantId, pipeline?.id],
    queryFn: async () => {
      if (!tenantId || !pipeline) return [];
      const { data, error } = await db.from("crm_columns").select("*").eq("pipeline_id", pipeline.id).order("position");
      if (error) throw error;
      return data || [];
    },
    enabled: !!tenantId && !!pipeline,
  });
  const isLoading = loadingPipelines || loadingColumns;

  const { data: allFields = [] } = useQuery({
    queryKey: ["crm_fields", tenantId],
    queryFn: async () => {
      const { data, error } = await db.from("crm_fields").select("*").eq("tenant_id", tenantId!).order("position");
      if (error) throw error;
      return (data || []) as CrmField[];
    },
    enabled: !!tenantId,
  });
  const fields = allFields.filter((f) => !f.pipeline_id || f.pipeline_id === pipeline?.id);
  const pickView = (v: string) => { localStorage.setItem(VIEW_KEY, v); setView(v); };

  const { data: leads = [] } = useQuery({
    queryKey: ["crm_leads", tenantId],
    queryFn: async () => {
      if (!tenantId) return [];
      const { data, error } = await db.from("crm_leads").select("*, contacts(name, phone, email, avatar_url), lost_reason:crm_loss_reasons(name)").eq("tenant_id", tenantId).is("deleted_at", null).order("position");
      if (error) throw error;
      return data || [];
    },
    enabled: !!tenantId,
  });

  // Lembretes (tarefas abertas) de cada lead: o próximo prazo aparece no cartão
  const { data: leadTasks = {} } = useQuery({
    queryKey: ["crm_lead_tasks", tenantId],
    queryFn: async () => {
      if (!tenantId) return {};
      const { data } = await db.from("tasks").select("id, lead_id, due_at").eq("tenant_id", tenantId)
        .not("lead_id", "is", null).neq("status", "done").order("due_at", { ascending: true, nullsFirst: false }).limit(1000);
      const byLead: Record<string, { count: number; next: string | null }> = {};
      for (const t of (data as { lead_id: string; due_at: string | null }[]) || []) {
        const cur = byLead[t.lead_id] || { count: 0, next: null };
        cur.count += 1;
        if (t.due_at && (!cur.next || t.due_at < cur.next)) cur.next = t.due_at;
        byLead[t.lead_id] = cur;
      }
      return byLead;
    },
    enabled: !!tenantId,
  });
  // Mensagens agendadas de cada card: azul = agendada, laranja = falhou, cinza = já enviada
  const { data: leadSchedules = {} } = useQuery({
    queryKey: ["crm_lead_schedules", tenantId],
    queryFn: async () => {
      if (!tenantId) return {};
      const { data } = await db.from("scheduled_messages").select("lead_id, status, send_at").eq("tenant_id", tenantId)
        .not("lead_id", "is", null).in("status", ["pending", "failed", "sent"]).order("send_at", { ascending: false }).limit(2000);
      const byLead: Record<string, { status: "pending" | "failed" | "sent"; at: string }> = {};
      const rank = { pending: 3, failed: 2, sent: 1 } as const;
      for (const r of (data as { lead_id: string; status: "pending" | "failed" | "sent"; send_at: string }[]) || []) {
        const cur = byLead[r.lead_id];
        // pendente mostra a mais próxima; as outras, a mais recente
        if (!cur || rank[r.status] > rank[cur.status] || (r.status === "pending" && cur.status === "pending" && r.send_at < cur.at)) {
          byLead[r.lead_id] = { status: r.status, at: r.send_at };
        }
      }
      return byLead;
    },
    enabled: !!tenantId,
  });
  const [scheduleLead, setScheduleLead] = useState<any>(null);

  const refreshLeadTasks = useCallback(() => queryClient.invalidateQueries({ queryKey: ["crm_lead_tasks", tenantId] }), [queryClient, tenantId]);

  const { data: contacts = [] } = useQuery({
    queryKey: ["contacts_crm", tenantId],
    queryFn: async () => {
      if (!tenantId) return [];
      const { data } = await db.from("contacts").select("id, name, phone, email").eq("tenant_id", tenantId).order("name").limit(200);
      return data || [];
    },
    enabled: !!tenantId,
  });

  // Filtered leads based on search & column filter
  // Cards do painel aberto (todas as situações) e os que aparecem com o filtro de situação
  const boardLeads = useMemo(() => {
    const ids = new Set(columns.map((c: any) => c.id));
    return leads.filter((l: any) => ids.has(l.column_id));
  }, [leads, columns]);
  const filteredLeads = useMemo(() => {
    let result = isSales ? boardLeads.filter((l: any) => leadInTab(activeTab, l)) : boardLeads;
    if (overdueOnly) result = result.filter(isOverdue);
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter((l: any) =>
        l.name?.toLowerCase().includes(q) ||
        l.email?.toLowerCase().includes(q) ||
        l.phone?.includes(q) ||
        l.notes?.toLowerCase().includes(q)
      );
    }
    if (filterColumn !== "all") {
      result = result.filter((l: any) => l.column_id === filterColumn);
    }
    if (originFilter !== "all") {
      result = result.filter((l: any) => {
        const o = parseOrigin(l.origin);
        if (originFilter === "none") return !o;
        if (originFilter === "other") return !!o && o.platform !== "meta" && o.platform !== "google";
        return o?.platform === originFilter;
      });
    }
    return result;
  }, [boardLeads, isSales, activeTab, overdueOnly, searchQuery, filterColumn, originFilter]);
  const overdueCount = boardLeads.filter(isOverdue).length;

  // Edições da lista em fila: cada uma lê os campos personalizados já salvos e junta só o que mudou
  const updateQueue = useRef(Promise.resolve());
  const updateLead = (lead: any, patch: Record<string, unknown>) => {
    updateQueue.current = updateQueue.current.then(async () => {
      if (patch.custom) {
        const { data } = await db.from("crm_leads").select("custom").eq("id", lead.id).single();
        patch = { ...patch, custom: { ...(data?.custom || {}), ...(patch.custom as object) } };
      }
      const { error } = await db.from("crm_leads").update(patch).eq("id", lead.id);
      if (error) toast({ title: "Erro", description: error.message, variant: "destructive" });
      await queryClient.invalidateQueries({ queryKey: ["crm_leads"] });
    });
  };

  // Pipeline metrics with conversion rates
  const pipelineMetrics = useMemo(() => {
    const leads = boardLeads;
    const open = leads.filter((l: any) => (l.status || "open") === "open");
    const totalPipeline = open.reduce((s: number, l: any) => s + (Number(l.value) || 0), 0);
    const totalLeads = leads.length;
    const wonLeads = leads.filter((l: any) => l.status === "won");
    const closed = wonLeads.length + leads.filter((l: any) => l.status === "lost").length;
    const wonValue = wonLeads.reduce((s: number, l: any) => s + (Number(l.value) || 0), 0);
    const winRate = closed > 0 ? Math.round((wonLeads.length / closed) * 100) : 0;
    const avgTicket = wonLeads.length > 0 ? wonValue / wonLeads.length : 0;

    // Conversion funnel: % of leads that reach each stage
    const conversionFunnel = columns.map((col: any, idx: number) => {
      const leadsInStage = leads.filter((l: any) => {
        const colIdx = columns.findIndex((c: any) => c.id === l.column_id);
        return colIdx >= idx;
      }).length;
      return {
        name: col.name,
        color: col.color,
        count: leads.filter((l: any) => l.column_id === col.id).length,
        conversionRate: totalLeads > 0 ? Math.round((leadsInStage / totalLeads) * 100) : 0,
      };
    });

    return { totalPipeline, totalLeads, wonLeads: wonLeads.length, wonValue, winRate, avgTicket, conversionFunnel };
  }, [boardLeads, columns]);

  const initColumnsMutation = useMutation({
    mutationFn: async () => {
      if (!tenantId) throw new Error("No tenant");
      if (pipeline) {
        const { error } = await db.from("crm_columns").insert(["Novo", "Em andamento", "Concluído"].map((name, i) => ({ name, position: i, tenant_id: tenantId, pipeline_id: pipeline.id })));
        if (error) throw error;
      } else {
        selectPipeline(await createPipeline(tenantId, { name: "Funil de vendas", kind: "sales", auto_lose_days: null, position: 0 }));
      }
    },
    onSuccess: () => {
      refreshPipelines();
      toast({ title: "Pipeline criado com sucesso!" });
    },
  });

  const addColumnMutation = useMutation({
    mutationFn: async (name?: string) => {
      const label = (name ?? columnForm.name).trim();
      if (!tenantId || !label) throw new Error("Missing data");
      const { error } = await db.from("crm_columns").insert({
        tenant_id: tenantId, pipeline_id: pipeline?.id, name: label, color: name ? "#6366F1" : columnForm.color,
        position: Math.max(-1, ...columns.map((c: any) => c.position ?? 0)) + 1,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["crm_columns"] });
      setColumnForm({ name: "", color: "#6366F1" });
      toast({ title: "Etapa adicionada!" });
    },
    onError: (e: any) => toast({ title: "Não foi possível criar a etapa", description: e?.message, variant: "destructive" }),
  });

  const saveLeadMutation = useMutation({
    mutationFn: async () => {
      if (!tenantId || !selectedColumnId || !formData.name.trim()) throw new Error("Missing data");
      const data: any = {
        tenant_id: tenantId,
        column_id: selectedColumnId,
        name: formData.name.trim(),
        email: formData.email?.trim() || null,
        phone: formData.phone?.trim() || null,
        value: parseFloat(formData.value) || null,
        notes: formData.notes?.trim() || null,
        contact_id: formData.contact_id || null,
        due_date: formData.due_date || null,
        custom: Object.keys(formData.custom).length ? formData.custom : null,
        ...(editingLead || formData.origin ? { origin: formData.origin } : {}),
        position: editingLead ? editingLead.position : leads.filter((l: any) => l.column_id === selectedColumnId).length,
      };
      if (editingLead) {
        const { error } = await db.from("crm_leads").update(data).eq("id", editingLead.id);
        if (error) throw error;
      } else {
        const { error } = await db.from("crm_leads").insert(data);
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

  const moveLeadMutation = useMutation({
    mutationFn: async ({ leadId, columnId }: { leadId: string; columnId: string }) => {
      const { error } = await db.from("crm_leads").update({ column_id: columnId }).eq("id", leadId);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["crm_leads"] }),
  });

  const deleteLeadMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db.from("crm_leads").update({ deleted_at: new Date().toISOString() }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["crm_leads"] });
      toast({ title: "Card na lixeira", description: "Fica 30 dias na lixeira do CRM antes de sumir." });
    },
  });

  const statusMutation = useMutation({
    mutationFn: async ({ lead, status }: { lead: any; status: "open" | "won" }) => {
      const { error } = await db.from("crm_leads").update({ status }).eq("id", lead.id);
      if (error) throw error;
      return status;
    },
    onSuccess: (status) => {
      queryClient.invalidateQueries({ queryKey: ["crm_leads"] });
      if (status === "won") {
        celebrate();
        toast({ title: "Negócio ganho! 🎉" });
      } else toast({ title: "Card reaberto" });
    },
    onError: (err: any) => toast({ title: "Erro", description: err.message, variant: "destructive" }),
  });

  const resetLeadForm = () => {
    setLeadDialog(false);
    setEditingLead(null);
    setSelectedColumnId("");
    setFormData(EMPTY_FORM);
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
      contact_id: lead.contact_id || "",
      due_date: dueOf(lead) || "",
      custom: lead.custom || {},
      origin: parseOrigin(lead.origin),
    });
    setLeadDialog(true);
  };

  const handleContactSelect = (contactId: string) => {
    const contact = contacts.find((c: any) => c.id === contactId);
    if (contact) {
      setFormData(prev => ({
        ...prev,
        contact_id: contactId,
        name: prev.name || contact.name || "",
        email: prev.email || contact.email || "",
        phone: prev.phone || contact.phone || "",
      }));
    }
  };

  const handleDragStart = (lead: any) => setDraggedLead(lead);
  const handleDragOver = (e: React.DragEvent, columnId: string) => {
    e.preventDefault();
    setDragOverColumnId(columnId);
  };
  const handleDragLeave = () => setDragOverColumnId(null);
  const handleDrop = (columnId: string) => {
    if (draggedLead && draggedLead.column_id !== columnId) {
      moveLeadMutation.mutate({ leadId: draggedLead.id, columnId });
    }
    setDraggedLead(null);
    setDragOverColumnId(null);
  };

  if (isLoading) {
    return (
      <AppLayout>
        <div className="flex justify-center items-center h-64">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      </AppLayout>
    );
  }

  if (columns.length === 0 && !(pipeline && activePipelines.length > 1)) {
    return (
      <AppLayout>
        <div className="p-6 flex flex-col items-center justify-center h-[60vh] gap-4">
          <div className="w-20 h-20 rounded-2xl bg-primary/10 flex items-center justify-center">
            <Target className="h-10 w-10 text-primary" />
          </div>
          <h2 className="text-xl font-semibold">CRM & Funil de Vendas</h2>
          <p className="text-muted-foreground text-center max-w-md">
            Gerencie seus leads e oportunidades de venda em um pipeline visual com drag-and-drop.
          </p>
          <Button size="lg" onClick={() => initColumnsMutation.mutate()} disabled={initColumnsMutation.isPending}>
            {initColumnsMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            {pipeline ? "Criar etapas" : "Criar Pipeline Padrão"}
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
            <p className="text-muted-foreground text-sm">Pipeline visual com métricas de conversão em tempo real</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Select value={pipeline?.id || ""} onValueChange={selectPipeline}>
              <SelectTrigger className="h-9 w-52" aria-label="Painel"><Layers className="h-4 w-4 mr-2" /><SelectValue /></SelectTrigger>
              <SelectContent>
                {activePipelines.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}{p.kind === "management" ? " (gestão)" : ""}</SelectItem>)}
              </SelectContent>
            </Select>
            <Button variant="outline" size="sm" onClick={() => setPipelinesOpen(true)}>
              <Layers className="h-4 w-4 mr-2" /> Painéis
            </Button>
            <Button variant="outline" size="sm" onClick={() => setTrashOpen(true)} aria-label="Lixeira do CRM" title="Lixeira do CRM">
              <Trash2 className="h-4 w-4" />
            </Button>
            <Button variant="outline" size="sm" onClick={() => setColumnDialog(true)}>
              <Settings2 className="h-4 w-4 mr-2" /> Etapas
            </Button>
            <Button variant="outline" size="sm" onClick={() => setFieldsOpen(true)}>
              <SlidersHorizontal className="h-4 w-4 mr-2" /> Campos
            </Button>
            {isSales && (
              <Button variant="outline" size="sm" onClick={() => setReportOpen(true)}>
                <BarChart3 className="h-4 w-4 mr-2" /> Relatório
              </Button>
            )}
            <Button size="sm" onClick={() => { resetLeadForm(); setSelectedColumnId(columns[0]?.id || ""); setLeadDialog(true); }}>
              <Plus className="h-4 w-4 mr-2" /> Novo Lead
            </Button>
          </div>
        </div>

        {/* Metrics Dashboard */}
        {isSales && <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
          <Card className="col-span-1">
            <CardContent className="p-3 text-center">
              <Users2 className="h-4 w-4 mx-auto mb-1 text-muted-foreground" />
              <div className="text-xl font-bold">{pipelineMetrics.totalLeads}</div>
              <div className="text-[10px] text-muted-foreground">Total Leads</div>
            </CardContent>
          </Card>
          <Card className="col-span-1">
            <CardContent className="p-3 text-center">
              <DollarSign className="h-4 w-4 mx-auto mb-1 text-primary" />
              <div className="text-xl font-bold text-primary">
                {pipelineMetrics.totalPipeline >= 1000
                  ? `${(pipelineMetrics.totalPipeline / 1000).toFixed(1)}k`
                  : pipelineMetrics.totalPipeline.toFixed(0)}
              </div>
              <div className="text-[10px] text-muted-foreground">Em aberto (R$)</div>
            </CardContent>
          </Card>
          <Card className="col-span-1">
            <CardContent className="p-3 text-center">
              <Award className="h-4 w-4 mx-auto mb-1 text-green-500" />
              <div className="text-xl font-bold text-green-600">{pipelineMetrics.wonLeads}</div>
              <div className="text-[10px] text-muted-foreground">Ganhos</div>
            </CardContent>
          </Card>
          <Card className="col-span-1">
            <CardContent className="p-3 text-center">
              <Percent className="h-4 w-4 mx-auto mb-1 text-blue-500" />
              <div className="text-xl font-bold text-blue-600">{pipelineMetrics.winRate}%</div>
              <div className="text-[10px] text-muted-foreground">Taxa de ganho</div>
            </CardContent>
          </Card>
          <Card className="col-span-1">
            <CardContent className="p-3 text-center">
              <TrendingUp className="h-4 w-4 mx-auto mb-1 text-amber-500" />
              <div className="text-xl font-bold text-amber-600">
                R$ {pipelineMetrics.avgTicket.toFixed(0)}
              </div>
              <div className="text-[10px] text-muted-foreground">Ticket Médio</div>
            </CardContent>
          </Card>
          <Card className="col-span-1">
            <CardContent className="p-3 text-center">
              <DollarSign className="h-4 w-4 mx-auto mb-1 text-green-500" />
              <div className="text-xl font-bold text-green-600">
                {pipelineMetrics.wonValue >= 1000
                  ? `${(pipelineMetrics.wonValue / 1000).toFixed(1)}k`
                  : pipelineMetrics.wonValue.toFixed(0)}
              </div>
              <div className="text-[10px] text-muted-foreground">Valor Ganho (R$)</div>
            </CardContent>
          </Card>
        </div>}

        {/* Conversion Funnel Bar */}
        {pipelineMetrics.totalLeads > 0 && (
          <Card>
            <CardContent className="p-3">
              <div className="flex items-center gap-1 h-8">
                {pipelineMetrics.conversionFunnel.map((stage, i) => (
                  <div key={i} className="flex items-center gap-1 flex-1">
                    <div
                      className="h-7 rounded flex items-center justify-center text-[10px] font-medium transition-all min-w-[40px]"
                      style={{
                        backgroundColor: stage.color,
                        color: getReadableForeground(stage.color),
                        width: `${Math.max(stage.conversionRate, 15)}%`,
                      }}
                      title={`${stage.name}: ${stage.count} leads (${stage.conversionRate}%)`}
                    >
                      {stage.count > 0 && <span>{stage.count}</span>}
                    </div>
                    {i < pipelineMetrics.conversionFunnel.length - 1 && (
                      <ArrowRight className="h-3 w-3 text-muted-foreground shrink-0" />
                    )}
                  </div>
                ))}
              </div>
              <div className="flex justify-between mt-1">
                {pipelineMetrics.conversionFunnel.map((stage, i) => (
                  <span key={i} className="text-[9px] text-muted-foreground text-center flex-1 truncate px-0.5">
                    {stage.name}
                  </span>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Search & Filters */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2">
          {isSales && <EditableStatusTabs tabs={tabs} value={activeTab?.key || ""} onChange={setStatusFilter} onEdit={() => setTabsOpen(true)} />}
          <div className="relative flex-1 min-w-56 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar leads por nome, email, telefone..."
              className="pl-9"
            />
          </div>
          <Select value={filterColumn} onValueChange={setFilterColumn}>
            <SelectTrigger className="w-48">
              <Filter className="h-4 w-4 mr-2" />
              <SelectValue placeholder="Todas as etapas" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas as etapas</SelectItem>
              {columns.map((c: any) => (
                <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={originFilter} onValueChange={setOriginFilter}>
            <SelectTrigger className="w-44" aria-label="Filtrar por origem">
              <Megaphone className="h-4 w-4 mr-2" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas as origens</SelectItem>
              <SelectItem value="meta">Meta Ads</SelectItem>
              <SelectItem value="google">Google Ads</SelectItem>
              <SelectItem value="other">Outras origens</SelectItem>
              <SelectItem value="none">Sem origem</SelectItem>
            </SelectContent>
          </Select>
          {searchQuery && (
            <Badge variant="secondary" className="self-center whitespace-nowrap">
              {filteredLeads.length} resultado(s)
            </Badge>
          )}
          {(overdueCount > 0 || overdueOnly) && (
            <Button size="sm" variant={overdueOnly ? "destructive" : "outline"} className={overdueOnly ? "" : "text-destructive border-destructive/40"} onClick={() => setOverdueOnly(!overdueOnly)} aria-pressed={overdueOnly}>
              <CalendarX className="h-4 w-4 mr-1" /> {overdueCount} atrasado{overdueCount === 1 ? "" : "s"}
            </Button>
          )}
          <div className="flex rounded-md border p-0.5 sm:ml-auto" role="group" aria-label="Modo de visualização">
            {([["board", LayoutGrid, "Quadro"], ["list", List, "Lista"], ["calendar", CalendarDays, "Calendário"]] as const).map(([v, Icon, label]) => (
              <Button key={v} size="sm" variant={view === v ? "secondary" : "ghost"} className="h-8" onClick={() => pickView(v)} aria-pressed={view === v}>
                <Icon className="h-4 w-4 mr-1" /> {label}
              </Button>
            ))}
          </div>
        </div>

        {view === "list" && <LeadsTable leads={filteredLeads} columns={columns} fields={fields} isSales={isSales} onUpdate={updateLead} onOpen={openEditLead} />}
        {view === "calendar" && <LeadsCalendar leads={filteredLeads} onOpen={openEditLead} />}

        {/* Kanban Board */}
        {view === "board" && <div className="flex gap-3 overflow-x-auto pb-4 -mx-2 px-2">
          {columns.filter((col: any) => !isSales || !activeTab?.column_ids || activeTab.column_ids.includes(col.id)).map((col: any) => {
            const colLeads = filteredLeads.filter((l: any) => l.column_id === col.id);
            const colTotal = colLeads.reduce((s: number, l: any) => s + (Number(l.value) || 0), 0);
            const isDragOver = dragOverColumnId === col.id;
            return (
              <div
                key={col.id}
                className={`shrink-0 w-72 transition-transform duration-150 ${isDragOver ? "scale-[1.02]" : ""}`}
                onDragOver={(e) => handleDragOver(e, col.id)}
                onDragLeave={handleDragLeave}
                onDrop={() => handleDrop(col.id)}
              >
                <div
                  className="rounded-t-lg p-3 text-white font-semibold flex items-center justify-between shadow-sm"
                  style={{ backgroundColor: col.color }}
                >
                  <div className="flex items-center gap-2 min-w-0" onDoubleClick={() => setRenamingColumn(col.id)} title="Clique duas vezes para renomear">
                    <ColumnTitle column={col} editing={renamingColumn === col.id} onDone={() => { setRenamingColumn(null); queryClient.invalidateQueries({ queryKey: ["crm_columns"] }); }} />
                    {renamingColumn !== col.id && (
                      <Badge variant="secondary" className="bg-white/25 text-white text-[10px] h-5 px-1.5">
                        {colLeads.length}
                      </Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {colTotal > 0 && renamingColumn !== col.id && (
                      <span className="text-[10px] opacity-80 font-normal">
                        R$ {colTotal.toLocaleString("pt-BR", { minimumFractionDigits: 0 })}
                      </span>
                    )}
                    <ColumnMenu
                      column={col}
                      onRename={() => setRenamingColumn(col.id)}
                      onAutomations={() => setAutomationStage(col)}
                      onDelete={() => setDeletingColumn(col)}
                      onChanged={() => queryClient.invalidateQueries({ queryKey: ["crm_columns"] })}
                    />
                  </div>
                </div>

                <div className={`bg-muted/40 rounded-b-lg p-2 space-y-2 min-h-[180px] transition-colors ${isDragOver ? "bg-primary/5 ring-2 ring-primary/20 ring-inset" : ""}`}>
                  {colLeads.map((lead: any) => (
                    <Card
                      key={lead.id}
                      className="cursor-grab hover:shadow-md transition-all group active:cursor-grabbing active:shadow-lg active:scale-[0.98]"
                      draggable
                      onDragStart={() => handleDragStart(lead)}
                    >
                      <CardContent className="p-3 space-y-1.5">
                        <div className="flex items-start justify-between gap-1">
                          <div className="flex-1 min-w-0">
                            <h4 className="font-medium text-sm truncate">{lead.name}</h4>
                            {(lead.email || lead.contacts?.email) && (
                              <p className="text-[11px] text-muted-foreground truncate flex items-center gap-1">
                                <Mail className="h-3 w-3" />
                                {lead.email || lead.contacts?.email}
                              </p>
                            )}
                            {(lead.phone || lead.contacts?.phone) && (
                              <p className="text-[11px] text-muted-foreground flex items-center gap-1">
                                <Phone className="h-3 w-3" />
                                {lead.phone || lead.contacts?.phone}
                              </p>
                            )}
                          </div>
                          <div className="flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                            <Button variant="ghost" size="icon" className="h-6 w-6" onClick={(e) => { e.stopPropagation(); openEditLead(lead); }}>
                              <Pencil className="h-3 w-3" />
                            </Button>
                            {lead.ticket_id && (
                              <Button variant="ghost" size="icon" className="h-6 w-6" onClick={(e) => { e.stopPropagation(); navigate(`/tickets/${lead.ticket_id}`, { state: { from: "crm" } }); }}>
                                <MessageSquare className="h-3 w-3" />
                              </Button>
                            )}
                            {lead.contact_id && (
                              <Button variant="ghost" size="icon" className="h-6 w-6" title="Agendar mensagem" aria-label="Agendar mensagem" onClick={(e) => { e.stopPropagation(); setScheduleLead(lead); }}>
                                <CalendarClock className="h-3 w-3" />
                              </Button>
                            )}
                            {isSales && (lead.status || "open") === "open" && (
                              <>
                                <Button variant="ghost" size="icon" className="h-6 w-6 text-green-600" title="Ganhar" aria-label="Ganhar" onClick={(e) => { e.stopPropagation(); statusMutation.mutate({ lead, status: "won" }); }}>
                                  <Trophy className="h-3 w-3" />
                                </Button>
                                <Button variant="ghost" size="icon" className="h-6 w-6 text-orange-600" title="Perder" aria-label="Perder" onClick={(e) => { e.stopPropagation(); setLoseLead(lead); }}>
                                  <ThumbsDown className="h-3 w-3" />
                                </Button>
                              </>
                            )}
                            {isSales && (lead.status || "open") !== "open" && (
                              <Button variant="ghost" size="icon" className="h-6 w-6" title="Reabrir" aria-label="Reabrir" onClick={(e) => { e.stopPropagation(); statusMutation.mutate({ lead, status: "open" }); }}>
                                <RotateCcw className="h-3 w-3" />
                              </Button>
                            )}
                            <Button variant="ghost" size="icon" className="h-6 w-6 text-destructive" title="Mandar para a lixeira" aria-label="Mandar para a lixeira" onClick={(e) => { e.stopPropagation(); if (confirm("Mandar este card para a lixeira? Ele fica 30 dias lá antes de sumir.")) deleteLeadMutation.mutate(lead.id); }}>
                              <X className="h-3 w-3" />
                            </Button>
                          </div>
                        </div>

                        {(lead.value || lead.ticket_id || lead.contact_id) && (
                          <div className="flex items-center justify-between pt-1.5 border-t gap-1">
                            {lead.value ? (
                              <span className="text-xs font-semibold text-green-600 flex items-center gap-0.5">
                                <DollarSign className="h-3 w-3" />
                                R$ {Number(lead.value).toLocaleString("pt-BR", { minimumFractionDigits: 0 })}
                              </span>
                            ) : <span />}
                            <div className="flex gap-1">
                              {lead.contact_id && (
                                <Badge variant="outline" className="text-[9px] h-4 px-1">Contato</Badge>
                              )}
                              {lead.ticket_id && (
                                <Badge variant="outline" className="text-[9px] h-4 px-1">Ticket</Badge>
                              )}
                            </div>
                          </div>
                        )}

                        {lead.status === "won" && (
                          <Badge className="mt-1 bg-green-100 text-green-800 hover:bg-green-100 text-[10px]"><Trophy className="h-3 w-3 mr-1" />Ganho</Badge>
                        )}
                        {lead.status === "lost" && (
                          <p className="mt-1 text-[10px] text-orange-700 flex items-center gap-1">
                            <ThumbsDown className="h-3 w-3" />Perdido{lead.lost_reason?.name ? `: ${lead.lost_reason.name}` : ""}{lead.lost_note ? ` · ${lead.lost_note}` : ""}
                          </p>
                        )}

                        {parseOrigin(lead.origin) && <OriginBadge origin={parseOrigin(lead.origin)!} className="mt-1 text-[10px]" />}
                        {dueOf(lead) && (
                          <p className={`mt-1 text-[10px] flex items-center gap-1 ${isOverdue(lead) ? "text-destructive font-semibold" : "text-muted-foreground"}`}>
                            <CalendarDays className="h-3 w-3" />{isOverdue(lead) ? "Atrasado · " : "Prazo "}{fmtDate(dueOf(lead)!)}
                          </p>
                        )}
                        {fields.filter((f) => lead.custom?.[f.id] != null && lead.custom[f.id] !== "" && lead.custom[f.id] !== false).slice(0, 3).map((f) => (
                          <p key={f.id} className="text-[10px] text-muted-foreground truncate">
                            {f.label}: <span className="text-foreground">{f.type === "checkbox" ? "Sim" : f.type === "date" ? fmtDate(String(lead.custom[f.id])) : String(lead.custom[f.id])}</span>
                          </p>
                        ))}

                        {leadSchedules[lead.id] && (() => {
                          const info = leadSchedules[lead.id];
                          const look = {
                            pending: ["text-blue-600", "Agendada"],
                            failed: ["text-orange-600", "Agendada falhou"],
                            sent: ["text-muted-foreground", "Agendada enviada"],
                          }[info.status];
                          return (
                            <button
                              type="button"
                              className={`mt-1.5 flex w-full items-center gap-1 text-[10px] ${look[0]}`}
                              onClick={(e) => { e.stopPropagation(); navigate("/scheduled-messages"); }}
                              title="Ver em Mensagens agendadas"
                            >
                              <CalendarClock className="h-3 w-3" />
                              {look[1]} · {new Date(info.at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                            </button>
                          );
                        })()}

                        {leadTasks[lead.id] && (() => {
                          const info = leadTasks[lead.id];
                          const late = !!info.next && new Date(info.next).getTime() < Date.now();
                          return (
                            <button
                              type="button"
                              className={`mt-1.5 flex w-full items-center gap-1 text-[10px] ${late ? "text-destructive" : "text-muted-foreground"}`}
                              onClick={(e) => { e.stopPropagation(); openEditLead(lead); }}
                              title="Lembretes deste lead"
                            >
                              <AlarmClock className="h-3 w-3" />
                              {info.count} lembrete{info.count > 1 ? "s" : ""}
                              {info.next && ` · ${new Date(info.next).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}`}
                            </button>
                          );
                        })()}

                        {lead.notes && (
                          <p className="text-[10px] text-muted-foreground line-clamp-2 pt-1 italic">
                            {lead.notes}
                          </p>
                        )}
                      </CardContent>
                    </Card>
                  ))}

                  <Button variant="ghost" size="sm" className="w-full text-muted-foreground hover:text-foreground" onClick={() => openNewLead(col.id)}>
                    <Plus className="h-3 w-3 mr-1" /> Adicionar
                  </Button>
                </div>
              </div>
            );
          })}
          <AddColumnTile onAdd={(name) => addColumnMutation.mutateAsync(name)} />
        </div>}

        <DeleteColumnDialog
          column={deletingColumn}
          columns={columns}
          cards={deletingColumn ? leads.filter((l: any) => l.column_id === deletingColumn.id).length : 0}
          onClose={() => setDeletingColumn(null)}
          onDeleted={() => { queryClient.invalidateQueries({ queryKey: ["crm_columns"] }); queryClient.invalidateQueries({ queryKey: ["crm_leads"] }); }}
        />
        <TabsEditorDialog
          open={tabsOpen}
          onOpenChange={setTabsOpen}
          pipelineId={pipeline?.id}
          tabs={tabs}
          columns={columns}
          onSaved={() => queryClient.invalidateQueries({ queryKey: ["crm_pipelines"] })}
        />

        {/* Column Management Dialog */}
        <Dialog open={columnDialog} onOpenChange={setColumnDialog}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>Gerenciar Etapas do Pipeline</DialogTitle>
              <DialogDescription>Renomeie, crie ou exclua etapas. Ao excluir, os cards vão para a etapa que você escolher.</DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              {columns.map((col: any, idx: number) => (
                <div key={col.id} className="flex items-center gap-2 p-2 rounded-lg bg-muted/50">
                  <div className="w-4 h-4 rounded-full shrink-0" style={{ backgroundColor: col.color }} />
                  <Input
                    defaultValue={col.name} maxLength={60} aria-label="Nome da etapa" className="flex-1 h-8 text-sm font-medium"
                    onBlur={async (e) => {
                      const v = e.target.value.trim();
                      if (!v || v === col.name) { e.target.value = col.name; return; }
                      const { error } = await db.from("crm_columns").update({ name: v }).eq("id", col.id);
                      if (error) toast({ title: "Não foi possível renomear", description: error.message, variant: "destructive" });
                      queryClient.invalidateQueries({ queryKey: ["crm_columns"] });
                    }}
                    onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                  />
                  <Badge variant="outline" className="text-[10px]">
                    {leads.filter((l: any) => l.column_id === col.id).length} leads
                  </Badge>
                  {idx > 0 && (
                    <span className="text-[10px] text-muted-foreground">
                      {pipelineMetrics.conversionFunnel[idx]?.conversionRate || 0}%
                    </span>
                  )}
                  <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => setAutomationStage(col)} title="Automações da etapa">
                    <Zap className="h-3.5 w-3.5 mr-1" />{automationCount(col) || "Automações"}
                  </Button>
                  {columns.length > 1 && (
                    <Button variant="ghost" size="icon" className="h-7 w-7" aria-label={`Excluir etapa ${col.name}`} onClick={() => setDeletingColumn(col)}>
                      <Trash2 className="h-3.5 w-3.5 text-destructive" />
                    </Button>
                  )}
                </div>
              ))}
              <div className="flex items-center gap-2 pt-3 border-t">
                <input type="color" value={columnForm.color} onChange={(e) => setColumnForm({ ...columnForm, color: e.target.value })} className="w-8 h-8 rounded cursor-pointer border-0" />
                <Input value={columnForm.name} onChange={(e) => setColumnForm({ ...columnForm, name: e.target.value })} placeholder="Nome da nova etapa" className="flex-1" />
                <Button size="sm" onClick={() => addColumnMutation.mutate(undefined)} disabled={!columnForm.name.trim() || addColumnMutation.isPending}>
                  <Plus className="h-4 w-4 mr-1" /> Adicionar
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        {/* Lead Dialog */}
        <Dialog open={leadDialog} onOpenChange={setLeadDialog}>
          <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{editingLead ? "Editar Lead" : "Novo Lead"}</DialogTitle>
              <DialogDescription>Preencha os dados do lead ou vincule a um contato existente</DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              {/* Link to contact */}
              <div className="space-y-2">
                <Label className="flex items-center gap-2">
                  <UserPlus className="h-3.5 w-3.5" /> Vincular a Contato (opcional)
                </Label>
                <Select value={formData.contact_id || "none"} onValueChange={(v) => { if (v === "none") { setFormData(prev => ({ ...prev, contact_id: "" })); } else { handleContactSelect(v); } }}>
                  <SelectTrigger><SelectValue placeholder="Selecione um contato..." /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Sem vínculo</SelectItem>
                    {contacts.map((c: any) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name} {c.phone ? `• ${c.phone}` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Nome *</Label>
                <Input value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} placeholder="Nome do lead ou empresa" />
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
                <div className={`space-y-2 ${isSales ? "" : "hidden"}`}>
                  <Label>Valor (R$)</Label>
                  <Input type="number" step="0.01" value={formData.value} onChange={(e) => setFormData({ ...formData, value: e.target.value })} placeholder="0,00" />
                </div>
                <div className="space-y-2">
                  <Label>Etapa *</Label>
                  <Select value={selectedColumnId} onValueChange={setSelectedColumnId}>
                    <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                    <SelectContent>
                      {columns.map((c: any) => (
                        <SelectItem key={c.id} value={c.id}>
                          <span className="flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: c.color }} />
                            {c.name}
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="lead-due">Prazo</Label>
                  <Input id="lead-due" type="date" value={formData.due_date} onChange={(e) => setFormData({ ...formData, due_date: e.target.value })} />
                </div>
                {fields.map((f) => (
                  <div key={f.id} className="space-y-2">
                    <Label>{f.label}</Label>
                    <div className={f.type === "checkbox" ? "h-10 flex items-center" : ""}>
                      <FieldInput key={editingLead?.id || "novo"} field={f} value={formData.custom[f.id]} onChange={(v) => setFormData((fd) => ({ ...fd, custom: { ...fd.custom, [f.id]: v } }))} />
                    </div>
                  </div>
                ))}
              </div>
              <div className="space-y-2">
                <Label>Origem</Label>
                <OriginEditor value={formData.origin} onChange={(origin) => setFormData((fd) => ({ ...fd, origin }))} />
              </div>
              <div className="space-y-2">
                <Label>Observações</Label>
                <Textarea value={formData.notes} onChange={(e) => setFormData({ ...formData, notes: e.target.value })} rows={2} placeholder="Notas sobre o lead..." />
              </div>
              {editingLead && (
                <RecordTasks
                  title="Lembretes"
                  leadId={editingLead.id}
                  contactId={editingLead.contact_id || null}
                  contactName={editingLead.name}
                  onChanged={refreshLeadTasks}
                />
              )}
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={resetLeadForm}>Cancelar</Button>
                <Button onClick={() => saveLeadMutation.mutate()} disabled={!formData.name.trim() || !selectedColumnId || saveLeadMutation.isPending}>
                  {saveLeadMutation.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
                  {editingLead ? "Salvar Alterações" : "Criar Lead"}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>
      {tenantId && (
        <>
          <PipelinesDialog open={pipelinesOpen} onOpenChange={setPipelinesOpen} tenantId={tenantId} pipelines={pipelines} onChanged={refreshPipelines} onSelect={selectPipeline} />
          <TrashDialog open={trashOpen} onOpenChange={setTrashOpen} tenantId={tenantId} onChanged={() => queryClient.invalidateQueries({ queryKey: ["crm_leads"] })} />
          <FieldsDialog open={fieldsOpen} onOpenChange={setFieldsOpen} tenantId={tenantId} pipelineId={pipeline?.id} fields={fields} onChanged={() => queryClient.invalidateQueries({ queryKey: ["crm_fields"] })} />
          <SalesReport open={reportOpen} onOpenChange={setReportOpen} leads={boardLeads} columns={columns} pipelineName={pipeline?.name} />
          <StageAutomationsDialog stage={automationStage} tenantId={tenantId} onClose={() => setAutomationStage(null)} onSaved={() => { setAutomationStage(null); queryClient.invalidateQueries({ queryKey: ["crm_columns"] }); }} />
          <LoseDialog lead={loseLead} tenantId={tenantId} onClose={() => setLoseLead(null)} onDone={() => { setLoseLead(null); queryClient.invalidateQueries({ queryKey: ["crm_leads"] }); }} />
        </>
      )}
      <ScheduleMessageDialog
        open={!!scheduleLead}
        onOpenChange={(o) => !o && setScheduleLead(null)}
        contact={scheduleLead ? { id: scheduleLead.contact_id, name: scheduleLead.contacts?.name || scheduleLead.name, phone: scheduleLead.contacts?.phone || scheduleLead.phone } : null}
        leadId={scheduleLead?.id}
        onSaved={() => queryClient.invalidateQueries({ queryKey: ["crm_lead_schedules", tenantId] })}
      />
    </AppLayout>
  );
}
