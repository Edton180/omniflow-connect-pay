/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Aba "Modelos" dos disparos: modelos de mensagem com título, atalho, texto com variáveis, mídia,
 * onde podem ser usados (atendimento, campanhas, sequências, agendadas) e filas do atendimento.
 * Quem só usa vê a lista; quem cuida só dos próprios edita os seus.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FileText, Loader2, Paperclip, Pencil, Plus, Trash2, X } from "lucide-react";
import { db } from "@/lib/db";
import { useToast } from "@/hooks/use-toast";
import { loadTemplates, templateName, USE_LABEL, type MessageTemplate, type TemplateUse } from "@/lib/message-templates";

type Level = "full" | "own" | "use";
interface Draft { id?: string; title: string; shortcut: string; message: string; uses: TemplateUse[]; queue_ids: string[]; media_url: string | null; media_type: string | null }
const EMPTY: Draft = { title: "", shortcut: "", message: "", uses: [], queue_ids: [], media_url: null, media_type: null };
const mediaKind = (type: string) => (type.startsWith("image/") ? "image" : type.startsWith("video/") ? "video" : type.startsWith("audio/") ? "audio" : "document");

export function MessageTemplatesManager({ tenantId, userId, level }: { tenantId: string | null; userId?: string; level: Level }) {
  const { toast } = useToast();
  const [list, setList] = useState<MessageTemplate[]>([]);
  const [queues, setQueues] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [useFilter, setUseFilter] = useState<"all" | TemplateUse>("all");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const reload = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    setList(await loadTemplates(tenantId));
    setLoading(false);
  }, [tenantId]);

  useEffect(() => {
    reload();
    if (tenantId) db.from("queues").select("id, name").eq("tenant_id", tenantId).order("name").then(({ data }) => setQueues((data as { id: string; name: string }[]) || []));
  }, [reload, tenantId]);

  const canEdit = (t: MessageTemplate) => level === "full" || (level === "own" && t.created_by === userId);
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return list.filter((t) => (useFilter === "all" || !t.uses?.length || t.uses.includes(useFilter))
      && (!q || `${t.title ?? ""} ${t.shortcut} ${t.message}`.toLowerCase().includes(q)));
  }, [list, search, useFilter]);
  const queueName = (id: string) => queues.find((x) => x.id === id)?.name ?? "Fila";

  const upload = async (file: File) => {
    if (!tenantId) return;
    setUploading(true);
    const path = `templates/${tenantId}/${Date.now()}.${file.name.split(".").pop()}`;
    const { error } = await db.storage.from("ticket-media").upload(path, file, { upsert: true });
    setUploading(false);
    if (error) { toast({ title: "Não foi possível enviar o arquivo", description: error.message, variant: "destructive" }); return; }
    const { data: { publicUrl } } = db.storage.from("ticket-media").getPublicUrl(path);
    setDraft((d) => d && { ...d, media_url: publicUrl, media_type: mediaKind(file.type) });
  };

  const save = async () => {
    if (!draft || !tenantId) return;
    if (!draft.shortcut || !draft.message.trim()) { toast({ title: "Preencha o atalho e a mensagem", variant: "destructive" }); return; }
    setSaving(true);
    const row = { title: draft.title.trim() || null, shortcut: draft.shortcut, message: draft.message.trim(), uses: draft.uses,
      queue_ids: draft.queue_ids, media_url: draft.media_url, media_type: draft.media_url ? draft.media_type : null };
    const { error } = draft.id
      ? await db.from("quick_replies").update(row).eq("id", draft.id)
      : await db.from("quick_replies").insert({ ...row, tenant_id: tenantId });
    setSaving(false);
    if (error) {
      const dup = /duplicate|unique/i.test(error.message);
      toast({ title: dup ? "Já existe um modelo com esse atalho" : "Não foi possível salvar", description: dup ? undefined : error.message, variant: "destructive" });
      return;
    }
    toast({ title: draft.id ? "Modelo atualizado" : "Modelo criado" });
    setDraft(null);
    reload();
  };

  const remove = async (t: MessageTemplate) => {
    const { error } = await db.from("quick_replies").delete().eq("id", t.id);
    if (error) { toast({ title: "Não foi possível apagar", description: error.message, variant: "destructive" }); return; }
    toast({ title: "Modelo apagado" });
    reload();
  };

  const toggle = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
        <div>
          <CardTitle className="flex items-center gap-2"><FileText className="h-5 w-5" /> Modelos de mensagem</CardTitle>
          <CardDescription>
            Textos prontos com variáveis ({"{{nome}}"}, {"{{primeiro_nome}}"}) e mídia, para usar no atendimento, nas campanhas, sequências e mensagens agendadas.
            {level === "use" && " Você pode usar os modelos, mas não criar ou alterar."}
            {level === "own" && " Você cria e altera só os seus modelos."}
          </CardDescription>
        </div>
        {level !== "use" && <Button onClick={() => setDraft({ ...EMPTY })}><Plus className="h-4 w-4 mr-2" />Novo modelo</Button>}
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <Input placeholder="Buscar por título, atalho ou texto" value={search} onChange={(e) => setSearch(e.target.value)} className="max-w-xs" aria-label="Buscar modelo" />
          <Select value={useFilter} onValueChange={(v) => setUseFilter(v as typeof useFilter)}>
            <SelectTrigger className="w-[180px]" aria-label="Filtrar por uso"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os usos</SelectItem>
              {(Object.keys(USE_LABEL) as TemplateUse[]).map((u) => <SelectItem key={u} value={u}>{USE_LABEL[u]}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        {loading ? (
          <div className="py-8 text-center"><Loader2 className="h-5 w-5 animate-spin inline" /></div>
        ) : shown.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-8">Nenhum modelo encontrado.</p>
        ) : (
          <div className="grid gap-2 md:grid-cols-2">
            {shown.map((t) => (
              <div key={t.id} className="border rounded-lg p-3 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium truncate flex items-center gap-1.5">{templateName(t)}{t.media_url && <Paperclip className="h-3.5 w-3.5 text-muted-foreground" aria-label="Com mídia" />}</p>
                    <code className="text-xs bg-primary/10 px-1.5 py-0.5 rounded">/{t.shortcut}</code>
                  </div>
                  {canEdit(t) && (
                    <div className="flex">
                      <Button variant="ghost" size="icon" aria-label="Editar modelo" onClick={() => setDraft({ id: t.id, title: t.title ?? "", shortcut: t.shortcut, message: t.message,
                        uses: t.uses ?? [], queue_ids: t.queue_ids ?? [], media_url: t.media_url, media_type: t.media_type })}><Pencil className="h-4 w-4" /></Button>
                      <Button variant="ghost" size="icon" aria-label="Apagar modelo" onClick={() => remove(t)}><Trash2 className="h-4 w-4" /></Button>
                    </div>
                  )}
                </div>
                <p className="text-sm text-muted-foreground line-clamp-3 whitespace-pre-wrap">{t.message}</p>
                <div className="flex flex-wrap gap-1">
                  {t.uses?.length ? t.uses.map((u) => <Badge key={u} variant="secondary">{USE_LABEL[u]}</Badge>) : <Badge variant="outline">Todos os usos</Badge>}
                  {t.queue_ids?.map((q) => <Badge key={q} variant="outline">Fila: {queueName(q)}</Badge>)}
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>

      <Dialog open={!!draft} onOpenChange={(o) => !o && setDraft(null)}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{draft?.id ? "Editar modelo" : "Novo modelo"}</DialogTitle>
            <DialogDescription>Use {"{{nome}}"}, {"{{primeiro_nome}}"} ou colunas da planilha para personalizar.</DialogDescription>
          </DialogHeader>
          {draft && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div><Label htmlFor="tpl-title">Título</Label><Input id="tpl-title" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="Boas-vindas" /></div>
                <div><Label htmlFor="tpl-shortcut">Atalho</Label><Input id="tpl-shortcut" value={draft.shortcut} onChange={(e) => setDraft({ ...draft, shortcut: e.target.value.toLowerCase().replace(/\s/g, "") })} placeholder="boasvindas" /></div>
              </div>
              <div><Label htmlFor="tpl-message">Mensagem</Label><Textarea id="tpl-message" rows={5} value={draft.message} onChange={(e) => setDraft({ ...draft, message: e.target.value })} placeholder="Oi {{primeiro_nome}}, tudo bem?" /></div>
              <div>
                <Label>Mídia (opcional)</Label>
                <div className="flex items-center gap-2 mt-1">
                  {draft.media_url ? (
                    <>
                      <Badge variant="secondary" className="max-w-[260px] truncate"><Paperclip className="h-3 w-3 mr-1" />{draft.media_type}</Badge>
                      <Button type="button" variant="ghost" size="icon" aria-label="Tirar mídia" onClick={() => setDraft({ ...draft, media_url: null, media_type: null })}><X className="h-4 w-4" /></Button>
                    </>
                  ) : (
                    <Button type="button" variant="outline" size="sm" disabled={uploading} onClick={() => fileRef.current?.click()}>
                      {uploading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Paperclip className="h-4 w-4 mr-2" />}Anexar imagem, vídeo, áudio ou arquivo
                    </Button>
                  )}
                  <input ref={fileRef} type="file" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
                </div>
                <p className="text-xs text-muted-foreground mt-1">A mídia vai junto no atendimento e nas campanhas; sequências e agendadas usam só o texto.</p>
              </div>
              <div>
                <Label>Onde pode ser usado</Label>
                <div className="grid grid-cols-2 gap-2 mt-1">
                  {(Object.keys(USE_LABEL) as TemplateUse[]).map((u) => (
                    <label key={u} className="flex items-center gap-2 text-sm"><Checkbox checked={draft.uses.includes(u)} onCheckedChange={() => setDraft({ ...draft, uses: toggle(draft.uses, u) })} />{USE_LABEL[u]}</label>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground mt-1">Nenhum marcado: vale em todo lugar.</p>
              </div>
              {queues.length > 0 && (
                <div>
                  <Label>Filas do atendimento</Label>
                  <div className="grid grid-cols-2 gap-2 mt-1">
                    {queues.map((q) => (
                      <label key={q.id} className="flex items-center gap-2 text-sm"><Checkbox checked={draft.queue_ids.includes(q.id)} onCheckedChange={() => setDraft({ ...draft, queue_ids: toggle(draft.queue_ids, q.id) })} />{q.name}</label>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">Nenhuma marcada: aparece em todas as filas.</p>
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDraft(null)}>Cancelar</Button>
            <Button onClick={save} disabled={saving || uploading}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Salvar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
