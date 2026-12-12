import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ArrowLeft, Zap, LogOut, Upload, Palette, Globe, Image, Download, Loader2, AlertCircle, Type, Code, Monitor, RotateCcw, Mail, Sparkles } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useVoltar } from "@/hooks/useVoltar";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { useToast } from "@/hooks/use-toast";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BrandingPreview } from "@/components/branding/BrandingPreview";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { buildBrandGradient, getReadableForeground } from "@/lib/color-utils";

type Mode = "tenant" | "super_admin";

const FONT_OPTIONS = [
  { value: "", label: "Padrão do Sistema" },
  { value: "'Inter', sans-serif", label: "Inter" },
  { value: "'Poppins', sans-serif", label: "Poppins" },
  { value: "'Roboto', sans-serif", label: "Roboto" },
  { value: "'Open Sans', sans-serif", label: "Open Sans" },
  { value: "'Lato', sans-serif", label: "Lato" },
  { value: "'Montserrat', sans-serif", label: "Montserrat" },
  { value: "'Nunito', sans-serif", label: "Nunito" },
  { value: "'Raleway', sans-serif", label: "Raleway" },
  { value: "'Source Sans 3', sans-serif", label: "Source Sans" },
  { value: "'DM Sans', sans-serif", label: "DM Sans" },
];

const BRAND_KITS = [
  { name: "Pulse Azul", p: "#2563EB", s: "#06B6D4", a: "#F97316", login: "#EFF6FF" },
  { name: "Forest Pro", p: "#0F766E", s: "#14B8A6", a: "#EAB308", login: "#ECFDF5" },
  { name: "Ruby Prime", p: "#BE123C", s: "#FB7185", a: "#7C3AED", login: "#FFF1F2" },
  { name: "Carbon Gold", p: "#1E293B", s: "#475569", a: "#F59E0B", login: "#F8FAFC" },
  { name: "Ocean Deep", p: "#0369A1", s: "#0EA5E9", a: "#22D3EE", login: "#F0F9FF" },
  { name: "Sunset Glow", p: "#EA580C", s: "#F97316", a: "#FBBF24", login: "#FFF7ED" },
  { name: "Lavender", p: "#7C3AED", s: "#A78BFA", a: "#F472B6", login: "#FAF5FF" },
  { name: "Midnight", p: "#0F172A", s: "#334155", a: "#38BDF8", login: "#F1F5F9" },
];

