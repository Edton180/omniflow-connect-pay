import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Palette, Check, Calendar, Eye, Plus, Copy, Trash2, Edit2, Sparkles, AlertTriangle, Loader2, Sun, Moon, Zap, ZapOff } from "lucide-react";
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
  css_overrides: Record<string, any> | null;
}

interface ThemeForm {
  name: string;
  slug: string;
  description: string;
  primary_color: string;
  secondary_color: string;
  accent_color: string;
  background_gradient: string;
  icon: string;
  start_date: string;
  end_date: string;
  dark_primary_color: string;
  dark_secondary_color: string;
  dark_accent_color: string;
  dark_background_gradient: string;
  effects_enabled: boolean;
  preferred_mode: string;
}

const defaultForm: ThemeForm = {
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
  dark_primary_color: "#A78BFA",
  dark_secondary_color: "#60A5FA",
  dark_accent_color: "#34D399",
  dark_background_gradient: "linear-gradient(135deg, #5B21B6, #1E40AF)",
  effects_enabled: true,
  preferred_mode: "auto",
};

const THEME_PRESETS = [
  { name: "🌸 Primavera", primary: "#EC4899", secondary: "#F472B6", accent: "#10B981", gradient: "linear-gradient(135deg, #EC4899, #F472B6, #FBBF24)", darkPrimary: "#F472B6", darkSecondary: "#FB7185", darkAccent: "#34D399", darkGradient: "linear-gradient(135deg, #831843, #9F1239)" },
  { name: "🎄 Natal", primary: "#DC2626", secondary: "#15803D", accent: "#FBBF24", gradient: "linear-gradient(135deg, #DC2626, #15803D)", darkPrimary: "#EF4444", darkSecondary: "#22C55E", darkAccent: "#FDE047", darkGradient: "linear-gradient(135deg, #7F1D1D, #14532D)" },
  { name: "🎃 Halloween", primary: "#F97316", secondary: "#7C3AED", accent: "#000000", gradient: "linear-gradient(135deg, #F97316, #7C3AED)", darkPrimary: "#FB923C", darkSecondary: "#8B5CF6", darkAccent: "#374151", darkGradient: "linear-gradient(135deg, #7C2D12, #4C1D95)" },
  { name: "💙 Corporativo", primary: "#1E40AF", secondary: "#3B82F6", accent: "#06B6D4", gradient: "linear-gradient(135deg, #1E40AF, #3B82F6)", darkPrimary: "#3B82F6", darkSecondary: "#60A5FA", darkAccent: "#22D3EE", darkGradient: "linear-gradient(135deg, #1E3A5F, #1E40AF)" },
  { name: "🌊 Oceano", primary: "#0891B2", secondary: "#06B6D4", accent: "#5EEAD4", gradient: "linear-gradient(135deg, #0891B2, #06B6D4, #5EEAD4)", darkPrimary: "#22D3EE", darkSecondary: "#2DD4BF", darkAccent: "#99F6E4", darkGradient: "linear-gradient(135deg, #164E63, #0E7490)" },
  { name: "🌅 Pôr do Sol", primary: "#EA580C", secondary: "#F97316", accent: "#FBBF24", gradient: "linear-gradient(135deg, #EA580C, #F97316, #FBBF24)", darkPrimary: "#FB923C", darkSecondary: "#FBBF24", darkAccent: "#FDE68A", darkGradient: "linear-gradient(135deg, #7C2D12, #92400E)" },
  { name: "💜 Cyberpunk", primary: "#A855F7", secondary: "#EC4899", accent: "#22D3EE", gradient: "linear-gradient(135deg, #A855F7, #EC4899, #22D3EE)", darkPrimary: "#C084FC", darkSecondary: "#F472B6", darkAccent: "#67E8F9", darkGradient: "linear-gradient(135deg, #581C87, #831843)" },
  { name: "🍂 Outono", primary: "#B45309", secondary: "#D97706", accent: "#92400E", gradient: "linear-gradient(135deg, #B45309, #D97706, #FBBF24)", darkPrimary: "#F59E0B", darkSecondary: "#FBBF24", darkAccent: "#D97706", darkGradient: "linear-gradient(135deg, #78350F, #92400E)" },
  { name: "❄️ Inverno", primary: "#1E3A5F", secondary: "#60A5FA", accent: "#E0F2FE", gradient: "linear-gradient(135deg, #1E3A5F, #60A5FA, #E0F2FE)", darkPrimary: "#93C5FD", darkSecondary: "#BFDBFE", darkAccent: "#DBEAFE", darkGradient: "linear-gradient(135deg, #0F172A, #1E3A5F)" },
  { name: "🎉 Carnaval", primary: "#F59E0B", secondary: "#10B981", accent: "#EF4444", gradient: "linear-gradient(135deg, #F59E0B, #10B981, #3B82F6, #EF4444)", darkPrimary: "#FBBF24", darkSecondary: "#34D399", darkAccent: "#F87171", darkGradient: "linear-gradient(135deg, #78350F, #064E3B, #1E3A8A, #7F1D1D)" },
  { name: "🖤 Dark Mode", primary: "#1F2937", secondary: "#374151", accent: "#6366F1", gradient: "linear-gradient(135deg, #1F2937, #374151)", darkPrimary: "#4B5563", darkSecondary: "#6B7280", darkAccent: "#818CF8", darkGradient: "linear-gradient(135deg, #111827, #1F2937)" },
  { name: "🌿 Natureza", primary: "#166534", secondary: "#22C55E", accent: "#84CC16", gradient: "linear-gradient(135deg, #166534, #22C55E, #84CC16)", darkPrimary: "#4ADE80", darkSecondary: "#86EFAC", darkAccent: "#A3E635", darkGradient: "linear-gradient(135deg, #052E16, #14532D)" },
];

