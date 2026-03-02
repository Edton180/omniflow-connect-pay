import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Save, Loader2, Info } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useTenantAccess } from "@/hooks/useTenantAccess";
import { useLanguage } from "@/hooks/useLanguage";
import { useToast } from "@/hooks/use-toast";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

export function FiscalConfigTab() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const { tenantId } = useTenantAccess();
  const queryClient = useQueryClient();

  const { data: config, isLoading } = useQuery({
    queryKey: ["fiscal_config", tenantId],
    queryFn: async () => {
      if (!tenantId) return null;
      const { data } = await supabase.from("fiscal_config").select("*").eq("tenant_id", tenantId).maybeSingle();
      return data;
    },
    enabled: !!tenantId,
  });

  const [form, setForm] = useState({
    cnpj: "", inscricao_estadual: "", razao_social: "", nome_fantasia: "",
    street: "", number: "", complement: "", neighborhood: "", city: "", state: "", zip_code: "",
    csc_token: "", csc_id: "", ambiente: "homologacao", serie_nfce: "1", numero_nfce: "1",
    nfe_provider: "none", nfe_api_key: "", is_active: false,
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
      };
      if (config) {
        const { error } = await supabase.from("fiscal_config").update(data).eq("id", config.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("fiscal_config").insert(data);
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
          <Alert><Info className="h-4 w-4" /><AlertDescription>Para emissão automática de NF-e/NFC-e no padrão brasileiro (como o Bling), selecione um provedor fiscal e insira sua API Key. Provedores suportados: Nuvem Fiscal, Focus NFe, eNotas.</AlertDescription></Alert>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>{t("fiscal.nfeProvider")}</Label>
              <Select value={form.nfe_provider} onValueChange={(v) => setForm({ ...form, nfe_provider: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t("fiscal.nfeProviders.none")}</SelectItem>
                  <SelectItem value="nuvem_fiscal">{t("fiscal.nfeProviders.nuvemFiscal")}</SelectItem>
                  <SelectItem value="focus_nfe">{t("fiscal.nfeProviders.focusNfe")}</SelectItem>
                  <SelectItem value="enotas">{t("fiscal.nfeProviders.eNotas")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {form.nfe_provider !== "none" && (
              <div className="space-y-2"><Label>{t("fiscal.nfeApiKey")}</Label><Input type="password" value={form.nfe_api_key} onChange={(e) => setForm({ ...form, nfe_api_key: e.target.value })} /></div>
            )}
          </div>
        </CardContent>
      </Card>

      <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending} className="w-full">
        {saveMutation.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}
        {t("common.save")}
      </Button>
    </div>
  );
}
