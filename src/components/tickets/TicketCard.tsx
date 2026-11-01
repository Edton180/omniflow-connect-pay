import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { 
  User, Clock, MessageCircle, Phone, Mail, ArrowRight, 
  Trash2, MoreVertical 
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface TicketCardProps {
  ticket: any;
  onClick: () => void;
  onForward?: () => void;
  onDelete?: () => void;
  onStatusChange?: (status: string) => void;
  variant?: "compact" | "default" | "detailed";
}

export function TicketCard({ 
  ticket, 
  onClick, 
  onForward, 
  onDelete,
  onStatusChange,
  variant = "default" 
}: TicketCardProps) {
  const getStatusConfig = (status: string) => {
    const configs: Record<string, { color: string; bgColor: string; label: string }> = {
      open: { color: "text-green-700", bgColor: "bg-green-100 dark:bg-green-900/30", label: "Aberto" },
      in_progress: { color: "text-blue-700", bgColor: "bg-blue-100 dark:bg-blue-900/30", label: "Atendendo" },
      pending: { color: "text-orange-700", bgColor: "bg-orange-100 dark:bg-orange-900/30", label: "Pendente" },
      resolved: { color: "text-purple-700", bgColor: "bg-purple-100 dark:bg-purple-900/30", label: "Resolvido" },
      closed: { color: "text-gray-700", bgColor: "bg-gray-100 dark:bg-gray-900/30", label: "Fechado" },
    };
    return configs[status] || configs.open;
  };

  const getPriorityConfig = (priority: string) => {
    const configs: Record<string, { color: string; label: string }> = {
      low: { color: "bg-blue-500", label: "Baixa" },
      medium: { color: "bg-yellow-500 text-yellow-950", label: "Média" },
      high: { color: "bg-orange-500", label: "Alta" },
      urgent: { color: "bg-red-500", label: "Urgente" },
    };
    return configs[priority] || configs.medium;
  };

  const getChannelIcon = (channel: string) => {
    const icons: Record<string, string> = {
      whatsapp: "💬",
      telegram: "📱",
      email: "📧",
      webchat: "🌐",
      waba: "💚",
    };
    return icons[channel?.toLowerCase()] || "💬";
  };

  const statusConfig = getStatusConfig(ticket.status);
  const priorityConfig = getPriorityConfig(ticket.priority);

  if (variant === "compact") {
    return (
      <div
        onClick={onClick}
        className="flex items-center gap-3 p-3 rounded-lg hover:bg-muted/50 cursor-pointer transition-colors border-b last:border-0"
      >
        <Avatar className="h-10 w-10">
          <AvatarImage src={ticket.contact?.avatar_url} />
          <AvatarFallback>
            <User className="h-4 w-4" />
          </AvatarFallback>
        </Avatar>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-medium text-sm truncate">
              {ticket.contact?.name || "Sem nome"}
            </span>
            <span>{getChannelIcon(ticket.channel)}</span>
          </div>
          <p className="text-xs text-muted-foreground truncate">
            {ticket.last_message || "Sem mensagens"}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <Badge className={`${statusConfig.bgColor} ${statusConfig.color} text-xs`}>
            {statusConfig.label}
          </Badge>
          <span className="text-xs text-muted-foreground">
            {formatDistanceToNow(new Date(ticket.updated_at), { addSuffix: true, locale: ptBR })}
          </span>
        </div>
      </div>
    );
  }

  return (
    <Card 
      className="hover:shadow-lg transition-all cursor-pointer group border-l-4"
      style={{ borderLeftColor: ticket.queue?.color || "hsl(var(--primary))" }}
      onClick={onClick}
    >
      <CardContent className="p-4">
        <div className="flex items-start gap-4">
          <Avatar className="h-12 w-12">
            <AvatarImage src={ticket.contact?.avatar_url} />
            <AvatarFallback>
              <User className="h-5 w-5" />
            </AvatarFallback>
          </Avatar>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <h3 className="font-semibold text-sm truncate">
                {ticket.contact?.name || "Sem nome"}
              </h3>
              <span className="text-lg">{getChannelIcon(ticket.channel)}</span>
              <Badge className={`${statusConfig.bgColor} ${statusConfig.color} text-xs`}>
                {statusConfig.label}
              </Badge>
            </div>

            <div className="flex items-center gap-3 text-xs text-muted-foreground mb-2">
              {ticket.contact?.phone && (
                <span className="flex items-center gap-1">
                  <Phone className="h-3 w-3" />
                  {ticket.contact.phone}
                </span>
              )}
              {ticket.contact?.email && (
                <span className="flex items-center gap-1">
                  <Mail className="h-3 w-3" />
                  {ticket.contact.email}
                </span>
              )}
            </div>

            {ticket.last_message && (
              <p className="text-sm text-muted-foreground line-clamp-2 mb-2">
                {ticket.last_message}
              </p>
            )}

            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              {ticket.queue && (
                <Badge 
                  variant="outline" 
                  className="text-xs"
                  style={{ borderColor: ticket.queue.color, color: ticket.queue.color }}
                >
                  {ticket.queue.name}
                </Badge>
              )}
              {ticket.assigned_user?.full_name && (
                <span className="flex items-center gap-1">
                  <User className="h-3 w-3" />
                  {ticket.assigned_user.full_name}
                </span>
              )}
              <span className="flex items-center gap-1">
                <Clock className="h-3 w-3" />
                {formatDistanceToNow(new Date(ticket.updated_at), { addSuffix: true, locale: ptBR })}
              </span>
            </div>
          </div>

          <div className="flex flex-col items-end gap-2">
            <Badge className={`${priorityConfig.color} text-white text-xs`}>
              {priorityConfig.label}
            </Badge>
            
            <DropdownMenu>
              <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                <Button 
                  variant="ghost" 
                  size="icon" 
                  className="h-8 w-8 opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  <MoreVertical className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {onForward && (
                  <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onForward(); }}>
                    <ArrowRight className="h-4 w-4 mr-2" />
                    Encaminhar
                  </DropdownMenuItem>
                )}
                {onStatusChange && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onStatusChange("open"); }}>
                      Marcar como Aberto
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onStatusChange("pending"); }}>
                      Marcar como Pendente
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onStatusChange("closed"); }}>
                      Fechar Ticket
                    </DropdownMenuItem>
                  </>
                )}
                {onDelete && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem 
                      className="text-destructive"
                      onClick={(e) => { e.stopPropagation(); onDelete(); }}
                    >
                      <Trash2 className="h-4 w-4 mr-2" />
                      Excluir
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
