/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Botão "Voltar" das telas: volta para a tela anterior do próprio sistema (preservando filtros,
 * busca e página que estavam na URL dela). Quando não há tela anterior no histórico (link aberto
 * direto, nova aba, recarregar), vai para a rota do módulo informada, nunca para fora do sistema.
 */
import { useCallback } from "react";
import { useNavigate } from "react-router-dom";

/** Há uma entrada anterior criada pelo próprio sistema? (o React Router numera o histórico em idx) */
export function temTelaAnterior(): boolean {
  const idx = (window.history.state as { idx?: number } | null)?.idx;
  return typeof idx === "number" && idx > 0;
}

export function useVoltar(rotaDoModulo = "/dashboard") {
  const navigate = useNavigate();
  return useCallback(() => {
    if (temTelaAnterior()) navigate(-1);
    else navigate(rotaDoModulo, { replace: true });
  }, [navigate, rotaDoModulo]);
}
