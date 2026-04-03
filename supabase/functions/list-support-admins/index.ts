import { serve } from "https://deno.land/std@0.208.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.74.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

type SupportAdminRow = {
  user_id: string;
  role: string;
  tenant_id: string | null;
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization") || req.headers.get("authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      throw new Error("Missing authorization header");
    }

    const token = authHeader.replace("Bearer ", "");
    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      },
    );

    const {
      data: { user },
      error: userError,
    } = await supabaseAdmin.auth.getUser(token);

    if (userError || !user) {
      throw new Error("Unauthorized");
    }

    const { data: callerProfile, error: profileError } = await supabaseAdmin
      .from("profiles")
      .select("tenant_id")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError) {
      throw profileError;
    }

    const callerTenantId = callerProfile?.tenant_id ?? null;

    const { data: roleRows, error: rolesError } = await supabaseAdmin
      .from("user_roles")
      .select("user_id, role, tenant_id")
      .in("role", ["super_admin", "tenant_admin"]);

    if (rolesError) {
      throw rolesError;
    }

    const filteredRoles = ((roleRows || []) as SupportAdminRow[]).filter((row) => {
      if (row.role === "super_admin") return true;
      if (!callerTenantId) return false;
      return row.tenant_id === callerTenantId;
    });

    const roleMap = new Map<string, { roles: string[]; sameTenant: boolean }>();
    filteredRoles.forEach((row) => {
      const current = roleMap.get(row.user_id) || { roles: [], sameTenant: false };
      if (!current.roles.includes(row.role)) current.roles.push(row.role);
      if (callerTenantId && row.tenant_id === callerTenantId) current.sameTenant = true;
      roleMap.set(row.user_id, current);
    });

    let adminIds = Array.from(roleMap.keys());
    if (adminIds.length === 0) {
      return new Response(
        JSON.stringify({ success: true, admins: [], tenantId: callerTenantId }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const { data: profiles, error: adminsError } = await supabaseAdmin
      .from("profiles")
      .select("id, full_name, avatar_url, phone, tenant_id")
      .in("id", adminIds);

    if (adminsError) {
      throw adminsError;
    }

    let admins = (profiles || []).map((profile) => {
      const roleInfo = roleMap.get(profile.id) || { roles: [], sameTenant: false };
      return {
        id: profile.id,
        full_name: profile.full_name,
        avatar_url: profile.avatar_url,
        phone: profile.phone,
        tenant_id: profile.tenant_id,
        roles: roleInfo.roles,
        isOnline: false,
        status: "available",
        sameTenant: roleInfo.sameTenant,
      };
    });

    const adminsWithoutSelf = admins.filter((admin) => admin.id !== user.id);
    if (adminsWithoutSelf.length > 0) {
      admins = adminsWithoutSelf;
    }

    admins.sort((a, b) => {
      const aPriority = a.sameTenant ? 0 : a.roles.includes("super_admin") ? 1 : 2;
      const bPriority = b.sameTenant ? 0 : b.roles.includes("super_admin") ? 1 : 2;
      if (aPriority !== bPriority) return aPriority - bPriority;
      return a.full_name.localeCompare(b.full_name, "pt-BR");
    });

    return new Response(
      JSON.stringify({
        success: true,
        tenantId: callerTenantId,
        admins,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (error: any) {
    return new Response(
      JSON.stringify({ success: false, error: error.message || "Unexpected error" }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }
});