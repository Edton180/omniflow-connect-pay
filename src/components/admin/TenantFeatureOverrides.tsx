import { useState, useEffect } from "react";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { ALL_MODULES } from "@/hooks/useFeatureAccess";
import { Loader2 } from "lucide-react";

interface TenantFeatureOverridesProps {
  tenantId: string;
}

export function TenantFeatureOverrides({ tenantId }: TenantFeatureOverridesProps) {
  const { toast } = useToast();
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!tenantId) return;
    const load = async () => {
      const { data } = await supabase
        .from("tenant_feature_overrides")
        .select("feature_key, enabled")
        .eq("tenant_id", tenantId);
      const map: Record<string, boolean> = {};
      data?.forEach((d: any) => { map[d.feature_key] = d.enabled; });
      setOverrides(map);
      setLoading(false);
    };
    load();
  }, [tenantId]);

  const save = async () => {
    setSaving(true);
    try {
      // Delete existing and re-insert
      await supabase.from("tenant_feature_overrides").delete().eq("tenant_id", tenantId);
      const entries = Object.entries(overrides);
      if (entries.length > 0) {
        const { error } = await supabase.from("tenant_feature_overrides").insert(
          entries.map(([key, enabled]) => ({
            tenant_id: tenantId,
            feature_key: key,
            enabled,
          }))
        );
        if (error) throw error;
      }
      toast({ title: "Salvo", description: "Permissões de funcionalidades atualizadas." });
    } catch (err: any) {
      toast({ title: "Erro", description: err.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="flex justify-center p-4"><Loader2 className="h-6 w-6 animate-spin" /></div>;

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Sobrescreva as funcionalidades do plano para esta empresa específica. Deixe sem alteração para usar o padrão do plano.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {ALL_MODULES.map((mod) => (
          <div key={mod.key} className="flex items-center justify-between p-2 rounded-lg border">
            <Label className="text-sm">{mod.label}</Label>
            <Switch
              checked={overrides[mod.key] ?? true}
              onCheckedChange={(v) => setOverrides({ ...overrides, [mod.key]: v })}
            />
          </div>
        ))}
      </div>
      <Button onClick={save} disabled={saving} className="w-full">
        {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
        Salvar Permissões
      </Button>
    </div>
  );
}
