import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Palette, Check, Calendar, Eye, Plus, Copy, Trash2, Edit2, Sparkles, AlertTriangle, Loader2 } from "lucide-react";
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

const THEME_PRESETS = [
  { name: "🌸 Primavera", primary: "#EC4899", secondary: "#F472B6", accent: "#10B981", gradient: "linear-gradient(135deg, #EC4899, #F472B6, #FBBF24)" },
  { name: "🎄 Natal", primary: "#DC2626", secondary: "#15803D", accent: "#FBBF24", gradient: "linear-gradient(135deg, #DC2626, #15803D)" },
  { name: "🎃 Halloween", primary: "#F97316", secondary: "#7C3AED", accent: "#000000", gradient: "linear-gradient(135deg, #F97316, #7C3AED)" },
  { name: "💙 Corporativo", primary: "#1E40AF", secondary: "#3B82F6", accent: "#06B6D4", gradient: "linear-gradient(135deg, #1E40AF, #3B82F6)" },
  { name: "🌊 Oceano", primary: "#0891B2", secondary: "#06B6D4", accent: "#5EEAD4", gradient: "linear-gradient(135deg, #0891B2, #06B6D4, #5EEAD4)" },
  { name: "🌅 Pôr do Sol", primary: "#EA580C", secondary: "#F97316", accent: "#FBBF24", gradient: "linear-gradient(135deg, #EA580C, #F97316, #FBBF24)" },
  { name: "💜 Cyberpunk", primary: "#A855F7", secondary: "#EC4899", accent: "#22D3EE", gradient: "linear-gradient(135deg, #A855F7, #EC4899, #22D3EE)" },
  { name: "🍂 Outono", primary: "#B45309", secondary: "#D97706", accent: "#92400E", gradient: "linear-gradient(135deg, #B45309, #D97706, #FBBF24)" },
  { name: "❄️ Inverno", primary: "#1E3A5F", secondary: "#60A5FA", accent: "#E0F2FE", gradient: "linear-gradient(135deg, #1E3A5F, #60A5FA, #E0F2FE)" },
  { name: "🎉 Carnaval", primary: "#F59E0B", secondary: "#10B981", accent: "#EF4444", gradient: "linear-gradient(135deg, #F59E0B, #10B981, #3B82F6, #EF4444)" },
  { name: "🖤 Dark Mode", primary: "#1F2937", secondary: "#374151", accent: "#6366F1", gradient: "linear-gradient(135deg, #1F2937, #374151)" },
  { name: "🌿 Natureza", primary: "#166534", secondary: "#22C55E", accent: "#84CC16", gradient: "linear-gradient(135deg, #166534, #22C55E, #84CC16)" },
];

