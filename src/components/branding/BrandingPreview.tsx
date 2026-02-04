import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { MessageCircle, User, Bell, Settings, Home } from "lucide-react";

interface BrandingPreviewProps {
  formData: {
    name: string;
    primary_color: string;
    secondary_color: string;
  };
  logoPreview: string;
}

export function BrandingPreview({ formData, logoPreview }: BrandingPreviewProps) {
  return (
    <Card className="h-full">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">Preview em Tempo Real</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Header Preview */}
        <div 
          className="p-3 rounded-lg flex items-center gap-3"
          style={{ backgroundColor: formData.primary_color }}
        >
          {logoPreview ? (
            <img src={logoPreview} alt="Logo" className="h-8 w-8 object-contain rounded" />
          ) : (
            <div className="h-8 w-8 bg-white/20 rounded flex items-center justify-center">
              <span className="text-white text-xs font-bold">
                {formData.name?.charAt(0) || "O"}
              </span>
            </div>
          )}
          <span className="text-white font-semibold text-sm">
            {formData.name || "OmniFlow"}
          </span>
        </div>

        {/* Sidebar Preview */}
        <div className="border rounded-lg overflow-hidden">
          <div className="p-2 bg-muted/30 border-b text-xs font-medium">
            Sidebar
          </div>
          <div className="p-2 space-y-1">
            {[
              { icon: Home, label: "Dashboard" },
              { icon: MessageCircle, label: "Atendimentos" },
              { icon: User, label: "Contatos" },
              { icon: Bell, label: "Notificações" },
              { icon: Settings, label: "Configurações" },
            ].map((item, i) => (
              <div 
                key={i}
                className={`flex items-center gap-2 p-2 rounded text-xs ${i === 0 ? "text-white" : "text-foreground"}`}
                style={i === 0 ? { backgroundColor: formData.primary_color } : {}}
              >
                <item.icon className="h-3 w-3" />
                {item.label}
              </div>
            ))}
          </div>
        </div>

        {/* Buttons Preview */}
        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground">Botões</p>
          <div className="flex flex-wrap gap-2">
            <Button 
              size="sm" 
              style={{ backgroundColor: formData.primary_color }}
              className="text-white"
            >
              Primário
            </Button>
            <Button 
              size="sm" 
              variant="outline"
              style={{ 
                borderColor: formData.secondary_color, 
                color: formData.secondary_color 
              }}
            >
              Secundário
            </Button>
          </div>
        </div>

        {/* Badges Preview */}
        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground">Badges</p>
          <div className="flex flex-wrap gap-2">
            <Badge style={{ backgroundColor: formData.primary_color }} className="text-white">
              Ativo
            </Badge>
            <Badge style={{ backgroundColor: formData.secondary_color }} className="text-white">
              Novo
            </Badge>
          </div>
        </div>

        {/* Input Preview */}
        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground">Campos</p>
          <Input 
            placeholder="Digite algo..." 
            className="text-sm"
            style={{ 
              borderColor: formData.primary_color,
              outlineColor: formData.primary_color 
            }}
          />
        </div>

        {/* Gradient Preview */}
        <div 
          className="h-16 rounded-lg flex items-center justify-center text-white text-sm font-medium"
          style={{ 
            background: `linear-gradient(135deg, ${formData.primary_color}, ${formData.secondary_color})` 
          }}
        >
          Gradiente da Marca
        </div>
      </CardContent>
    </Card>
  );
}
