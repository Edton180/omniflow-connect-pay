import { useState, useEffect, useRef } from 'react';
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

export const useAuth = () => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [roles, setRoles] = useState<{ role: string; tenant_id: string | null }[]>([]);
  const [loading, setLoading] = useState(true);
  const fetchingRef = useRef(false);
  const mountedRef = useRef(true);

  const fetchProfile = async (userId: string) => {
    // Prevent duplicate fetches
    if (fetchingRef.current) {
      return;
    }
    
    fetchingRef.current = true;
    
    try {
      // Fetch profile
      const { data: profileData, error: profileError } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (profileError) {
        logger.error('Error fetching profile:', profileError);
      }

      // Fetch roles
      const { data: rolesData, error: rolesError } = await supabase
        .from('user_roles')
        .select('role, tenant_id')
        .eq('user_id', userId);

      if (rolesError) {
        logger.error('Error fetching roles:', rolesError);
      }

      if (mountedRef.current) {
        setProfile(profileData || null);
        setRoles(rolesData || []);
      }
    } catch (error) {
      logger.error('Error fetching profile:', error);
      if (mountedRef.current) {
        setProfile(null);
        setRoles([]);
      }
    } finally {
      fetchingRef.current = false;
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    
    // Check for existing session first
    const initSession = async () => {
      try {
        const { data: { session: currentSession } } = await supabase.auth.getSession();
        
        if (!mountedRef.current) return;
        
        setSession(currentSession);
        setUser(currentSession?.user ?? null);
        
        if (currentSession?.user) {
          await fetchProfile(currentSession.user.id);
        }
      } catch (error) {
        logger.error('Error getting session:', error);
      } finally {
        if (mountedRef.current) {
          setLoading(false);
        }
      }
    };
    
    initSession();
    
    // Set up auth state listener
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, newSession) => {
        if (!mountedRef.current) return;
        
        logger.info('Auth state changed:', event);
        
        setSession(newSession);
        setUser(newSession?.user ?? null);
        
        if (event === 'SIGNED_OUT') {
          setProfile(null);
          setRoles([]);
          setLoading(false);
        } else if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
          if (newSession?.user) {
            // Use setTimeout to prevent race conditions
            setTimeout(() => {
              if (mountedRef.current && newSession?.user) {
                fetchProfile(newSession.user.id);
              }
            }, 100);
          }
          setLoading(false);
        } else if (event === 'INITIAL_SESSION') {
          // Already handled by initSession
        } else {
          if (newSession?.user) {
            setTimeout(() => {
              if (mountedRef.current && newSession?.user) {
                fetchProfile(newSession.user.id);
              }
            }, 100);
          } else {
            setProfile(null);
            setRoles([]);
          }
          setLoading(false);
        }
      }
    );

    return () => {
      mountedRef.current = false;
      subscription.unsubscribe();
    };
  }, []);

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

  const signOut = async () => {
    try {
      await supabase.auth.signOut();
      setUser(null);
      setSession(null);
      setProfile(null);
      setRoles([]);
      localStorage.clear();
      sessionStorage.clear();
      window.location.href = '/auth';
    } catch (error) {
      logger.error('Error signing out:', error);
      // Force redirect anyway
      window.location.href = '/auth';
    }
  };

  const hasRole = (role: UserRole) => {
    return roles.some(r => r.role === role);
  };

  const isSuperAdmin = hasRole('super_admin');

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
    refetchProfile: user ? () => fetchProfile(user.id) : () => Promise.resolve(),
  };
};