export default function ThemeManagement() {
  const queryClient = useQueryClient();
  const [previewTheme, setPreviewTheme] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(defaultForm);
  const [confirmActivate, setConfirmActivate] = useState<Theme | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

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
      setConfirmDelete(null);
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
      toast.success("Tema ativado com sucesso!");
      setConfirmActivate(null);
      setTimeout(() => window.location.reload(), 800);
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
      setTimeout(() => window.location.reload(), 800);
    },
    onError: (e) => toast.error("Erro: " + (e as Error).message),
  });

  const openEdit = (theme: Theme) => {
    setEditingId(theme.id);
    setForm({
      name: theme.name, slug: theme.slug, description: theme.description || "",
      primary_color: theme.primary_color, secondary_color: theme.secondary_color,
      accent_color: theme.accent_color || "#10B981", background_gradient: theme.background_gradient || "",
      icon: theme.icon || "🎨", start_date: theme.start_date || "", end_date: theme.end_date || "",
    });
    setDialogOpen(true);
  };

  const openDuplicate = (theme: Theme) => {
    setEditingId(null);
    setForm({
      name: theme.name + " (Cópia)", slug: theme.slug + "-copy",
      description: theme.description || "", primary_color: theme.primary_color,
      secondary_color: theme.secondary_color, accent_color: theme.accent_color || "#10B981",
      background_gradient: theme.background_gradient || "", icon: theme.icon || "🎨",
      start_date: "", end_date: "",
    });
    setDialogOpen(true);
  };

  const openCreate = () => { setEditingId(null); setForm(defaultForm); setDialogOpen(true); };

  const applyPreset = (preset: typeof THEME_PRESETS[0]) => {
    setForm(prev => ({
      ...prev,
      name: prev.name || preset.name,
      primary_color: preset.primary,
      secondary_color: preset.secondary,
      accent_color: preset.accent,
      background_gradient: preset.gradient,
    }));
  };

  const activeTheme = themes?.find(t => t.is_active);

  // Check for seasonal themes that should be active now
  const now = new Date().toISOString().split('T')[0];
  const seasonalActive = themes?.filter(t => 
    t.start_date && t.end_date && t.start_date <= now && t.end_date >= now && !t.is_active
  );

  return (
    <AppLayout>
      <div className="container mx-auto p-4 md:p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl md:text-3xl font-bold flex items-center gap-2">
              <Palette className="h-7 w-7 text-primary" />
              Temas Globais
            </h1>
            <p className="text-muted-foreground mt-1 text-sm">Gerencie temas sazonais e especiais do sistema</p>
          </div>
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4 mr-2" /> Novo Tema
          </Button>
        </div>

        {/* Active Theme Banner */}
        {activeTheme && (
          <Card className="border-green-500/30 bg-green-500/5">
            <CardContent className="flex items-center gap-4 py-4">
              <div className="text-3xl">{activeTheme.icon || "🎨"}</div>
              <div className="flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-semibold">{activeTheme.name}</span>
                  <Badge className="bg-green-500 text-white"><Check className="h-3 w-3 mr-1" />Tema Ativo</Badge>
                </div>
                {activeTheme.description && <p className="text-sm text-muted-foreground mt-0.5">{activeTheme.description}</p>}
              </div>
              <div className="flex -space-x-1">
                <div className="w-6 h-6 rounded-full border-2 border-background" style={{ backgroundColor: activeTheme.primary_color }} />
                <div className="w-6 h-6 rounded-full border-2 border-background" style={{ backgroundColor: activeTheme.secondary_color }} />
                {activeTheme.accent_color && <div className="w-6 h-6 rounded-full border-2 border-background" style={{ backgroundColor: activeTheme.accent_color }} />}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Seasonal Alert */}
        {seasonalActive && seasonalActive.length > 0 && (
          <Card className="border-yellow-500/30 bg-yellow-500/5">
            <CardContent className="flex items-center gap-3 py-3">
              <AlertTriangle className="h-5 w-5 text-yellow-500 flex-shrink-0" />
              <p className="text-sm">
                {seasonalActive.length === 1 ? `O tema "${seasonalActive[0].name}" está no período sazonal mas não está ativo.` : `${seasonalActive.length} temas sazonais estão no período mas não estão ativos.`}
              </p>
            </CardContent>
          </Card>
        )}

        {/* Activation Confirmation Dialog */}
        <AlertDialog open={!!confirmActivate} onOpenChange={() => setConfirmActivate(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-primary" />
                Ativar Tema "{confirmActivate?.name}"?
              </AlertDialogTitle>
              <AlertDialogDescription>
                Isso alterará a aparência do sistema para <strong>todos os usuários</strong> de todas as empresas. 
                O tema atual será desativado automaticamente.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction onClick={() => confirmActivate && activateThemeMutation.mutate(confirmActivate.id)} disabled={activateThemeMutation.isPending}>
                {activateThemeMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
                Sim, ativar tema
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Delete Confirmation Dialog */}
        <AlertDialog open={!!confirmDelete} onOpenChange={() => setConfirmDelete(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Excluir tema?</AlertDialogTitle>
              <AlertDialogDescription>Esta ação não pode ser desfeita. O tema será removido permanentemente.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => confirmDelete && deleteMutation.mutate(confirmDelete)}>Excluir</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Theme Form Dialog */}
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{editingId ? "Editar Tema" : "Novo Tema"}</DialogTitle>
              <DialogDescription>Configure as cores, gradiente e período do tema.</DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              {/* Presets */}
              {!editingId && (
                <div className="space-y-2">
                  <Label className="text-xs text-muted-foreground">Modelos Pré-definidos</Label>
                  <div className="flex flex-wrap gap-1.5">
                    {THEME_PRESETS.map((p) => (
                      <button key={p.name} onClick={() => applyPreset(p)} className="px-2 py-1 text-xs border rounded-md hover:bg-muted transition-colors">{p.name}</button>
                    ))}
                  </div>
                </div>
              )}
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
                {saveMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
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
        ) : themes?.length === 0 ? (
          <Card className="py-16">
            <CardContent className="flex flex-col items-center gap-4">
              <Palette className="h-12 w-12 text-muted-foreground/50" />
              <div className="text-center">
                <h3 className="font-semibold text-lg">Nenhum tema criado</h3>
                <p className="text-muted-foreground text-sm mt-1">Crie temas personalizados para datas comemorativas e eventos.</p>
              </div>
              <Button onClick={openCreate}><Plus className="h-4 w-4 mr-2" />Criar Primeiro Tema</Button>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {themes?.map((theme) => {
              const isSeasonalNow = theme.start_date && theme.end_date && theme.start_date <= now && theme.end_date >= now;
              return (
                <Card key={theme.id} className={`overflow-hidden transition-all ${theme.is_active ? "ring-2 ring-green-500 shadow-lg" : ""}`}>
                  <CardHeader className="relative h-36 flex items-center justify-center text-5xl" style={{ background: theme.background_gradient || theme.primary_color }}>
                    {theme.icon}
                    {theme.is_active && (
                      <Badge className="absolute top-2 right-2 bg-green-500 text-white shadow"><Check className="h-3 w-3 mr-1" />ATIVO</Badge>
                    )}
                    {isSeasonalNow && !theme.is_active && (
                      <Badge className="absolute top-2 right-2 bg-yellow-500 text-black shadow"><Calendar className="h-3 w-3 mr-1" />Sazonal</Badge>
                    )}
                  </CardHeader>
                  <CardContent className="pt-4 space-y-3">
                    <div>
                      <CardTitle className="text-base">{theme.name}</CardTitle>
                      {theme.description && <CardDescription className="mt-1 text-xs">{theme.description}</CardDescription>}
                    </div>

                    {previewTheme === theme.slug && (
                      <div className="relative h-32 border rounded-lg overflow-hidden bg-muted/30">
                        <div className="absolute inset-0 z-0 overflow-hidden opacity-60">
                          <ThemeEffects themeSlug={theme.slug} contained />
                        </div>
                        <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
                          <Badge variant="outline" className="bg-background/80 text-xs">Preview dos Efeitos</Badge>
                        </div>
                      </div>
                    )}

                    <div className="flex gap-2">
                      <div className="w-7 h-7 rounded-full border-2 border-background shadow-sm" style={{ backgroundColor: theme.primary_color }} title="Primária" />
                      <div className="w-7 h-7 rounded-full border-2 border-background shadow-sm" style={{ backgroundColor: theme.secondary_color }} title="Secundária" />
                      {theme.accent_color && <div className="w-7 h-7 rounded-full border-2 border-background shadow-sm" style={{ backgroundColor: theme.accent_color }} title="Destaque" />}
                    </div>

                    {(theme.start_date || theme.end_date) && (
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <Calendar className="h-3.5 w-3.5" />
                        <span>
                          {theme.start_date && new Date(theme.start_date).toLocaleDateString("pt-BR")}
                          {theme.start_date && theme.end_date && " → "}
                          {theme.end_date && new Date(theme.end_date).toLocaleDateString("pt-BR")}
                        </span>
                      </div>
                    )}

                    <div className="flex gap-1.5 flex-wrap">
                      <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => setPreviewTheme(previewTheme === theme.slug ? null : theme.slug)}>
                        <Eye className="h-3.5 w-3.5 mr-1" />{previewTheme === theme.slug ? "Ocultar" : "Preview"}
                      </Button>
                      <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => openEdit(theme)}>
                        <Edit2 className="h-3.5 w-3.5 mr-1" />Editar
                      </Button>
                      <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => openDuplicate(theme)}>
                        <Copy className="h-3.5 w-3.5 mr-1" />Duplicar
                      </Button>
                      <Button variant="outline" size="sm" className="h-8 text-xs text-destructive" onClick={() => setConfirmDelete(theme.id)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>

                    <div>
                      {theme.is_active ? (
                        <Button variant="outline" className="w-full h-9 text-sm" onClick={() => deactivateThemeMutation.mutate(theme.id)} disabled={deactivateThemeMutation.isPending}>
                          {deactivateThemeMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
                          Desativar
                        </Button>
                      ) : (
                        <Button className="w-full h-9 text-sm" onClick={() => setConfirmActivate(theme)} disabled={activateThemeMutation.isPending}>
                          <Sparkles className="h-4 w-4 mr-1" /> Ativar Tema
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </AppLayout>
  );
}
