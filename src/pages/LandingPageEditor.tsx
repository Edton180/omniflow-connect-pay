import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import { ArrowLeft, LogOut, Save, Eye, PanelLeftClose, PanelLeft, Loader2, Plus, Trash2, Upload, Image, RotateCcw, ChevronUp, ChevronDown } from "lucide-react";
import * as LucideIcons from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { ThemeToggle } from "@/components/ThemeToggle";
import { LandingPreview } from "@/components/landing/LandingPreview";
import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from "@/components/ui/resizable";
import { ScrollArea } from "@/components/ui/scroll-area";
import { buildBrandGradient } from "@/lib/color-utils";

interface BannerItem {
  image_url: string;
  title: string;
  link: string;
}

// Known DB columns for landing_page_settings to filter saves
const KNOWN_DB_COLUMNS = [
  "hero_title", "hero_subtitle", "hero_cta_text", "hero_image_url", "logo_url",
  "feature_1_title", "feature_1_description", "feature_1_icon",
  "feature_2_title", "feature_2_description", "feature_2_icon",
  "feature_3_title", "feature_3_description", "feature_3_icon",
  "feature_4_title", "feature_4_description", "feature_4_icon",
  "stats_1_value", "stats_1_label", "stats_2_value", "stats_2_label", "stats_3_value", "stats_3_label",
  "benefit_1_title", "benefit_1_description", "benefit_2_title", "benefit_2_description",
  "benefit_3_title", "benefit_3_description", "benefit_4_title", "benefit_4_description",
  "testimonial_1_text", "testimonial_1_author", "testimonial_1_role", "testimonial_1_avatar",
  "testimonial_2_text", "testimonial_2_author", "testimonial_2_role", "testimonial_2_avatar",
  "testimonial_3_text", "testimonial_3_author", "testimonial_3_role", "testimonial_3_avatar",
  "cta_title", "cta_subtitle", "cta_button_text",
  "footer_company_description", "footer_link_1_text", "footer_link_1_url",
  "footer_link_2_text", "footer_link_2_url", "footer_link_3_text", "footer_link_3_url",
  "footer_link_4_text", "footer_link_4_url", "footer_text",
  "primary_color", "secondary_color", "accent_color",
  "pricing_title", "pricing_subtitle",
  "social_twitter_url", "social_github_url", "social_linkedin_url",
  "support_help_url", "support_docs_url", "support_status_url", "support_contact_url",
  "legal_terms_url", "legal_privacy_url", "legal_cookies_url",
  "favicon_url", "meta_description", "og_image_url",
  "banner_1_image", "banner_1_title", "banner_1_link",
  "banner_2_image", "banner_2_title", "banner_2_link",
  "banner_3_image", "banner_3_title", "banner_3_link",
  "banners", "banner_rotation_speed", "show_support_chat",
  "custom_webchat_script", "support_chat_mode",
];

const ICON_SUGGESTIONS = [
  "MessageSquare", "Users", "BarChart", "Bot", "Zap", "Shield", "Globe", "Mail",
  "Phone", "Video", "Calendar", "Clock", "Star", "Heart", "TrendingUp", "Settings",
  "Lock", "Headphones", "Layers", "Database", "Cloud", "Cpu", "Wifi", "Rocket",
  "Target", "Award", "CheckCircle", "FileText", "Briefcase", "ShoppingCart",
];

const LANDING_PRESETS = [
  {
    name: "SaaS Growth",
    hero_title: "Centralize atendimento, CRM e automações em uma só operação",
    hero_subtitle: "Uma landing com narrativa clara, prova social forte e foco em conversão para vendas e suporte.",
    hero_cta_text: "Quero testar agora",
    cta_title: "Leve sua operação para um novo padrão",
    cta_subtitle: "Mais clareza, mais autoridade e uma presença comercial muito mais forte.",
    primary_color: "#2563EB",
    secondary_color: "#06B6D4",
    accent_color: "#F97316",
  },
  {
    name: "Premium Ops",
    hero_title: "Uma plataforma pensada para equipes que exigem controle e escala",
    hero_subtitle: "Experiência premium, operação robusta e uma apresentação visual à altura do valor do seu produto.",
    hero_cta_text: "Agendar demonstração",
    cta_title: "Transforme sua presença digital em vantagem competitiva",
    cta_subtitle: "Atualize a primeira impressão da sua marca com um layout de produto enterprise.",
    primary_color: "#1E293B",
    secondary_color: "#475569",
    accent_color: "#F59E0B",
  },
  {
    name: "Health & Wellness",
    hero_title: "Cuide dos seus clientes com atendimento humanizado e eficiente",
    hero_subtitle: "Plataforma completa para clínicas, consultórios e empresas de saúde.",
    hero_cta_text: "Começar gratuitamente",
    cta_title: "Transforme a experiência dos seus pacientes",
    cta_subtitle: "Atendimento multicanal que transmite cuidado e profissionalismo.",
    primary_color: "#059669",
    secondary_color: "#10B981",
    accent_color: "#6366F1",
  },
  {
    name: "E-commerce Pro",
    hero_title: "Venda mais com atendimento rápido e personalizado",
    hero_subtitle: "Integre seu suporte ao cliente com CRM, IA e automações de vendas.",
    hero_cta_text: "Testar 14 dias grátis",
    cta_title: "Seus clientes merecem respostas instantâneas",
    cta_subtitle: "Reduza abandono de carrinho com suporte proativo em todos os canais.",
    primary_color: "#DC2626",
    secondary_color: "#F97316",
    accent_color: "#0EA5E9",
  },
  {
    name: "Corporate Trust",
    hero_title: "A plataforma de atendimento que grandes empresas confiam",
    hero_subtitle: "Segurança enterprise, compliance total e escalabilidade ilimitada.",
    hero_cta_text: "Solicitar proposta",
    cta_title: "Garanta conformidade e excelência operacional",
    cta_subtitle: "SLA garantido, dados protegidos e suporte dedicado 24/7.",
    primary_color: "#1E40AF",
    secondary_color: "#3B82F6",
    accent_color: "#EAB308",
  },
  {
    name: "Startup Minimal",
    hero_title: "Atendimento simples, poderoso e que escala com você",
    hero_subtitle: "Do primeiro cliente aos milhares — sem complicação.",
    hero_cta_text: "Criar conta grátis",
    cta_title: "Pronto para escalar seu atendimento?",
    cta_subtitle: "Setup em 5 minutos, sem cartão de crédito.",
    primary_color: "#7C3AED",
    secondary_color: "#A78BFA",
    accent_color: "#F472B6",
  },
];

