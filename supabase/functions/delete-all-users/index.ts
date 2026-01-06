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
    
    // Get authorization header
    const authHeader = req.headers.get('Authorization');
    console.log('📋 Authorization header present:', !!authHeader);
    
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

    // Verify super_admin role with fallback
    console.log('🔍 Checking super_admin role...');
    const { data: roles, error: roleError } = await supabaseAdmin
      .from('user_roles')
      .select('role')
      .eq('user_id', user.id);

    if (roleError) {
      console.error('❌ Error checking roles:', roleError.message);
      throw new Error('Erro ao verificar permissões: ' + roleError.message);
    }

    console.log('📋 Roles found:', roles);

    const isSuperAdmin = roles && roles.some(r => r.role === 'super_admin');

    if (!isSuperAdmin) {
      // Fallback: check if this is the only user in the system (post-partial-reset state)
      console.log('⚠️ No super_admin role found, checking if single user...');
      
      const { count: profileCount } = await supabaseAdmin
        .from('profiles')
        .select('*', { count: 'exact', head: true });
      
      const { count: roleCount } = await supabaseAdmin
        .from('user_roles')
        .select('*', { count: 'exact', head: true });
      
      console.log('📊 Profile count:', profileCount, 'Role count:', roleCount);
      
      // If there's only 1 profile and no roles, allow reset (broken state recovery)
      if (profileCount === 1 && (roleCount === 0 || roleCount === null)) {
        console.log('⚠️ Single user with no roles detected - allowing reset for recovery');
      } else {
        console.error('❌ Access denied: user is not super_admin');
        throw new Error('Acesso negado: apenas super_admin pode executar esta operação');
      }
    } else {
      console.log('✅ Super admin role verified');
    }

    // Verify secret token in body
    let body = { secret: null, confirmation: null };
    try {
      body = await req.json();
      console.log('📋 Request body received, secret present:', !!body.secret);
    } catch {
      console.log('⚠️ No JSON body or parsing failed');
      body = { secret: null, confirmation: null };
    }

    if (body.secret !== DELETION_SECRET) {
      console.error('❌ Invalid secret token. Expected:', DELETION_SECRET, 'Got:', body.secret);
      throw new Error('Token de confirmação inválido');
    }

    console.log('✅ Secret verified, proceeding with full deletion...');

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

    // COMPLETE list of tables to clean in correct FK order
    console.log('🧹 ============================================')
    console.log('🧹 Cleaning ALL public schema tables...')
    console.log('🧹 ============================================')
    
    const tablesToClean = [
      // Broadcast system - depends on campaigns and contacts
      'broadcast_recipients',
      'broadcast_campaigns',
      // Invoices and payments - depends on subscriptions and tenants
      'invoice_notifications',
      'checkout_sessions',
      'invoices',
      // Messages and tickets - core data
      'messages',
      'evaluations',
      'conversation_metadata',
      'tickets',
      // Contacts system
      'contact_notes',
      'contacts',
      // Channel system - complex dependencies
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
      // Automations and settings
      'automations',
      'evaluation_settings',
      'n8n_configs',
      // Quick replies and forms
      'quick_replies',
      'pre_chat_forms',
      // WhatsApp templates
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
      // Audit logs - clean these too for complete reset
      'audit_logs',
      // User roles and profiles - LAST before tenants
      'user_roles',
      'profiles',
      // Tenants - VERY LAST
      'tenants'
    ];

    let cleanedTables = 0;
    let failedTables: string[] = [];

    for (const table of tablesToClean) {
      try {
        console.log(`🗑️ Cleaning table: ${table}...`);
        
        const { error, count } = await supabaseAdmin
          .from(table)
          .delete()
          .neq('id', '00000000-0000-0000-0000-000000000000');
        
        if (error) {
          console.warn(`⚠️ Error cleaning ${table}:`, error.message);
          failedTables.push(`${table}: ${error.message}`);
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
