import { useRef, useState } from "react";
import { Copy, ImagePlus, Loader2, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { db } from "@/lib/db";
import { BRANDING_CHANGED } from "@/hooks/useBranding";
import omniflowLogo from "@/assets/omniflow-logo.png";

interface Props {
  tenantId: string;
  slug: string | null;
  name: string;
  logoUrl: string;
  fiscalLogoUrl: string;
  onChange: (patch: { logo_url?: string; fiscal_logo_url?: string }) => void;
}

type Kind = "logo_url" | "fiscal_logo_url";

/** Logo da nota fiscal: PNG de até 200x200, que é o que o provedor aceita. */
async function notaPng(image: Blob): Promise<string> {
  const img = await createImageBitmap(image);
  const scale = Math.min(1, 200 / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/png").split(",")[1];
}

/**
 * Sua marca: a empresa põe a própria logo e a equipe dela passa a ver a logo e o nome no menu,
 * na barra de cima, na aba do navegador e num endereço de login próprio. Sem logo, segue a do sistema.
 * A nota fiscal pode ter uma logo própria; vazia, usa a da empresa.
 */
export function CompanyBrandCard({ tenantId, slug, name, logoUrl, fiscalLogoUrl, onChange }: Props) {
  const inputs = { logo_url: useRef<HTMLInputElement>(null), fiscal_logo_url: useRef<HTMLInputElement>(null) };
  const [busy, setBusy] = useState<Kind | null>(null);
  const loginUrl = slug ? `${window.location.origin}/entrar/${slug}` : null;

  // A nota fiscal sai pelo provedor: manda a logo que vale para a nota (sem emissão ativa, não faz nada)
  const sendToNota = async (png: string | null) => {
    const { data } = await db.functions.invoke("pdv", { body: { action: "fiscal_logo", tenant_id: tenantId, png } });
    const result = data?.logo as { ok: boolean | null; message: string } | undefined;
    if (result?.ok === false) toast.warning(result.message, { duration: 12000 });
    else if (result?.ok) toast.success(result.message);
    else if (result) toast.info(`${result.message} Quando ativar a nota fiscal, use "Enviar à nota".`, { duration: 12000 });
  };
  // Manda de novo a logo que a nota usa (ex.: a nota fiscal foi ativada depois de salvar a logo)
  const resend = async () => {
    setBusy("fiscal_logo_url");
    try {
      const png = await pngFromUrl(fiscalLogoUrl || logoUrl);
      if (png) await sendToNota(png);
      else toast.error("Não consegui ler a logo. Envie a imagem de novo.");
    } finally {
      setBusy(null);
    }
  };
  const pngFromUrl = (url: string) => fetch(url).then((r) => r.blob()).then(notaPng).catch(() => null);

  const save = async (kind: Kind, url: string | null, file: File | null) => {
    const { error } = await db.from("tenants").update({ [kind]: url }).eq("id", tenantId);
    if (error) throw error;
    onChange({ [kind]: url ?? "" });
    if (kind === "logo_url") {
      window.dispatchEvent(new Event(BRANDING_CHANGED));
      // A logo da empresa só vai para a nota quando a nota não tem logo própria
      if (!fiscalLogoUrl) await sendToNota(file ? await notaPng(file).catch(() => null) : null);
    } else {
      await sendToNota(file ? await notaPng(file).catch(() => null) : logoUrl ? await pngFromUrl(logoUrl) : null);
    }
  };

  const upload = async (kind: Kind, file: File) => {
    if (!file.type.startsWith("image/")) return toast.error("Escolha uma imagem (PNG, JPG, WEBP ou SVG).");
    if (file.size > 2 * 1024 * 1024) return toast.error("A logo pode ter no máximo 2 MB.");
    setBusy(kind);
    try {
      // Nome novo a cada envio, para o navegador não mostrar a logo antiga guardada
      const path = `${tenantId}/${kind === "logo_url" ? "logo" : "logo-nota"}-${Date.now()}.${file.name.split(".").pop()?.toLowerCase() || "png"}`;
      const { error } = await db.storage.from("tenant-logos").upload(path, file, { upsert: true });
      if (error) throw error;
      await save(kind, db.storage.from("tenant-logos").getPublicUrl(path).data.publicUrl, file);
      toast.success(kind === "logo_url" ? "Logo salva. A equipe já vê a marca da empresa." : "Logo da nota fiscal salva.");
    } catch (e) {
      toast.error("Não deu para salvar a logo: " + (e as Error).message);
    } finally {
      setBusy(null);
      const el = inputs[kind].current;
      if (el) el.value = "";
    }
  };

  const remove = async (kind: Kind) => {
    setBusy(kind);
    try {
      await save(kind, null, null);
      toast.success(kind === "logo_url" ? "Logo removida. A equipe volta a ver a marca do sistema." : "A nota fiscal volta a usar a logo da empresa.");
    } catch (e) {
      toast.error("Não deu para remover a logo: " + (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const picker = (kind: Kind, url: string) => (
    <>
      <input ref={inputs[kind]} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" onChange={(e) => e.target.files?.[0] && upload(kind, e.target.files[0])} />
      <Button type="button" variant="outline" disabled={busy !== null} onClick={() => inputs[kind].current?.click()}>
        {busy === kind ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ImagePlus className="mr-2 h-4 w-4" />}
        {url ? "Trocar logo" : "Enviar logo"}
      </Button>
      {url && (
        <Button type="button" variant="ghost" disabled={busy !== null} onClick={() => remove(kind)}>
          <Trash2 className="mr-2 h-4 w-4" />Remover
        </Button>
      )}
    </>
  );

  return (
    <div className="space-y-4 rounded-lg border p-4">
      <div>
        <p className="font-medium">Sua marca</p>
        <p className="text-sm text-muted-foreground">
          Opcional. Com a logo, a sua equipe vê a logo e o nome da empresa no menu, na barra de cima e na aba do navegador. Só as contas desta empresa veem. A logo também sai no comprovante e, com a emissão fiscal ligada, na nota fiscal (que pode ter uma logo própria).
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        {/* Prévia do topo do menu, como a equipe vai ver */}
        <div className="flex min-w-[14rem] items-center gap-3 rounded-lg border bg-background px-3 py-2">
          <img src={logoUrl || omniflowLogo} alt="" className="h-8 w-8 shrink-0 rounded-lg object-contain" />
          <span className="truncate text-sm font-bold">{logoUrl ? name || "Nome da empresa" : "OmniFlow"}</span>
        </div>
        {picker("logo_url", logoUrl)}
      </div>
      <p className="text-xs text-muted-foreground">O nome mostrado é o "Nome da empresa" acima. Imagem quadrada, até 2 MB.</p>

      <div className="flex flex-wrap items-center gap-4 border-t pt-4">
        <div className="min-w-[14rem]">
          <p className="text-sm font-medium">Logo da nota fiscal</p>
          <p className="text-xs text-muted-foreground">Opcional. Vazia, a nota usa a logo da empresa.</p>
        </div>
        <img src={fiscalLogoUrl || logoUrl || omniflowLogo} alt="" className={`h-12 w-12 rounded border bg-white object-contain p-1 ${fiscalLogoUrl || logoUrl ? "" : "opacity-40"}`} />
        {picker("fiscal_logo_url", fiscalLogoUrl)}
        {(fiscalLogoUrl || logoUrl) && (
          <Button type="button" variant="ghost" disabled={busy !== null} onClick={resend}>
            <Send className="mr-2 h-4 w-4" />Enviar à nota
          </Button>
        )}
      </div>

      {logoUrl && loginUrl && (
        <div className="flex flex-wrap items-center gap-2 rounded-md bg-muted/50 p-3 text-sm">
          <span className="text-muted-foreground">Login com a sua marca:</span>
          <code className="break-all">{loginUrl}</code>
          <Button type="button" size="sm" variant="ghost" onClick={() => navigator.clipboard.writeText(loginUrl).then(() => toast.success("Endereço copiado."))}>
            <Copy className="mr-1 h-3.5 w-3.5" />Copiar
          </Button>
        </div>
      )}
    </div>
  );
}
