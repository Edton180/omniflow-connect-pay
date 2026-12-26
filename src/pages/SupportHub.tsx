import { useState, useEffect, useRef, lazy, Suspense } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useTenantAccess } from "@/hooks/useTenantAccess";
import { useLanguage } from "@/hooks/useLanguage";
import { db } from "@/lib/db";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Search, Plus, Trash2, Play, HelpCircle, MessageCircle, BookOpen, ExternalLink, Edit, Loader2, Lightbulb, Video, FileText, Headphones } from "lucide-react";

// Tutoriais do sistema (texto + vídeo legendado), carregados só nesta tela
const TutorialList = lazy(() => import("@/components/help/TutorialList"));

const CATEGORIES = [
  { value: "inicio", label: "🚀 Início Rápido", icon: Lightbulb },
  { value: "canais", label: "📱 Canais", icon: MessageCircle },
  { value: "tickets", label: "🎫 Tickets", icon: FileText },
  { value: "pagamentos", label: "💳 Pagamentos", icon: FileText },
  { value: "relatorios", label: "📊 Relatórios", icon: FileText },
  { value: "configuracao", label: "⚙️ Configuração", icon: FileText },
  { value: "geral", label: "📌 Geral", icon: BookOpen },
];

export default function SupportHub() {
  const { toast } = useToast();
  const { isSuperAdmin } = useTenantAccess();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [addDialog, setAddDialog] = useState(false);
  const [editingTutorial, setEditingTutorial] = useState<any>(null);
  const [formData, setFormData] = useState({ title: "", description: "", url: "", category: "geral" });
  const [webchatVisible, setWebchatVisible] = useState(true);
  const [playing, setPlaying] = useState<any>(null);

  // Load support configuration
  const { data: supportConfig } = useQuery({
    queryKey: ["support_config"],
    queryFn: async () => {
      try {
        const { data, error } = await db
          .from("landing_page_settings" as any)
          .select("support_chat_mode, custom_webchat_script, show_support_chat")
          .maybeSingle();
        if (error) throw error;
        return data as { support_chat_mode?: string; custom_webchat_script?: string; show_support_chat?: boolean } | null;
      } catch {
        return null;
      }
    },
  });

  // Use DB-backed help_resources if available, fallback to localStorage
  const { data: tutorials = [], isLoading } = useQuery({
    queryKey: ["support_tutorials"],
    queryFn: async () => {
      try {
        const { data, error } = await db.from("help_resources" as any).select("*").order("created_at", { ascending: false });
        if (error) throw error;
        // Links padrão antigos (seções do manual e o endereço da documentação que saiu do ar): os
        // tutoriais do sistema, com vídeo, cobrem esses temas. Aqui ficam os vídeos e links cadastrados.
        return ((data as any[]) || []).filter((r) => !/^(\/manual#|https:\/\/docs\.omniflow\.app\/)/.test(String(r.url || "")));
      } catch {
        // Fallback to localStorage
        try { return JSON.parse(localStorage.getItem("omniflow_tutorials") || "[]"); } catch { return []; }
      }
    },
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!formData.title || !formData.url) throw new Error("Título e URL obrigatórios");
      try {
        if (editingTutorial) {
          const { error } = await db.from("help_resources" as any).update({
            title: formData.title, description: formData.description, url: formData.url, category: formData.category,
          }).eq("id", editingTutorial.id);
          if (error) throw error;
        } else {
          const { error } = await db.from("help_resources" as any).insert({
            title: formData.title, description: formData.description, url: formData.url, category: formData.category,
          });
          if (error) throw error;
        }
      } catch {
        // Fallback to localStorage
        const stored = JSON.parse(localStorage.getItem("omniflow_tutorials") || "[]");
        if (editingTutorial) {
          const updated = stored.map((t: any) => t.id === editingTutorial.id ? { ...t, ...formData } : t);
          localStorage.setItem("omniflow_tutorials", JSON.stringify(updated));
        } else {
          stored.unshift({ id: crypto.randomUUID(), ...formData, created_at: new Date().toISOString() });
          localStorage.setItem("omniflow_tutorials", JSON.stringify(stored));
        }
      }
    },
    onSuccess: () => {
      toast({ title: editingTutorial ? "Tutorial atualizado!" : "Tutorial adicionado!" });
      queryClient.invalidateQueries({ queryKey: ["support_tutorials"] });
      setAddDialog(false);
      setEditingTutorial(null);
      setFormData({ title: "", description: "", url: "", category: "geral" });
    },
    onError: (err: any) => toast({ title: "Erro", description: err.message, variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      try {
        const { error } = await db.from("help_resources" as any).delete().eq("id", id);
        if (error) throw error;
      } catch {
        const stored = JSON.parse(localStorage.getItem("omniflow_tutorials") || "[]");
        localStorage.setItem("omniflow_tutorials", JSON.stringify(stored.filter((t: any) => t.id !== id)));
      }
    },
    onSuccess: () => {
      toast({ title: "Tutorial removido!" });
      queryClient.invalidateQueries({ queryKey: ["support_tutorials"] });
    },
  });

  const getYoutubeId = (url: string) => {
    const match = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
    return match?.[1] || null;
  };

  // Abre o link sem sair do sistema: vídeo do YouTube, do Google Drive ou arquivo de vídeo tocam aqui;
  // endereço do próprio sistema abre a tela; o resto abre em outra aba.
  const watch = (t: any) => {
    const url: string = t.url || "";
    if (getYoutubeId(url) || getDriveId(url) || isVideoFile(url)) { setPlaying(t); return; }
    if (url.startsWith("/manual")) { window.location.assign(url); return; } // página do servidor, fora da interface
    if (url.startsWith("/") && !url.startsWith("//")) { navigate(url); return; }
    window.open(url, "_blank", "noopener");
  };

  const filtered = tutorials.filter((t: any) => {
    const matchSearch = !search || t.title?.toLowerCase().includes(search.toLowerCase()) || t.description?.toLowerCase().includes(search.toLowerCase());
    const matchCategory = categoryFilter === "all" || t.category === categoryFilter;
    return matchSearch && matchCategory;
  });

  const categoryCounts: Record<string, number> = {};
  tutorials.forEach((t: any) => {
    categoryCounts[t.category || "geral"] = (categoryCounts[t.category || "geral"] || 0) + 1;
  });

  return (
    <AppLayout>
      <div className="p-4 md:p-6 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2"><HelpCircle className="h-6 w-6 text-primary" /> {t("navigation.support") || "Central de Suporte"}</h1>
            <p className="text-muted-foreground text-sm">{t("support.subtitle") || "Tutoriais, guias e suporte ao vivo"}</p>
          </div>
          <div className="flex gap-2 flex-wrap">
            {(!supportConfig?.support_chat_mode || supportConfig.support_chat_mode === "direct" || supportConfig.support_chat_mode === "both") && (
              <Button variant="outline" onClick={() => navigate("/internal-chat?context=support")} className="gap-2">
                <Headphones className="h-4 w-4" /> {t("support.chatWithSupport") || "Chat Direto"}
              </Button>
            )}
            {(supportConfig?.support_chat_mode === "webchat" || supportConfig?.support_chat_mode === "both") && supportConfig?.custom_webchat_script && (
              <Button variant="outline" onClick={() => setWebchatVisible((prev) => !prev)} className="gap-2">
                <MessageCircle className="h-4 w-4" /> {t("support.webchat") || "Webchat"}
              </Button>
            )}
            {isSuperAdmin && (
              <Button onClick={() => { setEditingTutorial(null); setFormData({ title: "", description: "", url: "", category: "geral" }); setAddDialog(true); }} className="gap-2">
                <Plus className="h-4 w-4" /> Novo Tutorial
              </Button>
            )}
          </div>
        </div>

        {/* Support CTA Banner */}
        <Card className="overflow-hidden border-primary/20">
          <div className="flex flex-col sm:flex-row">
            <div className="flex-1 p-6 flex flex-col sm:flex-row items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-linear-to-br from-primary to-primary/60 flex items-center justify-center shrink-0">
                <MessageCircle className="h-7 w-7 text-primary-foreground" />
              </div>
              <div className="text-center sm:text-left flex-1">
                <h3 className="text-lg font-bold">{t("support.needHelp") || "Precisa de ajuda?"}</h3>
                <p className="text-sm text-muted-foreground">{t("support.needHelpDesc") || "Fale diretamente com nossa equipe de suporte pelo chat interno."}</p>
              </div>
              {(!supportConfig?.support_chat_mode || supportConfig.support_chat_mode === "direct" || supportConfig.support_chat_mode === "both") && (
                <Button size="lg" onClick={() => navigate("/internal-chat?context=support")} className="gap-2 shrink-0">
                  <MessageCircle className="h-4 w-4" /> {t("support.openChat") || "Abrir Chat"}
                </Button>
              )}
            </div>
            <div className="w-full sm:w-48 bg-linear-to-br from-primary/10 to-primary/5 flex items-center justify-center p-4">
              <div className="text-center">
                <Video className="h-8 w-8 text-primary mx-auto mb-1" />
                <p className="text-xs text-muted-foreground font-medium">Tutoriais em texto e vídeo</p>
              </div>
            </div>
          </div>
        </Card>

        <Tabs defaultValue="tutoriais">
          <TabsList>
            <TabsTrigger value="tutoriais" className="gap-2"><BookOpen className="h-4 w-4" /> Tutoriais do sistema</TabsTrigger>
            <TabsTrigger value="links" className="gap-2"><Video className="h-4 w-4" /> Vídeos e links ({tutorials.length})</TabsTrigger>
          </TabsList>
          <TabsContent value="tutoriais" className="mt-4">
            <Suspense fallback={<div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin" /></div>}>
              <TutorialList />
            </Suspense>
          </TabsContent>
          <TabsContent value="links" className="mt-4 space-y-6">
        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Buscar tutoriais..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
          </div>
          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger className="w-[200px]"><SelectValue placeholder="Todas categorias" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas ({tutorials.length})</SelectItem>
              {CATEGORIES.map(c => (
                <SelectItem key={c.value} value={c.value}>{c.label} ({categoryCounts[c.value] || 0})</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Category pills */}
        <div className="flex flex-wrap gap-2">
          <button
            className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-all ${categoryFilter === "all" ? "bg-primary text-primary-foreground border-primary" : "border-border hover:border-primary/50"}`}
            onClick={() => setCategoryFilter("all")}
          >
            Todos
          </button>
          {CATEGORIES.map(c => (
            <button
              key={c.value}
              className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-all ${categoryFilter === c.value ? "bg-primary text-primary-foreground border-primary" : "border-border hover:border-primary/50"}`}
              onClick={() => setCategoryFilter(c.value)}
            >
              {c.label}
            </button>
          ))}
        </div>

        {/* Content */}
        {isLoading ? (
          <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin" /></div>
        ) : filtered.length === 0 ? (
          <Card><CardContent className="p-12 text-center text-muted-foreground">
            <BookOpen className="h-12 w-12 mx-auto mb-3 text-muted-foreground/50" />
            <p className="font-medium">{tutorials.length ? "Nenhum vídeo ou link encontrado." : "Nenhum vídeo ou link cadastrado."}</p>
            <p className="text-sm mt-1">{tutorials.length ? "Tente outra busca ou categoria." : "Os tutoriais com vídeo de cada tela estão na aba Tutoriais do sistema."}</p>
            {isSuperAdmin && <Button className="mt-4" onClick={() => setAddDialog(true)}><Plus className="h-4 w-4 mr-2" /> Adicionar Tutorial</Button>}
          </CardContent></Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((t: any) => {
              const ytId = getYoutubeId(t.url || "");
              const driveId = getDriveId(t.url || "");
              const cat = CATEGORIES.find(c => c.value === t.category);
              return (
                <Card key={t.id} className="overflow-hidden hover:shadow-lg transition-all group border-border/50 hover:border-primary/30">
                  {ytId || driveId || isVideoFile(t.url || "") ? (
                    <div className="aspect-video bg-muted relative cursor-pointer overflow-hidden" onClick={() => watch(t)}>
                      {ytId ? (
                        <img src={`https://img.youtube.com/vi/${ytId}/mqdefault.jpg`} alt={t.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                      ) : driveId ? (
                        // Miniatura do Drive: só aparece com o arquivo compartilhado por link; senão fica o ícone
                        <img src={`https://drive.google.com/thumbnail?id=${driveId}&sz=w640`} alt={t.title} referrerPolicy="no-referrer" className="w-full h-full object-cover" onError={(e) => { e.currentTarget.style.display = "none"; }} />
                      ) : (
                        <video src={`${t.url}#t=1`} preload="metadata" muted playsInline className="w-full h-full object-cover" />
                      )}
                      <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                        <div className="w-14 h-14 rounded-full bg-white/90 flex items-center justify-center">
                          <Play className="h-7 w-7 text-primary ml-1" />
                        </div>
                      </div>
                      {cat && (
                        <Badge className="absolute top-2 left-2 text-xs bg-black/60 text-white border-0">{cat.label}</Badge>
                      )}
                    </div>
                  ) : (
                    <div className="aspect-video bg-linear-to-br from-muted to-muted/50 flex items-center justify-center">
                      <BookOpen className="h-12 w-12 text-muted-foreground/50" />
                    </div>
                  )}
                  <CardHeader className="p-4 pb-2">
                    <CardTitle className="text-sm line-clamp-2">{t.title}</CardTitle>
                    {t.description && <CardDescription className="text-xs line-clamp-2">{t.description}</CardDescription>}
                  </CardHeader>
                  <CardContent className="p-4 pt-0 flex justify-between items-center">
                    <Button variant="outline" size="sm" onClick={() => watch(t)} className="gap-1">
                      {ytId || driveId || isVideoFile(t.url || "") ? <Play className="h-3 w-3" /> : <ExternalLink className="h-3 w-3" />} {ytId || driveId || isVideoFile(t.url || "") ? "Assistir" : "Abrir"}
                    </Button>
                    {isSuperAdmin && (
                      <div className="flex gap-1">
                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => {
                          setEditingTutorial(t);
                          setFormData({ title: t.title, description: t.description || "", url: t.url, category: t.category || "geral" });
                          setAddDialog(true);
                        }}><Edit className="h-4 w-4" /></Button>
                        <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => { if (confirm("Remover tutorial?")) deleteMutation.mutate(t.id); }}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
          </TabsContent>
        </Tabs>
      </div>

      {/* Add/Edit Dialog */}
      <Dialog open={addDialog} onOpenChange={(o) => { setAddDialog(o); if (!o) setEditingTutorial(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editingTutorial ? "Editar Tutorial" : "Novo Tutorial"}</DialogTitle>
            <DialogDescription>Adicione um vídeo ou link de tutorial para os usuários</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2"><Label>Título *</Label><Input value={formData.title} onChange={(e) => setFormData({ ...formData, title: e.target.value })} placeholder="Como configurar canais" /></div>
            <div className="space-y-2"><Label>URL *</Label><Input value={formData.url} onChange={(e) => setFormData({ ...formData, url: e.target.value })} placeholder="https://youtube.com/watch?v=..." /><p className="text-xs text-muted-foreground">YouTube, Google Drive (compartilhado com "Qualquer pessoa com o link") ou arquivo .mp4 tocam aqui mesmo. Outros links abrem em outra aba.</p></div>
            <div className="space-y-2"><Label>Descrição</Label><Textarea value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })} rows={2} /></div>
            <div className="space-y-2">
              <Label>Categoria</Label>
              <Select value={formData.category} onValueChange={(v) => setFormData({ ...formData, category: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map(c => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            {formData.url && getYoutubeId(formData.url) && (
              <div className="rounded-lg overflow-hidden border">
                <img src={`https://img.youtube.com/vi/${getYoutubeId(formData.url)}/mqdefault.jpg`} alt="Preview" className="w-full aspect-video object-cover" />
              </div>
            )}
            <Button className="w-full" onClick={() => saveMutation.mutate()} disabled={!formData.title || !formData.url || saveMutation.isPending}>
              {saveMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {editingTutorial ? "Salvar Alterações" : "Adicionar Tutorial"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Player dos vídeos e links */}
      <Dialog open={!!playing} onOpenChange={(o) => { if (!o) setPlaying(null); }}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>{playing?.title}</DialogTitle>
            {playing?.description && <DialogDescription>{playing.description}</DialogDescription>}
          </DialogHeader>
          {playing && (() => {
            const url: string = playing.url || "";
            const yt = getYoutubeId(url);
            const drive = getDriveId(url);
            return (
              <div className="space-y-3">
                <div className="aspect-video w-full overflow-hidden rounded-lg border bg-black">
                  {yt || drive ? (
                    <iframe
                      src={yt ? `https://www.youtube-nocookie.com/embed/${yt}?autoplay=1&rel=0` : `https://drive.google.com/file/d/${drive}/preview`}
                      title={playing.title}
                      className="h-full w-full"
                      allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                      allowFullScreen
                    />
                  ) : (
                    <video src={url} controls autoPlay playsInline className="h-full w-full" />
                  )}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>{drive ? "Vídeo do Google Drive: precisa estar compartilhado como \"Qualquer pessoa com o link\"." : ""}</span>
                  <Button asChild variant="ghost" size="sm" className="gap-1">
                    <a href={url} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-3 w-3" /> Abrir em outra aba</a>
                  </Button>
                </div>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* Webchat Script Injector for Support */}
      {(supportConfig?.support_chat_mode === "webchat" || supportConfig?.support_chat_mode === "both") && supportConfig?.custom_webchat_script && (
        <SupportWebchatInjector script={supportConfig.custom_webchat_script} visible={webchatVisible} />
      )}
    </AppLayout>
  );
}

/** Id do arquivo num link do Google Drive (/file/d/ID, open?id=ID, uc?id=ID). */
function getDriveId(url: string) {
  if (!/drive\.google\.com/.test(url)) return null;
  return url.match(/\/file\/d\/([\w-]{10,})/)?.[1] || url.match(/[?&]id=([\w-]{10,})/)?.[1] || null;
}

function isVideoFile(url: string) {
  return /\.(mp4|webm|ogg|mov)(\?|#|$)/i.test(url) || url.startsWith("/manual/midia?f=");
}

function SupportWebchatInjector({ script, visible }: { script: string; visible: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!script || !containerRef.current) return;
    const container = containerRef.current;
    container.innerHTML = '';
    
    const temp = document.createElement('div');
    temp.innerHTML = script;
    const scripts = temp.querySelectorAll('script');
    const nonScriptContent = script.replace(/<script[\s\S]*?<\/script>/gi, '');
    
    if (nonScriptContent.trim()) {
      container.innerHTML = nonScriptContent;
    }
    
    const addedScripts: HTMLScriptElement[] = [];
    scripts.forEach((oldScript) => {
      const newScript = document.createElement('script');
      if (oldScript.src) {
        newScript.src = oldScript.src;
      } else {
        newScript.textContent = oldScript.textContent;
      }
      Array.from(oldScript.attributes).forEach(attr => {
        if (attr.name !== 'src') newScript.setAttribute(attr.name, attr.value);
      });
      document.body.appendChild(newScript);
      addedScripts.push(newScript);
    });

    return () => {
      container.innerHTML = '';
      addedScripts.forEach(s => s.remove());
    };
  }, [script]);

  return <div ref={containerRef} id="support-webchat-injector" className="fixed bottom-0 right-0 z-9999" style={{ pointerEvents: 'auto', display: visible ? 'block' : 'none' }} />;
}
