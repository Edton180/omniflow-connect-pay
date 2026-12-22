/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Certificado digital A1 da empresa para a emissão direta na SEFAZ (pdv ›
 * fiscal_certificate). O arquivo e a senha vão criptografados para o servidor e
 * nunca voltam para a tela: aqui aparecem só o titular e a validade.
 */
import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { KeyRound, Loader2, PlugZap, ShieldCheck, Trash2, Upload } from "lucide-react";
import { format, differenceInDays } from "date-fns";

type Props = { tenantId: string | null; holder?: string | null; validUntil?: string | null };

export function SefazCertificateCard({ tenantId, holder, validUntil }: Props) {
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const days = validUntil ? differenceInDays(new Date(validUntil), new Date()) : null;

  const call = async (action: string, body: Record<string, unknown> = {}) => {
    setBusy(action);
    const { data, error } = await db.functions.invoke("pdv", { body: { action, tenant_id: tenantId, ...body } });
    setBusy(null);
    if (error) { toast.error(error.message, { duration: 10000 }); return null; }
    return data;
  };

  const upload = async () => {
    if (!file) return toast.error("Escolha o arquivo do certificado (.pfx ou .p12).");
    if (!password) return toast.error("Informe a senha do certificado.");
    const pfx = await new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = () => reject(r.error);
      r.readAsDataURL(file);
    });
    const data = await call("fiscal_certificate", { pfx, password });
    if (!data) return;
    setFile(null); setPassword("");
    if (fileRef.current) fileRef.current.value = "";
    queryClient.invalidateQueries({ queryKey: ["fiscal_config"] });
    toast.success("Certificado guardado com segurança.");
  };

  const remove = async () => {
    if (!confirm("Tirar o certificado? Sem ele, a emissão direta na SEFAZ para.")) return;
    if (await call("fiscal_certificate_remove")) {
      queryClient.invalidateQueries({ queryKey: ["fiscal_config"] });
      toast.success("Certificado retirado.");
    }
  };

  const test = async () => {
    const data = await call("fiscal_test");
    if (!data) return;
    if (data.test?.ok) toast.success(data.test.message, { duration: 10000 });
    else toast.warning(data.test?.message || "A SEFAZ não confirmou o serviço.", { duration: 12000 });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><KeyRound className="h-5 w-5" /> Certificado digital A1</CardTitle>
        <CardDescription>
          Na emissão direta, o sistema assina cada nota com o certificado A1 da própria empresa e envia aos web services oficiais
          e gratuitos da SEFAZ do estado. O arquivo e a senha ficam guardados criptografados e não aparecem de novo nesta tela.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {holder ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <ShieldCheck className="h-4 w-4 text-green-600" />
            <span className="font-medium">{holder}</span>
            {validUntil && (
              <Badge variant={days !== null && days < 30 ? "destructive" : "secondary"}>
                Válido até {format(new Date(validUntil), "dd/MM/yyyy")}{days !== null && days < 30 ? ` (faltam ${Math.max(days, 0)} dias)` : ""}
              </Badge>
            )}
          </div>
        ) : (
          <Alert><AlertDescription>Nenhum certificado enviado ainda. Sem ele a nota não é assinada.</AlertDescription></Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label>{holder ? "Trocar o certificado (.pfx ou .p12)" : "Arquivo do certificado (.pfx ou .p12)"}</Label>
            <Input ref={fileRef} type="file" accept=".pfx,.p12,application/x-pkcs12" onChange={(e) => setFile(e.target.files?.[0] || null)} />
          </div>
          <div className="space-y-2">
            <Label>Senha do certificado</Label>
            <Input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={upload} disabled={!!busy}>
            {busy === "fiscal_certificate" ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Upload className="h-4 w-4 mr-2" />}Enviar certificado
          </Button>
          <Button variant="outline" onClick={test} disabled={!!busy || !holder}>
            {busy === "fiscal_test" ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <PlugZap className="h-4 w-4 mr-2" />}Testar conexão com a SEFAZ
          </Button>
          {holder && (
            <Button variant="ghost" className="text-destructive" onClick={remove} disabled={!!busy}>
              <Trash2 className="h-4 w-4 mr-2" />Tirar certificado
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          Teste primeiro em "Homologação" (sem valor fiscal). A NFC-e também precisa do CSC e do ID do CSC, gerados no site da SEFAZ do estado.
          Se a SEFAZ cair na hora da venda, a NFC-e sai em contingência offline e o sistema a transmite sozinho quando ela voltar.
        </p>
      </CardContent>
    </Card>
  );
}
