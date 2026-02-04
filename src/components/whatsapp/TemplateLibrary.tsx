import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Copy, Library, Search, CheckCircle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

interface TemplateItem {
  id: string;
  name: string;
  category: "UTILITY" | "MARKETING" | "AUTHENTICATION";
  description: string;
  body: string;
  variables: string[];
  language: string;
  footer?: string;
}

const TEMPLATE_LIBRARY: TemplateItem[] = [
  {
    id: "order_confirmation",
    name: "Confirmação de Pedido",
    category: "UTILITY",
    description: "Confirma um pedido realizado pelo cliente",
    body: "Olá {{1}}! 🎉\n\nSeu pedido #{{2}} foi confirmado com sucesso!\n\n📦 Status: Aguardando envio\n💰 Valor: R$ {{3}}\n\nAcompanhe seu pedido em nosso site ou entre em contato para dúvidas.",
    variables: ["nome_cliente", "numero_pedido", "valor"],
    language: "pt_BR",
    footer: "Obrigado por comprar conosco!"
  },
  {
    id: "shipping_update",
    name: "Atualização de Envio",
    category: "UTILITY",
    description: "Informa sobre atualização no status de envio",
    body: "Olá {{1}}! 📦\n\nSeu pedido #{{2}} está a caminho!\n\n🚚 Código de rastreio: {{3}}\n📍 Previsão de entrega: {{4}}\n\nAcompanhe seu pedido no link acima.",
    variables: ["nome_cliente", "numero_pedido", "codigo_rastreio", "data_entrega"],
    language: "pt_BR"
  },
  {
    id: "appointment_reminder",
    name: "Lembrete de Agendamento",
    category: "UTILITY",
    description: "Lembrete de consulta ou reunião agendada",
    body: "Olá {{1}}! ⏰\n\nLembrete: Você tem um agendamento marcado.\n\n📅 Data: {{2}}\n⏰ Horário: {{3}}\n📍 Local: {{4}}\n\nConfirme sua presença ou entre em contato para reagendar.",
    variables: ["nome_cliente", "data", "horario", "local"],
    language: "pt_BR",
    footer: "Não falte!"
  },
  {
    id: "payment_received",
    name: "Pagamento Recebido",
    category: "UTILITY",
    description: "Confirmação de recebimento de pagamento",
    body: "Olá {{1}}! ✅\n\nRecebemos seu pagamento!\n\n💰 Valor: R$ {{2}}\n📄 Referência: {{3}}\n📅 Data: {{4}}\n\nObrigado pela confiança!",
    variables: ["nome_cliente", "valor", "referencia", "data"],
    language: "pt_BR"
  },
  {
    id: "promo_flash_sale",
    name: "Promoção Relâmpago",
    category: "MARKETING",
    description: "Anúncio de promoção por tempo limitado",
    body: "🚨 PROMOÇÃO RELÂMPAGO!\n\nOlá {{1}}!\n\nApenas por {{2}}:\n⚡ {{3}}% de desconto\n🛍️ Em todos os produtos\n\nUse o cupom: {{4}}\n\nCorre que é por tempo limitado!",
    variables: ["nome_cliente", "periodo", "desconto", "cupom"],
    language: "pt_BR",
    footer: "Válido até acabarem os estoques"
  },
  {
    id: "welcome_message",
    name: "Boas-vindas",
    category: "MARKETING",
    description: "Mensagem de boas-vindas para novos clientes",
    body: "Olá {{1}}! 👋\n\nSeja bem-vindo(a) à {{2}}!\n\nEstamos muito felizes em ter você conosco. Como presente de boas-vindas, aproveite {{3}}% de desconto na sua primeira compra!\n\nUse o cupom: BEMVINDO{{4}}",
    variables: ["nome_cliente", "nome_empresa", "desconto", "id_cliente"],
    language: "pt_BR",
    footer: "Qualquer dúvida, estamos aqui!"
  },
  {
    id: "otp_verification",
    name: "Código de Verificação",
    category: "AUTHENTICATION",
    description: "Envio de código OTP para verificação",
    body: "🔐 Seu código de verificação\n\nOlá {{1}}!\n\nSeu código de acesso é: {{2}}\n\n⚠️ Este código expira em {{3}} minutos.\n\nSe você não solicitou este código, ignore esta mensagem.",
    variables: ["nome_cliente", "codigo", "tempo_expiracao"],
    language: "pt_BR"
  },
  {
    id: "password_reset",
    name: "Redefinição de Senha",
    category: "AUTHENTICATION",
    description: "Link para redefinição de senha",
    body: "🔑 Redefinição de senha\n\nOlá {{1}}!\n\nRecebemos uma solicitação para redefinir sua senha.\n\nClique no link abaixo para criar uma nova senha:\n{{2}}\n\n⚠️ Este link expira em {{3}} horas.\n\nSe não foi você, ignore esta mensagem.",
    variables: ["nome_cliente", "link", "tempo_expiracao"],
    language: "pt_BR"
  }
];

