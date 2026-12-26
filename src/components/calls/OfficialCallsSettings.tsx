/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Ligações pelo WhatsApp oficial (Calling API da Meta), por canal: liga no número, gravação e
 * transcrição da Meta, esconder o botão de ligar, horário e quem recebe (administrador).
 */
import { useCallback, useEffect, useState } from "react";
import { PhoneCall } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { api } from "@/lib/api";
import { useLanguage } from "@/hooks/useLanguage";
import { useCalls } from "./CallsProvider";

interface Settings {
  enabled: boolean;
  record: boolean;
  transcribe: boolean;
  hide_icon: boolean;
  hours: boolean;
  agents: string[];
  members: { id: string; full_name: string | null }[];
}

type Flag = "enabled" | "record" | "transcribe" | "hide_icon" | "hours";

export function OfficialCallsSettings({ channelId }: { channelId: string }) {
  const { t } = useLanguage();
  const tr = (k: string) => t(`calls.${k}`);
  const calls = useCalls();
  const [s, setS] = useState<Settings | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setS(await api<Settings>(`/channels/${channelId}/whatsapp-official/calls`));
    } catch {
      setS(null); // só o administrador da empresa configura
    }
  }, [channelId]);

  useEffect(() => {
    load();
  }, [load]);

  const save = async (patch: Partial<Record<Flag, boolean>> | { agents: string[] }) => {
    if (!s) return;
    const before = s;
    setS({ ...s, ...patch } as Settings);
    setBusy(true);
    try {
      await api(`/channels/${channelId}/whatsapp-official/calls`, { method: "PUT", body: patch });
      await calls?.refreshChannels();
    } catch (e) {
      setS(before);
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (!s) return null;

  const row = (flag: Flag, label: string, desc?: string, disabled = false) => (
    <div className="flex items-start justify-between gap-3">
      <div>
        <label htmlFor={`oc-${flag}`} className="text-sm font-medium">{label}</label>
        {desc && <p className="text-xs text-muted-foreground">{desc}</p>}
      </div>
      <Switch id={`oc-${flag}`} checked={s[flag]} disabled={busy || disabled} onCheckedChange={(v) => save({ [flag]: v })} />
    </div>
  );

  const toggleAgent = (id: string, checked: boolean) => {
    const current = s.agents.length ? s.agents : s.members.map((m) => m.id);
    const next = checked ? [...new Set([...current, id])] : current.filter((a) => a !== id);
    if (!next.length) return toast.error(t("calls.agentsNeedOne"));
    save({ agents: next.length === s.members.length ? [] : next });
  };

  return (
    <Card data-testid="official-calls">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><PhoneCall className="h-5 w-5 text-primary" />{tr("officialTitle")}</CardTitle>
        <CardDescription>{tr("officialDesc")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {row("enabled", tr("officialEnable"), tr("officialWebhook"))}
        {s.enabled && (
          <>
            {row("record", tr("officialRecord"), tr("officialRecordDesc"))}
            {row("transcribe", tr("officialTranscribe"), undefined, !s.record)}
            {row("hide_icon", tr("officialHideIcon"), tr("officialHideIconDesc"))}
            {row("hours", tr("officialHours"), tr("officialHoursDesc"), s.hide_icon)}
            {s.members.length > 0 && (
              <div className="space-y-2 border-t pt-3">
                <p className="text-sm font-medium">{tr("agentsTitle")}</p>
                <p className="text-xs text-muted-foreground">{tr("agentsDesc")}</p>
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox checked={s.agents.length === 0} disabled={busy || s.agents.length === 0} onCheckedChange={(v) => v && save({ agents: [] })} />
                  {tr("agentsAll")}
                </label>
                <div className="max-h-40 space-y-1 overflow-y-auto pl-1">
                  {s.members.map((m) => (
                    <label key={m.id} className="flex items-center gap-2 text-sm">
                      <Checkbox checked={s.agents.length === 0 || s.agents.includes(m.id)} disabled={busy} onCheckedChange={(v) => toggleAgent(m.id, !!v)} />
                      <span className="truncate">{m.full_name || m.id.slice(0, 8)}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
