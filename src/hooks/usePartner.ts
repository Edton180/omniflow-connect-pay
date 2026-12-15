/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Revenda: a empresa parceira que o usuário administra (se houver) e a empresa-cliente em que ele entrou.
 */
import { useQuery } from "@tanstack/react-query";
import { db } from "@/lib/db";
import { useAuth } from "@/hooks/useAuth";

export function usePartner() {
  const { user, ownRoles, isSuperAdmin, partnerClientId, enterPartnerClient } = useAuth();
  const adminTenants = ownRoles.filter((r) => r.role === "tenant_admin" && r.tenant_id).map((r) => r.tenant_id as string);

  const { data } = useQuery({
    queryKey: ["partner-tenant", user?.id, adminTenants.join(",")],
    queryFn: async () => {
      const { data } = await db.from("tenants").select("id, name, is_partner").in("id", adminTenants).eq("is_partner", true).limit(1).maybeSingle();
      return (data ?? null) as { id: string; name: string } | null;
    },
    enabled: !!user && !isSuperAdmin && adminTenants.length > 0,
    staleTime: 5 * 60 * 1000,
  });

  const { data: client } = useQuery({
    queryKey: ["partner-client", partnerClientId],
    queryFn: async () => {
      const { data } = await db.from("tenants").select("id, name").eq("id", partnerClientId).maybeSingle();
      return (data ?? null) as { id: string; name: string } | null;
    },
    enabled: !!partnerClientId,
  });

  return { partner: data ?? null, client: client ?? null, partnerClientId, enterPartnerClient };
}
