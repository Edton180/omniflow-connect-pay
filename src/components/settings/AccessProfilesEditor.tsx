import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { ALL_MODULES } from "@/hooks/useFeatureAccess";
import { db } from "@/lib/db";
import { Plus, Trash2 } from "lucide-react";

type AccessProfile = { id: string; name: string; modules: string[] | null };

/** Perfis de acesso: cada perfil diz quais telas o atendente vê (dentro do que o plano da empresa libera). */
export function AccessProfilesEditor({ tenantId }: { tenantId: string | null | undefined }) {
  const { toast } = useToast();
  const [items, setItems] = useState<AccessProfile[]>([]);
  const [name, setName] = useState("");

  useEffect(() => {
    if (!tenantId) return;
    db.from("access_profiles").select("id, name, modules").eq("tenant_id", tenantId).order("name")
      .then(({ data }) => setItems(data || []));
  }, [tenantId]);

  const fail = (title: string, error: { message: string }) =>
    toast({ title, description: error.message, variant: "destructive" });

  const add = async () => {
    if (!name.trim() || !tenantId) return;
    const { data, error } = await db.from("access_profiles")
      .insert({ tenant_id: tenantId, name: name.trim().slice(0, 120), modules: ALL_MODULES.map((m) => m.key) })
      .select("id, name, modules").single();
    if (error) return fail("Não foi possível criar o perfil", error);
    setItems((prev) => [...prev, data]);
    setName("");
  };

  const toggle = async (p: AccessProfile, key: string, on: boolean) => {
    const current = p.modules ?? ALL_MODULES.map((m) => m.key);
    const modules = on ? [...new Set([...current, key])] : current.filter((k) => k !== key);
    setItems((prev) => prev.map((x) => (x.id === p.id ? { ...x, modules } : x)));
    const { error } = await db.from("access_profiles").update({ modules }).eq("id", p.id);
    if (error) {
      setItems((prev) => prev.map((x) => (x.id === p.id ? p : x)));
      fail("Não foi possível salvar", error);
    }
  };

  const remove = async (p: AccessProfile) => {
    // Quem usava o perfil volta a ver tudo o que o plano libera
    await db.from("profiles").update({ access_profile_id: null }).eq("access_profile_id", p.id);
    const { error } = await db.from("access_profiles").delete().eq("id", p.id);
    if (error) return fail("Não foi possível remover", error);
    setItems((prev) => prev.filter((x) => x.id !== p.id));
  };

  return (
    <div className="space-y-3">
      <div>
        <Label className="text-base">Perfis de acesso</Label>
        <p className="text-sm text-muted-foreground">
          Marque as telas que cada perfil pode abrir e escolha o perfil de cada atendente em Usuários. Administradores da empresa sempre veem tudo.
        </p>
      </div>
      {items.map((p) => (
        <div key={p.id} className="rounded-lg border p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <span className="font-medium">{p.name}</span>
            <Button type="button" variant="ghost" size="sm" onClick={() => remove(p)} aria-label={`Remover ${p.name}`}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {ALL_MODULES.filter((m) => !("defaultOn" in m)).map((m) => (
              <label key={m.key} className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={(p.modules ?? ALL_MODULES.map((x) => x.key)).includes(m.key)}
                  onCheckedChange={(v) => toggle(p, m.key, !!v)}
                />
                {m.label}
              </label>
            ))}
          </div>
        </div>
      ))}
      {items.length === 0 && <p className="text-sm text-muted-foreground">Nenhum perfil criado. Sem perfil, o atendente vê tudo o que o plano libera.</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Input className="max-w-xs" value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome do perfil (ex.: Vendas)" aria-label="Nome do perfil" />
        <Button type="button" variant="outline" onClick={add} disabled={!name.trim()}><Plus className="mr-1 h-4 w-4" />Criar perfil</Button>
      </div>
    </div>
  );
}
