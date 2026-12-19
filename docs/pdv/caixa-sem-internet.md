# Caixa sem internet

Se a internet (ou o servidor) cair no meio do expediente, o caixa do PDV continua vendendo.
A venda fica guardada **neste computador** e é enviada sozinha quando a conexão volta.

## Como funciona

- Uma faixa vermelha aparece no alto do PDV: **"Sem internet. O caixa continua vendendo…"**.
- Finalize a venda normalmente. Se o servidor não responder, aparece **"Sem internet: venda guardada"**.
- Formas aceitas sem internet: **dinheiro, cartão na maquininha (sem integração), Pix conferido no
  celular e transferência**. Crediário, carnê, boleto, crédito da loja, Pix pelo gateway e maquininha
  integrada (TEF) precisam do servidor e ficam bloqueados até a internet voltar.
- Quando a conexão volta, as vendas guardadas são enviadas sozinhas (a cada 30 segundos) ou no
  botão **Enviar agora**. Cada venda tem um código próprio: mesmo que o envio se repita, ela entra uma vez só.
- A venda entra no **caixa aberto no momento do envio** e leva a observação "Venda feita sem internet
  em dd/mm/aaaa hh:mm".
- Se o servidor recusar uma venda (ex.: produto sem estoque), ela fica na lista com o motivo. Corrija e
  toque em **Tentar de novo**, ou **Descartar**.

## Cuidados

- **Não feche nem recarregue a aba do PDV** enquanto estiver sem internet: a tela precisa estar aberta
  para continuar vendendo (os produtos já carregados ficam na memória).
- As vendas ficam guardadas no navegador deste computador. Não limpe os dados do navegador antes de
  enviar. Elas não aparecem em outro computador até serem enviadas.
- A **nota fiscal (NFC-e)** não sai na hora sem internet: emita depois, pela lista de vendas, quando a
  venda já tiver entrado. Para emitir em contingência offline (tpEmis 9), configure isso no seu emissor fiscal.
- Venda em edição (alterar uma venda já gravada) não funciona sem internet.

## Para quem mantém o sistema

- Navegador: `src/lib/offlineSales.ts` (fila em `localStorage`, chave `omniflow_pdv_offline_<empresa>`)
  e `src/components/serviceOrders/OfflineSalesBar.tsx` (aviso e envio).
- Servidor: coluna `service_orders.offline_id` (única por empresa); `PdvService::saveSale` devolve a venda
  existente quando recebe de novo o mesmo `offline_id`. Teste: `tests/Feature/Pdv/OfflineSaleTest.php`.
