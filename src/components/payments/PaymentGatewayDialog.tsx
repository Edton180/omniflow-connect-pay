import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Loader2, CheckCircle2, XCircle, Info, ExternalLink, Copy, ShieldCheck } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { db } from "@/lib/db";
import { ManualPaymentConfig } from "./ManualPaymentConfig";

interface PaymentGatewayDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  gateway: any;
  onSave: () => void;
  /**
   * "platform": gateways da plataforma (faturas das assinaturas, Super Admin).
   * "tenant": gateway da própria empresa, usado para cobrar os clientes dela.
   * Os campos, a cifragem e os drivers são os mesmos; muda só de quem são as
   * credenciais e qual função do servidor atende.
   */
  scope?: "platform" | "tenant";
}

type Field = {
  key: string;
  label: string;
  secret?: boolean;
  required?: boolean;
  placeholder?: string;
  hint?: string;
  options?: Array<{ value: string; label: string }>;
  file?: string; // aceita arquivo (lido em base64)
};

const MODE = (sandbox = "sandbox", prod = "production"): Field => ({
  key: "mode",
  label: "Ambiente",
  options: [
    { value: sandbox, label: "Sandbox (testes)" },
    { value: prod, label: "Produção" },
  ],
});

/** Campos de cada gateway (os marcados como secretos ficam cifrados no servidor). */
const FIELDS: Record<string, Field[]> = {
  asaas: [
    MODE(),
    { key: "api_key", label: "API Key", secret: true, required: true, placeholder: "$aact_...", hint: "Asaas › Integrações › Chave de API" },
    { key: "webhook_token", label: "Token de autenticação do webhook", secret: true, hint: "Defina o mesmo token ao cadastrar o webhook no Asaas (recomendado)" },
  ],
  mercadopago: [
    MODE(),
    { key: "access_token", label: "Access Token", secret: true, required: true, placeholder: "APP_USR-...", hint: "Suas integrações › Credenciais de produção ou de teste" },
  ],
  stripe: [
    { key: "secret_key", label: "Secret Key", secret: true, required: true, placeholder: "sk_live_... ou sk_test_..." },
    { key: "webhook_secret", label: "Signing secret do webhook", secret: true, placeholder: "whsec_...", hint: "Developers › Webhooks › seu endpoint › Signing secret" },
  ],
  paypal: [
    MODE("sandbox", "live"),
    { key: "client_id", label: "Client ID", required: true },
    { key: "client_secret", label: "Client Secret", secret: true, required: true },
  ],
  pagbank: [
    MODE(),
    { key: "token", label: "Token", secret: true, required: true, hint: "PagBank › Vendas › Integrações › Gerar token" },
  ],
  pagarme: [
    { key: "secret_key", label: "Secret Key", secret: true, required: true, placeholder: "sk_...", hint: "Dashboard Pagar.me › Desenvolvimento › Chaves (use sk_test_ para testes)" },
  ],
  efi: [
    MODE(),
    { key: "client_id", label: "Client ID", required: true },
    { key: "client_secret", label: "Client Secret", secret: true, required: true },
    { key: "pix_key", label: "Chave Pix", required: true, hint: "Chave Pix cadastrada na sua conta Efí" },
    { key: "certificate", label: "Certificado (.p12)", secret: true, required: true, file: ".p12,.pem", hint: "Arquivo gerado em API › Meus certificados (do mesmo ambiente)" },
    { key: "certificate_password", label: "Senha do certificado", secret: true, hint: "Deixe em branco se o certificado não tiver senha" },
  ],
  sumup: [
    { key: "api_key", label: "Chave de API", secret: true, required: true, hint: "Painel SumUp › Developers › API keys" },
    { key: "merchant_code", label: "Código do comerciante", required: true, hint: "O merchant code da conta SumUp" },
  ],
  openpix: [
    { key: "app_id", label: "AppID", secret: false, required: true, hint: "Woovi › API/Plugins › Nova API › AppID" },
  ],
  cryptomus: [
    { key: "merchant_id", label: "Merchant UUID", required: true },
    { key: "api_key", label: "Payment API Key", secret: true, required: true },
  ],
  cakto: [
    { key: "checkout_url", label: "Link de checkout do produto", required: true, placeholder: "https://pay.cakto.com.br/...", hint: "Crie um produto com o valor da assinatura e cole o link de pagamento" },
    { key: "secret_key", label: "Secret do webhook", secret: true, required: true, hint: "Cakto › Integrações › Webhooks: use o mesmo secret" },
  ],
};

