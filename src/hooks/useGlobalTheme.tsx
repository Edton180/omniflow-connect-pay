import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { db } from "@/lib/db";
import { buildBrandGradient, hexToHslString, readableForegroundHsl, hexToHsla, shiftHexLightness } from "@/lib/color-utils";

interface GlobalTheme {
  id: string;
  name: string;
  slug: string;
  primary_color: string;
  secondary_color: string;
  accent_color: string | null;
  background_gradient: string | null;
  is_active: boolean;
}

export function useGlobalTheme() {
  const [effectsEnabled, setEffectsEnabled] = useState(() => {
    const stored = localStorage.getItem("theme-effects-enabled");
    return stored !== "false";
  });

  const { data: activeTheme } = useQuery({
    queryKey: ["active-theme"],
    queryFn: async () => {
      try {
        // Tentar buscar do localStorage primeiro (fallback para não autenticados)
        const cachedTheme = localStorage.getItem("cached-active-theme");
        
        // Buscar tema ativo - esta query funciona para todos os usuários
        // devido à RLS policy "Public can view active themes"
        const { data, error } = await db
          .from("global_themes")
          .select("*")
          .eq("is_active", true)
          .maybeSingle();

        if (error) {
          console.error("Error fetching active theme:", error);
          // Se falhar, tentar usar cache do localStorage
          if (cachedTheme) {
            try {
              return JSON.parse(cachedTheme) as GlobalTheme;
            } catch {
              return null;
            }
          }
          return null;
        }
        
        // Cachear o tema no localStorage para fallback
        if (data) {
          localStorage.setItem("cached-active-theme", JSON.stringify(data));
        }
        
        return data as GlobalTheme | null;
      } catch (err) {
        console.error("Failed to fetch theme:", err);
        // Tentar usar cache do localStorage
        const cachedTheme = localStorage.getItem("cached-active-theme");
        if (cachedTheme) {
          try {
            return JSON.parse(cachedTheme) as GlobalTheme;
          } catch {
            return null;
          }
        }
        return null;
      }
    },
    staleTime: 1000 * 60 * 5, // Cache por 5 minutos
    refetchOnWindowFocus: false,
    retry: 2, // Tentar duas vezes em caso de erro
  });

  // Listen for toggle events from ThemeToggle
  useEffect(() => {
    const handleToggle = (e: CustomEvent) => {
      setEffectsEnabled(e.detail);
    };

    window.addEventListener("theme-effects-toggle" as any, handleToggle);
    return () => {
      window.removeEventListener("theme-effects-toggle" as any, handleToggle);
    };
  }, []);

  // Reaplica as cores do tema quando o modo claro/escuro muda (o tema pode ter cores próprias do escuro).
  const [darkClass, setDarkClass] = useState(() => document.documentElement.classList.contains("dark"));
  useEffect(() => {
    const el = document.documentElement;
    const obs = new MutationObserver(() => setDarkClass(el.classList.contains("dark")));
    obs.observe(el, { attributes: true, attributeFilter: ["class"] });
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (!activeTheme) return;

    const root = document.documentElement;
    const overrides = (activeTheme as any).css_overrides as Record<string, any> | null;
    const isDarkMode = document.documentElement.classList.contains("dark");
    const darkMode = overrides?.dark_mode || {};

    // Use dark mode colors if in dark mode and dark colors are defined
    const pColor = isDarkMode && darkMode.primary_color ? darkMode.primary_color : activeTheme.primary_color;
    const sColor = isDarkMode && darkMode.secondary_color ? darkMode.secondary_color : activeTheme.secondary_color;
    const aColor = isDarkMode && darkMode.accent_color ? darkMode.accent_color : activeTheme.accent_color;
    const bgGrad = isDarkMode && darkMode.background_gradient ? darkMode.background_gradient : activeTheme.background_gradient;

    const primaryHSL = hexToHslString(pColor);
    const secondaryHSL = hexToHslString(sColor);

    root.style.setProperty("--primary", primaryHSL);
    root.style.setProperty("--secondary", secondaryHSL);
    root.style.setProperty("--primary-light", shiftHexLightness(pColor, 10));
    root.style.setProperty("--primary-dark", shiftHexLightness(pColor, -10));
    root.style.setProperty("--secondary-light", shiftHexLightness(sColor, 10));
    root.style.setProperty("--ring", primaryHSL);
    root.style.setProperty("--sidebar-primary", primaryHSL);
    root.style.setProperty("--sidebar-ring", primaryHSL);
    // Texto dos botões e selos: escuro sobre cor clara, branco sobre cor escura (evita botão "sumido").
    root.style.setProperty("--primary-foreground", readableForegroundHsl(pColor));
    root.style.setProperty("--secondary-foreground", readableForegroundHsl(sColor));
    root.style.setProperty("--sidebar-primary-foreground", readableForegroundHsl(pColor));

    if (aColor) {
      root.style.setProperty("--accent", hexToHslString(aColor));
      root.style.setProperty("--accent-light", shiftHexLightness(aColor, 8));
      root.style.setProperty("--accent-foreground", readableForegroundHsl(aColor));
    }

    root.style.setProperty(
      "--gradient-primary",
      bgGrad || buildBrandGradient([pColor, sColor, aColor]),
    );
    root.style.setProperty(
      "--gradient-hero",
      `linear-gradient(180deg, hsl(var(--background)), ${hexToHsla(pColor, 0.14)} 54%, ${hexToHsla(sColor, 0.1)} 100%)`,
    );
    root.style.setProperty("--shadow-glow", `0 0 40px ${hexToHsla(pColor, 0.34)}`);
    root.style.setProperty("--shadow-md", `0 12px 34px -14px ${hexToHsla(pColor, 0.28)}`);

    // Handle effects enabled state from theme config
    if (overrides && overrides.effects_enabled === false) {
      setEffectsEnabled(false);
      localStorage.setItem("theme-effects-enabled", "false");
    }

    Array.from(document.body.classList)
      .filter((className) => className.startsWith("theme-"))
      .forEach((className) => document.body.classList.remove(className));

    document.body.dataset.activeTheme = activeTheme.slug;
    document.body.classList.add(`theme-${activeTheme.slug}`);

    // Salvar tema aplicado no localStorage para persistência
    localStorage.setItem("applied-theme-id", activeTheme.id);

    return () => {
      document.body.classList.remove(`theme-${activeTheme.slug}`);
      delete document.body.dataset.activeTheme;
    };
  }, [activeTheme, darkClass]);

  return { activeTheme, effectsEnabled, setEffectsEnabled };
}
