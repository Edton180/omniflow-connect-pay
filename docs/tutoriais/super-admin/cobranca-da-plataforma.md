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
- **Planos**: os planos e assinaturas que as empresas contratam. Veja a seção [Planos de assinatura](#planos-de-assinatura).
- **Cobranças**: o modelo da mensagem de cobrança no WhatsApp, com **Cobrar** para uma empresa ou **Cobrar Todas**.

![Gateways](midia/super-admin/cobranca-da-plataforma-1.jpg)

## Planos de assinatura

O sistema já vem com planos prontos (não são de demonstração), mensais e anuais. O anual custa 12 meses com 20% de desconto:

| Plano | Mensal | Anual | Usuários | Atendimentos/mês | Conexões |
|---|---|---|---|---|---|
| Start | R$ 147 | R$ 1.410 | 3 | 3.000 | 1 |
| Profissional | R$ 297 | R$ 2.850 | 8 | 15.000 | 2 |
| Empresarial | R$ 547 | R$ 5.250 | 20 | Ilimitados | 4 |
| Completo + Segurança do Trabalho | R$ 897 | R$ 8.610 | 40 | Ilimitados | 6 |
| Personalizado | Sob consulta | Sob consulta | Combinado | Combinado | Combinadas |
| Revendedor parceiro | Sob consulta | Sob consulta | Combinado | Combinado | Combinadas |

- O Start traz atendimento, filas, contatos, CRM, agenda, chat interno, avaliações e WebChat. O Profissional soma chatbot, disparos, funil de vendas, produtos, ordens de serviço e relatórios. O Empresarial soma as integrações (N8N/Webhooks) e atendimentos ilimitados. Só o Completo inclui Segurança do Trabalho.
- **Personalizado (sob consulta)**: para quem precisa de mais de 40 usuários, várias conexões ou algo específico. No site aparece "Sob consulta" com o botão **Fale com a gente**, que abre o link de contato do plano (por exemplo, um link do WhatsApp) ou, se ele estiver vazio, o link de Contato do rodapé. Ele não aparece no Criar conta: depois de combinar com o cliente, coloque a empresa nesse plano em **Empresas**, ajuste os limites dela e lance as faturas com o valor combinado em **Faturas › Nova Fatura**. Qualquer plano pode virar sob consulta pela chave **Sob consulta** ao editar.
- **Revendedor parceiro (sob consulta)**: para quem quer revender o sistema. Funciona como o Personalizado no site e no cadastro. Ao colocar uma empresa nesse plano em **Empresas**, ela vira revendedora sozinha e aparece em **Revenda**, onde você define limite de clientes, taxa e regras dela. Qualquer plano vira de revenda pela chave **Plano de revendedor parceiro** ao editar.
- **Editar** muda nome, preço, período (mensal ou anual), limites e módulos. A chave **Plano ativo** tira o plano do site e do cadastro de novas empresas sem mexer em quem já assina.
- **Excluir** (lixeira) apaga o plano. Se alguma empresa real estiver nele, o sistema avisa quantas são: troque o plano delas em **Empresas** antes, ou desative o plano. As empresas de demonstração passam sozinhas para outro plano.
- Plano excluído não volta nas atualizações do sistema.

![Planos](midia/super-admin/cobranca-da-plataforma-2.jpg)

![Editar plano](midia/super-admin/cobranca-da-plataforma-3.jpg)

## Faturas

Todas as faturas das empresas, com valor, vencimento e situação. **Nova Fatura** cria uma fatura para uma empresa e plano. Em cada fatura, **Gerar Checkout** cria o link de pagamento e **Marcar como Paga** dá baixa manual. **Exportar** baixa a lista.

![Faturas](midia/super-admin/cobranca-da-plataforma-4.jpg)

## Comprovantes

Quando a empresa paga pelo Pix manual, ela envia o comprovante (veja [Faturas e pagamento](#empresa/faturas-e-pagamento)). Ele aparece aqui:

1. Clique em **Ver Comprovante** e confira o valor, a data e o pagador.
2. Clique em **Aprovar Pagamento**. A fatura fica paga e a assinatura é renovada.
3. Se o comprovante não estiver certo, clique em **Rejeitar**.

![Análise do comprovante](midia/super-admin/cobranca-da-plataforma-5.jpg)

## Receita e faturamento

Receita total, receita do mês, faturas pendentes e vencidas. As abas mostram os últimos 7 dias, a receita por mês e por gateway (com taxa de sucesso, ticket médio e inadimplência) e os pagamentos recentes.

![Receita](midia/super-admin/cobranca-da-plataforma-6.jpg)
