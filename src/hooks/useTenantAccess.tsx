 import { useState, useEffect, useCallback } from "react";
 import { supabase } from "@/integrations/supabase/client";
 import { useAuth } from "@/hooks/useAuth";
 
 interface TenantAccessState {
   tenantId: string | null;
   tenants: { id: string; name: string }[];
   selectedTenantId: string;
   loading: boolean;
   isSuperAdmin: boolean;
   hasAccess: boolean;
   setSelectedTenantId: (id: string) => void;
   refreshTenants: () => Promise<void>;
 }
 
 /**
  * Hook para gerenciar acesso a tenants de forma consistente
  * Super Admin pode acessar qualquer tenant selecionando-o
  * Usuários normais só veem seu próprio tenant
  */
 export function useTenantAccess(): TenantAccessState {
   const { user, roles, isSuperAdmin } = useAuth();
   const [tenants, setTenants] = useState<{ id: string; name: string }[]>([]);
   const [selectedTenantId, setSelectedTenantId] = useState<string>("");
   const [loading, setLoading] = useState(true);
 
   // Tenant do usuário normal (da role)
   const userTenantId = roles.find(r => r.tenant_id)?.tenant_id || null;
 
   // Tenant efetivo (Super Admin pode escolher, usuário normal usa o próprio)
   const effectiveTenantId = isSuperAdmin ? selectedTenantId : userTenantId;
 
   const loadTenants = useCallback(async () => {
     if (!isSuperAdmin) {
       setLoading(false);
       return;
     }
 
     try {
       const { data, error } = await supabase
         .from("tenants")
         .select("id, name")
         .order("name");
 
       if (error) throw error;
 
       setTenants(data || []);
 
       // Se nenhum tenant selecionado, selecionar o primeiro
       if (!selectedTenantId && data && data.length > 0) {
         setSelectedTenantId(data[0].id);
       }
     } catch (error) {
       console.error("Error loading tenants:", error);
     } finally {
       setLoading(false);
     }
   }, [isSuperAdmin, selectedTenantId]);
 
   useEffect(() => {
     if (user) {
       if (isSuperAdmin) {
         loadTenants();
       } else {
         setLoading(false);
       }
     }
   }, [user, isSuperAdmin, loadTenants]);
 
   return {
     tenantId: effectiveTenantId,
     tenants,
     selectedTenantId,
     loading,
     isSuperAdmin,
     hasAccess: isSuperAdmin || !!userTenantId,
     setSelectedTenantId,
     refreshTenants: loadTenants,
   };
 }