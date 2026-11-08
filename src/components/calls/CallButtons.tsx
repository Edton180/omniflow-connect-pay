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

export function CallButtons({ channelId, phone }: { channelId?: string | null; phone?: string | null }) {
  const calls = useCalls();
  const { t } = useLanguage();
  const digits = (phone || "").replace(/\D/g, "");
  if (!calls || !channelId || !digits || !calls.canCall(channelId)) return null;
  const off = calls.busy || !!calls.active;
  return (
    <div className="flex items-center gap-1">
      <Button variant="outline" size="icon" disabled={off} onClick={() => calls.start(channelId, digits, false)} aria-label={t("calls.voiceCall")} title={t("calls.voiceCall")}>
        <Phone className="h-4 w-4" />
      </Button>
      <Button variant="outline" size="icon" disabled={off} onClick={() => calls.start(channelId, digits, true)} aria-label={t("calls.videoCall")} title={t("calls.videoCall")}>
        <Video className="h-4 w-4" />
      </Button>
    </div>
  );
}
