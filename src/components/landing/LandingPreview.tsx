import { useMemo } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Monitor, Smartphone, Star, MessageSquare, TrendingUp, Zap, Shield, Quote, ChevronLeft, ChevronRight, ArrowRight, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useState, useEffect } from "react";
import { buildBrandGradient, getReadableForeground, hexToHsla } from "@/lib/color-utils";
import * as LucideIcons from "lucide-react";
import { useLanguage } from "@/hooks/useLanguage";
import { landingText, type LandingFaq, type LandingModule } from "@/lib/landing/content";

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
  bannerRotationSpeed?: number;
  modules?: LandingModule[];
  faq?: LandingFaq[];
  texts?: Record<string, string>;
  sections?: Record<string, boolean>;
}

export function LandingPreview({ formData, banners = [], showSupportChat = false, supportChatMode = "direct", bannerRotationSpeed = 5, modules = [], faq = [], texts = {}, sections = {} }: LandingPreviewProps) {
  const { t } = useLanguage();
  const tx = landingText({ texts }, t);
  const on = (key: string) => sections[key] !== false;
  const [viewMode, setViewMode] = useState<"desktop" | "mobile">("desktop");
  const [currentBanner, setCurrentBanner] = useState(0);

  const colors = useMemo(() => ({
    primary: formData.primary_color || "#8B5CF6",
    secondary: formData.secondary_color || "#3B82F6",
    accent: formData.accent_color || "#10B981",
  }), [formData.primary_color, formData.secondary_color, formData.accent_color]);
  const gradient = useMemo(() => buildBrandGradient([colors.primary, colors.secondary, colors.accent]), [colors]);
  const primaryForeground = useMemo(() => getReadableForeground(colors.primary), [colors.primary]);

  const isMobile = viewMode === "mobile";

  // Filter banners to only those with actual image URLs
  const validBanners = useMemo(() => banners.filter(b => b.image_url && b.image_url.trim() !== ""), [banners]);

  // Auto-rotate banners
  useEffect(() => {
    if (validBanners.length <= 1) return;
    const timer = setInterval(() => setCurrentBanner(p => (p + 1) % validBanners.length), bannerRotationSpeed * 1000);
    return () => clearInterval(timer);
  }, [bannerRotationSpeed, validBanners.length]);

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
          <div className="relative overflow-hidden border-b bg-background">
            <div className="absolute inset-0 surface-mesh hero-grid opacity-80" />
            <div className={`relative grid gap-6 p-6 sm:p-8 ${isMobile ? "grid-cols-1" : "lg:grid-cols-[0.9fr_1.1fr] items-center"}`}>
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex w-fit items-center rounded-full border bg-card/80 px-3 py-1 text-[10px] font-medium uppercase tracking-[0.2em] text-muted-foreground">
                    Plataforma omnichannel
                  </span>
                  <span className="inline-flex w-fit items-center rounded-full px-3 py-1 text-[10px] font-medium" style={{ backgroundColor: hexToHsla(colors.accent, 0.14), color: colors.accent }}>
                    Nova experiência visual
                  </span>
                </div>

                {formData.logo_url && (
                  <img src={formData.logo_url} alt="Logo" className="h-10 object-contain" />
                )}

                <h1 className={`font-bold leading-tight text-balance ${isMobile ? "text-2xl" : "text-4xl"}`}>
                  {formData.hero_title || "Título Principal"}
                </h1>
                <p className={`text-muted-foreground text-balance ${isMobile ? "text-sm" : "text-base"}`}>
                  {formData.hero_subtitle || "Subtítulo descritivo"}
                </p>

                <div className={`flex gap-3 ${isMobile ? "flex-col" : "flex-row items-center"}`}>
                  <button className="inline-flex items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold shadow-md" style={{ backgroundColor: colors.primary, color: primaryForeground }}>
                    {formData.hero_cta_text || "Começar Agora"}
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <button className="inline-flex items-center justify-center rounded-full border px-5 py-2.5 text-sm font-medium text-foreground">
                    Ver demonstração
                  </button>
                </div>

                <div className={`grid gap-2 ${isMobile ? "grid-cols-1" : "grid-cols-3"}`}>
                  {[1, 2, 3].map((num) => (
                    <div key={num} className="rounded-2xl border bg-card/80 p-3 backdrop-blur-xs">
                      <div className="text-sm font-bold" style={{ color: num === 2 ? colors.secondary : num === 3 ? colors.accent : colors.primary }}>
                        {formData[`stats_${num}_value`] || "0"}
                      </div>
                      <div className="text-[10px] text-muted-foreground">{formData[`stats_${num}_label`] || "Métrica"}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="relative">
                <div className="absolute inset-6 rounded-full blur-3xl" style={{ background: hexToHsla(colors.primary, 0.22) }} />
                <div className="relative rounded-[1.75rem] border bg-card/90 p-3 shadow-lg">
                  <div className="rounded-[1.25rem] overflow-hidden" style={{ background: gradient }}>
                    {formData.hero_image_url ? (
                      <img
                        src={formData.hero_image_url}
                        alt={formData.hero_title || "Imagem principal da landing page"}
                        className={`w-full object-cover ${isMobile ? "aspect-4/3" : "aspect-4/5"}`}
                      />
                    ) : (
                      <div className={`flex items-center justify-center p-6 ${isMobile ? "aspect-4/3" : "aspect-4/5"}`} style={{ color: primaryForeground }}>
                        <div className="w-full max-w-[240px] rounded-3xl border border-background/20 bg-background/10 p-4 backdrop-blur-xs">
                          <div className="mb-4 flex items-center justify-between">
                            <span className="text-xs font-semibold">Central omnichannel</span>
                            <MessageSquare className="h-4 w-4" />
                          </div>
                          <div className="space-y-2">
                            {[72, 54, 88].map((width, index) => (
                              <div key={width} className="space-y-1">
                                <div className="h-2 rounded-full bg-background/15" />
                                <div className="h-2 rounded-full bg-background/25" style={{ width: `${width}%` }} />
                              </div>
                            ))}
                          </div>
                          <div className="mt-4 grid grid-cols-2 gap-2 text-[10px]">
                            <div className="rounded-xl bg-background/15 p-2">IA + tickets</div>
                            <div className="rounded-xl bg-background/15 p-2">CRM + vendas</div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className={`-mt-6 ${isMobile ? "mx-2" : "mx-4"}`}>
                    <div className="rounded-2xl border bg-background/90 p-3 shadow-md backdrop-blur-xs">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-xs font-semibold">Prova social</span>
                        <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
                          <Check className="h-3 w-3 text-primary" /> setup rápido
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-center">
                        {[1, 2, 3].map((num) => (
                          <div key={num} className="rounded-xl border bg-card/60 px-2 py-2">
                            <div className="text-xs font-bold">{formData[`stats_${num}_value`] || "0"}</div>
                            <div className="text-[9px] text-muted-foreground">{formData[`stats_${num}_label`] || "Indicador"}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Banners Carousel Preview */}
          {on("banners") && validBanners.length > 0 && (
            <div className="p-4 bg-background">
              <div className="rounded-xl overflow-hidden shadow-md relative group">
                <img
                  src={validBanners[currentBanner]?.image_url}
                  alt={validBanners[currentBanner]?.title || "Banner"}
                  className={`w-full object-cover ${isMobile ? "aspect-3/1" : "aspect-4/1"}`}
                  onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                />
                {validBanners[currentBanner]?.title && (
                  <div className="absolute inset-0 bg-linear-to-t from-black/60 to-transparent flex items-end p-4">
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
          {on("stats") && <div className="p-6 bg-muted/20">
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
          </div>}

          {/* Features Section */}
          {on("features") && <div className="p-6">
            <h2 className="text-lg font-bold text-center mb-4">{tx("featuresTitle")}</h2>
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
          </div>}

          {/* Todas as funções */}
          {on("modules") && modules.length > 0 && (
            <div className="p-6 bg-muted/20">
              <h2 className="text-lg font-bold text-center mb-4">{tx("modulesTitle")}</h2>
              <div className={`grid gap-3 ${isMobile ? "grid-cols-1" : "grid-cols-3"}`}>
                {modules.filter((m) => m.title).map((m, i) => {
                  const Icon = (LucideIcons as any)[m.icon] || LucideIcons.Star;
                  return (
                    <div key={i} className="p-3 border rounded-lg bg-card">
                      <div className="flex items-center gap-2 mb-1">
                        <Icon className="w-4 h-4 shrink-0" style={{ color: colors.primary }} />
                        <h3 className="font-semibold text-sm">{m.title}</h3>
                      </div>
                      <p className="text-xs text-muted-foreground">{m.description}</p>
                      {m.items.filter(Boolean).length > 0 && (
                        <ul className="mt-1 space-y-0.5 text-[11px]">
                          {m.items.filter(Boolean).map((item, j) => <li key={j} className="flex gap-1"><Check className="w-3 h-3 shrink-0" style={{ color: colors.primary }} />{item}</li>)}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Benefits Section */}
          {on("benefits") && <div className="p-6 bg-muted/10">
            <h2 className="text-lg font-bold text-center mb-4">Por que escolher?</h2>
            <div className={`grid gap-3 ${isMobile ? "grid-cols-1" : "grid-cols-2"}`}>
              {[1, 2, 3, 4].map((num) => {
                const icons = [TrendingUp, Zap, TrendingUp, Shield];
                const iconColors = [colors.primary, colors.secondary, colors.accent, colors.primary];
                const Icon = icons[num - 1];
                return (
                  <div key={num} className="flex gap-3 p-3 border rounded-lg items-start">
                    <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0" style={{ backgroundColor: `${iconColors[num - 1]}20` }}>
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
          </div>}

          {/* Testimonials Section */}
          {on("testimonials") && (formData.testimonial_1_text || formData.testimonial_2_text || formData.testimonial_3_text) && (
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

          {/* Perguntas frequentes */}
          {on("faq") && faq.some((q) => q.question) && (
            <div className="p-6">
              <h2 className="text-lg font-bold text-center mb-4">{tx("faqTitle")}</h2>
              <div className="space-y-2">
                {faq.filter((q) => q.question).map((q, i) => (
                  <div key={i} className="p-3 border rounded-lg">
                    <p className="text-sm font-semibold">{q.question}</p>
                    <p className="text-xs text-muted-foreground mt-1">{q.answer}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* CTA Section */}
          {on("cta") && <div className="p-6 text-center" style={{ background: `linear-gradient(135deg, ${colors.secondary}15, ${colors.primary}15)` }}>
            <h2 className="text-lg font-bold mb-2" style={{ color: colors.primary }}>
              {formData.cta_title || "Pronto para começar?"}
            </h2>
            <p className="text-sm text-muted-foreground mb-3">
              {formData.cta_subtitle || "Junte-se a nós"}
            </p>
            <button className="px-5 py-2 rounded-full font-semibold text-white text-sm" style={{ backgroundColor: colors.primary }}>
              {formData.cta_button_text || "Começar"}
            </button>
          </div>}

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
