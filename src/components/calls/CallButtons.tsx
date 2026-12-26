/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Botões de ligar no atendimento. Canais da API WhatsApp BOB: voz e vídeo. WhatsApp oficial:
 * só voz, e o cliente precisa ter deixado receber ligações ("Podemos te ligar?").
 */
import { Phone, PhoneCall, Video } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { api } from "@/lib/api";
import { useLanguage } from "@/hooks/useLanguage";
import { useCalls } from "./CallsProvider";

interface Props {
  channelId?: string | null;
  phone?: string | null;
  tenantId?: string | null;
  contactId?: string | null;
  ticketId?: string | null;
}

export function CallButtons({ channelId, phone, tenantId, contactId, ticketId }: Props) {
  const calls = useCalls();
  const { t } = useLanguage();
  const digits = (phone || "").replace(/\D/g, "");
  if (!calls || !digits) return null;
  // Conversa de um canal que não faz chamadas (outro WhatsApp, Instagram...): liga pelo canal da
  // API WhatsApp BOB da mesma empresa que tem as chamadas ligadas.
  const via = channelId && calls.canCall(channelId)
    ? channelId
    : calls.channels.find((c) => c.calls_enabled && c.provider !== "meta" && (!tenantId || c.tenant_id === tenantId))?.id;
  if (!via) return null;
  const off = calls.busy || !!calls.active;
  const official = calls.channels.find((c) => c.id === via)?.provider === "meta";

  if (official) {
    const callOfficial = async () => {
      if (contactId) {
        const p = await api<{ can_call: boolean }>(`/calls/permission?channel_id=${via}&contact_id=${contactId}`).catch(() => null);
        if (p && !p.can_call) return toast.error(t("calls.noPermission"));
      }
      calls.start(via, digits, false);
    };
    const ask = async () => {
      if (!contactId) return;
      try {
        const p = await api<{ can_request: boolean }>(`/calls/permission?channel_id=${via}&contact_id=${contactId}`).catch(() => null);
        if (p && !p.can_request) return toast.error(t("calls.cannotAskYet"));
        await api("/calls/permission", { method: "POST", body: { channel_id: via, contact_id: contactId, ticket_id: ticketId } });
        toast.success(t("calls.permissionSent"));
      } catch (e) {
        toast.error(e instanceof Error ? e.message : String(e));
      }
    };
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon" disabled={off} aria-label={t("calls.voiceCall")} title={t("calls.voiceCall")}>
            <Phone className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={callOfficial}><Phone className="mr-2 h-4 w-4" />{t("calls.voiceCall")}</DropdownMenuItem>
          {contactId && <DropdownMenuItem onClick={ask}><PhoneCall className="mr-2 h-4 w-4" />{t("calls.askPermission")}</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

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
