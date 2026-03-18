import { useMemo } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Monitor, Smartphone, Star, MessageSquare, TrendingUp, Zap, Shield, Quote } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useState } from "react";

interface LandingPreviewProps {
  formData: Record<string, any>;
  banners?: { image_url: string; title?: string; link?: string }[];
  showSupportChat?: boolean;
  supportChatMode?: string;
}

export function LandingPreview({ formData, banners = [], showSupportChat = false, supportChatMode = "direct" }: LandingPreviewProps) {
  const [viewMode, setViewMode] = useState<"desktop" | "mobile">("desktop");

  const colors = useMemo(() => ({
    primary: formData.primary_color || "#8B5CF6",
    secondary: formData.secondary_color || "#3B82F6",
    accent: formData.accent_color || "#10B981",
  }), [formData.primary_color, formData.secondary_color, formData.accent_color]);

  const isMobile = viewMode === "mobile";

  return (
    <div className="h-full flex flex-col">
      {/* View Mode Toggle */}
      <div className="flex items-center gap-2 p-2 border-b bg-muted/30">
        <Button variant={viewMode === "desktop" ? "default" : "ghost"} size="sm" onClick={() => setViewMode("desktop")}>
          <Monitor className="h-4 w-4 mr-1" /> Desktop
        </Button>
        <Button variant={viewMode === "mobile" ? "default" : "ghost"} size="sm" onClick={() => setViewMode("mobile")}>
          <Smartphone className="h-4 w-4 mr-1" /> Mobile
        </Button>
      </div>

      {/* Preview Content */}
      <ScrollArea className="flex-1">
        <div
          className={`bg-background border rounded-lg overflow-hidden transition-all mx-auto my-4 ${isMobile ? "max-w-[375px]" : "max-w-full"}`}
          style={{ minHeight: "600px" }}
        >
          {/* Hero Section */}
          <div
            className="p-6 sm:p-8 text-center text-white relative"
            style={{ background: `linear-gradient(135deg, ${colors.primary}20, ${colors.secondary}20)` }}
          >
            {formData.logo_url && (
              <img src={formData.logo_url} alt="Logo" className="h-10 mx-auto mb-4 object-contain" />
            )}
            <h1 className={`font-bold mb-3 bg-clip-text text-transparent bg-gradient-to-r ${isMobile ? "text-xl" : "text-3xl"}`}
              style={{ backgroundImage: `linear-gradient(to right, ${colors.primary}, ${colors.secondary})` }}>
              {formData.hero_title || "Título Principal"}
            </h1>
            <p className={`text-muted-foreground mb-4 ${isMobile ? "text-sm" : "text-base"}`}>
              {formData.hero_subtitle || "Subtítulo descritivo"}
            </p>
            <button className="px-5 py-2.5 rounded-full font-semibold text-white text-sm" style={{ backgroundColor: colors.primary }}>
              {formData.hero_cta_text || "Começar Agora"}
            </button>
          </div>

          {/* Banners Carousel Preview */}
          {banners.length > 0 && (
            <div className="p-4 bg-background">
              <div className="rounded-xl overflow-hidden shadow-md relative">
                <img
                  src={banners[0].image_url}
                  alt={banners[0].title || "Banner"}
                  className={`w-full object-cover ${isMobile ? "aspect-[3/1]" : "aspect-[4/1]"}`}
                />
                {banners[0].title && (
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent flex items-end p-4">
                    <span className="text-white font-bold text-sm">{banners[0].title}</span>
                  </div>
                )}
                {banners.length > 1 && (
                  <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex gap-1.5">
                    {banners.map((_, i) => (
                      <div key={i} className={`w-2 h-2 rounded-full ${i === 0 ? "bg-white" : "bg-white/50"}`} />
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Stats Section */}
          <div className="p-6 bg-muted/20">
            <div className={`grid gap-3 ${isMobile ? "grid-cols-1" : "grid-cols-3"}`}>
              {[1, 2, 3].map((num) => (
                <div key={num} className="text-center p-3 bg-card rounded-lg border">
                  <div className="text-xl font-bold" style={{ color: colors.primary }}>
                    {formData[`stats_${num}_value`] || "0"}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {formData[`stats_${num}_label`] || "Estatística"}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Features Section */}
          <div className="p-6">
            <h2 className="text-lg font-bold text-center mb-4">Recursos</h2>
            <div className={`grid gap-3 ${isMobile ? "grid-cols-1" : "grid-cols-2"}`}>
              {[1, 2, 3, 4].map((num) => (
                <div key={num} className="p-3 border rounded-lg">
                  <div className="w-8 h-8 rounded-lg mb-2 flex items-center justify-center text-white text-sm" style={{ backgroundColor: colors.primary }}>
                    {num}
                  </div>
                  <h3 className="font-semibold text-sm mb-1">
                    {formData[`feature_${num}_title`] || `Feature ${num}`}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    {formData[`feature_${num}_description`] || "Descrição"}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Benefits Section */}
          <div className="p-6 bg-muted/10">
            <h2 className="text-lg font-bold text-center mb-4">Por que escolher?</h2>
            <div className={`grid gap-3 ${isMobile ? "grid-cols-1" : "grid-cols-2"}`}>
              {[1, 2, 3, 4].map((num) => {
                const icons = [TrendingUp, Zap, TrendingUp, Shield];
                const Icon = icons[num - 1];
                return (
                  <div key={num} className="flex gap-3 p-3 border rounded-lg items-start">
                    <div className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0" style={{ backgroundColor: `${colors.primary}20` }}>
                      <Icon className="w-4 h-4" style={{ color: colors.primary }} />
                    </div>
                    <div>
                      <h3 className="font-semibold text-sm">{formData[`benefit_${num}_title`] || `Benefício ${num}`}</h3>
                      <p className="text-xs text-muted-foreground">{formData[`benefit_${num}_description`] || "Descrição"}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Testimonials Section */}
          {(formData.testimonial_1_text || formData.testimonial_2_text || formData.testimonial_3_text) && (
            <div className="p-6">
              <h2 className="text-lg font-bold text-center mb-4">Depoimentos</h2>
              <div className={`grid gap-3 ${isMobile ? "grid-cols-1" : "grid-cols-3"}`}>
                {[1, 2, 3].map((num) => {
                  const text = formData[`testimonial_${num}_text`];
                  if (!text) return null;
                  return (
                    <div key={num} className="p-3 border rounded-lg">
                      <div className="flex gap-0.5 mb-2">
                        {[...Array(5)].map((_, i) => (
                          <Star key={i} className="w-3 h-3 fill-current" style={{ color: colors.primary }} />
                        ))}
                      </div>
                      <p className="text-xs text-muted-foreground mb-2 line-clamp-3">"{text}"</p>
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold text-white" style={{ backgroundColor: colors.primary }}>
                          {(formData[`testimonial_${num}_author`] || "U").charAt(0)}
                        </div>
                        <div>
                          <div className="text-xs font-semibold">{formData[`testimonial_${num}_author`] || "Autor"}</div>
                          <div className="text-[10px] text-muted-foreground">{formData[`testimonial_${num}_role`] || ""}</div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* CTA Section */}
          <div className="p-6 text-center" style={{ background: `linear-gradient(135deg, ${colors.secondary}15, ${colors.primary}15)` }}>
            <h2 className="text-lg font-bold mb-2" style={{ color: colors.primary }}>
              {formData.cta_title || "Pronto para começar?"}
            </h2>
            <p className="text-sm text-muted-foreground mb-3">
              {formData.cta_subtitle || "Junte-se a nós"}
            </p>
            <button className="px-5 py-2 rounded-full font-semibold text-white text-sm" style={{ backgroundColor: colors.primary }}>
              {formData.cta_button_text || "Começar"}
            </button>
          </div>

          {/* Footer */}
          <div className="p-4 bg-card border-t text-center text-xs text-muted-foreground">
            <p>{formData.footer_text || "© 2025 Sua Empresa"}</p>
          </div>

          {/* Support Chat Indicator */}
          {showSupportChat && supportChatMode !== "disabled" && (
            <div className="fixed-preview-chat absolute bottom-3 right-3">
              <div className="w-10 h-10 rounded-full flex items-center justify-center text-white shadow-lg" style={{ backgroundColor: colors.primary }}>
                <MessageSquare className="w-5 h-5" />
              </div>
            </div>
          )}
        </div>
      </ScrollArea>
    </div>
  );
}
