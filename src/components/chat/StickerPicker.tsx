/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Emojis e figurinhas. Na aba Figurinhas o atendente envia uma imagem como figurinha do WhatsApp
 * (ou reenvia uma recebida/enviada antes). O servidor manda pelo endpoint de figurinha de cada
 * API: Evolution Go /send/sticker, Z-API /send-sticker, WhatsApp oficial type=sticker e Telegram
 * sendSticker; nos canais sem figurinha vai como imagem.
 */
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Loader2, Smile, Sticker, Upload } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { db, ownFolder } from "@/lib/db";
import { toast } from "sonner";

interface StickerPickerProps {
  onStickerSelect: (emoji: string) => void;
  /** Atendimento aberto: liga a aba Figurinhas (envio direto pelo canal). */
  ticketId?: string;
  tenantId?: string | null;
  senderId?: string;
  onStickerSent?: () => void;
}

const EMOJIS = {
  emojis: ["👍", "❤️", "😂", "😊", "🎉", "🔥", "⭐", "✅", "👏", "🙏", "💯", "🚀"],
  reactions: ["😀", "😃", "😄", "😁", "😆", "😅", "🤣", "😂", "🙂", "😉", "😊", "😇"],
  gestures: ["👋", "🤚", "✋", "🖐️", "👌", "✌️", "🤞", "🤟", "🤘", "👍", "👎", "✊"],
  symbols: ["💙", "💚", "💛", "🧡", "💜", "🖤", "🤍", "🤎", "💔", "❤️‍🔥", "❤️‍🩹", "💝"],
};

const STICKER_TYPES = ["image/webp", "image/png", "image/jpeg", "image/gif"];

export function StickerPicker({ onStickerSelect, ticketId, tenantId, senderId, onStickerSent }: StickerPickerProps) {
  const [open, setOpen] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const stickers = !!ticketId;

  useEffect(() => {
    if (!open || !stickers) return;
    const q = db.from("messages").select("media_url").eq("media_type", "sticker").not("media_url", "is", null)
      .order("created_at", { ascending: false }).limit(60);
    q.then(({ data }) => {
      const urls = Array.from(new Set<string>((data || []).map((m: { media_url: string }) => m.media_url))).slice(0, 24);
      setRecent(urls);
    });
  }, [open, stickers]);

  const sendSticker = async (url: string) => {
    if (!ticketId) return;
    setBusy(true);
    try {
      const { error } = await db.from("messages").insert({
        ticket_id: ticketId,
        sender_id: senderId,
        content: "[Figurinha]",
        is_from_contact: false,
        media_url: url,
        media_type: "sticker",
        status: "sending",
      });
      if (error) throw error;
      await db.from("tickets").update({ last_message: "[Figurinha]", updated_at: new Date().toISOString() }).eq("id", ticketId);
      setOpen(false);
      onStickerSent?.();
    } catch (e: any) {
      toast.error(e?.message || "Não foi possível enviar a figurinha");
    } finally {
      setBusy(false);
    }
  };

  const upload = async (file: File) => {
    if (!STICKER_TYPES.includes(file.type)) {
      toast.error("Use uma imagem WEBP, PNG, JPG ou GIF.");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error("A figurinha deve ter no máximo 2 MB.");
      return;
    }
    setBusy(true);
    const ext = file.name.split(".").pop()?.toLowerCase() || "webp";
    const path = `${tenantId || (await ownFolder())}/figurinhas/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error } = await db.storage.from("ticket-media").upload(path, file);
    if (error) {
      setBusy(false);
      toast.error(error.message);
      return;
    }
    const { data } = db.storage.from("ticket-media").getPublicUrl(path);
    await sendSticker(data.publicUrl);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" title={stickers ? "Emojis e figurinhas" : "Emojis"}>
          <Smile className="h-5 w-5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[min(22rem,calc(100vw-2rem))]">
        <Tabs defaultValue="emojis">
          <TabsList className={`grid w-full ${stickers ? "grid-cols-5" : "grid-cols-4"}`}>
            <TabsTrigger value="emojis">😊</TabsTrigger>
            <TabsTrigger value="reactions">😂</TabsTrigger>
            <TabsTrigger value="gestures">👋</TabsTrigger>
            <TabsTrigger value="symbols">❤️</TabsTrigger>
            {stickers && <TabsTrigger value="stickers" title="Figurinhas"><Sticker className="h-4 w-4" /></TabsTrigger>}
          </TabsList>

          {Object.entries(EMOJIS).map(([category, list]) => (
            <TabsContent key={category} value={category} className="mt-4">
              <div className="grid grid-cols-6 gap-2">
                {list.map((emoji) => (
                  <Button key={emoji} variant="ghost" className="h-10 w-10 text-2xl" onClick={() => { onStickerSelect(emoji); setOpen(false); }}>
                    {emoji}
                  </Button>
                ))}
              </div>
            </TabsContent>
          ))}

          {stickers && (
            <TabsContent value="stickers" className="mt-4 space-y-3">
              <input
                ref={fileRef}
                type="file"
                accept={STICKER_TYPES.join(",")}
                className="hidden"
                onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) upload(f); }}
              />
              <Button variant="outline" className="w-full" disabled={busy} onClick={() => fileRef.current?.click()}>
                {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
                Enviar imagem como figurinha
              </Button>
              {recent.length > 0 ? (
                <div className="grid grid-cols-4 gap-2 max-h-60 overflow-y-auto">
                  {recent.map((url) => (
                    <button
                      key={url}
                      type="button"
                      disabled={busy}
                      onClick={() => sendSticker(url)}
                      className="aspect-square rounded-md border bg-muted/40 p-1 hover:border-primary disabled:opacity-50"
                      title="Enviar esta figurinha"
                    >
                      <img src={url} alt="Figurinha" className="h-full w-full object-contain" loading="lazy" />
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">As figurinhas recebidas e enviadas aparecem aqui para reenviar com um clique.</p>
              )}
            </TabsContent>
          )}
        </Tabs>
      </PopoverContent>
    </Popover>
  );
}
