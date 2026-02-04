import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { CheckCircle2, XCircle, Clock, Send } from "lucide-react";

interface BroadcastStatsProps {
  status: {
    total: number;
    sent: number;
    failed: number;
    pending: number;
  };
}

export function BroadcastStats({ status }: BroadcastStatsProps) {
  const progress = status.total > 0 ? ((status.sent + status.failed) / status.total) * 100 : 0;
  const successRate = (status.sent + status.failed) > 0 
    ? (status.sent / (status.sent + status.failed)) * 100 
    : 0;

  return (
    <Card className="bg-gradient-to-r from-primary/10 to-secondary/10 border-primary/20">
      <CardContent className="p-6">
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-lg">Progresso do Envio</h3>
            <span className="text-2xl font-bold text-primary">
              {Math.round(progress)}%
            </span>
          </div>
          
          <Progress value={progress} className="h-3" />

          <div className="grid grid-cols-4 gap-4 mt-4">
            <div className="text-center p-3 bg-card rounded-lg">
              <Send className="h-5 w-5 mx-auto mb-1 text-primary" />
              <div className="text-2xl font-bold">{status.total}</div>
              <div className="text-xs text-muted-foreground">Total</div>
            </div>
            
            <div className="text-center p-3 bg-card rounded-lg">
              <CheckCircle2 className="h-5 w-5 mx-auto mb-1 text-green-500" />
              <div className="text-2xl font-bold text-green-500">{status.sent}</div>
              <div className="text-xs text-muted-foreground">Enviados</div>
            </div>
            
            <div className="text-center p-3 bg-card rounded-lg">
              <XCircle className="h-5 w-5 mx-auto mb-1 text-red-500" />
              <div className="text-2xl font-bold text-red-500">{status.failed}</div>
              <div className="text-xs text-muted-foreground">Falhas</div>
            </div>
            
            <div className="text-center p-3 bg-card rounded-lg">
              <Clock className="h-5 w-5 mx-auto mb-1 text-yellow-500" />
              <div className="text-2xl font-bold text-yellow-500">{status.pending}</div>
              <div className="text-xs text-muted-foreground">Pendentes</div>
            </div>
          </div>

          {(status.sent + status.failed) > 0 && (
            <div className="flex items-center justify-center gap-2 text-sm">
              <span className="text-muted-foreground">Taxa de sucesso:</span>
              <span className={`font-bold ${successRate > 90 ? "text-green-500" : successRate > 70 ? "text-yellow-500" : "text-red-500"}`}>
                {successRate.toFixed(1)}%
              </span>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
