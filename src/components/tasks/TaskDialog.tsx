/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Criar ou editar uma tarefa: título, descrição, prazo, prioridade, responsável e
 * vínculo com contato, conversa (ticket) ou negócio do CRM.
 */
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";

export type Task = {
  id: string;
  tenant_id: string;
  title: string;
  description: string | null;
  due_at: string | null;
  status: string;
  priority: string;
  assigned_to: string | null;
  created_by: string | null;
  contact_id: string | null;
  ticket_id: string | null;
  lead_id: string | null;
  completed_at: string | null;
  reminded_at: string | null;
  created_at: string;
  contact?: { id: string; name: string | null; phone: string | null } | null;
};

export const PRIORITIES: Record<string, { label: string; className: string }> = {
  low: { label: "Baixa", className: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300" },
  medium: { label: "Média", className: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300" },
  high: { label: "Alta", className: "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300" },
};

/** "2026-11-01T14:30" no fuso do navegador, para o campo datetime-local. */
const toLocalInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  task?: Task | null;
  /** Vínculos fixos (ex.: tarefa criada de dentro da conversa). */
  defaults?: { contact_id?: string | null; ticket_id?: string | null; lead_id?: string | null; title?: string };
  onSaved?: () => void;
}

export function TaskDialog({ open, onOpenChange, task, defaults, onSaved }: Props) {
  const { user, effectiveTenantId } = useAuth();
  const [saving, setSaving] = useState(false);
  const [agents, setAgents] = useState<{ id: string; full_name: string | null }[]>([]);
  const [contacts, setContacts] = useState<{ id: string; name: string | null; phone: string | null }[]>([]);
  const [contactSearch, setContactSearch] = useState("");
  const [form, setForm] = useState({ title: "", description: "", due_at: "", priority: "medium", assigned_to: "", contact_id: "" });

  useEffect(() => {
    if (!open) return;
    setForm({
      title: task?.title ?? defaults?.title ?? "",
      description: task?.description ?? "",
      due_at: toLocalInput(task?.due_at ?? null),
      priority: task?.priority ?? "medium",
      assigned_to: task?.assigned_to ?? user?.id ?? "",
      contact_id: task?.contact_id ?? defaults?.contact_id ?? "",
    });
    setContactSearch("");
  }, [open, task, defaults, user?.id]);

  useEffect(() => {
    if (!open || !effectiveTenantId) return;
    db.from("profiles").select("id, full_name").eq("tenant_id", effectiveTenantId).order("full_name").then(({ data }) => setAgents(data || []));
  }, [open, effectiveTenantId]);

  useEffect(() => {
    if (!open || !effectiveTenantId) return;
    const t = setTimeout(async () => {
      let q = db.from("contacts").select("id, name, phone").eq("tenant_id", effectiveTenantId).order("name").limit(30);
      const term = contactSearch.replace(/[,()%]/g, " ").trim();
      if (term) q = q.or(`name.ilike.%${term}%,phone.ilike.%${term}%`);
      const { data } = await q;
      let list = data || [];
      const current = form.contact_id;
      if (current && !list.some((c: any) => c.id === current)) {
        const { data: one } = await db.from("contacts").select("id, name, phone").eq("id", current).maybeSingle();
        if (one) list = [one, ...list];
      }
      setContacts(list);
    }, 250);
    return () => clearTimeout(t);
  }, [open, effectiveTenantId, contactSearch, form.contact_id]);

  const save = async () => {
    if (!form.title.trim()) { toast.error("Escreva o título da tarefa."); return; }
    const tenantId = task?.tenant_id ?? effectiveTenantId;
    if (!tenantId) { toast.error("Empresa não identificada."); return; }
    setSaving(true);
    const row = {
      title: form.title.trim(),
      description: form.description.trim() || null,
      due_at: form.due_at ? new Date(form.due_at).toISOString() : null,
      priority: form.priority,
      assigned_to: form.assigned_to || null,
      contact_id: form.contact_id || null,
      // novo prazo = novo lembrete
      ...(task && toLocalInput(task.due_at) !== form.due_at ? { reminded_at: null } : {}),
    };
    const { error } = task
      ? await db.from("tasks").update(row).eq("id", task.id)
      : await db.from("tasks").insert({
          ...row, tenant_id: tenantId, status: "pending", created_by: user?.id ?? null,
          ticket_id: defaults?.ticket_id ?? null, lead_id: defaults?.lead_id ?? null,
        });
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success(task ? "Tarefa atualizada." : "Tarefa criada.");
    onOpenChange(false);
    onSaved?.();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>{task ? "Editar tarefa" : "Nova tarefa"}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div><Label>Título</Label><Input autoFocus value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Ex.: Ligar para confirmar o pedido" /></div>
          <div><Label>Descrição</Label><Textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Prazo</Label><Input type="datetime-local" value={form.due_at} onChange={(e) => setForm({ ...form, due_at: e.target.value })} /></div>
            <div>
              <Label>Prioridade</Label>
              <Select value={form.priority} onValueChange={(v) => setForm({ ...form, priority: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{Object.entries(PRIORITIES).map(([k, p]) => <SelectItem key={k} value={k}>{p.label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Label>Responsável</Label>
            <Select value={form.assigned_to || "none"} onValueChange={(v) => setForm({ ...form, assigned_to: v === "none" ? "" : v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Sem responsável</SelectItem>
                {agents.map((a) => <SelectItem key={a.id} value={a.id}>{a.full_name || "Sem nome"}{a.id === user?.id ? " (eu)" : ""}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {!defaults?.contact_id && (
            <div>
              <Label>Contato</Label>
              <Input value={contactSearch} onChange={(e) => setContactSearch(e.target.value)} placeholder="Buscar por nome ou telefone" className="mb-2" />
              <Select value={form.contact_id || "none"} onValueChange={(v) => setForm({ ...form, contact_id: v === "none" ? "" : v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sem contato</SelectItem>
                  {contacts.map((c) => <SelectItem key={c.id} value={c.id}>{c.name || c.phone}{c.name && c.phone ? ` · ${c.phone}` : ""}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={save} disabled={saving}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Salvar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
