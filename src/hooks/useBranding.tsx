import { useState, useEffect } from "react";
import { db } from "@/lib/db";
import { useAuth } from "./useAuth";
import { buildBrandGradient, hexToHslString, readableForegroundHsl } from "@/lib/color-utils";

interface BrandingConfig {
  name: string;
  logo_url: string | null;
  favicon_url: string | null;
  primary_color: string;
  secondary_color: string;
  accent_color: string;
  custom_domain: string | null;
  font_family?: string | null;
  slogan?: string | null;
  custom_css?: string | null;
}

const DEFAULT_BRANDING: BrandingConfig = {
  name: "OmniFlow",
  logo_url: null,
  favicon_url: null,
  primary_color: "#8B5CF6",
  secondary_color: "#3B82F6",
  accent_color: "#F59E0B",
  custom_domain: null,
  font_family: null,
  slogan: null,
  custom_css: null,
};

export const BRANDING_CHANGED = "omniflow:branding-changed";

export const useBranding = () => {
  const { session, isSuperAdmin, effectiveTenantId } = useAuth();
  const [branding, setBranding] = useState<BrandingConfig>(DEFAULT_BRANDING);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (session?.user) {
      loadBranding();
    } else {
      setBranding(DEFAULT_BRANDING);
      setLoading(false);
    }
  }, [session, isSuperAdmin, effectiveTenantId]);

  // Configurações › Sua marca avisa quando a logo ou o nome mudam, para o menu trocar na hora
  useEffect(() => {
    const reload = () => { if (session?.user) loadBranding(); };
    window.addEventListener(BRANDING_CHANGED, reload);
    return () => window.removeEventListener(BRANDING_CHANGED, reload);
  }, [session, isSuperAdmin, effectiveTenantId]);

  useEffect(() => {
    const hasActiveGlobalTheme = Array.from(document.body.classList).some((className) => className.startsWith("theme-"));

    applyColors(branding.primary_color, branding.secondary_color, branding.accent_color, !hasActiveGlobalTheme);

    const root = document.documentElement;
    root.style.setProperty("--brand-primary", hexToHslString(branding.primary_color));
    root.style.setProperty("--brand-secondary", hexToHslString(branding.secondary_color));
    root.style.setProperty("--brand-accent", hexToHslString(branding.accent_color));

    if (branding.font_family) {
      root.style.setProperty("--brand-font-family", branding.font_family);
    } else {
      root.style.removeProperty("--brand-font-family");
    }

    if (branding.favicon_url) {
      let link = document.querySelector("link[rel='icon']") as HTMLLinkElement | null;
      if (!link) {
        link = document.createElement("link");
        link.rel = "icon";
        document.head.appendChild(link);
      }
      link.href = branding.favicon_url;
    }

    if (branding.name) {
      document.title = branding.name;
    }

    const styleId = "tenant-custom-branding-css";
    const existingStyle = document.getElementById(styleId);

    if (branding.custom_css?.trim()) {
      const style = existingStyle || document.createElement("style");
      style.id = styleId;
      style.textContent = branding.custom_css;
      if (!existingStyle) {
        document.head.appendChild(style);
      }
    } else {
      existingStyle?.remove();
    }
  }, [branding]);

  const loadBranding = async () => {
    try {
      if (isSuperAdmin) {
        const { data: landing } = await db
          .from("landing_page_settings")
          .select("hero_title, logo_url, favicon_url, primary_color, secondary_color, accent_color")
          .maybeSingle();

        if (landing) {
          setBranding({
            name: landing.hero_title || DEFAULT_BRANDING.name,
            logo_url: landing.logo_url,
            favicon_url: landing.favicon_url,
            primary_color: landing.primary_color || DEFAULT_BRANDING.primary_color,
            secondary_color: landing.secondary_color || DEFAULT_BRANDING.secondary_color,
            accent_color: landing.accent_color || DEFAULT_BRANDING.accent_color,
            custom_domain: null,
            font_family: null,
            slogan: null,
            custom_css: null,
          });
          return;
        }
      }

      // Use effectiveTenantId instead of querying user_roles
      const tenantId = effectiveTenantId;

      if (!tenantId) {
        setBranding(DEFAULT_BRANDING);
        return;
      }

      const { data: tenantData } = await db
        .from("tenants")
        .select("name, slogan, logo_url, primary_color, secondary_color, accent_color, custom_domain, font_family, custom_css")
        .eq("id", tenantId)
        .single();

      if (tenantData) {
        const customCss = typeof tenantData.custom_css === "string"
          ? tenantData.custom_css
          : tenantData.custom_css && typeof tenantData.custom_css === "object" && "css" in tenantData.custom_css
            ? String((tenantData.custom_css as { css?: string }).css || "")
            : null;

        setBranding({
          name: tenantData.name || DEFAULT_BRANDING.name,
          logo_url: tenantData.logo_url,
          // A logo da empresa também vira o ícone da aba do navegador
          favicon_url: tenantData.logo_url || null,
          primary_color: tenantData.primary_color || DEFAULT_BRANDING.primary_color,
          secondary_color: tenantData.secondary_color || DEFAULT_BRANDING.secondary_color,
          accent_color: tenantData.accent_color || DEFAULT_BRANDING.accent_color,
          custom_domain: tenantData.custom_domain,
          font_family: tenantData.font_family,
          slogan: tenantData.slogan,
          custom_css: customCss,
        });
      }
    } catch (error) {
      console.error("Error loading branding:", error);
    } finally {
      setLoading(false);
    }
  };

  const applyColors = (primaryColor: string, secondaryColor: string, accentColor: string, overwriteCoreTokens = true) => {
    const root = document.documentElement;

    if (overwriteCoreTokens) {
      root.style.setProperty("--primary", hexToHslString(primaryColor));
      root.style.setProperty("--secondary", hexToHslString(secondaryColor));
      root.style.setProperty("--accent", hexToHslString(accentColor));
      root.style.setProperty("--ring", hexToHslString(primaryColor));
      root.style.setProperty("--sidebar-primary", hexToHslString(primaryColor));
      root.style.setProperty("--sidebar-ring", hexToHslString(primaryColor));
      root.style.setProperty("--primary-foreground", readableForegroundHsl(primaryColor));
      root.style.setProperty("--secondary-foreground", readableForegroundHsl(secondaryColor));
      root.style.setProperty("--accent-foreground", readableForegroundHsl(accentColor));
      root.style.setProperty("--sidebar-primary-foreground", readableForegroundHsl(primaryColor));
      root.style.setProperty("--gradient-primary", buildBrandGradient([primaryColor, secondaryColor, accentColor]));
    }
  };

  return { branding, loading };
};
