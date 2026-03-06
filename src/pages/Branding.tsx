import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ArrowLeft, Zap, LogOut, Upload, Palette, Globe, Image, Download, Loader2, AlertCircle } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BrandingPreview } from "@/components/branding/BrandingPreview";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

type Mode = "tenant" | "super_admin";

export default function Branding() {
  const { signOut, session, isSuperAdmin } = useAuth();
  const navigate = useNavigate();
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
    primary_color: "#8B5CF6",
    secondary_color: "#3B82F6",
    custom_domain: "",
    favicon_url: "",
  });

  useEffect(() => {
    if (!session?.user) {
      setLoading(false);
      return;
    }

    if (isSuperAdmin) {
      setMode("super_admin");
      loadGlobalBranding();
      return;
    }

    setMode("tenant");
    loadTenantData();
  }, [session, isSuperAdmin]);

  const loadGlobalBranding = async () => {
    try {
      const { data, error } = await supabase
        .from("landing_page_settings")
        .select("id, hero_title, logo_url, favicon_url, primary_color, secondary_color")
        .maybeSingle();

      if (error) throw error;

      setLandingSettingsId(data?.id || null);
      setFormData({
        name: data?.hero_title || "OmniFlow",
        primary_color: data?.primary_color || "#8B5CF6",
        secondary_color: data?.secondary_color || "#3B82F6",
        custom_domain: "",
        favicon_url: data?.favicon_url || "",
      });
      setLogoPreview(data?.logo_url || "");
      setFaviconPreview(data?.favicon_url || "");
    } catch (error: any) {
      toast({ title: "Erro ao carregar dados", description: error.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const loadTenantData = async () => {
    try {
      const { data: userRole } = await supabase
        .from("user_roles")
        .select("tenant_id")
        .eq("user_id", session?.user?.id)
        .not("tenant_id", "is", null)
        .maybeSingle();

      if (!userRole?.tenant_id) {
        setNoTenant(true);
        return;
      }

      const { data: tenantData, error } = await supabase
        .from("tenants")
        .select("*")
        .eq("id", userRole.tenant_id)
        .single();

      if (error) throw error;

      setTenant(tenantData);
      setFormData({
        name: tenantData.name || "",
        primary_color: tenantData.primary_color || "#8B5CF6",
        secondary_color: tenantData.secondary_color || "#3B82F6",
        custom_domain: tenantData.custom_domain || "",
        favicon_url: "",
      });
      setLogoPreview(tenantData.logo_url || "");
    } catch (error: any) {
      toast({ title: "Erro ao carregar dados", description: error.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const readPreview = (file: File, setter: (value: string) => void) => {
    const reader = new FileReader();
    reader.onloadend = () => setter(reader.result as string);
    reader.readAsDataURL(file);
  };

  const handleLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoFile(file);
    readPreview(file, setLogoPreview);
  };

  const handleFaviconChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFaviconFile(file);
    readPreview(file, setFaviconPreview);
  };

  const uploadAsset = async (file: File, targetPath: string) => {
    const { error } = await supabase.storage.from("tenant-logos").upload(targetPath, file, { upsert: true });
    if (error) throw error;
    const { data } = supabase.storage.from("tenant-logos").getPublicUrl(targetPath);
    return `${data.publicUrl}?v=${Date.now()}`;
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      if (mode === "super_admin") {
        const logoUrl = logoFile
          ? await uploadAsset(logoFile, `global/logo.${logoFile.name.split(".").pop() || "png"}`)
          : logoPreview || null;

        const faviconUrl = faviconFile
          ? await uploadAsset(faviconFile, `global/favicon.${faviconFile.name.split(".").pop() || "png"}`)
          : faviconPreview || formData.favicon_url || null;

        const payload = {
          hero_title: formData.name,
          primary_color: formData.primary_color,
          secondary_color: formData.secondary_color,
          logo_url: logoUrl,
          favicon_url: faviconUrl,
          updated_at: new Date().toISOString(),
        };

        if (landingSettingsId) {
          const { error } = await supabase.from("landing_page_settings").update(payload).eq("id", landingSettingsId);
          if (error) throw error;
        } else {
          const { error } = await supabase.from("landing_page_settings").insert(payload);
          if (error) throw error;
        }

        toast({ title: "Sucesso", description: "White label global atualizado com sucesso!" });
        await loadGlobalBranding();
        return;
      }

      if (!tenant) return;

      const logoUrl = logoFile
        ? await uploadAsset(logoFile, `${tenant.id}/logo.${logoFile.name.split(".").pop() || "png"}`)
        : tenant.logo_url;

      const { error } = await supabase
        .from("tenants")
        .update({
          name: formData.name,
          logo_url: logoUrl,
          primary_color: formData.primary_color,
          secondary_color: formData.secondary_color,
          custom_domain: formData.custom_domain,
        })
        .eq("id", tenant.id);

      if (error) throw error;

      toast({ title: "Sucesso", description: "Configurações salvas com sucesso!" });
      await loadTenantData();
    } catch (error: any) {
      toast({ title: "Erro ao salvar", description: error.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    navigate("/");
  };

  const exportConfig = () => {
    const config = JSON.stringify(formData, null, 2);
    const blob = new Blob([config], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "branding-config.json";
    a.click();
    toast({ title: "Exportado", description: "Configuração exportada com sucesso" });
  };

  const importConfig = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const imported = JSON.parse(ev.target?.result as string);
        setFormData(prev => ({ ...prev, ...imported }));
        toast({ title: "Importado", description: "Configuração carregada com sucesso" });
      } catch {
        toast({ title: "Erro", description: "Arquivo JSON inválido", variant: "destructive" });
      }
    };
    reader.readAsText(file);
  };

  if (noTenant) {
    return (
      <div className="min-h-screen bg-background">
        <header className="border-b bg-card sticky top-0 z-50">
          <div className="container mx-auto px-4 py-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Button variant="ghost" size="icon" onClick={() => navigate("/dashboard")}><ArrowLeft className="h-5 w-5" /></Button>
              <h1 className="text-xl font-bold">Marca Branca</h1>
            </div>
          </div>
        </header>
        <div className="container mx-auto px-4 py-8">
          <Alert>
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Empresa não identificada</AlertTitle>
            <AlertDescription>Você não possui tenant associado. Solicite ao administrador do sistema.</AlertDescription>
          </Alert>
        </div>
      </div>
    );
  }

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center bg-background"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card sticky top-0 z-50">
        <div className="container mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" onClick={() => navigate("/dashboard")}><ArrowLeft className="h-5 w-5" /></Button>
            <div className="h-10 w-10 rounded-lg bg-gradient-to-br from-primary to-primary/80 flex items-center justify-center text-white"><Zap className="w-6 h-6" /></div>
            <div>
              <h1 className="text-xl font-bold">Marca Branca</h1>
              <p className="text-xs text-muted-foreground">{mode === "super_admin" ? "White label global" : "Personalize sua plataforma"}</p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={exportConfig}><Download className="h-4 w-4 mr-1" />Exportar</Button>
            <div>
              <Label htmlFor="import-config" className="cursor-pointer inline-flex items-center gap-1 px-3 py-1.5 border rounded-md text-sm hover:bg-muted"><Upload className="h-4 w-4" />Importar</Label>
              <Input id="import-config" type="file" accept=".json" className="hidden" onChange={importConfig} />
            </div>
            <Button variant="outline" size="icon" onClick={handleSignOut}><LogOut className="h-4 w-4" /></Button>
          </div>
        </div>
      </header>

      <div className="container mx-auto px-4 py-8">
        <div className="grid lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2">
            <Tabs defaultValue="branding" className="space-y-6">
              <TabsList className="grid w-full grid-cols-4">
                <TabsTrigger value="branding"><Palette className="w-4 h-4 mr-2" />Marca</TabsTrigger>
                <TabsTrigger value="colors"><Palette className="w-4 h-4 mr-2" />Cores</TabsTrigger>
                <TabsTrigger value="favicon"><Image className="w-4 h-4 mr-2" />Favicon</TabsTrigger>
                <TabsTrigger value="domain"><Globe className="w-4 h-4 mr-2" />Domínio</TabsTrigger>
              </TabsList>

              <TabsContent value="branding" className="space-y-6">
                <Card><CardHeader><CardTitle>Informações da Marca</CardTitle><CardDescription>Nome e logo da sua plataforma</CardDescription></CardHeader><CardContent className="space-y-6">
                  <div className="space-y-2"><Label htmlFor="name">Nome da Plataforma</Label><Input id="name" value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} placeholder="Nome da sua empresa" /></div>
                  <div className="space-y-2"><Label>Logo</Label><div className="flex items-center gap-4">{logoPreview && <div className="w-24 h-24 border rounded-lg overflow-hidden bg-muted flex items-center justify-center"><img src={logoPreview} alt="Logo" className="max-w-full max-h-full object-contain" /></div>}<div><Label htmlFor="logo-upload" className="cursor-pointer inline-flex items-center gap-2 px-4 py-2 border rounded-md hover:bg-muted"><Upload className="w-4 h-4" />{logoFile ? "Trocar Logo" : "Upload"}</Label><Input id="logo-upload" type="file" accept="image/*" className="hidden" onChange={handleLogoChange} /><p className="text-xs text-muted-foreground mt-1">PNG, JPG ou SVG</p></div></div></div>
                </CardContent></Card>
              </TabsContent>

              <TabsContent value="colors" className="space-y-6"><Card><CardHeader><CardTitle>Paleta de Cores</CardTitle><CardDescription>Defina as cores da sua marca</CardDescription></CardHeader><CardContent className="space-y-6"><div className="grid md:grid-cols-2 gap-6"><div className="space-y-2"><Label>Cor Primária</Label><div className="flex gap-2"><Input type="color" value={formData.primary_color} onChange={(e) => setFormData({ ...formData, primary_color: e.target.value })} className="w-16 h-10" /><Input value={formData.primary_color} onChange={(e) => setFormData({ ...formData, primary_color: e.target.value })} /></div></div><div className="space-y-2"><Label>Cor Secundária</Label><div className="flex gap-2"><Input type="color" value={formData.secondary_color} onChange={(e) => setFormData({ ...formData, secondary_color: e.target.value })} className="w-16 h-10" /><Input value={formData.secondary_color} onChange={(e) => setFormData({ ...formData, secondary_color: e.target.value })} /></div></div></div></CardContent></Card></TabsContent>

              <TabsContent value="favicon" className="space-y-6">
                <Card>
                  <CardHeader><CardTitle>Favicon</CardTitle><CardDescription>Ícone do navegador</CardDescription></CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex items-center gap-4">
                      {faviconPreview && <div className="w-16 h-16 border rounded-lg flex items-center justify-center bg-muted"><img src={faviconPreview} alt="Favicon" className="w-8 h-8 object-contain" /></div>}
                      <div>
                        <Label htmlFor="favicon-upload" className="cursor-pointer inline-flex items-center gap-2 px-4 py-2 border rounded-md hover:bg-muted"><Upload className="w-4 h-4" />Upload Favicon</Label>
                        <Input id="favicon-upload" type="file" accept="image/*" className="hidden" onChange={handleFaviconChange} />
                        <p className="text-xs text-muted-foreground mt-1">Recomendado: 32x32 ou 64x64 pixels</p>
                        {mode !== "super_admin" && <p className="text-xs text-amber-600 mt-1">Favicon customizado está disponível para white label global (Super Admin).</p>}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="domain" className="space-y-6"><Card><CardHeader><CardTitle>Domínio Personalizado</CardTitle><CardDescription>Configure seu domínio próprio</CardDescription></CardHeader><CardContent className="space-y-4"><div className="space-y-2"><Label>Seu Domínio</Label><Input value={formData.custom_domain} onChange={(e) => setFormData({ ...formData, custom_domain: e.target.value })} placeholder="seudominio.com.br" disabled={mode === "super_admin"} /></div></CardContent></Card></TabsContent>
            </Tabs>

            <div className="flex justify-end gap-4 mt-6"><Button variant="outline" onClick={() => navigate("/dashboard")}>Cancelar</Button><Button onClick={handleSave} disabled={saving}>{saving ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}{saving ? "Salvando..." : "Salvar"}</Button></div>
          </div>

          <div className="lg:col-span-1"><div className="sticky top-24"><BrandingPreview formData={formData} logoPreview={logoPreview} /></div></div>
        </div>
      </div>
    </div>
  );
}
