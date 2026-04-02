import { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";

interface UserPermissionsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
  userName: string;
  tenantId?: string | null;
  onSuccess?: () => void;
}

const AVAILABLE_PERMISSIONS = [
  { id: "dashboard", label: "Dashboard", description: "Visualizar painel principal" },
  { id: "tickets", label: "Tickets", description: "Gerenciar atendimentos" },
  { id: "contacts", label: "Contatos", description: "Gerenciar contatos" },
  { id: "channels", label: "Canais", description: "Configurar canais de atendimento" },
  { id: "queues", label: "Filas", description: "Gerenciar filas" },
  { id: "crm", label: "CRM", description: "Acessar Kanban/CRM" },
  { id: "internal_chat", label: "Chat Interno", description: "Chat entre equipes" },
  { id: "reports", label: "Relatórios", description: "Ver relatórios e métricas" },
  { id: "broadcast", label: "Disparos em Massa", description: "Enviar mensagens em massa" },
  { id: "users", label: "Usuários", description: "Gerenciar usuários" },
  { id: "settings", label: "Configurações", description: "Configurações do tenant" },
  { id: "products", label: "Produtos", description: "Gerenciar catálogo de produtos" },
  { id: "service_orders", label: "Ordens de Serviço", description: "Gerenciar OS" },
  { id: "calendar", label: "Agenda", description: "Acessar calendário" },
];

export function UserPermissionsDialog({
  open,
  onOpenChange,
  userId,
  userName,
  tenantId,
  onSuccess,
}: UserPermissionsDialogProps) {
  const { toast } = useToast();
  const { user, effectiveTenantId } = useAuth();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [permissions, setPermissions] = useState<Record<string, boolean>>({});

  const resolvedTenantId = tenantId || effectiveTenantId;

  // Load existing permissions from DB
  useEffect(() => {
    if (!open || !userId) return;
    const load = async () => {
      setLoading(true);
      try {
        const { data, error } = await supabase
          .from("user_permissions")
          .select("permission_key, granted")
          .eq("user_id", userId);

        if (error) throw error;

        const perms: Record<string, boolean> = {};
        (data || []).forEach((p: any) => {
          perms[p.permission_key] = p.granted;
        });
        setPermissions(perms);
      } catch (e: any) {
        console.error("Error loading permissions:", e);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [open, userId]);

  const handleToggle = (permissionId: string) => {
    setPermissions((prev) => ({
      ...prev,
      [permissionId]: !prev[permissionId],
    }));
  };

  const handleSelectAll = () => {
    const allGranted = AVAILABLE_PERMISSIONS.every(p => permissions[p.id]);
    const newPerms: Record<string, boolean> = {};
    AVAILABLE_PERMISSIONS.forEach(p => { newPerms[p.id] = !allGranted; });
    setPermissions(newPerms);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      // Delete existing permissions for this user+tenant
      await supabase
        .from("user_permissions")
        .delete()
        .eq("user_id", userId)
        .eq("tenant_id", resolvedTenantId || '');

      // Insert new permissions
      const rows = AVAILABLE_PERMISSIONS
        .filter(p => permissions[p.id] !== undefined)
        .map(p => ({
          user_id: userId,
          tenant_id: resolvedTenantId,
          permission_key: p.id,
          granted: permissions[p.id] || false,
          granted_by: user?.id,
        }));

      if (rows.length > 0) {
        const { error } = await supabase
          .from("user_permissions")
          .insert(rows);
        if (error) throw error;
      }

      toast({
        title: "Permissões atualizadas",
        description: `Permissões de ${userName} foram salvas com sucesso.`,
      });

      onSuccess?.();
      onOpenChange(false);
    } catch (error: any) {
      toast({
        title: "Erro ao atualizar permissões",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Gerenciar Permissões</DialogTitle>
          <DialogDescription>
            Configure as permissões de acesso para {userName}
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <>
            <div className="flex justify-end mb-2">
              <Button variant="outline" size="sm" onClick={handleSelectAll}>
                {AVAILABLE_PERMISSIONS.every(p => permissions[p.id]) ? "Desmarcar Todos" : "Selecionar Todos"}
              </Button>
            </div>

            <div className="space-y-3 py-2">
              {AVAILABLE_PERMISSIONS.map((perm) => (
                <div
                  key={perm.id}
                  className="flex items-start space-x-3 p-3 rounded-lg border hover:bg-muted/50 transition-colors"
                >
                  <Checkbox
                    id={perm.id}
                    checked={permissions[perm.id] || false}
                    onCheckedChange={() => handleToggle(perm.id)}
                  />
                  <div className="flex-1">
                    <Label
                      htmlFor={perm.id}
                      className="text-sm font-medium cursor-pointer"
                    >
                      {perm.label}
                    </Label>
                    <p className="text-xs text-muted-foreground">{perm.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        <div className="flex gap-2 justify-end">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancelar
          </Button>
          <Button onClick={handleSave} disabled={saving || loading}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Salvar Permissões
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
