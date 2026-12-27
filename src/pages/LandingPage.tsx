import { useEffect, useState } from "react";
import { CookieNotice } from "@/components/privacy/CookieNotice";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/hooks/useLanguage";
import { db } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Check, ArrowRight, Star, Zap, Shield, TrendingUp, Quote, MessageSquare, ArrowUp } from "lucide-react";
import * as LucideIcons from "lucide-react";
import { LanguageSelector } from "@/components/LanguageSelector";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { AuthorCredit } from "@/components/common/AuthorCredit";
import { useCallback, useRef } from "react";

import omniflowLogo from "@/assets/omniflow-logo.png";
import { landingTitle, setPageSeo } from "@/lib/seo";
import { landingFaq, landingModules, landingText, sectionOn } from "@/lib/landing/content";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
function WebchatScriptInjector({ script }: { script: string }) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!script || !containerRef.current) return;
    const container = containerRef.current;
    // Clear previous
    container.innerHTML = '';
    
    // Parse and inject scripts properly
    const temp = document.createElement('div');
    temp.innerHTML = script;
    
    // Extract and execute script tags
    const scripts = temp.querySelectorAll('script');
    const nonScriptContent = script.replace(/<script[\s\S]*?<\/script>/gi, '');
    
    // Add non-script HTML
    if (nonScriptContent.trim()) {
      container.innerHTML = nonScriptContent;
    }
    
    // Execute scripts
    scripts.forEach((oldScript) => {
      const newScript = document.createElement('script');
      if (oldScript.src) {
        newScript.src = oldScript.src;
      } else {
        newScript.textContent = oldScript.textContent;
      }
      // Copy attributes
      Array.from(oldScript.attributes).forEach(attr => {
        if (attr.name !== 'src') newScript.setAttribute(attr.name, attr.value);
      });
      document.body.appendChild(newScript);
    });

    return () => {
      // Cleanup injected scripts
      container.innerHTML = '';
    };
  }, [script]);

  return <div ref={containerRef} id="webchat-injector" />;
}

