/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Integrações › API › Testar: faz chamadas reais à API externa com um token, para conferir
 * o token, ver os canais e mandar uma mensagem de teste antes de ligar o ERP, site ou N8N.
 * O token fica só nesta tela (não é salvo).
 */
import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FlaskConical, Loader2, RefreshCw, Send } from "lucide-react";

type Channel = { id: string; name: string; type: string; status: string };
type Result = { method: string; path: string; status: number; ms: number; body: unknown };

export function ApiTester({ baseUrl, initialToken }: { baseUrl: string; initialToken?: string | null }) {
  const [token, setToken] = useState(initialToken || "");
  const [channels, setChannels] = useState<Channel[]>([]);
  const [channelId, setChannelId] = useState("auto");
  const [to, setTo] = useState("");
  const [message, setMessage] = useState("Mensagem de teste da API do OmniFlow.");
  const [mediaUrl, setMediaUrl] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [lastMessageId, setLastMessageId] = useState<string | null>(null);

  const request = async (method: string, path: string, body?: Record<string, unknown>) => {
    setBusy(path);
    const started = performance.now();
    try {
      const res = await fetch(`${baseUrl}${path}`, {
        method,
        headers: { Authorization: `Bearer ${token.trim()}`, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        credentials: "omit",
      });
      const text = await res.text();
      let parsed: unknown = text;
      try { parsed = JSON.parse(text); } catch { /* resposta sem JSON */ }
      const out = { method, path, status: res.status, ms: Math.round(performance.now() - started), body: parsed };
      setResult(out);
      return out;
    } catch (e) {
      const out = { method, path, status: 0, ms: Math.round(performance.now() - started), body: { error: e instanceof Error ? e.message : String(e) } };
      setResult(out);
      return out;
    } finally {
      setBusy(null);
    }
  };

  const loadChannels = async () => {
    const out = await request("GET", "/canais");
    const data = (out.body as { data?: Channel[] })?.data;
    if (out.status === 200 && Array.isArray(data)) setChannels(data);
  };

  const send = async () => {
    const out = await request("POST", "/mensagens", {
      to: to.trim(),
      message: message.trim() || undefined,
      ...(mediaUrl.trim() ? { media_url: mediaUrl.trim(), media_type: guessMediaType(mediaUrl) } : {}),
      ...(channelId !== "auto" ? { channel_id: channelId } : {}),
    });
    const id = (out.body as { data?: { message_id?: string } })?.data?.message_id;
    if (id) setLastMessageId(id);
  };

  const ok = result && result.status >= 200 && result.status < 300;
  const noToken = token.trim().length < 10;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2"><FlaskConical className="h-4 w-4" /> Testar a API</CardTitle>
        <CardDescription>
          Faz chamadas de verdade com o token informado: a mensagem de teste é enviada ao número. O token não é salvo nesta tela.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="api-test-token">Token</Label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input id="api-test-token" type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} placeholder="Cole aqui um token da API" />
            <Button variant="outline" onClick={loadChannels} disabled={noToken || !!busy}>
              {busy === "/canais" ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <RefreshCw className="h-4 w-4 mr-2" />}
              Conferir token e canais
            </Button>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="api-test-to">Para (telefone com DDI ou e-mail)</Label>
            <Input id="api-test-to" value={to} onChange={(e) => setTo(e.target.value)} placeholder="5511999998888" />
          </div>
          <div className="space-y-2">
            <Label>Canal</Label>
            <Select value={channelId} onValueChange={setChannelId}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">Automático (primeiro canal conectado)</SelectItem>
                {channels.map((c) => <SelectItem key={c.id} value={c.id}>{c.name} ({c.type}, {c.status})</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="api-test-message">Mensagem</Label>
          <Textarea id="api-test-message" rows={2} value={message} onChange={(e) => setMessage(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="api-test-media">Arquivo (link público, opcional)</Label>
          <Input id="api-test-media" value={mediaUrl} onChange={(e) => setMediaUrl(e.target.value)} placeholder="https://exemplo.com/foto.jpg" />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={send} disabled={noToken || !to.trim() || (!message.trim() && !mediaUrl.trim()) || !!busy}>
            {busy === "/mensagens" ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Send className="h-4 w-4 mr-2" />}
            Enviar mensagem de teste
          </Button>
          {lastMessageId && (
            <Button variant="outline" onClick={() => request("GET", `/mensagens/${lastMessageId}`)} disabled={!!busy}>
              {busy?.startsWith("/mensagens/") ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <RefreshCw className="h-4 w-4 mr-2" />}
              Ver status do envio
            </Button>
          )}
        </div>

        {result && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Badge variant={ok ? "default" : "destructive"}>{result.status || "sem resposta"}</Badge>
              <span className="font-mono">{result.method} {result.path}</span>
              <span className="text-muted-foreground">{result.ms} ms</span>
            </div>
            {!ok && <p className="text-xs text-muted-foreground">{explain(result.status)}</p>}
            <pre className="bg-muted p-3 rounded text-xs overflow-x-auto max-h-72">{typeof result.body === "string" ? result.body : JSON.stringify(result.body, null, 2)}</pre>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function guessMediaType(url: string): string {
  const ext = url.split("?")[0].split(".").pop()?.toLowerCase() || "";
  if (["jpg", "jpeg", "png", "gif", "webp"].includes(ext)) return "image";
  if (["mp4", "mov", "3gp", "webm"].includes(ext)) return "video";
  if (["mp3", "ogg", "opus", "m4a", "wav", "aac"].includes(ext)) return "audio";
  return "document";
}

function explain(status: number): string {
  switch (status) {
    case 0: return "O navegador não conseguiu falar com a API. Confira o endereço base e a conexão.";
    case 401: return "Token inválido ou revogado. Crie um novo token acima.";
    case 402: return "A assinatura da empresa está vencida.";
    case 404: return "Não encontrado: confira o id do canal ou da mensagem.";
    case 422: return "Dados recusados: veja o motivo em error.";
    case 429: return "Limite de 120 chamadas por minuto atingido. Espere um pouco.";
    default: return "Veja os detalhes na resposta.";
  }
}
