import { useRef, useState } from "react";
import { Copy, ImagePlus, Loader2, Trash2 } from "lucide-react";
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
  onChange: (logoUrl: string) => void;
}

/** Logo da nota fiscal: PNG de até 200x200, que é o que o provedor aceita. */
async function notaPng(file: File): Promise<string> {
  const img = await createImageBitmap(file);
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
 */
export function CompanyBrandCard({ tenantId, slug, name, logoUrl, onChange }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const loginUrl = slug ? `${window.location.origin}/entrar/${slug}` : null;

  const save = async (url: string | null, png: string | null) => {
    const { error } = await db.from("tenants").update({ logo_url: url }).eq("id", tenantId);
    if (error) throw error;
    onChange(url ?? "");
    window.dispatchEvent(new Event(BRANDING_CHANGED));
    // A nota fiscal sai pelo provedor: manda a logo para lá também (sem emissão ativa, não faz nada)
    const { data } = await db.functions.invoke("pdv", { body: { action: "fiscal_logo", tenant_id: tenantId, png } });
    const result = data?.logo as { ok: boolean | null; message: string } | undefined;
    if (result?.ok === false) toast.warning(result.message, { duration: 12000 });
    else if (result?.ok) toast.success(result.message);
  };

  const upload = async (file: File) => {
    if (!file.type.startsWith("image/")) return toast.error("Escolha uma imagem (PNG, JPG, WEBP ou SVG).");
    if (file.size > 2 * 1024 * 1024) return toast.error("A logo pode ter no máximo 2 MB.");
    setBusy(true);
    try {
      // Nome novo a cada envio, para o navegador não mostrar a logo antiga guardada
      const path = `${tenantId}/logo-${Date.now()}.${file.name.split(".").pop()?.toLowerCase() || "png"}`;
      const { error } = await db.storage.from("tenant-logos").upload(path, file, { upsert: true });
      if (error) throw error;
      await save(db.storage.from("tenant-logos").getPublicUrl(path).data.publicUrl, await notaPng(file).catch(() => null));
      toast.success("Logo salva. A equipe já vê a marca da empresa.");
    } catch (e) {
      toast.error("Não deu para salvar a logo: " + (e as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await save(null, null);
      toast.success("Logo removida. A equipe volta a ver a marca do sistema.");
    } catch (e) {
      toast.error("Não deu para remover a logo: " + (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 rounded-lg border p-4">
      <div>
        <p className="font-medium">Sua marca</p>
        <p className="text-sm text-muted-foreground">
          Opcional. Com a logo, a sua equipe vê a logo e o nome da empresa no menu, na barra de cima e na aba do navegador. Só as contas desta empresa veem. A logo também sai no comprovante e, com a emissão fiscal ligada, na nota fiscal.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        {/* Prévia do topo do menu, como a equipe vai ver */}
        <div className="flex min-w-[14rem] items-center gap-3 rounded-lg border bg-background px-3 py-2">
          <img src={logoUrl || omniflowLogo} alt="" className="h-8 w-8 shrink-0 rounded-lg object-contain" />
          <span className="truncate text-sm font-bold">{logoUrl ? name || "Nome da empresa" : "OmniFlow"}</span>
        </div>
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
        <Button type="button" variant="outline" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ImagePlus className="mr-2 h-4 w-4" />}
          {logoUrl ? "Trocar logo" : "Enviar logo"}
        </Button>
        {logoUrl && (
          <Button type="button" variant="ghost" disabled={busy} onClick={remove}>
            <Trash2 className="mr-2 h-4 w-4" />Remover
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">O nome mostrado é o "Nome da empresa" acima. Imagem quadrada, até 2 MB.</p>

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
