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
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTenantAccess } from "@/hooks/useTenantAccess";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/hooks/useLanguage";
import { Plus, Loader2, CalendarDays, ChevronLeft, ChevronRight, Link2, Check, XCircle, Settings, RefreshCw, Clock, MapPin, User, Trash2 } from "lucide-react";
import { format, startOfWeek, endOfWeek, addWeeks, subWeeks, eachDayOfInterval, isSameDay, startOfMonth, endOfMonth, addMonths, subMonths, differenceInMinutes } from "date-fns";
import { ptBR as ptBRLocale } from "date-fns/locale";

const STATUS_CONFIG: Record<string, { bg: string; border: string; text: string; label: string }> = {
  scheduled: { bg: "bg-blue-500/10", border: "border-l-4 border-l-blue-500", text: "text-blue-700 dark:text-blue-300", label: "Agendado" },
  completed: { bg: "bg-green-500/10", border: "border-l-4 border-l-green-500", text: "text-green-700 dark:text-green-300", label: "Concluído" },
  cancelled: { bg: "bg-red-500/10", border: "border-l-4 border-l-red-500", text: "text-red-700 dark:text-red-300", label: "Cancelado" },
};

const HOURS = Array.from({ length: 13 }, (_, i) => i + 8); // 8h to 20h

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

  const { data: calendarIntegration, refetch: refetchIntegration } = useQuery({
    queryKey: ["calendar_integration", user?.id],
    queryFn: async () => {
      if (!user) return null;
      const { data } = await supabase.from("calendar_integrations").select("*").eq("user_id", user.id).maybeSingle();
      return data;
    },
    enabled: !!user,
  });

  const isGoogleConnected = !!calendarIntegration?.sync_enabled && !!calendarIntegration?.google_refresh_token_encrypted;

  const { data: appointments = [], isLoading } = useQuery({
    queryKey: ["appointments", tenantId, rangeStart.toISOString(), rangeEnd.toISOString()],
    queryFn: async () => {
      if (!tenantId) return [];
      const { data, error } = await supabase.from("appointments").select("*, contacts(name, phone)").eq("tenant_id", tenantId).gte("start_time", rangeStart.toISOString()).lte("start_time", rangeEnd.toISOString()).order("start_time");
      if (error) throw error;
      return data || [];
    },
    enabled: !!tenantId && !!user,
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

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("appointments").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["appointments"] }); toast({ title: "Compromisso excluído" }); resetForm(); },
    onError: (err: any) => toast({ title: t("common.error"), description: err.message, variant: "destructive" }),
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

  const saveGoogleConfigMutation = useMutation({
    mutationFn: async () => {
      if (!tenantId || !user) throw new Error("Missing data");
      const configData: any = { tenant_id: tenantId, user_id: user.id, calendar_id: googleClientId, sync_token: JSON.stringify({ client_secret: googleClientSecret }), sync_enabled: false };
      if (calendarIntegration) { const { error } = await supabase.from("calendar_integrations").update(configData).eq("id", calendarIntegration.id); if (error) throw error; }
      else { const { error } = await supabase.from("calendar_integrations").insert(configData); if (error) throw error; }
    },
    onSuccess: () => { toast({ title: "Sucesso", description: "Credenciais salvas!" }); refetchIntegration(); setGoogleConfigOpen(false); },
    onError: (err: any) => toast({ title: t("common.error"), description: err.message, variant: "destructive" }),
  });

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const code = urlParams.get("code");
    if (code && user) {
      const exchangeCode = async () => {
        try {
          const resp = await supabase.functions.invoke("google-calendar-sync", { body: { action: "exchange_code", code, redirect_uri: `${window.location.origin}/calendar`, tenant_id: tenantId } });
          if (resp.error) throw new Error(resp.error.message || "Exchange failed");
          if (resp.data?.success) { toast({ title: "Google Calendar conectado!" }); refetchIntegration(); window.history.replaceState({}, document.title, window.location.pathname); }
          else if (resp.data?.error) toast({ title: "Erro", description: resp.data.error, variant: "destructive" });
        } catch (err: any) { toast({ title: "Erro", description: err.message, variant: "destructive" }); }
      };
      exchangeCode();
    }
  }, [user]);

  const handleGoogleAuth = () => {
    if (!calendarIntegration?.calendar_id) { toast({ title: "Configure as credenciais primeiro", variant: "destructive" }); return; }
    const clientId = calendarIntegration.calendar_id;
    const redirectUri = `${window.location.origin}/calendar`;
    window.location.href = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${clientId}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=${encodeURIComponent("https://www.googleapis.com/auth/calendar")}&access_type=offline&prompt=consent`;
  };

  const handleSync = async () => {
    setSyncing(true);
    try {
      const resp = await supabase.functions.invoke("google-calendar-sync", { body: { action: "sync_events", tenant_id: tenantId } });
      if (resp.error) throw new Error(resp.error.message);
      if (resp.data?.success) { toast({ title: "Sincronizado!", description: `${resp.data.synced} eventos.` }); queryClient.invalidateQueries({ queryKey: ["appointments"] }); }
      else toast({ title: "Erro", description: resp.data?.error || "Falha", variant: "destructive" });
    } catch (err: any) { toast({ title: "Erro", description: err.message, variant: "destructive" }); }
    finally { setSyncing(false); }
  };

  const handleDisconnect = async () => {
    if (!calendarIntegration) return;
    try { await supabase.functions.invoke("google-calendar-sync", { body: { action: "disconnect" } }); toast({ title: "Google Calendar desconectado" }); refetchIntegration(); }
    catch (err: any) { toast({ title: "Erro", description: err.message, variant: "destructive" }); }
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
      <div className="p-4 md:p-6 space-y-4">
        {/* Header */}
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
                <Badge className="bg-green-600 text-white gap-1"><Check className="h-3 w-3" /> Google</Badge>
                <Button variant="outline" size="sm" onClick={handleSync} disabled={syncing}><RefreshCw className={`h-4 w-4 mr-1 ${syncing ? "animate-spin" : ""}`} /> Sync</Button>
                <Button variant="ghost" size="sm" onClick={() => setGoogleConfigOpen(true)}><Settings className="h-4 w-4" /></Button>
                <Button variant="ghost" size="sm" onClick={handleDisconnect} className="text-destructive"><XCircle className="h-4 w-4" /></Button>
              </>
            ) : (
              <Button variant="secondary" size="sm" onClick={() => setGoogleConfigOpen(true)}><Link2 className="h-4 w-4 mr-1" /> Google Calendar</Button>
            )}
            <Button onClick={() => openNew()}><Plus className="h-4 w-4 mr-2" /> {t("calendar.schedule")}</Button>
          </div>
        </div>

        {/* Navigation */}
        <div className="flex items-center justify-between">
          <Button variant="ghost" size="icon" onClick={() => navigate(-1)}><ChevronLeft className="h-5 w-5" /></Button>
          <h2 className="text-lg font-semibold">{view === "week" ? `${format(rangeStart, "dd MMM", { locale: ptBRLocale })} - ${format(rangeEnd, "dd MMM yyyy", { locale: ptBRLocale })}` : format(currentDate, "MMMM yyyy", { locale: ptBRLocale })}</h2>
          <Button variant="ghost" size="icon" onClick={() => navigate(1)}><ChevronRight className="h-5 w-5" /></Button>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-3 gap-3">
          <Card className="bg-gradient-to-br from-primary/5 to-primary/10 border-primary/20"><CardContent className="p-4 text-center"><div className="text-2xl font-bold">{appointments.length}</div><div className="text-xs text-muted-foreground">{t("calendar.appointments")}</div></CardContent></Card>
          <Card className="bg-gradient-to-br from-blue-500/5 to-blue-500/10 border-blue-500/20"><CardContent className="p-4 text-center"><div className="text-2xl font-bold text-blue-600 dark:text-blue-400">{appointments.filter((a: any) => a.status === "scheduled").length}</div><div className="text-xs text-muted-foreground">{t("calendar.scheduled")}</div></CardContent></Card>
          <Card className="bg-gradient-to-br from-green-500/5 to-green-500/10 border-green-500/20"><CardContent className="p-4 text-center"><div className="text-2xl font-bold text-green-600 dark:text-green-400">{appointments.filter((a: any) => a.status === "completed").length}</div><div className="text-xs text-muted-foreground">{t("calendar.completedCount")}</div></CardContent></Card>
        </div>

        {isLoading ? (
          <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin" /></div>
        ) : view === "week" ? (
          /* ===== WEEKLY TIME GRID ===== */
          <div className="hidden sm:block overflow-x-auto">
            <div className="min-w-[800px]">
              {/* Day headers */}
              <div className="grid grid-cols-8 border-b">
                <div className="p-2 text-xs text-muted-foreground" />
                {days.slice(0, 7).map((day, i) => {
                  const isToday = isSameDay(day, new Date());
                  const dayApptCount = appointments.filter((a: any) => isSameDay(new Date(a.start_time), day)).length;
                  return (
                    <div key={i} className={`p-2 text-center border-l ${isToday ? "bg-primary/10 border-b-2 border-b-primary" : ""}`}>
                      <div className="text-xs text-muted-foreground">{dayNames[i]}</div>
                      <div className={`text-lg font-bold ${isToday ? "text-primary" : ""}`}>{format(day, "dd")}</div>
                      {dayApptCount > 0 && <Badge variant="secondary" className="text-xs mt-0.5">{dayApptCount}</Badge>}
                    </div>
                  );
                })}
              </div>
              {/* Time rows */}
              {HOURS.map(hour => {
                const now = new Date();
                const isCurrentHour = now.getHours() === hour;
                const currentMinuteOffset = isCurrentHour ? (now.getMinutes() / 60) * 100 : 0;
                return (
                <div key={hour} className="grid grid-cols-8 border-b min-h-[48px] relative">
                  <div className="p-1 text-xs text-muted-foreground text-right pr-2 pt-1">{String(hour).padStart(2, "0")}:00</div>
                  {days.slice(0, 7).map((day, di) => {
                    const dayAppts = appointments.filter((a: any) => {
                      const aDate = new Date(a.start_time);
                      return isSameDay(aDate, day) && aDate.getHours() === hour;
                    });
                    const isToday = isSameDay(day, new Date());
                    const showTimeLine = isToday && isCurrentHour;
                    return (
                      <div key={di} className={`border-l p-0.5 cursor-pointer hover:bg-muted/30 transition-colors relative ${isToday ? "bg-primary/5" : ""}`} onClick={() => {
                        const dateStr = format(day, "yyyy-MM-dd");
                        resetForm();
                        setFormData(f => ({ ...f, start_time: `${dateStr}T${String(hour).padStart(2, "0")}:00`, end_time: `${dateStr}T${String(hour + 1).padStart(2, "0")}:00` }));
                        setDialogOpen(true);
                      }}>
                        {/* Current time indicator */}
                        {showTimeLine && (
                          <div className="absolute left-0 right-0 z-10 pointer-events-none" style={{ top: `${currentMinuteOffset}%` }}>
                            <div className="flex items-center">
                              <div className="w-2 h-2 rounded-full bg-red-500 -ml-1" />
                              <div className="flex-1 h-[2px] bg-red-500" />
                            </div>
                          </div>
                        )}
                        <TooltipProvider>
                          {dayAppts.map((appt: any) => {
                            const config = STATUS_CONFIG[appt.status] || STATUS_CONFIG.scheduled;
                            const duration = differenceInMinutes(new Date(appt.end_time), new Date(appt.start_time));
                            return (
                              <Tooltip key={appt.id}>
                                <TooltipTrigger asChild>
                                  <div className={`text-xs p-1 rounded mb-0.5 cursor-pointer truncate ${config.bg} ${config.border} ${config.text} hover:shadow-md transition-shadow`} onClick={(e) => { e.stopPropagation(); openEdit(appt); }}>
                                    <div className="font-medium truncate">{appt.title}</div>
                                    <div className="flex items-center gap-1 opacity-75">
                                      <Clock className="h-2.5 w-2.5" />
                                      <span>{format(new Date(appt.start_time), "HH:mm")} ({duration}min)</span>
                                    </div>
                                  </div>
                                </TooltipTrigger>
                                <TooltipContent side="right" className="max-w-xs">
                                  <div className="space-y-1">
                                    <p className="font-bold">{appt.title}</p>
                                    <p className="text-xs flex items-center gap-1"><Clock className="h-3 w-3" /> {format(new Date(appt.start_time), "HH:mm")} - {format(new Date(appt.end_time), "HH:mm")} ({duration}min)</p>
                                    {appt.contacts?.name && <p className="text-xs flex items-center gap-1"><User className="h-3 w-3" /> {appt.contacts.name}</p>}
                                    {appt.location && <p className="text-xs flex items-center gap-1"><MapPin className="h-3 w-3" /> {appt.location}</p>}
                                    {appt.description && <p className="text-xs text-muted-foreground">{appt.description}</p>}
                                  </div>
                                </TooltipContent>
                              </Tooltip>
                            );
                          })}
                        </TooltipProvider>
                      </div>
                    );
                  })}
                </div>
                );
              })}
            </div>
          </div>
        ) : null}

        {/* Month view (desktop) */}
        {!isLoading && view === "month" && (
          <div className="hidden sm:grid grid-cols-7 gap-1">
            {dayNames.map((d) => <div key={d} className="text-center text-xs font-semibold text-muted-foreground p-2">{d}</div>)}
            {days.map((day) => {
              const dayAppts = appointments.filter((a: any) => isSameDay(new Date(a.start_time), day));
              const isToday = isSameDay(day, new Date());
              return (
                <div key={day.toISOString()} className={`min-h-[100px] border rounded-lg p-1 cursor-pointer hover:bg-muted/50 transition-colors ${isToday ? "border-primary bg-primary/5 shadow-sm" : "border-border"}`} onClick={() => openNew(day)}>
                  <div className={`text-xs font-medium mb-1 ${isToday ? "text-primary font-bold" : "text-muted-foreground"}`}>{format(day, "dd")}</div>
                  <div className="space-y-0.5">
                    {dayAppts.slice(0, 3).map((appt: any) => {
                      const config = STATUS_CONFIG[appt.status] || STATUS_CONFIG.scheduled;
                      return (
                        <div key={appt.id} className={`text-xs p-1 rounded truncate cursor-pointer ${config.bg} ${config.border} ${config.text}`} onClick={(e) => { e.stopPropagation(); openEdit(appt); }}>
                          {format(new Date(appt.start_time), "HH:mm")} {appt.title}
                        </div>
                      );
                    })}
                    {dayAppts.length > 3 && <div className="text-xs text-muted-foreground text-center">+{dayAppts.length - 3}</div>}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Mobile list for both views */}
        {!isLoading && (
          <div className="sm:hidden space-y-2">
            {days.map((day) => {
              const dayAppts = appointments.filter((a: any) => isSameDay(new Date(a.start_time), day));
              const isToday = isSameDay(day, new Date());
              if (dayAppts.length === 0 && !isToday) return null;
              return (
                <div key={day.toISOString()} className={`border rounded-lg p-3 ${isToday ? "border-primary bg-primary/5 shadow-sm" : ""}`}>
                  <div className={`text-sm font-medium mb-2 ${isToday ? "text-primary" : ""}`}>{format(day, "EEEE, dd MMM", { locale: ptBRLocale })}</div>
                  {dayAppts.length === 0 ? (
                    <p className="text-xs text-muted-foreground">Sem compromissos</p>
                  ) : dayAppts.map((appt: any) => {
                    const config = STATUS_CONFIG[appt.status] || STATUS_CONFIG.scheduled;
                    const duration = differenceInMinutes(new Date(appt.end_time), new Date(appt.start_time));
                    return (
                      <div key={appt.id} className={`p-2 rounded mb-1 cursor-pointer ${config.bg} ${config.border}`} onClick={() => openEdit(appt)}>
                        <div className={`text-sm font-medium ${config.text}`}>{appt.title}</div>
                        <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5">
                          <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{format(new Date(appt.start_time), "HH:mm")} - {format(new Date(appt.end_time), "HH:mm")}</span>
                          <span>({duration}min)</span>
                          {appt.contacts?.name && <span className="flex items-center gap-1"><User className="h-3 w-3" />{appt.contacts.name}</span>}
                        </div>
                      </div>
                    );
                  })}
                  <Button size="sm" variant="ghost" className="w-full mt-1 text-xs" onClick={() => openNew(day)}><Plus className="h-3 w-3 mr-1" /> Agendar</Button>
                </div>
              );
            })}
          </div>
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
                  <Select value={formData.contact_id} onValueChange={(v) => setFormData({ ...formData, contact_id: v })}>
                    <SelectTrigger><SelectValue placeholder={t("calendar.selectContact")} /></SelectTrigger>
                    <SelectContent>{contacts.map((c: any) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-2"><Label>{t("calendar.status")}</Label>
                  <Select value={formData.status} onValueChange={(v) => setFormData({ ...formData, status: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {Object.entries(STATUS_CONFIG).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-2"><Label>{t("calendar.location")}</Label><Input value={formData.location} onChange={(e) => setFormData({ ...formData, location: e.target.value })} placeholder="Local do compromisso" /></div>
              <div className="space-y-2"><Label>{t("calendar.description")}</Label><Textarea value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })} rows={2} /></div>
              <div className="flex justify-between gap-2">
                <div>
                  {editingAppt && (
                    <Button variant="destructive" size="sm" onClick={() => { if (confirm("Excluir este compromisso?")) deleteMutation.mutate(editingAppt.id); }} disabled={deleteMutation.isPending}>
                      <Trash2 className="h-4 w-4 mr-1" /> Excluir
                    </Button>
                  )}
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" onClick={resetForm}>{t("common.cancel")}</Button>
                  <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending || !formData.title || !formData.start_time || !formData.end_time}>
                    {saveMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{t("common.save")}
                  </Button>
                </div>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        {/* Google config dialog */}
        <Dialog open={googleConfigOpen} onOpenChange={setGoogleConfigOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader><DialogTitle>Google Calendar</DialogTitle><DialogDescription>Configure as credenciais OAuth</DialogDescription></DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2"><Label>Client ID</Label><Input value={googleClientId} onChange={(e) => setGoogleClientId(e.target.value)} /></div>
              <div className="space-y-2"><Label>Client Secret</Label><Input type="password" value={googleClientSecret} onChange={(e) => setGoogleClientSecret(e.target.value)} /></div>
              <div className="flex gap-2">
                <Button onClick={() => saveGoogleConfigMutation.mutate()} disabled={saveGoogleConfigMutation.isPending || !googleClientId}>
                  {saveGoogleConfigMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Salvar
                </Button>
                {calendarIntegration?.calendar_id && !isGoogleConnected && (
                  <Button variant="outline" onClick={handleGoogleAuth}>Autorizar</Button>
                )}
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </AppLayout>
  );
}
