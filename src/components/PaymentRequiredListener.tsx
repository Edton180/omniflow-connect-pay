/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Quando o servidor responde que a assinatura da empresa venceu (402), leva o usuário para a
 * tela de pagamento. Os canais da empresa continuam conectados enquanto isso.
 */
import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";

const ALLOWED = ["/payment-required", "/manual-payment-proof", "/auth", "/force-logout"];

export function PaymentRequiredListener() {
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const on = () => {
      if (!ALLOWED.some((p) => location.pathname.startsWith(p))) {
        navigate("/payment-required", { replace: true });
      }
    };
    window.addEventListener("omniflow:payment-required", on);
    return () => window.removeEventListener("omniflow:payment-required", on);
  }, [navigate, location.pathname]);

  return null;
}
