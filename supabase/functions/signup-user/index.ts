import { serve } from "https://deno.land/std@0.208.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.74.0";

/**
 * Signup User Edge Function - OmniFlow v8.6.3
 * Handles user registration with proper role assignment
 * - First user becomes super_admin
 * - Subsequent users with company get 'tenant_admin' role
 * - Subsequent users without company get 'user' role
 * 
 * CRITICAL FIX: Proper super_admin detection - checks if ANY super_admin exists
 */

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    console.log('📝 Signup user function called');
    
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false
        }
      }
    );

    const body = await req.json();
    const { email, password, fullName, companyName, cnpjCpf, address, city, state, zipCode, planId } = body;

    // Validate required fields
    if (!email || !password || !fullName) {
      throw new Error('Missing required fields: email, password, fullName');
    }

    console.log('📧 Creating user:', email);

    // Check if user already exists
    const { data: existingUsers } = await supabaseAdmin.auth.admin.listUsers();
    const userExists = existingUsers?.users?.some(u => u.email === email);
    
    if (userExists) {
      throw new Error(`Email já cadastrado: ${email}`);
    }

    // CRITICAL: Check if ANY super_admin exists - count all, not just first
    const { count: superAdminCount, error: superAdminError } = await supabaseAdmin
      .from('user_roles')
      .select('id', { count: 'exact', head: true })
      .eq('role', 'super_admin');

    if (superAdminError) {
      console.error('⚠️ Error checking super_admin:', superAdminError);
    }

    // Only the FIRST user ever should become super_admin
    const isFirstUser = superAdminCount === 0 || superAdminCount === null;
    console.log('👤 Is first user (super_admin):', isFirstUser);

    // Create auth user
    const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });

    if (authError || !authData.user) {
      console.error('❌ Auth error:', authError);
      throw new Error(authError?.message || 'Failed to create user');
    }

    const userId = authData.user.id;
    console.log('✅ User created:', userId);

    // Create profile
    const { error: profileError } = await supabaseAdmin
      .from('profiles')
      .insert({
        id: userId,
        full_name: fullName,
        tenant_id: null,
        setup_completed: isFirstUser, // Super admin doesn't need setup
      });

    if (profileError) {
      console.error('❌ Profile error:', profileError);
      // Don't throw - continue with role assignment
    }

    // Assign role based on whether this is the first user
    if (isFirstUser) {
      // First user becomes super_admin - DOUBLE CHECK no super_admin exists
      const { data: doubleCheck } = await supabaseAdmin
        .from('user_roles')
        .select('id')
        .eq('role', 'super_admin')
        .limit(1);

      if (doubleCheck && doubleCheck.length > 0) {
        // Race condition: another super_admin was created, assign user role instead
        console.log('⚠️ Race condition detected - super_admin already exists');
        const { error: roleError } = await supabaseAdmin
          .from('user_roles')
          .insert({
            user_id: userId,
            tenant_id: null,
            role: 'user',
          });
        if (roleError) console.error('❌ Role error:', roleError);
      } else {
        // Safe to create super_admin
        const { error: roleError } = await supabaseAdmin
          .from('user_roles')
          .insert({
            user_id: userId,
            tenant_id: null,
            role: 'super_admin',
          });

        if (roleError) {
          console.error('❌ Role error:', roleError);
          throw roleError;
        }

        console.log('👑 Assigned super_admin role');
      }
    } else if (companyName && planId) {
      // User is registering with company - create tenant
      const { data: tenant, error: tenantError } = await supabaseAdmin
        .from('tenants')
        .insert({
          name: companyName,
          slug: companyName.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, ''),
          cnpj_cpf: cnpjCpf || null,
          address: address || null,
          city: city || null,
          state: state || null,
          zip_code: zipCode || null,
          plan_id: planId,
          subscription_status: 'trial',
          is_active: true,
        })
        .select()
        .single();

      if (tenantError || !tenant) {
        console.error('❌ Tenant error:', tenantError);
        throw new Error('Failed to create company');
      }

      console.log('🏢 Tenant created:', tenant.id);

      // Update profile with tenant_id
      await supabaseAdmin
        .from('profiles')
        .update({ tenant_id: tenant.id })
        .eq('id', userId);

      // Assign tenant_admin role
      const { error: roleError } = await supabaseAdmin
        .from('user_roles')
        .insert({
          user_id: userId,
          tenant_id: tenant.id,
          role: 'tenant_admin',
        });

      if (roleError) {
        console.error('❌ Role error:', roleError);
        throw roleError;
      }

      console.log('✅ Assigned tenant_admin role');
    } else {
      // Regular signup without company - assign 'user' role
      // User needs to be assigned to a tenant by an admin
      const { error: roleError } = await supabaseAdmin
        .from('user_roles')
        .insert({
          user_id: userId,
          tenant_id: null,
          role: 'user',
        });

      if (roleError) {
        console.error('❌ Role error:', roleError);
        // Don't throw - user can still login but won't have access
      }

      console.log('✅ Assigned default user role');
    }

    return new Response(
      JSON.stringify({
        success: true,
        user_id: userId,
        is_super_admin: isFirstUser,
        message: isFirstUser 
          ? 'Super admin criado com sucesso!' 
          : 'Usuário criado com sucesso!',
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error: any) {
    console.error('❌ Signup error:', error);
    return new Response(
      JSON.stringify({ 
        success: false, 
        error: error.message || 'Erro ao criar usuário' 
      }),
      { 
        status: 200, // Return 200 to avoid CORS issues
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );
  }
});