export default function LandingPageEditor() {
  const navigate = useNavigate();
  const { signOut } = useAuth();
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showPreview, setShowPreview] = useState(true);
  const [banners, setBanners] = useState<BannerItem[]>([]);
  const [bannerRotationSpeed, setBannerRotationSpeed] = useState(5);
  const [showSupportChat, setShowSupportChat] = useState(false);
  const [customWebchatScript, setCustomWebchatScript] = useState("");
  const [supportChatMode, setSupportChatMode] = useState("direct");
  const [formData, setFormData] = useState({
    hero_title: "OmniFlow - Plataforma de Atendimento Multicanal",
    hero_subtitle: "Gerencie todos os seus canais de atendimento em um só lugar",
    hero_cta_text: "Começar Agora",
    hero_image_url: "",
    logo_url: "",
    feature_1_title: "Atendimento Multicanal",
    feature_1_description: "WhatsApp, Email, Telegram e mais",
    feature_1_icon: "MessageSquare",
    feature_2_title: "Gestão de Filas",
    feature_2_description: "Organize e distribua atendimentos",
    feature_2_icon: "Users",
    feature_3_title: "Relatórios Detalhados",
    feature_3_description: "Acompanhe métricas e performance",
    feature_3_icon: "BarChart",
    feature_4_title: "Automações Inteligentes",
    feature_4_description: "Fluxos automatizados com IA",
    feature_4_icon: "Bot",
    stats_1_value: "10K+",
    stats_1_label: "Empresas Ativas",
    stats_2_value: "99%",
    stats_2_label: "Satisfação",
    stats_3_value: "24/7",
    stats_3_label: "Suporte",
    benefit_1_title: "Integração Rápida",
    benefit_1_description: "Configure em minutos",
    benefit_2_title: "Multi-Canais",
    benefit_2_description: "Todos em um só lugar",
    benefit_3_title: "Relatórios",
    benefit_3_description: "Insights poderosos",
    benefit_4_title: "Segurança",
    benefit_4_description: "Dados protegidos",
    testimonial_1_text: "",
    testimonial_1_author: "",
    testimonial_1_role: "",
    testimonial_1_avatar: "",
    testimonial_2_text: "",
    testimonial_2_author: "",
    testimonial_2_role: "",
    testimonial_2_avatar: "",
    testimonial_3_text: "",
    testimonial_3_author: "",
    testimonial_3_role: "",
    testimonial_3_avatar: "",
    cta_title: "Pronto para começar?",
    cta_subtitle: "Junte-se a nós",
    cta_button_text: "Começar Agora",
    footer_company_description: "",
    footer_link_1_text: "Sobre",
    footer_link_1_url: "#",
    footer_link_2_text: "Recursos",
    footer_link_2_url: "#",
    footer_link_3_text: "Preços",
    footer_link_3_url: "#",
    footer_link_4_text: "Contato",
    footer_link_4_url: "#",
    footer_text: "© 2025 OmniFlow",
    primary_color: "#8B5CF6",
    secondary_color: "#3B82F6",
    accent_color: "#10B981",
    social_twitter_url: "#",
    social_github_url: "#",
    social_linkedin_url: "#",
    support_help_url: "#",
    support_docs_url: "#",
    support_status_url: "#",
    support_contact_url: "#",
    legal_terms_url: "#",
    legal_privacy_url: "#",
    legal_cookies_url: "#",
    favicon_url: "",
    meta_description: "",
    og_image_url: "",
  });

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from("landing_page_settings")
        .select("*")
        .maybeSingle();

      if (error) throw error;

      if (data) {
        setFormData(prev => ({
          ...prev,
          ...Object.fromEntries(
            Object.entries(data).filter(([k, v]) => v !== null && k !== "banners" && k !== "banner_rotation_speed" && k !== "show_support_chat" && k !== "custom_webchat_script" && k !== "support_chat_mode" && k !== "id" && k !== "created_at" && k !== "updated_at")
          ),
        }));
        // Load JSONB banners
        if (data.banners && Array.isArray(data.banners) && (data.banners as any[]).length > 0) {
          setBanners(data.banners as unknown as BannerItem[]);
        } else {
          // Migrate from old banner_1/2/3 fields if present
          const migrated: BannerItem[] = [];
          for (let i = 1; i <= 3; i++) {
            const img = (data as any)[`banner_${i}_image`];
            if (img) {
              migrated.push({
                image_url: img,
                title: (data as any)[`banner_${i}_title`] || "",
                link: (data as any)[`banner_${i}_link`] || "",
              });
            }
          }
          setBanners(migrated);
        }
        setBannerRotationSpeed((data as any).banner_rotation_speed || 5);
        setShowSupportChat((data as any).show_support_chat || false);
        setCustomWebchatScript((data as any).custom_webchat_script || "");
        setSupportChatMode((data as any).support_chat_mode || "direct");
      }
    } catch (error: any) {
      toast({
        title: "Erro ao carregar",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      // Filter formData to only include known DB columns
      const filteredData: Record<string, any> = {};
      for (const [key, value] of Object.entries(formData)) {
        if (KNOWN_DB_COLUMNS.includes(key)) {
          filteredData[key] = value;
        }
      }
      // Add JSONB banners — CRITICAL: filter out banners with empty image_url before saving
      filteredData.banners = banners.filter(b => b.image_url && b.image_url.trim() !== '');
      filteredData.banner_rotation_speed = bannerRotationSpeed;
      filteredData.show_support_chat = showSupportChat;
      filteredData.custom_webchat_script = customWebchatScript;
      filteredData.support_chat_mode = supportChatMode;

      const { data: existing } = await supabase
        .from("landing_page_settings")
        .select("id")
        .maybeSingle();

      if (existing) {
        const { error } = await supabase
          .from("landing_page_settings")
          .update({ ...filteredData, updated_at: new Date().toISOString() })
          .eq("id", existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("landing_page_settings")
          .insert({ ...filteredData });
        if (error) throw error;
      }

      toast({ title: "Sucesso", description: "Landing page atualizada!" });
    } catch (error: any) {
      toast({ title: "Erro ao salvar", description: error.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handleBannerImageUpload = async (index: number, file: File) => {
    try {
      const path = `banners/banner_${Date.now()}_${index}.${file.name.split(".").pop() || "png"}`;
      const { error } = await supabase.storage.from("tenant-logos").upload(path, file, { upsert: true });
      if (error) throw error;
      const { data } = supabase.storage.from("tenant-logos").getPublicUrl(path);
      const updated = [...banners];
      updated[index] = { ...updated[index], image_url: `${data.publicUrl}?v=${Date.now()}` };
      setBanners(updated);
      toast({ title: "Imagem enviada!" });
    } catch (error: any) {
      toast({ title: "Erro no upload", description: error.message, variant: "destructive" });
    }
  };

  const handleLandingAssetUpload = async (field: "hero_image_url" | "og_image_url", file: File) => {
    try {
      const path = `landing/${field}_${Date.now()}.${file.name.split(".").pop() || "png"}`;
      const { error } = await supabase.storage.from("tenant-logos").upload(path, file, { upsert: true });
      if (error) throw error;
      const { data } = supabase.storage.from("tenant-logos").getPublicUrl(path);
      updateField(field, `${data.publicUrl}?v=${Date.now()}`);
      toast({ title: "Imagem enviada!" });
    } catch (error: any) {
      toast({ title: "Erro no upload", description: error.message, variant: "destructive" });
    }
  };

  const handleSignOut = async () => {
    await signOut();
    navigate("/");
  };

  const updateField = (field: string, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <header className="border-b bg-card sticky top-0 z-50">
        <div className="container mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" onClick={() => navigate("/dashboard")}>
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div>
              <h1 className="text-lg font-bold">Editor Landing Page</h1>
              <p className="text-xs text-muted-foreground">Personalize a página inicial</p>
            </div>
          </div>
          <div className="flex gap-2">
            <ThemeToggle />
            <Button variant="outline" size="sm" onClick={() => setShowPreview(!showPreview)}>
              {showPreview ? <PanelLeftClose className="h-4 w-4 mr-1" /> : <PanelLeft className="h-4 w-4 mr-1" />}
              {showPreview ? "Ocultar Preview" : "Mostrar Preview"}
            </Button>
            <Button variant="outline" size="sm" onClick={() => window.open("/", "_blank")}>
              <Eye className="mr-1 h-4 w-4" />
              Ver Site
            </Button>
            <Button size="sm" onClick={handleSave} disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Save className="h-4 w-4 mr-1" />}
              Salvar
            </Button>
            <Button variant="outline" size="icon" onClick={handleSignOut}>
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </header>

      <div className="flex-1">
        {showPreview ? (
          <ResizablePanelGroup direction="horizontal" className="h-[calc(100vh-57px)]">
            <ResizablePanel defaultSize={50} minSize={30}>
              <ScrollArea className="h-full">
                <div className="p-4">
                  <Tabs defaultValue="content">
                    <TabsList className="flex flex-wrap gap-1 h-auto mb-4">
                      <TabsTrigger value="content">Conteúdo</TabsTrigger>
                      <TabsTrigger value="features">Recursos</TabsTrigger>
                      <TabsTrigger value="benefits">Benefícios</TabsTrigger>
                      <TabsTrigger value="testimonials">Depoimentos</TabsTrigger>
                      <TabsTrigger value="banners">Banners</TabsTrigger>
                      <TabsTrigger value="support">Suporte</TabsTrigger>
                      <TabsTrigger value="cta">CTA</TabsTrigger>
                      <TabsTrigger value="links">Links</TabsTrigger>
                      <TabsTrigger value="style">Estilo</TabsTrigger>
                      <TabsTrigger value="seo">SEO</TabsTrigger>
                    </TabsList>

                    <TabsContent value="content" className="space-y-4">
                      <Card>
                        <CardHeader><CardTitle>Hero</CardTitle><CardDescription>Seção principal da landing page</CardDescription></CardHeader>
                        <CardContent className="space-y-3">
                          <div className="space-y-2">
                            <Label className="text-xs text-muted-foreground">Direções prontas</Label>
                            <div className="grid gap-2 md:grid-cols-2">
                              {LANDING_PRESETS.map((preset) => (
                                <button
                                  key={preset.name}
                                  type="button"
                                  className="rounded-2xl border p-3 text-left transition hover:border-primary/40 hover:shadow-sm"
                                  onClick={() => setFormData((prev) => ({ ...prev, ...preset }))}
                                >
                                  <div className="mb-2 text-sm font-semibold">{preset.name}</div>
                                  <div className="h-8 rounded-xl" style={{ background: buildBrandGradient([preset.primary_color, preset.secondary_color, preset.accent_color]) }} />
                                </button>
                              ))}
                            </div>
                          </div>

                          <div>
                            <Label>Título</Label>
                            <Input value={formData.hero_title} onChange={(e) => updateField("hero_title", e.target.value)} />
                          </div>
                          <div>
                            <Label>Subtítulo</Label>
                            <Textarea value={formData.hero_subtitle} onChange={(e) => updateField("hero_subtitle", e.target.value)} rows={2} />
                          </div>
                          <div>
                            <Label>Texto do Botão</Label>
                            <Input value={formData.hero_cta_text} onChange={(e) => updateField("hero_cta_text", e.target.value)} />
                          </div>
                          <div>
                            <Label>URL do Logo</Label>
                            <Input value={formData.logo_url} onChange={(e) => updateField("logo_url", e.target.value)} placeholder="https://..." />
                          </div>
                          <div>
                            <Label>URL da Imagem Hero</Label>
                            <div className="flex gap-2">
                              <Input value={formData.hero_image_url || ""} onChange={(e) => updateField("hero_image_url", e.target.value)} placeholder="https://... (imagem principal do hero)" />
                              <div>
                                <Label htmlFor="hero-image-upload" className="cursor-pointer inline-flex h-10 items-center gap-2 rounded-md border px-3 text-sm hover:bg-muted">
                                  <Image className="h-4 w-4" />
                                </Label>
                                <Input id="hero-image-upload" type="file" accept="image/*" className="hidden" onChange={(e) => { const file = e.target.files?.[0]; if (file) handleLandingAssetUpload("hero_image_url", file); }} />
                              </div>
                            </div>
                            <p className="text-xs text-muted-foreground mt-1">Use uma imagem dominante para o hero principal da landing.</p>
                          </div>
                        </CardContent>
                      </Card>

                      <Card>
                        <CardHeader><CardTitle>Estatísticas</CardTitle></CardHeader>
                        <CardContent className="space-y-3">
                          {[1, 2, 3].map((n) => (
                            <div key={n} className="grid grid-cols-2 gap-2">
                              <Input placeholder={`Valor ${n}`} value={formData[`stats_${n}_value` as keyof typeof formData]} onChange={(e) => updateField(`stats_${n}_value`, e.target.value)} />
                              <Input placeholder={`Label ${n}`} value={formData[`stats_${n}_label` as keyof typeof formData]} onChange={(e) => updateField(`stats_${n}_label`, e.target.value)} />
                            </div>
                          ))}
                        </CardContent>
                      </Card>
                    </TabsContent>

                    <TabsContent value="features" className="space-y-4">
                      {[1, 2, 3, 4].map((n) => (
                        <Card key={n}>
                          <CardHeader><CardTitle>Feature {n}</CardTitle></CardHeader>
                          <CardContent className="space-y-2">
                            <Input placeholder="Título" value={formData[`feature_${n}_title` as keyof typeof formData]} onChange={(e) => updateField(`feature_${n}_title`, e.target.value)} />
                            <Input placeholder="Descrição" value={formData[`feature_${n}_description` as keyof typeof formData]} onChange={(e) => updateField(`feature_${n}_description`, e.target.value)} />
                            <div className="space-y-1">
                              <Input placeholder="Ícone (ex: MessageSquare)" value={formData[`feature_${n}_icon` as keyof typeof formData]} onChange={(e) => updateField(`feature_${n}_icon`, e.target.value)} />
                              <div className="flex flex-wrap gap-1">
                                {ICON_SUGGESTIONS.slice(0, 15).map(icon => {
                                  const IconComp = (LucideIcons as any)[icon];
                                  return IconComp ? (
                                    <button
                                      key={icon}
                                      type="button"
                                      title={icon}
                                      className={`p-1 rounded border transition-colors ${formData[`feature_${n}_icon` as keyof typeof formData] === icon ? "border-primary bg-primary/10" : "hover:border-primary/40"}`}
                                      onClick={() => updateField(`feature_${n}_icon`, icon)}
                                    >
                                      <IconComp className="h-3.5 w-3.5" />
                                    </button>
                                  ) : null;
                                })}
                              </div>
                            </div>
                          </CardContent>
                        </Card>
                      ))}
                    </TabsContent>

                    <TabsContent value="benefits" className="space-y-4">
                      {[1, 2, 3, 4].map((n) => (
                        <Card key={n}>
                          <CardHeader><CardTitle>Benefício {n}</CardTitle></CardHeader>
                          <CardContent className="space-y-2">
                            <Input placeholder="Título" value={formData[`benefit_${n}_title` as keyof typeof formData]} onChange={(e) => updateField(`benefit_${n}_title`, e.target.value)} />
                            <Textarea placeholder="Descrição" value={formData[`benefit_${n}_description` as keyof typeof formData]} onChange={(e) => updateField(`benefit_${n}_description`, e.target.value)} rows={2} />
                          </CardContent>
                        </Card>
                      ))}
                    </TabsContent>

                    <TabsContent value="testimonials" className="space-y-4">
                      {[1, 2, 3].map((n) => (
                        <Card key={n}>
                          <CardHeader><CardTitle>Depoimento {n}</CardTitle></CardHeader>
                          <CardContent className="space-y-2">
                            <Textarea placeholder="Texto do depoimento" value={formData[`testimonial_${n}_text` as keyof typeof formData]} onChange={(e) => updateField(`testimonial_${n}_text`, e.target.value)} rows={2} />
                            <div className="grid grid-cols-2 gap-2">
                              <Input placeholder="Nome do autor" value={formData[`testimonial_${n}_author` as keyof typeof formData]} onChange={(e) => updateField(`testimonial_${n}_author`, e.target.value)} />
                              <Input placeholder="Cargo / Empresa" value={formData[`testimonial_${n}_role` as keyof typeof formData]} onChange={(e) => updateField(`testimonial_${n}_role`, e.target.value)} />
                            </div>
                            <Input placeholder="URL do avatar" value={formData[`testimonial_${n}_avatar` as keyof typeof formData]} onChange={(e) => updateField(`testimonial_${n}_avatar`, e.target.value)} />
                          </CardContent>
                        </Card>
                      ))}
                    </TabsContent>

                    <TabsContent value="banners" className="space-y-4">
                      <Card>
                        <CardHeader>
                          <CardTitle>Banners / Carrossel</CardTitle>
                          <CardDescription>Adicione até 30 imagens promocionais com upload ou URL</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">
                          <div className="flex items-center justify-between">
                            <div className="space-y-1">
                              <Label>Velocidade de Rotação: {bannerRotationSpeed}s</Label>
                              <Slider
                                value={[bannerRotationSpeed]}
                                onValueChange={([v]) => setBannerRotationSpeed(v)}
                                min={2}
                                max={15}
                                step={1}
                                className="w-48"
                              />
                            </div>
                            <Button
                              size="sm"
                              onClick={() => {
                                if (banners.length >= 30) {
                                  toast({ title: "Limite atingido", description: "Máximo de 30 banners", variant: "destructive" });
                                  return;
                                }
                                setBanners([...banners, { image_url: "", title: "", link: "" }]);
                              }}
                              disabled={banners.length >= 30}
                            >
                              <Plus className="h-4 w-4 mr-1" />
                              Adicionar ({banners.length}/30)
                            </Button>
                          </div>


                          {banners.length === 0 && (
                            <p className="text-sm text-muted-foreground text-center py-4">
                              Nenhum banner adicionado. Clique em "Adicionar" para começar.
                            </p>
                          )}

                          {banners.map((banner, i) => (
                            <div key={i} className="space-y-2 p-3 border rounded-lg relative">
                              <div className="flex items-center justify-between">
                                <Label className="font-medium">Banner {i + 1}</Label>
                                <div className="flex items-center gap-1">
                                  <Button variant="ghost" size="icon" className="h-7 w-7" disabled={i === 0} onClick={() => { const u = [...banners]; [u[i - 1], u[i]] = [u[i], u[i - 1]]; setBanners(u); }}>
                                    <ChevronUp className="h-4 w-4" />
                                  </Button>
                                  <Button variant="ghost" size="icon" className="h-7 w-7" disabled={i === banners.length - 1} onClick={() => { const u = [...banners]; [u[i], u[i + 1]] = [u[i + 1], u[i]]; setBanners(u); }}>
                                    <ChevronDown className="h-4 w-4" />
                                  </Button>
                                  <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => setBanners(banners.filter((_, idx) => idx !== i))}>
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                </div>
                              </div>
                              <div className="flex gap-2">
                                <Input
                                  placeholder="URL da imagem ou faça upload"
                                  value={banner.image_url}
                                  onChange={(e) => {
                                    const updated = [...banners];
                                    updated[i] = { ...updated[i], image_url: e.target.value };
                                    setBanners(updated);
                                  }}
                                  className="flex-1"
                                />
                                <div>
                                  <Label htmlFor={`banner-upload-${i}`} className="cursor-pointer inline-flex items-center gap-1 px-3 py-2 border rounded-md text-sm hover:bg-muted">
                                    <Upload className="h-4 w-4" />
                                  </Label>
                                  <Input
                                    id={`banner-upload-${i}`}
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    onChange={(e) => {
                                      const file = e.target.files?.[0];
                                      if (file) handleBannerImageUpload(i, file);
                                    }}
                                  />
                                </div>
                              </div>
                              <Input
                                placeholder="Título do banner"
                                value={banner.title}
                                onChange={(e) => {
                                  const updated = [...banners];
                                  updated[i] = { ...updated[i], title: e.target.value };
                                  setBanners(updated);
                                }}
                              />
                              <Input
                                placeholder="Link (URL de destino)"
                                value={banner.link}
                                onChange={(e) => {
                                  const updated = [...banners];
                                  updated[i] = { ...updated[i], link: e.target.value };
                                  setBanners(updated);
                                }}
                              />
                              {banner.image_url && (
                                <div className="rounded-lg overflow-hidden border aspect-[3/1]">
                                  <img src={banner.image_url} alt={`Banner ${i + 1}`} className="w-full h-full object-cover" />
                                </div>
                              )}
                            </div>
                          ))}
                        </CardContent>
                      </Card>
                    </TabsContent>

                    <TabsContent value="support" className="space-y-4">
                      <Card>
                        <CardHeader>
                          <CardTitle>Configuração de Suporte</CardTitle>
                          <CardDescription>Configure como o suporte aparece na landing page e no sistema</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-5">
                          <div className="flex items-center gap-3">
                            <Switch checked={showSupportChat} onCheckedChange={setShowSupportChat} />
                            <div>
                              <Label className="font-medium">Exibir widget de suporte</Label>
                              <p className="text-xs text-muted-foreground">Mostra botão flutuante na landing page e sistema</p>
                            </div>
                          </div>

                          <div className="space-y-2">
                            <Label className="font-medium">Modo de Suporte</Label>
                            <select
                              value={supportChatMode}
                              onChange={(e) => setSupportChatMode(e.target.value)}
                              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <option value="direct">Chat Direto — Abre conversa com Super Admin</option>
                              <option value="webchat">Webchat Customizado — Usa código injetado</option>
                              <option value="both">Ambos — Chat direto + Webchat customizado</option>
                              <option value="disabled">Desabilitado</option>
                            </select>
                            <p className="text-xs text-muted-foreground">
                              {supportChatMode === "direct" && "Usuários serão direcionados ao chat interno com Super Admins."}
                              {supportChatMode === "webchat" && "O código de webchat que você inserir abaixo será injetado na página."}
                              {supportChatMode === "both" && "Tanto o chat direto quanto o webchat customizado estarão disponíveis."}
                              {supportChatMode === "disabled" && "Nenhuma opção de suporte será exibida."}
                            </p>
                          </div>

                          {(supportChatMode === "webchat" || supportChatMode === "both") && (
                            <div className="space-y-2">
                              <Label className="font-medium">Código do Webchat (HTML/JS)</Label>
                              <p className="text-xs text-muted-foreground">
                                Cole aqui o código embed do seu webchat (ex: widget próprio, Chatwoot, Tawk.to, etc.)
                              </p>
                              <Textarea
                                value={customWebchatScript}
                                onChange={(e) => setCustomWebchatScript(e.target.value)}
                                rows={8}
                                placeholder={'<script src="https://seu-webchat.com/widget.js"></script>\n<script>\n  WebChat.init({\n    url: "https://seu-servidor.com",\n    channel: "support"\n  });\n</script>'}
                                className="font-mono text-xs"
                              />
                            </div>
                          )}
                        </CardContent>
                      </Card>
                    </TabsContent>

                    <TabsContent value="cta" className="space-y-4">
                      <Card>
                        <CardHeader><CardTitle>Call to Action</CardTitle></CardHeader>
                        <CardContent className="space-y-3">
                          <div>
                            <Label>Título</Label>
                            <Input value={formData.cta_title} onChange={(e) => updateField("cta_title", e.target.value)} />
                          </div>
                          <div>
                            <Label>Subtítulo</Label>
                            <Input value={formData.cta_subtitle} onChange={(e) => updateField("cta_subtitle", e.target.value)} />
                          </div>
                          <div>
                            <Label>Texto do Botão</Label>
                            <Input value={formData.cta_button_text} onChange={(e) => updateField("cta_button_text", e.target.value)} />
                          </div>
                        </CardContent>
                      </Card>

                      <Card>
                        <CardHeader><CardTitle>Footer</CardTitle></CardHeader>
                        <CardContent className="space-y-3">
                          <div>
                            <Label>Texto do Footer</Label>
                            <Input value={formData.footer_text} onChange={(e) => updateField("footer_text", e.target.value)} />
                          </div>
                          <div>
                            <Label>Descrição</Label>
                            <Textarea value={formData.footer_company_description} onChange={(e) => updateField("footer_company_description", e.target.value)} />
                          </div>
                        </CardContent>
                      </Card>
                    </TabsContent>

                    <TabsContent value="links" className="space-y-4">
                      <Card>
                        <CardHeader><CardTitle>Redes Sociais</CardTitle></CardHeader>
                        <CardContent className="space-y-3">
                          <div><Label>Twitter/X</Label><Input value={formData.social_twitter_url} onChange={(e) => updateField("social_twitter_url", e.target.value)} placeholder="https://twitter.com/..." /></div>
                          <div><Label>GitHub</Label><Input value={formData.social_github_url} onChange={(e) => updateField("social_github_url", e.target.value)} placeholder="https://github.com/..." /></div>
                          <div><Label>LinkedIn</Label><Input value={formData.social_linkedin_url} onChange={(e) => updateField("social_linkedin_url", e.target.value)} placeholder="https://linkedin.com/..." /></div>
                        </CardContent>
                      </Card>
                      <Card>
                        <CardHeader><CardTitle>Links de Suporte</CardTitle></CardHeader>
                        <CardContent className="space-y-3">
                          <div><Label>Central de Ajuda</Label><Input value={formData.support_help_url} onChange={(e) => updateField("support_help_url", e.target.value)} /></div>
                          <div><Label>Documentação</Label><Input value={formData.support_docs_url} onChange={(e) => updateField("support_docs_url", e.target.value)} /></div>
                          <div><Label>Status</Label><Input value={formData.support_status_url} onChange={(e) => updateField("support_status_url", e.target.value)} /></div>
                        </CardContent>
                      </Card>
                      <Card>
                        <CardHeader><CardTitle>Links Legais</CardTitle></CardHeader>
                        <CardContent className="space-y-3">
                          <div><Label>Termos de Uso</Label><Input value={formData.legal_terms_url} onChange={(e) => updateField("legal_terms_url", e.target.value)} /></div>
                          <div><Label>Política de Privacidade</Label><Input value={formData.legal_privacy_url} onChange={(e) => updateField("legal_privacy_url", e.target.value)} /></div>
                          <div><Label>Cookies</Label><Input value={formData.legal_cookies_url} onChange={(e) => updateField("legal_cookies_url", e.target.value)} /></div>
                        </CardContent>
                      </Card>
                    </TabsContent>

                    <TabsContent value="style" className="space-y-4">
                      <Card>
                        <CardHeader><CardTitle>Cores</CardTitle></CardHeader>
                        <CardContent className="space-y-4">
                          {[
                            { label: "Cor Primária", field: "primary_color" },
                            { label: "Cor Secundária", field: "secondary_color" },
                            { label: "Cor de Destaque", field: "accent_color" },
                          ].map(({ label, field }) => (
                            <div key={field} className="space-y-2">
                              <Label>{label}</Label>
                              <div className="flex gap-2">
                                <Input type="color" value={formData[field as keyof typeof formData]} onChange={(e) => updateField(field, e.target.value)} className="w-16 h-10" />
                                <Input value={formData[field as keyof typeof formData]} onChange={(e) => updateField(field, e.target.value)} />
                              </div>
                            </div>
                          ))}
                          <div className="rounded-2xl border p-3">
                            <p className="text-xs text-muted-foreground mb-2">Preview do gradiente</p>
                            <div className="h-12 rounded-xl" style={{ background: buildBrandGradient([formData.primary_color, formData.secondary_color, formData.accent_color]) }} />
                          </div>
                        </CardContent>
                      </Card>
                    </TabsContent>

                    <TabsContent value="seo" className="space-y-4">
                      <Card>
                        <CardHeader><CardTitle>SEO & Meta</CardTitle></CardHeader>
                        <CardContent className="space-y-3">
                          <div>
                            <Label>Meta Description</Label>
                            <Textarea value={formData.meta_description} onChange={(e) => updateField("meta_description", e.target.value)} placeholder="Descrição para motores de busca" />
                          </div>
                          <div>
                            <Label>Favicon URL</Label>
                            <Input value={formData.favicon_url} onChange={(e) => updateField("favicon_url", e.target.value)} placeholder="https://..." />
                          </div>
                          <div>
                            <Label>OG Image URL</Label>
                            <div className="flex gap-2">
                              <Input value={formData.og_image_url} onChange={(e) => updateField("og_image_url", e.target.value)} placeholder="https://..." />
                              <div>
                                <Label htmlFor="og-image-upload" className="cursor-pointer inline-flex h-10 items-center gap-2 rounded-md border px-3 text-sm hover:bg-muted">
                                  <Upload className="h-4 w-4" />
                                </Label>
                                <Input id="og-image-upload" type="file" accept="image/*" className="hidden" onChange={(e) => { const file = e.target.files?.[0]; if (file) handleLandingAssetUpload("og_image_url", file); }} />
                              </div>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    </TabsContent>
                  </Tabs>
                </div>
              </ScrollArea>
            </ResizablePanel>
            <ResizableHandle withHandle />
            <ResizablePanel defaultSize={50} minSize={30}>
              <LandingPreview formData={formData} banners={banners} showSupportChat={showSupportChat} supportChatMode={supportChatMode} bannerRotationSpeed={bannerRotationSpeed} />
            </ResizablePanel>
          </ResizablePanelGroup>
        ) : (
          <ScrollArea className="h-[calc(100vh-57px)]">
            <div className="container mx-auto p-4 max-w-4xl">
              <Tabs defaultValue="content">
                <TabsList className="flex flex-wrap gap-1 h-auto mb-4">
                  <TabsTrigger value="content">Conteúdo</TabsTrigger>
                  <TabsTrigger value="features">Recursos</TabsTrigger>
                  <TabsTrigger value="benefits">Benefícios</TabsTrigger>
                  <TabsTrigger value="testimonials">Depoimentos</TabsTrigger>
                  <TabsTrigger value="banners">Banners</TabsTrigger>
                  <TabsTrigger value="support">Suporte</TabsTrigger>
                  <TabsTrigger value="cta">CTA</TabsTrigger>
                  <TabsTrigger value="links">Links</TabsTrigger>
                  <TabsTrigger value="style">Estilo</TabsTrigger>
                  <TabsTrigger value="seo">SEO</TabsTrigger>
                </TabsList>

                <TabsContent value="content" className="space-y-4">
                  <Card>
                    <CardHeader><CardTitle>Direções Prontas</CardTitle></CardHeader>
                    <CardContent>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {LANDING_PRESETS.map((preset) => (
                          <button key={preset.name} type="button" className="rounded-2xl border p-3 text-left transition hover:border-primary/40 hover:shadow-sm" onClick={() => setFormData((prev) => ({ ...prev, ...preset }))}>
                            <div className="mb-2 text-sm font-semibold">{preset.name}</div>
                            <div className="h-6 rounded-xl" style={{ background: buildBrandGradient([preset.primary_color, preset.secondary_color, preset.accent_color]) }} />
                          </button>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardHeader><CardTitle>Hero</CardTitle></CardHeader>
                    <CardContent className="space-y-3">
                      <div>
                        <Label>Título</Label>
                        <Input value={formData.hero_title} onChange={(e) => updateField("hero_title", e.target.value)} />
                      </div>
                      <div>
                        <Label>Subtítulo</Label>
                        <Textarea value={formData.hero_subtitle} onChange={(e) => updateField("hero_subtitle", e.target.value)} rows={2} />
                      </div>
                      <div>
                        <Label>Texto do Botão</Label>
                        <Input value={formData.hero_cta_text} onChange={(e) => updateField("hero_cta_text", e.target.value)} />
                      </div>
                      <div>
                        <Label>URL do Logo</Label>
                        <Input value={formData.logo_url} onChange={(e) => updateField("logo_url", e.target.value)} placeholder="https://..." />
                      </div>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardHeader><CardTitle>Estatísticas</CardTitle></CardHeader>
                    <CardContent className="space-y-3">
                      {[1, 2, 3].map((n) => (
                        <div key={n} className="grid grid-cols-2 gap-2">
                          <Input placeholder={`Valor ${n}`} value={formData[`stats_${n}_value` as keyof typeof formData]} onChange={(e) => updateField(`stats_${n}_value`, e.target.value)} />
                          <Input placeholder={`Label ${n}`} value={formData[`stats_${n}_label` as keyof typeof formData]} onChange={(e) => updateField(`stats_${n}_label`, e.target.value)} />
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                </TabsContent>

                <TabsContent value="features" className="space-y-4">
                  {[1, 2, 3, 4].map((n) => (
                    <Card key={n}>
                      <CardHeader><CardTitle>Feature {n}</CardTitle></CardHeader>
                      <CardContent className="space-y-2">
                        <Input placeholder="Título" value={formData[`feature_${n}_title` as keyof typeof formData]} onChange={(e) => updateField(`feature_${n}_title`, e.target.value)} />
                        <Input placeholder="Descrição" value={formData[`feature_${n}_description` as keyof typeof formData]} onChange={(e) => updateField(`feature_${n}_description`, e.target.value)} />
                        <div className="space-y-1">
                          <Input placeholder="Ícone (ex: MessageSquare, Users, BarChart)" value={formData[`feature_${n}_icon` as keyof typeof formData]} onChange={(e) => updateField(`feature_${n}_icon`, e.target.value)} />
                          <div className="flex flex-wrap gap-1">
                            {ICON_SUGGESTIONS.slice(0, 12).map(icon => {
                              const IconComp = (LucideIcons as any)[icon];
                              return IconComp ? (
                                <button
                                  key={icon}
                                  type="button"
                                  title={icon}
                                  className={`p-1 rounded border transition-colors ${formData[`feature_${n}_icon` as keyof typeof formData] === icon ? "border-primary bg-primary/10" : "hover:border-primary/40"}`}
                                  onClick={() => updateField(`feature_${n}_icon`, icon)}
                                >
                                  <IconComp className="h-3.5 w-3.5" />
                                </button>
                              ) : null;
                            })}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </TabsContent>

                <TabsContent value="benefits" className="space-y-4">
                  {[1, 2, 3, 4].map((n) => (
                    <Card key={n}>
                      <CardHeader><CardTitle>Benefício {n}</CardTitle></CardHeader>
                      <CardContent className="space-y-2">
                        <Input placeholder="Título" value={formData[`benefit_${n}_title` as keyof typeof formData]} onChange={(e) => updateField(`benefit_${n}_title`, e.target.value)} />
                        <Textarea placeholder="Descrição" value={formData[`benefit_${n}_description` as keyof typeof formData]} onChange={(e) => updateField(`benefit_${n}_description`, e.target.value)} rows={2} />
                      </CardContent>
                    </Card>
                  ))}
                </TabsContent>

                <TabsContent value="testimonials" className="space-y-4">
                  {[1, 2, 3].map((n) => (
                    <Card key={n}>
                      <CardHeader><CardTitle>Depoimento {n}</CardTitle></CardHeader>
                      <CardContent className="space-y-2">
                        <Textarea placeholder="Texto do depoimento" value={formData[`testimonial_${n}_text` as keyof typeof formData]} onChange={(e) => updateField(`testimonial_${n}_text`, e.target.value)} rows={2} />
                        <div className="grid grid-cols-2 gap-2">
                          <Input placeholder="Nome do autor" value={formData[`testimonial_${n}_author` as keyof typeof formData]} onChange={(e) => updateField(`testimonial_${n}_author`, e.target.value)} />
                          <Input placeholder="Cargo / Empresa" value={formData[`testimonial_${n}_role` as keyof typeof formData]} onChange={(e) => updateField(`testimonial_${n}_role`, e.target.value)} />
                        </div>
                        <Input placeholder="URL do avatar" value={formData[`testimonial_${n}_avatar` as keyof typeof formData]} onChange={(e) => updateField(`testimonial_${n}_avatar`, e.target.value)} />
                      </CardContent>
                    </Card>
                  ))}
                </TabsContent>

                <TabsContent value="banners" className="space-y-4">
                  <Card>
                    <CardHeader>
                      <CardTitle>Banners / Carrossel</CardTitle>
                      <CardDescription>Adicione imagens promocionais com upload ou URL</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="flex items-center justify-between">
                        <div className="space-y-1">
                          <Label>Velocidade: {bannerRotationSpeed}s</Label>
                          <Slider value={[bannerRotationSpeed]} onValueChange={([v]) => setBannerRotationSpeed(v)} min={2} max={15} step={1} className="w-48" />
                        </div>
                        <Button size="sm" onClick={() => { if (banners.length >= 30) return; setBanners([...banners, { image_url: "", title: "", link: "" }]); }} disabled={banners.length >= 30}>
                          <Plus className="h-4 w-4 mr-1" /> Adicionar ({banners.length}/30)
                        </Button>
                      </div>
                      {banners.length === 0 && <p className="text-sm text-muted-foreground text-center py-4">Nenhum banner. Clique em "Adicionar".</p>}
                      {banners.map((banner, i) => (
                        <div key={i} className="space-y-2 p-3 border rounded-lg relative">
                          <div className="flex items-center justify-between">
                            <Label className="font-medium">Banner {i + 1}</Label>
                            <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => setBanners(banners.filter((_, idx) => idx !== i))}><Trash2 className="h-4 w-4" /></Button>
                          </div>
                          <div className="flex gap-2">
                            <Input placeholder="URL da imagem ou faça upload" value={banner.image_url} onChange={(e) => { const u = [...banners]; u[i] = { ...u[i], image_url: e.target.value }; setBanners(u); }} className="flex-1" />
                            <div>
                              <Label htmlFor={`nb-upload-${i}`} className="cursor-pointer inline-flex items-center gap-1 px-3 py-2 border rounded-md text-sm hover:bg-muted"><Upload className="h-4 w-4" /></Label>
                              <Input id={`nb-upload-${i}`} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleBannerImageUpload(i, f); }} />
                            </div>
                          </div>
                          <Input placeholder="Título do banner" value={banner.title} onChange={(e) => { const u = [...banners]; u[i] = { ...u[i], title: e.target.value }; setBanners(u); }} />
                          <Input placeholder="Link (URL de destino)" value={banner.link} onChange={(e) => { const u = [...banners]; u[i] = { ...u[i], link: e.target.value }; setBanners(u); }} />
                          {banner.image_url && <div className="rounded-lg overflow-hidden border aspect-[3/1]"><img src={banner.image_url} alt={`Banner ${i + 1}`} className="w-full h-full object-cover" /></div>}
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                </TabsContent>

                <TabsContent value="support" className="space-y-4">
                  <Card>
                    <CardHeader><CardTitle>Configuração de Suporte</CardTitle></CardHeader>
                    <CardContent className="space-y-5">
                      <div className="flex items-center gap-3">
                        <Switch checked={showSupportChat} onCheckedChange={setShowSupportChat} />
                        <div>
                          <Label className="font-medium">Exibir widget de suporte</Label>
                          <p className="text-xs text-muted-foreground">Mostra botão flutuante na landing page</p>
                        </div>
                      </div>
                      <div className="space-y-2">
                        <Label className="font-medium">Modo de Suporte</Label>
                        <select value={supportChatMode} onChange={(e) => setSupportChatMode(e.target.value)} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
                          <option value="direct">Chat Direto</option>
                          <option value="webchat">Webchat Customizado</option>
                          <option value="both">Ambos</option>
                          <option value="disabled">Desabilitado</option>
                        </select>
                      </div>
                      {(supportChatMode === "webchat" || supportChatMode === "both") && (
                        <div className="space-y-2">
                          <Label>Código do Webchat (HTML/JS)</Label>
                          <Textarea value={customWebchatScript} onChange={(e) => setCustomWebchatScript(e.target.value)} rows={6} placeholder={'<script src="..."></script>'} className="font-mono text-xs" />
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </TabsContent>

                <TabsContent value="cta" className="space-y-4">
                  <Card>
                    <CardHeader><CardTitle>CTA & Footer</CardTitle></CardHeader>
                    <CardContent className="space-y-3">
                      <Input placeholder="Título CTA" value={formData.cta_title} onChange={(e) => updateField("cta_title", e.target.value)} />
                      <Input placeholder="Subtítulo" value={formData.cta_subtitle} onChange={(e) => updateField("cta_subtitle", e.target.value)} />
                      <Input placeholder="Botão" value={formData.cta_button_text} onChange={(e) => updateField("cta_button_text", e.target.value)} />
                      <Input placeholder="Footer" value={formData.footer_text} onChange={(e) => updateField("footer_text", e.target.value)} />
                      <Textarea placeholder="Descrição da empresa (footer)" value={formData.footer_company_description} onChange={(e) => updateField("footer_company_description", e.target.value)} rows={2} />
                    </CardContent>
                  </Card>
                  <Card>
                    <CardHeader><CardTitle>Links do Footer</CardTitle></CardHeader>
                    <CardContent className="space-y-3">
                      {[1, 2, 3, 4].map(n => (
                        <div key={n} className="grid grid-cols-2 gap-2">
                          <Input placeholder={`Texto link ${n}`} value={formData[`footer_link_${n}_text` as keyof typeof formData]} onChange={(e) => updateField(`footer_link_${n}_text`, e.target.value)} />
                          <Input placeholder={`URL link ${n}`} value={formData[`footer_link_${n}_url` as keyof typeof formData]} onChange={(e) => updateField(`footer_link_${n}_url`, e.target.value)} />
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                </TabsContent>

                <TabsContent value="links" className="space-y-4">
                  <Card>
                    <CardHeader><CardTitle>Redes Sociais</CardTitle></CardHeader>
                    <CardContent className="space-y-3">
                      <div><Label>Twitter/X</Label><Input value={formData.social_twitter_url} onChange={(e) => updateField("social_twitter_url", e.target.value)} placeholder="https://twitter.com/..." /></div>
                      <div><Label>GitHub</Label><Input value={formData.social_github_url} onChange={(e) => updateField("social_github_url", e.target.value)} placeholder="https://github.com/..." /></div>
                      <div><Label>LinkedIn</Label><Input value={formData.social_linkedin_url} onChange={(e) => updateField("social_linkedin_url", e.target.value)} placeholder="https://linkedin.com/..." /></div>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardHeader><CardTitle>Links de Suporte</CardTitle></CardHeader>
                    <CardContent className="space-y-3">
                      <div><Label>Central de Ajuda</Label><Input value={formData.support_help_url} onChange={(e) => updateField("support_help_url", e.target.value)} /></div>
                      <div><Label>Documentação</Label><Input value={formData.support_docs_url} onChange={(e) => updateField("support_docs_url", e.target.value)} /></div>
                      <div><Label>Status</Label><Input value={formData.support_status_url} onChange={(e) => updateField("support_status_url", e.target.value)} /></div>
                      <div><Label>Contato</Label><Input value={formData.support_contact_url} onChange={(e) => updateField("support_contact_url", e.target.value)} /></div>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardHeader><CardTitle>Links Legais</CardTitle></CardHeader>
                    <CardContent className="space-y-3">
                      <div><Label>Termos de Uso</Label><Input value={formData.legal_terms_url} onChange={(e) => updateField("legal_terms_url", e.target.value)} /></div>
                      <div><Label>Política de Privacidade</Label><Input value={formData.legal_privacy_url} onChange={(e) => updateField("legal_privacy_url", e.target.value)} /></div>
                      <div><Label>Cookies</Label><Input value={formData.legal_cookies_url} onChange={(e) => updateField("legal_cookies_url", e.target.value)} /></div>
                    </CardContent>
                  </Card>
                </TabsContent>

                <TabsContent value="style" className="space-y-4">
                  <Card>
                    <CardHeader><CardTitle>Cores</CardTitle></CardHeader>
                    <CardContent className="grid grid-cols-3 gap-4">
                      <div>
                        <Label>Primária</Label>
                        <Input type="color" value={formData.primary_color} onChange={(e) => updateField("primary_color", e.target.value)} />
                      </div>
                      <div>
                        <Label>Secundária</Label>
                        <Input type="color" value={formData.secondary_color} onChange={(e) => updateField("secondary_color", e.target.value)} />
                      </div>
                      <div>
                        <Label>Destaque</Label>
                        <Input type="color" value={formData.accent_color} onChange={(e) => updateField("accent_color", e.target.value)} />
                      </div>
                    </CardContent>
                  </Card>
                </TabsContent>

                <TabsContent value="seo" className="space-y-4">
                  <Card>
                    <CardHeader><CardTitle>SEO</CardTitle></CardHeader>
                    <CardContent className="space-y-3">
                      <Textarea placeholder="Meta Description" value={formData.meta_description} onChange={(e) => updateField("meta_description", e.target.value)} />
                      <Input placeholder="Favicon URL" value={formData.favicon_url} onChange={(e) => updateField("favicon_url", e.target.value)} />
                      <Input placeholder="OG Image URL" value={formData.og_image_url} onChange={(e) => updateField("og_image_url", e.target.value)} />
                    </CardContent>
                  </Card>
                </TabsContent>
              </Tabs>
            </div>
          </ScrollArea>
        )}
      </div>
    </div>
  );
}
