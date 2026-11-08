/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Liga ou desliga as chamadas de voz e vídeo de um canal da API WhatsApp BOB (administrador).
 * Ligar reconecta a instância na BOB com a mesma sessão; não precisa ler o QR Code de novo.
 */
import { useState } from "react";
import { PhoneCall } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { api } from "@/lib/api";
import { useLanguage } from "@/hooks/useLanguage";
import { useCalls } from "./CallsProvider";

export function ChannelCallsSwitch({ channelId, enabled, onChanged }: { channelId: string; enabled: boolean; onChanged?: () => void }) {
  const { t } = useLanguage();
  const calls = useCalls();
  const [on, setOn] = useState(enabled);
  const [busy, setBusy] = useState(false);

  const change = async (value: boolean) => {
    setBusy(true);
    try {
      await api(`/channels/${channelId}/whatsapp-bob/calls`, { method: "PUT", body: { enabled: value } });
      setOn(value);
      toast.success(value ? t("calls.enabledNow") : t("calls.disabledNow"));
      await calls?.refreshChannels();
      onChanged?.();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex items-start gap-3 rounded-md border p-3" data-testid="channel-calls">
      <PhoneCall className="mt-0.5 h-5 w-5 text-primary" />
      <div className="flex-1 space-y-1">
        <label htmlFor={`calls-${channelId}`} className="text-sm font-medium">{t("calls.settingsTitle")}</label>
        <p className="text-xs text-muted-foreground">{t("calls.settingsDesc")}</p>
      </div>
      <Switch id={`calls-${channelId}`} checked={on} disabled={busy} onCheckedChange={change} />
    </div>
  );
}
