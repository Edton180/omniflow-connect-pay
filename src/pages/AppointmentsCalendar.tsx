import { useState, useEffect } from "react";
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
import { useLanguage } from "@/hooks/useLanguage";
import { Plus, Loader2, CalendarDays, ChevronLeft, ChevronRight, Link2, Check, XCircle, Settings, ExternalLink, RefreshCw } from "lucide-react";
import { format, startOfWeek, endOfWeek, addWeeks, subWeeks, eachDayOfInterval, isSameDay, startOfMonth, endOfMonth, addMonths, subMonths } from "date-fns";
import { ptBR as ptBRLocale } from "date-fns/locale";

const STATUS_COLORS: Record<string, string> = { scheduled: "bg-blue-500", completed: "bg-green-500", cancelled: "bg-red-500" };

export default function AppointmentsCalendar() {
  const { toast } = useToast();
  const { t } = useLanguage();
  const { tenantId } = useTenantAccess();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [currentDate, setCurrentDate] = useState(new Date());
  const [view, setView] = useState<"week" | "month">("week");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingAppt, setEditingAppt] = useState<any>(null);
  const [formData, setFormData] = useState({ title: "", description: "", start_time: "", end_time: "", location: "", status: "scheduled", contact_id: "" });
  const [googleConfigOpen, setGoogleConfigOpen] = useState(false);
  const [googleClientId, setGoogleClientId] = useState("");
  const [googleClientSecret, setGoogleClientSecret] = useState("");
  const [syncing, setSyncing] = useState(false);

  const rangeStart = view === "week" ? startOfWeek(currentDate, { weekStartsOn: 1 }) : startOfMonth(currentDate);
  const rangeEnd = view === "week" ? endOfWeek(currentDate, { weekStartsOn: 1 }) : endOfMonth(currentDate);
  const days = eachDayOfInterval({ start: rangeStart, end: rangeEnd });
  const dayNames = [t("calendar.days.mon"), t("calendar.days.tue"), t("calendar.days.wed"), t("calendar.days.thu"), t("calendar.days.fri"), t("calendar.days.sat"), t("calendar.days.sun")];
  const statusLabels: Record<string, string> = { scheduled: t("calendar.statusScheduled"), completed: t("calendar.statusCompleted"), cancelled: t("calendar.statusCancelled") };

  const { data: calendarIntegration, refetch: refetchIntegration } = useQuery({
    queryKey: ["calendar_integration", user?.id],
    queryFn: async () => {
      if (!user) return null;
      const { data } = await supabase.from("calendar_integrations").select("*").eq("user_id", user.id).maybeSingle();
      return data;
    },
    enabled: !!user,
  });

  // Connected = has a real refresh token AND sync_enabled
  const isGoogleConnected = !!calendarIntegration?.sync_enabled && !!calendarIntegration?.google_refresh_token_encrypted;

  const { data: appointments = [], isLoading } = useQuery({
    queryKey: ["appointments", tenantId, rangeStart.toISOString(), rangeEnd.toISOString()],
    queryFn: async () => {
      if (!tenantId) return [];
      const { data, error } = await supabase.from("appointments").select("*, contacts(name)").eq("tenant_id", tenantId).gte("start_time", rangeStart.toISOString()).lte("start_time", rangeEnd.toISOString()).order("start_time");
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
      if (!tenantId || !user) throw new Error("Missing data");
      const data = { tenant_id: tenantId, user_id: user.id, title: formData.title, description: formData.description || null, start_time: formData.start_time, end_time: formData.end_time, location: formData.location || null, status: formData.status, contact_id: formData.contact_id || null };
      if (editingAppt) { const { error } = await supabase.from("appointments").update(data).eq("id", editingAppt.id); if (error) throw error; }
      else { const { error } = await supabase.from("appointments").insert(data); if (error) throw error; }
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["appointments"] }); toast({ title: editingAppt ? t("calendar.updated") : t("calendar.created") }); resetForm(); },
    onError: (err: any) => toast({ title: t("common.error"), description: err.message, variant: "destructive" }),
  });

  // Save Google config: client_id in calendar_id, client_secret in sync_token as JSON
  const saveGoogleConfigMutation = useMutation({
    mutationFn: async () => {
      if (!tenantId || !user) throw new Error("Missing data");
      const configData: any = {
        tenant_id: tenantId,
        user_id: user.id,
        calendar_id: googleClientId,
        sync_token: JSON.stringify({ client_secret: googleClientSecret }),
        sync_enabled: false,
      };
      if (calendarIntegration) {
        // Preserve existing refresh token if present
        const { error } = await supabase.from("calendar_integrations").update(configData).eq("id", calendarIntegration.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("calendar_integrations").insert(configData);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast({ title: "Sucesso", description: "Credenciais salvas! Clique em 'Autorizar' para conectar." });
      refetchIntegration();
      setGoogleConfigOpen(false);
    },
    onError: (err: any) => toast({ title: t("common.error"), description: err.message, variant: "destructive" }),
  });

  // Handle OAuth code from redirect
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const code = urlParams.get("code");
    if (code && user) {
      // Exchange code for tokens via edge function
      const exchangeCode = async () => {
        try {
          const { data: session } = await supabase.auth.getSession();
          const resp = await supabase.functions.invoke("google-calendar-sync", {
            body: {
              action: "exchange_code",
              code,
              redirect_uri: `${window.location.origin}/calendar`,
              tenant_id: tenantId,
            },
          });
          if (resp.error) throw new Error(resp.error.message || "Exchange failed");
          const result = resp.data;
          if (result?.success) {
            toast({ title: "Google Calendar conectado com sucesso!" });
            refetchIntegration();
            // Clean URL
            window.history.replaceState({}, document.title, window.location.pathname);
          } else if (result?.error) {
            toast({ title: "Erro", description: result.error, variant: "destructive" });
          }
        } catch (err: any) {
          toast({ title: "Erro ao conectar", description: err.message, variant: "destructive" });
        }
      };
      exchangeCode();
    }
  }, [user]);

  const handleGoogleAuth = () => {
    if (!calendarIntegration?.calendar_id) {
      toast({ title: "Configure as credenciais primeiro", variant: "destructive" });
      return;
    }
    const clientId = calendarIntegration.calendar_id;
    const redirectUri = `${window.location.origin}/calendar`;
    const scope = "https://www.googleapis.com/auth/calendar";
    const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${clientId}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=${encodeURIComponent(scope)}&access_type=offline&prompt=consent`;
    window.location.href = authUrl;
  };

  const handleSync = async () => {
    setSyncing(true);
    try {
      const resp = await supabase.functions.invoke("google-calendar-sync", {
        body: { action: "sync_events", tenant_id: tenantId },
      });
      if (resp.error) throw new Error(resp.error.message);
      const result = resp.data;
      if (result?.success) {
        toast({ title: "Sincronizado!", description: `${result.synced} de ${result.total} eventos sincronizados.` });
        queryClient.invalidateQueries({ queryKey: ["appointments"] });
      } else {
        toast({ title: "Erro", description: result?.error || "Falha na sincronização", variant: "destructive" });
      }
    } catch (err: any) {
      toast({ title: "Erro ao sincronizar", description: err.message, variant: "destructive" });
    } finally {
      setSyncing(false);
    }
  };

  const handleDisconnect = async () => {
    if (!calendarIntegration) return;
    try {
      await supabase.functions.invoke("google-calendar-sync", {
        body: { action: "disconnect" },
      });
      toast({ title: "Google Calendar desconectado" });
      refetchIntegration();
    } catch (err: any) {
      toast({ title: "Erro", description: err.message, variant: "destructive" });
    }
  };

  const resetForm = () => { setDialogOpen(false); setEditingAppt(null); setFormData({ title: "", description: "", start_time: "", end_time: "", location: "", status: "scheduled", contact_id: "" }); };

  const openNew = (day?: Date) => {
    resetForm();
    if (day) { const dateStr = format(day, "yyyy-MM-dd"); setFormData((f) => ({ ...f, start_time: `${dateStr}T09:00`, end_time: `${dateStr}T10:00` })); }
    setDialogOpen(true);
  };

  const openEdit = (appt: any) => {
    setEditingAppt(appt);
    setFormData({ title: appt.title, description: appt.description || "", start_time: appt.start_time ? format(new Date(appt.start_time), "yyyy-MM-dd'T'HH:mm") : "", end_time: appt.end_time ? format(new Date(appt.end_time), "yyyy-MM-dd'T'HH:mm") : "", location: appt.location || "", status: appt.status, contact_id: appt.contact_id || "" });
    setDialogOpen(true);
  };

  const navigate = (dir: number) => setCurrentDate((d) => (view === "week" ? (dir > 0 ? addWeeks(d, 1) : subWeeks(d, 1)) : (dir > 0 ? addMonths(d, 1) : subMonths(d, 1))));

  return (
    <AppLayout>
      <div className="p-4 md:p-6 space-y-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2"><CalendarDays className="h-6 w-6 text-primary" /> {t("calendar.title")}</h1>
            <p className="text-muted-foreground text-sm">{t("calendar.subtitle")}</p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <Button variant={view === "week" ? "default" : "outline"} size="sm" onClick={() => setView("week")}>{t("calendar.week")}</Button>
            <Button variant={view === "month" ? "default" : "outline"} size="sm" onClick={() => setView("month")}>{t("calendar.month")}</Button>
            
            {isGoogleConnected ? (
              <>
                <Badge className="bg-green-600 text-white gap-1"><Check className="h-3 w-3" /> Google Calendar</Badge>
                <Button variant="outline" size="sm" onClick={handleSync} disabled={syncing}>
                  <RefreshCw className={`h-4 w-4 mr-1 ${syncing ? "animate-spin" : ""}`} /> Sincronizar
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setGoogleConfigOpen(true)}><Settings className="h-4 w-4" /></Button>
                <Button variant="ghost" size="sm" onClick={handleDisconnect} className="text-destructive"><XCircle className="h-4 w-4 mr-1" /> Desconectar</Button>
              </>
            ) : (
              <Button variant="secondary" size="sm" onClick={() => setGoogleConfigOpen(true)}>
                <Link2 className="h-4 w-4 mr-1" /> Google Calendar
              </Button>
            )}
            <Button onClick={() => openNew()}><Plus className="h-4 w-4 mr-2" /> {t("calendar.schedule")}</Button>
          </div>
        </div>

        <div className="flex items-center justify-between">
          <Button variant="ghost" size="icon" onClick={() => navigate(-1)}><ChevronLeft className="h-5 w-5" /></Button>
          <h2 className="text-lg font-semibold">{view === "week" ? `${format(rangeStart, "dd MMM", { locale: ptBRLocale })} - ${format(rangeEnd, "dd MMM yyyy", { locale: ptBRLocale })}` : format(currentDate, "MMMM yyyy", { locale: ptBRLocale })}</h2>
          <Button variant="ghost" size="icon" onClick={() => navigate(1)}><ChevronRight className="h-5 w-5" /></Button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Card><CardContent className="p-4 text-center"><div className="text-2xl font-bold">{appointments.length}</div><div className="text-xs text-muted-foreground">{t("calendar.appointments")}</div></CardContent></Card>
          <Card><CardContent className="p-4 text-center"><div className="text-2xl font-bold text-blue-600 dark:text-blue-400">{appointments.filter((a: any) => a.status === "scheduled").length}</div><div className="text-xs text-muted-foreground">{t("calendar.scheduled")}</div></CardContent></Card>
          <Card><CardContent className="p-4 text-center"><div className="text-2xl font-bold text-green-600 dark:text-green-400">{appointments.filter((a: any) => a.status === "completed").length}</div><div className="text-xs text-muted-foreground">{t("calendar.completedCount")}</div></CardContent></Card>
        </div>

        {isLoading ? (
          <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin" /></div>
        ) : (
          <>
            {/* Desktop grid */}
            <div className="hidden sm:grid grid-cols-7 gap-1">
              {dayNames.map((d) => <div key={d} className="text-center text-xs font-semibold text-muted-foreground p-2">{d}</div>)}
              {days.map((day) => {
                const dayAppts = appointments.filter((a: any) => isSameDay(new Date(a.start_time), day));
                const isToday = isSameDay(day, new Date());
                return (
                  <div key={day.toISOString()} className={`min-h-[100px] border rounded-lg p-1 cursor-pointer hover:bg-muted/50 transition-colors ${isToday ? "border-primary bg-primary/5" : "border-border"}`} onClick={() => openNew(day)}>
                    <div className={`text-xs font-medium mb-1 ${isToday ? "text-primary font-bold" : "text-muted-foreground"}`}>{format(day, "dd")}</div>
                    <div className="space-y-1">
                      {dayAppts.slice(0, 3).map((appt: any) => (
                        <div key={appt.id} className={`text-xs p-1 rounded text-white truncate cursor-pointer ${STATUS_COLORS[appt.status] || "bg-blue-500"}`} onClick={(e) => { e.stopPropagation(); openEdit(appt); }}>
                          {format(new Date(appt.start_time), "HH:mm")} {appt.title}
                        </div>
                      ))}
                      {dayAppts.length > 3 && <div className="text-xs text-muted-foreground text-center">+{dayAppts.length - 3}</div>}
                    </div>
                  </div>
                );
              })}
            </div>
            {/* Mobile list */}
            <div className="sm:hidden space-y-2">
              {days.map((day) => {
                const dayAppts = appointments.filter((a: any) => isSameDay(new Date(a.start_time), day));
                const isToday = isSameDay(day, new Date());
                if (dayAppts.length === 0 && !isToday) return null;
                return (
                  <div key={day.toISOString()} className={`border rounded-lg p-3 ${isToday ? "border-primary bg-primary/5" : ""}`}>
                    <div className={`text-sm font-medium mb-2 ${isToday ? "text-primary" : ""}`}>{format(day, "EEEE, dd MMM", { locale: ptBRLocale })}</div>
                    {dayAppts.length === 0 ? (
                      <p className="text-xs text-muted-foreground">Sem compromissos</p>
                    ) : dayAppts.map((appt: any) => (
                      <div key={appt.id} className={`text-xs p-2 rounded text-white mb-1 cursor-pointer ${STATUS_COLORS[appt.status]}`} onClick={() => openEdit(appt)}>
                        {format(new Date(appt.start_time), "HH:mm")} - {appt.title}
                      </div>
                    ))}
                    <Button size="sm" variant="ghost" className="w-full mt-1 text-xs" onClick={() => openNew(day)}><Plus className="h-3 w-3 mr-1" /> Agendar</Button>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* Appointment dialog */}
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>{editingAppt ? t("calendar.editAppointment") : t("calendar.newAppointment")}</DialogTitle>
              <DialogDescription>{t("calendar.appointmentDetails")}</DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2"><Label>{t("calendar.titleField")} *</Label><Input value={formData.title} onChange={(e) => setFormData({ ...formData, title: e.target.value })} /></div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2"><Label>{t("calendar.start")} *</Label><Input type="datetime-local" value={formData.start_time} onChange={(e) => setFormData({ ...formData, start_time: e.target.value })} /></div>
                <div className="space-y-2"><Label>{t("calendar.end")} *</Label><Input type="datetime-local" value={formData.end_time} onChange={(e) => setFormData({ ...formData, end_time: e.target.value })} /></div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2"><Label>{t("calendar.contact")}</Label>
                  <Select value={formData.contact_id} onValueChange={(v) => setFormData({ ...formData, contact_id: v })}><SelectTrigger><SelectValue placeholder={t("calendar.selectContact")} /></SelectTrigger><SelectContent>{contacts.map((c: any) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent></Select>
                </div>
                <div className="space-y-2"><Label>{t("calendar.status")}</Label>
                  <Select value={formData.status} onValueChange={(v) => setFormData({ ...formData, status: v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>
                    <SelectItem value="scheduled">{statusLabels.scheduled}</SelectItem>
                    <SelectItem value="completed">{statusLabels.completed}</SelectItem>
                    <SelectItem value="cancelled">{statusLabels.cancelled}</SelectItem>
                  </SelectContent></Select>
                </div>
              </div>
              <div className="space-y-2"><Label>{t("calendar.location")}</Label><Input value={formData.location} onChange={(e) => setFormData({ ...formData, location: e.target.value })} /></div>
              <div className="space-y-2"><Label>{t("calendar.description")}</Label><Textarea value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })} rows={2} /></div>
              <div className="flex justify-end gap-2 pt-4">
                <Button variant="outline" onClick={resetForm}>{t("calendar.cancel")}</Button>
                <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending || !formData.title.trim() || !formData.start_time || !formData.end_time}>
                  {saveMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  {editingAppt ? t("calendar.update") : t("calendar.create")}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        {/* Google Calendar Config Dialog */}
        <Dialog open={googleConfigOpen} onOpenChange={setGoogleConfigOpen}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2"><Settings className="h-5 w-5" /> Configurar Google Calendar</DialogTitle>
              <DialogDescription>Conecte sua conta do Google para sincronizar agendamentos.</DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="bg-muted/50 border rounded-lg p-4 text-sm space-y-2">
                <p className="font-medium">Como obter as credenciais:</p>
                <ol className="list-decimal list-inside space-y-1 text-muted-foreground">
                  <li>Acesse o <a href="https://console.cloud.google.com" target="_blank" rel="noreferrer" className="text-primary underline">Google Cloud Console</a></li>
                  <li>Crie um projeto (ou selecione um existente)</li>
                  <li>Ative a <strong>Google Calendar API</strong></li>
                  <li>Vá em "Credenciais" → "Criar credenciais" → "ID do cliente OAuth"</li>
                  <li>Tipo: "Aplicativo da Web"</li>
                  <li>URI de redirecionamento: <code className="bg-muted px-1 rounded text-xs">{window.location.origin}/calendar</code></li>
                  <li>Copie o Client ID e Client Secret abaixo</li>
                </ol>
              </div>
              
              {isGoogleConnected && (
                <div className="bg-green-50 dark:bg-green-950 border border-green-200 dark:border-green-800 rounded-lg p-3 text-sm text-green-700 dark:text-green-300 flex items-center gap-2">
                  <Check className="h-4 w-4" /> Google Calendar está conectado e sincronizando.
                </div>
              )}

              <div className="space-y-2">
                <Label>Client ID *</Label>
                <Input value={googleClientId} onChange={(e) => setGoogleClientId(e.target.value)} placeholder="xxxxxxxxx.apps.googleusercontent.com" />
              </div>
              <div className="space-y-2">
                <Label>Client Secret *</Label>
                <Input type="password" value={googleClientSecret} onChange={(e) => setGoogleClientSecret(e.target.value)} placeholder="GOCSPX-xxxxxxxxx" />
              </div>
              <div className="flex gap-2 pt-2">
                <Button variant="outline" onClick={() => setGoogleConfigOpen(false)} className="flex-1">Cancelar</Button>
                <Button onClick={() => saveGoogleConfigMutation.mutate()} disabled={!googleClientId || !googleClientSecret || saveGoogleConfigMutation.isPending} className="flex-1">
                  {saveGoogleConfigMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />} Salvar Credenciais
                </Button>
              </div>
              {calendarIntegration?.calendar_id && !isGoogleConnected && (
                <Button variant="secondary" className="w-full" onClick={handleGoogleAuth}>
                  <ExternalLink className="h-4 w-4 mr-2" /> Autorizar Acesso ao Google
                </Button>
              )}
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </AppLayout>
  );
}
