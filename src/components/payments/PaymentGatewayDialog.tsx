import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Loader2, CheckCircle2, XCircle, Info, ExternalLink } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { z } from "zod";
import { ManualPaymentConfig } from "./ManualPaymentConfig";

interface PaymentGatewayDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  gateway: any;
  onSave: () => void;
}

// Validation schemas for all gateways
const asaasSchema = z.object({
  api_key: z.string().min(1, "API Key é obrigatória").max(500),
  mode: z.enum(['sandbox', 'production']).default('production'),
});

const stripeSchema = z.object({
  secret_key: z.string().min(1, "Secret Key é obrigatória").max(500),
  publishable_key: z.string().min(1, "Publishable Key é obrigatória").max(500),
});

const mercadopagoSchema = z.object({
  access_token: z.string().min(1, "Access Token é obrigatório").max(500),
  public_key: z.string().min(1, "Public Key é obrigatória").max(500),
});

const paypalSchema = z.object({
  client_id: z.string().min(1, "Client ID é obrigatório").max(500),
  client_secret: z.string().min(1, "Client Secret é obrigatório").max(500),
  mode: z.enum(['sandbox', 'live']).default('sandbox'),
});

const efiSchema = z.object({
  client_id: z.string().min(1, "Client ID é obrigatório").max(500),
  client_secret: z.string().min(1, "Client Secret é obrigatório").max(500),
  certificate: z.string().optional(),
  mode: z.enum(['sandbox', 'production']).default('production'),
  pix_key: z.string().optional(),
});

const openpixSchema = z.object({
  app_id: z.string().min(1, "App ID é obrigatório").max(500),
  api_key: z.string().optional(),
  webhook_secret: z.string().optional(),
});

const pagbankSchema = z.object({
  token: z.string().min(1, "Token é obrigatório").max(500),
  email: z.string().email("Email inválido").optional().or(z.literal("")),
  mode: z.enum(['sandbox', 'production']).default('production'),
});

const interSchema = z.object({
  client_id: z.string().min(1, "Client ID é obrigatório").max(500),
  client_secret: z.string().min(1, "Client Secret é obrigatório").max(500),
  certificate: z.string().optional(),
  account_number: z.string().optional(),
});

const suitpaySchema = z.object({
  client_id: z.string().min(1, "Client ID é obrigatório").max(500),
  client_secret: z.string().min(1, "Client Secret é obrigatório").max(500),
  mode: z.enum(['sandbox', 'production']).default('production'),
});

const paggueSchema = z.object({
  api_key: z.string().min(1, "API Key é obrigatória").max(500),
  api_secret: z.string().min(1, "API Secret é obrigatório").max(500),
  company_id: z.string().optional(),
});

const cryptomusSchema = z.object({
  merchant_id: z.string().min(1, "Merchant UUID é obrigatório").max(500),
  api_key: z.string().min(1, "API Key é obrigatória").max(500),
  mode: z.enum(['sandbox', 'production']).default('production'),
});

const caktoSchema = z.object({
  api_key: z.string().min(1, "API Key é obrigatória").max(500),
  secret_key: z.string().min(1, "Secret Key é obrigatória").max(500),
  mode: z.enum(['sandbox', 'production']).default('production'),
});

const schemas: Record<string, z.ZodSchema> = {
  asaas: asaasSchema,
  stripe: stripeSchema,
  mercadopago: mercadopagoSchema,
  paypal: paypalSchema,
  efi: efiSchema,
  openpix: openpixSchema,
  pagbank: pagbankSchema,
  inter: interSchema,
  suitpay: suitpaySchema,
  paggue: paggueSchema,
  cryptomus: cryptomusSchema,
  cakto: caktoSchema,
};

