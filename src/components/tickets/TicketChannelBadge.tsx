import { Badge } from "@/components/ui/badge";
import { MessageCircle, Send, Mail, Globe, MessageSquare } from "lucide-react";
import { channelTypeLabel } from "@/lib/channels";

interface TicketChannelBadgeProps {
  /** Tipo do canal (evolution_go, waba, telegram...). */
  channel: string;
  /** Nome que a empresa deu ao canal; aparece no lugar do tipo quando existe. */
  name?: string | null;
  size?: "sm" | "md" | "lg";
  className?: string;
}

export function TicketChannelBadge({ channel, name, size = "md", className = "" }: TicketChannelBadgeProps) {
  const getChannelConfig = () => {
    switch (channel?.toLowerCase()) {
      case "telegram":
        return {
          label: "Telegram",
          icon: Send,
          className: "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20",
        };
      case "whatsapp":
      case "waba":
      case "evolution_go":
      case "whatsapp_bob":
      case "evolution":
      case "zapi":
      case "twilio":
        return {
          label: channelTypeLabel(channel),
          icon: MessageCircle,
          className: "bg-green-500/10 text-green-600 dark:text-green-400 border-green-500/20",
        };
      case "instagram":
        return {
          label: "Instagram",
          icon: MessageCircle,
          className: "bg-pink-500/10 text-pink-600 dark:text-pink-400 border-pink-500/20",
        };
      case "facebook":
        return {
          label: "Facebook",
          icon: MessageCircle,
          className: "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20",
        };
      case "email":
        return {
          label: "E-mail",
          icon: Mail,
          className: "bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20",
        };
      case "webchat":
        return {
          label: "WebChat",
          icon: Globe,
          className: "bg-teal-500/10 text-teal-600 dark:text-teal-400 border-teal-500/20",
        };
      case "twilio_sms":
        return {
          label: "SMS",
          icon: MessageSquare,
          className: "bg-orange-500/10 text-orange-600 dark:text-orange-400 border-orange-500/20",
        };
      default:
        return {
          label: channelTypeLabel(channel),
          icon: MessageCircle,
          className: "bg-gray-500/10 text-gray-600 dark:text-gray-400 border-gray-500/20",
        };
    }
  };

  const config = getChannelConfig();
  const Icon = config.icon;
  const iconSize = size === "sm" ? "h-3 w-3" : size === "lg" ? "h-5 w-5" : "h-4 w-4";
  const textSize = size === "sm" ? "text-xs" : size === "lg" ? "text-base" : "text-sm";

  const label = name?.trim() || config.label;

  return (
    <Badge
      variant="outline"
      className={`${config.className} ${textSize} gap-1.5 max-w-full ${className}`}
      title={name?.trim() ? `${config.label}: ${name.trim()}` : config.label}
    >
      <Icon className={`${iconSize} shrink-0`} />
      <span className="truncate">{label}</span>
    </Badge>
  );
}
