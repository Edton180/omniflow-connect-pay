/**
 * Caminho de arquivo enviado pelo usuário, sempre dentro da pasta da empresa (ou do
 * próprio usuário, quando ainda não há empresa) e com nome único. Assim os arquivos
 * de cada empresa ficam juntos (backup, exclusão de dados/LGPD) e dois envios no
 * mesmo instante não disputam o mesmo nome.
 */
export function mediaPath(owner: string | null | undefined, subfolder: string, ext: string): string {
  const now = new Date();
  const month = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, "0")}`;
  const safeExt = (ext || "bin").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8) || "bin";
  const id = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return [owner || "geral", subfolder, month, `${id}.${safeExt}`].filter(Boolean).join("/");
}
