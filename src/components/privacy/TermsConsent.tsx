import { Checkbox } from "@/components/ui/checkbox";

/** Versão da política aceita no cadastro. Mude quando os termos mudarem. */
export const POLICY_VERSION = "2026-11";

interface Props {
  id: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  error?: string;
}

/** Caixa de aceite dos Termos de Uso e da Política de Privacidade (LGPD art. 8º; GDPR art. 7º). */
export function TermsConsent({ id, checked, onChange, error }: Props) {
  return (
    <div className="space-y-1">
      <div className="flex items-start gap-2">
        <Checkbox id={id} checked={checked} onCheckedChange={(v) => onChange(v === true)} className="mt-0.5" />
        <label htmlFor={id} className="text-sm leading-snug text-muted-foreground">
          Li e aceito os Termos de Uso e a Política de Privacidade, e entendo como meus dados serão usados.
        </label>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
