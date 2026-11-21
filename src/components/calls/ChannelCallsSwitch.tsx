/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Liga ou desliga as chamadas de voz e vídeo de um canal da API WhatsApp BOB (administrador).
 * Ligar reconecta a instância na BOB com a mesma sessão; não precisa ler o QR Code de novo.
 */
import { useCallback, useEffect, useState } from "react";
import { PhoneCall } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { api } from "@/lib/api";
import { useLanguage } from "@/hooks/useLanguage";
import { useCalls } from "./CallsProvider";

export function ChannelCallsSwitch({ channelId, enabled, onChanged }: { channelId: string; enabled: boolean; onChanged?: () => void }) {
  const { t } = useLanguage();
  const calls = useCalls();
  const [on, setOn] = useState(enabled);
  const [busy, setBusy] = useState(false);
  const [members, setMembers] = useState<{ id: string; full_name: string | null }[]>([]);
  // Lista vazia = todos os atendentes recebem
  const [agents, setAgents] = useState<string[]>([]);
  const [savingAgents, setSavingAgents] = useState(false);

  const loadAgents = useCallback(async () => {
    try {
      const res = await api<{ agents?: string[]; members?: { id: string; full_name: string | null }[] }>(`/channels/${channelId}/whatsapp-bob/calls`);
      setMembers(res.members || []);
      setAgents(res.agents || []);
    } catch {
      /* quem não é administrador não vê a lista */
    }
  }, [channelId]);

  useEffect(() => {
    if (on) loadAgents();
  }, [on, loadAgents]);

  const saveAgents = async (next: string[]) => {
    const before = agents;
    setAgents(next);
    setSavingAgents(true);
    try {
      const res = await api<{ agents?: string[] }>(`/channels/${channelId}/whatsapp-bob/calls`, { method: "PUT", body: { agents: next } });
      setAgents(res.agents || []);
      await calls?.refreshChannels();
    } catch (e) {
      setAgents(before);
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setSavingAgents(false);
    }
  };

  const toggleAgent = (id: string, checked: boolean) => {
    // Com "todos" marcado a lista está vazia: desmarcar alguém vira "todos menos ele"
    const current = agents.length ? agents : members.map((m) => m.id);
    const next = checked ? [...new Set([...current, id])] : current.filter((a) => a !== id);
    if (!next.length) return toast.error(t("calls.agentsNeedOne"));
    saveAgents(next.length === members.length ? [] : next);
  };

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
    <div className="rounded-md border p-3" data-testid="channel-calls">
      <div className="flex items-start gap-3">
        <PhoneCall className="mt-0.5 h-5 w-5 text-primary" />
        <div className="flex-1 space-y-1">
          <label htmlFor={`calls-${channelId}`} className="text-sm font-medium">{t("calls.settingsTitle")}</label>
          <p className="text-xs text-muted-foreground">{t("calls.settingsDesc")}</p>
        </div>
        <Switch id={`calls-${channelId}`} checked={on} disabled={busy} onCheckedChange={change} />
      </div>
      {on && members.length > 0 && (
        <div className="mt-3 space-y-2 border-t pt-3" data-testid="channel-calls-agents">
          <p className="text-sm font-medium">{t("calls.agentsTitle")}</p>
          <p className="text-xs text-muted-foreground">{t("calls.agentsDesc")}</p>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={agents.length === 0} disabled={savingAgents || agents.length === 0} onCheckedChange={(v) => v && saveAgents([])} />
            {t("calls.agentsAll")}
          </label>
          <div className="max-h-40 space-y-1 overflow-y-auto pl-1">
            {members.map((m) => (
              <label key={m.id} className="flex items-center gap-2 text-sm">
                <Checkbox checked={agents.length === 0 || agents.includes(m.id)} disabled={savingAgents} onCheckedChange={(v) => toggleAgent(m.id, !!v)} />
                <span className="truncate">{m.full_name || m.id.slice(0, 8)}</span>
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
