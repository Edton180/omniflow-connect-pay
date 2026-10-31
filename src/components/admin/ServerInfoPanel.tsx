import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { 
  Server, 
  Globe, 
  Shield, 
  Copy, 
  Check, 
  RefreshCw, 
  Wifi, 
  Database,
  Zap,
  AlertCircle
} from "lucide-react";
import { toast } from "sonner";
import { db } from "@/lib/db";

interface ServerInfo {
  ip: string | null;
  domain: string;
  isSSL: boolean;
  environment: string;
  version: string;
  dbStatus: "connected" | "error" | "checking";
  edgeFunctionsStatus: "connected" | "error" | "checking";
  appUrl?: string;
  webhookBase?: string;
  php?: string;
  installMode?: string;
}

export function ServerInfoPanel() {
  const [serverInfo, setServerInfo] = useState<ServerInfo>({
    ip: null,
    domain: window.location.hostname,
    isSSL: window.location.protocol === "https:",
    environment: import.meta.env.MODE || "development",
    version: "-",
    dbStatus: "checking",
    edgeFunctionsStatus: "checking"
  });
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    detectServerInfo();
  }, []);

  const detectServerInfo = async () => {
    setLoading(true);
    // Dados vêm do servidor (IP público, versão, banco e fila): /api/functions/server-info
    const { data, error } = await db.functions.invoke("server-info");
    setServerInfo({
      ip: data?.public_ip ?? null,
      domain: data?.domain || window.location.hostname,
      isSSL: data?.ssl ?? window.location.protocol === "https:",
      environment: data?.environment || "production",
      version: data?.version || "-",
      dbStatus: !error && data?.database === "ok" ? "connected" : "error",
      edgeFunctionsStatus: !error && data?.queue === "ok" ? "connected" : "error",
      appUrl: data?.app_url || window.location.origin,
      webhookBase: data?.webhook_base_url || `${window.location.origin}/api/webhooks`,
      php: data?.php_version,
      installMode: data?.install_mode,
    });
    setLoading(false);
  };

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopied(label);
    toast.success(`${label} copiado!`);
    setTimeout(() => setCopied(null), 2000);
  };

  const webhookBase = serverInfo.webhookBase || `${window.location.origin}/api/webhooks`;

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="flex items-center gap-2 text-lg">
          <Server className="h-5 w-5 text-primary" />
          Informações do Sistema
        </CardTitle>
        <Button variant="ghost" size="icon" onClick={detectServerInfo} disabled={loading}>
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* IP & Domain */}
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted-foreground flex items-center gap-1">
              <Globe className="h-3 w-3" /> IP Público
            </label>
            {loading ? (
              <Skeleton className="h-8 w-full" />
            ) : (
              <div className="flex items-center gap-2">
                <code className="flex-1 px-2 py-1 bg-muted rounded text-sm font-mono">
                  {serverInfo.ip || "Não detectado"}
                </code>
                {serverInfo.ip && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => copyToClipboard(serverInfo.ip!, "IP")}
                  >
                    {copied === "IP" ? (
                      <Check className="h-3 w-3 text-green-500" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                  </Button>
                )}
              </div>
            )}
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-muted-foreground flex items-center gap-1">
              <Globe className="h-3 w-3" /> Domínio
            </label>
            {loading ? (
              <Skeleton className="h-8 w-full" />
            ) : (
              <div className="flex items-center gap-2">
                <code className="flex-1 px-2 py-1 bg-muted rounded text-sm font-mono truncate">
                  {serverInfo.domain}
                </code>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => copyToClipboard(serverInfo.domain, "Domínio")}
                >
                  {copied === "Domínio" ? (
                    <Check className="h-3 w-3 text-green-500" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                </Button>
              </div>
            )}
          </div>
        </div>

        {/* Status Badges */}
        <div className="flex flex-wrap gap-2">
          <Badge variant={serverInfo.isSSL ? "default" : "destructive"} className="flex items-center gap-1">
            <Shield className="h-3 w-3" />
            {serverInfo.isSSL ? "HTTPS Ativo" : "HTTP (sem SSL)"}
          </Badge>
          <Badge variant="outline" className="flex items-center gap-1">
            {serverInfo.environment === "production" ? "🚀 Produção" : "🔧 Desenvolvimento"}
          </Badge>
          <Badge variant="outline" className="flex items-center gap-1">
            v{serverInfo.version}
          </Badge>
          {serverInfo.php && (
            <Badge variant="outline" className="flex items-center gap-1">
              PHP {serverInfo.php}
            </Badge>
          )}
          {serverInfo.installMode && (
            <Badge variant="outline" className="flex items-center gap-1">
              {serverInfo.installMode === "docker" ? "Docker" : serverInfo.installMode === "vps" ? "VPS" : "Hospedagem"}
            </Badge>
          )}
        </div>

        {/* Health Checks */}
        <div className="grid grid-cols-2 gap-3 pt-2 border-t">
          <div className="flex items-center gap-2 p-2 rounded-lg bg-muted/50">
            <Database className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm">Banco de Dados</span>
            {loading ? (
              <Skeleton className="h-5 w-16 ml-auto" />
            ) : (
              <Badge 
                variant={serverInfo.dbStatus === "connected" ? "default" : "destructive"}
                className="ml-auto"
              >
                {serverInfo.dbStatus === "connected" ? (
                  <><Wifi className="h-3 w-3 mr-1" /> Online</>
                ) : (
                  <><AlertCircle className="h-3 w-3 mr-1" /> Erro</>
                )}
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-2 p-2 rounded-lg bg-muted/50">
            <Zap className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm">Fila de envios</span>
            {loading ? (
              <Skeleton className="h-5 w-16 ml-auto" />
            ) : (
              <Badge 
                variant={serverInfo.edgeFunctionsStatus === "connected" ? "default" : "destructive"}
                className="ml-auto"
              >
                {serverInfo.edgeFunctionsStatus === "connected" ? (
                  <><Wifi className="h-3 w-3 mr-1" /> Online</>
                ) : (
                  <><AlertCircle className="h-3 w-3 mr-1" /> Erro</>
                )}
              </Badge>
            )}
          </div>
        </div>

        {/* URLs */}
        <div className="space-y-2 pt-2 border-t">
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted-foreground">Base dos webhooks (gateways e canais)</label>
            <div className="flex items-center gap-2">
              <code className="flex-1 px-2 py-1 bg-muted rounded text-xs font-mono truncate">
                {webhookBase}
              </code>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={() => copyToClipboard(webhookBase, "URL")}
              >
                {copied === "URL" ? (
                  <Check className="h-3 w-3 text-green-500" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
              </Button>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
