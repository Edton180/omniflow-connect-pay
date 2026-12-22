import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { ALL_MODULES, isOptionalModule } from "@/hooks/useFeatureAccess";

interface PlanModulesConfigProps {
  modules: Record<string, boolean>;
  onChange: (modules: Record<string, boolean>) => void;
}

export function PlanModulesConfig({ modules, onChange }: PlanModulesConfigProps) {
  const toggle = (key: string) => {
    onChange({ ...modules, [key]: !(modules[key] ?? !isOptionalModule(key)) });
  };

  return (
    <div className="space-y-3">
      <h4 className="font-medium text-sm">Módulos Habilitados</h4>
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        {ALL_MODULES.map((mod) => (
          <div key={mod.key} className="flex items-center gap-2">
            <Checkbox
              id={`mod-${mod.key}`}
              checked={modules[mod.key] ?? !isOptionalModule(mod.key)}
              onCheckedChange={() => toggle(mod.key)}
            />
            <Label htmlFor={`mod-${mod.key}`} className="text-sm cursor-pointer">
              {mod.label}
            </Label>
          </div>
        ))}
      </div>
    </div>
  );
}
