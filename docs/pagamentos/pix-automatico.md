<!-- OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados. -->

# Pix Automático do plano (Asaas)

A empresa autoriza uma vez no app do banco e as renovações do plano passam a ser
pagas sozinhas, sem boleto nem QR Code todo mês. Fica em **Faturas**, no quadro
**Pix Automático**, só para o administrador da empresa.

## Quando aparece

- O gateway **Asaas** está ativo em Pagamentos › Gateways de quem cobra a empresa
  (a plataforma ou o parceiro da revenda).
- Não aparece na revenda com divisão automática: o QR Code da autorização não
  divide o valor com o parceiro.

## Como funciona

1. **Ativar Pix Automático**: o sistema gera um QR Code que paga a fatura em
   aberto e, no mesmo passo, pede a autorização das próximas cobranças (mensal ou
   anual, conforme o plano, no valor do plano). A empresa paga e confirma no app do
   banco.
2. O banco confirma e o Asaas avisa: a autorização fica **Ativa** e a fatura do QR
   Code é baixada (uma vez só).
3. A cada renovação, o `billing:check` cria a cobrança dentro da autorização entre
   3 e 13 dias antes do vencimento (o Pix Automático pede de 2 a 10 dias úteis). No
   vencimento o banco paga sozinho e o aviso de pagamento baixa a fatura como
   qualquer Pix. Se a cobrança automática falhar, a fatura continua aberta para
   pagar do jeito normal e o sistema tenta de novo na rodada seguinte.
4. **Cancelar Pix Automático** no quadro (ou no app do banco). As próximas faturas
   voltam a ser pagas do jeito normal.

## Para configurar no Asaas

- Pix Automático habilitado na conta Asaas e permissão `PIX_AUTOMATIC` na chave de API.
- No webhook do Asaas, marque também os eventos `PIX_AUTOMATIC_RECURRING_AUTHORIZATION_*`
  (mesmo endereço e token do webhook de pagamentos).

Código: `app/Services/Payments/PixAutomatic.php`, `AsaasDriver::authorizeAutomatic()`,
tabela `pix_authorizations`, função `pix-automatic` (ações `state`, `start`,
`cancel`), tela `src/components/invoices/PixAutomaticCard.tsx`. Testes:
`tests/Feature/Payments/PixAutomaticTest.php`.

Ainda não entrou: Pix Automático pela Efí e pela OpenPix.
