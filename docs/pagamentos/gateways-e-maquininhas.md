# Gateways de pagamento e as marcas de maquininha

Este documento responde a uma pergunta só: **com qual marca eu consigo cobrar à distância, e com qual eu
consigo cobrar só no balcão?** São coisas diferentes, e a diferença não é escolha do sistema: é o que cada
adquirente publica de API.

- **Maquininha (TEF)**: o cliente está na frente do caixa e passa o cartão. As 15 marcas estão cobertas,
  cada uma pelo caminho que ela permite. Ver [TEF do PDV](../pdv/tef.md).
- **Gateway de pagamento**: a cobrança vai para longe, por fatura, Pix, boleto ou link. Precisa de API de
  cobrança on-line, e nem toda marca de maquininha tem uma.

O mesmo gateway serve nos dois lugares do sistema, porque o driver é o mesmo:

- **Super admin › Pagamentos › Gateways**: cobra as assinaturas das empresas clientes. É esse pagamento
  que libera a empresa bloqueada pelo `SubscriptionGate` e pelo `billing:check`.
- **Configurações › Conexões de pagamento** (dentro da empresa): a empresa cobra os clientes dela, e o
  dinheiro cai direto na conta dela. O OmniFlow não intermedia.

## Qual gateway atende cada marca de maquininha

| Marca da maquininha | Para cobrar à distância, use |
| --- | --- |
| Mercado Pago | **Gateway Mercado Pago**: Pix direto e cartão/boleto pelo Checkout Pro |
| PagBank (PagSeguro) | **Gateway PagBank**: Pix, boleto e cartão |
| Stone e Ton | **Gateway Pagar.me**, que é a plataforma on-line do próprio grupo Stone |
| SumUp | **Gateway SumUp**: página de pagamento hospedada |
| Cielo | Nenhum. Ver abaixo |
| Rede, Getnet, InfinitePay, Bin (Fiserv), SafraPay | Nenhum deles publica API de cobrança on-line que dê para integrar; cobre por um dos gateways acima |
| Azulzinha (Caixa), Sicredi, Sipag (Sicoob), Vero (Banrisul) | Nenhum. Essas marcas atendem só a maquininha presencial |

A empresa não precisa cobrar pela mesma marca da maquininha dela: a maquininha é do balcão, o gateway é da
cobrança à distância, e os dois podem ser de marcas diferentes sem nenhum problema.

## Por que a Cielo não entrou como gateway

A API de e-commerce da Cielo cobra cartão recebendo o **número do cartão no servidor de quem integra**
(`POST /1/sales/` com `Payment.CreditCard.CardNumber`). Fazer isso obrigaria o OmniFlow a receber, trafegar
e guardar dado de cartão, o que exige certificação PCI DSS e é justamente o que o sistema evita em todos os
outros gateways, onde quem recebe o cartão é a página do provedor.

As partes da Cielo que resolveriam isso (Checkout Cielo, Silent Order Post, Cartão Protegido) estão em
outro produto, com documentação que não dá para conferir de fora hoje. Enquanto não houver um caminho em
que a Cielo receba o cartão na página dela, não há driver Cielo aqui: é melhor dizer isso do que entregar
um gateway que pede o cartão no lugar errado.

A notificação da Cielo, se um dia entrar, já se encaixa no desenho atual: ela manda só `PaymentId` e
`ChangeType`, sem valor nem situação, e o sistema consulta a transação depois. É exatamente a regra que
todos os gateways daqui seguem.

## Gateway SumUp (novo)

Pela Checkouts API, no modo **página hospedada**: o sistema cria o checkout e manda o cliente para a página
da SumUp. O servidor nunca toca em dado de cartão, o que a própria documentação da SumUp recomenda.

| Item | Como é |
| --- | --- |
| Credenciais | Chave de API e código do comerciante (merchant code) |
| Cobrança | `POST /v0.1/checkouts` com `hosted_checkout.enabled`, valor em reais, e a resposta traz `hosted_checkout_url` |
| Formas | O que estiver habilitado na conta SumUp aparece na página: cartão, Pix ou boleto |
| Situação | `GET /v0.1/checkouts/{id}`: `PAID` pago, `PENDING` aguardando, `FAILED` recusado, `EXPIRED` vencido |
| Aviso | A SumUp chama a URL do webhook com `{"event_type": "...", "id": "<checkout>"}`, só o identificador |
| Estorno | `POST /v1.0/merchants/{comerciante}/payments/{transacao}/refunds` |

Como em todos os gateways do sistema, o aviso só diz **qual** cobrança mudou: a situação é sempre
consultada de novo na API antes de a fatura ser baixada. A SumUp não assina o webhook, e é essa consulta
que torna isso seguro.

A referência de cobrança leva a hora na frente do id da fatura, porque a SumUp recusa referência repetida
(`409 DUPLICATED_CHECKOUT`). O vínculo com a fatura continua sendo o id do checkout guardado pelo sistema.

## O que falta, e o que faria entrar

Uma marca entra como gateway quando publicar um caminho em que **o cliente paga numa página do provedor**
(ou um Pix por API, que não envolve cartão). Nesse dia é um driver novo em `app/Services/Payments/Drivers`,
três linhas de cadastro na tela e nada mais: o resto do sistema (faturas, assinaturas, cobranças de
clientes, baixa pelo webhook com consulta) já está pronto para qualquer driver.