export default function ThemeManagement() {
  const queryClient = useQueryClient();
  const [previewTheme, setPreviewTheme] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ThemeForm>(defaultForm);
  const [confirmActivate, setConfirmActivate] = useState<Theme | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [colorMode, setColorMode] = useState<"light" | "dark">("light");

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
      const cssOverrides: Record<string, any> = {
        effects_enabled: form.effects_enabled,
        preferred_mode: form.preferred_mode,
        dark_mode: {
          primary_color: form.dark_primary_color,
          secondary_color: form.dark_secondary_color,
          accent_color: form.dark_accent_color,
          background_gradient: form.dark_background_gradient,
        },
      };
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
        css_overrides: cssOverrides,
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
    const overrides = (theme.css_overrides as Record<string, any>) || {};
    const darkMode = overrides.dark_mode || {};
    setForm({
      name: theme.name, slug: theme.slug, description: theme.description || "",
      primary_color: theme.primary_color, secondary_color: theme.secondary_color,
      accent_color: theme.accent_color || "#10B981", background_gradient: theme.background_gradient || "",
      icon: theme.icon || "🎨", start_date: theme.start_date || "", end_date: theme.end_date || "",
      dark_primary_color: darkMode.primary_color || theme.primary_color,
      dark_secondary_color: darkMode.secondary_color || theme.secondary_color,
      dark_accent_color: darkMode.accent_color || theme.accent_color || "#10B981",
      dark_background_gradient: darkMode.background_gradient || "",
      effects_enabled: overrides.effects_enabled !== false,
      preferred_mode: overrides.preferred_mode || "auto",
    });
    setDialogOpen(true);
  };

  const openDuplicate = (theme: Theme) => {
    setEditingId(null);
    const overrides = (theme.css_overrides as Record<string, any>) || {};
    const darkMode = overrides.dark_mode || {};
    setForm({
      name: theme.name + " (Cópia)", slug: theme.slug + "-copy",
      description: theme.description || "", primary_color: theme.primary_color,
      secondary_color: theme.secondary_color, accent_color: theme.accent_color || "#10B981",
      background_gradient: theme.background_gradient || "", icon: theme.icon || "🎨",
      start_date: "", end_date: "",
      dark_primary_color: darkMode.primary_color || theme.primary_color,
      dark_secondary_color: darkMode.secondary_color || theme.secondary_color,
      dark_accent_color: darkMode.accent_color || theme.accent_color || "#10B981",
      dark_background_gradient: darkMode.background_gradient || "",
      effects_enabled: overrides.effects_enabled !== false,
      preferred_mode: overrides.preferred_mode || "auto",
    });
    setDialogOpen(true);
  };

  const openCreate = () => { setEditingId(null); setForm(defaultForm); setColorMode("light"); setDialogOpen(true); };

  const applyPreset = (preset: typeof THEME_PRESETS[0]) => {
    setForm(prev => ({
      ...prev,
      name: prev.name || preset.name,
      primary_color: preset.primary,
      secondary_color: preset.secondary,
      accent_color: preset.accent,
      background_gradient: preset.gradient,
      dark_primary_color: preset.darkPrimary,
      dark_secondary_color: preset.darkSecondary,
      dark_accent_color: preset.darkAccent,
      dark_background_gradient: preset.darkGradient,
    }));
  };

  const activeTheme = themes?.find(t => t.is_active);
  const now = new Date().toISOString().split('T')[0];
  const seasonalActive = themes?.filter(t =>
    t.start_date && t.end_date && t.start_date <= now && t.end_date >= now && !t.is_active
  );

  const getThemeEffectsEnabled = (theme: Theme) => {
    const overrides = (theme.css_overrides as Record<string, any>) || {};
    return overrides.effects_enabled !== false;
  };

  const getThemePreferredMode = (theme: Theme) => {
    const overrides = (theme.css_overrides as Record<string, any>) || {};
    return overrides.preferred_mode || "auto";
  };

  return (
    <AppLayout>
      <div className="container mx-auto p-4 md:p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl md:text-3xl font-bold flex items-center gap-2">
              <Palette className="h-7 w-7 text-primary" />
              Temas Globais
            </h1>
            <p className="text-muted-foreground mt-1 text-sm">Gerencie temas sazonais e especiais do sistema com modo claro/escuro e efeitos visuais</p>
          </div>
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4 mr-2" /> Novo Tema
          </Button>
        </div>

        {/* Info cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <Card className="border-blue-500/20 bg-blue-500/5">
            <CardContent className="flex items-center gap-3 py-3">
              <Sun className="h-5 w-5 text-yellow-500" />
              <div>
                <p className="text-sm font-medium">Modo Claro</p>
                <p className="text-xs text-muted-foreground">Cores para interfaces claras</p>
              </div>
            </CardContent>
          </Card>
          <Card className="border-purple-500/20 bg-purple-500/5">
            <CardContent className="flex items-center gap-3 py-3">
              <Moon className="h-5 w-5 text-purple-400" />
              <div>
                <p className="text-sm font-medium">Modo Escuro</p>
                <p className="text-xs text-muted-foreground">Cores otimizadas para dark mode</p>
              </div>
            </CardContent>
          </Card>
          <Card className="border-green-500/20 bg-green-500/5">
            <CardContent className="flex items-center gap-3 py-3">
              <Zap className="h-5 w-5 text-green-500" />
              <div>
                <p className="text-sm font-medium">Efeitos Visuais</p>
                <p className="text-xs text-muted-foreground">Partículas, neve, confetti configuráveis</p>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Active Theme Banner */}
        {activeTheme && (
          <Card className="border-green-500/30 bg-green-500/5">
            <CardContent className="flex items-center gap-4 py-4">
              <div className="text-3xl">{activeTheme.icon || "🎨"}</div>
              <div className="flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold">{activeTheme.name}</span>
                  <Badge className="bg-green-500 text-white"><Check className="h-3 w-3 mr-1" />Tema Ativo</Badge>
                  {getThemeEffectsEnabled(activeTheme) ? (
                    <Badge variant="outline" className="text-xs"><Zap className="h-3 w-3 mr-1" />Efeitos ON</Badge>
                  ) : (
                    <Badge variant="outline" className="text-xs text-muted-foreground"><ZapOff className="h-3 w-3 mr-1" />Efeitos OFF</Badge>
                  )}
                  <Badge variant="outline" className="text-xs">
                    {getThemePreferredMode(activeTheme) === "light" ? <><Sun className="h-3 w-3 mr-1" />Claro</> :
                     getThemePreferredMode(activeTheme) === "dark" ? <><Moon className="h-3 w-3 mr-1" />Escuro</> :
                     <>Auto</>}
                  </Badge>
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
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{editingId ? "Editar Tema" : "Novo Tema"}</DialogTitle>
              <DialogDescription>Configure cores para modo claro e escuro, gradientes, efeitos visuais e período sazonal.</DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              {/* Presets */}
              {!editingId && (
                <div className="space-y-2">
                  <Label className="text-xs text-muted-foreground">Modelos Pré-definidos (inclui modo escuro)</Label>
                  <div className="flex flex-wrap gap-1.5">
                    {THEME_PRESETS.map((p) => (
                      <button key={p.name} onClick={() => applyPreset(p)} className="px-2 py-1 text-xs border rounded-md hover:bg-muted transition-colors">{p.name}</button>
                    ))}
                  </div>
                </div>
              )}

              {/* Basic info */}
              <div className="grid grid-cols-2 gap-3">
                <div><Label>Nome</Label><Input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></div>
                <div><Label>Slug</Label><Input value={form.slug} onChange={e => setForm({ ...form, slug: e.target.value })} placeholder="auto-gerado" /></div>
              </div>
              <div><Label>Descrição</Label><Textarea value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} rows={2} /></div>

              {/* Color Mode Tabs */}
              <Tabs value={colorMode} onValueChange={(v) => setColorMode(v as "light" | "dark")}>
                <TabsList className="w-full">
                  <TabsTrigger value="light" className="flex-1 flex items-center gap-1">
                    <Sun className="h-4 w-4" /> Modo Claro
                  </TabsTrigger>
                  <TabsTrigger value="dark" className="flex-1 flex items-center gap-1">
                    <Moon className="h-4 w-4" /> Modo Escuro
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="light" className="space-y-3 mt-3">
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <Label className="text-xs">Primária</Label>
                      <div className="flex gap-1"><Input type="color" value={form.primary_color} onChange={e => setForm({ ...form, primary_color: e.target.value })} className="w-12 h-10 p-1" /><Input value={form.primary_color} onChange={e => setForm({ ...form, primary_color: e.target.value })} className="text-xs" /></div>
                    </div>
                    <div>
                      <Label className="text-xs">Secundária</Label>
                      <div className="flex gap-1"><Input type="color" value={form.secondary_color} onChange={e => setForm({ ...form, secondary_color: e.target.value })} className="w-12 h-10 p-1" /><Input value={form.secondary_color} onChange={e => setForm({ ...form, secondary_color: e.target.value })} className="text-xs" /></div>
                    </div>
                    <div>
                      <Label className="text-xs">Destaque</Label>
                      <div className="flex gap-1"><Input type="color" value={form.accent_color} onChange={e => setForm({ ...form, accent_color: e.target.value })} className="w-12 h-10 p-1" /><Input value={form.accent_color} onChange={e => setForm({ ...form, accent_color: e.target.value })} className="text-xs" /></div>
                    </div>
                  </div>
                  <div><Label className="text-xs">Gradiente de Fundo (CSS)</Label><Input value={form.background_gradient} onChange={e => setForm({ ...form, background_gradient: e.target.value })} placeholder="linear-gradient(135deg, #8B5CF6, #3B82F6)" /></div>
                  {/* Preview */}
                  <div className="flex items-center gap-3 p-3 border rounded-lg bg-white">
                    <div className="text-2xl">{form.icon}</div>
                    <div className="h-10 flex-1 rounded-lg" style={{ background: form.background_gradient || form.primary_color }} />
                    <div className="flex -space-x-1">
                      <div className="w-5 h-5 rounded-full border" style={{ backgroundColor: form.primary_color }} />
                      <div className="w-5 h-5 rounded-full border" style={{ backgroundColor: form.secondary_color }} />
                      <div className="w-5 h-5 rounded-full border" style={{ backgroundColor: form.accent_color }} />
                    </div>
                  </div>
                </TabsContent>

                <TabsContent value="dark" className="space-y-3 mt-3">
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <Label className="text-xs">Primária (Escuro)</Label>
                      <div className="flex gap-1"><Input type="color" value={form.dark_primary_color} onChange={e => setForm({ ...form, dark_primary_color: e.target.value })} className="w-12 h-10 p-1" /><Input value={form.dark_primary_color} onChange={e => setForm({ ...form, dark_primary_color: e.target.value })} className="text-xs" /></div>
                    </div>
                    <div>
                      <Label className="text-xs">Secundária (Escuro)</Label>
                      <div className="flex gap-1"><Input type="color" value={form.dark_secondary_color} onChange={e => setForm({ ...form, dark_secondary_color: e.target.value })} className="w-12 h-10 p-1" /><Input value={form.dark_secondary_color} onChange={e => setForm({ ...form, dark_secondary_color: e.target.value })} className="text-xs" /></div>
                    </div>
                    <div>
                      <Label className="text-xs">Destaque (Escuro)</Label>
                      <div className="flex gap-1"><Input type="color" value={form.dark_accent_color} onChange={e => setForm({ ...form, dark_accent_color: e.target.value })} className="w-12 h-10 p-1" /><Input value={form.dark_accent_color} onChange={e => setForm({ ...form, dark_accent_color: e.target.value })} className="text-xs" /></div>
                    </div>
                  </div>
                  <div><Label className="text-xs">Gradiente de Fundo Escuro (CSS)</Label><Input value={form.dark_background_gradient} onChange={e => setForm({ ...form, dark_background_gradient: e.target.value })} placeholder="linear-gradient(135deg, #1E1B4B, #1E3A5F)" /></div>
                  {/* Dark preview */}
                  <div className="flex items-center gap-3 p-3 border rounded-lg bg-gray-900">
                    <div className="text-2xl">{form.icon}</div>
                    <div className="h-10 flex-1 rounded-lg" style={{ background: form.dark_background_gradient || form.dark_primary_color }} />
                    <div className="flex -space-x-1">
                      <div className="w-5 h-5 rounded-full border border-gray-600" style={{ backgroundColor: form.dark_primary_color }} />
                      <div className="w-5 h-5 rounded-full border border-gray-600" style={{ backgroundColor: form.dark_secondary_color }} />
                      <div className="w-5 h-5 rounded-full border border-gray-600" style={{ backgroundColor: form.dark_accent_color }} />
                    </div>
                  </div>
                </TabsContent>
              </Tabs>

              {/* Effects & Mode */}
              <div className="grid grid-cols-2 gap-4 p-3 border rounded-lg">
                <div className="flex items-center justify-between">
                  <div>
                    <Label className="text-sm">Efeitos Visuais</Label>
                    <p className="text-xs text-muted-foreground">Partículas, neve, confetti</p>
                  </div>
                  <Switch
                    checked={form.effects_enabled}
                    onCheckedChange={(checked) => setForm({ ...form, effects_enabled: checked })}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-sm">Modo Preferido</Label>
                  <Select value={form.preferred_mode} onValueChange={(v) => setForm({ ...form, preferred_mode: v })}>
                    <SelectTrigger className="h-9">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="auto">🔄 Automático (seguir sistema)</SelectItem>
                      <SelectItem value="light">☀️ Sempre Claro</SelectItem>
                      <SelectItem value="dark">🌙 Sempre Escuro</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Period & Icon */}
              <div className="grid grid-cols-3 gap-3">
                <div><Label className="text-xs">Ícone/Emoji</Label><Input value={form.icon} onChange={e => setForm({ ...form, icon: e.target.value })} /></div>
                <div><Label className="text-xs">Data Início</Label><Input type="date" value={form.start_date} onChange={e => setForm({ ...form, start_date: e.target.value })} /></div>
                <div><Label className="text-xs">Data Fim</Label><Input type="date" value={form.end_date} onChange={e => setForm({ ...form, end_date: e.target.value })} /></div>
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
                <p className="text-muted-foreground text-sm mt-1">Crie temas personalizados com modo claro e escuro.</p>
              </div>
              <Button onClick={openCreate}><Plus className="h-4 w-4 mr-2" />Criar Primeiro Tema</Button>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {themes?.map((theme) => {
              const isSeasonalNow = theme.start_date && theme.end_date && theme.start_date <= now && theme.end_date >= now;
              const effectsOn = getThemeEffectsEnabled(theme);
              const prefMode = getThemePreferredMode(theme);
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
                    {/* Mode & Effects badges */}
                    <div className="absolute bottom-2 left-2 flex gap-1">
                      {effectsOn ? (
                        <Badge variant="outline" className="text-[10px] bg-background/80"><Zap className="h-2.5 w-2.5 mr-0.5" />Efeitos</Badge>
                      ) : (
                        <Badge variant="outline" className="text-[10px] bg-background/80 text-muted-foreground"><ZapOff className="h-2.5 w-2.5 mr-0.5" />Sem Efeitos</Badge>
                      )}
                      <Badge variant="outline" className="text-[10px] bg-background/80">
                        {prefMode === "light" ? <Sun className="h-2.5 w-2.5" /> : prefMode === "dark" ? <Moon className="h-2.5 w-2.5" /> : <>☀️🌙</>}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="pt-4 space-y-3">
                    <div>
                      <CardTitle className="text-base">{theme.name}</CardTitle>
                      {theme.description && <CardDescription className="mt-1 text-xs">{theme.description}</CardDescription>}
                    </div>

                    {previewTheme === theme.slug && effectsOn && (
                      <div className="relative h-32 border rounded-lg overflow-hidden bg-muted/30">
                        <div className="absolute inset-0 z-0 overflow-hidden opacity-60">
                          <ThemeEffects themeSlug={theme.slug} contained />
                        </div>
                        <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
                          <Badge variant="outline" className="bg-background/80 text-xs">Preview dos Efeitos</Badge>
                        </div>
                      </div>
                    )}

                    {/* Light + Dark color swatches side by side */}
                    <div className="flex gap-3">
                      <div className="flex-1">
                        <p className="text-[10px] text-muted-foreground mb-1 flex items-center gap-1"><Sun className="h-3 w-3" />Claro</p>
                        <div className="flex gap-1">
                          <div className="w-6 h-6 rounded-full border-2 border-background shadow-sm" style={{ backgroundColor: theme.primary_color }} title="Primária" />
                          <div className="w-6 h-6 rounded-full border-2 border-background shadow-sm" style={{ backgroundColor: theme.secondary_color }} title="Secundária" />
                          {theme.accent_color && <div className="w-6 h-6 rounded-full border-2 border-background shadow-sm" style={{ backgroundColor: theme.accent_color }} title="Destaque" />}
                        </div>
                      </div>
                      <div className="flex-1">
                        <p className="text-[10px] text-muted-foreground mb-1 flex items-center gap-1"><Moon className="h-3 w-3" />Escuro</p>
                        <div className="flex gap-1">
                          {(() => {
                            const overrides = (theme.css_overrides as Record<string, any>) || {};
                            const dm = overrides.dark_mode || {};
                            return (
                              <>
                                <div className="w-6 h-6 rounded-full border-2 border-gray-600 shadow-sm bg-gray-800" style={{ backgroundColor: dm.primary_color || theme.primary_color }} />
                                <div className="w-6 h-6 rounded-full border-2 border-gray-600 shadow-sm bg-gray-800" style={{ backgroundColor: dm.secondary_color || theme.secondary_color }} />
                                <div className="w-6 h-6 rounded-full border-2 border-gray-600 shadow-sm bg-gray-800" style={{ backgroundColor: dm.accent_color || theme.accent_color }} />
                              </>
                            );
                          })()}
                        </div>
                      </div>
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
