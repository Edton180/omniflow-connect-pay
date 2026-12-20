/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Botões de ligar (voz e vídeo) no atendimento, para canais da API WhatsApp BOB com
 * chamadas ligadas.
 */
import { Phone, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/hooks/useLanguage";
import { useCalls } from "./CallsProvider";

export function CallButtons({ channelId, phone, tenantId }: { channelId?: string | null; phone?: string | null; tenantId?: string | null }) {
  const calls = useCalls();
  const { t } = useLanguage();
  const digits = (phone || "").replace(/\D/g, "");
  if (!calls || !digits) return null;
  // Conversa de um canal que não faz chamadas (outro WhatsApp, Instagram...): liga pelo canal da
  // API WhatsApp BOB da mesma empresa que tem as chamadas ligadas.
  const via = channelId && calls.canCall(channelId)
    ? channelId
    : calls.channels.find((c) => c.calls_enabled && (!tenantId || c.tenant_id === tenantId))?.id;
  if (!via) return null;
  const off = calls.busy || !!calls.active;
  return (
    <div className="flex items-center gap-1">
      <Button variant="outline" size="icon" disabled={off} onClick={() => calls.start(via, digits, false)} aria-label={t("calls.voiceCall")} title={t("calls.voiceCall")}>
        <Phone className="h-4 w-4" />
      </Button>
      <Button variant="outline" size="icon" disabled={off} onClick={() => calls.start(via, digits, true)} aria-label={t("calls.videoCall")} title={t("calls.videoCall")}>
        <Video className="h-4 w-4" />
      </Button>
    </div>
  );
}
