---
titulo: Cobrança da plataforma
resumo: Gateways, planos e cobranças, faturas das empresas, comprovantes de Pix para aprovar e a receita da plataforma.
categoria: Super admin
ordem: 5
telas: /payments, /admin/invoices, /admin/payment-proofs, /admin/revenue
perfil: super
video: super-admin/cobranca-da-plataforma
---

Estas telas cuidam do que a plataforma cobra das empresas.

## Pagamentos

- **Gateways**: conecte os gateways que recebem das empresas (Asaas, Mercado Pago, Stripe, PayPal, PagBank, Pagar.me, Efí, Woovi, Cryptomus, SumUp, Cakto e Pagamento manual com Pix e comprovante). **Configurar** abre as chaves de cada um.
- **Planos**: os planos e assinaturas que as empresas contratam.
- **Cobranças**: o modelo da mensagem de cobrança no WhatsApp, com **Cobrar** para uma empresa ou **Cobrar Todas**.

![Gateways](midia/super-admin/cobranca-da-plataforma-1.jpg)

## Faturas

Todas as faturas das empresas, com valor, vencimento e situação. **Nova Fatura** cria uma fatura para uma empresa e plano. Em cada fatura, **Gerar Checkout** cria o link de pagamento e **Marcar como Paga** dá baixa manual. **Exportar** baixa a lista.

![Faturas](midia/super-admin/cobranca-da-plataforma-2.jpg)

## Comprovantes

Quando a empresa paga pelo Pix manual, ela envia o comprovante (veja [Faturas e pagamento](#empresa/faturas-e-pagamento)). Ele aparece aqui:

1. Clique em **Ver Comprovante** e confira o valor, a data e o pagador.
2. Clique em **Aprovar Pagamento**. A fatura fica paga e a assinatura é renovada.
3. Se o comprovante não estiver certo, clique em **Rejeitar**.

![Análise do comprovante](midia/super-admin/cobranca-da-plataforma-3.jpg)

## Receita e faturamento

Receita total, receita do mês, faturas pendentes e vencidas. As abas mostram os últimos 7 dias, a receita por mês e por gateway (com taxa de sucesso, ticket médio e inadimplência) e os pagamentos recentes.

![Receita](midia/super-admin/cobranca-da-plataforma-4.jpg)
