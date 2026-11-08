/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Conexão de um canal Evolution Go: QR Code ou código de pareamento, status em
 * tempo real e ações de manutenção (reconectar, desconectar, sair, webhook, teste).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";
import { CheckCircle2, KeyRound, Loader2, LogOut, PlugZap, QrCode, RefreshCw, Send, Smartphone, Trash2, Unplug, Webhook } from "lucide-react";
import { connectionLabel, engineFor, type EvolutionGoChannel } from "./evolutionGo";
import { ChannelCallsSwitch } from "@/components/calls/ChannelCallsSwitch";

type Props = {
  channelId: string | null;
  channelName?: string;
  /** evolution_go (padrão) ou whatsapp_bob: mesma tela, servidor diferente */
  channelType?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChanged?: () => void;
};

const toneClass: Record<string, string> = {
  ok: "bg-emerald-500 text-white",
  warn: "bg-amber-500 text-white",
  off: "bg-muted text-muted-foreground",
  error: "bg-destructive text-destructive-foreground",
};

export const EvolutionGoConnectDialog = ({ channelId, channelName, channelType, open, onOpenChange, onChanged }: Props) => {
  const { toast } = useToast();
  const evolutionGo = engineFor(channelType);
  const engineName = channelType === "whatsapp_bob" ? "API WhatsApp BOB" : "Evolution Go";
  const [channel, setChannel] = useState<EvolutionGoChannel | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [passkey, setPasskey] = useState<{ stage: string; open_url: string; code: string } | null>(null);
  const [pairPhone, setPairPhone] = useState("");
  const [pairCode, setPairCode] = useState<string | null>(null);
  const [testPhone, setTestPhone] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState("qr");
  const qrTimer = useRef<number | null>(null);
  const statusTimer = useRef<number | null>(null);

  const state = channel?.config?.connection_state;
  const connected = state === "open";
  const label = connectionLabel(state);

  const fail = useCallback(
    (e: unknown) => {
      const message = e instanceof Error ? e.message : String(e);
      setError(message);
      toast({ title: engineName, description: message, variant: "destructive" });
    },
    [toast, engineName],
  );

  const refreshStatus = useCallback(async () => {
    if (!channelId) return;
    try {
      const res = await evolutionGo.status(channelId);
      setChannel(res.channel);
      if (res.channel.config.connection_state === "open") {
        setQr(null);
        setPairCode(null);
      }
    } catch (e) {
      // status falhando em silêncio durante a espera do QR não deve poluir a tela
      if (!channel) fail(e);
    }
  }, [channelId, channel, fail, evolutionGo]);

  const loadQr = useCallback(async () => {
    if (!channelId) return;
    setBusy((b) => b ?? "qr");
    setError(null);
    try {
      const res = await evolutionGo.qr(channelId);
      setChannel(res.channel);
      setQr(res.connected ? null : res.qrcode);
      setPasskey(res.passkey);
      if (!res.connected && !res.qrcode && !res.passkey && res.hint) setError(res.hint);
      if (res.connected) onChanged?.();
    } catch (e) {
      fail(e);
    } finally {
      setBusy((b) => (b === "qr" ? null : b));
    }
  }, [channelId, fail, onChanged, evolutionGo]);

  // Ao abrir: lê o status; se não estiver conectado, já mostra o QR Code
  useEffect(() => {
    if (!open || !channelId) return;
    setQr(null);
    setPairCode(null);
    setError(null);
    (async () => {
      try {
        const res = await evolutionGo.status(channelId);
        setChannel(res.channel);
        if (res.channel.config.connection_state !== "open") await loadQr();
      } catch (e) {
        fail(e);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, channelId]);

  // Enquanto espera a leitura: status a cada 4 s e QR renovado a cada 20 s
  useEffect(() => {
    const clear = () => {
      if (statusTimer.current) window.clearInterval(statusTimer.current);
      if (qrTimer.current) window.clearInterval(qrTimer.current);
      statusTimer.current = qrTimer.current = null;
    };
    if (!open || !channelId || connected) {
      clear();
      if (connected && open) onChanged?.();
      return clear;
    }
    statusTimer.current = window.setInterval(refreshStatus, 4000);
    if (tab === "qr") qrTimer.current = window.setInterval(loadQr, 20000);
    return clear;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, channelId, connected, tab]);

  const act = async (name: string, fn: () => Promise<{ channel: EvolutionGoChannel }>, success: string) => {
    if (!channelId) return;
    setBusy(name);
    setError(null);
    try {
      const res = await fn();
      setChannel(res.channel);
      toast({ title: success });
      onChanged?.();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const requestPairCode = async () => {
    if (!channelId) return;
    setBusy("pair");
    setError(null);
    try {
      const res = await evolutionGo.pair(channelId, pairPhone);
      setChannel(res.channel);
      setPairCode(res.code);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const sendTest = async () => {
    if (!channelId) return;
    setBusy("test");
    try {
      await evolutionGo.test(channelId, testPhone);
      toast({ title: "Mensagem de teste enviada", description: `Confira o WhatsApp de ${testPhone}.` });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const spinner = (name: string) => (busy === name ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg" data-testid="evolution-go-dialog">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Smartphone className="h-5 w-5 text-emerald-600" />
            {channelName || channel?.name || "WhatsApp"} · {engineName}
          </DialogTitle>
          <DialogDescription>Conecte o número de WhatsApp da empresa a este canal.</DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3">
          <div className="space-y-1">
            <Badge className={toneClass[label.tone]}>{label.label}</Badge>
            <div className="text-xs text-muted-foreground">
              Instância: <span className="font-mono">{channel?.config?.instance_name || "-"}</span>
              {channel?.config?.server === "custom" ? " · servidor próprio" : " · servidor do OmniFlow"}
            </div>
            {connected && (
              <div className="text-sm">
                <strong>{channel?.config?.profile_name || "WhatsApp"}</strong>
                {channel?.config?.phone ? ` · +${channel.config.phone}` : ""}
              </div>
            )}
            {channel?.config?.disconnect_reason && !connected && (
              <div className="text-xs text-destructive">{channel.config.disconnect_reason}</div>
            )}
          </div>
          <Button size="sm" variant="ghost" onClick={refreshStatus} disabled={!!busy} title="Atualizar status">
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>

        {error && (
          <Alert variant="destructive">
            <AlertDescription className="text-xs">{error}</AlertDescription>
          </Alert>
        )}

        {connected ? (
          <div className="space-y-4">
            <div className="flex items-center gap-2 rounded-md bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
              <CheckCircle2 className="h-5 w-5" /> Número conectado. As mensagens já chegam em Atendimentos.
            </div>
            {channelType === "whatsapp_bob" && channelId && (
              <ChannelCallsSwitch key={String(!!channel?.config?.calls_enabled)} channelId={channelId} enabled={!!channel?.config?.calls_enabled} onChanged={onChanged} />
            )}
            <div className="space-y-2">
              <Label>Testar envio</Label>
              <div className="flex gap-2">
                <Input placeholder="5511999998888" value={testPhone} onChange={(e) => setTestPhone(e.target.value)} />
                <Button onClick={sendTest} disabled={!testPhone || !!busy}>
                  {spinner("test")}
                  <Send className="mr-1 h-4 w-4" /> Enviar
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="qr">
                <QrCode className="mr-2 h-4 w-4" /> QR Code
              </TabsTrigger>
              <TabsTrigger value="code">
                <KeyRound className="mr-2 h-4 w-4" /> Código no celular
              </TabsTrigger>
            </TabsList>
            <TabsContent value="qr" className="space-y-3">
              <div className="flex min-h-[260px] items-center justify-center rounded-md border bg-white p-3">
                {qr ? (
                  <img src={qr} alt="QR Code do WhatsApp" className="h-60 w-60" data-testid="evolution-go-qr" />
                ) : passkey ? (
                  <div className="space-y-2 text-center text-sm text-slate-700">
                    <p>Esta conta pede confirmação por passkey.</p>
                    <a className="underline" href={passkey.open_url} target="_blank" rel="noreferrer">
                      Abrir WhatsApp Web e confirmar
                    </a>
                    {passkey.code && <p className="font-mono text-lg">{passkey.code}</p>}
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-2 text-sm text-slate-500">
                    {busy === "qr" ? <Loader2 className="h-6 w-6 animate-spin" /> : <QrCode className="h-6 w-6" />}
                    {busy === "qr" ? "Gerando QR Code..." : "Clique em Gerar QR Code"}
                  </div>
                )}
              </div>
              <ol className="list-decimal space-y-1 pl-5 text-xs text-muted-foreground">
                <li>No celular, abra o WhatsApp › Configurações › Aparelhos conectados.</li>
                <li>Toque em Conectar um aparelho e aponte a câmera para o código.</li>
                <li>O código é renovado sozinho a cada 20 segundos.</li>
              </ol>
              <Button className="w-full" onClick={loadQr} disabled={!!busy}>
                {spinner("qr")}
                <QrCode className="mr-2 h-4 w-4" /> Gerar QR Code
              </Button>
            </TabsContent>
            <TabsContent value="code" className="space-y-3">
              <div className="space-y-2">
                <Label>Número do WhatsApp (com DDI e DDD)</Label>
                <Input placeholder="5511999998888" value={pairPhone} onChange={(e) => setPairPhone(e.target.value)} />
              </div>
              <Button className="w-full" onClick={requestPairCode} disabled={!pairPhone || !!busy}>
                {spinner("pair")}
                <KeyRound className="mr-2 h-4 w-4" /> Gerar código de pareamento
              </Button>
              {pairCode && (
                <div className="rounded-md border p-4 text-center">
                  <div className="font-mono text-3xl tracking-widest" data-testid="evolution-go-pair-code">
                    {pairCode}
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">
                    No celular: Aparelhos conectados › Conectar um aparelho › Conectar com número de telefone, e digite o código.
                  </p>
                </div>
              )}
            </TabsContent>
          </Tabs>
        )}

        <Separator />
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" size="sm" disabled={!!busy} onClick={() => act("reconnect", () => evolutionGo.reconnect(channelId!), "Reconexão solicitada")}>
            {spinner("reconnect")}
            <PlugZap className="mr-2 h-4 w-4" /> Reconectar
          </Button>
          <Button variant="outline" size="sm" disabled={!!busy} onClick={() => act("webhook", () => evolutionGo.syncWebhook(channelId!), "Webhook reaplicado")}>
            {spinner("webhook")}
            <Webhook className="mr-2 h-4 w-4" /> Reaplicar webhook
          </Button>
          <Button variant="outline" size="sm" disabled={!!busy || !connected} onClick={() => act("disconnect", () => evolutionGo.disconnect(channelId!), "Desconectado")}>
            {spinner("disconnect")}
            <Unplug className="mr-2 h-4 w-4" /> Desconectar
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={!!busy || !channel?.config?.instance_id}
            onClick={() => {
              if (confirm("Encerrar a sessão no celular? Será preciso ler um novo QR Code.")) act("logout", () => evolutionGo.logout(channelId!), "Sessão encerrada");
            }}
          >
            {spinner("logout")}
            <LogOut className="mr-2 h-4 w-4" /> Sair do WhatsApp
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="col-span-2 text-destructive"
            disabled={!!busy || !channel?.config?.instance_id}
            onClick={() => {
              if (confirm(`Apagar a instância na ${engineName}? O canal continua, mas será preciso conectar de novo.`)) {
                act("delete", () => evolutionGo.deleteInstance(channelId!), "Instância apagada");
              }
            }}
          >
            {spinner("delete")}
            <Trash2 className="mr-2 h-4 w-4" /> Apagar instância
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};
