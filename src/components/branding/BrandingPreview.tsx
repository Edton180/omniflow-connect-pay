import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { MessageCircle, User, Bell, Settings, Home, BarChart3, Mail, Lock, Eye } from "lucide-react";
import { useState } from "react";

interface BrandingPreviewProps {
  formData: {
    name: string;
    primary_color: string;
    secondary_color: string;
    login_bg_color?: string;
    login_welcome_text?: string;
    font_family?: string;
    custom_css?: string;
    accent_color?: string;
  };
  logoPreview: string;
  faviconPreview?: string;
}

export function BrandingPreview({ formData, logoPreview, faviconPreview }: BrandingPreviewProps) {
  const [previewTab, setPreviewTab] = useState("dashboard");
  const fontStyle = formData.font_family ? { fontFamily: formData.font_family } : {};

  return (
    <Card className="h-full">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm flex items-center gap-1"><Eye className="h-4 w-4" /> Preview</CardTitle>
          {faviconPreview && (
            <div className="flex items-center gap-1 text-xs text-muted-foreground">
              <img src={faviconPreview} alt="Favicon" className="w-4 h-4 object-contain" />
              Favicon
            </div>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-3 p-3" style={fontStyle}>
        <Tabs value={previewTab} onValueChange={setPreviewTab}>
          <TabsList className="w-full grid grid-cols-3 h-7">
            <TabsTrigger value="dashboard" className="text-xs h-6">Dashboard</TabsTrigger>
            <TabsTrigger value="login" className="text-xs h-6">Login</TabsTrigger>
            <TabsTrigger value="email" className="text-xs h-6">E-mail</TabsTrigger>
          </TabsList>

          <TabsContent value="dashboard" className="space-y-3 mt-3">
            {/* Header Preview */}
            <div 
              className="p-2.5 rounded-lg flex items-center justify-between shadow-sm"
              style={{ backgroundColor: formData.primary_color }}
            >
              <div className="flex items-center gap-2">
                {logoPreview ? (
                  <img src={logoPreview} alt="Logo" className="h-7 w-7 object-contain rounded" />
                ) : (
                  <div className="h-7 w-7 bg-white/20 rounded flex items-center justify-center">
                    <span className="text-white text-xs font-bold">{formData.name?.charAt(0) || "O"}</span>
                  </div>
                )}
                <span className="text-white font-semibold text-xs">{formData.name || "OmniFlow"}</span>
              </div>
              <div className="flex items-center gap-1">
                <div className="w-5 h-5 rounded-full bg-white/20 flex items-center justify-center"><Bell className="h-3 w-3 text-white" /></div>
                <div className="w-5 h-5 rounded-full bg-white/30 flex items-center justify-center"><User className="h-3 w-3 text-white" /></div>
              </div>
            </div>

            {/* Mini Dashboard */}
            <div className="border rounded-lg overflow-hidden">
              <div className="flex">
                {/* Sidebar */}
                <div className="w-[72px] bg-muted/40 border-r p-1.5 space-y-0.5">
                  {[
                    { icon: Home, label: "Home", active: true },
                    { icon: MessageCircle, label: "Chat" },
                    { icon: User, label: "Contatos" },
                    { icon: BarChart3, label: "Relatórios" },
                    { icon: Settings, label: "Config" },
                  ].map((item, i) => (
                    <div 
                      key={i}
                      className="flex flex-col items-center gap-0.5 p-1 rounded text-center"
                      style={item.active ? { backgroundColor: formData.primary_color, color: "white" } : {}}
                    >
                      <item.icon className="h-3 w-3" />
                      <span className="text-[9px] leading-none">{item.label}</span>
                    </div>
                  ))}
                </div>

                {/* Content */}
                <div className="flex-1 p-2 space-y-2">
                  <div className="grid grid-cols-2 gap-1.5">
                    <div className="p-1.5 border rounded text-center">
                      <div className="text-xs font-bold" style={{ color: formData.primary_color }}>128</div>
                      <div className="text-[9px] text-muted-foreground">Tickets</div>
                    </div>
                    <div className="p-1.5 border rounded text-center">
                      <div className="text-xs font-bold" style={{ color: formData.secondary_color }}>4.8★</div>
                      <div className="text-[9px] text-muted-foreground">CSAT</div>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: "72%", backgroundColor: formData.primary_color }} />
                    </div>
                    <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: "45%", backgroundColor: formData.secondary_color }} />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Buttons & Badges */}
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" className="h-6 text-xs text-white" style={{ backgroundColor: formData.primary_color }}>Primário</Button>
              <Button size="sm" variant="outline" className="h-6 text-xs" style={{ borderColor: formData.secondary_color, color: formData.secondary_color }}>Secundário</Button>
              <Badge className="text-[10px] text-white" style={{ backgroundColor: formData.primary_color }}>Ativo</Badge>
              <Badge className="text-[10px] text-white" style={{ backgroundColor: formData.accent_color || formData.secondary_color }}>Novo</Badge>
            </div>

            {/* Gradient */}
            <div 
              className="h-10 rounded-lg flex items-center justify-center text-white text-xs font-medium shadow-sm"
              style={{ background: `linear-gradient(135deg, ${formData.primary_color}, ${formData.secondary_color})` }}
            >
              Gradiente da Marca
            </div>
          </TabsContent>

          <TabsContent value="login" className="mt-3">
            <div 
              className="rounded-lg p-4 space-y-3"
              style={{ backgroundColor: formData.login_bg_color || "#f8f9fa", minHeight: 200 }}
            >
              <div className="text-center space-y-2">
                {logoPreview ? (
                  <img src={logoPreview} alt="Logo" className="h-10 w-10 mx-auto object-contain rounded" />
                ) : (
                  <div className="h-10 w-10 mx-auto rounded-lg flex items-center justify-center text-white font-bold" style={{ backgroundColor: formData.primary_color }}>
                    {formData.name?.charAt(0) || "O"}
                  </div>
                )}
                <div className="text-sm font-semibold" style={fontStyle}>{formData.name || "OmniFlow"}</div>
                <div className="text-[10px] text-muted-foreground">{formData.login_welcome_text || "Bem-vindo! Faça login para continuar."}</div>
              </div>
              <div className="space-y-1.5 max-w-[180px] mx-auto">
                <Input placeholder="E-mail" className="h-7 text-xs" />
                <Input placeholder="Senha" type="password" className="h-7 text-xs" />
                <Button className="w-full h-7 text-xs text-white" style={{ backgroundColor: formData.primary_color }}>
                  <Lock className="h-3 w-3 mr-1" /> Entrar
                </Button>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="email" className="mt-3">
            <div className="border rounded-lg overflow-hidden">
              {/* Email header */}
              <div className="p-3 flex items-center gap-2" style={{ backgroundColor: formData.primary_color }}>
                {logoPreview ? (
                  <img src={logoPreview} alt="" className="h-6 w-6 object-contain rounded" />
                ) : (
                  <div className="h-6 w-6 bg-white/20 rounded flex items-center justify-center">
                    <span className="text-white text-[10px] font-bold">{formData.name?.charAt(0) || "O"}</span>
                  </div>
                )}
                <span className="text-white text-xs font-medium">{formData.name || "OmniFlow"}</span>
              </div>
              {/* Email body */}
              <div className="p-3 bg-white dark:bg-card space-y-2">
                <div className="text-xs font-semibold">Olá, João! 👋</div>
                <div className="text-[10px] text-muted-foreground leading-relaxed">
                  Você recebeu uma nova mensagem no seu ticket #1234. Clique no botão abaixo para visualizar.
                </div>
                <Button size="sm" className="h-6 text-[10px] text-white" style={{ backgroundColor: formData.primary_color }}>
                  <Mail className="h-3 w-3 mr-1" /> Ver Mensagem
                </Button>
              </div>
              {/* Email footer */}
              <div className="p-2 text-center border-t" style={{ backgroundColor: formData.primary_color + "10" }}>
                <span className="text-[9px] text-muted-foreground">{formData.name || "OmniFlow"} — Todos os direitos reservados</span>
              </div>
            </div>
          </TabsContent>
        </Tabs>

        {/* Font preview */}
        {formData.font_family && (
          <div className="border-t pt-2 space-y-1">
            <div className="text-[10px] text-muted-foreground">Fonte: {formData.font_family}</div>
            <div className="text-xs" style={fontStyle}>AaBbCcDd 0123456789</div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
