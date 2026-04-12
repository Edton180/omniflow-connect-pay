import { useState, useEffect, useCallback, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useTenantAccess } from "@/hooks/useTenantAccess";

export const ALL_MODULES = [
  { key: "tickets", label: "Tickets" },
  { key: "contacts", label: "Contatos" },
  { key: "crm", label: "CRM" },
  { key: "service_orders", label: "Ordens de Serviço" },
  { key: "products", label: "Produtos" },
  { key: "sales_funnel", label: "Funil de Vendas" },
  { key: "calendar", label: "Agenda" },
  { key: "broadcast", label: "Broadcast" },
  { key: "chatbot", label: "Chatbot" },
  { key: "internal_chat", label: "Chat Interno" },
  { key: "analytics", label: "Analytics" },
  { key: "queues", label: "Filas" },
  { key: "channels", label: "Canais" },
  { key: "evaluations", label: "Avaliações" },
  { key: "webchat", label: "WebChat" },
  { key: "n8n", label: "N8N/Webhooks" },
] as const;

export type ModuleKey = (typeof ALL_MODULES)[number]["key"];

interface FeatureAccessState {
  hasFeature: (key: ModuleKey) => boolean;
  loading: boolean;
  enabledModules: Set<string>;
}

export function useFeatureAccess(): FeatureAccessState {
  const { isSuperAdmin } = useAuth();
  const { tenantId } = useTenantAccess();
  const [enabledModules, setEnabledModules] = useState<Set<string>>(
    () => new Set(ALL_MODULES.map((m) => m.key)) // Default: all enabled to prevent flicker
  );
  const [loading, setLoading] = useState(true);
  const prevTenantId = useRef<string | null>(null);

  useEffect(() => {
    if (isSuperAdmin) {
      setEnabledModules(new Set(ALL_MODULES.map((m) => m.key)));
      setLoading(false);
      return;
    }

    if (!tenantId) {
      setLoading(false);
      return;
    }

    // Don't re-fetch if tenantId hasn't changed
    if (prevTenantId.current === tenantId) return;
    prevTenantId.current = tenantId;

    const load = async () => {
      try {
        // 1. Get tenant's plan features
        const { data: tenant } = await supabase
          .from("tenants")
          .select("plan_id")
          .eq("id", tenantId)
          .single();

        let planModules: Record<string, boolean> = {};

        if (tenant?.plan_id) {
          const { data: plan } = await supabase
            .from("plans")
            .select("features")
            .eq("id", tenant.plan_id)
            .single();

          const features = plan?.features as any;
          if (features?.modules) {
            planModules = features.modules;
          }
        }

        // 2. Get tenant-specific overrides
        const { data: overrides } = await supabase
          .from("tenant_feature_overrides")
          .select("feature_key, enabled")
          .eq("tenant_id", tenantId);

        // 3. Merge: plan modules + overrides
        const result = new Set<string>();

        for (const mod of ALL_MODULES) {
          // Default: if plan has no modules config, enable all
          let enabled = Object.keys(planModules).length === 0 ? true : !!planModules[mod.key];

          // Override takes precedence
          const override = overrides?.find((o) => o.feature_key === mod.key);
          if (override) {
            enabled = override.enabled;
          }

          if (enabled) result.add(mod.key);
        }

        setEnabledModules(result);
      } catch (err) {
        console.error("Error loading feature access:", err);
        // On error, enable all to avoid blocking
        setEnabledModules(new Set(ALL_MODULES.map((m) => m.key)));
      } finally {
        setLoading(false);
      }
    };

    load();
  }, [tenantId, isSuperAdmin]);

  const hasFeature = useCallback(
    (key: ModuleKey) => {
      if (isSuperAdmin) return true;
      return enabledModules.has(key);
    },
    [enabledModules, isSuperAdmin]
  );

  return { hasFeature, loading, enabledModules };
}
