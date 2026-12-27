import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { db } from "@/lib/db";
import { logger } from '@/lib/logger';
import type { AuthUser as User, AuthSession as Session } from '@/lib/db';

export type UserRole = 'super_admin' | 'tenant_admin' | 'supervisor' | 'manager' | 'agent' | 'user';

const SUPER_ADMIN_TENANT_KEY = 'omniflow_sa_tenant';
/** Revenda: empresa-cliente em que o administrador do parceiro entrou (Meus clientes › Entrar). */
export const PARTNER_CLIENT_KEY = 'omniflow_partner_client';

export interface UserProfile {
  id: string;
  tenant_id: string | null;
  full_name: string;
  avatar_url: string | null;
  phone: string | null;
  /** Disparos em massa: full, creator ou none (vazio: padrão do papel). */
  campaign_access?: string | null;
}

/**
 * Perfil e papéis são lidos uma vez e compartilhados por todas as telas/componentes
 * que usam useAuth ao mesmo tempo (antes cada um fazia as suas consultas).
 */
const profileShared = new Map<string, { at: number; p: Promise<{ profileData: any; rolesData: any[] }> }>();
export const invalidateProfileCache = () => profileShared.clear();
const loadProfileShared = (userId: string, force = false) => {
  const hit = profileShared.get(userId);
  if (!force && hit && Date.now() - hit.at < 10000) return hit.p;
  const p = (async () => {
    const [{ data: profileData, error: profileError }, { data: rolesData, error: rolesError }] = await Promise.all([
      db.from('profiles').select('*').eq('id', userId).maybeSingle(),
      db.from('user_roles').select('role, tenant_id').eq('user_id', userId),
    ]);
    if (profileError) logger.warn('Error fetching profile (non-fatal):', profileError);
    if (rolesError) logger.warn('Error fetching roles (non-fatal):', rolesError);
    return { profileData, rolesData: rolesData || [] };
  })();
  p.catch(() => profileShared.delete(userId));
  profileShared.set(userId, { at: Date.now(), p });
  return p;
};

// Session persistence key
const SESSION_CACHE_KEY = 'omniflow_session_cache';

