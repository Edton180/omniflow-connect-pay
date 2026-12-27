import { useState, useEffect, useCallback } from "react";
import { db } from "@/lib/db";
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

// Storage key for persisting tenant selection
const TENANT_SELECTION_KEY = 'omniflow_selected_tenant';

/**
 * Hook para gerenciar acesso a tenants de forma consistente
 * Super Admin pode acessar qualquer tenant selecionando-o
 * Usuários normais só veem seu próprio tenant
 * 
 * Uses effectiveTenantId from useAuth as the source of truth,
 * ensuring SuperAdmin always has a tenant context.
 */
export function useTenantAccess(): TenantAccessState {
  const { user, roles, isSuperAdmin, effectiveTenantId, partnerClientId, setSelectedTenantId: setAuthTenantId } = useAuth();
  const [tenants, setTenants] = useState<{ id: string; name: string }[]>([]);
  const [selectedTenantId, setSelectedTenantIdState] = useState<string>("");
  const [loading, setLoading] = useState(true);

  // Tenant do usuário normal (da role). Quem está em mais de uma empresa usa a empresa ativa (perfil), não o 1º papel.
  const userTenantId = effectiveTenantId || roles.find(r => r.tenant_id)?.tenant_id || null;

  // Tenant efetivo - ALWAYS use effectiveTenantId from useAuth for consistency
  const resolvedTenantId = isSuperAdmin 
    ? (selectedTenantId || effectiveTenantId) 
    : (partnerClientId || userTenantId || effectiveTenantId);

  // Persist tenant selection for Super Admin and sync with useAuth
  const setSelectedTenantId = useCallback((id: string) => {
    setSelectedTenantIdState(id);
    if (isSuperAdmin && setAuthTenantId) {
      setAuthTenantId(id);
    }
    if (id) {
      try {
        localStorage.setItem(TENANT_SELECTION_KEY, id);
      } catch (e) {
        // Ignore localStorage errors
      }
    }
  }, [isSuperAdmin, setAuthTenantId]);

  const loadTenants = useCallback(async () => {
    if (!isSuperAdmin) {
      setLoading(false);
      return;
    }

    try {
      const { data, error } = await db
        .from("tenants")
        .select("id, name")
        .order("name");

      if (error) throw error;

      setTenants(data || []);

      // Try to restore previous selection
      const savedTenantId = localStorage.getItem(TENANT_SELECTION_KEY);
      const validSavedTenant = data?.find(t => t.id === savedTenantId);

      if (validSavedTenant) {
        setSelectedTenantIdState(savedTenantId!);
      } else if (!selectedTenantId && data && data.length > 0) {
        // Use effectiveTenantId from useAuth if available, otherwise first tenant
        const defaultId = effectiveTenantId && data.find(t => t.id === effectiveTenantId)
          ? effectiveTenantId
          : data[0].id;
        setSelectedTenantIdState(defaultId);
        localStorage.setItem(TENANT_SELECTION_KEY, defaultId);
      }
    } catch (error) {
      console.error("Error loading tenants:", error);
    } finally {
      setLoading(false);
    }
  }, [isSuperAdmin, selectedTenantId, effectiveTenantId]);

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
    tenantId: resolvedTenantId,
    tenants,
    selectedTenantId,
    loading,
    isSuperAdmin,
    hasAccess: isSuperAdmin || !!userTenantId || !!effectiveTenantId,
    setSelectedTenantId,
    refreshTenants: loadTenants,
  };
}
