import { useState, useEffect, useMemo } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/hooks/useLanguage";
import { supabase } from "@/integrations/supabase/client";
import { Plus, Pencil, Trash2, Users, Building2, UserCog, Search, Loader2, Layers } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

interface Department {
  id: string;
  tenant_id: string;
  name: string;
  description: string | null;
  supervisor_id: string | null;
  is_active: boolean;
  created_at: string;
  supervisor_name?: string;
  member_count?: number;
}

interface UserOption {
  id: string;
  full_name: string;
}

const Departments = () => {
  const { toast } = useToast();
  const { t } = useLanguage();
  const { effectiveTenantId } = useAuth();
  const [departments, setDepartments] = useState<Department[]>([]);
  const [users, setUsers] = useState<UserOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [selected, setSelected] = useState<Department | null>(null);
  const [toDelete, setToDelete] = useState<Department | null>(null);
  const [form, setForm] = useState({ name: "", description: "", supervisor_id: "", is_active: true });
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");

  useEffect(() => {
    if (effectiveTenantId) {
      loadDepartments();
      loadUsers();
    }
  }, [effectiveTenantId]);

  const loadDepartments = async () => {
    setLoading(true);
    try {
      const { data, error } = await (supabase
        .from("departments")
        .select("*")
        .eq("tenant_id", effectiveTenantId!)
        .order("name") as any);
      if (error) throw error;

      const enriched = await Promise.all((data || []).map(async (dept: any) => {
        let supervisor_name = null;
        if (dept.supervisor_id) {
          const { data: p } = await supabase.from("profiles").select("full_name").eq("id", dept.supervisor_id).maybeSingle();
          supervisor_name = p?.full_name;
        }
        const { count } = await (supabase.from("department_members").select("*", { count: "exact", head: true }).eq("department_id", dept.id) as any);
        return { ...dept, supervisor_name, member_count: count || 0 };
      }));

      setDepartments(enriched);
    } catch (e: any) {
      toast({ title: t("common.error"), description: e.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const loadUsers = async () => {
    const { data } = await supabase.from("profiles").select("id, full_name").eq("tenant_id", effectiveTenantId!).order("full_name");
    setUsers(data || []);
  };

  const filteredDepartments = useMemo(() => {
    return departments.filter(dept => {
      const matchesSearch = !searchQuery || dept.name.toLowerCase().includes(searchQuery.toLowerCase()) || dept.description?.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesStatus = statusFilter === "all" || (statusFilter === "active" && dept.is_active) || (statusFilter === "inactive" && !dept.is_active);
      return matchesSearch && matchesStatus;
    });
  }, [departments, searchQuery, statusFilter]);

  const openNew = () => {
    setSelected(null);
    setForm({ name: "", description: "", supervisor_id: "", is_active: true });
    setDialogOpen(true);
  };

  const openEdit = (dept: Department) => {
    setSelected(dept);
    setForm({
      name: dept.name,
      description: dept.description || "",
      supervisor_id: dept.supervisor_id || "",
      is_active: dept.is_active,
    });
    setDialogOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;

    try {
      const payload = {
        tenant_id: effectiveTenantId!,
        name: form.name.trim(),
        description: form.description.trim() || null,
        supervisor_id: form.supervisor_id || null,
        is_active: form.is_active,
      };

      if (selected) {
        const { error } = await (supabase.from("departments").update(payload).eq("id", selected.id) as any);
        if (error) throw error;
        toast({ title: t("common.success"), description: "Setor atualizado com sucesso!" });
      } else {
        const { error } = await (supabase.from("departments").insert(payload) as any);
        if (error) throw error;
        toast({ title: t("common.success"), description: "Setor criado com sucesso!" });
      }

      setDialogOpen(false);
      loadDepartments();
    } catch (e: any) {
      toast({ title: t("common.error"), description: e.message, variant: "destructive" });
    }
  };

  const handleDelete = async () => {
    if (!toDelete) return;
    try {
      const { error } = await (supabase.from("departments").delete().eq("id", toDelete.id) as any);
      if (error) throw error;
      toast({ title: t("common.success"), description: "Setor excluído!" });
      loadDepartments();
    } catch (e: any) {
      toast({ title: t("common.error"), description: e.message, variant: "destructive" });
    } finally {
      setDeleteDialogOpen(false);
      setToDelete(null);
    }
  };

  const activeCount = departments.filter(d => d.is_active).length;
  const inactiveCount = departments.length - activeCount;

  return (
    <AppLayout>
      <div className="container mx-auto px-4 py-6 space-y-6 max-w-7xl">
        {/* Header */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl md:text-3xl font-bold flex items-center gap-3">
              <div className="p-2 rounded-xl bg-primary/10">
                <Building2 className="h-6 w-6 text-primary" />
              </div>
              {t("navigation.departments")}
            </h1>
            <p className="text-muted-foreground mt-1">
              Gerencie os setores e equipes da empresa
              <Badge variant="secondary" className="ml-2">{departments.length} {departments.length === 1 ? 'setor' : 'setores'}</Badge>
            </p>
          </div>
          <Button onClick={openNew} size="lg" className="shadow-lg">
            <Plus className="h-5 w-5 mr-2" /> Novo Setor
          </Button>
        </div>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Buscar setor..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="pl-10"
            />
          </div>
          <div className="flex gap-2">
            <Button variant={statusFilter === "all" ? "default" : "outline"} size="sm" onClick={() => setStatusFilter("all")}>
              Todos ({departments.length})
            </Button>
            <Button variant={statusFilter === "active" ? "default" : "outline"} size="sm" onClick={() => setStatusFilter("active")}>
              Ativos ({activeCount})
            </Button>
            <Button variant={statusFilter === "inactive" ? "default" : "outline"} size="sm" onClick={() => setStatusFilter("inactive")}>
              Inativos ({inactiveCount})
            </Button>
          </div>
        </div>

        {/* Content */}
        {loading ? (
          <div className="flex flex-col items-center justify-center py-20">
            <Loader2 className="h-10 w-10 animate-spin text-primary mb-4" />
            <p className="text-muted-foreground">{t("common.loading")}</p>
          </div>
        ) : filteredDepartments.length === 0 ? (
          <Card className="border-dashed border-2">
            <CardContent className="py-16 text-center">
              <div className="mx-auto mb-6 w-20 h-20 rounded-2xl bg-primary/10 flex items-center justify-center">
                <Layers className="h-10 w-10 text-primary" />
              </div>
              <h3 className="text-xl font-semibold mb-2">
                {departments.length === 0 ? "Nenhum setor cadastrado" : "Nenhum setor encontrado"}
              </h3>
              <p className="text-muted-foreground mb-6 max-w-md mx-auto">
                {departments.length === 0
                  ? "Crie setores para organizar sua equipe por área de atuação, facilitando a gestão e os relatórios."
                  : "Tente ajustar os filtros ou termos de busca."}
              </p>
              {departments.length === 0 && (
                <Button onClick={openNew} size="lg">
                  <Plus className="h-5 w-5 mr-2" /> Criar Primeiro Setor
                </Button>
              )}
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <AnimatePresence mode="popLayout">
              {filteredDepartments.map((dept, index) => (
                <motion.div
                  key={dept.id}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ duration: 0.2, delay: index * 0.05 }}
                >
                  <Card className={`group relative overflow-hidden transition-all duration-200 hover:shadow-lg hover:-translate-y-0.5 ${!dept.is_active ? "opacity-60" : ""}`}>
                    {/* Color accent bar */}
                    <div className={`absolute top-0 left-0 right-0 h-1 ${dept.is_active ? "bg-primary" : "bg-muted-foreground/30"}`} />
                    
                    <CardContent className="pt-6 pb-4 px-5">
                      <div className="flex items-start justify-between mb-3">
                        <div className="flex items-center gap-3">
                          <div className={`p-2.5 rounded-xl ${dept.is_active ? "bg-primary/10" : "bg-muted"}`}>
                            <Building2 className={`h-5 w-5 ${dept.is_active ? "text-primary" : "text-muted-foreground"}`} />
                          </div>
                          <div>
                            <h3 className="font-semibold text-base leading-tight">{dept.name}</h3>
                            {dept.description && (
                              <p className="text-sm text-muted-foreground mt-0.5 line-clamp-2">{dept.description}</p>
                            )}
                          </div>
                        </div>
                        <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(dept)}>
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" onClick={() => { setToDelete(dept); setDeleteDialogOpen(true); }}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>

                      <div className="space-y-2.5 mt-4">
                        <div className="flex items-center gap-2 text-sm">
                          <UserCog className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                          <span className="truncate">{dept.supervisor_name || "Sem supervisor"}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2 text-sm">
                            <Users className="h-4 w-4 text-muted-foreground" />
                            <span>{dept.member_count} {dept.member_count === 1 ? "membro" : "membros"}</span>
                          </div>
                          <Badge variant={dept.is_active ? "default" : "secondary"} className={dept.is_active ? "bg-green-500/10 text-green-700 dark:text-green-400 border-green-500/20" : ""}>
                            {dept.is_active ? "Ativo" : "Inativo"}
                          </Badge>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}

        {/* Dialog */}
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Building2 className="h-5 w-5 text-primary" />
                {selected ? "Editar Setor" : "Novo Setor"}
              </DialogTitle>
              <DialogDescription>Preencha os dados do setor</DialogDescription>
            </DialogHeader>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label>Nome do Setor *</Label>
                <Input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Ex: Atendimento, Vendas, Suporte..." required />
              </div>
              <div className="space-y-2">
                <Label>Descrição</Label>
                <Textarea value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} placeholder="Descreva as responsabilidades deste setor..." rows={3} />
              </div>
              <div className="space-y-2">
                <Label>Supervisor Responsável</Label>
                <Select value={form.supervisor_id} onValueChange={v => setForm({ ...form, supervisor_id: v })}>
                  <SelectTrigger><SelectValue placeholder="Selecione um supervisor" /></SelectTrigger>
                  <SelectContent>
                    {users.map(u => (
                      <SelectItem key={u.id} value={u.id}>{u.full_name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center justify-between p-3 rounded-lg bg-muted/50">
                <div>
                  <Label className="font-medium">Status</Label>
                  <p className="text-xs text-muted-foreground">Setores inativos não recebem atendimentos</p>
                </div>
                <Switch checked={form.is_active} onCheckedChange={v => setForm({ ...form, is_active: v })} />
              </div>
              <div className="flex gap-2 justify-end pt-2">
                <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>{t("common.cancel")}</Button>
                <Button type="submit">{selected ? t("common.update") : t("common.create")}</Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>

        {/* Delete confirmation */}
        <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Excluir Setor</AlertDialogTitle>
              <AlertDialogDescription>
                Tem certeza que deseja excluir o setor "<strong>{toDelete?.name}</strong>"? Essa ação não pode ser desfeita e todos os membros serão desvinculados.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
              <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">{t("common.delete")}</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </AppLayout>
  );
};

export default Departments;