export const useAuth = () => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [roles, setRoles] = useState<{ role: string; tenant_id: string | null }[]>([]);
  const [authLoading, setAuthLoading] = useState(true);
  const [tenantResolving, setTenantResolving] = useState(false);
  const [superAdminTenantId, setSuperAdminTenantId] = useState<string | null>(() => {
    try { return localStorage.getItem(SUPER_ADMIN_TENANT_KEY); } catch { return null; }
  });
  const [partnerClientId, setPartnerClientId] = useState<string | null>(() => {
    try { return localStorage.getItem(PARTNER_CLIENT_KEY); } catch { return null; }
  });
  
  // Refs to prevent race conditions
  const mountedRef = useRef(true);
  const fetchingRef = useRef(false);
  const checkedTenantRef = useRef<string | null>(null);
  const sessionRef = useRef<Session | null>(null);
  const lastFetchRef = useRef<number>(0);
  const signingOutRef = useRef(false);
  
  // Retry configuration
  const MAX_RETRIES = 3;
  const RETRY_DELAY = 1000;

  // Fetch profile with retry logic - NEVER triggers logout on error
  const fetchProfile = useCallback(async (userId: string, retryCount = 0): Promise<boolean> => {
    const now = Date.now();
    if (now - lastFetchRef.current < 2000 && retryCount === 0) {
      return true;
    }

    if (fetchingRef.current) {
      return false;
    }

    fetchingRef.current = true;
    lastFetchRef.current = now;

    try {
      const { profileData, rolesData } = await loadProfileShared(userId, retryCount > 0);

      if (mountedRef.current) {
        setProfile(profileData || null);
        setRoles(rolesData || []);
      }

      return true;
    } catch (error) {
      logger.warn('Exception fetching profile (non-fatal):', error);

      if (retryCount < MAX_RETRIES && mountedRef.current) {
        const delay = RETRY_DELAY * Math.pow(2, retryCount);
        await new Promise((resolve) => setTimeout(resolve, delay));
        if (mountedRef.current) {
          return fetchProfile(userId, retryCount + 1);
        }
      }

      return false;
    } finally {
      fetchingRef.current = false;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    
    // Initialize session
    const initSession = async () => {
      try {
        const { data: { session: currentSession } } = await db.auth.getSession();

        if (!mountedRef.current) return;

        if (currentSession) {
          sessionRef.current = currentSession;
          setSession(currentSession);
          setUser(currentSession.user);

          try {
            localStorage.setItem(SESSION_CACHE_KEY, JSON.stringify({
              userId: currentSession.user.id,
              email: currentSession.user.email,
              timestamp: Date.now()
            }));
          } catch {
            // armazenamento local indisponível (modo privado)
          }

          await fetchProfile(currentSession.user.id);
        }
      } catch (error) {
        logger.warn('Error getting session (non-fatal):', error);
      } finally {
        if (mountedRef.current) {
          setAuthLoading(false);
        }
      }
    };
    
    initSession();
    
    // Set up auth state listener
    const { data: { subscription } } = db.auth.onAuthStateChange(
      (event, newSession) => {
        if (!mountedRef.current) return;
        
        logger.info('Auth state changed:', event);
        
        // Update session ref
        sessionRef.current = newSession;
        
        switch (event) {
          case 'SIGNED_OUT':
            // Only clear state on explicit sign out
            setSession(null);
            setUser(null);
            setProfile(null);
            setRoles([]);
            setAuthLoading(false);
            try {
              localStorage.removeItem(SESSION_CACHE_KEY);
            } catch (e) {}
            break;
            
          case 'SIGNED_IN':
          case 'TOKEN_REFRESHED':
            setSession(newSession);
            setUser(newSession?.user ?? null);

            if (newSession?.user) {
              setAuthLoading(true);
              setTimeout(async () => {
                if (mountedRef.current && newSession?.user) {
                  await fetchProfile(newSession.user.id);
                  if (mountedRef.current) setAuthLoading(false);
                }
              }, 100);
            } else {
              setAuthLoading(false);
            }
            break;
            
          case 'INITIAL_SESSION':
            // Already handled by initSession
            break;
            
          default:
            setSession(newSession);
            setUser(newSession?.user ?? null);

            if (newSession?.user) {
              setAuthLoading(true);
              setTimeout(async () => {
                if (mountedRef.current && newSession?.user) {
                  await fetchProfile(newSession.user.id);
                  if (mountedRef.current) setAuthLoading(false);
                }
              }, 100);
            } else {
              setAuthLoading(false);
            }
        }
      }
    );

    return () => {
      mountedRef.current = false;
      subscription.unsubscribe();
    };
  }, [fetchProfile]);

  const signUp = async (email: string, password: string, fullName: string, company?: Record<string, unknown>) => {
    // O servidor cria o login e, no cadastro completo, a empresa em período de teste
    const { data: functionData, error: functionError } = await db.functions.invoke('signup-user', {
      body: { email, password, full_name: fullName, ...(company || {}) },
    });

    if (functionError || !functionData?.success) {
      logger.error('Signup error:', functionError || functionData);
      return {
        data: null,
        error: { message: functionError?.message || functionData?.error?.message || functionData?.error || 'Não foi possível criar a conta', code: (functionError as any)?.code } as any,
      };
    }

    if (functionData.verification_required) {
      return { data: { user: null, session: null, verification_required: true, message: functionData.message }, error: null };
    }

    if (functionData.session) {
      setSession(functionData.session);
      setUser(functionData.user);
      if (functionData.user?.id) {
        setTimeout(() => fetchProfile(functionData.user.id), 100);
      }
    }

    return { data: { user: functionData.user, session: functionData.session }, error: null };
  };

  const signIn = async (email: string, password: string) => {
    const { data, error } = await db.auth.signInWithPassword({
      email,
      password,
    });
    return { data, error };
  };

  // CRITICAL: Only clear storage on EXPLICIT user logout with protection
  const signOut = useCallback(async () => {
    // Prevent multiple simultaneous sign-out attempts
    if (signingOutRef.current) {
      return;
    }
    
    signingOutRef.current = true;
    
    try {
      // Clear local state first
      setSession(null);
      setUser(null);
      setProfile(null);
      setRoles([]);
      
      // Clear session cache
      try {
        localStorage.removeItem(PARTNER_CLIENT_KEY);
        localStorage.removeItem(SESSION_CACHE_KEY);
      } catch (e) {
        // Ignore localStorage errors
      }
      
      // Encerra a sessão no servidor
      await db.auth.signOut();
      
      // Small delay to ensure state is cleared
      await new Promise(resolve => setTimeout(resolve, 100));
      
      // Use replace to prevent back-navigation issues
      window.location.replace('/auth');
    } catch (error) {
      logger.error('Error signing out:', error);
      // Force redirect anyway - even on error, redirect
      window.location.replace('/auth');
    } finally {
      signingOutRef.current = false;
    }
  }, []);

  // Quem trabalha em mais de uma empresa: valem só os papéis da empresa ativa (a do perfil)
  const activeRoles = useMemo(() => {
    const tenants = new Set(roles.map((r) => r.tenant_id).filter(Boolean));
    if (tenants.size < 2 || !profile?.tenant_id) return roles;
    return roles.filter((r) => r.role === 'super_admin' || !r.tenant_id || r.tenant_id === profile.tenant_id);
  }, [roles, profile?.tenant_id]);

  const hasRole = useCallback((role: UserRole) => {
    return activeRoles.some(r => r.role === role);
  }, [activeRoles]);

  const isSuperAdmin = hasRole('super_admin');

  // Áreas da plataforma que o super admin liberou para esta pessoa da Empresa Master (papéis platform_*)
  const platformAreas = useMemo(
    () => (isSuperAdmin ? [] : activeRoles.filter((r) => r.role.startsWith('platform_')).map((r) => r.role.slice(9))),
    [isSuperAdmin, activeRoles],
  );
  const canPlatform = useCallback((area: string) => isSuperAdmin || platformAreas.includes(area), [isSuperAdmin, platformAreas]);

  // Revenda: só vale se o servidor deixa este usuário ver a empresa-cliente (senão, esquece)
  useEffect(() => {
    // Sem os papéis carregados ainda, não dá para conferir (antes apagava a escolha logo depois de Entrar)
    if (!user || !partnerClientId || isSuperAdmin || roles.length === 0) return;
    let cancelled = false;
    db.from('tenants').select('id, parent_tenant_id').eq('id', partnerClientId).maybeSingle().then(({ data, error }) => {
      // Erro (ex.: a consulta cortada pela recarga logo depois de Entrar) não é resposta: antes apagava a escolha
      if (cancelled || error) return;
      const own = roles.map((r) => r.tenant_id);
      if (!data || !data.parent_tenant_id || !own.includes(data.parent_tenant_id)) {
        try { localStorage.removeItem(PARTNER_CLIENT_KEY); } catch {}
        setPartnerClientId(null);
      }
    });
    return () => { cancelled = true; };
  }, [user, partnerClientId, isSuperAdmin, roles]);

  // Auto-resolve tenant for super admin
  useEffect(() => {
    if (!isSuperAdmin || !user) return;
    // A empresa guardada no navegador pode ter sido apagada ou desativada (ou o banco reinstalado):
    // confere uma vez antes de usar, senão as telas da empresa quebram com empresa nula.
    if (superAdminTenantId && checkedTenantRef.current === superAdminTenantId) return;

    setTenantResolving(true);
    const loadSuperAdminTenant = async () => {
      try {
        const saved = superAdminTenantId || localStorage.getItem(SUPER_ADMIN_TENANT_KEY);
        if (saved) {
          const { data: exists } = await db
            .from('tenants').select('id').eq('id', saved).eq('is_active', true).maybeSingle();
          if (exists) {
            checkedTenantRef.current = saved;
            if (saved !== superAdminTenantId) setSuperAdminTenantId(saved);
            return;
          }
        }
        // Fallback: pick first active tenant
        const { data: first } = await db
          .from('tenants').select('id').eq('is_active', true).order('name').limit(1).maybeSingle();
        if (first) {
          checkedTenantRef.current = first.id;
          setSuperAdminTenantId(first.id);
          try { localStorage.setItem(SUPER_ADMIN_TENANT_KEY, first.id); } catch {}
        } else if (superAdminTenantId) {
          setSuperAdminTenantId(null);
          try { localStorage.removeItem(SUPER_ADMIN_TENANT_KEY); } catch {}
        }
      } catch (e) {
        logger.warn('Error loading super admin tenant:', e);
      } finally {
        if (mountedRef.current) setTenantResolving(false);
      }
    };
    loadSuperAdminTenant();
  }, [isSuperAdmin, user, superAdminTenantId]);

  // effectiveTenantId: for super admin use selected tenant, for regular users use profile tenant
  const effectiveTenantId = useMemo(() => {
    if (isSuperAdmin) return superAdminTenantId;
    if (partnerClientId) return partnerClientId;
    // Regular user: check profile first, then roles
    if (profile?.tenant_id) return profile.tenant_id;
    const roleTenant = roles.find(r => r.tenant_id)?.tenant_id;
    return roleTenant || null;
  }, [isSuperAdmin, superAdminTenantId, partnerClientId, profile?.tenant_id, roles]);

  // Dentro de uma empresa-cliente, as telas que leem a empresa do perfil ou do papel também usam o cliente
  const clientProfile = useMemo(
    () => (partnerClientId && !isSuperAdmin && profile ? { ...profile, tenant_id: partnerClientId } : profile),
    [partnerClientId, isSuperAdmin, profile],
  );
  const clientRoles = useMemo(
    () => (partnerClientId && !isSuperAdmin ? [{ role: 'tenant_admin', tenant_id: partnerClientId }, ...roles] : roles),
    [partnerClientId, isSuperAdmin, roles],
  );

  const setSelectedTenantId = useCallback((id: string) => {
    setSuperAdminTenantId(id);
    try { localStorage.setItem(SUPER_ADMIN_TENANT_KEY, id); } catch {}
  }, []);

  const refetchProfile = useCallback(() => {
    if (user) {
      invalidateProfileCache();
      return fetchProfile(user.id);
    }
    return Promise.resolve();
  }, [user, fetchProfile]);

  // Combined loading: auth loading OR tenant resolving for super admin
  const loading = authLoading || (isSuperAdmin && tenantResolving);

  /** Revenda: entra numa empresa-cliente (ou volta para a própria com null) e recarrega as telas. */
  const enterPartnerClient = useCallback((id: string | null) => {
    try {
      if (id) localStorage.setItem(PARTNER_CLIENT_KEY, id);
      else localStorage.removeItem(PARTNER_CLIENT_KEY);
    } catch {}
    setPartnerClientId(id);
    window.location.assign(id ? '/dashboard' : '/partner/clients');
  }, []);

  return {
    user,
    session,
    profile: clientProfile,
    roles: clientRoles,
    ownRoles: roles,
    partnerClientId: isSuperAdmin ? null : partnerClientId,
    enterPartnerClient,
    loading,
    signUp,
    signIn,
    signOut,
    hasRole,
    isSuperAdmin,
    platformAreas,
    canPlatform,
    refetchProfile,
    effectiveTenantId,
    setSelectedTenantId,
  };
};
