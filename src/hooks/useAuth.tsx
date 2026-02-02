import { useState, useEffect, useRef, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { logger } from '@/lib/logger';
import type { User, Session } from '@supabase/supabase-js';

export type UserRole = 'super_admin' | 'tenant_admin' | 'manager' | 'agent' | 'user';

export interface UserProfile {
  id: string;
  tenant_id: string | null;
  full_name: string;
  avatar_url: string | null;
  phone: string | null;
}

// Session persistence key
const SESSION_CACHE_KEY = 'omniflow_session_cache';

export const useAuth = () => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [roles, setRoles] = useState<{ role: string; tenant_id: string | null }[]>([]);
  const [loading, setLoading] = useState(true);
  
  // Refs to prevent race conditions
  const mountedRef = useRef(true);
  const fetchingRef = useRef(false);
  const sessionRef = useRef<Session | null>(null);
  const lastFetchRef = useRef<number>(0);
  
  // Retry configuration
  const MAX_RETRIES = 3;
  const RETRY_DELAY = 1000;

  // Fetch profile with retry logic - NEVER triggers logout on error
  const fetchProfile = useCallback(async (userId: string, retryCount = 0): Promise<void> => {
    // Debounce: don't fetch if we fetched recently
    const now = Date.now();
    if (now - lastFetchRef.current < 2000) {
      return;
    }
    
    // Prevent duplicate fetches
    if (fetchingRef.current) {
      return;
    }
    
    fetchingRef.current = true;
    lastFetchRef.current = now;
    
    try {
      // Fetch profile
      const { data: profileData, error: profileError } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (profileError) {
        logger.warn('Error fetching profile (non-fatal):', profileError);
        // DON'T throw - keep user logged in even if profile fetch fails
      }

      // Fetch roles
      const { data: rolesData, error: rolesError } = await supabase
        .from('user_roles')
        .select('role, tenant_id')
        .eq('user_id', userId);

      if (rolesError) {
        logger.warn('Error fetching roles (non-fatal):', rolesError);
        // DON'T throw - keep user logged in even if roles fetch fails
      }

      if (mountedRef.current) {
        setProfile(profileData || null);
        setRoles(rolesData || []);
      }
    } catch (error) {
      logger.warn('Exception fetching profile (non-fatal):', error);
      
      // Retry with exponential backoff - but NEVER logout
      if (retryCount < MAX_RETRIES && mountedRef.current) {
        const delay = RETRY_DELAY * Math.pow(2, retryCount);
        setTimeout(() => {
          if (mountedRef.current) {
            fetchProfile(userId, retryCount + 1);
          }
        }, delay);
      }
      // Even if all retries fail, DON'T logout - user stays authenticated
    } finally {
      fetchingRef.current = false;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    
    // Initialize session
    const initSession = async () => {
      try {
        const { data: { session: currentSession } } = await supabase.auth.getSession();
        
        if (!mountedRef.current) return;
        
        if (currentSession) {
          sessionRef.current = currentSession;
          setSession(currentSession);
          setUser(currentSession.user);
          
          // Cache session info (not the token itself for security)
          try {
            localStorage.setItem(SESSION_CACHE_KEY, JSON.stringify({
              userId: currentSession.user.id,
              email: currentSession.user.email,
              timestamp: Date.now()
            }));
          } catch (e) {
            // Ignore localStorage errors
          }
          
          // Fetch profile in background - don't block
          fetchProfile(currentSession.user.id);
        }
      } catch (error) {
        logger.warn('Error getting session (non-fatal):', error);
        // DON'T clear state on error - session might still be valid
      } finally {
        if (mountedRef.current) {
          setLoading(false);
        }
      }
    };
    
    initSession();
    
    // Set up auth state listener
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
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
            setLoading(false);
            try {
              localStorage.removeItem(SESSION_CACHE_KEY);
            } catch (e) {}
            break;
            
          case 'SIGNED_IN':
          case 'TOKEN_REFRESHED':
            setSession(newSession);
            setUser(newSession?.user ?? null);
            setLoading(false);
            
            if (newSession?.user) {
              // Defer profile fetch to avoid race conditions
              setTimeout(() => {
                if (mountedRef.current && newSession?.user) {
                  fetchProfile(newSession.user.id);
                }
              }, 100);
            }
            break;
            
          case 'INITIAL_SESSION':
            // Already handled by initSession
            break;
            
          default:
            setSession(newSession);
            setUser(newSession?.user ?? null);
            
            if (newSession?.user) {
              setTimeout(() => {
                if (mountedRef.current && newSession?.user) {
                  fetchProfile(newSession.user.id);
                }
              }, 100);
            }
            setLoading(false);
        }
      }
    );

    return () => {
      mountedRef.current = false;
      subscription.unsubscribe();
    };
  }, [fetchProfile]);

  const signUp = async (email: string, password: string, fullName: string) => {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/`,
        data: {
          full_name: fullName,
        },
      },
    });

    // If signup successful and user is confirmed, check if they should be super_admin
    if (data.user && !error) {
      try {
        // Check if any super_admin exists
        const { data: existingSuperAdmin } = await supabase
          .from('user_roles')
          .select('id')
          .eq('role', 'super_admin')
          .maybeSingle();

        // If no super_admin exists, make this user the super_admin
        if (!existingSuperAdmin) {
          await supabase.from('user_roles').insert({
            user_id: data.user.id,
            tenant_id: null,
            role: 'super_admin'
          });
          
          logger.info('First user registered as super_admin');
        }
      } catch (roleError) {
        logger.error('Error assigning super_admin role:', roleError);
      }
    }

    return { data, error };
  };

  const signIn = async (email: string, password: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    return { data, error };
  };

  // CRITICAL: Only clear storage on EXPLICIT user logout
  const signOut = useCallback(async () => {
    try {
      // Clear refs first
      sessionRef.current = null;
      
      // Clear state
      setUser(null);
      setSession(null);
      setProfile(null);
      setRoles([]);
      
      // Sign out from Supabase
      await supabase.auth.signOut();
      
      // Only clear our session cache, not entire localStorage
      try {
        localStorage.removeItem(SESSION_CACHE_KEY);
      } catch (e) {}
      
      // Navigate to auth
      window.location.href = '/auth';
    } catch (error) {
      logger.error('Error signing out:', error);
      // Force redirect anyway
      window.location.href = '/auth';
    }
  }, []);

  const hasRole = useCallback((role: UserRole) => {
    return roles.some(r => r.role === role);
  }, [roles]);

  const isSuperAdmin = hasRole('super_admin');

  const refetchProfile = useCallback(() => {
    if (user) {
      return fetchProfile(user.id);
    }
    return Promise.resolve();
  }, [user, fetchProfile]);

  return {
    user,
    session,
    profile,
    roles,
    loading,
    signUp,
    signIn,
    signOut,
    hasRole,
    isSuperAdmin,
    refetchProfile,
  };
};
