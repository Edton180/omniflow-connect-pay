/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Menus de voz das ligações (API WhatsApp BOB): saudação tocada enquanto a equipe não atende,
 * tempo de espera, mensagem de indisponível (áudio) e mensagem mandada na conversa depois.
 * O áudio vem de um arquivo ou é criado com IA a partir do texto.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Pencil, Plus, Sparkles, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { db } from "@/lib/db";
import { api } from "@/lib/api";
import { useLanguage } from "@/hooks/useLanguage";

export type CallMenu = {
  id: string;
  name: string;
  greeting_text: string | null;
  greeting_audio_url: string | null;
  unavailable_text: string | null;
  unavailable_audio_url: string | null;
  wait_seconds: number;
  chat_message: string | null;
};

const EMPTY: Omit<CallMenu, "id"> = {
  name: "", greeting_text: "", greeting_audio_url: null, unavailable_text: "", unavailable_audio_url: null, wait_seconds: 45, chat_message: "",
};

export const MAX_CALL_MENUS = 10;

export async function loadCallMenus(tenantId: string): Promise<CallMenu[]> {
  const { data } = await db.from("call_menus").select("*").eq("tenant_id", tenantId).order("name");
  return (data as CallMenu[]) || [];
}

function AudioField({ label, text, url, tenantId, onText, onUrl, testId }: {
  label: string; text: string; url: string | null; tenantId: string; testId: string;
  onText: (v: string) => void; onUrl: (v: string | null) => void;
}) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState<"ai" | "file" | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const speak = async () => {
    setBusy("ai");
    try {
      const res = await api<{ url: string }>("/calls/menus/speech", { method: "POST", body: { text, tenant_id: tenantId } });
      onUrl(res.url);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const upload = async (f: File) => {
    if (f.size > 8 * 1024 * 1024) return toast.error(t("calls.menuAudioTooBig"));
    setBusy("file");
    const path = `call-menus/${tenantId}/${Date.now()}.${f.name.split(".").pop() || "mp3"}`;
    const { error } = await db.storage.from("ticket-media").upload(path, f, { upsert: true, contentType: f.type });
    setBusy(null);
    if (error) return toast.error(error.message);
    onUrl(db.storage.from("ticket-media").getPublicUrl(path).data.publicUrl);
  };

  return (
    <div className="space-y-2 rounded-md border p-3" data-testid={testId}>
      <Label>{label}</Label>
      <Textarea value={text} maxLength={500} rows={3} onChange={(e) => onText(e.target.value)} placeholder={t("calls.menuTextPlaceholder")} />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="outline" disabled={!!busy || !text.trim()} onClick={speak}>
          {busy === "ai" ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Sparkles className="mr-1 h-4 w-4" />}{t("calls.menuAi")}
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={!!busy} onClick={() => file.current?.click()}>
          {busy === "file" ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Upload className="mr-1 h-4 w-4" />}{t("calls.menuUpload")}
        </Button>
        <input ref={file} type="file" accept="audio/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
        {url && <Button type="button" size="sm" variant="ghost" onClick={() => onUrl(null)}>{t("calls.menuRemoveAudio")}</Button>}
      </div>
      {url ? <audio controls src={url} className="h-9 w-full" /> : <p className="text-xs text-muted-foreground">{t("calls.menuNoAudio")}</p>}
    </div>
  );
}

export function CallMenusDialog({ tenantId, open, onOpenChange, onChanged }: {
  tenantId: string; open: boolean; onOpenChange: (o: boolean) => void; onChanged?: (menus: CallMenu[]) => void;
}) {
  const { t } = useLanguage();
  const [menus, setMenus] = useState<CallMenu[]>([]);
  const [draft, setDraft] = useState<(Omit<CallMenu, "id"> & { id?: string }) | null>(null);
  const [saving, setSaving] = useState(false);

  const reload = useCallback(async () => {
    const list = await loadCallMenus(tenantId);
    setMenus(list);
    onChanged?.(list);
  }, [tenantId, onChanged]);

  useEffect(() => {
    if (open) reload();
  }, [open, reload]);

  const save = async () => {
    if (!draft) return;
    if (!draft.name.trim()) return toast.error(t("calls.menuNeedsName"));
    if (!draft.greeting_audio_url && !draft.unavailable_audio_url) return toast.error(t("calls.menuNeedsAudio"));
    setSaving(true);
    const row = { ...draft, name: draft.name.trim(), wait_seconds: Math.max(10, Math.min(300, Number(draft.wait_seconds) || 45)) };
    const { id, ...fields } = row;
    const { error } = id
      ? await db.from("call_menus").update(fields).eq("id", id)
      : await db.from("call_menus").insert({ ...fields, tenant_id: tenantId });
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success(t("settings.saved"));
    setDraft(null);
    reload();
  };

  const remove = async (m: CallMenu) => {
    if (!window.confirm(t("calls.menuDeleteConfirm").replace("{name}", m.name))) return;
    const { error } = await db.from("call_menus").delete().eq("id", m.id);
    if (error) return toast.error(error.message);
    reload();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto" data-testid="call-menus">
        <DialogHeader>
          <DialogTitle>{t("calls.menusTitle")}</DialogTitle>
          <DialogDescription>{t("calls.menusDesc")}</DialogDescription>
        </DialogHeader>
        {draft ? (
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="menu-name">{t("calls.menuName")}</Label>
              <Input id="menu-name" value={draft.name} maxLength={80} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder={t("calls.menuNamePlaceholder")} />
            </div>
            <AudioField testId="menu-greeting" label={t("calls.menuGreeting")} text={draft.greeting_text || ""} url={draft.greeting_audio_url} tenantId={tenantId}
              onText={(v) => setDraft((d) => d && { ...d, greeting_text: v })} onUrl={(v) => setDraft((d) => d && { ...d, greeting_audio_url: v })} />
            <div className="space-y-1">
              <Label htmlFor="menu-wait">{t("calls.menuWait")}</Label>
              <Input id="menu-wait" type="number" min={10} max={300} className="w-32" value={draft.wait_seconds} onChange={(e) => setDraft({ ...draft, wait_seconds: Number(e.target.value) })} />
              <p className="text-xs text-muted-foreground">{t("calls.menuWaitDesc")}</p>
            </div>
            <AudioField testId="menu-unavailable" label={t("calls.menuUnavailable")} text={draft.unavailable_text || ""} url={draft.unavailable_audio_url} tenantId={tenantId}
              onText={(v) => setDraft((d) => d && { ...d, unavailable_text: v })} onUrl={(v) => setDraft((d) => d && { ...d, unavailable_audio_url: v })} />
            <div className="space-y-1">
              <Label htmlFor="menu-chat">{t("calls.menuChat")}</Label>
              <Textarea id="menu-chat" rows={3} maxLength={1000} value={draft.chat_message || ""} onChange={(e) => setDraft({ ...draft, chat_message: e.target.value })} placeholder={t("calls.menuChatPlaceholder")} />
              <p className="text-xs text-muted-foreground">{t("calls.menuChatDesc")}</p>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setDraft(null)}>{t("common.cancel")}</Button>
              <Button onClick={save} disabled={saving}>{saving && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}{t("common.save")}</Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="space-y-2">
            {menus.length === 0 && <p className="text-sm text-muted-foreground">{t("calls.menusEmpty")}</p>}
            {menus.map((m) => (
              <div key={m.id} className="flex items-center gap-2 rounded-md border p-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{m.name}</p>
                  <p className="truncate text-xs text-muted-foreground">{m.greeting_text || m.unavailable_text || ""}</p>
                </div>
                <Button size="icon" variant="ghost" aria-label={t("common.edit")} onClick={() => setDraft({ ...m })}><Pencil className="h-4 w-4" /></Button>
                <Button size="icon" variant="ghost" aria-label={t("common.delete")} onClick={() => remove(m)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
              </div>
            ))}
            <Button variant="outline" disabled={menus.length >= MAX_CALL_MENUS} onClick={() => setDraft({ ...EMPTY })}>
              <Plus className="mr-1 h-4 w-4" />{t("calls.menuNew")}
            </Button>
            {menus.length >= MAX_CALL_MENUS && <p className="text-xs text-muted-foreground">{t("calls.menusLimit")}</p>}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
