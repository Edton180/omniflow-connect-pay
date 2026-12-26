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
import { SefazCertificateCard } from "@/components/settings/SefazCertificateCard";
import { FiscalBranchesCard } from "@/components/settings/FiscalBranchesCard";
import { RtcCodePicker } from "@/components/fiscal/RtcCodePicker";
import { REGIMES, useRtcStatus } from "@/lib/rtc";

export function FiscalConfigTab() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const { tenantId } = useTenantAccess();
  const queryClient = useQueryClient();

  const { data: config, isLoading } = useQuery({
    queryKey: ["fiscal_config", tenantId],
    queryFn: async () => {
      if (!tenantId) return null;
      const { data } = await db.from("fiscal_config").select("*").eq("tenant_id", tenantId).is("store_id", null).maybeSingle();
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
    regime_tributario: "", codigo_municipio_ibge: "", cclass_trib_padrao: "",
    aliquota_cbs: "", aliquota_ibs_uf: "", aliquota_ibs_mun: "",
    serie_nfe: "1", numero_nfe: "1", aliquota_icms: "",
    inscricao_municipal: "", nfse_ctribnac: "", nfse_ctribmun: "", nfse_aliquota_iss: "", serie_nfse: "1", numero_nfse: "1",
  });
  const { data: rtcStatus } = useRtcStatus();
  const num = (v: unknown) => (v === null || v === undefined || v === "" ? "" : String(v));
  const dec = (v: string) => (v.trim() === "" ? null : parseFloat(v.replace(",", ".")));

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
        regime_tributario: (config as any).regime_tributario || "",
        codigo_municipio_ibge: (config as any).codigo_municipio_ibge || "",
        cclass_trib_padrao: (config as any).cclass_trib_padrao || "",
        aliquota_cbs: num((config as any).aliquota_cbs),
        aliquota_ibs_uf: num((config as any).aliquota_ibs_uf),
        aliquota_ibs_mun: num((config as any).aliquota_ibs_mun),
        serie_nfe: (config as any).serie_nfe?.toString() || "1", numero_nfe: (config as any).numero_nfe?.toString() || "1",
        aliquota_icms: num((config as any).aliquota_icms),
        inscricao_municipal: (config as any).inscricao_municipal || "", nfse_ctribnac: (config as any).nfse_ctribnac || "",
        nfse_ctribmun: (config as any).nfse_ctribmun || "", nfse_aliquota_iss: num((config as any).nfse_aliquota_iss),
        serie_nfse: (config as any).serie_nfse?.toString() || "1", numero_nfse: (config as any).numero_nfse?.toString() || "1",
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
        regime_tributario: form.regime_tributario || null,
        codigo_municipio_ibge: form.codigo_municipio_ibge || null,
        cclass_trib_padrao: form.cclass_trib_padrao || null,
        aliquota_cbs: dec(form.aliquota_cbs), aliquota_ibs_uf: dec(form.aliquota_ibs_uf), aliquota_ibs_mun: dec(form.aliquota_ibs_mun),
        serie_nfe: parseInt(form.serie_nfe) || 1, numero_nfe: parseInt(form.numero_nfe) || 1, aliquota_icms: dec(form.aliquota_icms),
        inscricao_municipal: form.inscricao_municipal.trim() || null,
        nfse_ctribnac: form.nfse_ctribnac.replace(/\D/g, "") || null, nfse_ctribmun: form.nfse_ctribmun.replace(/\D/g, "") || null,
        nfse_aliquota_iss: dec(form.nfse_aliquota_iss), serie_nfse: parseInt(form.serie_nfse) || 1, numero_nfse: parseInt(form.numero_nfse) || 1,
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
          <div className="grid grid-cols-4 gap-4">
            <div className="space-y-2"><Label>CEP</Label><Input value={form.zip_code} onChange={(e) => setForm({ ...form, zip_code: e.target.value })} placeholder="00000-000" /></div>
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
            {form.nfe_provider === "sefaz_direto"
              ? <>Emissão direta: o sistema monta, assina e envia a nota à SEFAZ do estado, sem provedor e sem mensalidade de terceiros.
                Precisa do certificado A1 da empresa (abaixo), do regime tributário e do código IBGE do município (em Reforma tributária),
                e o DANFE sai com a logo da nota (Configurações › Sua marca). Use "Homologação" para testar, sem valor fiscal.</>
              : <>Com Focus NFe ou Webmania a conta é criada no provedor, e o certificado digital A1 (e o CSC da NFC-e) ficam no painel
                dele; aqui vão só as credenciais da API. Use "Homologação" para testar, sem valor fiscal.</>}
            {" "}Cada produto precisa de NCM (o serviço da NFS-e, não); CFOP, CST/CSOSN e origem usam 5102, 102 e 0 quando vazios.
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
                  <SelectItem value="sefaz_direto">SEFAZ direto, sem provedor (NFC-e, NF-e e NFS-e nacional)</SelectItem>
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

          {form.nfe_provider === "sefaz_direto" && (
            <div className="grid grid-cols-3 gap-4 border-t pt-4">
              <div className="space-y-2"><Label>Série da NF-e</Label><Input type="number" min={0} value={form.serie_nfe} onChange={(e) => setForm({ ...form, serie_nfe: e.target.value })} /></div>
              <div className="space-y-2"><Label>Próximo número da NF-e</Label><Input type="number" min={1} value={form.numero_nfe} onChange={(e) => setForm({ ...form, numero_nfe: e.target.value })} /></div>
              <div className="space-y-2">
                <Label>Alíquota de ICMS (%)</Label>
                <Input value={form.aliquota_icms} inputMode="decimal" onChange={(e) => setForm({ ...form, aliquota_icms: e.target.value })} placeholder="Só regime normal, CST 00" />
              </div>
              <p className="col-span-3 text-xs text-muted-foreground">
                Simples Nacional e MEI: ICMS pelo CSOSN do produto (102, 103, 300, 400 ou 500), sem destaque de PIS e COFINS.
                Lucro Presumido e Real: ICMS pelo CST do produto (00, 40, 41, 50 ou 60) e PIS/COFINS pela alíquota do regime. Confirme com o contador.
              </p>
              <div className="col-span-3 border-t pt-4">
                <p className="text-sm font-medium">NFS-e (nota de serviço) pelo emissor nacional</p>
                <p className="text-xs text-muted-foreground">
                  Vai direto à Sefin Nacional com o mesmo certificado A1. O município da empresa precisa ter aderido ao emissor nacional
                  e a empresa precisa estar habilitada nele (para testar, também na produção restrita).
                </p>
              </div>
              <div className="space-y-2"><Label>Inscrição municipal</Label><Input value={form.inscricao_municipal} onChange={(e) => setForm({ ...form, inscricao_municipal: e.target.value })} placeholder="Se o município exigir" /></div>
              <div className="space-y-2">
                <Label>Código de tributação nacional</Label>
                <Input value={form.nfse_ctribnac} maxLength={8} inputMode="numeric" onChange={(e) => setForm({ ...form, nfse_ctribnac: e.target.value })} placeholder="6 números, ex.: 060101" />
              </div>
              <div className="space-y-2">
                <Label>Código municipal (opcional)</Label>
                <Input value={form.nfse_ctribmun} maxLength={3} inputMode="numeric" onChange={(e) => setForm({ ...form, nfse_ctribmun: e.target.value })} placeholder="3 números" />
              </div>
              <div className="space-y-2"><Label>Série da DPS</Label><Input type="number" min={1} value={form.serie_nfse} onChange={(e) => setForm({ ...form, serie_nfse: e.target.value })} /></div>
              <div className="space-y-2"><Label>Próximo número da DPS</Label><Input type="number" min={1} value={form.numero_nfse} onChange={(e) => setForm({ ...form, numero_nfse: e.target.value })} /></div>
              <div className="space-y-2">
                <Label>Alíquota do ISS (%)</Label>
                <Input value={form.nfse_aliquota_iss} inputMode="decimal" onChange={(e) => setForm({ ...form, nfse_aliquota_iss: e.target.value })} placeholder="Fora do Simples; vazio = do município" />
              </div>
              <p className="col-span-3 text-xs text-muted-foreground">
                O código de tributação nacional é o item da lista de serviços (LC 116) com subitem e desdobro. O NBS de cada serviço vem do
                cadastro do produto. Itens de serviço não precisam de NCM.
              </p>
            </div>
          )}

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

      <Card>
        <CardHeader>
          <CardTitle>Reforma tributária (CBS e IBS)</CardTitle>
          <CardDescription>
            Com isto o sistema estima a CBS e o IBS de cada venda e orçamento pela Calculadora de Tributos da Receita Federal.
            É uma estimativa: o imposto da nota continua sendo calculado pelo provedor fiscal.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Alert variant={rtcStatus?.available ? "default" : "destructive"}><Info className="h-4 w-4" /><AlertDescription>
            {rtcStatus?.available
              ? `Calculadora da Receita conectada (versão ${rtcStatus.version || "?"}, tabelas ${rtcStatus.tables || "?"}).`
              : `${rtcStatus?.message || "Calculadora da Receita não encontrada."} O administrador do servidor liga a calculadora com COMPOSE_PROFILES=fiscal.`}
          </AlertDescription></Alert>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Regime tributário</Label>
              <Select value={form.regime_tributario || "none"} onValueChange={(v) => setForm({ ...form, regime_tributario: v === "none" ? "" : v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Não informado</SelectItem>
                  {REGIMES.map((r) => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">{REGIMES.find((r) => r.value === form.regime_tributario)?.hint || "No Simples Nacional e no MEI a CBS e o IBS vão dentro do DAS, então a estimativa não aparece."}</p>
            </div>
            <div className="space-y-2">
              <Label>Código IBGE do município</Label>
              <Input value={form.codigo_municipio_ibge} inputMode="numeric" maxLength={7} onChange={(e) => setForm({ ...form, codigo_municipio_ibge: e.target.value.replace(/\D+/g, "").slice(0, 7) })} placeholder="Ex.: 3550308 (São Paulo)" />
              <p className="text-xs text-muted-foreground">7 números. Está no site do IBGE e na nota fiscal da loja (campo cMun). Junto com o estado do endereço acima.</p>
            </div>
          </div>
          <div className="space-y-2">
            <Label>Classificação tributária padrão (cClassTrib)</Label>
            <RtcCodePicker kind="classifications" value={form.cclass_trib_padrao} onChange={(v) => setForm({ ...form, cclass_trib_padrao: v })} placeholder="Ex.: 000001 (tributação integral)" />
            <p className="text-xs text-muted-foreground">Usada nos produtos que não têm classificação própria no cadastro.</p>
          </div>
          <div className="space-y-2">
            <Label>Alíquotas a partir de 2027 (%)</Label>
            <div className="grid grid-cols-3 gap-4">
              <Input value={form.aliquota_cbs} inputMode="decimal" onChange={(e) => setForm({ ...form, aliquota_cbs: e.target.value })} placeholder="CBS" />
              <Input value={form.aliquota_ibs_uf} inputMode="decimal" onChange={(e) => setForm({ ...form, aliquota_ibs_uf: e.target.value })} placeholder="IBS estadual" />
              <Input value={form.aliquota_ibs_mun} inputMode="decimal" onChange={(e) => setForm({ ...form, aliquota_ibs_mun: e.target.value })} placeholder="IBS municipal" />
            </div>
            <p className="text-xs text-muted-foreground">Em 2026 a calculadora usa as alíquotas de teste oficiais (CBS 0,9% e IBS 0,1%) e estes campos são ignorados. A partir de 2027 ela exige as alíquotas em vigor: confirme os valores com o contador.</p>
          </div>
        </CardContent>
      </Card>

      <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending} className="w-full">
        {saveMutation.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}
        {t("common.save")}
      </Button>

      {(config as any)?.nfe_provider === "sefaz_direto" && (
        <SefazCertificateCard tenantId={tenantId} holder={(config as any).certificado_titular} validUntil={(config as any).certificado_validade} />
      )}

      {config?.id && <FiscalBranchesCard tenantId={tenantId} provider={(config as any).nfe_provider || ""} />}

      {config?.is_active && ["focus_nfe", "webmania", "sefaz_direto"].includes((config as any).nfe_provider) && <FiscalDisableCard tenantId={tenantId} />}
    </div>
  );
}
