import { useState, useEffect } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { db } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/hooks/useLanguage";
import { LanguageSelector } from "@/components/LanguageSelector";
import { AuthorCredit } from "@/components/common/AuthorCredit";
import { z } from "zod";

import { TermsConsent, POLICY_VERSION } from "@/components/privacy/TermsConsent";
import omniflowLogo from "@/assets/omniflow-logo.png";
const Auth = () => {
  // /entrar/{empresa}: login com a logo e o nome da empresa (só quando ela pôs a própria logo)
  const { slug } = useParams<{ slug?: string }>();
  const [company, setCompany] = useState<{ name: string; logo_url: string } | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [loading, setLoading] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const navigate = useNavigate();
  const { signIn, signUp, user } = useAuth();
  const { toast } = useToast();
  const { t } = useLanguage();
  const [params] = useSearchParams();
  const [allowSignups, setAllowSignups] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [unverified, setUnverified] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotSent, setForgotSent] = useState<string | null>(null);
  // Segunda etapa do login (verificação em duas etapas)
  const [twoFactor, setTwoFactor] = useState(false);
  const [twoFactorCode, setTwoFactorCode] = useState("");
  const [useRecovery, setUseRecovery] = useState(false);

  useEffect(() => {
    if (!slug) {
      setCompany(null);
      return;
    }
    fetch(`/api/entrar/${encodeURIComponent(slug)}`, { headers: { Accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        setCompany(data);
        if (data?.name) document.title = data.name;
      })
      .catch(() => setCompany(null));
  }, [slug]);

  useEffect(() => {
    db.functions.invoke("app-settings").then(({ data }) => {
      if (data?.success) {
        setAllowSignups(data.allow_signups !== false);
        if (data.maintenance_mode) setNotice(data.maintenance_message || "Sistema em manutenção.");
      }
    });
    const v = params.get("verified");
    if (v === "1") toast({ title: "E-mail confirmado", description: "Agora é só entrar com seu e-mail e senha." });
    if (v === "invalid") toast({ title: "Link inválido ou vencido", description: "Entre com seu e-mail para receber um novo link.", variant: "destructive" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sendForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    const { data, error } = await db.auth.resetPasswordForEmail(forgotEmail.trim());
    setLoading(false);
    if (error) {
      toast({ title: "Não foi possível enviar", description: error.message, variant: "destructive" });
      return;
    }
    setForgotSent(data?.message || "Se o e-mail estiver cadastrado, você vai receber o link.");
  };

  const resend = async () => {
    const { data, error } = await db.auth.resendVerification(email.trim());
    if (error) toast({ title: "Não foi possível reenviar", description: error.message, variant: "destructive" });
    else toast({ title: "Link reenviado", description: data?.message });
  };

  const authSchema = z.object({
    email: z.string().email(t('auth.invalidEmail')).min(1, t('auth.emailRequired')),
    password: z.string().min(1, t('auth.passwordMin')),
    fullName: z.string().min(2, t('auth.nameMin')).optional(),
  });

  useEffect(() => {
    if (user) {
      navigate("/dashboard");
    }
  }, [user, navigate]);

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrors({});

    try {
      const validatedData = authSchema.parse({ email, password, fullName });
      if (validatedData.password.length < 8) {
        setErrors({ password: "A senha precisa ter pelo menos 8 caracteres." });
        return;
      }

      if (!acceptedTerms) {
        setErrors({ acceptedTerms: "Para criar a conta, aceite os Termos de Uso e a Política de Privacidade." });
        return;
      }
      const { data: signData, error } = await signUp(validatedData.email, validatedData.password, validatedData.fullName || "", {
        accepted_terms: true,
        policy_version: POLICY_VERSION,
        company_name: `Empresa de ${validatedData.fullName || validatedData.email.split("@")[0]}`,
      });

      if (error) {
        if (error.message.includes("already registered")) {
          toast({
            title: t('auth.emailAlreadyRegistered'),
            variant: "destructive",
          });
        } else {
          toast({
            title: t('auth.signupError'),
            description: error.message,
            variant: "destructive",
          });
        }
      } else if ((signData as any)?.verification_required) {
        toast({ title: "Confirme seu e-mail", description: (signData as any).message });
      } else {
        toast({
          title: t('auth.accountCreated'),
          description: t('auth.autoAuthenticated'),
        });
        navigate("/dashboard");
      }
    } catch (error) {
      if (error instanceof z.ZodError) {
        const fieldErrors: Record<string, string> = {};
        error.issues.forEach((err) => {
          if (err.path[0]) {
            fieldErrors[err.path[0] as string] = err.message;
          }
        });
        setErrors(fieldErrors);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrors({});

    try {
      const validatedData = authSchema.omit({ fullName: true }).parse({ email, password });

      const { data: signInData, error } = await signIn(validatedData.email, validatedData.password);
      if (!error && (signInData as any)?.two_factor_required) {
        setTwoFactor(true);
        setTwoFactorCode("");
        setUseRecovery(false);
        return;
      }

      setUnverified((error as any)?.code === "email_not_verified");
      if (error) {
        if (error.message.includes("Invalid login credentials")) {
          toast({
            title: t('auth.invalidCredentials'),
            variant: "destructive",
          });
        } else {
          toast({
            title: t('auth.loginError'),
            description: error.message,
            variant: "destructive",
          });
        }
      } else {
        toast({
          title: t('auth.welcomeBack'),
        });
        navigate("/dashboard");
      }
    } catch (error) {
      if (error instanceof z.ZodError) {
        const fieldErrors: Record<string, string> = {};
        error.issues.forEach((err) => {
          if (err.path[0]) {
            fieldErrors[err.path[0] as string] = err.message;
          }
        });
        setErrors(fieldErrors);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleTwoFactor = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    const code = twoFactorCode.trim();
    const { data, error } = await db.auth.verifyTwoFactor(useRecovery ? { recovery_code: code } : { code });
    setLoading(false);
    if (error) {
      const expired = (error as any)?.code === "two_factor_expired" || (error as any)?.status === 429;
      toast({ title: "Não foi possível entrar", description: error.message, variant: "destructive" });
      if (expired) {
        setTwoFactor(false);
        setPassword("");
      }
      return;
    }
    if (useRecovery && typeof (data as any)?.recovery_codes_left === "number") {
      toast({ title: t('auth.welcomeBack'), description: `Restam ${(data as any).recovery_codes_left} códigos de recuperação. Gere novos no Perfil.` });
    } else {
      toast({ title: t('auth.welcomeBack') });
    }
    // Recarrega para o app ler a sessão nova (perfil, empresa e permissões)
    window.location.replace("/dashboard");
  };

  return (
    <div className="min-h-screen gradient-hero flex items-center justify-center p-4">
      {/* Language Selector - Fixed Position with high visibility */}
      <div className="fixed top-4 right-4 z-50">
        <LanguageSelector variant="solid" showLabel />
      </div>

      <div className="w-full max-w-md space-y-4">
        <div className="text-center">
          <div className="inline-flex items-center gap-2 mb-4">
            <img src={company?.logo_url || omniflowLogo} alt={company?.name || "OmniFlow"} className="w-12 h-12 rounded-lg object-contain" />
            <span className="text-2xl font-bold">{company?.name || "OmniFlow"}</span>
          </div>
        </div>

        <Card className="border-border/50 shadow-xl">
          <CardHeader>
            <CardTitle>{t('auth.welcome')}</CardTitle>
            <CardDescription>
              {company ? "Entre com a sua conta da empresa" : t('auth.loginSubtitle')}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {notice && (
              <p className="mb-4 rounded-md bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-300">{notice}</p>
            )}
            <Tabs defaultValue="signin" className="w-full">
              <TabsList className={`grid w-full ${allowSignups && !slug ? "grid-cols-2" : "grid-cols-1"} mb-6`}>
                <TabsTrigger value="signin">{t('auth.login')}</TabsTrigger>
                {allowSignups && !slug && <TabsTrigger value="signup">{t('auth.createAccount')}</TabsTrigger>}
              </TabsList>

              <TabsContent value="signin">
                {twoFactor ? (
                <form onSubmit={handleTwoFactor} className="space-y-4">
                  <p className="text-sm text-muted-foreground">
                    {useRecovery
                      ? "Digite um dos códigos de recuperação que você guardou ao ligar a verificação em duas etapas."
                      : "Abra o aplicativo autenticador no celular e digite o código de 6 dígitos do OmniFlow."}
                  </p>
                  <div className="space-y-2">
                    <Label htmlFor="two-factor-code">{useRecovery ? "Código de recuperação" : "Código do aplicativo"}</Label>
                    <Input
                      id="two-factor-code"
                      inputMode={useRecovery ? "text" : "numeric"}
                      autoComplete="one-time-code"
                      autoFocus
                      maxLength={useRecovery ? 20 : 6}
                      placeholder={useRecovery ? "XXXXXXXXXX" : "000000"}
                      value={twoFactorCode}
                      onChange={(e) => setTwoFactorCode(useRecovery ? e.target.value : e.target.value.replace(/\D/g, ""))}
                      required
                    />
                  </div>
                  <Button type="submit" className="w-full gradient-primary" disabled={loading}>
                    {loading ? t('auth.signingIn') : "Confirmar e entrar"}
                  </Button>
                  <button type="button" className="w-full text-sm text-primary hover:underline" onClick={() => { setUseRecovery(!useRecovery); setTwoFactorCode(""); }}>
                    {useRecovery ? "Usar o código do aplicativo" : "Perdi o celular: usar um código de recuperação"}
                  </button>
                  <button type="button" className="w-full text-sm text-muted-foreground hover:underline" onClick={() => { setTwoFactor(false); setPassword(""); }}>
                    Voltar
                  </button>
                </form>
                ) : (
                <form onSubmit={handleSignIn} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="signin-email">{t('auth.email')}</Label>
                    <Input
                      id="signin-email"
                      type="email"
                      placeholder={t('auth.emailPlaceholder')}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                    {errors.email && (
                      <p className="text-sm text-destructive">{errors.email}</p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="signin-password">{t('auth.password')}</Label>
                    <Input
                      id="signin-password"
                      type="password"
                      placeholder={t('auth.passwordPlaceholder')}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                    />
                    {errors.password && (
                      <p className="text-sm text-destructive">{errors.password}</p>
                    )}
                  </div>
                  <Button
                    type="submit"
                    className="w-full gradient-primary"
                    disabled={loading}
                  >
                    {loading ? t('auth.signingIn') : t('auth.signIn')}
                  </Button>
                  {unverified && (
                    <Button type="button" variant="outline" className="w-full" onClick={resend}>
                      Reenviar link de confirmação
                    </Button>
                  )}
                  <button
                    type="button"
                    className="w-full text-sm text-primary hover:underline"
                    onClick={() => { setForgotEmail(email); setForgotSent(null); setForgotOpen(true); }}
                  >
                    Esqueci minha senha
                  </button>
                </form>
                )}
              </TabsContent>

              <TabsContent value="signup">
                <div className="space-y-4">
                  <p className="text-sm text-muted-foreground">
                    {t('auth.fullSignup')}:
                  </p>
                  <Button
                    className="w-full gradient-primary"
                    onClick={() => navigate("/signup")}
                  >
                    {t('auth.fullSignup')}
                  </Button>
                  <div className="relative">
                    <div className="absolute inset-0 flex items-center">
                      <span className="w-full border-t" />
                    </div>
                    <div className="relative flex justify-center text-xs uppercase">
                      <span className="bg-card px-2 text-muted-foreground">{t('auth.quickSignup')}</span>
                    </div>
                  </div>
                  <form onSubmit={handleSignUp} className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="signup-name">{t('auth.fullName')}</Label>
                      <Input
                        id="signup-name"
                        type="text"
                        placeholder={t('auth.fullNamePlaceholder')}
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        required
                      />
                      {errors.fullName && (
                        <p className="text-sm text-destructive">{errors.fullName}</p>
                      )}
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="signup-email">{t('auth.email')}</Label>
                      <Input
                        id="signup-email"
                        type="email"
                        placeholder={t('auth.emailPlaceholder')}
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        required
                      />
                      {errors.email && (
                        <p className="text-sm text-destructive">{errors.email}</p>
                      )}
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="signup-password">{t('auth.password')}</Label>
                      <Input
                        id="signup-password"
                        type="password"
                        placeholder={t('auth.passwordPlaceholder')}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                        minLength={8}
                      />
                      {errors.password && (
                        <p className="text-sm text-destructive">{errors.password}</p>
                      )}
                    </div>
                    <TermsConsent id="signup-terms" checked={acceptedTerms} onChange={setAcceptedTerms} error={errors.acceptedTerms} />
                    <Button
                      type="submit"
                      className="w-full"
                      variant="outline"
                      disabled={loading}
                    >
                      {loading ? t('auth.creatingAccount') : t('auth.createAccount')}
                    </Button>
                  </form>
                </div>
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
        <AuthorCredit className="mt-4 text-center" />
      </div>

      <Dialog open={forgotOpen} onOpenChange={setForgotOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Esqueci minha senha</DialogTitle>
            <DialogDescription>Informe o e-mail da sua conta. Enviamos um link para criar uma nova senha.</DialogDescription>
          </DialogHeader>
          {forgotSent ? (
            <div className="space-y-4">
              <p className="text-sm">{forgotSent}</p>
              <Button className="w-full" onClick={() => setForgotOpen(false)}>Fechar</Button>
            </div>
          ) : (
            <form onSubmit={sendForgot} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="forgot-email">{t('auth.email')}</Label>
                <Input id="forgot-email" type="email" required value={forgotEmail} onChange={(e) => setForgotEmail(e.target.value)} />
              </div>
              <Button type="submit" className="w-full" disabled={loading}>Enviar link</Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Auth;
