import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Palette, Check, Calendar, Eye, Plus, Copy, Trash2, Edit2 } from "lucide-react";
import { toast } from "sonner";
import { useState } from "react";
import { ThemeEffects } from "@/components/theme/ThemeEffects";

interface Theme {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  primary_color: string;
  secondary_color: string;
  accent_color: string | null;
  background_gradient: string | null;
  icon: string | null;
  is_active: boolean;
  start_date: string | null;
  end_date: string | null;
}

const defaultForm = {
  name: "",
  slug: "",
  description: "",
  primary_color: "#8B5CF6",
  secondary_color: "#3B82F6",
  accent_color: "#10B981",
  background_gradient: "linear-gradient(135deg, #8B5CF6, #3B82F6)",
  icon: "🎨",
  start_date: "",
  end_date: "",
};

export default function ThemeManagement() {
  const queryClient = useQueryClient();
  const [previewTheme, setPreviewTheme] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(defaultForm);

  const { data: themes, isLoading } = useQuery({
    queryKey: ["global-themes"],
    queryFn: async () => {
      const { data, error } = await supabase.from("global_themes").select("*").order("name");
      if (error) throw error;
      return data as Theme[];
    },
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        name: form.name,
        slug: form.slug || form.name.toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, ""),
        description: form.description || null,
        primary_color: form.primary_color,
        secondary_color: form.secondary_color,
        accent_color: form.accent_color || null,
        background_gradient: form.background_gradient || null,
        icon: form.icon || null,
        start_date: form.start_date || null,
        end_date: form.end_date || null,
      };
      if (editingId) {
        const { error } = await supabase.from("global_themes").update(payload).eq("id", editingId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("global_themes").insert(payload);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["global-themes"] });
      toast.success(editingId ? "Tema atualizado!" : "Tema criado!");
      setDialogOpen(false);
      setEditingId(null);
      setForm(defaultForm);
    },
    onError: (e) => toast.error("Erro: " + (e as Error).message),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("global_themes").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["global-themes"] });
      toast.success("Tema excluído!");
    },
    onError: (e) => toast.error("Erro: " + (e as Error).message),
  });

  const activateThemeMutation = useMutation({
    mutationFn: async (themeId: string) => {
      await supabase.from("global_themes").update({ is_active: false }).neq("id", "00000000-0000-0000-0000-000000000000");
      const { error } = await supabase.from("global_themes").update({ is_active: true }).eq("id", themeId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["global-themes"] });
      queryClient.invalidateQueries({ queryKey: ["active-theme"] });
      toast.success("Tema ativado!");
      setTimeout(() => window.location.reload(), 500);
    },
    onError: (e) => toast.error("Erro: " + (e as Error).message),
  });

  const deactivateThemeMutation = useMutation({
    mutationFn: async (themeId: string) => {
      const { error } = await supabase.from("global_themes").update({ is_active: false }).eq("id", themeId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["global-themes"] });
      queryClient.invalidateQueries({ queryKey: ["active-theme"] });
      toast.success("Tema desativado!");
      setTimeout(() => window.location.reload(), 500);
    },
    onError: (e) => toast.error("Erro: " + (e as Error).message),
  });

  const openEdit = (theme: Theme) => {
    setEditingId(theme.id);
    setForm({
      name: theme.name,
      slug: theme.slug,
      description: theme.description || "",
      primary_color: theme.primary_color,
      secondary_color: theme.secondary_color,
      accent_color: theme.accent_color || "#10B981",
      background_gradient: theme.background_gradient || "",
      icon: theme.icon || "🎨",
      start_date: theme.start_date || "",
      end_date: theme.end_date || "",
    });
    setDialogOpen(true);
  };

  const openDuplicate = (theme: Theme) => {
    setEditingId(null);
    setForm({
      name: theme.name + " (Cópia)",
      slug: theme.slug + "-copy",
      description: theme.description || "",
      primary_color: theme.primary_color,
      secondary_color: theme.secondary_color,
      accent_color: theme.accent_color || "#10B981",
      background_gradient: theme.background_gradient || "",
      icon: theme.icon || "🎨",
      start_date: "",
      end_date: "",
    });
    setDialogOpen(true);
  };

  const openCreate = () => {
    setEditingId(null);
    setForm(defaultForm);
    setDialogOpen(true);
  };

  return (
    <AppLayout>
      <div className="container mx-auto p-6 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold flex items-center gap-2">
              <Palette className="h-8 w-8 text-primary" />
              Temas Globais
            </h1>
            <p className="text-muted-foreground mt-1">Gerencie temas sazonais e especiais do sistema</p>
          </div>
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4 mr-2" />
            Novo Tema
          </Button>
        </div>

        {/* Theme Form Dialog */}
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>{editingId ? "Editar Tema" : "Novo Tema"}</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div><Label>Nome</Label><Input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></div>
                <div><Label>Slug</Label><Input value={form.slug} onChange={e => setForm({ ...form, slug: e.target.value })} placeholder="auto-gerado" /></div>
              </div>
              <div><Label>Descrição</Label><Textarea value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} rows={2} /></div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <Label>Primária</Label>
                  <div className="flex gap-1"><Input type="color" value={form.primary_color} onChange={e => setForm({ ...form, primary_color: e.target.value })} className="w-12 h-10 p-1" /><Input value={form.primary_color} onChange={e => setForm({ ...form, primary_color: e.target.value })} className="text-xs" /></div>
                </div>
                <div>
                  <Label>Secundária</Label>
                  <div className="flex gap-1"><Input type="color" value={form.secondary_color} onChange={e => setForm({ ...form, secondary_color: e.target.value })} className="w-12 h-10 p-1" /><Input value={form.secondary_color} onChange={e => setForm({ ...form, secondary_color: e.target.value })} className="text-xs" /></div>
                </div>
                <div>
                  <Label>Destaque</Label>
                  <div className="flex gap-1"><Input type="color" value={form.accent_color} onChange={e => setForm({ ...form, accent_color: e.target.value })} className="w-12 h-10 p-1" /><Input value={form.accent_color} onChange={e => setForm({ ...form, accent_color: e.target.value })} className="text-xs" /></div>
                </div>
              </div>
              <div><Label>Gradiente de Fundo (CSS)</Label><Input value={form.background_gradient} onChange={e => setForm({ ...form, background_gradient: e.target.value })} placeholder="linear-gradient(135deg, #8B5CF6, #3B82F6)" /></div>
              <div className="grid grid-cols-3 gap-3">
                <div><Label>Ícone/Emoji</Label><Input value={form.icon} onChange={e => setForm({ ...form, icon: e.target.value })} /></div>
                <div><Label>Data Início</Label><Input type="date" value={form.start_date} onChange={e => setForm({ ...form, start_date: e.target.value })} /></div>
                <div><Label>Data Fim</Label><Input type="date" value={form.end_date} onChange={e => setForm({ ...form, end_date: e.target.value })} /></div>
              </div>
              {/* Preview swatch */}
              <div className="flex items-center gap-3 p-3 border rounded-lg">
                <div className="text-3xl">{form.icon}</div>
                <div className="h-12 flex-1 rounded-lg" style={{ background: form.background_gradient || form.primary_color }} />
                <div className="flex -space-x-1">
                  <div className="w-6 h-6 rounded-full border-2 border-background" style={{ backgroundColor: form.primary_color }} />
                  <div className="w-6 h-6 rounded-full border-2 border-background" style={{ backgroundColor: form.secondary_color }} />
                  <div className="w-6 h-6 rounded-full border-2 border-background" style={{ backgroundColor: form.accent_color }} />
                </div>
              </div>
              <Button onClick={() => saveMutation.mutate()} disabled={!form.name || saveMutation.isPending} className="w-full">
                {saveMutation.isPending ? "Salvando..." : editingId ? "Atualizar" : "Criar Tema"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((i) => (
              <Card key={i} className="animate-pulse">
                <CardHeader className="h-40 bg-muted" />
                <CardContent className="space-y-2 pt-4"><div className="h-4 bg-muted rounded w-3/4" /></CardContent>
              </Card>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {themes?.map((theme) => (
              <Card key={theme.id} className={`overflow-hidden transition-all ${theme.is_active ? "ring-2 ring-primary" : ""}`}>
                <CardHeader className="relative h-40 flex items-center justify-center text-6xl" style={{ background: theme.background_gradient || theme.primary_color }}>
                  {theme.icon}
                  {theme.is_active && (
                    <Badge className="absolute top-2 right-2 bg-green-500"><Check className="h-3 w-3 mr-1" />Ativo</Badge>
                  )}
                </CardHeader>
                <CardContent className="pt-4 space-y-4">
                  <div>
                    <CardTitle className="flex items-center justify-between">{theme.name}</CardTitle>
                    {theme.description && <CardDescription className="mt-1">{theme.description}</CardDescription>}
                  </div>

                  {previewTheme === theme.slug && (
                    <div className="relative h-40 border rounded-lg overflow-hidden bg-muted/30 mb-4">
                      <div className="absolute inset-0 z-0 overflow-hidden opacity-60">
                        <ThemeEffects themeSlug={theme.slug} contained />
                      </div>
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
                        <Badge variant="outline" className="bg-background/80">Preview dos Efeitos</Badge>
                      </div>
                    </div>
                  )}

                  <div className="flex gap-2 flex-wrap">
                    <div className="w-8 h-8 rounded-full border-2 border-background shadow-sm" style={{ backgroundColor: theme.primary_color }} title="Primária" />
                    <div className="w-8 h-8 rounded-full border-2 border-background shadow-sm" style={{ backgroundColor: theme.secondary_color }} title="Secundária" />
                    {theme.accent_color && <div className="w-8 h-8 rounded-full border-2 border-background shadow-sm" style={{ backgroundColor: theme.accent_color }} title="Destaque" />}
                  </div>

                  {(theme.start_date || theme.end_date) && (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Calendar className="h-4 w-4" />
                      <span>
                        {theme.start_date && new Date(theme.start_date).toLocaleDateString("pt-BR")}
                        {theme.start_date && theme.end_date && " - "}
                        {theme.end_date && new Date(theme.end_date).toLocaleDateString("pt-BR")}
                      </span>
                    </div>
                  )}

                  <div className="flex gap-2 flex-wrap">
                    <Button variant="outline" size="sm" onClick={() => setPreviewTheme(previewTheme === theme.slug ? null : theme.slug)}>
                      <Eye className="h-4 w-4 mr-1" />{previewTheme === theme.slug ? "Ocultar" : "Preview"}
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => openEdit(theme)}>
                      <Edit2 className="h-4 w-4 mr-1" />Editar
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => openDuplicate(theme)}>
                      <Copy className="h-4 w-4 mr-1" />Duplicar
                    </Button>
                    <Button variant="outline" size="sm" className="text-destructive" onClick={() => { if (confirm("Excluir tema?")) deleteMutation.mutate(theme.id); }}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>

                  <div>
                    {theme.is_active ? (
                      <Button variant="outline" className="w-full" onClick={() => deactivateThemeMutation.mutate(theme.id)} disabled={deactivateThemeMutation.isPending}>Desativar</Button>
                    ) : (
                      <Button className="w-full" onClick={() => activateThemeMutation.mutate(theme.id)} disabled={activateThemeMutation.isPending}>Ativar Tema</Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </AppLayout>
  );
}