const gatewayDocs: Record<string, { links: Array<{ label: string; url: string }>; instructions: string }> = {
  asaas: {
    instructions: "Acesse o painel do ASAAS em Integrações → API para obter sua chave. Use o ambiente Sandbox para testes antes de ir para Produção.",
    links: [
      { label: "Documentação oficial", url: "https://docs.asaas.com" },
      { label: "Obter API Key", url: "https://www.asaas.com/painel/integracoes" },
    ],
  },
  stripe: {
    instructions: "No dashboard do Stripe, vá em Developers → API Keys. Use a Secret Key (sk_) e a Publishable Key (pk_).",
    links: [
      { label: "Documentação oficial", url: "https://stripe.com/docs/api" },
      { label: "Obter API Keys", url: "https://dashboard.stripe.com/apikeys" },
    ],
  },
  mercadopago: {
    instructions: "No painel do Mercado Pago, acesse Suas Integrações → Credenciais para obter Access Token e Public Key.",
    links: [
      { label: "Documentação oficial", url: "https://www.mercadopago.com.br/developers" },
      { label: "Obter credenciais", url: "https://www.mercadopago.com.br/developers/panel/credentials" },
    ],
  },
  paypal: {
    instructions: "No PayPal Developer Dashboard, crie um App em Apps & Credentials para obter Client ID e Secret.",
    links: [
      { label: "Documentação oficial", url: "https://developer.paypal.com/api/rest/" },
      { label: "PayPal Dashboard", url: "https://developer.paypal.com/dashboard/" },
      { label: "Configurar Webhooks", url: "https://developer.paypal.com/api/rest/webhooks/" },
    ],
  },
  efi: {
    instructions: "No painel da Efí (antiga Gerencianet), acesse API → Minhas Aplicações. Crie uma aplicação para obter Client ID e Secret. Para Pix, é necessário o certificado .p12 e a chave Pix cadastrada.",
    links: [
      { label: "Documentação oficial", url: "https://dev.efipay.com.br/docs/api-pix" },
      { label: "Painel Efí", url: "https://app.efipay.com.br" },
      { label: "Gerar Certificado", url: "https://dev.efipay.com.br/docs/api-pix/credenciais" },
    ],
  },
  openpix: {
    instructions: "No painel da Woovi/OpenPix, acesse API/Plugins → Criar Novo App. Copie o App ID gerado. Configure o Webhook Secret para validar notificações.",
    links: [
      { label: "Documentação oficial", url: "https://developers.openpix.com.br" },
      { label: "Painel OpenPix", url: "https://app.openpix.com" },
      { label: "API Reference", url: "https://developers.openpix.com.br/api" },
    ],
  },
  pagbank: {
    instructions: "No PagBank (antigo PagSeguro), acesse Vendas Online → Integrações para obter o Token de integração. Use seu email de cadastro como identificador.",
    links: [
      { label: "Documentação oficial", url: "https://dev.pagbank.uol.com.br" },
      { label: "Painel PagBank", url: "https://minhaconta.pagseguro.uol.com.br" },
      { label: "Obter Token", url: "https://dev.pagbank.uol.com.br/reference/connect-auth" },
    ],
  },
  inter: {
    instructions: "No Internet Banking do Banco Inter, acesse Banking → API Banking → Nova Aplicação. Gere o certificado .crt e .key para autenticação mútua (mTLS).",
    links: [
      { label: "Documentação oficial", url: "https://developers.inter.co" },
      { label: "Portal Developers", url: "https://developers.inter.co/references/token" },
      { label: "API Pix Inter", url: "https://developers.inter.co/references/pix" },
    ],
  },
  suitpay: {
    instructions: "No painel do SuitPay, acesse Configurações → API para obter Client ID e Client Secret. Use o ambiente Sandbox para testes.",
    links: [
      { label: "Documentação oficial", url: "https://docs.suitpay.app" },
      { label: "Painel SuitPay", url: "https://app.suitpay.app" },
    ],
  },
  paggue: {
    instructions: "No painel do Paggue, acesse Integrações → API para obter a API Key e API Secret. Informe o Company ID se necessário para split de pagamentos.",
    links: [
      { label: "Documentação oficial", url: "https://docs.paggue.io" },
      { label: "Painel Paggue", url: "https://app.paggue.io" },
    ],
  },
  cryptomus: {
    instructions: "No painel do Cryptomus, acesse Settings → API para obter o Merchant UUID e API Key. Use o Sandbox para testes antes de ir para produção. Suporta USDT, BTC, ETH e mais de 15 criptomoedas.",
    links: [
      { label: "Documentação oficial", url: "https://doc.cryptomus.com" },
      { label: "Painel Cryptomus", url: "https://app.cryptomus.com" },
      { label: "API Reference", url: "https://doc.cryptomus.com/payments/creating-invoice" },
    ],
  },
  cakto: {
    instructions: "No painel da Cakto, acesse Configurações → API para obter a API Key e Secret Key. Suporta Pix, Cartão de Crédito e Boleto. Use o ambiente Sandbox para testes.",
    links: [
      { label: "Documentação oficial", url: "https://docs.cakto.com.br" },
      { label: "Painel Cakto", url: "https://app.cakto.com.br" },
    ],
  },
};

