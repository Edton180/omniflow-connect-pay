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
import { useAuth } from "@/hooks/useAuth";
import { Plus, Loader2, CalendarDays, Clock, MapPin, User, ChevronLeft, ChevronRight } from "lucide-react";
import { format, startOfWeek, endOfWeek, addWeeks, subWeeks, eachDayOfInterval, isSameDay, startOfMonth, endOfMonth, addMonths, subMonths } from "date-fns";
import { ptBR } from "date-fns/locale";

const STATUS_COLORS: Record<string, string> = {
  scheduled: "bg-blue-500",
  completed: "bg-green-500",
  cancelled: "bg-red-500",
};

export default function AppointmentsCalendar() {
  const { toast } = useToast();
  const { tenantId } = useTenantAccess();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [currentDate, setCurrentDate] = useState(new Date());
  const [view, setView] = useState<"week" | "month">("week");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingAppt, setEditingAppt] = useState<any>(null);
  const [formData, setFormData] = useState({
    title: "", description: "", start_time: "", end_time: "", location: "", status: "scheduled", contact_id: "",
  });

  const rangeStart = view === "week" ? startOfWeek(currentDate, { weekStartsOn: 1 }) : startOfMonth(currentDate);
  const rangeEnd = view === "week" ? endOfWeek(currentDate, { weekStartsOn: 1 }) : endOfMonth(currentDate);
  const days = eachDayOfInterval({ start: rangeStart, end: rangeEnd });

  const { data: appointments = [], isLoading } = useQuery({
    queryKey: ["appointments", tenantId, rangeStart.toISOString(), rangeEnd.toISOString()],
    queryFn: async () => {
      if (!tenantId) return [];
      const { data, error } = await supabase
        .from("appointments")
        .select("*, contacts(name)")
        .eq("tenant_id", tenantId)
        .gte("start_time", rangeStart.toISOString())
        .lte("start_time", rangeEnd.toISOString())
        .order("start_time");
      if (error) throw error;
      return data || [];
    },
    enabled: !!tenantId,
  });

  const { data: contacts = [] } = useQuery({
    queryKey: ["contacts_for_calendar", tenantId],
    queryFn: async () => {
      if (!tenantId) return [];
      const { data } = await supabase.from("contacts").select("id, name").eq("tenant_id", tenantId).order("name").limit(200);
      return data || [];
    },
    enabled: !!tenantId,
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!tenantId || !user) throw new Error("Dados incompletos");
      const data = {
        tenant_id: tenantId,
        user_id: user.id,
        title: formData.title,
        description: formData.description || null,
        start_time: formData.start_time,
        end_time: formData.end_time,
        location: formData.location || null,
        status: formData.status,
        contact_id: formData.contact_id || null,
      };

      if (editingAppt) {
        const { error } = await supabase.from("appointments").update(data).eq("id", editingAppt.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("appointments").insert(data);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["appointments"] });
      toast({ title: editingAppt ? "Agendamento atualizado" : "Agendamento criado" });
      resetForm();
    },
    onError: (err: any) => toast({ title: "Erro", description: err.message, variant: "destructive" }),
  });

  const resetForm = () => {
    setDialogOpen(false);
    setEditingAppt(null);
    setFormData({ title: "", description: "", start_time: "", end_time: "", location: "", status: "scheduled", contact_id: "" });
  };

  const openNew = (day?: Date) => {
    resetForm();
    if (day) {
      const dateStr = format(day, "yyyy-MM-dd");
      setFormData((f) => ({ ...f, start_time: `${dateStr}T09:00`, end_time: `${dateStr}T10:00` }));
    }
    setDialogOpen(true);
  };

  const openEdit = (appt: any) => {
    setEditingAppt(appt);
    setFormData({
      title: appt.title,
      description: appt.description || "",
      start_time: appt.start_time ? format(new Date(appt.start_time), "yyyy-MM-dd'T'HH:mm") : "",
      end_time: appt.end_time ? format(new Date(appt.end_time), "yyyy-MM-dd'T'HH:mm") : "",
      location: appt.location || "",
      status: appt.status,
      contact_id: appt.contact_id || "",
    });
    setDialogOpen(true);
  };

  const navigate = (dir: number) => {
    setCurrentDate((d) => (view === "week" ? (dir > 0 ? addWeeks(d, 1) : subWeeks(d, 1)) : (dir > 0 ? addMonths(d, 1) : subMonths(d, 1))));
  };

  return (
    <AppLayout>
      <div className="p-4 md:p-6 space-y-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2"><CalendarDays className="h-6 w-6 text-primary" /> Agenda</h1>
            <p className="text-muted-foreground text-sm">Gerencie seus agendamentos</p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant={view === "week" ? "default" : "outline"} size="sm" onClick={() => setView("week")}>Semana</Button>
            <Button variant={view === "month" ? "default" : "outline"} size="sm" onClick={() => setView("month")}>Mês</Button>
            <Button onClick={() => openNew()}><Plus className="h-4 w-4 mr-2" /> Agendar</Button>
          </div>
        </div>

        {/* Navigation */}
        <div className="flex items-center justify-between">
          <Button variant="ghost" size="icon" onClick={() => navigate(-1)}><ChevronLeft className="h-5 w-5" /></Button>
          <h2 className="text-lg font-semibold">{view === "week" ? `${format(rangeStart, "dd MMM", { locale: ptBR })} - ${format(rangeEnd, "dd MMM yyyy", { locale: ptBR })}` : format(currentDate, "MMMM yyyy", { locale: ptBR })}</h2>
          <Button variant="ghost" size="icon" onClick={() => navigate(1)}><ChevronRight className="h-5 w-5" /></Button>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-3 gap-4">
          <Card><CardContent className="p-4 text-center"><div className="text-2xl font-bold">{appointments.length}</div><div className="text-xs text-muted-foreground">Agendamentos</div></CardContent></Card>
          <Card><CardContent className="p-4 text-center"><div className="text-2xl font-bold text-blue-600">{appointments.filter((a: any) => a.status === "scheduled").length}</div><div className="text-xs text-muted-foreground">Agendados</div></CardContent></Card>
          <Card><CardContent className="p-4 text-center"><div className="text-2xl font-bold text-green-600">{appointments.filter((a: any) => a.status === "completed").length}</div><div className="text-xs text-muted-foreground">Concluídos</div></CardContent></Card>
        </div>

        {/* Calendar Grid */}
        {isLoading ? (
          <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin" /></div>
        ) : (
          <div className={`grid ${view === "week" ? "grid-cols-7" : "grid-cols-7"} gap-1`}>
            {["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map((d) => (
              <div key={d} className="text-center text-xs font-semibold text-muted-foreground p-2">{d}</div>
            ))}
            {days.map((day) => {
              const dayAppts = appointments.filter((a: any) => isSameDay(new Date(a.start_time), day));
              const isToday = isSameDay(day, new Date());
              return (
                <div
                  key={day.toISOString()}
                  className={`min-h-[100px] border rounded-lg p-1 cursor-pointer hover:bg-muted/50 transition-colors ${isToday ? "border-primary bg-primary/5" : "border-border"}`}
                  onClick={() => openNew(day)}
                >
                  <div className={`text-xs font-medium mb-1 ${isToday ? "text-primary font-bold" : "text-muted-foreground"}`}>
                    {format(day, "dd")}
                  </div>
                  <div className="space-y-1">
                    {dayAppts.slice(0, 3).map((appt: any) => (
                      <div
                        key={appt.id}
                        className={`text-xs p-1 rounded text-white truncate cursor-pointer ${STATUS_COLORS[appt.status] || "bg-blue-500"}`}
                        onClick={(e) => { e.stopPropagation(); openEdit(appt); }}
                      >
                        {format(new Date(appt.start_time), "HH:mm")} {appt.title}
                      </div>
                    ))}
                    {dayAppts.length > 3 && <div className="text-xs text-muted-foreground text-center">+{dayAppts.length - 3} mais</div>}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Dialog */}
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>{editingAppt ? "Editar Agendamento" : "Novo Agendamento"}</DialogTitle>
              <DialogDescription>Dados do agendamento</DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Título *</Label>
                <Input value={formData.title} onChange={(e) => setFormData({ ...formData, title: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Início *</Label>
                  <Input type="datetime-local" value={formData.start_time} onChange={(e) => setFormData({ ...formData, start_time: e.target.value })} />
                </div>
                <div className="space-y-2">
                  <Label>Fim *</Label>
                  <Input type="datetime-local" value={formData.end_time} onChange={(e) => setFormData({ ...formData, end_time: e.target.value })} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Contato</Label>
                  <Select value={formData.contact_id} onValueChange={(v) => setFormData({ ...formData, contact_id: v })}>
                    <SelectTrigger><SelectValue placeholder="Selecionar..." /></SelectTrigger>
                    <SelectContent>{contacts.map((c: any) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Status</Label>
                  <Select value={formData.status} onValueChange={(v) => setFormData({ ...formData, status: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="scheduled">Agendado</SelectItem>
                      <SelectItem value="completed">Concluído</SelectItem>
                      <SelectItem value="cancelled">Cancelado</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-2">
                <Label>Local</Label>
                <Input value={formData.location} onChange={(e) => setFormData({ ...formData, location: e.target.value })} placeholder="Endereço ou link" />
              </div>
              <div className="space-y-2">
                <Label>Descrição</Label>
                <Textarea value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })} rows={2} />
              </div>
              <div className="flex justify-end gap-2 pt-4">
                <Button variant="outline" onClick={resetForm}>Cancelar</Button>
                <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending || !formData.title.trim() || !formData.start_time || !formData.end_time}>
                  {saveMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  {editingAppt ? "Atualizar" : "Agendar"}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </AppLayout>
  );
}
