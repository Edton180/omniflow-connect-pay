import { useCallback, useEffect, useState } from "react";
import { format } from "date-fns";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { CheckCircle2, ExternalLink, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { db } from "@/lib/db";
import { SUGGESTION_CATEGORIES, SUGGESTION_STATUS } from "@/components/feedback/SuggestDialog";

type Suggestion = { id: string; category: string; message: string; page: string | null; status: string; reply: string | null; created_at: string; tenant_name: string | null; user_name: string | null };
type Incident = { id: string; module: string; severity: string; title: string; message: string | null; started_at: string; resolved_at: string | null };
const SEVERITY: Record<string, string> = { minor: "Lentidão", major: "Fora do ar", maintenance: "Manutenção" };

function SuggestionsTab() {
  const [filter, setFilter] = useState("todas");
  const [rows, setRows] = useState<Suggestion[] | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [edit, setEdit] = useState<Suggestion | null>(null);

  const load = useCallback(async (body: Record<string, unknown> = {}) => {
    const { data, error } = await db.functions.invoke("suggestions", { body: { action: "list", status: filter === "todas" ? undefined : filter, ...body } });
    if (error) return toast.error(error.message);
    setRows(data.suggestions);
    setCounts(data.counts || {});
  }, [filter]);
  useEffect(() => { load(); }, [load]);

  const save = async () => {
    if (!edit) return;
    const { error } = await db.functions.invoke("suggestions", { body: { action: "update", id: edit.id, status: edit.status, reply: edit.reply } });
    if (error) return toast.error(error.message);
    toast.success("Sugestão atualizada; a pessoa vê a resposta em Sugerir melhoria › Minhas sugestões.");
    setEdit(null);
    load();
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="text-base">Sugestões das empresas</CardTitle>
          <CardDescription>O que chega pelo botão Sugerir melhoria (menu da conta), com a empresa, a pessoa e a tela.</CardDescription>
        </div>
        <Select value={filter} onValueChange={setFilter}>
          <SelectTrigger className="w-48" aria-label="Filtrar por situação"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="todas">Todas</SelectItem>
            {Object.entries(SUGGESTION_STATUS).map(([k, l]) => <SelectItem key={k} value={k}>{l} ({counts[k] ?? 0})</SelectItem>)}
          </SelectContent>
        </Select>
      </CardHeader>
      <CardContent className="space-y-2">
        {!rows ? <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /> : rows.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma sugestão.</p> : rows.map((s) => (
          <button key={s.id} type="button" onClick={() => setEdit({ ...s })} className="block w-full rounded-md border p-3 text-left text-sm hover:bg-muted/50">
            <div className="mb-1 flex flex-wrap items-center gap-2">
              <Badge variant={s.status === "nova" ? "default" : "outline"}>{SUGGESTION_STATUS[s.status] || s.status}</Badge>
              <Badge variant="secondary">{SUGGESTION_CATEGORIES[s.category] || s.category}</Badge>
              <span className="text-xs text-muted-foreground">{s.tenant_name || "Sem empresa"} · {s.user_name || "—"} · {format(new Date(s.created_at), "dd/MM/yyyy HH:mm")}{s.page ? ` · ${s.page}` : ""}</span>
            </div>
            <p className="line-clamp-2 whitespace-pre-wrap">{s.message}</p>
            {s.reply && <p className="mt-1 text-xs text-muted-foreground">Resposta: {s.reply}</p>}
          </button>
        ))}
      </CardContent>
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Sugestão de {edit?.user_name || "—"} ({edit?.tenant_name || "sem empresa"})</DialogTitle></DialogHeader>
          {edit && (
            <div className="space-y-3">
              <p className="whitespace-pre-wrap rounded bg-muted p-3 text-sm">{edit.message}</p>
              {edit.page && <a className="inline-flex items-center gap-1 text-xs text-primary underline" href={edit.page} target="_blank" rel="noreferrer">Tela: {edit.page}<ExternalLink className="h-3 w-3" /></a>}
              <div className="space-y-1">
                <Label>Situação</Label>
                <Select value={edit.status} onValueChange={(v) => setEdit({ ...edit, status: v })}>
                  <SelectTrigger aria-label="Situação"><SelectValue /></SelectTrigger>
                  <SelectContent>{Object.entries(SUGGESTION_STATUS).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="sug-reply">Resposta para a pessoa (opcional)</Label>
                <Textarea id="sug-reply" rows={3} value={edit.reply || ""} onChange={(e) => setEdit({ ...edit, reply: e.target.value })} />
              </div>
            </div>
          )}
          <DialogFooter><Button variant="outline" onClick={() => setEdit(null)}>Cancelar</Button><Button onClick={save}>Salvar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function StatusTab() {
  const [modules, setModules] = useState<Record<string, string>>({});
  const [rows, setRows] = useState<Incident[] | null>(null);
  const [form, setForm] = useState<{ id?: string; module: string; severity: string; title: string; message: string } | null>(null);

  const call = useCallback(async (body: Record<string, unknown>) => {
    const { data, error } = await db.functions.invoke("status-incidents", { body });
    if (error) { toast.error(error.message); return false; }
    setModules(data.modules); setRows(data.incidents);
    return true;
  }, []);
  useEffect(() => { call({ action: "list" }); }, [call]);

  const save = async () => { if (form && await call({ action: "save", ...form })) { setForm(null); toast.success("Aviso publicado na página de status"); } };

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="text-base">Página pública de status</CardTitle>
          <CardDescription>
            Os clientes acompanham em <a href="/status" target="_blank" rel="noreferrer" className="text-primary underline">/status</a>. O banco, as rotinas agendadas e a fila de envios são conferidos sozinhos; publique aqui os avisos de instabilidade e manutenção.
          </CardDescription>
        </div>
        <Button size="sm" onClick={() => setForm({ module: "whatsapp", severity: "minor", title: "", message: "" })}><Plus className="mr-1 h-4 w-4" />Novo aviso</Button>
      </CardHeader>
      <CardContent className="space-y-2">
        {!rows ? <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /> : rows.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum aviso publicado.</p> : rows.map((i) => (
          <div key={i.id} className="flex flex-wrap items-center gap-3 rounded-md border p-3 text-sm">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{i.title}</span>
                <Badge variant={i.resolved_at ? "outline" : i.severity === "major" ? "destructive" : "secondary"}>{i.resolved_at ? "Resolvido" : SEVERITY[i.severity]}</Badge>
                <span className="text-xs text-muted-foreground">{modules[i.module]} · {format(new Date(i.started_at), "dd/MM HH:mm")}{i.resolved_at ? ` até ${format(new Date(i.resolved_at), "dd/MM HH:mm")}` : ""}</span>
              </div>
              {i.message && <p className="text-xs text-muted-foreground">{i.message}</p>}
            </div>
            {!i.resolved_at && <Button size="sm" variant="outline" onClick={() => call({ action: "resolve", id: i.id })}><CheckCircle2 className="mr-1 h-4 w-4" />Resolvido</Button>}
            {!i.resolved_at && <Button size="sm" variant="ghost" onClick={() => setForm({ id: i.id, module: i.module, severity: i.severity, title: i.title, message: i.message || "" })}>Editar</Button>}
            <Button size="sm" variant="ghost" className="text-destructive" aria-label={`Excluir ${i.title}`} onClick={() => confirm("Excluir o aviso?") && call({ action: "remove", id: i.id })}><Trash2 className="h-4 w-4" /></Button>
          </div>
        ))}
      </CardContent>
      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{form?.id ? "Editar aviso" : "Novo aviso"}</DialogTitle></DialogHeader>
          {form && (
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1"><Label>Módulo</Label>
                  <Select value={form.module} onValueChange={(v) => setForm({ ...form, module: v })}>
                    <SelectTrigger aria-label="Módulo"><SelectValue /></SelectTrigger>
                    <SelectContent>{Object.entries(modules).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
                  </Select></div>
                <div className="space-y-1"><Label>Gravidade</Label>
                  <Select value={form.severity} onValueChange={(v) => setForm({ ...form, severity: v })}>
                    <SelectTrigger aria-label="Gravidade"><SelectValue /></SelectTrigger>
                    <SelectContent>{Object.entries(SEVERITY).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
                  </Select></div>
              </div>
              <div className="space-y-1"><Label htmlFor="inc-title">Título</Label><Input id="inc-title" maxLength={120} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Ex.: Mensagens do WhatsApp com atraso" /></div>
              <div className="space-y-1"><Label htmlFor="inc-msg">Detalhes (opcional)</Label><Textarea id="inc-msg" rows={3} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} /></div>
            </div>
          )}
          <DialogFooter><Button variant="outline" onClick={() => setForm(null)}>Cancelar</Button><Button onClick={save} disabled={!form?.title.trim()}>Publicar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

/** Super admin: sugestões de melhoria das empresas e avisos da página pública de status. */
export default function SuggestionsAdmin() {
  return (
    <AppLayout>
      <div className="mx-auto max-w-5xl space-y-4 p-4 md:p-6">
        <div>
          <h1 className="text-2xl font-bold">Sugestões e status</h1>
          <p className="text-sm text-muted-foreground">Ideias que as empresas mandam e a página pública de status do sistema.</p>
        </div>
        <Tabs defaultValue="sugestoes">
          <TabsList><TabsTrigger value="sugestoes">Sugestões</TabsTrigger><TabsTrigger value="status">Página de status</TabsTrigger></TabsList>
          <TabsContent value="sugestoes"><SuggestionsTab /></TabsContent>
          <TabsContent value="status"><StatusTab /></TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
}
