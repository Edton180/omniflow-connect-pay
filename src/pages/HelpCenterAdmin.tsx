/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Central de ajuda da empresa: artigos (perguntas frequentes, tutoriais) publicados
 * em /ajuda/{empresa} para os clientes. Os atendentes também consultam por aqui.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { renderMarkdown, slugify } from "@/lib/markdown";
import { toast } from "sonner";
import { BookOpen, Copy, ExternalLink, Eye, Loader2, Pencil, Plus, Trash2 } from "lucide-react";

type Article = { id: string; tenant_id: string; title: string; slug: string; category: string | null; summary: string | null; body: string | null; is_published: boolean; views: number | null; position: number | null; updated_at: string };
const EMPTY = { title: "", slug: "", category: "", summary: "", body: "", is_published: true, position: 0 };

export default function HelpCenterAdmin() {
  const { effectiveTenantId } = useAuth();
  const [tenant, setTenant] = useState<{ slug: string; help_center_enabled: boolean; help_center_title: string | null } | null>(null);
  const [title, setTitle] = useState("");
  const [articles, setArticles] = useState<Article[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<Article | null>(null);
  const [form, setForm] = useState<typeof EMPTY | null>(null);
  const [slugTouched, setSlugTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState<Article | null>(null);

  const load = useCallback(async () => {
    if (!effectiveTenantId) { setLoading(false); return; }
    setLoading(true);
    const [{ data: t, error: tenantError }, { data: a, error }] = await Promise.all([
      db.from("tenants").select("slug, help_center_enabled, help_center_title").eq("id", effectiveTenantId).maybeSingle(),
      db.from("help_articles").select("*").eq("tenant_id", effectiveTenantId).order("category").order("position").order("title"),
    ]);
    if (tenantError || error) toast.error(`Não foi possível carregar a central de ajuda: ${(tenantError || error)!.message}`);
    setTenant(t as any);
    setTitle((t as any)?.help_center_title || "");
    setArticles((a as Article[]) || []);
    setLoading(false);
  }, [effectiveTenantId]);
  useEffect(() => { load(); }, [load]);

  const publicUrl = tenant ? `${window.location.origin}/ajuda/${tenant.slug}` : "";
  const categories = useMemo(() => Array.from(new Set(articles.map((a) => a.category).filter(Boolean))) as string[], [articles]);
  const visible = articles.filter((a) => !q.trim() || [a.title, a.summary, a.category].some((v) => v?.toLowerCase().includes(q.trim().toLowerCase())));

  const saveSettings = async (patch: Record<string, unknown>) => {
    const { error } = await db.from("tenants").update(patch).eq("id", effectiveTenantId!);
    if (error) { toast.error(error.message); return; }
    toast.success("Central de ajuda atualizada.");
    load();
  };

  const openForm = (a?: Article) => {
    setEditing(a || null);
    setSlugTouched(!!a);
    setForm(a ? { title: a.title, slug: a.slug, category: a.category || "", summary: a.summary || "", body: a.body || "", is_published: a.is_published, position: a.position || 0 } : { ...EMPTY, position: articles.length });
  };

  const save = async () => {
    if (!form) return;
    const slug = slugify(form.slug || form.title);
    if (!form.title.trim() || !slug) { toast.error("Escreva o título do artigo."); return; }
    if (articles.some((a) => a.slug === slug && a.id !== editing?.id)) { toast.error("Já existe um artigo com este endereço. Mude o título ou o endereço."); return; }
    setSaving(true);
    const row = { title: form.title.trim(), slug, category: form.category.trim() || null, summary: form.summary.trim() || null, body: form.body, is_published: form.is_published, position: Number(form.position) || 0 };
    const { error } = editing
      ? await db.from("help_articles").update(row).eq("id", editing.id)
      : await db.from("help_articles").insert({ ...row, tenant_id: effectiveTenantId, views: 0 });
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success(editing ? "Artigo atualizado." : "Artigo criado.");
    setForm(null);
    load();
  };

  const remove = async () => {
    if (!removing) return;
    const { error } = await db.from("help_articles").delete().eq("id", removing.id);
    setRemoving(null);
    if (error) toast.error(error.message); else { toast.success("Artigo excluído."); load(); }
  };

  return (
    <AppLayout>
      <div className="p-4 md:p-8 space-y-6 max-w-5xl mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2"><BookOpen className="h-6 w-6" />Central de ajuda</h1>
            <p className="text-muted-foreground text-sm">Perguntas frequentes e tutoriais para os clientes e para a equipe.</p>
          </div>
          <Button disabled={!effectiveTenantId} onClick={() => openForm()}><Plus className="h-4 w-4 mr-2" />Novo artigo</Button>
        </div>

        {!effectiveTenantId && (
          <Card><CardContent className="p-6 text-sm text-muted-foreground">Escolha uma empresa no topo da tela (Minha empresa) para montar a central de ajuda dela.</CardContent></Card>
        )}

        <Card>
          <CardHeader><CardTitle className="text-base">Página pública</CardTitle><CardDescription>Quando ativa, qualquer pessoa com o link vê os artigos publicados.</CardDescription></CardHeader>
          <CardContent className="space-y-4">
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={!!tenant?.help_center_enabled} disabled={!tenant} onCheckedChange={(v) => saveSettings({ help_center_enabled: v })} />
              Central de ajuda pública ativa
            </label>
            <div className="flex flex-wrap gap-2 items-end">
              <div className="flex-1 min-w-[240px]"><Label>Título da página</Label><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Central de ajuda" /></div>
              <Button variant="outline" disabled={title === (tenant?.help_center_title || "")} onClick={() => saveSettings({ help_center_title: title.trim() || null })}>Salvar título</Button>
            </div>
            {tenant && (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <code className="rounded bg-muted px-2 py-1 break-all">{publicUrl}</code>
                <Button size="sm" variant="ghost" onClick={() => { navigator.clipboard?.writeText(publicUrl); toast.success("Link copiado."); }}><Copy className="h-4 w-4 mr-1" />Copiar</Button>
                <Button size="sm" variant="ghost" asChild><a href={publicUrl} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4 mr-1" />Abrir</a></Button>
                {!tenant.help_center_enabled && <Badge variant="outline">desativada</Badge>}
              </div>
            )}
          </CardContent>
        </Card>

        <div className="flex items-center gap-3">
          <Input className="max-w-sm" placeholder="Buscar artigo" value={q} onChange={(e) => setQ(e.target.value)} />
          <span className="text-sm text-muted-foreground">{articles.length} artigo(s), {articles.filter((a) => a.is_published).length} publicado(s)</span>
        </div>

        {loading ? <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin" /></div> : visible.length === 0 ? (
          <Card><CardContent className="py-12 text-center text-muted-foreground">Nenhum artigo ainda. Comece pelas dúvidas que os clientes mais perguntam.</CardContent></Card>
        ) : (
          <Card>
            <CardContent className="divide-y p-0">
              {visible.map((a) => (
                <div key={a.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="flex-1 min-w-0">
                    <p className="font-medium truncate">{a.title}</p>
                    <div className="flex flex-wrap gap-2 text-xs text-muted-foreground mt-0.5">
                      {a.category && <Badge variant="secondary">{a.category}</Badge>}
                      {!a.is_published && <Badge variant="outline">rascunho</Badge>}
                      <span className="flex items-center gap-1"><Eye className="h-3 w-3" />{a.views || 0}</span>
                      <span>/{a.slug}</span>
                    </div>
                  </div>
                  {a.is_published && tenant?.help_center_enabled && <Button size="icon" variant="ghost" asChild><a href={`${publicUrl}/${a.slug}`} target="_blank" rel="noreferrer" aria-label="Abrir"><ExternalLink className="h-4 w-4" /></a></Button>}
                  <Button size="icon" variant="ghost" onClick={() => openForm(a)} aria-label="Editar"><Pencil className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" onClick={() => setRemoving(a)} aria-label="Excluir"><Trash2 className="h-4 w-4" /></Button>
                </div>
              ))}
            </CardContent>
          </Card>
        )}
      </div>

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editing ? "Editar artigo" : "Novo artigo"}</DialogTitle></DialogHeader>
          {form && (
            <div className="space-y-3">
              <div><Label>Título</Label><Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value, slug: slugTouched ? form.slug : slugify(e.target.value) })} placeholder="Como acompanhar meu pedido?" /></div>
              <div className="grid gap-3 md:grid-cols-3">
                <div className="md:col-span-2"><Label>Endereço</Label><Input value={form.slug} onChange={(e) => { setSlugTouched(true); setForm({ ...form, slug: slugify(e.target.value) }); }} /></div>
                <div><Label>Ordem</Label><Input type="number" value={form.position} onChange={(e) => setForm({ ...form, position: Number(e.target.value) })} /></div>
              </div>
              <div>
                <Label>Categoria</Label>
                <Input list="help-categories" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="Pedidos, Pagamentos, Conta..." />
                <datalist id="help-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
              </div>
              <div><Label>Resumo</Label><Input value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} placeholder="Uma frase que aparece na lista" /></div>
              <Tabs defaultValue="edit">
                <TabsList><TabsTrigger value="edit">Texto</TabsTrigger><TabsTrigger value="preview">Visualizar</TabsTrigger></TabsList>
                <TabsContent value="edit">
                  <Textarea rows={14} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} className="font-mono text-sm" />
                  <p className="text-xs text-muted-foreground mt-1">Formatação: # Título, **negrito**, *itálico*, - lista, 1. lista numerada, [link](https://...), ![imagem](https://...), &gt; destaque.</p>
                </TabsContent>
                <TabsContent value="preview">
                  <div className="rounded border p-4 min-h-[200px]" dangerouslySetInnerHTML={{ __html: renderMarkdown(form.body) }} />
                </TabsContent>
              </Tabs>
              <label className="flex items-center gap-2 text-sm"><Switch checked={form.is_published} onCheckedChange={(v) => setForm({ ...form, is_published: v })} />Publicado</label>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setForm(null)}>Cancelar</Button>
            <Button onClick={save} disabled={saving}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Salvar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Excluir o artigo?</AlertDialogTitle><AlertDialogDescription>"{removing?.title}" sai da central de ajuda. Para esconder sem apagar, desmarque "Publicado".</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Cancelar</AlertDialogCancel><AlertDialogAction onClick={remove}>Excluir</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppLayout>
  );
}
