/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Verificação em duas etapas (tela Perfil): liga com o QR code de um aplicativo autenticador,
 * mostra os códigos de recuperação uma única vez e desliga com senha + código.
 */
import { useEffect, useState } from "react";
import QRCode from "react-qr-code";
import { KeyRound, Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { db } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type Step = "idle" | "password" | "scan" | "codes" | "disable" | "regenerate";

export function TwoFactorCard() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [left, setLeft] = useState(0);
  const [step, setStep] = useState<Step>("idle");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [setup, setSetup] = useState<{ secret: string; otpauth_url: string } | null>(null);
  const [codes, setCodes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const { data } = await db.auth.twoFactor.status();
    if (data) {
      setEnabled(data.enabled);
      setLeft(data.recovery_codes_left);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const reset = () => {
    setStep("idle");
    setPassword("");
    setCode("");
    setSetup(null);
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  const startSetup = () =>
    run(async () => {
      const { data, error } = await db.auth.twoFactor.setup(password);
      if (error || !data) return void toast.error(error?.message || "Não foi possível começar");
      setSetup(data);
      setPassword("");
      setStep("scan");
    });

  const confirm = () =>
    run(async () => {
      const { data, error } = await db.auth.twoFactor.confirm(code);
      if (error || !data) return void toast.error(error?.message || "Código incorreto");
      setCodes(data.recovery_codes);
      setCode("");
      setSetup(null);
      setStep("codes");
      setEnabled(true);
      setLeft(data.recovery_codes.length);
      toast.success("Verificação em duas etapas ligada");
    });

  const disable = () =>
    run(async () => {
      const { error } = await db.auth.twoFactor.disable(password, code);
      if (error) return void toast.error(error.message);
      reset();
      setEnabled(false);
      toast.success("Verificação em duas etapas desligada");
    });

  const regenerate = () =>
    run(async () => {
      const { data, error } = await db.auth.twoFactor.recoveryCodes(password);
      if (error || !data) return void toast.error(error?.message || "Não foi possível gerar");
      setPassword("");
      setCodes(data.recovery_codes);
      setLeft(data.recovery_codes.length);
      setStep("codes");
    });

  const passwordField = (
    <div className="space-y-2">
      <Label htmlFor="twofa-password">Senha atual</Label>
      <Input id="twofa-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
    </div>
  );

  const codeField = (label: string) => (
    <div className="space-y-2">
      <Label htmlFor="twofa-code">{label}</Label>
      <Input
        id="twofa-code"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={20}
        placeholder="000000"
        value={code}
        onChange={(e) => setCode(e.target.value.trim())}
      />
    </div>
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <KeyRound className="h-5 w-5" /> Verificação em duas etapas
          {enabled !== null && (
            <Badge variant={enabled ? "default" : "secondary"}>{enabled ? "Ligada" : "Desligada"}</Badge>
          )}
        </CardTitle>
        <CardDescription>
          Além da senha, o login pede um código de 6 dígitos do seu celular (Google Authenticator, Microsoft Authenticator,
          Authy ou similar). Mesmo que alguém descubra sua senha, não consegue entrar.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {enabled === null && <Loader2 className="h-5 w-5 animate-spin" />}

        {step === "codes" && (
          <div className="space-y-3 rounded-md border border-amber-500/40 bg-amber-500/10 p-4">
            <p className="text-sm font-medium">
              Guarde estes códigos de recuperação em lugar seguro (papel ou gerenciador de senhas). Cada um serve uma vez,
              se você perder o celular. Eles não aparecem de novo.
            </p>
            <div className="grid grid-cols-2 gap-2 font-mono text-sm">
              {codes.map((c) => (
                <span key={c} className="rounded bg-background px-2 py-1 text-center">{c}</span>
              ))}
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => navigator.clipboard?.writeText(codes.join("\n")).then(() => toast.success("Códigos copiados"))}>
                Copiar
              </Button>
              <Button size="sm" onClick={() => { setCodes([]); reset(); }}>Já guardei</Button>
            </div>
          </div>
        )}

        {enabled === false && step === "idle" && (
          <Button onClick={() => setStep("password")}>
            <ShieldCheck className="mr-2 h-4 w-4" /> Ligar a verificação em duas etapas
          </Button>
        )}

        {step === "password" && (
          <div className="space-y-3">
            {passwordField}
            <div className="flex gap-2">
              <Button onClick={startSetup} disabled={busy || !password}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Continuar</Button>
              <Button variant="ghost" onClick={reset}>Cancelar</Button>
            </div>
          </div>
        )}

        {step === "scan" && setup && (
          <div className="space-y-3">
            <p className="text-sm">1. No aplicativo autenticador, toque em adicionar conta e leia o QR code:</p>
            <div className="inline-block rounded-md bg-white p-3">
              <QRCode value={setup.otpauth_url} size={176} />
            </div>
            <p className="text-xs text-muted-foreground">
              Sem câmera? Digite a chave: <span className="font-mono break-all">{setup.secret}</span>
            </p>
            <p className="text-sm">2. Digite o código de 6 dígitos que apareceu no aplicativo:</p>
            {codeField("Código do aplicativo")}
            <div className="flex gap-2">
              <Button onClick={confirm} disabled={busy || code.length < 6}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Confirmar e ligar</Button>
              <Button variant="ghost" onClick={reset}>Cancelar</Button>
            </div>
          </div>
        )}

        {enabled && step === "idle" && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">Códigos de recuperação restantes: {left}</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setStep("regenerate")}>Gerar novos códigos de recuperação</Button>
              <Button variant="destructive" onClick={() => setStep("disable")}>Desligar</Button>
            </div>
          </div>
        )}

        {step === "regenerate" && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">Os códigos antigos deixam de valer.</p>
            {passwordField}
            <div className="flex gap-2">
              <Button onClick={regenerate} disabled={busy || !password}>Gerar</Button>
              <Button variant="ghost" onClick={reset}>Cancelar</Button>
            </div>
          </div>
        )}

        {step === "disable" && (
          <div className="space-y-3">
            {passwordField}
            {codeField("Código do aplicativo (ou um código de recuperação)")}
            <div className="flex gap-2">
              <Button variant="destructive" onClick={disable} disabled={busy || !password || !code}>Desligar</Button>
              <Button variant="ghost" onClick={reset}>Cancelar</Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
