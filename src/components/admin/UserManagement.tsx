import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { db, ownFolder } from "@/lib/db";
import { useAuth } from "@/hooks/useAuth";
import { Users, Plus, Pencil, Trash2, Mail, Shield, Loader2, Upload, Search, MoreHorizontal, LogIn } from "lucide-react";
import { enterAs } from "./Impersonation";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { PageHeader } from "@/components/layout/PageHeader";
import { StatusBadge, type StatusTone } from "@/components/common/StatusBadge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

interface UserWithProfile {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  tenant_id: string | null;
  tenant_name: string | null;
  avatar_url: string | null;
  access_profile_id: string | null;
  roles: Array<{ role: string; tenant_id: string | null }>;
}

export const UserManagement = () => {
  const { toast } = useToast();
  const { user: currentUser, isSuperAdmin, canPlatform } = useAuth();
  // Equipe da Empresa Master com a área Empresas cuida dos usuários de todas as empresas, como o super admin
  const seesAll = canPlatform("empresas");
  const [users, setUsers] = useState<UserWithProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [tenantFilter, setTenantFilter] = useState("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<UserWithProfile | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [userToDelete, setUserToDelete] = useState<UserWithProfile | null>(null);
  const [tenants, setTenants] = useState<any[]>([]);

  const [formData, setFormData] = useState({
    full_name: "",
    email: "",
    phone: "",
    password: "",
    tenant_id: "",
    role: "agent",
    queue_ids: [] as string[],
    channel_ids: [] as string[],
    queue_role: "agent" as "agent" | "supervisor" | "admin",
    can_takeover_ai: false,
    avatar_url: "",
    access_profile_id: "",
  });
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [queues, setQueues] = useState<any[]>([]);
  const [channels, setChannels] = useState<any[]>([]);
  const [accessProfiles, setAccessProfiles] = useState<{ id: string; name: string; tenant_id: string }[]>([]);

  const fetchTenants = async () => {
    try {
      const { data, error } = await db
        .from("tenants")
        .select("id, name")
        .eq("is_active", true)
        .order("name");

      if (error) throw error;
      setTenants(data || []);
    } catch (error: any) {
      toast({
        title: "Erro ao carregar empresas",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  const fetchAccessProfiles = async () => {
    const { data } = await db.from("access_profiles").select("id, name, tenant_id").order("name");
    setAccessProfiles(data || []);
  };

  const fetchQueues = async () => {
    try {
      const { data, error } = await db
        .from("queues")
        .select("id, name, color")
        .eq("is_active", true)
        .order("name");

      if (error) throw error;
      setQueues(data || []);
    } catch (error: any) {
      toast({
        title: "Erro ao carregar filas",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  const fetchChannels = async () => {
    const { data } = await db.from("channels").select("id, name, type, tenant_id").order("name");
    setChannels(data || []);
  };

  /** Conexões que o usuário atende (user_channels). Nenhuma marcada = todas. */
  const saveUserChannels = async (userId: string, tenantId: string) => {
    await db.from("user_channels").delete().eq("user_id", userId);
    if (formData.channel_ids.length > 0 && tenantId) {
      const { error } = await db.from("user_channels").insert(
        formData.channel_ids.map((channel_id) => ({ user_id: userId, channel_id, tenant_id: tenantId })),
      );
      if (error) throw error;
    }
  };

  const fetchUsers = async () => {
    setLoading(true);
    try {
      
      // Buscar todos os perfis com avatar
      const { data: usersData, error: usersError } = await db
        .rpc('get_users_with_emails');

      if (usersError) {
        console.error('❌ Erro ao buscar usuários:', usersError);
        throw usersError;
      }

      
      // Filtrar manualmente se não for super admin
      let filteredUsers = usersData || [];
      
      if (!seesAll) {
        const { data: { user } } = await db.auth.getUser();
        if (!user) throw new Error('Usuário não autenticado');
        
        const { data: userRoles } = await db
          .from('user_roles')
          .select('tenant_id')
          .eq('user_id', user.id);
          
        const userTenantId = userRoles?.[0]?.tenant_id;
        
        if (userTenantId) {
          filteredUsers = usersData.filter((u: any) => u.tenant_id === userTenantId);
        }
      }
      

      // Buscar roles para cada usuário
      const usersWithRoles = await Promise.all(
        filteredUsers.map(async (userData: any) => {
          const { data: rolesData } = await db
            .from("user_roles")
            .select("role, tenant_id")
            .eq("user_id", userData.id);

          // Buscar avatar do perfil
          const { data: profileData } = await db
            .from("profiles")
            .select("avatar_url, access_profile_id")
            .eq("id", userData.id)
            .single();

          return {
            id: userData.id,
            email: userData.email,
            full_name: userData.full_name,
            phone: userData.phone,
            tenant_id: userData.tenant_id,
            tenant_name: userData.tenant_name,
            avatar_url: profileData?.avatar_url || null,
            access_profile_id: profileData?.access_profile_id || null,
            roles: rolesData || [],
          };
        })
      );

      setUsers(usersWithRoles);
    } catch (error: any) {
      console.error('❌ Erro completo ao carregar usuários:', error);
      toast({
        title: "Erro ao carregar usuários",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
    fetchTenants();
    fetchQueues();
    fetchChannels();
    fetchAccessProfiles();
  }, []);

  const handleCreate = () => {
    fetchAccessProfiles();
    setSelectedUser(null);
    setFormData({
      full_name: "",
      email: "",
      phone: "",
      password: "",
      tenant_id: "",
      role: "agent",
      queue_ids: [],
      channel_ids: [],
      queue_role: "agent",
      can_takeover_ai: false,
      avatar_url: "",
      access_profile_id: "",
    });
    setDialogOpen(true);
  };

  const handleEdit = async (user: UserWithProfile) => {
    fetchAccessProfiles();
    setSelectedUser(user);
    
    // Filas do usuário: quem está na fila vem de queue_members (a mesma lista da tela Filas e da distribuição);
    // user_queues guarda só o papel e a permissão de assumir a IA.
    const [{ data: members }, { data: userQueues }, { data: userChannels }] = await Promise.all([
      db.from("queue_members").select("queue_id").eq("user_id", user.id),
      db.from("user_queues").select("queue_id, role, can_takeover_ai").eq("user_id", user.id),
      db.from("user_channels").select("channel_id").eq("user_id", user.id),
    ]);

    const queueIds: string[] = [...new Set<string>((members || []).map((q: any) => String(q.queue_id)))];
    const firstQueue = userQueues?.[0];
    
    setFormData({
      full_name: user.full_name,
      email: user.email,
      phone: user.phone || "",
      password: "",
      tenant_id: user.tenant_id || "",
      role: user.roles[0]?.role || "agent",
      queue_ids: queueIds,
      channel_ids: (userChannels || []).map((c: any) => String(c.channel_id)),
      queue_role: (firstQueue?.role as "agent" | "supervisor" | "admin") || "agent",
      can_takeover_ai: firstQueue?.can_takeover_ai || false,
      avatar_url: user.avatar_url || "",
      access_profile_id: user.access_profile_id || "",
    });
    setDialogOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // Validar tenant_id se não for super admin criando outro super admin
    if (!selectedUser && formData.role !== 'super_admin' && !formData.tenant_id) {
      toast({
        title: "Empresa Obrigatória",
        description: "Selecione uma empresa para associar o usuário",
        variant: "destructive",
      });
      return;
    }
    
    try {
      if (selectedUser) {
        // Update existing user
        const { error: profileError } = await db
          .from("profiles")
          .update({
            full_name: formData.full_name,
            phone: formData.phone || null,
            tenant_id: formData.tenant_id || null,
            avatar_url: formData.avatar_url || null,
            access_profile_id: formData.access_profile_id || null,
          })
          .eq("id", selectedUser.id);

        if (profileError) throw profileError;

        // Update role - use upsert pattern to avoid deleting current user's own role
        // First, get existing roles
        const { data: existingRoles } = await db
          .from("user_roles")
          .select("id, role, tenant_id")
          .eq("user_id", selectedUser.id);

        const targetRole = formData.role;
        const targetTenant = formData.tenant_id || null;
        const alreadyHasRole = existingRoles?.some(
          r => r.role === targetRole && r.tenant_id === targetTenant
        );

        if (!alreadyHasRole) {
          // Delete roles that don't match the new one (but never delete if editing self and role is same)
          const rolesToDelete = existingRoles?.filter(
            r => !(r.role === targetRole && r.tenant_id === targetTenant)
          ) || [];

          for (const r of rolesToDelete) {
            await db.from("user_roles").delete().eq("id", r.id);
          }

          // Insert new role
          const { error: roleError } = await db
            .from("user_roles")
            .insert({
              user_id: selectedUser.id,
              tenant_id: targetTenant,
              role: targetRole,
            });

          if (roleError) throw roleError;
        } else {
          // Role already matches - just clean up extras
          const extras = existingRoles?.filter(
            r => !(r.role === targetRole && r.tenant_id === targetTenant)
          ) || [];
          for (const r of extras) {
            await db.from("user_roles").delete().eq("id", r.id);
          }
        }

        // Update queue assignments (dual-write: user_queues + queue_members)
        await db
          .from("user_queues")
          .delete()
          .eq("user_id", selectedUser.id);

        // Also sync queue_members (source of truth for route_ticket_transaction)
        await db
          .from("queue_members")
          .delete()
          .eq("user_id", selectedUser.id);

        if (formData.queue_ids.length > 0) {
          const queueAssignments = formData.queue_ids.map(queue_id => ({
            user_id: selectedUser.id,
            queue_id: queue_id,
            role: formData.queue_role,
            can_takeover_ai: formData.can_takeover_ai,
            is_active: true,
          }));

          const { error: queueError } = await db
            .from("user_queues")
            .insert(queueAssignments);

          if (queueError) throw queueError;

          // Dual-write to queue_members for routing engine
          const queueMemberAssignments = formData.queue_ids.map(queue_id => ({
            user_id: selectedUser.id,
            queue_id: queue_id,
            tenant_id: formData.tenant_id,
            is_active: true,
          }));

          const { error: memberError } = await db
            .from("queue_members")
            .insert(queueMemberAssignments);

          if (memberError) {
            console.error("Error syncing queue_members:", memberError);
            // Non-blocking: user_queues already saved
          }
        }

        await saveUserChannels(selectedUser.id, formData.tenant_id);

        toast({
          title: "Usuário atualizado",
          description: "As informações do usuário foram atualizadas com sucesso.",
        });
      } else {
        // Create new user via edge function
        const { data, error } = await db.functions.invoke('create-user', {
          body: {
            email: formData.email,
            password: formData.password,
            full_name: formData.full_name,
            phone: formData.phone || null,
            tenant_id: formData.tenant_id || null,
            role: formData.role,
            queue_ids: formData.queue_ids,
            queue_role: formData.queue_role,
            can_takeover_ai: formData.can_takeover_ai,
          }
        });

        if (error) {
          console.error("Error creating user:", error);
          throw new Error(error.message || "Erro ao criar usuário");
        }
        
        if (data?.error) {
          console.error("Function returned error:", data.error);
          throw new Error(data.error);
        }
        
        if (!data?.success) {
          console.error("Function returned success=false:", data);
          throw new Error(data?.error || "Erro ao criar usuário");
        }

        if (data?.user_id) await saveUserChannels(data.user_id, formData.tenant_id);
        if (data?.user_id && formData.access_profile_id && !data.linked) {
          await db.from("profiles").update({ access_profile_id: formData.access_profile_id }).eq("id", data.user_id);
        }

        toast({
          title: data?.linked ? "Pessoa adicionada à empresa" : "Usuário criado",
          description: data?.linked
            ? "Este e-mail já tinha conta: a pessoa entra com a senha que já usa e troca de empresa pelo menu da conta."
            : "O novo usuário foi criado com sucesso.",
        });
      }

      setDialogOpen(false);
      fetchUsers();
    } catch (error: any) {
      toast({
        title: "Erro ao salvar usuário",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  const handleDeleteClick = (user: UserWithProfile) => {
    setUserToDelete(user);
    setDeleteDialogOpen(true);
  };

  const handleDelete = async () => {
    if (!userToDelete) return;

    try {
      const { error } = await db
        .from("profiles")
        .delete()
        .eq("id", userToDelete.id);

      if (error) throw error;

      toast({
        title: "Usuário excluído",
        description: "O usuário foi excluído com sucesso.",
      });

      fetchUsers();
    } catch (error: any) {
      toast({
        title: "Erro ao excluir usuário",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setDeleteDialogOpen(false);
      setUserToDelete(null);
    }
  };

  const ROLE_LABEL: Record<string, [string, StatusTone]> = {
    super_admin: ["Admin do sistema", "danger"],
    tenant_admin: ["Admin da empresa", "info"],
    supervisor: ["Supervisor", "info"],
    manager: ["Gerente", "info"],
    agent: ["Atendente", "neutral"],
    user: ["Usuário", "neutral"],
    platform_empresas: ["Plataforma: empresas", "danger"],
    platform_revenda: ["Plataforma: revenda", "danger"],
    platform_suporte: ["Plataforma: suporte", "danger"],
    platform_financeiro: ["Plataforma: cobrança", "danger"],
    platform_site: ["Plataforma: site", "danger"],
  };
  const getRoleBadge = (role: string) => {
    const [label, tone] = ROLE_LABEL[role] || [role, "neutral"];
    return <StatusBadge label={label} tone={tone} />;
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>, userId?: string) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Validar tipo de arquivo
    if (!file.type.startsWith('image/')) {
      toast({
        title: "Erro",
        description: "Por favor, selecione uma imagem válida",
        variant: "destructive",
      });
      return;
    }

    // Validar tamanho (max 2MB)
    if (file.size > 2 * 1024 * 1024) {
      toast({
        title: "Erro",
        description: "A imagem deve ter no máximo 2MB",
        variant: "destructive",
      });
      return;
    }

    setUploadingAvatar(true);
    try {
      const rawExt = file.name.split('.').pop()?.toLowerCase() || '';
      const allowedExts = ['jpg', 'jpeg', 'png', 'gif', 'webp'];
      const fileExt = allowedExts.includes(rawExt) ? rawExt : 'png';
      const fileName = `${crypto.randomUUID()}-${Date.now()}.${fileExt}`;
      const filePath = `${await ownFolder()}/${fileName}`;

      const { error: uploadError } = await db.storage
        .from('avatars')
        .upload(filePath, file, { upsert: true });

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = db.storage
        .from('avatars')
        .getPublicUrl(filePath);

      setFormData({ ...formData, avatar_url: publicUrl });

      // Se estiver editando um usuário existente, atualizar imediatamente
      if (userId) {
        const { error: updateError } = await db
          .from('profiles')
          .update({ avatar_url: publicUrl })
          .eq('id', userId);

        if (updateError) throw updateError;

        toast({
          title: "Avatar atualizado",
          description: "A foto de perfil foi atualizada com sucesso",
        });

        fetchUsers();
      } else {
        toast({
          title: "Avatar selecionado",
          description: "A foto será salva ao criar/atualizar o usuário",
        });
      }
    } catch (error: any) {
      toast({
        title: "Erro ao fazer upload",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setUploadingAvatar(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const q = search.trim().toLowerCase();
  const shown = users.filter((u) =>
    (!q || `${u.full_name || ""} ${u.email || ""} ${u.tenant_name || ""}`.toLowerCase().includes(q))
    && (roleFilter === "all" || u.roles.some((r) => r.role === roleFilter))
    && (tenantFilter === "all" || u.tenant_id === tenantFilter));

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Users}
        title="Usuários"
        description={seesAll ? `${users.length} usuários em todas as empresas` : `${users.length} usuários da sua empresa`}
        actions={<Button onClick={handleCreate}><Plus className="mr-2 h-4 w-4" />Novo usuário</Button>}
      />

      <div className="flex flex-col gap-3 md:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input placeholder="Buscar por nome, e-mail ou empresa…" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" />
        </div>
        <Select value={roleFilter} onValueChange={setRoleFilter}>
          <SelectTrigger className="w-full md:w-[190px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos os papéis</SelectItem>
            {Object.entries(ROLE_LABEL).filter(([k]) => (isSuperAdmin || k !== "super_admin") && !k.startsWith("platform_")).map(([k, [l]]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}
          </SelectContent>
        </Select>
        {seesAll && (
          <Select value={tenantFilter} onValueChange={setTenantFilter}>
            <SelectTrigger className="w-full md:w-[210px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas as empresas</SelectItem>
              {tenants.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
      </div>

      {shown.length === 0 ? (
        <Card>
          <CardContent className="flex h-56 flex-col items-center justify-center text-center">
            <Users className="mb-4 h-12 w-12 text-muted-foreground" />
            <p className="font-medium">{users.length === 0 ? "Nenhum usuário cadastrado" : "Nenhum usuário encontrado"}</p>
            {users.length === 0 && <Button className="mt-4" onClick={handleCreate}><Plus className="mr-2 h-4 w-4" />Criar primeiro usuário</Button>}
          </CardContent>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nome</TableHead>
                {seesAll && <TableHead>Empresa</TableHead>}
                <TableHead>Papel</TableHead>
                <TableHead>Telefone</TableHead>
                <TableHead className="w-12"><span className="sr-only">Ações</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((user) => (
                <TableRow key={user.id}>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      {user.avatar_url ? (
                        <img src={user.avatar_url} alt="" className="h-9 w-9 rounded-full object-cover" />
                      ) : (
                        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-muted text-sm font-semibold text-muted-foreground">
                          {user.full_name?.charAt(0)?.toUpperCase() || "U"}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="truncate font-medium">{user.full_name}{user.id === currentUser?.id && <span className="ml-1 text-xs font-normal text-muted-foreground">(você)</span>}</p>
                        <p className="flex items-center gap-1 truncate text-xs text-muted-foreground"><Mail className="h-3 w-3" />{user.email}</p>
                      </div>
                    </div>
                  </TableCell>
                  {seesAll && <TableCell className="text-sm">{user.tenant_name || "—"}</TableCell>}
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      {user.roles.length ? user.roles.map((r, idx) => <span key={idx}>{getRoleBadge(r.role)}</span>) : <StatusBadge label="Sem papel" tone="warning" />}
                    </div>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">{user.phone || "—"}</TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" aria-label={`Ações de ${user.full_name}`}><MoreHorizontal className="h-4 w-4" /></Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => handleEdit(user)}><Pencil className="mr-2 h-4 w-4" />Editar</DropdownMenuItem>
                        {canPlatform("suporte") && user.id !== currentUser?.id && !user.roles.some((r) => r.role === "super_admin" || r.role.startsWith("platform_")) && (
                          <DropdownMenuItem onSelect={() => enterAs({ user_id: user.id })}><LogIn className="mr-2 h-4 w-4" />Entrar como este usuário</DropdownMenuItem>
                        )}
                        {user.id !== currentUser?.id && (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => handleDeleteClick(user)}><Trash2 className="mr-2 h-4 w-4" />Excluir</DropdownMenuItem>
                          </>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {selectedUser ? "Editar Usuário" : "Novo Usuário"}
            </DialogTitle>
            <DialogDescription>
              {selectedUser
                ? "Atualize as informações do usuário"
                : "Adicione um novo usuário ao sistema"}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label>Foto de Perfil</Label>
              <div className="flex items-center gap-4">
                {formData.avatar_url ? (
                  <img 
                    src={formData.avatar_url} 
                    alt="Avatar preview"
                    className="w-20 h-20 rounded-full object-cover border-2 border-primary"
                  />
                ) : (
                  <div className="w-20 h-20 rounded-full bg-gradient-primary flex items-center justify-center text-primary-foreground font-bold text-2xl">
                    {formData.full_name?.charAt(0)?.toUpperCase() || 'U'}
                  </div>
                )}
                <div className="flex-1">
                  <Input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleAvatarUpload(e, selectedUser?.id)}
                    disabled={uploadingAvatar}
                    className="cursor-pointer"
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    {uploadingAvatar ? "Enviando..." : "PNG, JPG até 2MB"}
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="full_name">Nome Completo</Label>
              <Input
                id="full_name"
                value={formData.full_name}
                onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
                required
              />
            </div>

            {!selectedUser && (
              <>
                <div className="space-y-2">
                  <Label htmlFor="email">Email (opcional)</Label>
                  <Input
                    id="email"
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="usuario@example.com (opcional)"
                  />
                  <p className="text-xs text-muted-foreground">
                    Email é opcional. Se não fornecido, será gerado automaticamente.
                  </p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="password">Senha</Label>
                  <Input
                    id="password"
                    type="password"
                    value={formData.password}
                    onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                    required
                  />
                </div>
              </>
            )}

            <div className="space-y-2">
              <Label htmlFor="phone">Telefone</Label>
              <Input
                id="phone"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                placeholder="(00) 00000-0000"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="tenant_id">
                Empresa {!selectedUser && <span className="text-destructive">*</span>}
              </Label>
              <Select
                value={formData.tenant_id}
                onValueChange={(value) => setFormData({ ...formData, tenant_id: value, ...(value === formData.tenant_id ? {} : { channel_ids: [], access_profile_id: "" }) })}
                required={!selectedUser}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Selecione uma empresa" />
                </SelectTrigger>
                <SelectContent>
                  {tenants.map((tenant) => (
                    <SelectItem key={tenant.id} value={tenant.id}>
                      {tenant.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {!selectedUser && tenants.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  Nenhuma empresa cadastrada. Crie uma empresa primeiro.
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="role">Função</Label>
              <Select
                value={formData.role}
                onValueChange={(value) => setFormData({ ...formData, role: value })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {isSuperAdmin && <SelectItem value="super_admin">Super Admin</SelectItem>}
                  <SelectItem value="tenant_admin">Admin da Empresa</SelectItem>
                  <SelectItem value="supervisor">Supervisor</SelectItem>
                  <SelectItem value="agent">Agente</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {formData.role !== "super_admin" && formData.role !== "tenant_admin" && (
              <div className="space-y-2">
                <Label htmlFor="access_profile">Perfil de acesso</Label>
                <Select
                  value={formData.access_profile_id || "none"}
                  onValueChange={(value) => setFormData({ ...formData, access_profile_id: value === "none" ? "" : value })}
                >
                  <SelectTrigger id="access_profile">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Sem perfil (tudo o que o plano libera)</SelectItem>
                    {accessProfiles.filter((p) => p.tenant_id === formData.tenant_id).map((p) => (
                      <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">Os perfis são criados em Configurações › Usuários.</p>
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="queues">Filas de Atendimento</Label>
              <div className="border rounded-md p-4 space-y-2 max-h-48 overflow-y-auto">
                {queues.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nenhuma fila disponível</p>
                ) : (
                  queues.map((queue) => (
                    <div key={queue.id} className="flex items-center space-x-2">
                      <input
                        type="checkbox"
                        id={`queue-${queue.id}`}
                        checked={formData.queue_ids.includes(queue.id)}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setFormData({
                              ...formData,
                              queue_ids: [...formData.queue_ids, queue.id]
                            });
                          } else {
                            setFormData({
                              ...formData,
                              queue_ids: formData.queue_ids.filter(id => id !== queue.id)
                            });
                          }
                        }}
                        className="rounded border-gray-300"
                      />
                      <label
                        htmlFor={`queue-${queue.id}`}
                        className="text-sm flex items-center gap-2 cursor-pointer"
                      >
                        <div
                          className="w-3 h-3 rounded-full"
                          style={{ backgroundColor: queue.color }}
                        />
                        {queue.name}
                      </label>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="space-y-2">
              <Label>Conexões que atende</Label>
              <div className="border rounded-md p-4 space-y-2 max-h-40 overflow-y-auto">
                {channels.filter((c) => !formData.tenant_id || c.tenant_id === formData.tenant_id).length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nenhuma conexão cadastrada</p>
                ) : (
                  channels
                    .filter((c) => !formData.tenant_id || c.tenant_id === formData.tenant_id)
                    .map((channel) => (
                      <label key={channel.id} className="flex cursor-pointer items-center gap-2 text-sm">
                        <Checkbox
                          checked={formData.channel_ids.includes(channel.id)}
                          onCheckedChange={(on) =>
                            setFormData({
                              ...formData,
                              channel_ids: on
                                ? [...formData.channel_ids, channel.id]
                                : formData.channel_ids.filter((id) => id !== channel.id),
                            })
                          }
                        />
                        {channel.name} <span className="text-xs text-muted-foreground">({channel.type})</span>
                      </label>
                    ))
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Nenhuma marcada: atende todas. Marcadas: o atendente só vê as conversas dessas conexões (administrador e supervisor veem todas).
              </p>
            </div>

            {formData.queue_ids.length > 0 && (
              <>
                <div className="space-y-2">
                  <Label htmlFor="queue_role">Função nas Filas</Label>
                  <Select
                    value={formData.queue_role}
                    onValueChange={(value: any) => setFormData({ ...formData, queue_role: value })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="agent">Atendente</SelectItem>
                      <SelectItem value="supervisor">Supervisor</SelectItem>
                      <SelectItem value="admin">Administrador</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex items-center space-x-2">
                  <input
                    type="checkbox"
                    id="can_takeover_ai"
                    checked={formData.can_takeover_ai}
                    onChange={(e) => setFormData({ ...formData, can_takeover_ai: e.target.checked })}
                    className="rounded border-gray-300"
                  />
                  <Label htmlFor="can_takeover_ai" className="cursor-pointer">
                    Pode assumir conversas do ChatGPT
                  </Label>
                </div>
              </>
            )}

            <div className="flex gap-2 justify-end">
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit">
                {selectedUser ? "Atualizar" : "Criar"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar exclusão</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir o usuário <strong>{userToDelete?.full_name}</strong>?
              Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>Excluir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};