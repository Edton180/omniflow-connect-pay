import { serve } from "https://deno.land/std@0.208.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.74.0";

/**
 * Twilio Content Templates Management - OmniFlow v8.6.0
 * Manages Twilio Content API templates for WhatsApp
 * 
 * Documentation: https://www.twilio.com/docs/content
 */

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface ContentTemplate {
  sid: string;
  friendly_name: string;
  language: string;
  types: Record<string, any>;
  variables?: Record<string, string>;
  date_created: string;
  date_updated: string;
  url: string;
}

interface CreateTemplateRequest {
  friendly_name: string;
  language: string;
  types: {
    "twilio/text"?: { body: string };
    "twilio/media"?: { body: string; media: string[] };
    "twilio/call-to-action"?: { 
      body: string; 
      actions: Array<{ type: string; title: string; url?: string; phone?: string }>;
    };
    "twilio/quick-reply"?: { body: string; actions: Array<{ title: string; id: string }> };
    "twilio/card"?: { 
      title: string; 
      subtitle?: string; 
      media?: string[];
      actions?: Array<{ type: string; title: string; url?: string }>;
    };
    "twilio/list-picker"?: {
      body: string;
      button: string;
      items: Array<{ id: string; item: string; description?: string }>;
    };
  };
  variables?: Record<string, string>;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { action, channelId, templateData, templateSid } = await req.json();
    console.log(`📝 Twilio Templates: action=${action}, channelId=${channelId}`);

    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    // Get channel credentials
    const { data: channel, error: channelError } = await supabaseAdmin
      .from("channels")
      .select("credentials_encrypted, config")
      .eq("id", channelId)
      .single();

    if (channelError || !channel) {
      throw new Error("Channel not found or invalid credentials");
    }

    // Parse credentials
    let credentials: { accountSid?: string; authToken?: string } = {};
    try {
      credentials = typeof channel.credentials_encrypted === "string"
        ? JSON.parse(channel.credentials_encrypted)
        : channel.credentials_encrypted || {};
    } catch {
      credentials = {};
    }

    const accountSid = credentials.accountSid;
    const authToken = credentials.authToken;

    if (!accountSid || !authToken) {
      throw new Error("Twilio credentials not configured");
    }

    const authHeader = "Basic " + btoa(`${accountSid}:${authToken}`);
    const baseUrl = "https://content.twilio.com/v1/Content";

    switch (action) {
      case "list": {
        // List all content templates
        const response = await fetch(baseUrl, {
          headers: { Authorization: authHeader },
        });

        if (!response.ok) {
          const errorText = await response.text();
          throw new Error(`Twilio API error: ${response.status} - ${errorText}`);
        }

        const data = await response.json();
        const templates: ContentTemplate[] = data.contents || [];

        console.log(`✅ Found ${templates.length} Twilio templates`);

        // Store in local database for caching
        for (const template of templates) {
          await supabaseAdmin
            .from("twilio_templates")
            .upsert({
              channel_id: channelId,
              template_sid: template.sid,
              friendly_name: template.friendly_name,
              language: template.language,
              types: template.types,
              variables: template.variables,
              date_created: template.date_created,
              date_updated: template.date_updated,
              last_synced_at: new Date().toISOString(),
            }, { onConflict: "channel_id,template_sid" })
            .select();
        }

        return new Response(JSON.stringify({ success: true, templates }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      case "create": {
        // Create new content template
        const createData = templateData as CreateTemplateRequest;

        if (!createData.friendly_name || !createData.language || !createData.types) {
          throw new Error("Missing required fields: friendly_name, language, types");
        }

        const response = await fetch(baseUrl, {
          method: "POST",
          headers: {
            Authorization: authHeader,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            friendly_name: createData.friendly_name,
            language: createData.language,
            types: createData.types,
            variables: createData.variables,
          }),
        });

        if (!response.ok) {
          const errorData = await response.json();
          throw new Error(`Twilio API error: ${errorData.message || response.statusText}`);
        }

        const template = await response.json();
        console.log(`✅ Created Twilio template: ${template.sid}`);

        // Store locally
        await supabaseAdmin
          .from("twilio_templates")
          .insert({
            channel_id: channelId,
            template_sid: template.sid,
            friendly_name: template.friendly_name,
            language: template.language,
            types: template.types,
            variables: template.variables,
            date_created: template.date_created,
            date_updated: template.date_updated,
          });

        return new Response(JSON.stringify({ success: true, template }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      case "get": {
        // Get single template
        if (!templateSid) {
          throw new Error("templateSid is required");
        }

        const response = await fetch(`${baseUrl}/${templateSid}`, {
          headers: { Authorization: authHeader },
        });

        if (!response.ok) {
          const errorText = await response.text();
          throw new Error(`Twilio API error: ${response.status} - ${errorText}`);
        }

        const template = await response.json();

        return new Response(JSON.stringify({ success: true, template }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      case "delete": {
        // Delete template
        if (!templateSid) {
          throw new Error("templateSid is required");
        }

        const response = await fetch(`${baseUrl}/${templateSid}`, {
          method: "DELETE",
          headers: { Authorization: authHeader },
        });

        if (!response.ok && response.status !== 404) {
          const errorText = await response.text();
          throw new Error(`Twilio API error: ${response.status} - ${errorText}`);
        }

        // Remove from local database
        await supabaseAdmin
          .from("twilio_templates")
          .delete()
          .eq("channel_id", channelId)
          .eq("template_sid", templateSid);

        console.log(`✅ Deleted Twilio template: ${templateSid}`);

        return new Response(JSON.stringify({ success: true }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      case "approval_status": {
        // Check approval status for WhatsApp templates
        if (!templateSid) {
          throw new Error("templateSid is required");
        }

        const response = await fetch(`${baseUrl}/${templateSid}/approval_requests`, {
          headers: { Authorization: authHeader },
        });

        if (!response.ok) {
          const errorText = await response.text();
          throw new Error(`Twilio API error: ${response.status} - ${errorText}`);
        }

        const approvalData = await response.json();

        return new Response(JSON.stringify({ success: true, approval: approvalData }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      case "submit_approval": {
        // Submit template for WhatsApp approval
        if (!templateSid) {
          throw new Error("templateSid is required");
        }

        const response = await fetch(
          `${baseUrl}/${templateSid}/approval_requests/whatsapp`,
          {
            method: "POST",
            headers: {
              Authorization: authHeader,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              name: templateData?.name,
              category: templateData?.category || "UTILITY",
            }),
          }
        );

        if (!response.ok) {
          const errorData = await response.json();
          throw new Error(`Twilio API error: ${errorData.message || response.statusText}`);
        }

        const approvalData = await response.json();
        console.log(`✅ Submitted template for WhatsApp approval: ${templateSid}`);

        return new Response(JSON.stringify({ success: true, approval: approvalData }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      default:
        throw new Error(`Unknown action: ${action}`);
    }
  } catch (error: any) {
    console.error("❌ Twilio Templates error:", error);
    return new Response(
      JSON.stringify({ success: false, error: error.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
