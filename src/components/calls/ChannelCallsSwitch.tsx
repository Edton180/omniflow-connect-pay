/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Liga ou desliga as chamadas de voz e vídeo de um canal da API WhatsApp BOB (administrador).
 * Ligar reconecta a instância na BOB com a mesma sessão; não precisa ler o QR Code de novo.
 * Também liga a gravação do áudio (guardada na ligação) e a transcrição com a chave de IA da empresa.
 */
import { useCallback, useEffect, useState } from "react";
import { PhoneCall } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { api } from "@/lib/api";
import { useLanguage } from "@/hooks/useLanguage";
import { useCalls } from "./CallsProvider";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { db } from "@/lib/db";
import { CallMenusDialog, loadCallMenus, type CallMenu } from "./CallMenusDialog";

export function ChannelCallsSwitch({ channelId, enabled, onChanged }: { channelId: string; enabled: boolean; onChanged?: () => void }) {
  const { t } = useLanguage();
  const calls = useCalls();
  const [on, setOn] = useState(enabled);
  const [busy, setBusy] = useState(false);
  const [members, setMembers] = useState<{ id: string; full_name: string | null }[]>([]);
  // Lista vazia = todos os atendentes recebem
  const [agents, setAgents] = useState<string[]>([]);
  const [savingAgents, setSavingAgents] = useState(false);
  const [rec, setRec] = useState({ record: false, transcribe: false, can_transcribe: false });
  const [savingRec, setSavingRec] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [menus, setMenus] = useState<CallMenu[]>([]);
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [menusOpen, setMenusOpen] = useState(false);

  const loadAgents = useCallback(async () => {
    try {
      const res = await api<{ agents?: string[]; members?: { id: string; full_name: string | null }[]; record?: boolean; transcribe?: boolean; can_transcribe?: boolean; menu_id?: string | null }>(`/channels/${channelId}/whatsapp-bob/calls`);
      setMembers(res.members || []);
      setAgents(res.agents || []);
      setRec({ record: !!res.record, transcribe: !!res.transcribe, can_transcribe: !!res.can_transcribe });
      setMenuId(res.menu_id ?? null);
      setLoaded(true);
      const { data } = await db.from("channels").select("tenant_id").eq("id", channelId).single();
      const tid = (data as { tenant_id?: string } | null)?.tenant_id ?? null;
      setTenantId(tid);
      if (tid) setMenus(await loadCallMenus(tid));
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

  const saveRec = async (patch: { record?: boolean; transcribe?: boolean }) => {
    setSavingRec(true);
    try {
      const res = await api<{ record?: boolean; transcribe?: boolean }>(`/channels/${channelId}/whatsapp-bob/calls`, { method: "PUT", body: patch });
      setRec((r) => ({ ...r, record: !!res.record, transcribe: !!res.transcribe }));
      toast.success(t("settings.saved"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setSavingRec(false);
    }
  };

  const saveMenu = async (value: string) => {
    const next = value === "none" ? null : value;
    try {
      const res = await api<{ menu_id?: string | null }>(`/channels/${channelId}/whatsapp-bob/calls`, { method: "PUT", body: { menu_id: next } });
      setMenuId(res.menu_id ?? null);
      toast.success(t("settings.saved"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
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
      {on && loaded && (
        <div className="mt-3 space-y-3 border-t pt-3" data-testid="channel-calls-recording">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-0.5">
              <label htmlFor={`calls-rec-${channelId}`} className="text-sm font-medium">{t("calls.officialRecord")}</label>
              <p className="text-xs text-muted-foreground">{t("calls.bobRecordDesc")}</p>
            </div>
            <Switch id={`calls-rec-${channelId}`} checked={rec.record} disabled={savingRec} onCheckedChange={(v) => saveRec({ record: v })} />
          </div>
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-0.5">
              <label htmlFor={`calls-tr-${channelId}`} className="text-sm font-medium">{t("calls.officialTranscribe")}</label>
              <p className="text-xs text-muted-foreground">{rec.can_transcribe ? t("calls.bobTranscribeDesc") : t("calls.bobTranscribeNeedsKey")}</p>
            </div>
            <Switch id={`calls-tr-${channelId}`} checked={rec.transcribe} disabled={savingRec || !rec.record || (!rec.can_transcribe && !rec.transcribe)} onCheckedChange={(v) => saveRec({ transcribe: v })} />
          </div>
          <div className="space-y-1" data-testid="channel-calls-menu">
            <p className="text-sm font-medium">{t("calls.menuTitle")}</p>
            <p className="text-xs text-muted-foreground">{t("calls.menuDesc")}</p>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={menuId ?? "none"} onValueChange={saveMenu}>
                <SelectTrigger className="w-56"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t("calls.menuNone")}</SelectItem>
                  {menus.map((m) => <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>)}
                </SelectContent>
              </Select>
              {tenantId && <Button type="button" size="sm" variant="outline" onClick={() => setMenusOpen(true)}>{t("calls.menusManage")}</Button>}
            </div>
            {tenantId && <CallMenusDialog tenantId={tenantId} open={menusOpen} onOpenChange={setMenusOpen} onChanged={setMenus} />}
          </div>
        </div>
      )}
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
