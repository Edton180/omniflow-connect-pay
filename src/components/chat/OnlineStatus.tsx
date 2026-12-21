import { Badge } from "@/components/ui/badge";

interface OnlineStatusProps {
  isOnline: boolean;
  status?: string;
}

export function OnlineStatus({ isOnline, status = "available" }: OnlineStatusProps) {
  if (!isOnline) {
    return <Badge variant="secondary" className="text-xs">Offline</Badge>;
  }

  const statusConfig = {
    available: { label: "Online", color: "bg-green-500" },
    busy: { label: "Ocupado", color: "bg-red-500" },
    away: { label: "Ausente", color: "bg-yellow-500" },
    paused: { label: "Em pausa", color: "bg-amber-500" },
  };

  // A presença grava "online" ou "paused"; qualquer valor desconhecido conta como disponível
  const config = statusConfig[status as keyof typeof statusConfig] ?? statusConfig.available;

  return (
    <div className="flex items-center gap-1">
      <span className={`w-2 h-2 rounded-full ${config.color}`} />
      <span className="text-xs text-muted-foreground">{config.label}</span>
    </div>
  );
}
