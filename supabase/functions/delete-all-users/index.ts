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
    console.log('🔴 ============================================')
    console.log('🔴 Starting COMPLETE system reset process...')
    console.log('🔴 ============================================')
    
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

    // Check system status first
    const { count: profileCount } = await supabaseAdmin
      .from('profiles')
      .select('*', { count: 'exact', head: true });
    
    const { count: roleCount } = await supabaseAdmin
      .from('user_roles')
      .select('*', { count: 'exact', head: true });
    
    console.log('📊 Current system state - Profiles:', profileCount, 'Roles:', roleCount);
    
    // System is in inconsistent state if profiles or roles are empty
    const isInconsistentState = (profileCount === 0 || profileCount === null) || 
                                (roleCount === 0 || roleCount === null);
    
    // Get authorization header
    const authHeader = req.headers.get('Authorization');
    console.log('📋 Authorization header present:', !!authHeader);
    console.log('📋 System inconsistent state:', isInconsistentState);
    
    // Parse body to get secret
    let body = { secret: null, confirmation: null, emergency: false };
    try {
      body = await req.json();
      console.log('📋 Request body - secret present:', !!body.secret, 'emergency:', body.emergency);
    } catch {
      console.log('⚠️ No JSON body or parsing failed');
    }

    // Verify secret token FIRST (required for all access)
    if (body.secret !== DELETION_SECRET) {
      console.error('❌ Invalid secret token');
      throw new Error('Token de confirmação inválido');
    }
    
    console.log('✅ Secret verified');

    // ALLOW ACCESS IN EMERGENCY MODE without auth if system is inconsistent
    if (isInconsistentState && body.emergency === true) {
      console.log('🚨 EMERGENCY MODE: System is inconsistent and emergency flag is set');
      console.log('🚨 Allowing access without authentication for system recovery');
    } else if (!authHeader) {
      // Normal mode requires authentication
      console.error('❌ No Authorization header provided and not in emergency mode');
      throw new Error('Autenticação necessária - faça login como super_admin ou use modo emergência');
    } else {
      // Normal auth flow
      const token = authHeader.replace('Bearer ', '');
      console.log('🔑 Verifying token...');
      
      const { data: { user }, error: userError } = await supabaseAdmin.auth.getUser(token);
      
      if (userError) {
        console.error('❌ Token verification failed:', userError.message);
        throw new Error('Token inválido: ' + userError.message);
      }
      
      if (!user) {
        console.error('❌ No user found for token');
        throw new Error('Usuário não encontrado');
      }

      console.log('✅ User authenticated:', user.email, 'ID:', user.id);

      // Verify super_admin role
      console.log('🔍 Checking super_admin role...');
      const { data: roles, error: roleError } = await supabaseAdmin
        .from('user_roles')
        .select('role')
        .eq('user_id', user.id);

      if (roleError) {
        console.error('❌ Error checking roles:', roleError.message);
      }

      console.log('📋 Roles found:', roles);

      const isSuperAdmin = roles && roles.some(r => r.role === 'super_admin');

      if (!isSuperAdmin) {
        // Allow if it's the only user with no roles (broken state)
        if (profileCount === 1 && (roleCount === 0 || roleCount === null)) {
          console.log('⚠️ Single user with no roles - allowing reset for recovery');
        } else {
          console.error('❌ Access denied: user is not super_admin');
          throw new Error('Acesso negado: apenas super_admin pode executar esta operação');
        }
      } else {
        console.log('✅ Super admin role verified');
      }
    }

    console.log('✅ Access granted, proceeding with full deletion...');

    // COMPLETE list of tables to clean in correct FK order
    console.log('🧹 ============================================')
    console.log('🧹 Cleaning ALL public schema tables...')
    console.log('🧹 ============================================')
    
    const tablesToClean = [
      // Broadcast system
      'broadcast_recipients',
      'broadcast_campaigns',
      // Invoices and payments
      'invoice_notifications',
      'checkout_sessions',
      'invoices',
      // Messages and tickets
      'messages',
      'evaluations',
      'conversation_metadata',
      'tickets',
      // Contacts
      'contact_notes',
      'contacts',
      // Channel system
      'menu_items',
      'channel_menus',
      'channel_queues',
      'channel_sync_status',
      'channel_configs',
      'channels',
      // Queues and teams
      'queue_members',
      'user_queues',
      'queues',
      'team_members',
      'teams',
      // Internal communication
      'internal_messages',
      'typing_indicators',
      'user_presence',
      // CRM
      'crm_leads',
      'crm_columns',
      // AI and chatbot
      'ai_knowledge_base',
      'chatbot_intents',
      'chatbot_settings',
      'ai_configs',
      // Automations
      'automations',
      'evaluation_settings',
      'n8n_configs',
      // Quick replies and forms
      'quick_replies',
      'pre_chat_forms',
      // Templates
      'waba_templates',
      // Webhooks
      'webhook_logs',
      'webhook_configs',
      // Telegram
      'telegram_qr_sessions',
      // Payments
      'payments',
      'subscriptions',
      'payment_gateways',
      'gateway_customers',
      // Plans
      'plans',
      // Landing page
      'landing_page_settings',
      // Audit logs - MUST be before tenants due to FK
      'audit_logs',
      // User roles and profiles
      'user_roles',
      'profiles',
      // Tenants - LAST
      'tenants'
    ];

    let cleanedTables = 0;
    let failedTables: string[] = [];

    for (const table of tablesToClean) {
      try {
        console.log(`🗑️ Cleaning table: ${table}...`);
        
        const { error } = await supabaseAdmin
          .from(table)
          .delete()
          .neq('id', '00000000-0000-0000-0000-000000000000');
        
        if (error) {
          // Check if it's a "table doesn't exist" error
          if (error.message.includes('does not exist') || error.code === '42P01') {
            console.log(`⏭️ Table ${table} does not exist, skipping`);
          } else {
            console.warn(`⚠️ Error cleaning ${table}:`, error.message);
            failedTables.push(`${table}: ${error.message}`);
          }
        } else {
          console.log(`✅ Cleaned table: ${table}`);
          cleanedTables++;
        }
      } catch (e: any) {
        console.warn(`⚠️ Exception cleaning ${table}:`, e.message);
        failedTables.push(`${table}: ${e.message}`);
      }
    }
    
    console.log(`✅ Cleaned ${cleanedTables}/${tablesToClean.length} tables`)
    if (failedTables.length > 0) {
      console.log('⚠️ Failed tables:', failedTables);
    }

    // Delete all auth users
    console.log('👤 ============================================')
    console.log('👤 Deleting all auth users...')
    console.log('👤 ============================================')
    
    const { data: { users }, error: listError } = await supabaseAdmin.auth.admin.listUsers()
    
    if (listError) {
      console.error('❌ Error listing users:', listError.message)
      throw new Error('Erro ao listar usuários: ' + listError.message);
    }

    console.log(`📊 Found ${users.length} users to delete`)

    // Delete each user from auth.users
    let deletedCount = 0;
    let failedUsers: string[] = [];
    
    for (const authUser of users) {
      try {
        console.log(`🗑️ Deleting user: ${authUser.email}`)
        const { error: deleteError } = await supabaseAdmin.auth.admin.deleteUser(authUser.id)
        
        if (deleteError) {
          console.error(`⚠️ Failed to delete user ${authUser.email}:`, deleteError.message);
          failedUsers.push(`${authUser.email}: ${deleteError.message}`);
        } else {
          deletedCount++;
          console.log(`✅ Deleted user: ${authUser.email}`);
        }
      } catch (deleteError: any) {
        console.error(`⚠️ Exception deleting user ${authUser.email}:`, deleteError.message);
        failedUsers.push(`${authUser.email}: ${deleteError.message}`);
      }
    }
    
    console.log('🎉 ============================================')
    console.log(`🎉 RESET COMPLETE!`)
    console.log(`🎉 Deleted ${deletedCount}/${users.length} users`)
    console.log(`🎉 Cleaned ${cleanedTables}/${tablesToClean.length} tables`)
    console.log('🎉 ============================================')

    return new Response(
      JSON.stringify({ 
        success: true, 
        message: `Sistema limpo com sucesso! ${deletedCount} usuários deletados, ${cleanedTables} tabelas limpas. Cadastre o primeiro usuário que será automaticamente super_admin.`,
        stats: {
          users_deleted: deletedCount,
          users_total: users.length,
          tables_cleaned: cleanedTables,
          tables_total: tablesToClean.length,
          failed_users: failedUsers,
          failed_tables: failedTables
        }
      }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200
      }
    )
  } catch (error: any) {
    console.error('❌ ============================================')
    console.error('❌ Error in delete-all-users function:', error.message)
    console.error('❌ ============================================')
    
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