interface TemplateLibraryProps {
  onSelectTemplate: (template: TemplateItem) => void;
}

export function TemplateLibrary({ onSelectTemplate }: TemplateLibraryProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);

  const filteredTemplates = TEMPLATE_LIBRARY.filter((template) => {
    const matchesSearch = template.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      template.description.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCategory = !selectedCategory || template.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  const handleSelect = (template: TemplateItem) => {
    onSelectTemplate(template);
    setIsOpen(false);
    toast.success(`Template "${template.name}" carregado!`);
  };

  const getCategoryColor = (category: string) => {
    switch (category) {
      case "UTILITY": return "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200";
      case "MARKETING": return "bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200";
      case "AUTHENTICATION": return "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200";
      default: return "bg-gray-100 text-gray-800";
    }
  };

  const getCategoryLabel = (category: string) => {
    switch (category) {
      case "UTILITY": return "Utilidade";
      case "MARKETING": return "Marketing";
      case "AUTHENTICATION": return "Autenticação";
      default: return category;
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Library className="mr-2 h-4 w-4" />
          Biblioteca de Templates
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-3xl max-h-[80vh]">
        <DialogHeader>
          <DialogTitle>Biblioteca de Templates</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Buscar templates..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9"
              />
            </div>
            <div className="flex gap-1">
              <Button
                variant={selectedCategory === null ? "default" : "outline"}
                size="sm"
                onClick={() => setSelectedCategory(null)}
              >
                Todos
              </Button>
              <Button
                variant={selectedCategory === "UTILITY" ? "default" : "outline"}
                size="sm"
                onClick={() => setSelectedCategory("UTILITY")}
              >
                Utilidade
              </Button>
              <Button
                variant={selectedCategory === "MARKETING" ? "default" : "outline"}
                size="sm"
                onClick={() => setSelectedCategory("MARKETING")}
              >
                Marketing
              </Button>
              <Button
                variant={selectedCategory === "AUTHENTICATION" ? "default" : "outline"}
                size="sm"
                onClick={() => setSelectedCategory("AUTHENTICATION")}
              >
                Auth
              </Button>
            </div>
          </div>

          <ScrollArea className="h-[400px]">
            <div className="grid gap-3">
              {filteredTemplates.map((template) => (
                <Card 
                  key={template.id} 
                  className="cursor-pointer hover:border-primary transition-colors"
                  onClick={() => handleSelect(template)}
                >
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-base">{template.name}</CardTitle>
                      <Badge className={getCategoryColor(template.category)}>
                        {getCategoryLabel(template.category)}
                      </Badge>
                    </div>
                    <CardDescription>{template.description}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    <div className="bg-muted/50 p-3 rounded-lg">
                      <pre className="text-xs whitespace-pre-wrap font-sans">
                        {template.body.substring(0, 150)}...
                      </pre>
                    </div>
                    <div className="flex items-center justify-between">
                      <div className="flex gap-1 flex-wrap">
                        {template.variables.map((v, i) => (
                          <Badge key={i} variant="outline" className="text-xs">
                            {`{{${i + 1}}} = ${v}`}
                          </Badge>
                        ))}
                      </div>
                      <Button size="sm" variant="ghost">
                        <Copy className="h-4 w-4 mr-1" />
                        Usar
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}

              {filteredTemplates.length === 0 && (
                <div className="text-center py-8 text-muted-foreground">
                  <Library className="h-12 w-12 mx-auto mb-2 opacity-50" />
                  <p>Nenhum template encontrado</p>
                </div>
              )}
            </div>
          </ScrollArea>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export { TEMPLATE_LIBRARY };
export type { TemplateItem };
