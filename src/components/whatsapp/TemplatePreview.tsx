import { useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { 
  MessageSquare, Image, Video, FileIcon, Phone, Link, 
  CheckCircle, Clock, X
} from "lucide-react";

interface TemplateButton {
  type: "QUICK_REPLY" | "URL" | "PHONE_NUMBER";
  text: string;
  url?: string;
  phoneNumber?: string;
}

interface TemplatePreviewProps {
  templateName: string;
  category: string;
  language: string;
  headerType: "none" | "text" | "image" | "video" | "document";
  headerText: string;
  headerMediaUrl: string;
  bodyText: string;
  footerText: string;
  buttons: TemplateButton[];
  exampleVariables: Record<string, string>;
}

export function TemplatePreview({
  templateName,
  category,
  language,
  headerType,
  headerText,
  headerMediaUrl,
  bodyText,
  footerText,
  buttons,
  exampleVariables,
}: TemplatePreviewProps) {
  // Replace variables with examples
  const previewBody = useMemo(() => {
    let text = bodyText;
    Object.entries(exampleVariables).forEach(([variable, value]) => {
      if (value) {
        text = text.replace(new RegExp(variable.replace(/[{}]/g, '\\$&'), 'g'), value);
      }
    });
    return text;
  }, [bodyText, exampleVariables]);

  const getCategoryColor = (cat: string) => {
    switch (cat) {
      case "UTILITY": return "bg-blue-100 text-blue-800 dark:bg-blue-900/50 dark:text-blue-200";
      case "MARKETING": return "bg-purple-100 text-purple-800 dark:bg-purple-900/50 dark:text-purple-200";
      case "AUTHENTICATION": return "bg-green-100 text-green-800 dark:bg-green-900/50 dark:text-green-200";
      default: return "bg-gray-100 text-gray-800";
    }
  };

  const getHeaderIcon = () => {
    switch (headerType) {
      case "text": return <MessageSquare className="h-4 w-4" />;
      case "image": return <Image className="h-4 w-4" />;
      case "video": return <Video className="h-4 w-4" />;
      case "document": return <FileIcon className="h-4 w-4" />;
      default: return null;
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm">Preview do Template</CardTitle>
            <Badge className={getCategoryColor(category)}>
              {category === "UTILITY" ? "Utilidade" : 
               category === "MARKETING" ? "Marketing" : "Autenticação"}
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          {/* WhatsApp-style message preview */}
          <div className="bg-[#E5DDD5] dark:bg-zinc-800 p-4 rounded-lg min-h-[300px]">
            <div className="bg-white dark:bg-zinc-700 rounded-lg p-3 max-w-[280px] shadow-sm">
              {/* Header */}
              {headerType !== "none" && (
                <div className="mb-2">
                  {headerType === "text" && headerText && (
                    <p className="font-semibold text-sm">{headerText}</p>
                  )}
                  {headerType === "image" && (
                    <div className="bg-muted rounded-lg aspect-video flex items-center justify-center">
                      {headerMediaUrl ? (
                        <img 
                          src={headerMediaUrl} 
                          alt="Header" 
                          className="rounded-lg w-full h-full object-cover"
                          onError={(e) => {
                            (e.target as HTMLImageElement).style.display = 'none';
                          }}
                        />
                      ) : (
                        <Image className="h-8 w-8 text-muted-foreground" />
                      )}
                    </div>
                  )}
                  {headerType === "video" && (
                    <div className="bg-muted rounded-lg aspect-video flex items-center justify-center">
                      <Video className="h-8 w-8 text-muted-foreground" />
                    </div>
                  )}
                  {headerType === "document" && (
                    <div className="bg-muted rounded-lg p-4 flex items-center gap-2">
                      <FileIcon className="h-6 w-6 text-muted-foreground" />
                      <span className="text-sm text-muted-foreground">documento.pdf</span>
                    </div>
                  )}
                </div>
              )}

              {/* Body */}
              <div className="text-sm whitespace-pre-wrap wrap-break-word">
                {previewBody || (
                  <span className="text-muted-foreground italic">
                    Digite o corpo da mensagem...
                  </span>
                )}
              </div>

              {/* Footer */}
              {footerText && (
                <p className="text-xs text-muted-foreground mt-2">{footerText}</p>
              )}

              {/* Timestamp */}
              <div className="flex items-center justify-end gap-1 mt-1">
                <span className="text-[10px] text-muted-foreground">
                  {new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                </span>
                <CheckCircle className="h-3 w-3 text-blue-500" />
              </div>
            </div>

            {/* Buttons */}
            {buttons.length > 0 && (
              <div className="bg-white dark:bg-zinc-700 rounded-lg mt-1 max-w-[280px] shadow-sm overflow-hidden">
                {buttons.map((button, index) => (
                  <div 
                    key={index}
                    className="border-t first:border-t-0 border-border/20 p-2 flex items-center justify-center gap-2 text-primary hover:bg-muted/50 cursor-pointer"
                  >
                    {button.type === "URL" && <Link className="h-4 w-4" />}
                    {button.type === "PHONE_NUMBER" && <Phone className="h-4 w-4" />}
                    <span className="text-sm font-medium">{button.text || "Botão"}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Template Info */}
          <div className="mt-4 space-y-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground">Nome:</span>
              <code className="bg-muted px-1 rounded">
                {templateName || "template_name"}
              </code>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground">Idioma:</span>
              <span>{language}</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground">Status:</span>
              <Badge variant="secondary" className="gap-1">
                <Clock className="h-3 w-3" />
                Pendente
              </Badge>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Validation warnings */}
      <Card className="border-yellow-500/50">
        <CardContent className="pt-4">
          <h4 className="font-medium text-sm mb-2">Dicas de Aprovação</h4>
          <ul className="text-xs text-muted-foreground space-y-1">
            {!templateName && (
              <li className="flex items-center gap-1 text-yellow-600">
                <X className="h-3 w-3" />
                Nome do template é obrigatório
              </li>
            )}
            {!bodyText && (
              <li className="flex items-center gap-1 text-yellow-600">
                <X className="h-3 w-3" />
                Corpo da mensagem é obrigatório
              </li>
            )}
            {bodyText.length > 1024 && (
              <li className="flex items-center gap-1 text-red-600">
                <X className="h-3 w-3" />
                Corpo excede 1024 caracteres
              </li>
            )}
            {bodyText.includes("{{") && Object.keys(exampleVariables).length === 0 && (
              <li className="flex items-center gap-1 text-yellow-600">
                <X className="h-3 w-3" />
                Adicione exemplos para as variáveis
              </li>
            )}
            {category === "MARKETING" && (
              <li className="flex items-center gap-1 text-blue-600">
                ℹ️ Templates de marketing requerem opt-in do usuário
              </li>
            )}
            {templateName && bodyText && (
              <li className="flex items-center gap-1 text-green-600">
                <CheckCircle className="h-3 w-3" />
                Template pronto para envio
              </li>
            )}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