const DOCS: Record<string, { instructions: string; links: Array<{ label: string; url: string }> }> = {
  asaas: { instructions: "Pix, boleto e cartão. Gere a chave em Integrações e cadastre o webhook de cobranças com a URL abaixo.", links: [{ label: "Documentação", url: "https://docs.asaas.com" }] },
  mercadopago: { instructions: "Pix direto e cartão/boleto pelo Checkout Pro. As notificações chegam pela URL abaixo (enviada em cada cobrança).", links: [{ label: "Credenciais", url: "https://www.mercadopago.com.br/developers/panel/app" }] },
  stripe: { instructions: "Cartão pelo Stripe Checkout. Crie um endpoint de webhook com os eventos checkout.session.completed e checkout.session.async_payment_succeeded.", links: [{ label: "Chaves de API", url: "https://dashboard.stripe.com/apikeys" }, { label: "Webhooks", url: "https://dashboard.stripe.com/webhooks" }] },
  paypal: { instructions: "Pagamento pela conta PayPal ou cartão. O retorno do cliente já captura o pagamento; o webhook (CHECKOUT.ORDER.APPROVED e PAYMENT.CAPTURE.COMPLETED) é um reforço.", links: [{ label: "Apps & Credentials", url: "https://developer.paypal.com/dashboard/applications" }] },
  pagbank: { instructions: "Pix direto e cartão/boleto pela página de pagamento do PagBank. As notificações chegam pela URL abaixo.", links: [{ label: "Documentação", url: "https://developer.pagbank.com.br" }] },
  pagarme: { instructions: "Pix, boleto e link de pagamento (API v5). Cadastre o webhook com os eventos order.paid e charge.paid.", links: [{ label: "Documentação", url: "https://docs.pagar.me" }] },
  efi: { instructions: "Pix com QR Code dinâmico (API Pix da Efí). O webhook da chave Pix é cadastrado automaticamente ao salvar.", links: [{ label: "API Pix", url: "https://dev.efipay.com.br/docs/api-pix/credenciais" }] },
  openpix: { instructions: "Pix com QR Code. Cadastre o webhook de cobrança paga (OPENPIX:CHARGE_COMPLETED) com a URL abaixo.", links: [{ label: "Documentação", url: "https://developers.woovi.com" }] },
  sumup: { instructions: "O cliente paga na página hospedada da SumUp, então o sistema nunca toca em dado de cartão. As formas que aparecem lá são as habilitadas na conta. O aviso de pagamento chega pela URL abaixo, enviada em cada cobrança.", links: [{ label: "Documentação", url: "https://developer.sumup.com/online-payments" }] },
  cryptomus: { instructions: "Pagamento em criptomoedas. A URL de notificação é enviada em cada cobrança.", links: [{ label: "Documentação", url: "https://doc.cryptomus.com" }] },
  cakto: { instructions: "O cliente paga no link do produto na Cakto. Cadastre o webhook (evento Compra aprovada) com a URL abaixo e o mesmo secret.", links: [{ label: "Painel Cakto", url: "https://app.cakto.com.br" }] },
};

