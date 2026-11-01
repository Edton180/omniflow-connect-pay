/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Tarefas da equipe: retornos, ligações e pendências ligadas a contatos, conversas e
 * negócios. O menu automático do canal também cria tarefas ("Criar tarefa de retorno").
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { TaskDialog, PRIORITIES, type Task } from "@/components/tasks/TaskDialog";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { AlarmClock, CalendarDays, CheckSquare, Loader2, MessageSquare, Pencil, Plus, Trash2, User } from "lucide-react";

type View = "open" | "late" | "done";

const fmt = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export default function Tasks() {
  const { user, effectiveTenantId, hasRole, isSuperAdmin } = useAuth();
  const canSeeAll = isSuperAdmin || hasRole?.("tenant_admin") || hasRole?.("supervisor");
  const [tasks, setTasks] = useState<Task[]>([]);
  const [agents, setAgents] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<View>("open");
  const [who, setWho] = useState<string>("me");
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<Task | null>(null);
  const [creating, setCreating] = useState(false);
  const [removing, setRemoving] = useState<Task | null>(null);

  const load = useCallback(async () => {
    if (!effectiveTenantId) return;
    setLoading(true);
    let query = db.from("tasks").select("*, contact:contacts(id, name, phone)").eq("tenant_id", effectiveTenantId);
    if (view === "done") query = query.eq("status", "done").order("completed_at", { ascending: false }).limit(200);
    else query = query.neq("status", "done").order("due_at", { ascending: true, nullsFirst: false }).limit(500);
    if (who === "me" && user?.id) query = query.eq("assigned_to", user.id);
    else if (who !== "all" && who !== "me") query = query.eq("assigned_to", who);
    const { data, error } = await query;
    if (error) toast.error(error.message);
    setTasks((data as Task[]) || []);
    setLoading(false);
  }, [effectiveTenantId, view, who, user?.id]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!effectiveTenantId) return;
    db.from("profiles").select("id, full_name").eq("tenant_id", effectiveTenantId).then(({ data }) =>
      setAgents(Object.fromEntries((data || []).map((p: any) => [p.id, p.full_name || "Sem nome"]))));
  }, [effectiveTenantId]);

  const now = Date.now();
  const visible = useMemo(() => {
    const term = q.trim().toLowerCase();
    return tasks.filter((t) => {
      if (view === "late" && !(t.due_at && new Date(t.due_at).getTime() < now)) return false;
      if (!term) return true;
      return [t.title, t.description, t.contact?.name, t.contact?.phone].some((v) => v?.toLowerCase().includes(term));
    });
  }, [tasks, q, view, now]);

  const groups = useMemo(() => {
    if (view === "done") return [["Concluídas", visible]] as [string, Task[]][];
    const endOfDay = new Date(); endOfDay.setHours(23, 59, 59, 999);
    const late: Task[] = [], today: Task[] = [], next: Task[] = [], none: Task[] = [];
    for (const t of visible) {
      if (!t.due_at) none.push(t);
      else if (new Date(t.due_at).getTime() < now) late.push(t);
      else if (new Date(t.due_at) <= endOfDay) today.push(t);
      else next.push(t);
    }
    return ([["Atrasadas", late], ["Hoje", today], ["Próximas", next], ["Sem prazo", none]] as [string, Task[]][]).filter(([, l]) => l.length);
  }, [visible, view, now]);

  const toggle = async (t: Task) => {
    const done = t.status !== "done";
    const { error } = await db.from("tasks").update({ status: done ? "done" : "pending", completed_at: done ? new Date().toISOString() : null }).eq("id", t.id);
    if (error) { toast.error(error.message); return; }
    toast.success(done ? "Tarefa concluída." : "Tarefa reaberta.");
    load();
  };

  const remove = async () => {
    if (!removing) return;
    const { error } = await db.from("tasks").delete().eq("id", removing.id);
    setRemoving(null);
    if (error) { toast.error(error.message); return; }
    toast.success("Tarefa excluída.");
    load();
  };

  const lateCount = tasks.filter((t) => t.status !== "done" && t.due_at && new Date(t.due_at).getTime() < now).length;

  return (
    <AppLayout>
      <div className="p-4 md:p-8 space-y-6 max-w-5xl mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2"><CheckSquare className="h-6 w-6" />Tarefas</h1>
            <p className="text-muted-foreground text-sm">Retornos e pendências da equipe, com lembrete na hora marcada.</p>
          </div>
          <Button onClick={() => setCreating(true)}><Plus className="h-4 w-4 mr-2" />Nova tarefa</Button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Tabs value={view} onValueChange={(v) => setView(v as View)}>
            <TabsList>
              <TabsTrigger value="open">Abertas</TabsTrigger>
              <TabsTrigger value="late">Atrasadas{view !== "done" && lateCount > 0 && <Badge variant="destructive" className="ml-2 h-5 px-1.5">{lateCount}</Badge>}</TabsTrigger>
              <TabsTrigger value="done">Concluídas</TabsTrigger>
            </TabsList>
          </Tabs>
          <Select value={who} onValueChange={setWho}>
            <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="me">Minhas tarefas</SelectItem>
              {canSeeAll && <SelectItem value="all">Toda a equipe</SelectItem>}
              {canSeeAll && Object.entries(agents).filter(([id]) => id !== user?.id).map(([id, name]) => <SelectItem key={id} value={id}>{name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Input className="max-w-xs" placeholder="Buscar tarefa ou contato" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>

        {loading ? (
          <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin" /></div>
        ) : groups.length === 0 ? (
          <Card><CardContent className="py-16 text-center text-muted-foreground">
            {view === "done" ? "Nenhuma tarefa concluída." : "Nenhuma tarefa aberta. Crie uma em \"Nova tarefa\" ou pela conversa."}
          </CardContent></Card>
        ) : groups.map(([label, list]) => (
          <Card key={label}>
            <CardHeader className="pb-2"><CardTitle className={`text-base ${label === "Atrasadas" ? "text-destructive" : ""}`}>{label} <span className="text-muted-foreground font-normal">({list.length})</span></CardTitle></CardHeader>
            <CardContent className="divide-y">
              {list.map((t) => {
                const late = t.status !== "done" && t.due_at && new Date(t.due_at).getTime() < now;
                return (
                  <div key={t.id} className="flex items-start gap-3 py-3">
                    <Checkbox className="mt-1" checked={t.status === "done"} onCheckedChange={() => toggle(t)} aria-label="Concluir" />
                    <div className="flex-1 min-w-0">
                      <p className={`font-medium ${t.status === "done" ? "line-through text-muted-foreground" : ""}`}>{t.title}</p>
                      {t.description && <p className="text-sm text-muted-foreground whitespace-pre-wrap line-clamp-2">{t.description}</p>}
                      <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-muted-foreground">
                        <span className={`rounded px-1.5 py-0.5 ${PRIORITIES[t.priority]?.className || ""}`}>{PRIORITIES[t.priority]?.label || t.priority}</span>
                        {t.due_at && <span className={`flex items-center gap-1 ${late ? "text-destructive font-medium" : ""}`}>{late ? <AlarmClock className="h-3 w-3" /> : <CalendarDays className="h-3 w-3" />}{fmt(t.due_at)}</span>}
                        {t.assigned_to && <span className="flex items-center gap-1"><User className="h-3 w-3" />{agents[t.assigned_to] || "—"}</span>}
                        {t.contact && <Link className="underline" to={`/contacts?q=${encodeURIComponent(t.contact.phone || t.contact.name || "")}`}>{t.contact.name || t.contact.phone}</Link>}
                        {t.ticket_id && <Link className="flex items-center gap-1 underline" to={`/tickets/${t.ticket_id}`}><MessageSquare className="h-3 w-3" />conversa</Link>}
                        {t.lead_id && <Link className="underline" to="/crm">negócio no CRM</Link>}
                        {t.completed_at && <span>concluída em {fmt(t.completed_at)}</span>}
                      </div>
                    </div>
                    <Button size="icon" variant="ghost" onClick={() => setEditing(t)} aria-label="Editar"><Pencil className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" onClick={() => setRemoving(t)} aria-label="Excluir"><Trash2 className="h-4 w-4" /></Button>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        ))}
      </div>

      <TaskDialog open={creating || !!editing} onOpenChange={(o) => { if (!o) { setCreating(false); setEditing(null); } }} task={editing} onSaved={load} />
      <AlertDialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir a tarefa?</AlertDialogTitle>
            <AlertDialogDescription>"{removing?.title}" será excluída. Para guardar no histórico, prefira marcar como concluída.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Cancelar</AlertDialogCancel><AlertDialogAction onClick={remove}>Excluir</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppLayout>
  );
}
