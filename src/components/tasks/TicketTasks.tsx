/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Cartão "Tarefas" (lembretes) na conversa e no lead do CRM: as tarefas abertas da
 * conversa, do lead e do contato, com criação rápida já ligada a eles.
 */
import { useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { TaskDialog, PRIORITIES, type Task } from "@/components/tasks/TaskDialog";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { AlarmClock, CheckSquare, Plus } from "lucide-react";

interface RecordTasksProps {
  ticketId?: string | null;
  leadId?: string | null;
  contactId?: string | null;
  contactName?: string | null;
  title?: string;
  onChanged?: () => void;
}

export function TicketTasks(props: { ticketId: string; contactId?: string | null; contactName?: string | null }) {
  return <RecordTasks {...props} />;
}

export function RecordTasks({ ticketId, leadId, contactId, contactName, title = "Tarefas", onChanged }: RecordTasksProps) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);

  const load = useCallback(async () => {
    const parts = [
      ticketId && `ticket_id.eq.${ticketId}`,
      leadId && `lead_id.eq.${leadId}`,
      contactId && `contact_id.eq.${contactId}`,
    ].filter(Boolean);
    if (!parts.length) { setTasks([]); return; }
    const { data } = await db.from("tasks").select("*").or(parts.join(",")).neq("status", "done").order("due_at", { ascending: true, nullsFirst: false }).limit(20);
    setTasks((data as Task[]) || []);
  }, [ticketId, leadId, contactId]);

  const reload = useCallback(() => { load(); onChanged?.(); }, [load, onChanged]);

  useEffect(() => { load(); }, [load]);

  const done = async (t: Task) => {
    const { error } = await db.from("tasks").update({ status: "done", completed_at: new Date().toISOString() }).eq("id", t.id);
    if (error) toast.error(error.message);
    else { toast.success("Tarefa concluída."); reload(); }
  };

  return (
    <Card>
      <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
        <CardTitle className="text-base flex items-center gap-2"><CheckSquare className="h-4 w-4" />{title}</CardTitle>
        <Button size="sm" variant="ghost" onClick={() => { setEditing(null); setOpen(true); }}><Plus className="h-4 w-4 mr-1" />Nova</Button>
      </CardHeader>
      <CardContent className="space-y-2">
        {tasks.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma tarefa aberta.</p>}
        {tasks.map((t) => {
          const late = t.due_at && new Date(t.due_at).getTime() < Date.now();
          return (
            <div key={t.id} className="flex items-start gap-2 text-sm">
              <Checkbox className="mt-0.5" onCheckedChange={() => done(t)} aria-label="Concluir" />
              <button className="flex-1 text-left" onClick={() => { setEditing(t); setOpen(true); }}>
                <span className="font-medium">{t.title}</span>
                <span className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span className={`rounded px-1 ${PRIORITIES[t.priority]?.className || ""}`}>{PRIORITIES[t.priority]?.label}</span>
                  {t.due_at && <span className={late ? "text-destructive flex items-center gap-1" : ""}>{late && <AlarmClock className="h-3 w-3" />}{new Date(t.due_at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</span>}
                </span>
              </button>
            </div>
          );
        })}
      </CardContent>
      <TaskDialog open={open} onOpenChange={setOpen} task={editing}
        defaults={{ ticket_id: ticketId ?? null, lead_id: leadId ?? null, contact_id: contactId ?? null, title: contactName ? `Retornar para ${contactName}` : "" }} onSaved={reload} />
    </Card>
  );
}