export default function Branding() {
  const { signOut, session, isSuperAdmin, effectiveTenantId, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const voltar = useVoltar("/dashboard");
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState<Mode>("tenant");
  const [tenant, setTenant] = useState<any>(null);
  const [landingSettingsId, setLandingSettingsId] = useState<string | null>(null);
  const [noTenant, setNoTenant] = useState(false);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string>("");
  const [faviconFile, setFaviconFile] = useState<File | null>(null);
  const [faviconPreview, setFaviconPreview] = useState<string>("");
  const [formData, setFormData] = useState({
    name: "",
    slogan: "",
    primary_color: "#8B5CF6",
    secondary_color: "#3B82F6",
    accent_color: "#F59E0B",
    custom_domain: "",
    favicon_url: "",
    login_bg_color: "#f8f9fa",
    login_welcome_text: "Bem-vindo! Faça login para continuar.",
    font_family: "",
    custom_css: "",
  });

  useEffect(() => {
    if (!session?.user || authLoading) { if (!authLoading) setLoading(false); return; }
    if (isSuperAdmin) {
      setMode("super_admin");
      loadGlobalBranding();
      if (effectiveTenantId) {
        loadTenantDataById(effectiveTenantId);
      }
      return;
    }
    setMode("tenant");
    if (effectiveTenantId) {
      loadTenantDataById(effectiveTenantId);
    } else {
      // Don't set noTenant during loading - wait for effectiveTenantId to resolve
      setLoading(false);
    }
  }, [session, isSuperAdmin, effectiveTenantId, authLoading]);

  const loadGlobalBranding = async () => {
    try {
      const { data, error } = await db
        .from("landing_page_settings")
        .select("id, hero_title, logo_url, favicon_url, primary_color, secondary_color, accent_color")
        .maybeSingle();
      if (error) throw error;
      setLandingSettingsId(data?.id || null);
      setFormData(prev => ({
        ...prev,
        name: data?.hero_title || "OmniFlow",
        primary_color: data?.primary_color || "#8B5CF6",
        secondary_color: data?.secondary_color || "#3B82F6",
        accent_color: data?.accent_color || "#F59E0B",
        favicon_url: data?.favicon_url || "",
      }));
      setLogoPreview(data?.logo_url || "");
      setFaviconPreview(data?.favicon_url || "");
    } catch (error: any) {
      toast({ title: "Erro ao carregar dados", description: error.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const loadTenantDataById = async (tid: string) => {
    try {
      const { data: tenantData, error } = await db
        .from("tenants").select("*").eq("id", tid).single();
      if (error) throw error;
      setTenant(tenantData);
      const td = tenantData as any;
      setFormData(prev => ({
        ...prev,
        name: prev.name || td.name || "",
        slogan: td.slogan || "",
        primary_color: prev.primary_color !== "#8B5CF6" ? prev.primary_color : (td.primary_color || "#8B5CF6"),
        secondary_color: prev.secondary_color !== "#3B82F6" ? prev.secondary_color : (td.secondary_color || "#3B82F6"),
        accent_color: prev.accent_color !== "#F59E0B" ? prev.accent_color : (td.accent_color || "#F59E0B"),
        custom_domain: td.custom_domain || "",
        login_bg_color: td.login_bg_color || "#f8f9fa",
        login_welcome_text: td.login_welcome_text || "Bem-vindo! Faça login para continuar.",
        font_family: td.font_family || "",
        custom_css: typeof td.custom_css === 'string' ? td.custom_css : (td.custom_css ? JSON.stringify(td.custom_css) : ""),
      }));
      if (!logoPreview) setLogoPreview(td.logo_url || "");
      setNoTenant(false);
    } catch (error: any) {
      console.error("Error loading tenant data:", error);
    } finally {
      setLoading(false);
    }
  };

  const loadTenantData = async () => {
    try {
      // Try effectiveTenantId first, then fall back to user_roles query
      const tid = effectiveTenantId;
      if (tid) {
        await loadTenantDataById(tid);
        return;
      }
      
      const { data: userRole } = await db
        .from("user_roles").select("tenant_id")
        .eq("user_id", session?.user?.id).not("tenant_id", "is", null).limit(1).maybeSingle();
      
      if (!userRole?.tenant_id) {
        // Also check profile
        const { data: profileData } = await db
          .from("profiles").select("tenant_id")
          .eq("id", session?.user?.id).maybeSingle();
        
        if (profileData?.tenant_id) {
          await loadTenantDataById(profileData.tenant_id);
          return;
        }
        
        setNoTenant(true);
        setLoading(false);
        return;
      }
      
      await loadTenantDataById(userRole.tenant_id);
    } catch (error: any) {
      toast({ title: "Erro ao carregar dados", description: error.message, variant: "destructive" });
      setLoading(false);
    }
  };

  const readPreview = (file: File, setter: (v: string) => void) => {
    const reader = new FileReader();
    reader.onloadend = () => setter(reader.result as string);
    reader.readAsDataURL(file);
  };

  const handleLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return;
    setLogoFile(file); readPreview(file, setLogoPreview);
  };

  const handleFaviconChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return;
    setFaviconFile(file); readPreview(file, setFaviconPreview);
  };

  const uploadAsset = async (file: File, targetPath: string) => {
    const { error } = await db.storage.from("tenant-logos").upload(targetPath, file, { upsert: true });
    if (error) throw error;
    const { data } = db.storage.from("tenant-logos").getPublicUrl(targetPath);
    return `${data.publicUrl}?v=${Date.now()}`;
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      if (mode === "super_admin") {
        const logoUrl = logoFile ? await uploadAsset(logoFile, `global/logo.${logoFile.name.split(".").pop() || "png"}`) : logoPreview || null;
        const faviconUrl = faviconFile ? await uploadAsset(faviconFile, `global/favicon.${faviconFile.name.split(".").pop() || "png"}`) : faviconPreview || formData.favicon_url || null;
        const payload = {
          hero_title: formData.name,
          primary_color: formData.primary_color,
          secondary_color: formData.secondary_color,
          accent_color: formData.accent_color,
          logo_url: logoUrl,
          favicon_url: faviconUrl,
          updated_at: new Date().toISOString(),
        };
        if (landingSettingsId) {
          const { error } = await db.from("landing_page_settings").update(payload).eq("id", landingSettingsId);
          if (error) throw error;
        } else {
          const { error } = await db.from("landing_page_settings").insert(payload);
          if (error) throw error;
        }
        toast({ title: "Sucesso", description: "White label global atualizado!" });
        await loadGlobalBranding();
        
        // Also save domain/tenant-specific settings
        const domainTenantId = tenant?.id || effectiveTenantId;
        if (domainTenantId && formData.custom_domain) {
          await db.from("tenants").update({
            custom_domain: formData.custom_domain,
          } as any).eq("id", domainTenantId);
        }
        return;
      }
      if (!tenant) return;
      const logoUrl = logoFile ? await uploadAsset(logoFile, `${tenant.id}/logo.${logoFile.name.split(".").pop() || "png"}`) : tenant.logo_url;
      const { error } = await db.from("tenants").update({
        name: formData.name, logo_url: logoUrl,
        primary_color: formData.primary_color, secondary_color: formData.secondary_color,
        accent_color: formData.accent_color,
        custom_domain: formData.custom_domain,
        login_bg_color: formData.login_bg_color,
        login_welcome_text: formData.login_welcome_text,
        font_family: formData.font_family,
        slogan: formData.slogan || null,
        custom_css: formData.custom_css ? { css: formData.custom_css } : null,
      } as any).eq("id", tenant.id);
      if (error) throw error;
      // Domínio novo: recadastra o webhook dos bots do Telegram da empresa (antes ficava em Configurações da Empresa)
      if ((formData.custom_domain || null) !== (tenant.custom_domain || null) && formData.custom_domain) {
        db.functions.invoke("telegram-webhook", { body: { action: "update_webhook", tenant_id: tenant.id } }).catch(() => undefined);
      }
      toast({ title: "Sucesso", description: "Configurações salvas com sucesso!" });
      await loadTenantData();
    } catch (error: any) {
      toast({ title: "Erro ao salvar", description: error.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const exportConfig = () => {
    const blob = new Blob([JSON.stringify(formData, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = "branding-config.json"; a.click();
    toast({ title: "Exportado", description: "Configuração exportada" });
  };

  const importConfig = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const imported = JSON.parse(ev.target?.result as string);
        setFormData(prev => ({ ...prev, ...imported }));
        toast({ title: "Importado", description: "Configuração carregada" });
      } catch { toast({ title: "Erro", description: "JSON inválido", variant: "destructive" }); }
    };
    reader.readAsText(file);
  };

  if (noTenant && !authLoading && !effectiveTenantId) {
    return (
      <div className="min-h-screen bg-background">
        <header className="border-b bg-card sticky top-0 z-50">
          <div className="container mx-auto px-4 py-4 flex items-center gap-3">
            <Button variant="ghost" size="icon" onClick={voltar}><ArrowLeft className="h-5 w-5" /></Button>
            <h1 className="text-xl font-bold">Marca Branca</h1>
          </div>
        </header>
        <div className="container mx-auto px-4 py-8">
          <Alert><AlertCircle className="h-4 w-4" /><AlertTitle>Empresa não identificada</AlertTitle><AlertDescription>Você não possui tenant associado.</AlertDescription></Alert>
        </div>
      </div>
    );
  }

  if (loading) return <div className="min-h-screen flex items-center justify-center bg-background"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card sticky top-0 z-50">
        <div className="container mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" onClick={voltar}><ArrowLeft className="h-5 w-5" /></Button>
            <div className="h-9 w-9 rounded-lg bg-linear-to-br from-primary to-primary/80 flex items-center justify-center text-white"><Zap className="w-5 h-5" /></div>
            <div>
              <h1 className="text-lg font-bold">Marca Branca</h1>
              <p className="text-xs text-muted-foreground">{mode === "super_admin" ? "White label global" : "Personalize sua plataforma"}</p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={exportConfig}><Download className="h-4 w-4 mr-1" />Exportar</Button>
            <div>
              <Label htmlFor="import-config" className="cursor-pointer inline-flex items-center gap-1 px-3 py-1.5 border rounded-md text-sm hover:bg-muted"><Upload className="h-4 w-4" />Importar</Label>
              <Input id="import-config" type="file" accept=".json" className="hidden" onChange={importConfig} />
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setFormData({
                  name: "OmniFlow", slogan: "", primary_color: "#8B5CF6", secondary_color: "#3B82F6",
                  accent_color: "#F59E0B", custom_domain: "", favicon_url: "", login_bg_color: "#f8f9fa",
                  login_welcome_text: "Bem-vindo! Faça login para continuar.", font_family: "", custom_css: "",
                });
                toast({ title: "Resetado", description: "Valores padrão restaurados" });
              }}
            >
              <RotateCcw className="h-4 w-4 mr-1" />Reset
            </Button>
            <Button variant="outline" size="icon" onClick={async () => { await signOut(); navigate("/"); }}><LogOut className="h-4 w-4" /></Button>
          </div>
        </div>
      </header>

      <div className="container mx-auto px-4 py-6">
        <div className="mb-6 rounded-3xl border panel-brand overflow-hidden">
          <div className="p-5 md:p-6 text-primary-foreground" style={{ background: buildBrandGradient([formData.primary_color, formData.secondary_color, formData.accent_color]) }}>
            <p className="text-xs uppercase tracking-[0.24em] opacity-80">White Label Studio</p>
            <h2 className="mt-2 text-2xl font-bold text-balance">{mode === "super_admin" ? "Identidade global da plataforma" : "Experiência visual da sua empresa"}</h2>
            <p className="mt-1 text-sm opacity-90 text-balance">Ajuste marca, login, favicon, domínio e tipografia com preview instantâneo.</p>
          </div>
        </div>

        <div className="grid lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            <Tabs defaultValue="branding" className="space-y-4">
              <TabsList className="grid w-full grid-cols-4 md:grid-cols-7">
                <TabsTrigger value="branding" className="text-xs"><Palette className="w-3.5 h-3.5 mr-1" />Marca</TabsTrigger>
                <TabsTrigger value="colors" className="text-xs"><Palette className="w-3.5 h-3.5 mr-1" />Cores</TabsTrigger>
                <TabsTrigger value="login" className="text-xs"><Monitor className="w-3.5 h-3.5 mr-1" />Login</TabsTrigger>
                <TabsTrigger value="typography" className="text-xs"><Type className="w-3.5 h-3.5 mr-1" />Fonte</TabsTrigger>
                <TabsTrigger value="email" className="text-xs"><Mail className="w-3.5 h-3.5 mr-1" />E-mail</TabsTrigger>
                <TabsTrigger value="favicon" className="text-xs"><Image className="w-3.5 h-3.5 mr-1" />Favicon</TabsTrigger>
                <TabsTrigger value="domain" className="text-xs"><Globe className="w-3.5 h-3.5 mr-1" />Domínio</TabsTrigger>
              </TabsList>

              {/* Marca */}
              <TabsContent value="branding" className="space-y-4">
                <Card>
                  <CardHeader><CardTitle>Informações da Marca</CardTitle><CardDescription>Nome e logo da sua plataforma</CardDescription></CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-2"><Label>Nome da Plataforma</Label><Input value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} placeholder="Nome da empresa" /></div>
                    <div className="space-y-2"><Label>Slogan / Tagline</Label><Input value={formData.slogan} onChange={(e) => setFormData({ ...formData, slogan: e.target.value })} placeholder="Ex: Atendimento inteligente para sua empresa" /><p className="text-[10px] text-muted-foreground">Exibido junto ao logo no cabeçalho</p></div>
                    <div className="space-y-2">
                      <Label>Logo</Label>
                      <div className="flex items-center gap-4">
                        {logoPreview && <div className="w-20 h-20 border rounded-lg overflow-hidden bg-muted flex items-center justify-center"><img src={logoPreview} alt="Logo" className="max-w-full max-h-full object-contain" /></div>}
                        <div>
                          <Label htmlFor="logo-upload" className="cursor-pointer inline-flex items-center gap-2 px-4 py-2 border rounded-md hover:bg-muted"><Upload className="w-4 h-4" />{logoFile ? "Trocar" : "Upload"}</Label>
                          <Input id="logo-upload" type="file" accept="image/*" className="hidden" onChange={handleLogoChange} />
                          <p className="text-xs text-muted-foreground mt-1">PNG, JPG ou SVG — Recomendado: 256x256px</p>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              {/* Cores */}
              <TabsContent value="colors" className="space-y-4">
                <Card>
                  <CardHeader><CardTitle>Paleta de Cores</CardTitle><CardDescription>Cores que definem a identidade visual</CardDescription></CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-2">
                      <Label className="text-xs text-muted-foreground">Kits rápidos de marca</Label>
                      <div className="grid gap-2 md:grid-cols-2">
                        {BRAND_KITS.map((kit) => (
                          <button
                            key={kit.name}
                            type="button"
                            className="rounded-2xl border p-3 text-left transition hover:border-primary/40 hover:shadow-sm"
                            onClick={() => setFormData({ ...formData, primary_color: kit.p, secondary_color: kit.s, accent_color: kit.a, login_bg_color: kit.login })}
                          >
                            <div className="mb-2 flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold">{kit.name}</span>
                              <div className="flex -space-x-1.5">
                                {[kit.p, kit.s, kit.a].map((color) => (
                                  <span key={color} className="h-4 w-4 rounded-full border border-background" style={{ backgroundColor: color }} />
                                ))}
                              </div>
                            </div>
                            <div className="h-8 rounded-xl" style={{ background: buildBrandGradient([kit.p, kit.s, kit.a]) }} />
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid md:grid-cols-3 gap-4">
                      <div className="space-y-2">
                        <Label>Cor Primária</Label>
                        <div className="flex gap-2"><Input type="color" value={formData.primary_color} onChange={(e) => setFormData({ ...formData, primary_color: e.target.value })} className="w-14 h-10 p-1" /><Input value={formData.primary_color} onChange={(e) => setFormData({ ...formData, primary_color: e.target.value })} /></div>
                        <p className="text-[10px] text-muted-foreground">Header, botões, links</p>
                      </div>
                      <div className="space-y-2">
                        <Label>Cor Secundária</Label>
                        <div className="flex gap-2"><Input type="color" value={formData.secondary_color} onChange={(e) => setFormData({ ...formData, secondary_color: e.target.value })} className="w-14 h-10 p-1" /><Input value={formData.secondary_color} onChange={(e) => setFormData({ ...formData, secondary_color: e.target.value })} /></div>
                        <p className="text-[10px] text-muted-foreground">Destaques, gráficos</p>
                      </div>
                      <div className="space-y-2">
                        <Label>Cor de Destaque</Label>
                        <div className="flex gap-2"><Input type="color" value={formData.accent_color} onChange={(e) => setFormData({ ...formData, accent_color: e.target.value })} className="w-14 h-10 p-1" /><Input value={formData.accent_color} onChange={(e) => setFormData({ ...formData, accent_color: e.target.value })} /></div>
                        <p className="text-[10px] text-muted-foreground">Badges, notificações</p>
                      </div>
                    </div>
                    {/* Color presets */}
                    <div className="border-t pt-3">
                      <Label className="text-xs text-muted-foreground mb-2 block">Paletas Pré-definidas</Label>
                      <div className="flex flex-wrap gap-2">
                        {[
                          { name: "Violeta", p: "#8B5CF6", s: "#3B82F6", a: "#F59E0B" },
                          { name: "Azul", p: "#2563EB", s: "#06B6D4", a: "#F97316" },
                          { name: "Verde", p: "#059669", s: "#10B981", a: "#6366F1" },
                          { name: "Rosa", p: "#EC4899", s: "#F43F5E", a: "#8B5CF6" },
                          { name: "Escuro", p: "#1E293B", s: "#475569", a: "#3B82F6" },
                          { name: "Laranja", p: "#EA580C", s: "#F97316", a: "#0EA5E9" },
                          { name: "Turquesa", p: "#0D9488", s: "#14B8A6", a: "#EAB308" },
                          { name: "Índigo", p: "#4F46E5", s: "#7C3AED", a: "#10B981" },
                        ].map(preset => (
                          <button
                            key={preset.name}
                            className="flex items-center gap-1.5 px-2.5 py-1.5 border rounded-md text-xs hover:bg-muted transition-colors"
                            onClick={() => setFormData({ ...formData, primary_color: preset.p, secondary_color: preset.s, accent_color: preset.a })}
                          >
                            <div className="flex -space-x-1">
                              <div className="w-3.5 h-3.5 rounded-full border border-background" style={{ backgroundColor: preset.p }} />
                              <div className="w-3.5 h-3.5 rounded-full border border-background" style={{ backgroundColor: preset.s }} />
                              <div className="w-3.5 h-3.5 rounded-full border border-background" style={{ backgroundColor: preset.a }} />
                            </div>
                            {preset.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              {/* Login */}
              <TabsContent value="login" className="space-y-4">
                <Card>
                  <CardHeader><CardTitle>Tela de Login</CardTitle><CardDescription>Personalize a experiência de entrada dos usuários</CardDescription></CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-2">
                      <Label>Cor de Fundo do Login</Label>
                      <div className="flex gap-2">
                        <Input type="color" value={formData.login_bg_color} onChange={(e) => setFormData({ ...formData, login_bg_color: e.target.value })} className="w-14 h-10 p-1" />
                        <Input value={formData.login_bg_color} onChange={(e) => setFormData({ ...formData, login_bg_color: e.target.value })} />
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label>Mensagem de Boas-vindas</Label>
                      <Input value={formData.login_welcome_text} onChange={(e) => setFormData({ ...formData, login_welcome_text: e.target.value })} placeholder="Bem-vindo! Faça login para continuar." />
                    </div>
                    <div className="border-t pt-3">
                      <Label className="text-xs text-muted-foreground mb-2 block">Temas de Login Pré-definidos</Label>
                      <div className="grid grid-cols-3 gap-2">
                        {[
                          { name: "Claro", bg: "#FFFFFF" },
                          { name: "Cinza", bg: "#F1F5F9" },
                          { name: "Escuro", bg: "#1E293B" },
                          { name: "Azul", bg: "#EFF6FF" },
                          { name: "Verde", bg: "#ECFDF5" },
                          { name: "Roxo", bg: "#FAF5FF" },
                        ].map(preset => (
                          <button
                            key={preset.name}
                            className={`p-2 rounded-lg border-2 text-xs font-medium transition-all ${formData.login_bg_color === preset.bg ? "border-primary shadow-sm" : "border-border hover:border-primary/50"}`}
                            onClick={() => setFormData({ ...formData, login_bg_color: preset.bg })}
                          >
                            <div className="w-full h-8 rounded mb-1 border" style={{ backgroundColor: preset.bg }} />
                            {preset.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              {/* Typography */}
              <TabsContent value="typography" className="space-y-4">
                <Card>
                  <CardHeader><CardTitle>Tipografia</CardTitle><CardDescription>Escolha a fonte da sua plataforma</CardDescription></CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-2">
                      <Label>Família de Fonte</Label>
                      <Select value={formData.font_family || "default"} onValueChange={(v) => setFormData({ ...formData, font_family: v === "default" ? "" : v })}>
                        <SelectTrigger><SelectValue placeholder="Padrão do Sistema" /></SelectTrigger>
                        <SelectContent>
                          {FONT_OPTIONS.map(f => (
                            <SelectItem key={f.value} value={f.value || "default"} style={{ fontFamily: f.value || "inherit" }}>{f.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    {formData.font_family && (
                      <div className="p-4 border rounded-lg space-y-2" style={{ fontFamily: formData.font_family }}>
                        <p className="text-lg font-bold">Título de Exemplo</p>
                        <p className="text-sm">Olá! Este é um exemplo de texto com a fonte e as cores escolhidas para a sua marca.</p>
                        <p className="text-xs text-muted-foreground">AaBbCcDdEeFfGg 0123456789 !@#$%</p>
                      </div>
                    )}
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader><CardTitle className="flex items-center gap-2"><Code className="h-4 w-4" />CSS Personalizado</CardTitle><CardDescription>CSS avançado para personalizações adicionais</CardDescription></CardHeader>
                  <CardContent>
                    <Textarea
                      value={formData.custom_css}
                      onChange={(e) => setFormData({ ...formData, custom_css: e.target.value })}
                      placeholder={`/* Exemplo */\n.sidebar { border-radius: 12px; }\n.card { box-shadow: 0 2px 8px rgba(0,0,0,0.1); }`}
                      className="font-mono text-xs min-h-[120px]"
                    />
                    <p className="text-[10px] text-muted-foreground mt-1">⚠ Use com cuidado — CSS inválido pode quebrar a interface</p>
                  </CardContent>
                </Card>
              </TabsContent>

              {/* Email Branding */}
              <TabsContent value="email" className="space-y-4">
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2"><Mail className="h-4 w-4" />E-mail Branding</CardTitle>
                    <CardDescription>Como seus e-mails transacionais aparecerão para os clientes</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="border rounded-lg overflow-hidden">
                      <div className="p-3 flex items-center gap-2" style={{ background: buildBrandGradient([formData.primary_color, formData.secondary_color, formData.accent_color]), color: getReadableForeground(formData.primary_color) }}>
                        {logoPreview ? (
                          <img src={logoPreview} alt="" className="h-6 w-6 object-contain rounded" />
                        ) : (
                          <div className="h-6 w-6 rounded flex items-center justify-center text-[10px] font-bold" style={{ backgroundColor: "rgba(255,255,255,0.2)" }}>{formData.name?.charAt(0) || "O"}</div>
                        )}
                        <span className="text-xs font-medium">{formData.name || "OmniFlow"}</span>
                      </div>
                      <div className="p-4 bg-card space-y-2">
                        <div className="text-sm font-semibold">Olá, Cliente! 👋</div>
                        <div className="text-xs text-muted-foreground">Você recebeu uma nova atualização no ticket #1234. Confira os detalhes clicando abaixo.</div>
                        <Button size="sm" className="text-xs" style={{ backgroundColor: formData.primary_color, color: getReadableForeground(formData.primary_color) }}>
                          <Mail className="h-3 w-3 mr-1" /> Ver Mensagem
                        </Button>
                      </div>
                      <div className="p-2 text-center border-t bg-muted/30">
                        <span className="text-[9px] text-muted-foreground">{formData.name || "OmniFlow"} — Todos os direitos reservados</span>
                      </div>
                    </div>
                    <Alert>
                      <Sparkles className="h-4 w-4" />
                      <AlertTitle>Preview automático</AlertTitle>
                      <AlertDescription className="text-xs">As cores do e-mail são derivadas automaticamente da sua paleta de marca. Altere as cores na aba "Cores" para ver as mudanças refletidas aqui.</AlertDescription>
                    </Alert>
                  </CardContent>
                </Card>
              </TabsContent>

              {/* Favicon */}
              <TabsContent value="favicon" className="space-y-4">
                <Card>
                  <CardHeader><CardTitle>Favicon</CardTitle><CardDescription>Ícone exibido na aba do navegador</CardDescription></CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex items-center gap-4">
                      {faviconPreview && <div className="w-16 h-16 border rounded-lg flex items-center justify-center bg-muted"><img src={faviconPreview} alt="Favicon" className="w-8 h-8 object-contain" /></div>}
                      <div>
                        <Label htmlFor="favicon-upload" className="cursor-pointer inline-flex items-center gap-2 px-4 py-2 border rounded-md hover:bg-muted"><Upload className="w-4 h-4" />Upload Favicon</Label>
                        <Input id="favicon-upload" type="file" accept="image/*" className="hidden" onChange={handleFaviconChange} />
                        <p className="text-xs text-muted-foreground mt-1">Recomendado: 32x32 ou 64x64 pixels</p>
                        {mode !== "super_admin" && <p className="text-xs text-amber-600 mt-1">Favicon customizado disponível apenas para White Label global.</p>}
                      </div>
                    </div>
                    {/* Favicon preview in tab */}
                    {faviconPreview && (
                      <div className="border rounded-lg p-3">
                        <p className="text-xs text-muted-foreground mb-2">Preview na aba:</p>
                        <div className="flex items-center gap-2 bg-muted rounded-t-lg px-3 py-1.5 max-w-[220px]">
                          <img src={faviconPreview} alt="" className="w-4 h-4 object-contain" />
                          <span className="text-xs truncate">{formData.name || "OmniFlow"}</span>
                          <span className="text-muted-foreground ml-auto text-xs">×</span>
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>

              {/* Domain */}
              <TabsContent value="domain" className="space-y-4">
                <Card>
                  <CardHeader><CardTitle>Domínio Personalizado</CardTitle><CardDescription>Configure seu domínio próprio</CardDescription></CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-2">
                      <Label>Seu Domínio</Label>
                      <Input value={formData.custom_domain} onChange={(e) => setFormData({ ...formData, custom_domain: e.target.value })} placeholder="seudominio.com.br" />
                    </div>
                    <Alert><AlertCircle className="h-4 w-4" /><AlertTitle>Configuração DNS</AlertTitle><AlertDescription>Após definir o domínio, configure um registro CNAME apontando para o servidor da plataforma. Certificados SSL são gerados automaticamente.</AlertDescription></Alert>
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>

            <div className="flex justify-end gap-3 mt-4">
              <Button variant="outline" onClick={() => navigate("/dashboard")}>Cancelar</Button>
              <Button onClick={handleSave} disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
                {saving ? "Salvando..." : "Salvar Alterações"}
              </Button>
            </div>
          </div>

          <div className="lg:col-span-1">
            <div className="sticky top-20">
              <BrandingPreview formData={formData} logoPreview={logoPreview} faviconPreview={faviconPreview} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