export function PaymentGatewayDialog({ open, onOpenChange, gateway, onSave, scope = "platform" }: PaymentGatewayDialogProps) {
  const { toast } = useToast();
  const [values, setValues] = useState<Record<string, string>>({});
  const [secretsSet, setSecretsSet] = useState<string[]>([]);
  const [webhookUrl, setWebhookUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string; details?: Record<string, unknown> } | null>(null);

  const tenantScope = scope === "tenant";
  const id: string = gateway?.id;
  const fields = FIELDS[id] || [];
  const docs = DOCS[id];

  useEffect(() => {
    if (!open || !id || id === "manual") return;
    setTestResult(null);
    setLoading(true);
    const ask = tenantScope
      ? db.functions.invoke("customer-charges", { body: { action: "gateway-get", gateway: id } })
      : db.functions.invoke("payment-gateways", { body: { action: "get", gateway: id } });
    ask.then(({ data, error }) => {
      setLoading(false);
      if (error) {
        toast({ title: "Erro ao carregar", description: error.message, variant: "destructive" });
        return;
      }
      const { _secrets_set, ...rest } = data?.config || {};
      const defaults: Record<string, string> = {};
      fields.forEach((f) => {
        if (f.options) defaults[f.key] = f.options[f.options.length - 1].value;
      });
      setValues({ ...defaults, ...rest });
      setSecretsSet(_secrets_set || []);
      setWebhookUrl(data?.webhook_url || "");
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, id]);

  const missing = () =>
    fields.find((f) => f.required && !values[f.key]?.trim() && !(f.secret && secretsSet.includes(f.key)));

  const handleFile = (key: string, file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      setValues((v) => ({ ...v, [key]: result.includes(",") ? result.split(",")[1] : result }));
    };
    reader.readAsDataURL(file);
  };

  const handleTest = async () => {
    const m = missing();
    if (m) {
      toast({ title: "Campo obrigatório", description: `Preencha ${m.label}.`, variant: "destructive" });
      return;
    }
    setTesting(true);
    setTestResult(null);
    const { data, error } = tenantScope
      ? await db.functions.invoke("customer-charges", { body: { action: "gateway-test", gateway: id, credentials: values } })
      : await db.functions.invoke("test-gateway", { body: { gateway: id, credentials: values } });
    setTesting(false);
    if (error) {
      setTestResult({ success: false, message: error.message });
      return;
    }
    setTestResult({ success: true, message: data.message, details: data.details });
  };

  const handleSave = async () => {
    const m = missing();
    if (m) {
      toast({ title: "Campo obrigatório", description: `Preencha ${m.label}.`, variant: "destructive" });
      return;
    }
    setSaving(true);
    const { data, error } = tenantScope
      ? await db.functions.invoke("customer-charges", { body: { action: "gateway-save", gateway: id, credentials: values, is_active: true } })
      : await db.functions.invoke("payment-gateways", { body: { action: "save", gateway: id, credentials: values, is_active: true } });
    setSaving(false);
    if (error) {
      toast({ title: "Erro ao salvar", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Gateway configurado", description: data?.message || `${gateway.name} está ativo.` });
    onSave();
    onOpenChange(false);
  };

  const copy = (text: string) => {
    navigator.clipboard.writeText(text);
    toast({ title: "Copiado" });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Configurar {gateway?.name}</DialogTitle>
          <DialogDescription>
            As chaves ficam cifradas no servidor e nunca são exibidas novamente.
            {tenantScope && " O dinheiro cai direto na conta da sua empresa."}
          </DialogDescription>
        </DialogHeader>

        {id === "manual" && !tenantScope ? (
          <ManualPaymentConfig gatewayId={id} onClose={() => { onSave(); onOpenChange(false); }} />
        ) : loading ? (
          <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div>
        ) : (
          <Tabs defaultValue="credentials" className="w-full">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="credentials">Credenciais</TabsTrigger>
              <TabsTrigger value="docs">Como configurar</TabsTrigger>
            </TabsList>

            <TabsContent value="credentials" className="space-y-4 mt-4">
              {fields.map((f) => {
                const saved = f.secret && secretsSet.includes(f.key);
                if (f.options) {
                  return (
                    <div key={f.key} className="space-y-2">
                      <Label>{f.label}</Label>
                      <Select value={values[f.key] || f.options[f.options.length - 1].value} onValueChange={(v) => setValues((s) => ({ ...s, [f.key]: v }))}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {f.options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                  );
                }
                return (
                  <div key={f.key} className="space-y-2">
                    <Label htmlFor={f.key} className="flex items-center gap-2">
                      {f.label}{f.required && " *"}
                      {saved && <span className="inline-flex items-center gap-1 text-xs text-green-600"><ShieldCheck className="h-3 w-3" /> salvo</span>}
                    </Label>
                    {f.file ? (
                      <Input id={f.key} type="file" accept={f.file} onChange={(e) => handleFile(f.key, e.target.files?.[0])} />
                    ) : (
                      <Input
                        id={f.key}
                        type={f.secret ? "password" : "text"}
                        autoComplete="off"
                        placeholder={saved ? "•••••••• (deixe em branco para manter)" : f.placeholder}
                        value={values[f.key] || ""}
                        onChange={(e) => setValues((s) => ({ ...s, [f.key]: e.target.value.trim() }))}
                        maxLength={f.secret ? 4000 : 500}
                      />
                    )}
                    {f.hint && <p className="text-xs text-muted-foreground">{f.hint}</p>}
                  </div>
                );
              })}

              {webhookUrl && (
                <div className="space-y-2">
                  <Label>URL de notificação (webhook)</Label>
                  <div className="flex gap-2">
                    <Input readOnly value={webhookUrl} className="font-mono text-xs" />
                    <Button type="button" variant="outline" size="icon" onClick={() => copy(webhookUrl)} title="Copiar"><Copy className="h-4 w-4" /></Button>
                  </div>
                  <p className="text-xs text-muted-foreground">O endereço precisa ser público (domínio com HTTPS) para o gateway avisar os pagamentos.</p>
                </div>
              )}

              {testResult && (
                <Alert variant={testResult.success ? "default" : "destructive"}>
                  {testResult.success ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
                  <AlertDescription>
                    <div className="font-semibold">{testResult.message}</div>
                    {testResult.details && Object.entries(testResult.details).filter(([, v]) => v !== null && v !== "" && typeof v !== "object").map(([k, v]) => (
                      <div key={k} className="text-sm">{k}: {String(v)}</div>
                    ))}
                  </AlertDescription>
                </Alert>
              )}

              <div className="flex gap-2">
                <Button onClick={handleTest} variant="outline" disabled={testing || saving} className="flex-1">
                  {testing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Testar conexão
                </Button>
                <Button onClick={handleSave} disabled={saving || testing} className="flex-1">
                  {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Salvar e ativar
                </Button>
              </div>
            </TabsContent>

            <TabsContent value="docs" className="space-y-4 mt-4">
              {docs && (
                <Alert>
                  <Info className="h-4 w-4" />
                  <AlertDescription>
                    <p className="text-sm mb-3">{docs.instructions}</p>
                    <ul className="list-disc list-inside space-y-1 text-sm">
                      {docs.links.map((link) => (
                        <li key={link.url}>
                          <a href={link.url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline inline-flex items-center gap-1">
                            {link.label} <ExternalLink className="h-3 w-3" />
                          </a>
                        </li>
                      ))}
                    </ul>
                  </AlertDescription>
                </Alert>
              )}
            </TabsContent>
          </Tabs>
        )}
      </DialogContent>
    </Dialog>
  );
}
