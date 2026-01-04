import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.74.0'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

// Secret for extra security
const DELETION_SECRET = Deno.env.get('USER_DELETION_SECRET') || 'OMNIFLOW_DELETE_SECRET_2024';

Deno.serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  try {
    console.log('🔴 Starting system reset process...')
    
    // Get authorization header
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      console.error('❌ No Authorization header provided');
      throw new Error('Autenticação necessária - Header Authorization ausente');
    }

    // Create admin client with service role key
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false
        }
      }
    )

    // Verify user from token
    const token = authHeader.replace('Bearer ', '');
    const { data: { user }, error: userError } = await supabaseAdmin.auth.getUser(token);
    
    if (userError || !user) {
      console.error('❌ Invalid user token:', userError?.message);
      throw new Error('Usuário não autenticado ou token inválido');
    }

    console.log('✅ User authenticated:', user.email);

    // Verify super_admin role
    const { data: roles, error: roleError } = await supabaseAdmin
      .from('user_roles')
      .select('role')
      .eq('user_id', user.id)
      .eq('role', 'super_admin');

    if (roleError) {
      console.error('❌ Error checking roles:', roleError);
      throw new Error('Erro ao verificar permissões');
    }

    if (!roles || roles.length === 0) {
      console.error('❌ Access denied: user is not super_admin');
      throw new Error('Acesso negado: apenas super_admin pode executar esta operação');
    }

    console.log('✅ Super admin role verified');

    // Verify secret token in body
    let body = { secret: null, confirmation: null };
    try {
      body = await req.json();
    } catch {
      body = { secret: null, confirmation: null };
    }

    if (body.secret !== DELETION_SECRET) {
      console.error('❌ Invalid secret token provided');
      throw new Error('Token de confirmação inválido');
    }

    console.log('✅ Secret verified, proceeding with deletion...');

    // Log audit before deletion
    try {
      await supabaseAdmin
        .from('audit_logs')
        .insert({
          action: 'DELETE_ALL_USERS',
          entity_type: 'system',
          entity_id: user.id,
          user_id: user.id,
          old_data: { initiated_by: user.email, timestamp: new Date().toISOString() },
          new_data: null
        });
      console.log('✅ Audit log created');
    } catch (auditError) {
      console.warn('⚠️ Failed to create audit log:', auditError);
    }

    // Clean up all related data in correct FK order
    console.log('🧹 Cleaning up public schema data...')
    
    const tablesToClean = [
      'broadcast_recipients',
      'broadcast_campaigns',
      'invoice_notifications',
      'checkout_sessions',
      'invoices',
      'messages',
      'evaluations',
      'tickets',
      'contact_notes',
      'contacts',
      'menu_items',
      'channel_menus',
      'channel_queues',
      'channel_sync_status',
      'channels',
      'queue_members',
      'queues',
      'team_members',
      'teams',
      'internal_messages',
      'crm_leads',
      'crm_columns',
      'ai_knowledge_base',
      'chatbot_intents',
      'chatbot_settings',
      'ai_configs',
      'automations',
      'evaluation_settings',
      'n8n_configs',
      'payments',
      'subscriptions',
      'payment_gateways',
      'gateway_customers',
      'plans',
      'user_roles',
      'profiles',
      'tenants'
    ];

    for (const table of tablesToClean) {
      try {
        const { error } = await supabaseAdmin
          .from(table)
          .delete()
          .neq('id', '00000000-0000-0000-0000-000000000000');
        
        if (error) {
          console.warn(`⚠️ Error cleaning ${table}:`, error.message);
        } else {
          console.log(`✅ Cleaned table: ${table}`);
        }
      } catch (e) {
        console.warn(`⚠️ Failed to clean ${table}:`, e);
      }
    }
    
    console.log('✅ Public schema cleaned successfully')

    // Delete all auth users
    console.log('👤 Listing all auth users...')
    const { data: { users }, error: listError } = await supabaseAdmin.auth.admin.listUsers()
    
    if (listError) {
      console.error('❌ Error listing users:', listError)
      throw listError
    }

    console.log(`📊 Found ${users.length} users to delete`)

    // Delete each user from auth.users
    let deletedCount = 0;
    for (const authUser of users) {
      try {
        console.log(`🗑️ Deleting user: ${authUser.email}`)
        await supabaseAdmin.auth.admin.deleteUser(authUser.id)
        deletedCount++;
      } catch (deleteError) {
        console.error(`⚠️ Failed to delete user ${authUser.email}:`, deleteError);
      }
    }
    
    console.log(`✅ Deleted ${deletedCount}/${users.length} users successfully`)

    return new Response(
      JSON.stringify({ 
        success: true, 
        message: `Sistema limpo com sucesso! ${deletedCount} usuários deletados. Você pode agora cadastrar o primeiro usuário que será automaticamente super_admin.`,
        count: deletedCount
      }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200
      }
    )
  } catch (error: any) {
    console.error('❌ Error in delete-all-users function:', error)
    return new Response(
      JSON.stringify({ 
        success: false, 
        error: error.message 
      }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 400
      }
    )
  }
})