/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Super admin › Backup: backup completo num arquivo só (banco + arquivos + manifest),
 * só do banco ou só dos arquivos; SHA-256 de cada backup; download com continuação;
 * envio em partes (funciona com limite baixo de upload); restauração de qualquer tipo
 * com cópia de segurança automática e atualização do banco para a versão instalada.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { apiRequest, db } from "@/lib/db";
import { toast } from "sonner";
import { AppLayout } from "@/components/layout/AppLayout";
import { Archive, Database, Download, FileArchive, HardDrive, History, Loader2, RefreshCw, RotateCcw, ShieldCheck, Terminal, Trash2, Upload } from "lucide-react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";

type Kind = "banco" | "arquivos" | "completo" | "codigo";
type Backup = { name: string; type: Kind; size: number; created_at: string; sha256: string | null; uploaded: boolean };
type Info = { backups: Backup[]; folder: string; free_space: number | null; keep: number; upload_max_mb: number; chunk_mb: number; schedule: Record<string, string> };

const KIND: Record<Kind, { label: string; variant: "default" | "secondary" | "outline" }> = {
  completo: { label: "Completo", variant: "default" },
  banco: { label: "Banco", variant: "secondary" },
  arquivos: { label: "Arquivos", variant: "outline" },
  codigo: { label: "Código (atualização)", variant: "outline" },
};

