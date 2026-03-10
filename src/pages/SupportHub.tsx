import { useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTenantAccess } from "@/hooks/useTenantAccess";
import { useAuth } from "@/hooks/useAuth";
import { useNavigate } from "react-router-dom";
import { Search, Loader2, Plus, Trash2, Play, HelpCircle, MessageCircle, BookOpen, ExternalLink } from "lucide-react";

export default function SupportHub() {
  const { toast } = useToast();
  const { tenantId, isSuperAdmin } = useTenantAccess();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [addDialog, setAddDialog] = useState(false);
  const [formData, setFormData] = useState({ title: "", description: "", url: "", category: "geral" });

  const { data: tutorials = [], isLoading } = useQuery({
    queryKey: ["help_resources"],
    queryFn: async () => {
      const { data, error } = await supabase.from("help_resources").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return data || [];
    },
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!formData.title || !formData.url) throw new Error("Título e URL são obrigatórios");
      const { error } = await supabase.from("help_resources").insert({
        title: formData.title, description: formData.description || null,
        url: formData.url, category: formData.category, resource_type: "video",
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "Tutorial adicionado!" });
      queryClient.invalidateQueries({ queryKey: ["help_resources"] });
      setAddDialog(false);
      setFormData({ title: "", description: "", url: "", category: "geral" });
    },
    onError: (err: any) => toast({ title: "Erro", description: err.message, variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("help_resources").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["help_resources"] });
      toast({ title: "Tutorial removido!" });
    },
  });

  const getYoutubeId = (url: string) => {
    const match = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
    return match?.[1] || null;
  };

  const filtered = tutorials.filter((t: any) =>
    !search || t.title?.toLowerCase().includes(search.toLowerCase()) || t.category?.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <AppLayout>
      <div className="p-4 md:p-6 space-y-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2"><HelpCircle className="h-6 w-6 text-primary" /> Central de Suporte</h1>
            <p className="text-muted-foreground text-sm">Tutoriais, guias e suporte ao vivo</p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => navigate("/internal-chat")}>
              <MessageCircle className="h-4 w-4 mr-2" /> Chat com Suporte
            </Button>
            {isSuperAdmin && (
              <Button onClick={() => setAddDialog(true)}>
                <Plus className="h-4 w-4 mr-2" /> Novo Tutorial
              </Button>
            )}
          </div>
        </div>

        {/* Support chat card */}
        <Card className="border-primary/30 bg-primary/5">
          <CardContent className="p-6 flex flex-col sm:flex-row items-center gap-4">
            <div className="w-16 h-16 rounded-full bg-primary/20 flex items-center justify-center">
              <MessageCircle className="h-8 w-8 text-primary" />
            </div>
            <div className="flex-1 text-center sm:text-left">
              <h3 className="text-lg font-bold">Precisa de ajuda?</h3>
              <p className="text-sm text-muted-foreground">Fale diretamente com nossa equipe de suporte pelo chat interno do sistema.</p>
            </div>
            <Button size="lg" onClick={() => navigate("/internal-chat")}>
              Abrir Chat de Suporte
            </Button>
          </CardContent>
        </Card>

        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Buscar tutoriais..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
        </div>

        {isLoading ? (
          <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin" /></div>
        ) : filtered.length === 0 ? (
          <Card><CardContent className="p-12 text-center text-muted-foreground">
            <BookOpen className="h-12 w-12 mx-auto mb-3 text-muted-foreground/50" />
            <p>Nenhum tutorial disponível ainda.</p>
            {isSuperAdmin && <Button className="mt-4" onClick={() => setAddDialog(true)}><Plus className="h-4 w-4 mr-2" /> Adicionar Tutorial</Button>}
          </CardContent></Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((t: any) => {
              const ytId = getYoutubeId(t.url || "");
              return (
                <Card key={t.id} className="overflow-hidden hover:shadow-md transition-shadow group">
                  {ytId ? (
                    <div className="aspect-video bg-muted relative cursor-pointer" onClick={() => window.open(t.url, "_blank")}>
                      <img src={`https://img.youtube.com/vi/${ytId}/mqdefault.jpg`} alt={t.title} className="w-full h-full object-cover" />
                      <div className="absolute inset-0 bg-black/30 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                        <Play className="h-12 w-12 text-white" />
                      </div>
                    </div>
                  ) : (
                    <div className="aspect-video bg-muted flex items-center justify-center">
                      <BookOpen className="h-12 w-12 text-muted-foreground" />
                    </div>
                  )}
                  <CardHeader className="p-4 pb-2">
                    <CardTitle className="text-sm line-clamp-2">{t.title}</CardTitle>
                    {t.description && <CardDescription className="text-xs line-clamp-2">{t.description}</CardDescription>}
                  </CardHeader>
                  <CardContent className="p-4 pt-0 flex justify-between items-center">
                    <Button variant="outline" size="sm" onClick={() => window.open(t.url, "_blank")}>
                      <ExternalLink className="h-3 w-3 mr-1" /> Assistir
                    </Button>
                    {isSuperAdmin && (
                      <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => { if (confirm("Remover tutorial?")) deleteMutation.mutate(t.id); }}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      <Dialog open={addDialog} onOpenChange={setAddDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Novo Tutorial</DialogTitle>
            <DialogDescription>Adicione um vídeo ou link de tutorial para os usuários</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2"><Label>Título *</Label><Input value={formData.title} onChange={(e) => setFormData({ ...formData, title: e.target.value })} placeholder="Como configurar canais" /></div>
            <div className="space-y-2"><Label>URL do YouTube *</Label><Input value={formData.url} onChange={(e) => setFormData({ ...formData, url: e.target.value })} placeholder="https://youtube.com/watch?v=..." /></div>
            <div className="space-y-2"><Label>Descrição</Label><Textarea value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })} rows={2} /></div>
            <div className="space-y-2"><Label>Categoria</Label><Input value={formData.category} onChange={(e) => setFormData({ ...formData, category: e.target.value })} placeholder="geral" /></div>
            <Button className="w-full" onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending || !formData.title || !formData.url}>
              {saveMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Salvar Tutorial
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
