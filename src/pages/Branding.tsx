import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ArrowLeft, Zap, LogOut, Upload, Palette, Globe, Image, Download, Loader2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BrandingPreview } from "@/components/branding/BrandingPreview";

export default function Branding() {
  const { signOut, session } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [tenant, setTenant] = useState<any>(null);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string>("");
  const [faviconFile, setFaviconFile] = useState<File | null>(null);
  const [faviconPreview, setFaviconPreview] = useState<string>("");
  const [formData, setFormData] = useState({
    name: "",
    primary_color: "#8B5CF6",
    secondary_color: "#3B82F6",
    custom_domain: "",
  });

  useEffect(() => {
    if (session?.user) {
      loadTenantData();
    } else {
      setLoading(false);
    }
  }, [session]);

  const loadTenantData = async () => {
    try {
      const { data: isSuperAdmin } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", session?.user?.id)
        .eq("role", "super_admin")
        .maybeSingle();

      if (isSuperAdmin) {
        toast({
          title: "Super Admin",
          description: "Redirecionando para editor da landing page",
        });
        navigate("/landing-page-editor");
        return;
      }

      const { data: userRole } = await supabase
        .from("user_roles")
        .select("tenant_id")
        .eq("user_id", session?.user?.id)
        .maybeSingle();

      if (!userRole?.tenant_id) {
        setLoading(false);
        toast({
          title: "Aviso",
          description: "Você precisa estar associado a uma empresa",
          variant: "destructive",
        });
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
      });
      setLogoPreview(tenantData.logo_url || "");
    } catch (error: any) {
      console.error("Error loading tenant:", error);
      toast({
        title: "Erro ao carregar dados",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setLogoFile(file);
      const reader = new FileReader();
      reader.onloadend = () => setLogoPreview(reader.result as string);
      reader.readAsDataURL(file);
    }
  };

  const handleFaviconChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setFaviconFile(file);
      const reader = new FileReader();
      reader.onloadend = () => setFaviconPreview(reader.result as string);
      reader.readAsDataURL(file);
    }
  };

  const uploadLogo = async () => {
    if (!logoFile || !tenant) return null;
    const fileExt = logoFile.name.split(".").pop();
    const fileName = `${tenant.id}/logo.${fileExt}`;

    const { error } = await supabase.storage
      .from("tenant-logos")
      .upload(fileName, logoFile, { upsert: true });

    if (error) throw error;

    const { data } = supabase.storage.from("tenant-logos").getPublicUrl(fileName);
    return data.publicUrl;
  };

  const handleSave = async () => {
    if (!tenant) return;
    setSaving(true);
    try {
      let logoUrl = tenant.logo_url;
      if (logoFile) {
        logoUrl = await uploadLogo();
      }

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

      toast({
        title: "Sucesso",
        description: "Configurações salvas com sucesso!",
      });
      loadTenantData();
    } catch (error: any) {
      toast({
        title: "Erro ao salvar",
        description: error.message,
        variant: "destructive",
      });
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

  // Exibir mensagem para usuários sem tenant
  if (noTenant) {
    return (
      <div className="min-h-screen bg-background">
        <header className="border-b bg-card sticky top-0 z-50">
          <div className="container mx-auto px-4 py-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Button variant="ghost" size="icon" onClick={() => navigate("/dashboard")}>
                <ArrowLeft className="h-5 w-5" />
              </Button>
              <div>
                <h1 className="text-xl font-bold">Marca Branca</h1>
                <p className="text-xs text-muted-foreground">Personalize sua plataforma</p>
              </div>
            </div>
          </div>
        </header>
        <div className="container mx-auto px-4 py-8">
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Acesso Restrito</AlertTitle>
            <AlertDescription>
              Você precisa estar associado a uma empresa para acessar a configuração de marca branca.
              Entre em contato com o administrador do sistema.
            </AlertDescription>
          </Alert>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card sticky top-0 z-50">
        <div className="container mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" onClick={() => navigate("/dashboard")}>
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div className="h-10 w-10 rounded-lg bg-gradient-to-br from-primary to-primary/80 flex items-center justify-center text-white">
              <Zap className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold">Marca Branca</h1>
              <p className="text-xs text-muted-foreground">Personalize sua plataforma</p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={exportConfig}>
              <Download className="h-4 w-4 mr-1" />
              Exportar
            </Button>
            <Button variant="outline" size="icon" onClick={handleSignOut}>
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </header>

      <div className="container mx-auto px-4 py-8">
        <div className="grid lg:grid-cols-3 gap-8">
          {/* Editor */}
          <div className="lg:col-span-2">
            <Tabs defaultValue="branding" className="space-y-6">
              <TabsList className="grid w-full grid-cols-4">
                <TabsTrigger value="branding">
                  <Palette className="w-4 h-4 mr-2" />
                  Marca
                </TabsTrigger>
                <TabsTrigger value="colors">
                  <Palette className="w-4 h-4 mr-2" />
                  Cores
                </TabsTrigger>
                <TabsTrigger value="favicon">
                  <Image className="w-4 h-4 mr-2" />
                  Favicon
                </TabsTrigger>
                <TabsTrigger value="domain">
                  <Globe className="w-4 h-4 mr-2" />
                  Domínio
                </TabsTrigger>
              </TabsList>

              <TabsContent value="branding" className="space-y-6">
                <Card>
                  <CardHeader>
                    <CardTitle>Informações da Marca</CardTitle>
                    <CardDescription>Nome e logo da sua plataforma</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    <div className="space-y-2">
                      <Label htmlFor="name">Nome da Plataforma</Label>
                      <Input
                        id="name"
                        value={formData.name}
                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                        placeholder="Nome da sua empresa"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label>Logo</Label>
                      <div className="flex items-center gap-4">
                        {logoPreview && (
                          <div className="w-24 h-24 border rounded-lg overflow-hidden bg-muted flex items-center justify-center">
                            <img src={logoPreview} alt="Logo" className="max-w-full max-h-full object-contain" />
                          </div>
                        )}
                        <div>
                          <Label htmlFor="logo-upload" className="cursor-pointer inline-flex items-center gap-2 px-4 py-2 border rounded-md hover:bg-muted">
                            <Upload className="w-4 h-4" />
                            {logoFile ? "Trocar Logo" : "Upload"}
                          </Label>
                          <Input id="logo-upload" type="file" accept="image/*" className="hidden" onChange={handleLogoChange} />
                          <p className="text-xs text-muted-foreground mt-1">PNG, JPG ou SVG</p>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="colors" className="space-y-6">
                <Card>
                  <CardHeader>
                    <CardTitle>Paleta de Cores</CardTitle>
                    <CardDescription>Defina as cores da sua marca</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    <div className="grid md:grid-cols-2 gap-6">
                      <div className="space-y-2">
                        <Label>Cor Primária</Label>
                        <div className="flex gap-2">
                          <Input
                            type="color"
                            value={formData.primary_color}
                            onChange={(e) => setFormData({ ...formData, primary_color: e.target.value })}
                            className="w-16 h-10"
                          />
                          <Input
                            value={formData.primary_color}
                            onChange={(e) => setFormData({ ...formData, primary_color: e.target.value })}
                          />
                        </div>
                        <div className="h-16 rounded-lg" style={{ backgroundColor: formData.primary_color }} />
                      </div>
                      <div className="space-y-2">
                        <Label>Cor Secundária</Label>
                        <div className="flex gap-2">
                          <Input
                            type="color"
                            value={formData.secondary_color}
                            onChange={(e) => setFormData({ ...formData, secondary_color: e.target.value })}
                            className="w-16 h-10"
                          />
                          <Input
                            value={formData.secondary_color}
                            onChange={(e) => setFormData({ ...formData, secondary_color: e.target.value })}
                          />
                        </div>
                        <div className="h-16 rounded-lg" style={{ backgroundColor: formData.secondary_color }} />
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="favicon" className="space-y-6">
                <Card>
                  <CardHeader>
                    <CardTitle>Favicon</CardTitle>
                    <CardDescription>Ícone do navegador</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex items-center gap-4">
                      {faviconPreview && (
                        <div className="w-16 h-16 border rounded-lg flex items-center justify-center bg-muted">
                          <img src={faviconPreview} alt="Favicon" className="w-8 h-8 object-contain" />
                        </div>
                      )}
                      <div>
                        <Label htmlFor="favicon-upload" className="cursor-pointer inline-flex items-center gap-2 px-4 py-2 border rounded-md hover:bg-muted">
                          <Upload className="w-4 h-4" />
                          Upload Favicon
                        </Label>
                        <Input id="favicon-upload" type="file" accept="image/*" className="hidden" onChange={handleFaviconChange} />
                        <p className="text-xs text-muted-foreground mt-1">Recomendado: 32x32 ou 64x64 pixels</p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="domain" className="space-y-6">
                <Card>
                  <CardHeader>
                    <CardTitle>Domínio Personalizado</CardTitle>
                    <CardDescription>Configure seu domínio próprio</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-2">
                      <Label>Seu Domínio</Label>
                      <Input
                        value={formData.custom_domain}
                        onChange={(e) => setFormData({ ...formData, custom_domain: e.target.value })}
                        placeholder="seudominio.com.br"
                      />
                    </div>
                    <div className="p-4 bg-muted rounded-lg">
                      <h4 className="font-semibold flex items-center gap-2 mb-2">
                        <Globe className="w-4 h-4" />
                        Como configurar
                      </h4>
                      <ol className="text-sm text-muted-foreground space-y-1 list-decimal list-inside">
                        <li>Acesse o painel do seu provedor de domínio</li>
                        <li>Adicione um registro CNAME apontando para nosso servidor</li>
                        <li>Aguarde a propagação DNS (até 48h)</li>
                      </ol>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>

            <div className="flex justify-end gap-4 mt-6">
              <Button variant="outline" onClick={() => navigate("/dashboard")}>Cancelar</Button>
              <Button onClick={handleSave} disabled={saving}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
                {saving ? "Salvando..." : "Salvar"}
              </Button>
            </div>
          </div>

          {/* Preview */}
          <div className="lg:col-span-1">
            <div className="sticky top-24">
              <BrandingPreview formData={formData} logoPreview={logoPreview} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
