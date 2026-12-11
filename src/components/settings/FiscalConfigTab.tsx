import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Save, Loader2, Info } from "lucide-react";
import { db } from "@/lib/db";
import { useTenantAccess } from "@/hooks/useTenantAccess";
import { useLanguage } from "@/hooks/useLanguage";
import { useToast } from "@/hooks/use-toast";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { FiscalDisableCard } from "@/components/settings/FiscalDisableCard";

export function FiscalConfigTab() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const { tenantId } = useTenantAccess();
  const queryClient = useQueryClient();

  const { data: config, isLoading } = useQuery({
    queryKey: ["fiscal_config", tenantId],
    queryFn: async () => {
      if (!tenantId) return null;
      const { data } = await db.from("fiscal_config").select("*").eq("tenant_id", tenantId).maybeSingle();
      return data;
    },
    enabled: !!tenantId,
  });

  const [form, setForm] = useState({
    cnpj: "", inscricao_estadual: "", razao_social: "", nome_fantasia: "",
    street: "", number: "", complement: "", neighborhood: "", city: "", state: "", zip_code: "",
    csc_token: "", csc_id: "", ambiente: "homologacao", serie_nfce: "1", numero_nfce: "1",
    nfe_provider: "none", nfe_api_key: "", is_active: false,
    webmania_consumer_key: "", webmania_consumer_secret: "", webmania_access_token: "",
    webmania_access_token_secret: "", webmania_classe_imposto: "",
    webmania_nfse_token: "", webmania_nfse_classe_imposto: "",
  });

  useEffect(() => {
    if (config) {
      const addr = (config as any).endereco || {};
      setForm({
        cnpj: config.cnpj || "", inscricao_estadual: config.inscricao_estadual || "",
        razao_social: config.razao_social || "", nome_fantasia: config.nome_fantasia || "",
        street: addr.street || "", number: addr.number || "", complement: addr.complement || "",
        neighborhood: addr.neighborhood || "", city: addr.city || "", state: addr.state || "", zip_code: addr.zip_code || "",
        csc_token: config.csc_token || "", csc_id: config.csc_id || "",
        ambiente: config.ambiente || "homologacao",
        serie_nfce: config.serie_nfce?.toString() || "1", numero_nfce: config.numero_nfce?.toString() || "1",
        nfe_provider: (config as any).nfe_provider || "none", nfe_api_key: (config as any).nfe_api_key || "",
        is_active: config.is_active || false,
        webmania_consumer_key: (config as any).webmania_consumer_key || "",
        webmania_consumer_secret: (config as any).webmania_consumer_secret || "",
        webmania_access_token: (config as any).webmania_access_token || "",
        webmania_access_token_secret: (config as any).webmania_access_token_secret || "",
        webmania_classe_imposto: (config as any).webmania_classe_imposto || "",
        webmania_nfse_token: (config as any).webmania_nfse_token || "",
        webmania_nfse_classe_imposto: (config as any).webmania_nfse_classe_imposto || "",
      });
    }
  }, [config]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!tenantId) throw new Error("Missing tenant");
      const data = {
        tenant_id: tenantId, cnpj: form.cnpj, inscricao_estadual: form.inscricao_estadual,
        razao_social: form.razao_social, nome_fantasia: form.nome_fantasia,
        endereco: { street: form.street, number: form.number, complement: form.complement, neighborhood: form.neighborhood, city: form.city, state: form.state, zip_code: form.zip_code },
        csc_token: form.csc_token, csc_id: form.csc_id, ambiente: form.ambiente,
        serie_nfce: parseInt(form.serie_nfce), numero_nfce: parseInt(form.numero_nfce),
        nfe_provider: form.nfe_provider, nfe_api_key: form.nfe_api_key, is_active: form.is_active,
        webmania_consumer_key: form.webmania_consumer_key,
        webmania_consumer_secret: form.webmania_consumer_secret,
        webmania_access_token: form.webmania_access_token,
        webmania_access_token_secret: form.webmania_access_token_secret,
        webmania_classe_imposto: form.webmania_classe_imposto,
        webmania_nfse_token: form.webmania_nfse_token,
        webmania_nfse_classe_imposto: form.webmania_nfse_classe_imposto,
      };
      if (config) {
        const { error } = await db.from("fiscal_config").update(data).eq("id", config.id);
        if (error) throw error;
      } else {
        const { error } = await db.from("fiscal_config").insert(data);
        if (error) throw error;
      }
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["fiscal_config"] }); toast({ title: t("fiscal.saved") }); },
    onError: () => toast({ title: t("fiscal.saveError"), variant: "destructive" }),
  });

  if (isLoading) return <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div>;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>{t("fiscal.companyData")}</CardTitle>
          <CardDescription>{t("fiscal.subtitle")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-2 mb-4">
            <Switch checked={form.is_active} onCheckedChange={(v) => setForm({ ...form, is_active: v })} />
            <Label>{t("fiscal.activate")}</Label>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2"><Label>{t("fiscal.cnpj")}</Label><Input value={form.cnpj} onChange={(e) => setForm({ ...form, cnpj: e.target.value })} placeholder="00.000.000/0000-00" /></div>
            <div className="space-y-2"><Label>{t("fiscal.inscricaoEstadual")}</Label><Input value={form.inscricao_estadual} onChange={(e) => setForm({ ...form, inscricao_estadual: e.target.value })} /></div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2"><Label>{t("fiscal.razaoSocial")}</Label><Input value={form.razao_social} onChange={(e) => setForm({ ...form, razao_social: e.target.value })} /></div>
            <div className="space-y-2"><Label>{t("fiscal.nomeFantasia")}</Label><Input value={form.nome_fantasia} onChange={(e) => setForm({ ...form, nome_fantasia: e.target.value })} /></div>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div className="col-span-2 space-y-2"><Label>{t("fiscal.street")}</Label><Input value={form.street} onChange={(e) => setForm({ ...form, street: e.target.value })} /></div>
            <div className="space-y-2"><Label>{t("fiscal.number")}</Label><Input value={form.number} onChange={(e) => setForm({ ...form, number: e.target.value })} /></div>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div className="space-y-2"><Label>{t("fiscal.neighborhood")}</Label><Input value={form.neighborhood} onChange={(e) => setForm({ ...form, neighborhood: e.target.value })} /></div>
            <div className="space-y-2"><Label>{t("fiscal.city")}</Label><Input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></div>
            <div className="space-y-2"><Label>{t("fiscal.state")}</Label><Input value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} maxLength={2} /></div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>{t("fiscal.nfceConfig")}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2"><Label>{t("fiscal.cscToken")}</Label><Input value={form.csc_token} onChange={(e) => setForm({ ...form, csc_token: e.target.value })} /></div>
            <div className="space-y-2"><Label>{t("fiscal.cscId")}</Label><Input value={form.csc_id} onChange={(e) => setForm({ ...form, csc_id: e.target.value })} /></div>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label>{t("fiscal.ambiente")}</Label>
              <Select value={form.ambiente} onValueChange={(v) => setForm({ ...form, ambiente: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="homologacao">{t("fiscal.homologacao")}</SelectItem>
                  <SelectItem value="producao">{t("fiscal.producao")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2"><Label>{t("fiscal.serieNfce")}</Label><Input type="number" value={form.serie_nfce} onChange={(e) => setForm({ ...form, serie_nfce: e.target.value })} /></div>
            <div className="space-y-2"><Label>{t("fiscal.numeroNfce")}</Label><Input type="number" value={form.numero_nfce} onChange={(e) => setForm({ ...form, numero_nfce: e.target.value })} /></div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("fiscal.nfeProvider")}</CardTitle>
          <CardDescription>{t("fiscal.nfeProviderDesc")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Alert><Info className="h-4 w-4" /><AlertDescription>
            Escolha quem emite a nota. Nos dois casos a conta é criada no provedor, e o certificado digital A1 (e o CSC
            da NFC-e) ficam no painel dele; aqui vão só as credenciais da API. Use "Homologação" para testar, sem valor
            fiscal. Cada produto precisa de NCM; CFOP, CST/CSOSN e origem usam 5102, 102 e 0 quando vazios.
          </AlertDescription></Alert>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>{t("fiscal.nfeProvider")}</Label>
              <Select value={form.nfe_provider} onValueChange={(v) => setForm({ ...form, nfe_provider: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t("fiscal.nfeProviders.none")}</SelectItem>
                  <SelectItem value="focus_nfe">Focus NFe (NFC-e e NF-e)</SelectItem>
                  <SelectItem value="webmania">Webmania (NFC-e, NF-e e NFS-e, com contingência offline)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {form.nfe_provider === "focus_nfe" && (
              <div className="space-y-2">
                <Label>Token da API (Focus NFe)</Label>
                <Input type="password" value={form.nfe_api_key} onChange={(e) => setForm({ ...form, nfe_api_key: e.target.value })} />
                <p className="text-xs text-muted-foreground">Painel da Focus NFe › Empresas › Token, do mesmo ambiente escolhido acima.</p>
              </div>
            )}
          </div>

          {form.nfe_provider === "webmania" && (
            <div className="space-y-4 border-t pt-4">
              <p className="text-sm text-muted-foreground">
                A Webmania emite NFC-e, NF-e e NFS-e e, quando a SEFAZ cai, emite a NFC-e em <strong>contingência offline</strong>:
                o DANFE sai na hora para entregar ao cliente e a nota é transmitida sozinha quando a SEFAZ voltar.
                As quatro credenciais ficam no painel da Webmania, em API › Credenciais.
              </p>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2"><Label>Consumer Key</Label><Input type="password" value={form.webmania_consumer_key} onChange={(e) => setForm({ ...form, webmania_consumer_key: e.target.value })} /></div>
                <div className="space-y-2"><Label>Consumer Secret</Label><Input type="password" value={form.webmania_consumer_secret} onChange={(e) => setForm({ ...form, webmania_consumer_secret: e.target.value })} /></div>
                <div className="space-y-2"><Label>Access Token</Label><Input type="password" value={form.webmania_access_token} onChange={(e) => setForm({ ...form, webmania_access_token: e.target.value })} /></div>
                <div className="space-y-2"><Label>Access Token Secret</Label><Input type="password" value={form.webmania_access_token_secret} onChange={(e) => setForm({ ...form, webmania_access_token_secret: e.target.value })} /></div>
                <div className="space-y-2">
                  <Label>Classe de imposto</Label>
                  <Input value={form.webmania_classe_imposto} onChange={(e) => setForm({ ...form, webmania_classe_imposto: e.target.value })} />
                  <p className="text-xs text-muted-foreground">O código da classe cadastrada no painel da Webmania: é ela que carrega CFOP, CST/CSOSN e alíquotas.</p>
                </div>
              </div>
              <p className="text-sm text-muted-foreground">
                A <strong>nota de serviço (NFS-e)</strong> é outra API da Webmania, com token próprio. Preencha abaixo só
                se a loja também emite serviço. Sem isso, a NFS-e nem aparece no PDV.
              </p>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Access Token da API 2.0 (NFS-e)</Label>
                  <Input type="password" value={form.webmania_nfse_token} onChange={(e) => setForm({ ...form, webmania_nfse_token: e.target.value })} />
                </div>
                <div className="space-y-2">
                  <Label>Classe de imposto da NFS-e</Label>
                  <Input value={form.webmania_nfse_classe_imposto} onChange={(e) => setForm({ ...form, webmania_nfse_classe_imposto: e.target.value })} />
                  <p className="text-xs text-muted-foreground">Vazio usa a mesma classe da NFC-e.</p>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending} className="w-full">
        {saveMutation.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}
        {t("common.save")}
      </Button>

      {config?.is_active && ["focus_nfe", "webmania"].includes((config as any).nfe_provider) && <FiscalDisableCard tenantId={tenantId} />}
    </div>
  );
}
