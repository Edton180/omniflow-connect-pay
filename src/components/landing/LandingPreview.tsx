import { useMemo } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Monitor, Smartphone, Star, MessageSquare, TrendingUp, Zap, Shield, Quote, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useState, useEffect } from "react";

interface BannerItem {
  image_url: string;
  title?: string;
  link?: string;
}

interface LandingPreviewProps {
  formData: Record<string, any>;
  banners?: BannerItem[];
  showSupportChat?: boolean;
  supportChatMode?: string;
}

export function LandingPreview({ formData, banners = [], showSupportChat = false, supportChatMode = "direct" }: LandingPreviewProps) {
  const [viewMode, setViewMode] = useState<"desktop" | "mobile">("desktop");
  const [currentBanner, setCurrentBanner] = useState(0);

  const colors = useMemo(() => ({
    primary: formData.primary_color || "#8B5CF6",
    secondary: formData.secondary_color || "#3B82F6",
    accent: formData.accent_color || "#10B981",
  }), [formData.primary_color, formData.secondary_color, formData.accent_color]);

  const isMobile = viewMode === "mobile";

  // Filter banners to only those with actual image URLs
  const validBanners = useMemo(() => banners.filter(b => b.image_url && b.image_url.trim() !== ""), [banners]);

  // Auto-rotate banners
  useEffect(() => {
    if (validBanners.length <= 1) return;
    const timer = setInterval(() => setCurrentBanner(p => (p + 1) % validBanners.length), 4000);
    return () => clearInterval(timer);
  }, [validBanners.length]);

  // Reset current banner when banners change
  useEffect(() => {
    if (currentBanner >= validBanners.length) setCurrentBanner(0);
  }, [validBanners.length, currentBanner]);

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
            className="p-6 sm:p-8 text-center relative"
            style={{ background: `linear-gradient(135deg, ${colors.primary}15, ${colors.secondary}15)` }}
          >
            {formData.logo_url && (
              <img src={formData.logo_url} alt="Logo" className="h-10 mx-auto mb-4 object-contain" />
            )}
            <h1 className={`font-bold mb-3 bg-clip-text text-transparent ${isMobile ? "text-xl" : "text-3xl"}`}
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
          {validBanners.length > 0 && (
            <div className="p-4 bg-background">
              <div className="rounded-xl overflow-hidden shadow-md relative group">
                <img
                  src={validBanners[currentBanner]?.image_url}
                  alt={validBanners[currentBanner]?.title || "Banner"}
                  className={`w-full object-cover ${isMobile ? "aspect-[3/1]" : "aspect-[4/1]"}`}
                  onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                />
                {validBanners[currentBanner]?.title && (
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent flex items-end p-4">
                    <span className="text-white font-bold text-sm">{validBanners[currentBanner].title}</span>
                  </div>
                )}
                {validBanners.length > 1 && (
                  <>
                    <button onClick={() => setCurrentBanner(p => (p - 1 + validBanners.length) % validBanners.length)} className="absolute left-1 top-1/2 -translate-y-1/2 bg-black/40 hover:bg-black/60 text-white rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <ChevronLeft className="h-3 w-3" />
                    </button>
                    <button onClick={() => setCurrentBanner(p => (p + 1) % validBanners.length)} className="absolute right-1 top-1/2 -translate-y-1/2 bg-black/40 hover:bg-black/60 text-white rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <ChevronRight className="h-3 w-3" />
                    </button>
                    <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex gap-1.5">
                      {validBanners.map((_, i) => (
                        <button key={i} onClick={() => setCurrentBanner(i)} className={`w-2 h-2 rounded-full transition-all ${i === currentBanner ? "bg-white scale-125" : "bg-white/50"}`} />
                      ))}
                    </div>
                  </>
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
                const iconColors = [colors.primary, colors.secondary, colors.accent, colors.primary];
                const Icon = icons[num - 1];
                return (
                  <div key={num} className="flex gap-3 p-3 border rounded-lg items-start">
                    <div className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0" style={{ backgroundColor: `${iconColors[num - 1]}20` }}>
                      <Icon className="w-4 h-4" style={{ color: iconColors[num - 1] }} />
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
                  const starColors = [colors.primary, colors.secondary, colors.accent];
                  return (
                    <div key={num} className="p-3 border rounded-lg">
                      <div className="flex gap-0.5 mb-2">
                        {[...Array(5)].map((_, i) => (
                          <Star key={i} className="w-3 h-3 fill-current" style={{ color: starColors[num - 1] }} />
                        ))}
                      </div>
                      <p className="text-xs text-muted-foreground mb-2 line-clamp-3">"{text}"</p>
                      <div className="flex items-center gap-2">
                        {formData[`testimonial_${num}_avatar`] ? (
                          <img src={formData[`testimonial_${num}_avatar`]} alt="" className="w-6 h-6 rounded-full object-cover" />
                        ) : (
                          <div className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold text-white" style={{ backgroundColor: starColors[num - 1] }}>
                            {(formData[`testimonial_${num}_author`] || "U").charAt(0)}
                          </div>
                        )}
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

          {/* Footer Preview */}
          <div className="p-4 bg-card border-t">
            <div className={`grid gap-4 mb-4 ${isMobile ? "grid-cols-1" : "grid-cols-3"}`}>
              {/* Company */}
              <div>
                {formData.logo_url && <img src={formData.logo_url} alt="Logo" className="h-6 mb-2 object-contain" />}
                <p className="text-[10px] text-muted-foreground line-clamp-2">{formData.footer_company_description || ""}</p>
              </div>
              {/* Links */}
              <div>
                <h4 className="text-[10px] font-semibold mb-1">Links</h4>
                {[1, 2, 3, 4].map(n => formData[`footer_link_${n}_text`] && (
                  <div key={n} className="text-[10px] text-muted-foreground">{formData[`footer_link_${n}_text`]}</div>
                ))}
              </div>
              {/* Social */}
              <div>
                <h4 className="text-[10px] font-semibold mb-1">Social</h4>
                <div className="flex gap-1">
                  {formData.social_twitter_url && formData.social_twitter_url !== "#" && <div className="w-4 h-4 rounded bg-muted" />}
                  {formData.social_github_url && formData.social_github_url !== "#" && <div className="w-4 h-4 rounded bg-muted" />}
                  {formData.social_linkedin_url && formData.social_linkedin_url !== "#" && <div className="w-4 h-4 rounded bg-muted" />}
                </div>
              </div>
            </div>
            <div className="text-center text-[10px] text-muted-foreground border-t pt-2">
              <p>{formData.footer_text || "© 2025 Sua Empresa"}</p>
            </div>
          </div>

          {/* Support Chat Indicator */}
          {showSupportChat && supportChatMode !== "disabled" && (
            <div className="sticky bottom-0 flex justify-end p-3">
              <div className="w-12 h-12 rounded-full flex items-center justify-center text-white shadow-lg relative" style={{ backgroundColor: colors.primary }}>
                <MessageSquare className="w-6 h-6" />
                <span className="absolute inset-0 rounded-full animate-ping opacity-20" style={{ backgroundColor: colors.primary }} />
              </div>
            </div>
          )}
        </div>
      </ScrollArea>
    </div>
  );
}
