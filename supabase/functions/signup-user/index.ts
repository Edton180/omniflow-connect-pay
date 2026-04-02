/**
 * Robust Signup User Edge Function
 * OmniFlow v9.5
 * 
 * Handles atomic user creation with automatic super_admin assignment
 * and master tenant creation for the first user.
 */

import { serve } from "https://deno.land/std@0.208.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.74.0";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    console.log('🔐 Signup user function called at', new Date().toISOString());
    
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
    const { email, password, full_name } = body;

    // Validate required fields
    if (!email || !password) {
      return new Response(
        JSON.stringify({ success: false, error: 'Email and password are required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return new Response(
        JSON.stringify({ success: false, error: 'Invalid email format' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Validate password length
    if (password.length < 6) {
      return new Response(
        JSON.stringify({ success: false, error: 'Password must be at least 6 characters' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Check if user already exists
    const { data: existingUsers } = await supabaseAdmin.auth.admin.listUsers();
    const userExists = existingUsers?.users?.some(u => u.email === email);
    
    if (userExists) {
      console.log('⚠️ User already exists:', email);
      return new Response(
        JSON.stringify({ success: false, error: 'User with this email already exists' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Check if ANY super_admin exists in the system
    const { data: existingSuperAdmins, error: roleCheckError } = await supabaseAdmin
      .from('user_roles')
      .select('id')
      .eq('role', 'super_admin')
      .limit(1);

    if (roleCheckError) {
      console.error('❌ Error checking for super_admin:', roleCheckError);
    }

    const shouldBecomeSuperAdmin = !existingSuperAdmins || existingSuperAdmins.length === 0;
    console.log('🔍 Should become super_admin:', shouldBecomeSuperAdmin);

    // Create the auth user
    const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
      email: email,
      password: password,
      email_confirm: true,
      user_metadata: {
        full_name: full_name || email.split('@')[0],
      },
    });

    if (authError) {
      console.error('❌ Auth user creation failed:', authError);
      return new Response(
        JSON.stringify({ success: false, error: authError.message }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (!authData.user) {
      return new Response(
        JSON.stringify({ success: false, error: 'Failed to create user' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const userId = authData.user.id;
    console.log('✅ Auth user created:', userId);

    let masterTenantId: string | null = null;

    // If first user (super_admin), auto-create a master tenant
    if (shouldBecomeSuperAdmin) {
      console.log('🏢 Creating master tenant for super admin...');
      
      // Check if a master tenant already exists
      const { data: existingMaster } = await supabaseAdmin
        .from('tenants')
        .select('id')
        .eq('slug', 'master-admin')
        .maybeSingle();

      if (existingMaster) {
        masterTenantId = existingMaster.id;
        console.log('✅ Master tenant already exists:', masterTenantId);
      } else {
        const { data: newTenant, error: tenantError } = await supabaseAdmin
          .from('tenants')
          .insert({
            name: 'Empresa Master',
            slug: 'master-admin',
            is_active: true,
            subscription_status: 'active',
            max_users: 999,
            expiry_date: new Date(Date.now() + 365 * 10 * 24 * 60 * 60 * 1000).toISOString(), // 10 years
          })
          .select('id')
          .single();

        if (tenantError) {
          console.error('⚠️ Master tenant creation error:', tenantError);
        } else {
          masterTenantId = newTenant.id;
          console.log('✅ Master tenant created:', masterTenantId);
        }
      }
    }

    // Create profile
    const { error: profileError } = await supabaseAdmin
      .from('profiles')
      .upsert({
        id: userId,
        full_name: full_name || email.split('@')[0],
        email: email,
        tenant_id: masterTenantId, // Super admin gets the master tenant
      }, { 
        onConflict: 'id' 
      });

    if (profileError) {
      console.error('⚠️ Profile creation error (non-fatal):', profileError);
    } else {
      console.log('✅ Profile created/updated');
    }

    // Assign role
    if (shouldBecomeSuperAdmin) {
      // Clean up and assign super_admin
      await supabaseAdmin
        .from('user_roles')
        .delete()
        .eq('user_id', userId);

      const { error: roleError } = await supabaseAdmin
        .from('user_roles')
        .insert({
          user_id: userId,
          role: 'super_admin',
          tenant_id: null, // super_admin has global access via null tenant
        });

      if (roleError) {
        console.error('⚠️ Role assignment error:', roleError);
        const { error: upsertError } = await supabaseAdmin
          .from('user_roles')
          .upsert({
            user_id: userId,
            role: 'super_admin',
            tenant_id: null,
          }, {
            onConflict: 'user_id,role'
          });
        
        if (upsertError) {
          console.error('❌ Role upsert also failed:', upsertError);
        } else {
          console.log('✅ Role assigned via upsert');
        }
      } else {
        console.log('✅ Role assigned: super_admin');
      }

      // Also add tenant_admin role for master tenant so SA can operate as a company
      if (masterTenantId) {
        const { error: tenantRoleError } = await supabaseAdmin
          .from('user_roles')
          .insert({
            user_id: userId,
            role: 'tenant_admin',
            tenant_id: masterTenantId,
          });
        
        if (tenantRoleError) {
          console.error('⚠️ Tenant admin role error (non-fatal):', tenantRoleError);
        } else {
          console.log('✅ Also assigned tenant_admin for master tenant');
        }
      }
    }

    // Sign in the user and return session
    const { data: signInData, error: signInError } = await supabaseAdmin.auth.signInWithPassword({
      email,
      password,
    });

    if (signInError) {
      console.error('⚠️ Auto sign-in failed:', signInError);
      return new Response(
        JSON.stringify({ 
          success: true, 
          user_id: userId,
          is_super_admin: shouldBecomeSuperAdmin,
          master_tenant_id: masterTenantId,
          message: 'User created. Please login manually.',
          session: null
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log('✅ User signed in successfully');

    return new Response(
      JSON.stringify({ 
        success: true, 
        user_id: userId,
        is_super_admin: shouldBecomeSuperAdmin,
        master_tenant_id: masterTenantId,
        message: shouldBecomeSuperAdmin 
          ? 'Welcome! You are the Super Admin with your own Master company.' 
          : 'Account created successfully.',
        session: signInData.session,
        user: signInData.user
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error: any) {
    console.error('❌ Signup function error:', error);
    return new Response(
      JSON.stringify({ success: false, error: error.message || 'An unexpected error occurred' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
