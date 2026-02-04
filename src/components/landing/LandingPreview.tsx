import { useMemo } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Monitor, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useState } from "react";

interface LandingPreviewProps {
  formData: Record<string, any>;
}

export function LandingPreview({ formData }: LandingPreviewProps) {
  const [viewMode, setViewMode] = useState<"desktop" | "mobile">("desktop");

  const previewStyles = useMemo(() => ({
    primary: formData.primary_color || "#8B5CF6",
    secondary: formData.secondary_color || "#3B82F6",
    accent: formData.accent_color || "#10B981",
  }), [formData.primary_color, formData.secondary_color, formData.accent_color]);

  return (
    <div className="h-full flex flex-col">
      {/* View Mode Toggle */}
      <div className="flex items-center gap-2 p-2 border-b bg-muted/30">
        <Button
          variant={viewMode === "desktop" ? "default" : "ghost"}
          size="sm"
          onClick={() => setViewMode("desktop")}
        >
          <Monitor className="h-4 w-4 mr-1" />
          Desktop
        </Button>
        <Button
          variant={viewMode === "mobile" ? "default" : "ghost"}
          size="sm"
          onClick={() => setViewMode("mobile")}
        >
          <Smartphone className="h-4 w-4 mr-1" />
          Mobile
        </Button>
      </div>

      {/* Preview Content */}
      <ScrollArea className="flex-1">
        <div 
          className={`bg-background border rounded-lg overflow-hidden transition-all mx-auto my-4 ${
            viewMode === "mobile" ? "max-w-[375px]" : "max-w-full"
          }`}
          style={{ minHeight: "600px" }}
        >
          {/* Hero Section Preview */}
          <div 
            className="p-8 text-center text-white"
            style={{ 
              background: `linear-gradient(135deg, ${previewStyles.primary}, ${previewStyles.secondary})` 
            }}
          >
            {formData.logo_url && (
              <img 
                src={formData.logo_url} 
                alt="Logo" 
                className="h-12 mx-auto mb-4 object-contain"
              />
            )}
            <h1 className={`font-bold mb-4 ${viewMode === "mobile" ? "text-xl" : "text-3xl"}`}>
              {formData.hero_title || "Título Principal"}
            </h1>
            <p className={`opacity-90 mb-6 ${viewMode === "mobile" ? "text-sm" : "text-lg"}`}>
              {formData.hero_subtitle || "Subtítulo descritivo"}
            </p>
            <button 
              className="px-6 py-3 rounded-lg font-semibold text-white"
              style={{ backgroundColor: previewStyles.accent }}
            >
              {formData.hero_cta_text || "Começar Agora"}
            </button>
          </div>

          {/* Stats Section Preview */}
          <div className="p-8 bg-muted/30">
            <div className={`grid gap-4 ${viewMode === "mobile" ? "grid-cols-1" : "grid-cols-3"}`}>
              {[1, 2, 3].map((num) => (
                <div key={num} className="text-center p-4 bg-card rounded-lg">
                  <div 
                    className="text-2xl font-bold"
                    style={{ color: previewStyles.primary }}
                  >
                    {formData[`stats_${num}_value`] || "0"}
                  </div>
                  <div className="text-sm text-muted-foreground">
                    {formData[`stats_${num}_label`] || "Estatística"}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Features Section Preview */}
          <div className="p-8">
            <h2 className="text-2xl font-bold text-center mb-6">Recursos</h2>
            <div className={`grid gap-4 ${viewMode === "mobile" ? "grid-cols-1" : "grid-cols-2"}`}>
              {[1, 2, 3, 4].map((num) => (
                <div key={num} className="p-4 border rounded-lg">
                  <div 
                    className="w-10 h-10 rounded-lg mb-3 flex items-center justify-center text-white text-lg"
                    style={{ backgroundColor: previewStyles.primary }}
                  >
                    {num}
                  </div>
                  <h3 className="font-semibold mb-1">
                    {formData[`feature_${num}_title`] || `Feature ${num}`}
                  </h3>
                  <p className="text-sm text-muted-foreground">
                    {formData[`feature_${num}_description`] || "Descrição"}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* CTA Section Preview */}
          <div 
            className="p-8 text-center text-white"
            style={{ 
              background: `linear-gradient(135deg, ${previewStyles.secondary}, ${previewStyles.primary})` 
            }}
          >
            <h2 className="text-2xl font-bold mb-2">
              {formData.cta_title || "Pronto para começar?"}
            </h2>
            <p className="opacity-90 mb-4">
              {formData.cta_subtitle || "Junte-se a nós"}
            </p>
            <button 
              className="px-6 py-3 rounded-lg font-semibold"
              style={{ backgroundColor: previewStyles.accent, color: "white" }}
            >
              {formData.cta_button_text || "Começar"}
            </button>
          </div>

          {/* Footer Preview */}
          <div className="p-6 bg-card border-t text-center text-sm text-muted-foreground">
            <p>{formData.footer_text || "© 2025 Sua Empresa"}</p>
          </div>
        </div>
      </ScrollArea>
    </div>
  );
}
