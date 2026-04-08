import { useState, useEffect } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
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
import { supabase } from "@/integrations/supabase/client";
import { Plus, Pencil, Trash2, Users, Building2, UserCog } from "lucide-react";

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
  const { effectiveTenantId, isSuperAdmin } = useAuth();
  const [departments, setDepartments] = useState<Department[]>([]);
  const [users, setUsers] = useState<UserOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [selected, setSelected] = useState<Department | null>(null);
  const [toDelete, setToDelete] = useState<Department | null>(null);
  const [form, setForm] = useState({ name: "", description: "", supervisor_id: "", is_active: true });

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

      // Enrich with supervisor names and member counts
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
      toast({ title: "Erro", description: e.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const loadUsers = async () => {
    const { data } = await supabase.from("profiles").select("id, full_name").eq("tenant_id", effectiveTenantId!).order("full_name");
    setUsers(data || []);
  };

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
        toast({ title: "Setor atualizado!" });
      } else {
        const { error } = await (supabase.from("departments").insert(payload) as any);
        if (error) throw error;
        toast({ title: "Setor criado!" });
      }

      setDialogOpen(false);
      loadDepartments();
    } catch (e: any) {
      toast({ title: "Erro", description: e.message, variant: "destructive" });
    }
  };

  const handleDelete = async () => {
    if (!toDelete) return;
    try {
      const { error } = await (supabase.from("departments").delete().eq("id", toDelete.id) as any);
      if (error) throw error;
      toast({ title: "Setor excluído!" });
      loadDepartments();
    } catch (e: any) {
      toast({ title: "Erro", description: e.message, variant: "destructive" });
    } finally {
      setDeleteDialogOpen(false);
      setToDelete(null);
    }
  };

  return (
    <AppLayout>
      <div className="container mx-auto px-4 py-6 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <Building2 className="h-6 w-6" /> Setores
            </h1>
            <p className="text-sm text-muted-foreground">Gerencie os setores da empresa</p>
          </div>
          <Button onClick={openNew}>
            <Plus className="h-4 w-4 mr-2" /> Novo Setor
          </Button>
        </div>

        {loading ? (
          <p className="text-muted-foreground">Carregando...</p>
        ) : departments.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center">
              <Building2 className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
              <p className="text-lg font-medium">Nenhum setor cadastrado</p>
              <p className="text-sm text-muted-foreground mb-4">Crie setores para organizar sua equipe</p>
              <Button onClick={openNew}><Plus className="h-4 w-4 mr-2" /> Criar Setor</Button>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {departments.map(dept => (
              <Card key={dept.id} className={!dept.is_active ? "opacity-60" : ""}>
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-lg">{dept.name}</CardTitle>
                    <div className="flex gap-1">
                      <Button variant="ghost" size="icon" onClick={() => openEdit(dept)}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" size="icon" onClick={() => { setToDelete(dept); setDeleteDialogOpen(true); }}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </div>
                  {dept.description && <CardDescription>{dept.description}</CardDescription>}
                </CardHeader>
                <CardContent className="space-y-2">
                  <div className="flex items-center gap-2 text-sm">
                    <UserCog className="h-4 w-4 text-muted-foreground" />
                    <span>Supervisor: {dept.supervisor_name || "Não definido"}</span>
                  </div>
                  <div className="flex items-center gap-2 text-sm">
                    <Users className="h-4 w-4 text-muted-foreground" />
                    <span>{dept.member_count} membro(s)</span>
                  </div>
                  <Badge variant={dept.is_active ? "default" : "secondary"}>
                    {dept.is_active ? "Ativo" : "Inativo"}
                  </Badge>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        {/* Dialog */}
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{selected ? "Editar Setor" : "Novo Setor"}</DialogTitle>
              <DialogDescription>Preencha os dados do setor</DialogDescription>
            </DialogHeader>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label>Nome do Setor *</Label>
                <Input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required />
              </div>
              <div className="space-y-2">
                <Label>Descrição</Label>
                <Textarea value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} />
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
              <div className="flex items-center gap-2">
                <Switch checked={form.is_active} onCheckedChange={v => setForm({ ...form, is_active: v })} />
                <Label>Ativo</Label>
              </div>
              <div className="flex gap-2 justify-end">
                <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Cancelar</Button>
                <Button type="submit">{selected ? "Atualizar" : "Criar"}</Button>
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
                Tem certeza que deseja excluir o setor "{toDelete?.name}"? Essa ação não pode ser desfeita.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground">Excluir</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </AppLayout>
  );
};

export default Departments;
