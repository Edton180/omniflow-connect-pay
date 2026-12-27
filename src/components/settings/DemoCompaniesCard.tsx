import { useEffect, useState } from "react";
import { toast } from "sonner";
import { FlaskConical, Loader2 } from "lucide-react";
import { db } from "@/lib/db";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

interface DemoStatus {
  enabled: boolean;
  companies: { name: string; is_active: boolean }[];
  logins: { email: string; role: string }[];
  password: string;
}

/** Super admin › Configurações: empresas fictícias que a instalação traz para testar tudo. */
export function DemoCompaniesCard() {
  const [status, setStatus] = useState<DemoStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);

  const call = async (action: "get" | "enable" | "disable") => {
    const { data, error } = await db.functions.invoke("demo-companies", { body: { action } });
    if (error || !data?.success) throw new Error(data?.error || error?.message || "Não foi possível concluir.");
    setStatus(data as DemoStatus);
  };

  useEffect(() => {
    call("get").catch(() => setStatus(null));
  }, []);

  const toggle = async (on: boolean) => {
    if (!on) {
      setConfirmOff(true);
      return;
    }
    setBusy(true);
    try {
      await call("enable");
      toast.success("Empresas de demonstração criadas.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setConfirmOff(false);
    setBusy(true);
    try {
      await call("disable");
      toast.success("Empresas de demonstração desativadas e apagadas.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><FlaskConical className="h-5 w-5" />Empresas de demonstração</CardTitle>
        <CardDescription>
          Empresas fictícias com dados de todas as partes do sistema (atendimento, CRM, vendas e PDV, financeiro,
          disparos, IA e Segurança do Trabalho) para testar tudo. Sua empresa e as empresas dos clientes não são afetadas.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-0.5">
            <Label htmlFor="demo-companies">Usar empresas de demonstração</Label>
            <p className="text-sm text-muted-foreground">
              Ao desligar, as empresas fictícias e todos os dados delas são apagados. Ligar de novo cria tudo do zero.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            <Switch id="demo-companies" checked={!!status?.enabled} disabled={busy || !status} onCheckedChange={toggle} />
          </div>
        </div>

        {status?.enabled && (
          <div className="space-y-3 rounded-md border p-3 text-sm">
            <div className="flex flex-wrap gap-2">
              {status.companies.map((c) => <Badge key={c.name} variant="secondary">{c.name}</Badge>)}
            </div>
            <div>
              <p className="mb-1 font-medium">Acessos (senha {status.password})</p>
              <ul className="space-y-0.5 text-muted-foreground">
                {status.logins.map((l) => <li key={l.email}><span className="font-mono text-foreground">{l.email}</span> · {l.role}</li>)}
              </ul>
            </div>
          </div>
        )}
      </CardContent>

      <AlertDialog open={confirmOff} onOpenChange={setConfirmOff}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Desativar as empresas de demonstração?</AlertDialogTitle>
            <AlertDialogDescription>
              As empresas fictícias, os usuários de demonstração e tudo o que foi feito nelas (conversas, vendas,
              cadastros) serão apagados. Sua empresa e as dos clientes continuam como estão.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={disable}>Desativar e apagar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