const size = (b: number) => (b > 1073741824 ? `${(b / 1073741824).toFixed(2)} GB` : b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

export default function SuperAdminBackup() {
  const [info, setInfo] = useState<Info | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [restore, setRestore] = useState<Backup | null>(null);
  const [confirm, setConfirm] = useState("");
  const [remove, setRemove] = useState<Backup | null>(null);
  const [upload, setUpload] = useState<{ name: string; pct: number } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const call = useCallback(async (body: Record<string, string>) => {
    const { data, error } = await db.functions.invoke("system-backup", { body });
    if (error) {
      toast.error(error.message);
      return null;
    }
    return data;
  }, []);

  const load = useCallback(async () => {
    const data = await call({ action: "list" });
    if (data) setInfo(data);
  }, [call]);

  useEffect(() => { load(); }, [load]);

  const create = async (type: "completo" | "banco" | "arquivos") => {
    setBusy(type);
    const data = await call({ action: "create", type });
    setBusy(null);
    if (data?.success) {
      toast.success(`Backup criado: ${data.name}`);
      setInfo((i) => (i ? { ...i, backups: data.backups } : i));
    }
  };

  const verify = async (b: Backup) => {
    setBusy(`v:${b.name}`);
    const data = await call({ action: "verify", name: b.name });
    setBusy(null);
    if (data) (data.ok ? toast.success : toast.error)(data.message);
  };

  const doRestore = async () => {
    if (!restore) return;
    setBusy("restore");
    const data = await call({ action: "restore", name: restore.name, confirm });
    setBusy(null);
    if (data?.success) {
      toast.success(data.message, { duration: 12000 });
      setRestore(null);
      setConfirm("");
      setInfo((i) => (i ? { ...i, backups: data.backups } : i));
    }
  };

  const doRemove = async () => {
    if (!remove) return;
    const data = await call({ action: "delete", name: remove.name });
    if (data?.success) setInfo((i) => (i ? { ...i, backups: data.backups } : i));
    setRemove(null);
  };

  /** Envia em partes; se uma parte falhar por rede, tenta de novo até 4 vezes. */
  const sendFile = async (file: File) => {
    if (!info) return;
    if (!/\.(zip|sql\.gz|sql)$/i.test(file.name)) return toast.error("Envie um backup .zip, .sql.gz ou .sql.");
    if (file.size > info.upload_max_mb * 1048576) return toast.error(`O limite de envio é ${info.upload_max_mb} MB.`);
    const chunk = Math.max(1, info.chunk_mb) * 1048576;
    const total = Math.max(1, Math.ceil(file.size / chunk));
    const id = newId();
    setUpload({ name: file.name, pct: 0 });
    for (let i = 0; i < total; i++) {
      const form = new FormData();
      form.append("upload_id", id);
      form.append("index", String(i));
      form.append("total", String(total));
      form.append("name", file.name);
      form.append("chunk", file.slice(i * chunk, (i + 1) * chunk), "parte");
      let res: { ok: boolean; status: number; json: any } | null = null;
      for (let t = 0; t < 4; t++) {
        res = await apiRequest("/backups/upload", { method: "POST", body: form });
        if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429)) break;
        await new Promise((r) => setTimeout(r, 2000 * 2 ** t));
      }
      if (!res?.ok) {
        setUpload(null);
        return toast.error(res?.json?.error || res?.json?.message || "Falha no envio.");
      }
      setUpload({ name: file.name, pct: Math.round(((i + 1) / total) * 100) });
      if (res.json?.done) {
        setUpload(null);
        setInfo((s) => (s ? { ...s, backups: res!.json.backups } : s));
        (res.json.check?.ok ? toast.success : toast.error)(`${res.json.name}: ${res.json.check?.message || "recebido"}`);
      }
    }
  };

  const last = info?.backups.find((b) => b.type === "completo" || b.type === "banco");

  return (
    <AppLayout>
      <div className="container mx-auto p-6 space-y-6 max-w-5xl">
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div>
            <h1 className="text-3xl font-bold">Backup</h1>
            <p className="text-muted-foreground">Cópias reais do banco e dos arquivos, guardadas no servidor e conferidas por SHA-256.</p>
          </div>
          <Button variant="outline" onClick={load}><RefreshCw className="h-4 w-4 mr-2" />Atualizar</Button>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <Card><CardHeader className="pb-2"><CardDescription className="flex items-center gap-1"><History className="h-4 w-4" />Último backup do banco</CardDescription></CardHeader>
            <CardContent className="text-lg font-semibold">{info ? (last ? format(new Date(last.created_at), "dd/MM/yyyy HH:mm", { locale: ptBR }) : "Nenhum ainda") : "…"}</CardContent></Card>
          <Card><CardHeader className="pb-2"><CardDescription className="flex items-center gap-1"><HardDrive className="h-4 w-4" />Espaço livre no servidor</CardDescription></CardHeader>
            <CardContent className="text-lg font-semibold">{info?.free_space != null ? size(info.free_space) : "…"}</CardContent></Card>
          <Card><CardHeader className="pb-2"><CardDescription className="flex items-center gap-1"><Database className="h-4 w-4" />Automático</CardDescription></CardHeader>
            <CardContent className="text-sm">Banco {info?.schedule?.banco || "todo dia"} · completo {info?.schedule?.completo || "semanal"} · guarda os últimos {info?.keep ?? 7} de cada tipo</CardContent></Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Gerar backup agora</CardTitle>
            <CardDescription>O completo leva banco, arquivos enviados (logos, mídias, comprovantes) e um manifest com versão e conferência. É o indicado para mudar de servidor.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button onClick={() => create("completo")} disabled={!!busy}>{busy === "completo" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Archive className="mr-2 h-4 w-4" />}Backup completo</Button>
            <Button variant="outline" onClick={() => create("banco")} disabled={!!busy}>{busy === "banco" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Database className="mr-2 h-4 w-4" />}Só o banco</Button>
            <Button variant="outline" onClick={() => create("arquivos")} disabled={!!busy}>{busy === "arquivos" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileArchive className="mr-2 h-4 w-4" />}Só os arquivos</Button>
            <Button variant="secondary" onClick={() => fileRef.current?.click()} disabled={!!busy || !!upload}><Upload className="mr-2 h-4 w-4" />Enviar backup</Button>
            <input ref={fileRef} type="file" accept=".zip,.gz,.sql" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) sendFile(f); }} />
          </CardContent>
          {upload && (
            <CardContent className="pt-0 space-y-1">
              <p className="text-sm">Enviando {upload.name}… {upload.pct}%</p>
              <Progress value={upload.pct} />
            </CardContent>
          )}
        </Card>

        <Card>
          <CardHeader><CardTitle>Backups guardados</CardTitle><CardDescription>Pasta {info?.folder}</CardDescription></CardHeader>
          <CardContent className="space-y-2">
            {!info ? <Loader2 className="h-5 w-5 animate-spin" /> : info.backups.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum backup ainda.</p> : info.backups.map((b) => (
              <div key={b.name} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge variant={KIND[b.type]?.variant || "outline"}>{KIND[b.type]?.label || b.type}</Badge>
                    {b.uploaded && <Badge variant="outline">Enviado</Badge>}
                    <span className="font-mono text-sm break-all">{b.name}</span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {format(new Date(b.created_at), "dd/MM/yyyy HH:mm", { locale: ptBR })} · {size(b.size)}
                    {b.sha256 && <> · SHA-256 <span className="font-mono" title={b.sha256}>{b.sha256.slice(0, 12)}…</span></>}
                  </p>
                </div>
                <div className="flex gap-1">
                  <Button size="sm" variant="outline" asChild><a href={`/api/backups/${encodeURIComponent(b.name)}`} download><Download className="mr-1 h-4 w-4" />Baixar</a></Button>
                  <Button size="sm" variant="outline" onClick={() => verify(b)} disabled={!!busy}>{busy === `v:${b.name}` ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <ShieldCheck className="mr-1 h-4 w-4" />}Conferir</Button>
                  {b.type !== "codigo" && <Button size="sm" variant="outline" onClick={() => setRestore(b)} disabled={!!busy}><RotateCcw className="mr-1 h-4 w-4" />Restaurar</Button>}
                  <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setRemove(b)}><Trash2 className="h-4 w-4" /></Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><Terminal className="h-5 w-5" />Pelo terminal (VPS)</CardTitle></CardHeader>
          <CardContent className="space-y-1 text-sm">
            <p><code>php artisan omniflow:backup --completo</code> gera o backup completo.</p>
            <p><code>php artisan omniflow:restaurar NOME</code> restaura um backup da pasta.</p>
            <p className="text-muted-foreground">Guarde uma cópia fora do servidor (baixe o completo de vez em quando ou sincronize a pasta com um armazenamento externo).</p>
          </CardContent>
        </Card>
      </div>

      <AlertDialog open={!!restore} onOpenChange={(o) => { if (!o) { setRestore(null); setConfirm(""); } }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Restaurar {restore ? KIND[restore.type]?.label.toLowerCase() : ""}?</AlertDialogTitle>
            <AlertDialogDescription>
              {restore?.type === "arquivos"
                ? "Os arquivos do backup serão gravados por cima dos atuais (nada é apagado). "
                : "Os dados atuais serão substituídos pelos do backup e o banco será atualizado para a versão instalada. "}
              O backup é conferido antes e o estado atual é salvo automaticamente. As conexões dos canais continuam ativas. Digite RESTAURAR para confirmar.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Input value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="RESTAURAR" />
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); doRestore(); }} disabled={confirm !== "RESTAURAR" || busy === "restore"}>
              {busy === "restore" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Restaurar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!remove} onOpenChange={(o) => !o && setRemove(null)}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Apagar {remove?.name}?</AlertDialogTitle><AlertDialogDescription>O arquivo sai do servidor e não pode ser recuperado.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Cancelar</AlertDialogCancel><AlertDialogAction onClick={doRemove} className="bg-destructive text-destructive-foreground">Apagar</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppLayout>
  );
}
