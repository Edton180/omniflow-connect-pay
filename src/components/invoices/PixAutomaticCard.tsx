import { useEffect, useState } from "react";
import { Copy, Loader2, Repeat } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/lib/db";

interface State {
  available: boolean;
  authorization: { status: "CREATED" | "ACTIVE"; amount: number; frequency: string } | null;
}

/** Pix Automático do plano: a empresa autoriza no banco e as renovações são pagas sozinhas. */
export function PixAutomaticCard({ tenantId, onChange }: { tenantId: string; onChange: () => void }) {
  const [state, setState] = useState<State | null>(null);
  const [qr, setQr] = useState<{ qr_code: string | null; qr_code_image: string | null } | null>(null);
  const [busy, setBusy] = useState(false);

  const call = async (action: string) => {
    const { data, error } = await db.functions.invoke("pix-automatic", { body: { tenant_id: tenantId, action } });
    if (error) throw error;
    return data;
  };

  useEffect(() => {
    call("state").then(setState).catch(() => setState(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId]);

  const run = async (action: "start" | "cancel" | "state") => {
    setBusy(true);
    try {
      const data = await call(action);
      if (action === "start") {
        setQr(data);
        setState(await call("state"));
      } else {
        setState(data);
        if (data.authorization?.status === "ACTIVE") setQr(null);
        if (action === "cancel") toast.success("Pix Automático cancelado. As próximas faturas voltam a ser pagas do jeito normal.");
        onChange();
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível falar com o gateway.");
    } finally {
      setBusy(false);
    }
  };

  if (!state || (!state.available && !state.authorization)) return null;
  const status = state.authorization?.status;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Repeat className="h-5 w-5" />
          Pix Automático
          {status === "ACTIVE" && <Badge className="bg-green-600">Ativo</Badge>}
          {status === "CREATED" && <Badge variant="secondary">Esperando o pagamento</Badge>}
        </CardTitle>
        <CardDescription>
          {status === "ACTIVE"
            ? "As renovações do plano são pagas sozinhas pelo seu banco, sem boleto nem QR Code. Você pode cancelar quando quiser, aqui ou no app do banco."
            : "Pague a fatura em aberto por este QR Code e autorize no app do seu banco: as próximas renovações passam a ser pagas sozinhas."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {qr?.qr_code_image && <img src={qr.qr_code_image} alt="QR Code do Pix Automático" className="h-56 w-56 rounded-lg border bg-white p-2" />}
        {qr?.qr_code && (
          <Button type="button" variant="outline" size="sm" onClick={() => navigator.clipboard.writeText(qr.qr_code!).then(() => toast.success("Código copiado."))}>
            <Copy className="mr-2 h-4 w-4" />Copiar código Pix
          </Button>
        )}
        <div className="flex flex-wrap gap-2">
          {status !== "ACTIVE" && (
            <Button type="button" disabled={busy} onClick={() => run("start")}>
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {status === "CREATED" ? "Gerar outro QR Code" : "Ativar Pix Automático"}
            </Button>
          )}
          {status === "CREATED" && (
            <Button type="button" variant="outline" disabled={busy} onClick={() => run("state")}>Já paguei</Button>
          )}
          {status && (
            <Button type="button" variant="ghost" disabled={busy} onClick={() => run("cancel")}>Cancelar Pix Automático</Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
