import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { ALL_MODULES, isOptionalModule } from "@/hooks/useFeatureAccess";
import { PlanModulesConfig } from "@/components/plans/PlanModulesConfig";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { db } from "@/lib/db";
import { useLanguage } from "@/hooks/useLanguage";

interface PlanDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  plan: any | null;
  onSuccess: () => void;
}

export function PlanDialog({ open, onOpenChange, plan, onSuccess }: PlanDialogProps) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    name: "",
    description: "",
    price: "",
    billing_period: "monthly",
    max_users: "",
    max_tickets: "",
    num_connections: "",
    sst_storage_mb: "",
    user_limit: "",
    ticket_limit: "",
  });
  const [modules, setModules] = useState<Record<string, boolean>>({});
  // Inativo: some do site e do Criar conta, mas quem já assina continua no plano
  const [active, setActive] = useState(true);
  // Sob consulta: o site mostra "Sob consulta" e o botão de contato; o Criar conta não oferece o plano
  const [custom, setCustom] = useState(false);
  const [contactUrl, setContactUrl] = useState("");
  // Plano de revendedor: a empresa colocada nele vira revendedora (Revenda)
  const [partner, setPartner] = useState(false);

  useEffect(() => {
    if (plan) {
      setFormData({
        name: plan.name || "",
        description: plan.description || "",
        price: plan.price?.toString() || "",
        billing_period: plan.billing_period || "monthly",
        max_users: (plan.max_users ?? plan.features?.user_limit)?.toString() || "",
        max_tickets: (plan.max_tickets ?? plan.features?.ticket_limit)?.toString() || "",
        num_connections: plan.features?.num_connections?.toString() || "",
        sst_storage_mb: plan.features?.sst_storage_mb?.toString() || "",
        user_limit: plan.features?.user_limit?.toString() || "",
        ticket_limit: plan.features?.ticket_limit?.toString() || "",
      });
      setModules(plan.features?.modules || {});
      setActive(plan.is_active !== false);
      setCustom(!!plan.features?.custom);
      setContactUrl(plan.features?.contact_url || "");
      setPartner(!!plan.features?.partner);
    } else {
      setFormData({
        name: "",
        description: "",
        price: "",
        billing_period: "monthly",
        max_users: "",
        max_tickets: "",
        num_connections: "",
        sst_storage_mb: "",
        user_limit: "",
        ticket_limit: "",
      });
      setModules({});
      setActive(true);
      setCustom(false);
      setContactUrl("");
      setPartner(false);
    }
  }, [plan]);

  const handleSave = async () => {
    if (!formData.name.trim() || (!formData.price && !custom)) {
      toast({
        title: t('common.error'),
        description: t('plans.nameAndPriceRequired'),
        variant: "destructive",
      });
      return;
    }

    setLoading(true);
    try {
      const planData = {
        name: formData.name.trim(),
        description: formData.description.trim() || null,
        price: formData.price ? parseFloat(formData.price) : 0,
        billing_period: formData.billing_period,
        max_users: formData.max_users ? parseInt(formData.max_users) : null,
        max_tickets: formData.max_tickets ? parseInt(formData.max_tickets) : null,
        features: {
          ...(custom ? { custom: true, contact_url: contactUrl.trim() || null } : {}),
          ...(partner ? { partner: true } : {}),
          num_connections: formData.num_connections ? parseInt(formData.num_connections) : null,
          // Espaço para documentos de Segurança do Trabalho (laudos, fotos, atestados); vazio = sem limite
          sst_storage_mb: formData.sst_storage_mb ? parseInt(formData.sst_storage_mb) : null,
          // Grava todas as chaves: o que a tela mostra marcado é exatamente o que vale
          modules: Object.keys(modules).length > 0 ? Object.fromEntries(ALL_MODULES.map((m) => [m.key, modules[m.key] ?? !isOptionalModule(m.key)])) : null,
        },
        currency: "BRL",
        is_active: active,
        tenant_id: null,
      };

      if (plan) {
        const { error } = await db
          .from("plans")
          .update(planData)
          .eq("id", plan.id);

        if (error) throw error;

        toast({
          title: t('plans.planUpdated'),
          description: t('plans.planUpdatedSuccess'),
        });
      } else {
        const { error } = await db
          .from("plans")
          .insert(planData);

        if (error) throw error;

        toast({
          title: t('plans.planCreated'),
          description: t('plans.planCreatedSuccess'),
        });
      }

      onSuccess();
      onOpenChange(false);
    } catch (error: any) {
      toast({
        title: "Erro",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{plan ? t('plans.editPlan') : t('plans.newPlan')}</DialogTitle>
          <DialogDescription>
            {t('plans.planDetails')}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
            <div>
              <Label htmlFor="plan-active">Plano ativo</Label>
              <p className="text-xs text-muted-foreground">Desativado, o plano sai do site e do cadastro de novas empresas; quem já assina continua nele.</p>
            </div>
            <Switch id="plan-active" checked={active} onCheckedChange={setActive} />
          </div>
          <div className="space-y-3 rounded-lg border p-3">
            <div className="flex items-center justify-between gap-4">
              <div>
                <Label htmlFor="plan-custom">Sob consulta (plano personalizado)</Label>
                <p className="text-xs text-muted-foreground">O site mostra "Sob consulta" e um botão de contato no lugar do preço. Não aparece no cadastro: você coloca a empresa neste plano em Empresas e lança as faturas com o valor combinado.</p>
              </div>
              <Switch id="plan-custom" checked={custom} onCheckedChange={setCustom} />
            </div>
            <div className="flex items-center justify-between gap-4">
              <div>
                <Label htmlFor="plan-partner">Plano de revendedor parceiro</Label>
                <p className="text-xs text-muted-foreground">A empresa colocada neste plano vira revendedora: aparece em Revenda e passa a cadastrar e cobrar os próprios clientes.</p>
              </div>
              <Switch id="plan-partner" checked={partner} onCheckedChange={setPartner} />
            </div>
            {custom && (
              <div className="space-y-2">
                <Label htmlFor="plan-contact">Link do botão de contato</Label>
                <Input id="plan-contact" value={contactUrl} onChange={(e) => setContactUrl(e.target.value)} placeholder="https://wa.me/5511999999999" />
                <p className="text-xs text-muted-foreground">Vazio usa o link de Contato do rodapé do site.</p>
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>{t('plans.name')} *</Label>
              <Input
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder={t('plans.namePlaceholder')}
              />
            </div>
            <div className="space-y-2">
              <Label>{t('plans.price')} *</Label>
              <Input
                type="number"
                step="0.01"
                value={formData.price}
                onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                placeholder="99.90"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label>{t('plans.billingPeriod')}</Label>
            <Select
              value={formData.billing_period}
              onValueChange={(value) => setFormData({ ...formData, billing_period: value })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="monthly">{t('common.monthly')}</SelectItem>
                <SelectItem value="yearly">{t('common.yearly')}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>{t('plans.description')}</Label>
            <Textarea
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder={t('plans.descriptionPlaceholder')}
              rows={3}
            />
          </div>

          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>{t('plans.maxUsers')}</Label>
                <Input
                  type="number"
                  value={formData.max_users}
                  onChange={(e) => setFormData({ ...formData, max_users: e.target.value })}
                  placeholder={t('common.unlimited')}
                />
              </div>
              <div className="space-y-2">
                <Label>{t('plans.maxTickets')}</Label>
                <Input
                  type="number"
                  value={formData.max_tickets}
                  onChange={(e) => setFormData({ ...formData, max_tickets: e.target.value })}
                  placeholder={t('common.unlimited')}
                />
              </div>
            </div>

            <div className="border-t pt-4">
              <h4 className="font-medium mb-3">{t('plans.additionalLimits')}</h4>
              <div className="grid grid-cols-1 gap-4">
                <div className="space-y-2">
                  <Label>{t('plans.numConnections')}</Label>
                  <Input
                    type="number"
                    value={formData.num_connections}
                    onChange={(e) => setFormData({ ...formData, num_connections: e.target.value })}
                    placeholder="Ex: 5"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Espaço para documentos de Segurança do Trabalho (MB)</Label>
                  <Input
                    type="number"
                    min={0}
                    value={formData.sst_storage_mb}
                    onChange={(e) => setFormData({ ...formData, sst_storage_mb: e.target.value })}
                    placeholder={t('common.unlimited')}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="border-t pt-4">
            <PlanModulesConfig modules={modules} onChange={setModules} />
          </div>

          <div className="flex justify-end gap-2 pt-4">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {t('common.cancel')}
            </Button>
            <Button onClick={handleSave} disabled={loading}>
              {loading ? t('common.saving') : plan ? t('common.update') : t('common.create')}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}