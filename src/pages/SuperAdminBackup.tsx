/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Super admin › Backup: backups reais no servidor (banco em .sql.gz e arquivos em .zip),
 * automáticos todos os dias, com download, restauração e exclusão.
 */
import { useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { AppLayout } from "@/components/layout/AppLayout";
import { Database, Download, FileArchive, HardDrive, History, Loader2, RefreshCw, RotateCcw, Terminal, Trash2 } from "lucide-react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";

type Backup = { name: string; type: "banco" | "arquivos"; size: number; created_at: string };
type Info = { backups: Backup[]; folder: string; free_space: number | null; keep: number };

const size = (b: number) => (b > 1073741824 ? `${(b / 1073741824).toFixed(2)} GB` : b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

export default function SuperAdminBackup() {
  const [info, setInfo] = useState<Info | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [restore, setRestore] = useState<Backup | null>(null);
  const [confirm, setConfirm] = useState("");
  const [remove, setRemove] = useState<Backup | null>(null);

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

  useEffect(() => {
    load();
  }, [load]);

  const create = async (type: "banco" | "arquivos") => {
    setBusy(type);
    const data = await call({ action: "create", type });
    setBusy(null);
    if (data) {
      toast.success(`Backup criado: ${data.name}`);
      setInfo((i) => (i ? { ...i, backups: data.backups } : i));
    }
  };

  const doRestore = async () => {
    if (!restore) return;
    setBusy("restore");
    const data = await call({ action: "restore", name: restore.name, confirm });
    setBusy(null);
    setRestore(null);
    setConfirm("");
    if (data) {
      toast.success(data.message);
      setInfo((i) => (i ? { ...i, backups: data.backups } : i));
    }
  };

  const doRemove = async () => {
    if (!remove) return;
    const data = await call({ action: "delete", name: remove.name });
    setRemove(null);
    if (data) setInfo((i) => (i ? { ...i, backups: data.backups } : i));
  };

  const last = info?.backups.find((b) => b.type === "banco");

  return (
    <AppLayout>
      <div className="p-4 md:p-8 space-y-6 max-w-5xl">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Database className="h-6 w-6" /> Backup</h1>
          <p className="text-muted-foreground">Cópias do banco de dados e dos arquivos enviados, guardadas no servidor.</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Card>
            <CardHeader className="pb-2"><CardDescription className="flex items-center gap-2"><History className="h-4 w-4" /> Último backup do banco</CardDescription></CardHeader>
            <CardContent className="text-lg font-semibold">
              {info ? (last ? format(new Date(last.created_at), "dd/MM/yyyy HH:mm", { locale: ptBR }) : "Nenhum ainda") : "…"}
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2"><CardDescription className="flex items-center gap-2"><FileArchive className="h-4 w-4" /> Backups guardados</CardDescription></CardHeader>
            <CardContent className="text-lg font-semibold">{info ? info.backups.length : "…"}</CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2"><CardDescription className="flex items-center gap-2"><HardDrive className="h-4 w-4" /> Espaço livre no servidor</CardDescription></CardHeader>
            <CardContent className="text-lg font-semibold">{info?.free_space != null ? size(info.free_space) : "…"}</CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Fazer backup agora</CardTitle>
            <CardDescription>
              Automático: banco todos os dias às 2h e arquivos aos domingos às 3h (precisa do cron ativo). Ficam os {info?.keep ?? 7} mais recentes de cada tipo.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            <Button onClick={() => create("banco")} disabled={!!busy}>
              {busy === "banco" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Database className="mr-2 h-4 w-4" />} Backup do banco
            </Button>
            <Button variant="outline" onClick={() => create("arquivos")} disabled={!!busy}>
              {busy === "arquivos" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileArchive className="mr-2 h-4 w-4" />} Backup dos arquivos
            </Button>
            <Button variant="ghost" onClick={load} disabled={!!busy}><RefreshCw className="mr-2 h-4 w-4" /> Atualizar</Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Backups no servidor</CardTitle>
            <CardDescription>Pasta {info?.folder ?? "storage/app/private/backups"}. Baixe e guarde uma cópia fora do servidor com frequência.</CardDescription>
          </CardHeader>
          <CardContent>
            {!info ? (
              <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div>
            ) : info.backups.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4">Nenhum backup ainda. Clique em "Backup do banco".</p>
            ) : (
              <div className="divide-y">
                {info.backups.map((b) => (
                  <div key={b.name} className="flex flex-wrap items-center gap-3 py-3">
                    <Badge variant={b.type === "banco" ? "default" : "secondary"}>{b.type === "banco" ? "Banco" : "Arquivos"}</Badge>
                    <div className="flex-1 min-w-0">
                      <div className="font-mono text-xs truncate">{b.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {format(new Date(b.created_at), "dd/MM/yyyy HH:mm", { locale: ptBR })} · {size(b.size)}
                      </div>
                    </div>
                    <Button size="sm" variant="outline" asChild>
                      <a href={`/api/backups/${encodeURIComponent(b.name)}`} download><Download className="mr-1 h-4 w-4" /> Baixar</a>
                    </Button>
                    {b.type === "banco" && (
                      <Button size="sm" variant="outline" onClick={() => setRestore(b)} disabled={!!busy}><RotateCcw className="mr-1 h-4 w-4" /> Restaurar</Button>
                    )}
                    <Button size="icon" variant="ghost" onClick={() => setRemove(b)} title="Excluir"><Trash2 className="h-4 w-4" /></Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2"><Terminal className="h-4 w-4" /> Pelo terminal</CardTitle>
          </CardHeader>
          <CardContent className="text-sm space-y-1 font-mono">
            <div>php artisan omniflow:backup --arquivos</div>
            <div>php artisan omniflow:restaurar            <span className="text-muted-foreground"># lista os backups</span></div>
            <div>php artisan omniflow:restaurar NOME.sql.gz</div>
          </CardContent>
        </Card>
      </div>

      <AlertDialog open={!!restore} onOpenChange={(o) => { if (!o) { setRestore(null); setConfirm(""); } }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Restaurar o banco?</AlertDialogTitle>
            <AlertDialogDescription>
              Todos os dados atuais serão substituídos pelos de {restore?.name}. Antes, um backup do estado atual é feito automaticamente. Digite RESTAURAR para confirmar.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Input value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="RESTAURAR" />
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={doRestore} disabled={confirm !== "RESTAURAR" || busy === "restore"}>
              {busy === "restore" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Restaurar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!remove} onOpenChange={(o) => !o && setRemove(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir este backup?</AlertDialogTitle>
            <AlertDialogDescription>{remove?.name} será apagado do servidor.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={doRemove}>Excluir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppLayout>
  );
}