export function PaymentGatewayDialog({ open, onOpenChange, gateway, onSave }: PaymentGatewayDialogProps) {
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<any>(null);
  const [credentials, setCredentials] = useState<any>({});

  const getSchema = () => schemas[gateway?.id];

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const schema = getSchema();
      if (!schema) throw new Error('Gateway não suportado para teste');
      const validation = schema.safeParse(credentials);
      if (!validation.success) {
        toast({ title: "Erro de validação", description: validation.error.errors[0].message, variant: "destructive" });
        setTesting(false);
        return;
      }
      const { data, error } = await supabase.functions.invoke('test-gateway', {
        body: { gateway: gateway.id, credentials },
      });
      if (error) throw error;
      setTestResult(data);
      toast({ title: data.success ? "Teste bem-sucedido" : "Teste falhou", description: data.message, variant: data.success ? "default" : "destructive" });
    } catch (error: any) {
      setTestResult({ success: false, message: error.message || 'Erro ao testar conexão' });
      toast({ title: "Erro ao testar", description: error.message, variant: "destructive" });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const schema = getSchema();
      if (schema) {
        const validation = schema.safeParse(credentials);
        if (!validation.success) {
          toast({ title: "Erro de validação", description: validation.error.errors[0].message, variant: "destructive" });
          setSaving(false);
          return;
        }
      }

      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Usuário não autenticado');

      const { data: isSuperAdmin } = await supabase
        .from("user_roles").select("role").eq("user_id", user.id).eq("role", "super_admin").maybeSingle();
      if (!isSuperAdmin) throw new Error('Apenas Super Admins podem configurar gateways de pagamento globais');

      const { data: existingGateway } = await supabase
        .from("payment_gateways").select("id").eq("gateway_name", gateway.id).is("tenant_id", null).maybeSingle();

      const gatewayData: any = {
        gateway_name: gateway.id,
        is_active: true,
        config: credentials,
        api_key_encrypted: credentials.api_key || credentials.access_token || credentials.secret_key || credentials.token || credentials.app_id || null,
        tenant_id: null,
      };

      let error;
      if (existingGateway) {
        const result = await supabase.from("payment_gateways").update(gatewayData).eq("id", existingGateway.id);
        error = result.error;
      } else {
        const result = await supabase.from("payment_gateways").insert(gatewayData);
        error = result.error;
      }
      if (error) throw error;

      toast({ title: "Gateway configurado", description: `${gateway.name} foi configurado com sucesso` });
      onSave();
      onOpenChange(false);
    } catch (error: any) {
      toast({ title: "Erro ao salvar", description: error.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const updateCred = (key: string, value: string) => {
    setCredentials((prev: any) => ({ ...prev, [key]: value.trim() }));
  };

  const renderCredentialFields = () => {
    const id = gateway?.id;
    if (!id) return null;

    switch (id) {
      case 'asaas':
        return (
          <>
            <FieldSelect label="Ambiente *" value={credentials.mode || 'production'} onChange={(v) => updateCred('mode', v)}
              options={[{ value: 'sandbox', label: 'Sandbox (Testes)' }, { value: 'production', label: 'Produção' }]}
              hint="Escolha o ambiente que corresponde à sua API Key" />
            <FieldInput label="API Key *" id="api_key" type="password" placeholder="$aact_..." value={credentials.api_key}
              onChange={(v) => updateCred('api_key', v)} hint="Encontre sua API Key em Integrações → API Key" />
          </>
        );
      case 'stripe':
        return (
          <>
            <FieldInput label="Secret Key *" id="secret_key" type="password" placeholder="sk_..." value={credentials.secret_key}
              onChange={(v) => updateCred('secret_key', v)} />
            <FieldInput label="Publishable Key *" id="publishable_key" type="text" placeholder="pk_..." value={credentials.publishable_key}
              onChange={(v) => updateCred('publishable_key', v)} hint="Encontre em Developers → API keys" />
          </>
        );
      case 'mercadopago':
        return (
          <>
            <FieldInput label="Access Token *" id="access_token" type="password" placeholder="APP_USR-..." value={credentials.access_token}
              onChange={(v) => updateCred('access_token', v)} />
            <FieldInput label="Public Key *" id="public_key" type="text" placeholder="APP_USR-..." value={credentials.public_key}
              onChange={(v) => updateCred('public_key', v)} hint="Suas Integrações → Credenciais" />
          </>
        );
      case 'paypal':
        return (
          <>
            <FieldInput label="Client ID *" id="client_id" type="text" placeholder="Client ID" value={credentials.client_id}
              onChange={(v) => updateCred('client_id', v)} />
            <FieldInput label="Client Secret *" id="client_secret" type="password" placeholder="Client Secret" value={credentials.client_secret}
              onChange={(v) => updateCred('client_secret', v)} />
            <FieldSelect label="Ambiente" value={credentials.mode || 'sandbox'} onChange={(v) => updateCred('mode', v)}
              options={[{ value: 'sandbox', label: 'Sandbox (Teste)' }, { value: 'live', label: 'Live (Produção)' }]}
              hint="Apps & Credentials no Dashboard" />
          </>
        );
      case 'efi':
        return (
          <>
            <FieldInput label="Client ID *" id="efi_client_id" type="text" placeholder="Client_Id_..." value={credentials.client_id}
              onChange={(v) => updateCred('client_id', v)} hint="Encontre em API → Minhas Aplicações" />
            <FieldInput label="Client Secret *" id="efi_client_secret" type="password" placeholder="Client_Secret_..." value={credentials.client_secret}
              onChange={(v) => updateCred('client_secret', v)} />
            <FieldInput label="Chave Pix" id="efi_pix_key" type="text" placeholder="sua-chave-pix" value={credentials.pix_key}
              onChange={(v) => updateCred('pix_key', v)} hint="Chave Pix cadastrada na Efí para recebimento" />
            <FieldInput label="Certificado (.p12 base64)" id="efi_certificate" type="password" placeholder="Certificado em base64" value={credentials.certificate}
              onChange={(v) => updateCred('certificate', v)} hint="Converta seu arquivo .p12 para base64 e cole aqui" />
            <FieldSelect label="Ambiente" value={credentials.mode || 'production'} onChange={(v) => updateCred('mode', v)}
              options={[{ value: 'sandbox', label: 'Sandbox (Homologação)' }, { value: 'production', label: 'Produção' }]} />
          </>
        );
      case 'openpix':
        return (
          <>
            <FieldInput label="App ID *" id="openpix_app_id" type="text" placeholder="Q2xpZ..." value={credentials.app_id}
              onChange={(v) => updateCred('app_id', v)} hint="Crie um App em API/Plugins no painel OpenPix" />
            <FieldInput label="API Key (opcional)" id="openpix_api_key" type="password" placeholder="API Key" value={credentials.api_key}
              onChange={(v) => updateCred('api_key', v)} />
            <FieldInput label="Webhook Secret (opcional)" id="openpix_webhook_secret" type="password" placeholder="Webhook Secret" value={credentials.webhook_secret}
              onChange={(v) => updateCred('webhook_secret', v)} hint="Para validar notificações de pagamento" />
          </>
        );
      case 'pagbank':
        return (
          <>
            <FieldInput label="Token *" id="pagbank_token" type="password" placeholder="Token de integração" value={credentials.token}
              onChange={(v) => updateCred('token', v)} hint="Vendas Online → Integrações no painel PagBank" />
            <FieldInput label="Email da conta" id="pagbank_email" type="email" placeholder="seu@email.com" value={credentials.email}
              onChange={(v) => updateCred('email', v)} hint="Email cadastrado no PagBank" />
            <FieldSelect label="Ambiente" value={credentials.mode || 'production'} onChange={(v) => updateCred('mode', v)}
              options={[{ value: 'sandbox', label: 'Sandbox' }, { value: 'production', label: 'Produção' }]} />
          </>
        );
      case 'inter':
        return (
          <>
            <FieldInput label="Client ID *" id="inter_client_id" type="text" placeholder="Client ID" value={credentials.client_id}
              onChange={(v) => updateCred('client_id', v)} hint="Banking → API Banking → Nova Aplicação" />
            <FieldInput label="Client Secret *" id="inter_client_secret" type="password" placeholder="Client Secret" value={credentials.client_secret}
              onChange={(v) => updateCred('client_secret', v)} />
            <FieldInput label="Número da Conta" id="inter_account" type="text" placeholder="12345678" value={credentials.account_number}
              onChange={(v) => updateCred('account_number', v)} />
            <FieldInput label="Certificado (.crt base64)" id="inter_certificate" type="password" placeholder="Certificado base64" value={credentials.certificate}
              onChange={(v) => updateCred('certificate', v)} hint="Certificado mTLS gerado no portal Inter" />
          </>
        );
      case 'suitpay':
        return (
          <>
            <FieldInput label="Client ID *" id="suitpay_client_id" type="text" placeholder="Client ID" value={credentials.client_id}
              onChange={(v) => updateCred('client_id', v)} hint="Configurações → API no painel SuitPay" />
            <FieldInput label="Client Secret *" id="suitpay_client_secret" type="password" placeholder="Client Secret" value={credentials.client_secret}
              onChange={(v) => updateCred('client_secret', v)} />
            <FieldSelect label="Ambiente" value={credentials.mode || 'production'} onChange={(v) => updateCred('mode', v)}
              options={[{ value: 'sandbox', label: 'Sandbox' }, { value: 'production', label: 'Produção' }]} />
          </>
        );
      case 'paggue':
        return (
          <>
            <FieldInput label="API Key *" id="paggue_api_key" type="password" placeholder="API Key" value={credentials.api_key}
              onChange={(v) => updateCred('api_key', v)} hint="Integrações → API no painel Paggue" />
            <FieldInput label="API Secret *" id="paggue_api_secret" type="password" placeholder="API Secret" value={credentials.api_secret}
              onChange={(v) => updateCred('api_secret', v)} />
            <FieldInput label="Company ID (opcional)" id="paggue_company_id" type="text" placeholder="ID da empresa" value={credentials.company_id}
              onChange={(v) => updateCred('company_id', v)} hint="Necessário para split de pagamentos" />
          </>
        );
      case 'cryptomus':
        return (
          <>
            <FieldInput label="Merchant UUID *" id="cryptomus_merchant_id" type="text" placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" value={credentials.merchant_id}
              onChange={(v) => updateCred('merchant_id', v)} hint="Encontre em Settings → API no painel Cryptomus" />
            <FieldInput label="API Key *" id="cryptomus_api_key" type="password" placeholder="API Key" value={credentials.api_key}
              onChange={(v) => updateCred('api_key', v)} hint="Payment API Key do painel Cryptomus" />
            <FieldSelect label="Ambiente" value={credentials.mode || 'production'} onChange={(v) => updateCred('mode', v)}
              options={[{ value: 'sandbox', label: 'Sandbox (Testes)' }, { value: 'production', label: 'Produção' }]}
              hint="Use Sandbox para testar antes de ir para produção" />
          </>
        );
      case 'cakto':
        return (
          <>
            <FieldInput label="API Key *" id="cakto_api_key" type="password" placeholder="API Key" value={credentials.api_key}
              onChange={(v) => updateCred('api_key', v)} hint="Encontre em Configurações → API no painel Cakto" />
            <FieldInput label="Secret Key *" id="cakto_secret_key" type="password" placeholder="Secret Key" value={credentials.secret_key}
              onChange={(v) => updateCred('secret_key', v)} />
            <FieldSelect label="Ambiente" value={credentials.mode || 'production'} onChange={(v) => updateCred('mode', v)}
              options={[{ value: 'sandbox', label: 'Sandbox (Testes)' }, { value: 'production', label: 'Produção' }]}
              hint="Use Sandbox para testar antes de ir para produção" />
          </>
        );
      default:
        return null;
    }
  };

  const docs = gatewayDocs[gateway?.id];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Configurar {gateway?.name}</DialogTitle>
          <DialogDescription>Configure as credenciais do gateway de pagamento</DialogDescription>
        </DialogHeader>

        {gateway?.id === 'manual' ? (
          <ManualPaymentConfig gatewayId={gateway.id} onClose={() => onOpenChange(false)} />
        ) : (
          <Tabs defaultValue="credentials" className="w-full">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="credentials">Credenciais</TabsTrigger>
              <TabsTrigger value="docs">Documentação</TabsTrigger>
            </TabsList>

            <TabsContent value="credentials" className="space-y-4 mt-4">
              {renderCredentialFields()}

              {testResult && (
                <Alert variant={testResult.success ? "default" : "destructive"}>
                  {testResult.success ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
                  <AlertDescription>
                    <div className="font-semibold">{testResult.message}</div>
                    {testResult.accountName && <div className="text-sm mt-1">Conta: {testResult.accountName}</div>}
                    {testResult.email && <div className="text-sm">Email: {testResult.email}</div>}
                    {testResult.environment && <div className="text-sm">Ambiente: {testResult.environment}</div>}
                    {testResult.details && <div className="text-sm mt-1 opacity-80">{testResult.details}</div>}
                    {testResult.success && (
                      <div className="text-sm mt-2 font-semibold text-primary">
                        ⚠️ Não esqueça de clicar em "Salvar Configuração" para concluir!
                      </div>
                    )}
                  </AlertDescription>
                </Alert>
              )}

              <div className="flex gap-2">
                <Button onClick={handleTest} variant="outline" disabled={testing || saving} className="flex-1">
                  {testing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Testar Conexão
                </Button>
                <Button onClick={handleSave} disabled={saving || testing} className="flex-1">
                  {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Salvar Configuração
                </Button>
              </div>
            </TabsContent>

            <TabsContent value="docs" className="space-y-4 mt-4">
              {docs ? (
                <>
                  <Alert>
                    <Info className="h-4 w-4" />
                    <AlertDescription>
                      <p className="text-sm mb-3">{docs.instructions}</p>
                      <div className="font-semibold mb-2">Links úteis:</div>
                      <ul className="list-disc list-inside space-y-1 text-sm">
                        {docs.links.map((link, i) => (
                          <li key={i}>
                            <a href={link.url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline inline-flex items-center gap-1">
                              {link.label} <ExternalLink className="h-3 w-3" />
                            </a>
                          </li>
                        ))}
                      </ul>
                    </AlertDescription>
                  </Alert>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">Documentação não disponível para este gateway.</p>
              )}
            </TabsContent>
          </Tabs>
        )}
      </DialogContent>
    </Dialog>
  );
}

// Reusable field components
function FieldInput({ label, id, type, placeholder, value, onChange, hint }: {
  label: string; id: string; type: string; placeholder: string; value?: string;
  onChange: (v: string) => void; hint?: string;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type={type} placeholder={placeholder} value={value || ''} onChange={(e) => onChange(e.target.value)} maxLength={500} />
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function FieldSelect({ label, value, onChange, options, hint }: {
  label: string; value: string; onChange: (v: string) => void;
  options: Array<{ value: string; label: string }>; hint?: string;
}) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger><SelectValue /></SelectTrigger>
        <SelectContent>
          {options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
        </SelectContent>
      </Select>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
