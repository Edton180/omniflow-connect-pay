import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { PageHeader } from "@/components/layout/PageHeader";
import { StatusBadge } from "@/components/common/StatusBadge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { Building2, Plus, Pencil, Trash2, Loader2, Search, Download, MoreHorizontal, Users, LogIn } from "lucide-react";
import { enterAs } from "./Impersonation";
import { TenantDialogWithUser } from "./TenantDialogWithUser";
import { TenantUsersList } from './TenantUsersList';
import { TenantFeatureOverrides } from "./TenantFeatureOverrides";
import { AppLayout } from "@/components/layout/AppLayout";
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

export const TenantManagement = () => {
  const { canPlatform } = useAuth();
  const { toast } = useToast();
  const [tenants, setTenants] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedTenant, setSelectedTenant] = useState<any>(null);
  const [viewingTenant, setViewingTenant] = useState<any>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [tenantToDelete, setTenantToDelete] = useState<any>(null);

  const fetchTenants = async () => {
    setLoading(true);
    try {
      const { data, error } = await db
        .from("tenants")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) throw error;
      
      // Contagem de usuários de todas as empresas numa consulta só
      const { data: profs } = await db.from("profiles").select("tenant_id");
      const perTenant: Record<string, number> = {};
      (profs || []).forEach((p: { tenant_id: string | null }) => { if (p.tenant_id) perTenant[p.tenant_id] = (perTenant[p.tenant_id] || 0) + 1; });
      const tenantsWithUserCount = (data || []).map((tenant) => ({ ...tenant, current_user_count: perTenant[tenant.id] || 0 }));

      setTenants(tenantsWithUserCount);
    } catch (error: any) {
      toast({
        title: "Erro ao carregar empresas",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTenants();
  }, []);

  const handleCreate = () => {
    setSelectedTenant(null);
    setDialogOpen(true);
  };

  const handleEdit = (tenant: any) => {
    setSelectedTenant(tenant);
    setDialogOpen(true);
  };

  const handleViewUsers = (tenant: any) => {
    setViewingTenant(tenant);
  };

  const handleDeleteClick = (tenant: any) => {
    setTenantToDelete(tenant);
    setDeleteDialogOpen(true);
  };

  const handleDelete = async () => {
    if (!tenantToDelete) return;

    try {
      const { error } = await db
        .from("tenants")
        .delete()
        .eq("id", tenantToDelete.id);

      if (error) throw error;

      toast({
        title: "Empresa excluída",
        description: "A empresa foi excluída.",
      });

      fetchTenants();
    } catch (error: any) {
      toast({
        title: "Erro ao excluir empresa",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setDeleteDialogOpen(false);
      setTenantToDelete(null);
    }
  };

  const filteredTenants = tenants.filter(tenant => {
    const matchesSearch = tenant.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          tenant.slug.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesStatus = statusFilter === "all" || tenant.subscription_status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const handleExportCSV = () => {
    const headers = ["Nome", "Slug", "Status", "Ativo", "Usuários", "Max Usuários", "Max Tickets"];
    const rows = filteredTenants.map(t => [
      t.name, t.slug, t.subscription_status, t.is_active ? "Sim" : "Não",
      t.current_user_count || 0, t.max_users, t.max_tickets
    ]);
    const csv = [headers.join(","), ...rows.map(r => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `empresas_${new Date().toISOString().split("T")[0]}.csv`;
    a.click();
    toast({ title: "CSV exportado com sucesso" });
  };

  return (
    <AppLayout>
      <div className="space-y-6 p-6">
        <PageHeader
          icon={Building2}
          title={viewingTenant ? `Usuários de ${viewingTenant.name}` : "Empresas"}
          description={viewingTenant ? "Usuários e funcionalidades desta empresa" : `${tenants.length} empresas cadastradas`}
          actions={viewingTenant ? (
            <Button variant="outline" onClick={() => setViewingTenant(null)}>Voltar para empresas</Button>
          ) : (
            <>
              <Button variant="outline" onClick={handleExportCSV}><Download className="mr-2 h-4 w-4" />Exportar</Button>
              <Button onClick={handleCreate}><Plus className="mr-2 h-4 w-4" />Nova empresa</Button>
            </>
          )}
        />

        {!viewingTenant && (
          <div className="flex flex-col gap-3 md:flex-row">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input placeholder="Buscar por nome ou endereço (slug)…" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="pl-10" />
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-full md:w-[180px]"><SelectValue placeholder="Situação" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas as situações</SelectItem>
                <SelectItem value="active">Ativa</SelectItem>
                <SelectItem value="trial">Em teste</SelectItem>
                <SelectItem value="expired">Vencida</SelectItem>
                <SelectItem value="suspended">Suspensa</SelectItem>
                <SelectItem value="cancelled">Cancelada</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}

        {viewingTenant ? (
          <div className="space-y-6">
            <TenantUsersList tenantId={viewingTenant.id} tenantName={viewingTenant.name} />
            {/* Módulos liberados só para esta empresa (o menu e as telas respeitam: useFeatureAccess) */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Funcionalidades desta empresa</CardTitle>
                <CardDescription>Liga ou desliga módulos só para {viewingTenant.name}, por cima do que o plano inclui.</CardDescription>
              </CardHeader>
              <CardContent>
                <TenantFeatureOverrides tenantId={viewingTenant.id} />
              </CardContent>
            </Card>
          </div>
        ) : loading ? (
          <div className="flex h-64 items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
        ) : filteredTenants.length === 0 ? (
          <Card>
            <CardContent className="flex h-64 flex-col items-center justify-center text-center">
              <Building2 className="mb-4 h-12 w-12 text-muted-foreground" />
              <p className="font-medium">{tenants.length === 0 ? "Nenhuma empresa cadastrada" : "Nenhuma empresa encontrada"}</p>
              <p className="mb-4 text-sm text-muted-foreground">{tenants.length === 0 ? "Comece criando a primeira empresa." : "Tente outra busca ou situação."}</p>
              {tenants.length === 0 && <Button onClick={handleCreate}><Plus className="mr-2 h-4 w-4" />Criar primeira empresa</Button>}
            </CardContent>
          </Card>
        ) : (
          <Card className="overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Empresa</TableHead>
                  <TableHead>Situação</TableHead>
                  <TableHead className="text-right">Usuários</TableHead>
                  <TableHead className="text-right">Limite de atendimentos</TableHead>
                  <TableHead>Criada em</TableHead>
                  <TableHead className="w-12"><span className="sr-only">Ações</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredTenants.map((tenant) => {
                  // Empresa do dono do sistema: sem limites
                  const master = tenant.slug === "master-admin";
                  const full = !master && tenant.max_users && (tenant.current_user_count || 0) >= tenant.max_users;
                  return (
                    <TableRow key={tenant.id} className="cursor-pointer" onClick={() => handleViewUsers(tenant)}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          {tenant.logo_url ? (
                            <img src={tenant.logo_url} alt="" className="h-9 w-9 rounded-md object-cover" />
                          ) : (
                            <div className="flex h-9 w-9 items-center justify-center rounded-md bg-muted text-sm font-semibold text-muted-foreground">
                              {String(tenant.name || "?").slice(0, 1).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="truncate font-medium">{tenant.name}</p>
                            <p className="truncate text-xs text-muted-foreground">@{tenant.slug}{master && " · dono do sistema"}</p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        {tenant.is_active === false
                          ? <StatusBadge label="Desativada" tone="neutral" />
                          : <StatusBadge status={tenant.subscription_status} />}
                      </TableCell>
                      <TableCell className={`text-right tabular-nums ${full ? "font-semibold text-amber-700 dark:text-amber-400" : ""}`}>
                        {tenant.current_user_count || 0} / {master ? "Ilimitado" : tenant.max_users ?? "∞"}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{master ? "Ilimitado" : tenant.max_tickets ?? "∞"}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{tenant.created_at ? new Date(tenant.created_at).toLocaleDateString("pt-BR") : "—"}</TableCell>
                      <TableCell onClick={(e) => e.stopPropagation()}>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" aria-label={`Ações de ${tenant.name}`}><MoreHorizontal className="h-4 w-4" /></Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            {canPlatform("suporte") && <DropdownMenuItem onSelect={() => enterAs({ tenant_id: tenant.id })}><LogIn className="mr-2 h-4 w-4" />Entrar na empresa</DropdownMenuItem>}
                            <DropdownMenuItem onSelect={() => handleViewUsers(tenant)}><Users className="mr-2 h-4 w-4" />Usuários e funcionalidades</DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => handleEdit(tenant)}><Pencil className="mr-2 h-4 w-4" />Editar</DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => handleDeleteClick(tenant)}><Trash2 className="mr-2 h-4 w-4" />Excluir</DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Card>
        )}
      </div>

      <TenantDialogWithUser
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        tenant={selectedTenant}
        onSuccess={fetchTenants}
      />

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar exclusão</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir a empresa <strong>{tenantToDelete?.name}</strong>?
              Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>Excluir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppLayout>
  );
};
