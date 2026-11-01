import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Building2 } from "lucide-react";
import { Label } from "@/components/ui/label";

interface TenantSelectorProps {
  tenants: { id: string; name: string }[];
  value: string | null;
  onChange: (value: string) => void;
  className?: string;
  showLabel?: boolean;
}

export function TenantSelector({ 
  tenants, 
  value, 
  onChange, 
  className = "",
  showLabel = true 
}: TenantSelectorProps) {
  if (!tenants.length) return null;

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      {showLabel && (
        <div className="flex items-center gap-1 text-sm text-muted-foreground">
          <Building2 className="h-4 w-4" />
          <Label className="whitespace-nowrap">Empresa:</Label>
        </div>
      )}
      <Select value={value || ""} onValueChange={onChange}>
        <SelectTrigger className="w-full max-w-[200px] sm:w-[200px]">
          <SelectValue placeholder="Selecione uma empresa" />
        </SelectTrigger>
        <SelectContent>
          {tenants.map((tenant) => (
            <SelectItem key={tenant.id} value={tenant.id}>
              {tenant.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
