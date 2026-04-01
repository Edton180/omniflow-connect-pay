import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { MessageCircle, User, Bell, Settings, Home, BarChart3, Mail, Lock, Eye, Globe, Sparkles, MonitorSmartphone } from "lucide-react";
import { useState } from "react";
import { buildBrandGradient, getReadableForeground, hexToHsla } from "@/lib/color-utils";

interface BrandingPreviewProps {
  formData: {
    name: string;
    slogan?: string;
    primary_color: string;
    secondary_color: string;
    login_bg_color?: string;
    login_welcome_text?: string;
    font_family?: string;
    custom_css?: string;
    accent_color?: string;
    custom_domain?: string;
  };
  logoPreview: string;
  faviconPreview?: string;
}

export function BrandingPreview({ formData, logoPreview, faviconPreview }: BrandingPreviewProps) {
  const [previewTab, setPreviewTab] = useState("workspace");
  const fontStyle = formData.font_family ? { fontFamily: formData.font_family } : {};
  const accent = formData.accent_color || formData.secondary_color;
  const gradient = buildBrandGradient([formData.primary_color, formData.secondary_color, accent]);
  const primaryForeground = getReadableForeground(formData.primary_color);
  const accentForeground = getReadableForeground(accent);

  return (
    <Card className="h-full overflow-hidden border-primary/10 shadow-md">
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
          <TabsList className="w-full grid grid-cols-4 h-7">
            <TabsTrigger value="workspace" className="text-xs h-6">Workspace</TabsTrigger>
            <TabsTrigger value="login" className="text-xs h-6">Login</TabsTrigger>
            <TabsTrigger value="landing" className="text-xs h-6">Landing</TabsTrigger>
            <TabsTrigger value="email" className="text-xs h-6">E-mail</TabsTrigger>
          </TabsList>

          <TabsContent value="workspace" className="space-y-3 mt-3">
            <div className="rounded-2xl border overflow-hidden panel-brand">
              <div className="p-3" style={{ background: gradient, color: primaryForeground }}>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    {logoPreview ? (
                      <img src={logoPreview} alt="Logo" className="h-8 w-8 object-contain rounded-md bg-background/20 p-1" />
                    ) : (
                      <div className="h-8 w-8 rounded-md flex items-center justify-center bg-background/20 text-xs font-bold">
                        {formData.name?.charAt(0) || "O"}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate">{formData.name || "OmniFlow"}</p>
                      <p className="text-[10px] opacity-80 truncate">{formData.slogan || "Operação com identidade própria"}</p>
                    </div>
                  </div>
                  <Badge variant="secondary" className="border-0 bg-background/20 text-current">
                    White Label
                  </Badge>
                </div>
              </div>

              <div className="flex">
                <div className="w-[84px] border-r bg-muted/20 p-2 space-y-1.5">
                  {[
                    { icon: Home, label: "Home", active: true },
                    { icon: MessageCircle, label: "Chat" },
                    { icon: User, label: "Contatos" },
                    { icon: BarChart3, label: "Relatórios" },
                    { icon: Settings, label: "Config" },
                  ].map((item, i) => (
                    <div
                      key={i}
                      className="flex flex-col items-center gap-0.5 p-1.5 rounded-lg text-center"
                      style={item.active ? { background: gradient, color: primaryForeground } : {}}
                    >
                      <item.icon className="h-3 w-3" />
                      <span className="text-[9px] leading-none">{item.label}</span>
                    </div>
                  ))}
                </div>

                <div className="flex-1 p-3 space-y-2.5 bg-card/70">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-xl border bg-background/80 p-2 text-center">
                      <div className="text-xs font-bold" style={{ color: `hsl(${formData.primary_color ? formData.primary_color : ''})` }}>128</div>
                      <div className="text-[9px] text-muted-foreground">Tickets</div>
                    </div>
                    <div className="rounded-xl border bg-background/80 p-2 text-center">
                      <div className="text-xs font-bold" style={{ color: formData.secondary_color }}>4.8★</div>
                      <div className="text-[9px] text-muted-foreground">CSAT</div>
                    </div>
                  </div>
                  <div className="rounded-xl border bg-background/80 p-2.5 space-y-2">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="font-medium">Performance da marca</span>
                      <Badge className="text-[9px]" style={{ backgroundColor: accent, color: accentForeground }}>Destaque</Badge>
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
            </div>

            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" className="h-6 text-xs" style={{ backgroundColor: formData.primary_color, color: primaryForeground }}>Primário</Button>
              <Button size="sm" variant="outline" className="h-6 text-xs" style={{ borderColor: formData.secondary_color, color: formData.secondary_color }}>Secundário</Button>
              <Badge className="text-[10px]" style={{ backgroundColor: formData.primary_color, color: primaryForeground }}>Ativo</Badge>
              <Badge className="text-[10px]" style={{ backgroundColor: accent, color: accentForeground }}>Premium</Badge>
              {formData.custom_domain && <Badge variant="outline" className="text-[10px]"><Globe className="mr-1 h-3 w-3" />{formData.custom_domain}</Badge>}
            </div>

            <div className="h-10 rounded-xl flex items-center justify-center text-xs font-medium shadow-sm" style={{ background: gradient, color: primaryForeground }}>
              Gradiente institucional
            </div>
          </TabsContent>

          <TabsContent value="login" className="mt-3">
            <div
              className="rounded-lg p-4 space-y-3"
              style={{
                background: `linear-gradient(145deg, ${formData.login_bg_color || "#f8f9fa"}, ${hexToHsla(formData.primary_color, 0.08)})`,
                minHeight: 200,
              }}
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
                <div className="flex items-center justify-center gap-1.5 pt-1">
                  <Badge variant="outline" className="text-[9px]">Acesso seguro</Badge>
                  <Badge className="text-[9px]" style={{ backgroundColor: accent, color: accentForeground }}>Experiência branded</Badge>
                </div>
              </div>
              <div className="space-y-1.5 max-w-[180px] mx-auto">
                <Input placeholder="E-mail" className="h-7 text-xs" />
                <Input placeholder="Senha" type="password" className="h-7 text-xs" />
                <Button className="w-full h-7 text-xs" style={{ backgroundColor: formData.primary_color, color: primaryForeground }}>
                  <Lock className="h-3 w-3 mr-1" /> Entrar
                </Button>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="landing" className="mt-3">
            <div className="rounded-2xl overflow-hidden border panel-brand">
              <div className="p-4 space-y-4 surface-mesh hero-grid">
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="outline" className="text-[9px]"><Sparkles className="mr-1 h-3 w-3" />Brand Experience</Badge>
                  <Badge className="text-[9px]" style={{ backgroundColor: accent, color: accentForeground }}>Conversão</Badge>
                </div>
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold leading-tight text-balance">{formData.name || "OmniFlow"}</h3>
                  <p className="text-[10px] text-muted-foreground leading-relaxed">{formData.slogan || "Uma experiência de marca consistente do login até o atendimento."}</p>
                </div>
                <div className="rounded-2xl overflow-hidden" style={{ background: gradient }}>
                  <div className="grid grid-cols-[1.05fr_0.95fr] gap-3 p-3" style={{ color: primaryForeground }}>
                    <div className="space-y-2">
                      <div className="text-[10px] opacity-80">Landing hero</div>
                      <div className="text-xs font-semibold text-balance">Mensagem clara, CTA forte e imagem dominante.</div>
                      <Button size="sm" className="h-6 text-[10px] bg-background/15 hover:bg-background/20 border-0" style={{ color: primaryForeground }}>
                        Começar agora
                      </Button>
                    </div>
                    <div className="rounded-xl border border-background/20 bg-background/10 flex items-center justify-center min-h-24">
                      {logoPreview ? (
                        <img src={logoPreview} alt="Logo" className="h-10 w-10 object-contain" />
                      ) : (
                        <MonitorSmartphone className="h-7 w-7" />
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="email" className="mt-3">
            <div className="border rounded-lg overflow-hidden">
              {/* Email header */}
              <div className="p-3 flex items-center gap-2" style={{ background: gradient, color: primaryForeground }}>
                {logoPreview ? (
                  <img src={logoPreview} alt="" className="h-6 w-6 object-contain rounded" />
                ) : (
                  <div className="h-6 w-6 bg-background/20 rounded flex items-center justify-center">
                    <span className="text-[10px] font-bold">{formData.name?.charAt(0) || "O"}</span>
                  </div>
                )}
                <span className="text-xs font-medium">{formData.name || "OmniFlow"}</span>
              </div>
              {/* Email body */}
              <div className="p-3 bg-white dark:bg-card space-y-2">
                <div className="text-xs font-semibold">Olá, João! 👋</div>
                <div className="text-[10px] text-muted-foreground leading-relaxed">
                  Você recebeu uma nova mensagem no seu ticket #1234. Clique no botão abaixo para visualizar.
                </div>
                <Button size="sm" className="h-6 text-[10px]" style={{ backgroundColor: formData.primary_color, color: primaryForeground }}>
                  <Mail className="h-3 w-3 mr-1" /> Ver Mensagem
                </Button>
              </div>
              {/* Email footer */}
              <div className="p-2 text-center border-t" style={{ backgroundColor: hexToHsla(formData.primary_color, 0.1) }}>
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
