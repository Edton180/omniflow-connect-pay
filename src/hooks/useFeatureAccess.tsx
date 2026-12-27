import { useState, useEffect, useCallback, useRef } from "react";
import { db } from "@/lib/db";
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
  // Opcionais: vêm desligados e só entram quando o plano ou a empresa liga explicitamente
  { key: "sst", label: "Segurança do Trabalho", optional: true },
  // Vem ligada (sem custo para o sistema: usa a chave de IA da própria empresa); o plano ou a empresa pode desligar
  { key: "sst_ai", label: "IA da Segurança do Trabalho", defaultOn: true },
] as const;

/** Módulo opcional (vendido à parte): desligado quando o plano não diz nada sobre ele. */
export const isOptionalModule = (key: string) => ALL_MODULES.some((m) => m.key === key && "optional" in m && m.optional);
const DEFAULT_MODULES = () => new Set<string>(ALL_MODULES.filter((m) => !isOptionalModule(m.key)).map((m) => m.key));

export type ModuleKey = (typeof ALL_MODULES)[number]["key"];

/** Tela → módulo do plano (o menu esconde e a tela mostra o aviso quando o plano não inclui). */
export const PATH_FEATURE: Record<string, ModuleKey> = {
  "/crm": "crm",
  "/sales-funnel": "sales_funnel",
  "/service-orders": "service_orders",
  "/pdv/mesas": "service_orders",
  "/pdv/cozinha": "service_orders",
  "/pdv/delivery": "service_orders",
  "/products": "products",
  "/calendar": "calendar",
  "/internal-chat": "internal_chat",
  "/broadcast": "broadcast",
  "/scheduled-messages": "broadcast",
  "/chatbot-settings": "chatbot",
  // "/advanced-analytics" (Relatórios) abre para todos: lá dentro os gráficos de análise respeitam o módulo "analytics".
  "/queues": "queues",
  "/channels": "channels",
  "/evaluation-ranking": "evaluations",
  "/webchat-setup": "webchat",
  "/n8n-integration": "n8n",
  "/webhook-config": "n8n",
  "/contacts": "contacts",
  "/sst": "sst",
  "/view-tickets": "tickets",
  "/calls": "tickets",
  "/tickets": "tickets",
  "/tickets-improved": "tickets",
  "/ticket-kanban": "tickets",
};

export function featureForPath(pathname: string): ModuleKey | null {
  const hit = Object.keys(PATH_FEATURE).filter((p) => pathname === p || pathname.startsWith(p + "/")).sort((a, b) => b.length - a.length)[0];
  return hit ? PATH_FEATURE[hit] : null;
}

interface FeatureAccessState {
  hasFeature: (key: ModuleKey) => boolean;
  loading: boolean;
  enabledModules: Set<string>;
}

export function useFeatureAccess(): FeatureAccessState {
  const { isSuperAdmin, hasRole, profile } = useAuth();
  // Perfil de acesso só restringe quem não administra a empresa
  const accessProfileId: string | null = hasRole("tenant_admin") ? null : ((profile as any)?.access_profile_id ?? null);
  const { tenantId } = useTenantAccess();
  const [enabledModules, setEnabledModules] = useState<Set<string>>(DEFAULT_MODULES); // evita o menu piscar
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

    // Don't re-fetch if tenant/perfil de acesso didn't change
    const key = `${tenantId}:${accessProfileId ?? ""}`;
    if (prevTenantId.current === key) return;
    prevTenantId.current = key;

    const load = async () => {
      try {
        // 1. Get tenant's plan features
        const { data: tenant } = await db
          .from("tenants")
          .select("plan_id")
          .eq("id", tenantId)
          .single();

        let planModules: Record<string, boolean> = {};

        if (tenant?.plan_id) {
          const { data: plan } = await db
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
        const { data: overrides } = await db
          .from("tenant_feature_overrides")
          .select("feature_key, enabled")
          .eq("tenant_id", tenantId);

        // 3. Merge: plan modules + overrides
        const result = new Set<string>();

        for (const mod of ALL_MODULES) {
          // Default: if plan has no modules config, enable all
          let enabled = isOptionalModule(mod.key) ? !!planModules[mod.key] : Object.keys(planModules).length === 0 ? true
            : "defaultOn" in mod ? planModules[mod.key] !== false : !!planModules[mod.key];

          // Override takes precedence
          const override = overrides?.find((o) => o.feature_key === mod.key);
          if (override) {
            enabled = override.enabled;
          }

          if (enabled) result.add(mod.key);
        }

        // 4. Perfil de acesso do atendente: só as telas marcadas no perfil (dentro do que o plano libera)
        if (accessProfileId) {
          const { data: ap } = await db.from("access_profiles").select("modules").eq("id", accessProfileId).maybeSingle();
          const allowed = Array.isArray(ap?.modules) ? (ap!.modules as string[]) : null;
          if (allowed) for (const k of [...result]) if (!allowed.includes(k)) result.delete(k);
        }

        setEnabledModules(result);
      } catch (err) {
        console.error("Error loading feature access:", err);
        // On error, enable all to avoid blocking (menos os opcionais, que são pagos à parte)
        setEnabledModules(DEFAULT_MODULES());
      } finally {
        setLoading(false);
      }
    };

    load();
  }, [tenantId, isSuperAdmin, accessProfileId]);

  const hasFeature = useCallback(
    (key: ModuleKey) => {
      if (isSuperAdmin) return true;
      return enabledModules.has(key);
    },
    [enabledModules, isSuperAdmin]
  );

  return { hasFeature, loading, enabledModules };
}