function BannerCarousel({ banners, rotationSpeed = 5 }: { banners: { image_url?: string; image?: string; title?: string; link?: string }[]; rotationSpeed?: number }) {
  const [current, setCurrent] = useState(0);

  useEffect(() => {
    if (banners.length <= 1) return;
    const timer = setInterval(() => setCurrent(p => (p + 1) % banners.length), rotationSpeed * 1000);
    return () => clearInterval(timer);
  }, [banners.length, rotationSpeed]);

  const goTo = useCallback((i: number) => setCurrent(i), []);

  const banner = banners[current];
  const imgSrc = banner.image_url || banner.image || "";
  const Wrapper = banner.link ? 'a' : 'div';
  const wrapperProps = banner.link ? { href: banner.link, target: "_blank", rel: "noopener noreferrer" } : {};

  return (
    <section className="py-6 sm:py-10 bg-background">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8 max-w-6xl">
        <div className="relative rounded-2xl overflow-hidden shadow-xl group">
          <Wrapper {...wrapperProps} className="block">
            <div className="aspect-3/1 sm:aspect-4/1 relative">
              <img
                src={imgSrc}
                alt={banner.title || 'Banner'}
                className="w-full h-full object-cover transition-opacity duration-500"
              />
              {banner.title && (
                <div className="absolute inset-0 bg-linear-to-t from-black/60 to-transparent flex items-end p-4 sm:p-8">
                  <h3 className="text-white text-lg sm:text-2xl md:text-3xl font-bold drop-shadow-lg">{banner.title}</h3>
                </div>
              )}
            </div>
          </Wrapper>
          {banners.length > 1 && (
            <>
              <button onClick={() => setCurrent(p => (p - 1 + banners.length) % banners.length)} className="absolute left-2 top-1/2 -translate-y-1/2 bg-black/40 hover:bg-black/60 text-white rounded-full p-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button onClick={() => setCurrent(p => (p + 1) % banners.length)} className="absolute right-2 top-1/2 -translate-y-1/2 bg-black/40 hover:bg-black/60 text-white rounded-full p-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                <ChevronRight className="h-5 w-5" />
              </button>
              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex gap-2">
                {banners.map((_, i) => (
                  <button key={i} onClick={() => goTo(i)} className={`w-2.5 h-2.5 rounded-full transition-all ${i === current ? 'bg-white scale-125' : 'bg-white/50 hover:bg-white/80'}`} />
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

// Animated counter component
function AnimatedCounter({ value, label, color }: { value: string; label: string; color: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [display, setDisplay] = useState("0");
  const [hasAnimated, setHasAnimated] = useState(false);

  useEffect(() => {
    if (!ref.current || hasAnimated) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setHasAnimated(true);
          const numericPart = value.replace(/[^0-9.]/g, "");
          const suffix = value.replace(/[0-9.]/g, "");
          const target = parseFloat(numericPart);
          if (isNaN(target)) { setDisplay(value); return; }
          const duration = 1500;
          const start = performance.now();
          const animate = (now: number) => {
            const elapsed = now - start;
            const progress = Math.min(elapsed / duration, 1);
            const eased = 1 - Math.pow(1 - progress, 3);
            const current = Math.floor(target * eased);
            setDisplay(`${current}${suffix}`);
            if (progress < 1) requestAnimationFrame(animate);
            else setDisplay(value);
          };
          requestAnimationFrame(animate);
        }
      },
      { threshold: 0.3 }
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [value, hasAnimated]);

  return (
    <Card ref={ref} className="text-center p-4 sm:p-6 md:p-8 hover-scale border-2 hover:border-primary/50 transition-all duration-300 bg-linear-to-br from-primary/5 to-transparent">
      <div className={`text-3xl sm:text-4xl md:text-5xl lg:text-6xl font-bold bg-clip-text text-transparent bg-linear-to-r ${color} mb-2 sm:mb-3`}>
        {display}
      </div>
      <div className="text-sm sm:text-base md:text-lg text-muted-foreground font-medium">{label}</div>
    </Card>
  );
}

// Scroll to top button
function ScrollToTop() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > 400);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  if (!visible) return null;

  return (
    <button
      onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
      className="fixed bottom-20 right-6 z-9997 w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-primary text-primary-foreground shadow-lg hover:scale-110 transition-all duration-300 flex items-center justify-center animate-fade-in"
      title="Voltar ao topo"
    >
      <ArrowUp className="h-5 w-5" />
    </button>
  );
}
const Index = () => {
  const { user, profile, loading } = useAuth();
  const navigate = useNavigate();
  const { t } = useLanguage();
  const [settings, setSettings] = useState<any>(null);
  const [plans, setPlans] = useState<any[]>([]);
  const [allowSignups, setAllowSignups] = useState(true);

  // "Ver site" do editor abre /?ver=site: mostra a página mesmo logado
  const verSite = new URLSearchParams(window.location.search).has("ver");

  useEffect(() => {
    if (!loading && user && !verSite) {
      if (!profile) {
        navigate('/setup');
      } else {
        navigate('/dashboard');
      }
    }
  }, [user, profile, loading, navigate, verSite]);

  useEffect(() => {
    fetchSettings();
    // Planos ativos (seção Planos) e se o cadastro de novas empresas está aberto
    db.functions.invoke("public-plans").then(({ data }) => setPlans(data?.plans || [])).catch(() => setPlans([]));
    db.functions.invoke("app-settings").then(({ data }) => {
      if (data?.success) setAllowSignups(data.allow_signups !== false);
    }).catch(() => {});
  }, []);

  // Aplicar favicon e meta tags dinamicamente
  useEffect(() => {
    if (settings?.favicon_url) {
      const link = document.querySelector("link[rel='icon']") as HTMLLinkElement;
      if (link) link.href = settings.favicon_url;
    }
    if (settings) {
      setPageSeo({
        title: landingTitle(settings.hero_title, settings.hero_subtitle),
        description: settings.meta_description || undefined,
        canonicalPath: "/",
      });
    }
  }, [settings]);

  // Default settings fallback
  const defaultSettings = {
    hero_title: 'OmniFlow',
    hero_subtitle: 'Plataforma Multi-Canal de Atendimento',
    hero_cta_text: 'Começar Agora',
    feature_1_title: 'Multi-Canal',
    feature_1_description: 'WhatsApp, Telegram, Instagram e mais em um só lugar',
    feature_1_icon: 'MessageSquare',
    feature_2_title: 'CRM Integrado',
    feature_2_description: 'Gerencie leads e contatos de forma inteligente',
    feature_2_icon: 'Users',
    feature_3_title: 'Automação IA',
    feature_3_description: 'Chatbots inteligentes e respostas automáticas',
    feature_3_icon: 'Bot',
    feature_4_title: 'Relatórios',
    feature_4_description: 'Analytics em tempo real para decisões estratégicas',
    feature_4_icon: 'BarChart',
    pricing_title: 'Planos e Preços',
    pricing_subtitle: 'Escolha o melhor plano para sua empresa',
    footer_text: '© 2025 OmniFlow. Todos os direitos reservados.',
    primary_color: '#6366f1',
    secondary_color: '#8b5cf6',
    meta_description: 'OmniFlow - Plataforma omnichannel de atendimento ao cliente',
    stats_1_value: '10K+',
    stats_1_label: 'Empresas Ativas',
    stats_2_value: '1M+',
    stats_2_label: 'Mensagens/Dia',
    stats_3_value: '99.9%',
    stats_3_label: 'Uptime Garantido',
    benefit_1_title: 'Aumente suas vendas',
    benefit_1_description: 'Transforme conversas em oportunidades de negócio',
    benefit_2_title: 'Respostas rápidas',
    benefit_2_description: 'Reduza o tempo de espera dos clientes em até 80%',
    benefit_3_title: 'Escale sem limites',
    benefit_3_description: 'Atenda milhares de clientes simultaneamente',
    benefit_4_title: 'Segurança total',
    benefit_4_description: 'Dados criptografados e conformidade com LGPD',
  };

  const fetchSettings = async () => {
    try {
      const { data, error } = await db
        .from('landing_page_settings')
        .select('*')
        .maybeSingle(); // Changed from .single() to .maybeSingle()

      if (error) {
        console.error('Error fetching landing page settings:', error);
        setSettings(defaultSettings);
        return;
      }

      // If no data found, use default settings
      if (!data) {
        setSettings(defaultSettings);
        return;
      }

      setSettings(data);
    } catch (error) {
      console.error('Error fetching landing page settings:', error);
      setSettings(defaultSettings);
    }
  };

  const getIcon = (iconName: string) => {
    const IconComponent = (LucideIcons as any)[iconName];
    return IconComponent || MessageSquare;
  };

  // Show loading only briefly, then fallback to defaults
  if (!settings) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-pulse">{t('common.loading')}</div>
      </div>
    );
  }

  // Tudo editável no Editor: textos fixos (vazio = padrão do idioma), seções visíveis, funções e perguntas
  const tx = landingText(settings, t);
  const show = (key: string) => sectionOn(settings, key);
  // Texto editável no Editor, com padrão em português quando o idioma não tem a chave
  const txOr = (key: string, padrao: string) => { const v = tx(key); return v === `landing.${key}` ? padrao : v; };
  const modules = landingModules(settings);
  const faq = landingFaq(settings).filter((q) => q.question && q.answer);

  const Feature1Icon = getIcon(settings.feature_1_icon);
  const Feature2Icon = getIcon(settings.feature_2_icon);
  const Feature3Icon = getIcon(settings.feature_3_icon);
  const Feature4Icon = getIcon(settings.feature_4_icon || 'Bot');
  // Rodapé: só aparecem os links com endereço (link sem destino parecia botão quebrado)
  const has = (url?: string | null) => Boolean(url && url.trim() && url.trim() !== '#');
  const pick = (items: { url?: string | null; text?: string | null }[]) =>
    items.filter((l) => has(l.url) && l.text).map((l) => ({ url: String(l.url).trim(), text: String(l.text) }));
  const socials = [
    { url: settings.social_twitter_url, label: 'X (Twitter)', icon: <svg className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" fill="currentColor" viewBox="0 0 24 24"><path d="M24 4.557c-.883.392-1.832.656-2.828.775 1.017-.609 1.798-1.574 2.165-2.724-.951.564-2.005.974-3.127 1.195-.897-.957-2.178-1.555-3.594-1.555-3.179 0-5.515 2.966-4.797 6.045-4.091-.205-7.719-2.165-10.148-5.144-1.29 2.213-.669 5.108 1.523 6.574-.806-.026-1.566-.247-2.229-.616-.054 2.281 1.581 4.415 3.949 4.89-.693.188-1.452.232-2.224.084.626 1.956 2.444 3.379 4.6 3.419-2.07 1.623-4.678 2.348-7.29 2.04 2.179 1.397 4.768 2.212 7.548 2.212 9.142 0 14.307-7.721 13.995-14.646.962-.695 1.797-1.562 2.457-2.549z"/></svg> },
    { url: settings.social_github_url, label: 'GitHub', icon: <svg className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" fill="currentColor" viewBox="0 0 24 24"><path d="M12 0c-6.626 0-12 5.373-12 12 0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23.957-.266 1.983-.399 3.003-.404 1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576 4.765-1.589 8.199-6.086 8.199-11.386 0-6.627-5.373-12-12-12z"/></svg> },
    { url: settings.social_linkedin_url, label: 'LinkedIn', icon: <svg className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" fill="currentColor" viewBox="0 0 24 24"><path d="M19 0h-14c-2.761 0-5 2.239-5 5v14c0 2.761 2.239 5 5 5h14c2.762 0 5-2.239 5-5v-14c0-2.761-2.238-5-5-5zm-11 19h-3v-11h3v11zm-1.5-12.268c-.966 0-1.75-.79-1.75-1.764s.784-1.764 1.75-1.764 1.75.79 1.75 1.764-.783 1.764-1.75 1.764zm13.5 12.268h-3v-5.604c0-3.368-4-3.113-4 0v5.604h-3v-11h3v1.765c1.396-2.586 7-2.777 7 2.476v6.759z"/></svg> },
  ].filter((sl) => has(sl.url));
  const usefulLinks = pick([1, 2, 3, 4].map((n) => ({ url: settings[`footer_link_${n}_url`], text: settings[`footer_link_${n}_text`] })));
  const supportLinks = [
    ...pick([
      { url: settings.support_help_url, text: tx('footer.helpCenter') },
      { url: settings.support_docs_url, text: tx('footer.documentation') },
    ]),
    // Página pública de status do sistema: sempre existe
    { url: has(settings.support_status_url) ? settings.support_status_url : '/status', text: tx('footer.systemStatus') },
    ...pick([{ url: settings.support_contact_url, text: tx('footer.contact') }]),
    { url: '/auth', text: tx('nav.login') },
  ];
  const legalLinks = pick([
    { url: settings.legal_terms_url, text: tx('footer.termsOfUse') },
    { url: settings.legal_privacy_url, text: tx('footer.privacy') },
    { url: settings.legal_cookies_url, text: tx('footer.cookies') },
  ]);
  const hasTestimonials = Boolean(settings.testimonial_1_text || settings.testimonial_2_text || settings.testimonial_3_text);

  return (
    <div className="min-h-screen bg-background overflow-x-hidden">
      <ScrollToTop />
      {/* Topo do site: logo, atalhos das seções, idioma e o acesso ao sistema */}
      <header className="sticky top-0 z-50 border-b bg-background/85 backdrop-blur-md">
        <nav className="container mx-auto flex h-14 sm:h-16 items-center justify-between gap-2 px-4 sm:px-6 lg:px-8" aria-label="Site">
          <a href="/" className="flex shrink-0 items-center gap-2" aria-label={settings.hero_title || "OmniFlow"}>
            <img src={settings.logo_url || omniflowLogo} alt="" className="h-8 sm:h-9 w-auto" />
            <span className="hidden sm:inline font-bold">{settings.hero_title || "OmniFlow"}</span>
          </a>
          <div className="hidden md:flex items-center gap-6 text-sm text-muted-foreground">
            {show('features') && <a href="#features" className="hover:text-primary transition-colors">{tx('nav.features')}</a>}
            {show('modules') && modules.length > 0 && <a href="#funcoes" className="hover:text-primary transition-colors">{tx('nav.modules')}</a>}
            {show('plans') && plans.length > 0 && <a href="#planos" className="hover:text-primary transition-colors">{tx('nav.plans')}</a>}
            {show('faq') && faq.length > 0 && <a href="#duvidas" className="hover:text-primary transition-colors">{tx('nav.faq')}</a>}
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2">
            <LanguageSelector variant="ghost" />
            {user ? (
              <Button size="sm" onClick={() => navigate('/dashboard')}>{tx('nav.dashboard')}</Button>
            ) : (
              <>
                <Button size="sm" variant="outline" onClick={() => navigate('/auth')}>{tx('nav.login')}</Button>
                {allowSignups && (
                  <Button size="sm" className="hidden sm:inline-flex" onClick={() => navigate('/signup')}>{tx('nav.signup')}</Button>
                )}
              </>
            )}
          </div>
        </nav>
      </header>

      {/* Hero Section - Image first */}
      <section className="relative overflow-hidden gradient-hero">
        <div className="absolute inset-0 bg-grid-white/5 bg-size-[20px_20px] sm:bg-size-[40px_40px]" />
        <div className="absolute inset-0 bg-linear-to-t from-background via-transparent to-transparent" />
        
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 md:py-20 lg:py-24 relative">
          <div className="max-w-6xl mx-auto">
            <div className="grid gap-6 sm:gap-8 lg:grid-cols-[0.92fr_1.08fr] lg:items-center animate-fade-in">
              <div className="space-y-4 sm:space-y-6 md:space-y-8 text-center lg:text-left">
                <div className="flex justify-center lg:justify-start">
                  <img src={settings.logo_url || omniflowLogo} alt={`Logo ${settings.hero_title || "OmniFlow"}`} className="h-10 sm:h-12 md:h-14 w-auto" />
                </div>

                <Badge variant="outline" className="px-3 py-1.5 sm:px-4 sm:py-2 text-xs sm:text-sm font-medium border-primary/20">
                  <Zap className="w-3 h-3 mr-1.5 sm:mr-2 inline" />
                  {tx('badge')}
                </Badge>

                <h1 className="text-3xl sm:text-4xl md:text-5xl lg:text-6xl xl:text-7xl font-bold tracking-tight text-balance">
                  <span className="bg-clip-text text-transparent bg-linear-to-r from-primary via-secondary to-accent">
                    {settings.hero_title}
                  </span>
                </h1>

                <p className="text-base sm:text-lg md:text-xl lg:text-2xl text-muted-foreground max-w-2xl mx-auto lg:mx-0 leading-relaxed text-balance">
                  {settings.hero_subtitle}
                </p>

                <div className="flex flex-col sm:flex-row gap-3 sm:gap-4 justify-center lg:justify-start items-center">
                  <Button
                    size="lg"
                    className="w-full sm:w-auto text-base sm:text-lg px-6 sm:px-8 py-5 sm:py-6 rounded-full hover-scale shadow-xl hover:shadow-2xl transition-all duration-300 group"
                    onClick={() => navigate(allowSignups ? '/signup' : '/auth')}
                  >
                    {settings.hero_cta_text}
                    <ArrowRight className="ml-2 h-4 w-4 sm:h-5 sm:w-5 group-hover:translate-x-1 transition-transform" />
                  </Button>
                  <Button
                    size="lg"
                    variant="outline"
                    className="w-full sm:w-auto text-base sm:text-lg px-6 sm:px-8 py-5 sm:py-6 rounded-full hover-scale border-2"
                    onClick={() => {
                      const featuresSection = document.getElementById(show('modules') ? 'funcoes' : 'features');
                      featuresSection?.scrollIntoView({ behavior: 'smooth' });
                    }}
                  >
                    {tx('learnMore')}
                  </Button>
                </div>

                <div className="flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-3 sm:gap-6 pt-2 text-xs sm:text-sm text-muted-foreground flex-wrap">
                  <div className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-primary" />
                    <span>{tx('noCard')}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-primary" />
                    <span>{tx('quickSetup')}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-primary" />
                    <span>{tx('support247')}</span>
                  </div>
                </div>
              </div>

              <div className="relative mt-4 lg:mt-0">
                <div className="absolute inset-4 rounded-full bg-primary/20 blur-3xl" />
                <div className="relative rounded-3xl sm:rounded-4xl border bg-card/80 p-2 sm:p-3 shadow-2xl backdrop-blur-xs">
                  <div className="overflow-hidden rounded-[1.25rem] sm:rounded-3xl bg-linear-to-br from-primary via-secondary to-accent">
                    {settings.hero_image_url ? (
                      <img src={settings.hero_image_url} alt={settings.hero_title} className="aspect-16/10 sm:aspect-4/3 lg:aspect-4/5 w-full object-cover" />
                    ) : (
                      <div className="aspect-16/10 sm:aspect-4/3 lg:aspect-4/5 p-4 sm:p-5 md:p-7 text-primary-foreground">
                        <div className="flex h-full flex-col justify-between rounded-2xl sm:rounded-3xl border border-white/20 bg-white/10 p-3 sm:p-4 backdrop-blur-xs">
                          <div className="flex items-center justify-between">
                            <Badge className="bg-white/15 text-white border-0 text-xs">{tx('heroCardBadge')}</Badge>
                            <MessageSquare className="h-4 w-4 sm:h-5 sm:w-5" />
                          </div>
                          <div className="space-y-3 sm:space-y-4">
                            <div>
                              <p className="text-[10px] sm:text-xs uppercase tracking-[0.2em] sm:tracking-[0.28em] opacity-80">{tx('heroCardKicker')}</p>
                              <h3 className="mt-1 sm:mt-2 text-lg sm:text-xl md:text-2xl font-bold leading-tight text-balance">{tx('heroCardTitle')}</h3>
                            </div>
                            <div className="grid grid-cols-2 gap-2 sm:gap-3">
                              <div className="rounded-xl sm:rounded-2xl bg-white/12 p-2 sm:p-3">
                                <p className="text-[10px] sm:text-xs opacity-80">{settings.stats_1_label}</p>
                                <p className="text-sm sm:text-lg font-bold">{settings.stats_1_value}</p>
                              </div>
                              <div className="rounded-xl sm:rounded-2xl bg-white/12 p-2 sm:p-3">
                                <p className="text-[10px] sm:text-xs opacity-80">{settings.stats_2_label}</p>
                                <p className="text-sm sm:text-lg font-bold">{settings.stats_2_value}</p>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Wave Separator */}
        <div className="absolute bottom-0 left-0 right-0">
          <svg className="w-full h-6 sm:h-8 md:h-12 fill-background" viewBox="0 0 1200 120" preserveAspectRatio="none">
            <path d="M321.39,56.44c58-10.79,114.16-30.13,172-41.86,82.39-16.72,168.19-17.73,250.45-.39C823.78,31,906.67,72,985.66,92.83c70.05,18.48,146.53,26.09,214.34,3V0H0V27.35A600.21,600.21,0,0,0,321.39,56.44Z"></path>
          </svg>
        </div>
      </section>

      {/* Banner Carousel Section */}
      {show('banners') && (() => {
        // Prefer JSONB banners array, fallback to legacy banner_1/2/3 fields
        let bannerList: any[];
        if (settings.banners && Array.isArray(settings.banners) && settings.banners.length > 0) {
          bannerList = (settings.banners as any[]).filter((b: any) => b.image_url);
        } else {
          bannerList = [
            { image_url: settings.banner_1_image, title: settings.banner_1_title, link: settings.banner_1_link },
            { image_url: settings.banner_2_image, title: settings.banner_2_title, link: settings.banner_2_link },
            { image_url: settings.banner_3_image, title: settings.banner_3_title, link: settings.banner_3_link },
          ].filter(b => b.image_url);
        }

        if (bannerList.length === 0) return null;

        return <BannerCarousel banners={bannerList} rotationSpeed={settings.banner_rotation_speed || 5} />;
      })()}

      {/* Floating Support Chat Widget */}
      {settings.show_support_chat && settings.support_chat_mode !== 'disabled' && (
        <>
          {/* Custom Webchat Script Injection — stable full-viewport container */}
          {(settings.support_chat_mode === 'webchat' || settings.support_chat_mode === 'both') && settings.custom_webchat_script && (
            <div className="fixed bottom-0 right-0 z-9999" style={{ pointerEvents: 'auto' }}>
              <WebchatScriptInjector script={settings.custom_webchat_script} />
            </div>
          )}

          {/* Direct Chat Floating Button — large, stable, visible on all devices */}
          {(settings.support_chat_mode === 'direct' || settings.support_chat_mode === 'both' || !settings.support_chat_mode) && (
            <a
              href={user ? "/internal-chat?context=support" : "/auth"}
              className="fixed bottom-6 right-6 z-9998 flex items-center justify-center group"
              title="Chat com Suporte"
            >
              <span className="w-16 h-16 sm:w-[72px] sm:h-[72px] bg-primary text-primary-foreground rounded-full shadow-2xl hover:scale-110 transition-all duration-300 flex items-center justify-center">
                <MessageSquare className="h-7 w-7 sm:h-8 sm:w-8" />
              </span>
              {/* Stable ring animation — only ring expands, not the button */}
              <span className="absolute w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-full border-2 border-primary/40 animate-ping pointer-events-none" style={{ animationDuration: '2.5s' }} />
            </a>
          )}
        </>
      )}

      {/* Stats Section - Animated Counters */}
      {show('stats') && <section className="py-12 sm:py-16 md:py-20 bg-background">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-6 md:gap-8 max-w-5xl mx-auto">
            <AnimatedCounter value={settings.stats_1_value} label={settings.stats_1_label} color="from-primary to-secondary" />
            <AnimatedCounter value={settings.stats_2_value} label={settings.stats_2_label} color="from-secondary to-accent" />
            <AnimatedCounter value={settings.stats_3_value} label={settings.stats_3_label} color="from-accent to-primary" />
          </div>
        </div>
      </section>}

      {/* Features Section - Responsive */}
      {show('features') && <section id="features" className="py-12 sm:py-16 md:py-24 relative scroll-mt-16">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-8 sm:mb-12 md:mb-16 animate-fade-in">
            <Badge className="mb-3 sm:mb-4 text-xs sm:text-sm px-3 sm:px-4 py-1.5 sm:py-2">{tx('features')}</Badge>
            <h2 className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-bold mb-3 sm:mb-4 bg-clip-text text-transparent bg-linear-to-r from-primary to-secondary px-2">
              {tx('featuresTitle')}
            </h2>
            <p className="text-base sm:text-lg md:text-xl text-muted-foreground max-w-2xl mx-auto px-4">
              {tx('featuresSubtitle')}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 md:gap-8 max-w-6xl mx-auto">
            {/* Feature 1 */}
            <Card className="group p-4 sm:p-6 md:p-8 hover-scale border-2 hover:border-primary/50 transition-all duration-300 bg-linear-to-br from-card to-primary/5">
              <div 
                className="w-10 h-10 sm:w-12 sm:h-12 md:w-14 md:h-14 rounded-xl sm:rounded-2xl flex items-center justify-center mb-4 sm:mb-6 group-hover:scale-110 transition-transform"
                style={{ 
                  background: `linear-gradient(135deg, ${settings.primary_color}30, ${settings.primary_color}10)`
                }}
              >
                <Feature1Icon 
                  className="w-5 h-5 sm:w-6 sm:h-6 md:w-7 md:h-7"
                  style={{ color: settings.primary_color }}
                />
              </div>
              <h3 className="text-lg sm:text-xl md:text-2xl font-bold mb-2 sm:mb-3">{settings.feature_1_title}</h3>
              <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
                {settings.feature_1_description}
              </p>
            </Card>

            {/* Feature 2 */}
            <Card className="group p-4 sm:p-6 md:p-8 hover-scale border-2 hover:border-secondary/50 transition-all duration-300 bg-linear-to-br from-card to-secondary/5">
              <div 
                className="w-10 h-10 sm:w-12 sm:h-12 md:w-14 md:h-14 rounded-xl sm:rounded-2xl flex items-center justify-center mb-4 sm:mb-6 group-hover:scale-110 transition-transform"
                style={{ 
                  background: `linear-gradient(135deg, ${settings.secondary_color}30, ${settings.secondary_color}10)`
                }}
              >
                <Feature2Icon 
                  className="w-5 h-5 sm:w-6 sm:h-6 md:w-7 md:h-7"
                  style={{ color: settings.secondary_color }}
                />
              </div>
              <h3 className="text-lg sm:text-xl md:text-2xl font-bold mb-2 sm:mb-3">{settings.feature_2_title}</h3>
              <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
                {settings.feature_2_description}
              </p>
            </Card>

            {/* Feature 3 */}
            <Card className="group p-4 sm:p-6 md:p-8 hover-scale border-2 hover:border-accent/50 transition-all duration-300 bg-linear-to-br from-card to-accent/5">
              <div 
                className="w-10 h-10 sm:w-12 sm:h-12 md:w-14 md:h-14 rounded-xl sm:rounded-2xl flex items-center justify-center mb-4 sm:mb-6 group-hover:scale-110 transition-transform"
                style={{ 
                  background: `linear-gradient(135deg, ${settings.primary_color}30, ${settings.primary_color}10)`
                }}
              >
                <Feature3Icon 
                  className="w-5 h-5 sm:w-6 sm:h-6 md:w-7 md:h-7"
                  style={{ color: settings.primary_color }}
                />
              </div>
              <h3 className="text-lg sm:text-xl md:text-2xl font-bold mb-2 sm:mb-3">{settings.feature_3_title}</h3>
              <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
                {settings.feature_3_description}
              </p>
            </Card>

            {/* Feature 4 */}
            <Card className="group p-4 sm:p-6 md:p-8 hover-scale border-2 hover:border-primary/50 transition-all duration-300 bg-linear-to-br from-card to-primary/5">
              <div 
                className="w-10 h-10 sm:w-12 sm:h-12 md:w-14 md:h-14 rounded-xl sm:rounded-2xl flex items-center justify-center mb-4 sm:mb-6 group-hover:scale-110 transition-transform"
                style={{ 
                  background: `linear-gradient(135deg, ${settings.secondary_color}30, ${settings.secondary_color}10)`
                }}
              >
                <Feature4Icon 
                  className="w-5 h-5 sm:w-6 sm:h-6 md:w-7 md:h-7"
                  style={{ color: settings.secondary_color }}
                />
              </div>
              <h3 className="text-lg sm:text-xl md:text-2xl font-bold mb-2 sm:mb-3">{settings.feature_4_title || tx('smartAutomations')}</h3>
              <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
                {settings.feature_4_description || tx('smartAutomationsDesc')}
              </p>
            </Card>
          </div>
        </div>
      </section>}

      {/* Todas as funções do sistema (lista editável no Editor › Funções) */}
      {show('modules') && modules.length > 0 && (
        <section id="funcoes" className="py-12 sm:py-16 md:py-24 bg-muted/30 scroll-mt-16">
          <div className="container mx-auto px-4 sm:px-6 lg:px-8">
            <div className="text-center mb-8 sm:mb-12 max-w-3xl mx-auto">
              <Badge className="mb-3 sm:mb-4 text-xs sm:text-sm px-3 sm:px-4 py-1.5 sm:py-2">{tx('modulesBadge')}</Badge>
              <h2 className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-bold mb-3 sm:mb-4 text-balance">{tx('modulesTitle')}</h2>
              <p className="text-base sm:text-lg text-muted-foreground text-balance">{tx('modulesSubtitle')}</p>
            </div>
            <div className="grid gap-4 sm:gap-6 sm:grid-cols-2 lg:grid-cols-3 max-w-6xl mx-auto">
              {modules.map((m, i) => {
                const Icon = getIcon(m.icon);
                return (
                  <Card key={`${m.title}-${i}`} className="h-full border-2 hover:border-primary/40 transition-colors">
                    <CardContent className="p-5 sm:p-6 space-y-3">
                      <div className="flex items-center gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><Icon className="h-5 w-5" /></span>
                        <h3 className="text-lg font-bold leading-tight">{m.title}</h3>
                      </div>
                      {m.description && <p className="text-sm text-muted-foreground">{m.description}</p>}
                      {m.items?.length > 0 && (
                        <ul className="space-y-1.5 text-sm">
                          {m.items.filter(Boolean).map((item, j) => (
                            <li key={j} className="flex items-start gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><span>{item}</span></li>
                          ))}
                        </ul>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Benefits Section - Responsive */}
      {show('benefits') && <section className="py-12 sm:py-16 md:py-24 bg-background">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-5xl mx-auto">
            <div className="text-center mb-8 sm:mb-12 md:mb-16 space-y-3 sm:space-y-4">
              <Badge variant="outline" className="px-3 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm font-medium border-secondary/20">
                <Shield className="w-3 h-3 mr-1.5 sm:mr-2 inline" />
                {tx('whyChoose')}
              </Badge>
              <h2 className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-bold px-2">
                {tx('whyChooseExcellence')}
                <span className="block bg-clip-text text-transparent bg-linear-to-r from-secondary to-accent">
                  {tx('excellenceService')}
                </span>
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
              <Card className="p-4 sm:p-6 hover-scale border-2 hover:border-primary/30 transition-all group">
                <div className="flex gap-3 sm:gap-4 items-start">
                  <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-lg sm:rounded-xl bg-linear-to-br from-primary/20 to-primary/5 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                    <TrendingUp className="w-5 h-5 sm:w-6 sm:h-6 text-primary" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-bold text-base sm:text-lg mb-1 sm:mb-2">{settings.benefit_1_title}</h3>
                    <p className="text-sm sm:text-base text-muted-foreground">{settings.benefit_1_description}</p>
                  </div>
                </div>
              </Card>
              
              <Card className="p-4 sm:p-6 hover-scale border-2 hover:border-secondary/30 transition-all group">
                <div className="flex gap-3 sm:gap-4 items-start">
                  <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-lg sm:rounded-xl bg-linear-to-br from-secondary/20 to-secondary/5 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                    <Zap className="w-5 h-5 sm:w-6 sm:h-6 text-secondary" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-bold text-base sm:text-lg mb-1 sm:mb-2">{settings.benefit_2_title}</h3>
                    <p className="text-sm sm:text-base text-muted-foreground">{settings.benefit_2_description}</p>
                  </div>
                </div>
              </Card>
              
              <Card className="p-4 sm:p-6 hover-scale border-2 hover:border-accent/30 transition-all group">
                <div className="flex gap-3 sm:gap-4 items-start">
                  <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-lg sm:rounded-xl bg-linear-to-br from-accent/20 to-accent/5 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                    <TrendingUp className="w-5 h-5 sm:w-6 sm:h-6 text-accent" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-bold text-base sm:text-lg mb-1 sm:mb-2">{settings.benefit_3_title}</h3>
                    <p className="text-sm sm:text-base text-muted-foreground">{settings.benefit_3_description}</p>
                  </div>
                </div>
              </Card>
              
              <Card className="p-4 sm:p-6 hover-scale border-2 hover:border-primary/30 transition-all group">
                <div className="flex gap-3 sm:gap-4 items-start">
                  <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-lg sm:rounded-xl bg-linear-to-br from-primary/20 to-primary/5 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                    <Shield className="w-5 h-5 sm:w-6 sm:h-6 text-primary" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-bold text-base sm:text-lg mb-1 sm:mb-2">{settings.benefit_4_title}</h3>
                    <p className="text-sm sm:text-base text-muted-foreground">{settings.benefit_4_description}</p>
                  </div>
                </div>
              </Card>
            </div>
          </div>
        </div>
      </section>}

      {/* Testimonials Section - Responsive */}
      {show('testimonials') && hasTestimonials && <section className="py-12 sm:py-16 md:py-24 bg-muted/30">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-6xl mx-auto">
            <div className="text-center mb-8 sm:mb-12 md:mb-16 space-y-3 sm:space-y-4">
              <Badge variant="outline" className="px-3 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm font-medium border-accent/20">
                <Quote className="w-3 h-3 mr-1.5 sm:mr-2 inline" />
                {tx('testimonials')}
              </Badge>
              <h2 className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-bold px-2">
                {tx('testimonialsTitle')}
                <span className="block bg-clip-text text-transparent bg-linear-to-r from-accent to-primary">
                  {tx('testimonialsTitleHighlight')}
                </span>
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6 md:gap-8">
              {/* Testimonial 1 */}
              <Card className="p-4 sm:p-6 md:p-8 hover-scale border-2 hover:border-primary/30 transition-all">
                <div className="flex gap-0.5 sm:gap-1 mb-3 sm:mb-4">
                  {[...Array(5)].map((_, i) => (
                    <Star key={i} className="w-4 h-4 sm:w-5 sm:h-5 fill-primary text-primary" />
                  ))}
                </div>
                <p className="text-sm sm:text-base text-muted-foreground mb-4 sm:mb-6 leading-relaxed">
                  "{settings.testimonial_1_text}"
                </p>
                <div className="flex items-center gap-2 sm:gap-3">
                  <Avatar className="h-10 w-10 sm:h-12 sm:w-12 border-2 border-primary/20">
                    <AvatarImage src={settings.testimonial_1_avatar} />
                    <AvatarFallback className="bg-primary/10 text-primary font-bold text-sm sm:text-base">
                      {settings.testimonial_1_author?.charAt(0) || 'U'}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <div className="font-semibold text-sm sm:text-base truncate">{settings.testimonial_1_author}</div>
                    <div className="text-xs sm:text-sm text-muted-foreground truncate">{settings.testimonial_1_role}</div>
                  </div>
                </div>
              </Card>

              {/* Testimonial 2 */}
              <Card className="p-4 sm:p-6 md:p-8 hover-scale border-2 hover:border-secondary/30 transition-all">
                <div className="flex gap-0.5 sm:gap-1 mb-3 sm:mb-4">
                  {[...Array(5)].map((_, i) => (
                    <Star key={i} className="w-4 h-4 sm:w-5 sm:h-5 fill-secondary text-secondary" />
                  ))}
                </div>
                <p className="text-sm sm:text-base text-muted-foreground mb-4 sm:mb-6 leading-relaxed">
                  "{settings.testimonial_2_text}"
                </p>
                <div className="flex items-center gap-2 sm:gap-3">
                  <Avatar className="h-10 w-10 sm:h-12 sm:w-12 border-2 border-secondary/20">
                    <AvatarImage src={settings.testimonial_2_avatar} />
                    <AvatarFallback className="bg-secondary/10 text-secondary font-bold text-sm sm:text-base">
                      {settings.testimonial_2_author?.charAt(0) || 'U'}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <div className="font-semibold text-sm sm:text-base truncate">{settings.testimonial_2_author}</div>
                    <div className="text-xs sm:text-sm text-muted-foreground truncate">{settings.testimonial_2_role}</div>
                  </div>
                </div>
              </Card>

              {/* Testimonial 3 */}
              <Card className="p-4 sm:p-6 md:p-8 hover-scale border-2 hover:border-accent/30 transition-all">
                <div className="flex gap-0.5 sm:gap-1 mb-3 sm:mb-4">
                  {[...Array(5)].map((_, i) => (
                    <Star key={i} className="w-4 h-4 sm:w-5 sm:h-5 fill-accent text-accent" />
                  ))}
                </div>
                <p className="text-sm sm:text-base text-muted-foreground mb-4 sm:mb-6 leading-relaxed">
                  "{settings.testimonial_3_text}"
                </p>
                <div className="flex items-center gap-2 sm:gap-3">
                  <Avatar className="h-10 w-10 sm:h-12 sm:w-12 border-2 border-accent/20">
                    <AvatarImage src={settings.testimonial_3_avatar} />
                    <AvatarFallback className="bg-accent/10 text-accent font-bold text-sm sm:text-base">
                      {settings.testimonial_3_author?.charAt(0) || 'U'}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <div className="font-semibold text-sm sm:text-base truncate">{settings.testimonial_3_author}</div>
                    <div className="text-xs sm:text-sm text-muted-foreground truncate">{settings.testimonial_3_role}</div>
                  </div>
                </div>
              </Card>
            </div>
          </div>
        </div>
      </section>}

      {/* Planos ativos do sistema (Planos e preços do super admin) */}
      {show('plans') && plans.length > 0 && (
        <section id="planos" className="py-12 sm:py-16 md:py-24 scroll-mt-16">
          <div className="container mx-auto px-4 sm:px-6 lg:px-8">
            <div className="text-center mb-8 sm:mb-12 max-w-2xl mx-auto">
              <Badge className="mb-3 sm:mb-4 text-xs sm:text-sm px-3 sm:px-4 py-1.5 sm:py-2">{tx('nav.plans')}</Badge>
              <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold mb-3">{settings.pricing_title || tx('pricingTitle')}</h2>
              {settings.pricing_subtitle && <p className="text-muted-foreground text-base sm:text-lg">{settings.pricing_subtitle}</p>}
            </div>
            <div className="flex flex-wrap justify-center gap-4 sm:gap-6 max-w-6xl mx-auto">
              {plans.map((plan) => (
                <Card key={plan.id} className="flex w-full flex-col sm:w-[calc(50%-0.75rem)] lg:w-[calc(33.333%-1rem)]">
                  <CardContent className="flex flex-1 flex-col gap-4 p-6">
                    <div>
                      <h3 className="text-xl font-bold">{plan.name}</h3>
                      {plan.description && <p className="mt-1 text-sm text-muted-foreground">{plan.description}</p>}
                    </div>
                    {plan.custom ? (
                    <p className="text-3xl font-bold">{txOr('pricingCustom', 'Sob consulta')}</p>
                    ) : (
                    <p className="text-3xl font-bold">
                      {Number(plan.price || 0).toLocaleString("pt-BR", { style: "currency", currency: plan.currency || "BRL" })}
                      <span className="text-base font-normal text-muted-foreground">{plan.billing_period === "yearly" ? tx('pricingYear') : tx('pricingMonth')}</span>
                    </p>
                    )}
                    <ul className="space-y-2 text-sm">
                      <li className="flex items-center gap-2"><Check className="h-4 w-4 text-primary" />{plan.max_users ? `${plan.max_users} ${tx('pricingUsers')}` : tx('pricingUsersUnlimited')}</li>
                      <li className="flex items-center gap-2"><Check className="h-4 w-4 text-primary" />{plan.max_tickets ? `${Number(plan.max_tickets).toLocaleString("pt-BR")} ${tx('pricingTickets')}` : tx('pricingTicketsUnlimited')}</li>
                    </ul>
                    {plan.custom ? (
                      // Sob consulta: leva ao contato (link do plano ou o Contato do rodapé); sem link, ao cadastro sem plano
                      <Button className="mt-auto w-full" variant="outline" onClick={() => {
                        const url = plan.contact_url || settings.support_contact_url;
                        if (url) window.open(url, "_blank", "noopener"); else navigate(allowSignups ? '/signup' : '/auth');
                      }}>
                        {txOr('pricingContact', 'Fale com a gente')}
                      </Button>
                    ) : (
                    <Button className="mt-auto w-full" onClick={() => navigate(allowSignups ? `/signup?plano=${plan.id}` : '/auth')}>
                      {tx('pricingChoose')}
                    </Button>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Perguntas frequentes (editáveis no Editor › Perguntas) */}
      {show('faq') && faq.length > 0 && (
        <section id="duvidas" className="py-12 sm:py-16 md:py-24 scroll-mt-16">
          <div className="container mx-auto px-4 sm:px-6 lg:px-8 max-w-3xl">
            <div className="text-center mb-8 sm:mb-10">
              <Badge className="mb-3 sm:mb-4 text-xs sm:text-sm px-3 sm:px-4 py-1.5 sm:py-2">{tx('faqBadge')}</Badge>
              <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold">{tx('faqTitle')}</h2>
            </div>
            <Accordion type="single" collapsible className="rounded-2xl border bg-card px-4 sm:px-6">
              {faq.map((q, i) => (
                <AccordionItem key={i} value={`q${i}`} className={i === faq.length - 1 ? "border-b-0" : undefined}>
                  <AccordionTrigger className="text-left text-base font-semibold">{q.question}</AccordionTrigger>
                  <AccordionContent className="text-muted-foreground whitespace-pre-line">{q.answer}</AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </div>
        </section>
      )}

      {/* CTA Section - Responsive */}
      {show('cta') && <section className="py-12 sm:py-16 md:py-24 relative overflow-hidden bg-linear-to-br from-primary/10 via-secondary/5 to-accent/10">
        <div className="absolute inset-0 bg-grid-white/5 bg-size-[20px_20px] sm:bg-size-[40px_40px]" />
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 relative">
          <div className="max-w-4xl mx-auto text-center space-y-4 sm:space-y-6 md:space-y-8">
            <Badge variant="outline" className="px-3 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm font-medium border-primary/20">
              <Zap className="w-3 h-3 mr-1.5 sm:mr-2 inline" />
              {tx('startNow')}
            </Badge>
            
            <h2 className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl xl:text-6xl font-bold tracking-tight px-2">
              <span className="bg-clip-text text-transparent bg-linear-to-r from-primary via-secondary to-accent">
                {settings.cta_title}
              </span>
            </h2>
            
            <p className="text-base sm:text-lg md:text-xl text-muted-foreground max-w-2xl mx-auto leading-relaxed px-4">
              {settings.cta_subtitle}
            </p>
            
            <div className="flex flex-col sm:flex-row gap-3 sm:gap-4 justify-center pt-2 sm:pt-4 px-4 sm:px-0">
              <Button
                size="lg"
                className="w-full sm:w-auto text-base sm:text-lg px-6 sm:px-8 md:px-10 py-5 sm:py-6 md:py-7 rounded-full hover-scale shadow-2xl group"
                onClick={() => navigate(allowSignups ? '/signup' : '/auth')}
              >
                {settings.cta_button_text}
                <ArrowRight className="ml-2 h-4 w-4 sm:h-5 sm:w-5 group-hover:translate-x-1 transition-transform" />
              </Button>
              <Button
                size="lg"
                variant="outline"
                className="w-full sm:w-auto text-base sm:text-lg px-6 sm:px-8 md:px-10 py-5 sm:py-6 md:py-7 rounded-full hover-scale border-2"
                onClick={() => navigate('/auth')}
              >
                {tx('viewDemo')}
              </Button>
            </div>

            {/* Trust Badges - Responsive */}
            <div className="flex flex-col sm:flex-row flex-wrap items-center justify-center gap-3 sm:gap-6 md:gap-8 pt-6 sm:pt-8 text-xs sm:text-sm text-muted-foreground px-4">
              <div className="flex items-center gap-2">
                <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-primary" />
                <span>{tx('freeTrial')}</span>
              </div>
              <div className="flex items-center gap-2">
                <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-primary" />
                <span>{tx('cancelAnytime')}</span>
              </div>
              <div className="flex items-center gap-2">
                <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-primary" />
                <span>{tx('noHiddenFees')}</span>
              </div>
            </div>
          </div>
        </div>
      </section>}

      {/* Footer - Responsive */}
      <footer className="border-t bg-card/80 backdrop-blur-xs">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 md:py-16">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 sm:gap-10 md:gap-12 max-w-6xl mx-auto">
            {/* Logo e Descrição */}
            <div className="sm:col-span-2 space-y-3 sm:space-y-4">
              <img
                src={settings.logo_url || omniflowLogo}
                alt={`Logo ${settings.hero_title || "OmniFlow"}`}
                loading="lazy"
                className="h-8 sm:h-10 w-auto mb-3 sm:mb-4"
              />
              <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
                {settings.footer_company_description}
              </p>
              {socials.length > 0 && (
                <div className="flex gap-2 sm:gap-3 pt-2">
                  {socials.map((sl) => (
                    <a key={sl.label} href={sl.url} target="_blank" rel="noopener noreferrer" aria-label={sl.label}
                      className="inline-flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full border hover-scale hover:text-primary">
                      {sl.icon}
                    </a>
                  ))}
                </div>
              )}
            </div>

            {/* Links Úteis (só os que têm endereço) */}
            {usefulLinks.length > 0 && (
              <div>
                <h3 className="font-semibold mb-3 sm:mb-4 text-base sm:text-lg">{tx('footer.usefulLinks')}</h3>
                <ul className="space-y-2 sm:space-y-3">
                  {usefulLinks.map((l) => (
                    <li key={l.url + l.text}><a href={l.url} className="text-sm sm:text-base text-muted-foreground hover:text-primary transition-colors">{l.text}</a></li>
                  ))}
                </ul>
              </div>
            )}

            {/* Suporte */}
            <div>
              <h3 className="font-semibold mb-3 sm:mb-4 text-base sm:text-lg">{tx('footer.support')}</h3>
              <ul className="space-y-2 sm:space-y-3 text-muted-foreground">
                {supportLinks.map((l) => (
                  <li key={l.text}><a href={l.url} className="text-sm sm:text-base hover:text-primary transition-colors">{l.text}</a></li>
                ))}
              </ul>
            </div>
          </div>

          {/* Bottom Bar - Responsive */}
          <div className="border-t mt-8 sm:mt-10 md:mt-12 pt-6 sm:pt-8 flex flex-col sm:flex-row justify-between items-center gap-4 text-xs sm:text-sm text-muted-foreground">
            <div className="text-center sm:text-left space-y-1">
              <p>{String(settings.footer_text || "").replace(/©\s*\d{4}/, `© ${new Date().getFullYear()}`)}</p>
              <AuthorCredit />
            </div>
            {legalLinks.length > 0 && (
              <div className="flex flex-wrap justify-center gap-4 sm:gap-6">
                {legalLinks.map((l) => (
                  <a key={l.text} href={l.url} className="hover:text-primary transition-colors">{l.text}</a>
                ))}
              </div>
            )}
          </div>
        </div>
      </footer>

      {/* Aviso de cookies (LGPD/GDPR): a escolha da pessoa fica no navegador dela */}
      <CookieNotice
        privacyUrl={settings.legal_privacy_url}
        cookiesUrl={settings.legal_cookies_url}
      />
    </div>
  );
};

export default Index;
