/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Seletor de empresa para o super admin nas telas que trabalham com uma empresa por vez
 * (disparo em massa, mensagens agendadas). Sem ele, a tela mostrava só a primeira empresa
 * da lista e parecia não reconhecer os contatos e os canais das outras.
 */
import { TenantSelector } from "./TenantSelector";
import { useTenantAccess } from "@/hooks/useTenantAccess";

export function SuperAdminTenantBar({ className = "" }: { className?: string }) {
  const { isSuperAdmin, tenants, tenantId, setSelectedTenantId } = useTenantAccess();
  if (!isSuperAdmin || tenants.length < 2) return null;
  return (
    <div className={`flex flex-wrap items-center gap-2 rounded-md border bg-muted/40 p-2 text-xs text-muted-foreground ${className}`} data-testid="tenant-bar">
      <TenantSelector tenants={tenants} value={tenantId} onChange={setSelectedTenantId} />
      <span>Contatos e canais abaixo são desta empresa.</span>
    </div>
  );
}
