/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */
import { useMemo } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useFeatureAccess } from "@/hooks/useFeatureAccess";
import { podeVer, TUTORIAIS } from "@/lib/tutoriais";

/** Só os tutoriais das telas que esta pessoa pode abrir. */
export function useTutoriais() {
  const { isSuperAdmin, hasRole } = useAuth();
  const { hasFeature, loading } = useFeatureAccess();
  const lista = useMemo(
    () => TUTORIAIS.filter((t) => podeVer(t, { isSuperAdmin, hasRole, hasFeature })),
    [isSuperAdmin, hasRole, hasFeature],
  );
  return { tutoriais: lista, loading };
}
