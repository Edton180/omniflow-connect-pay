# Plano do TEF do PDV (maquininha / pinpad) e da nota fiscal

Este documento é o plano técnico aprovado antes do código. Ele descreve como o PDV do OmniFlow vai
capturar pagamentos de cartão e Pix **na maquininha**, como cancelar e estornar, como conciliar com a
adquirente e o que falta na parte fiscal. Quem só quer usar o PDV deve ler
[o manual](../manual/README.md#ordens-de-serviço-e-pdv).

## 1. Como o PDV está hoje

| Parte | Onde está | Situação |
| --- | --- | --- |
| Tela de venda, caixa, devolução | `src/pages/ServiceOrders.tsx`, `src/components/serviceOrders/` | Pronta |
| Venda, caixa, estoque, crediário | `app/Services/Pdv/PdvService.php`, função `pdv` | Pronto |
| NFC-e pela Focus NFe | `app/Services/Pdv/FiscalService.php` | Pronto (NFC-e síncrona) |
| Comprovante impresso | `src/components/serviceOrders/ReceiptPrinter.tsx` | Pronto |
| Cartão de crédito/débito | Formas de pagamento `credit_card`, `debit_card` | **Só anotação.** O operador digita o valor; nada fala com a maquininha, não há NSU, autorização nem bandeira |
| Pix no PDV | `pix_gateway` (cobrança pelo gateway) e `pix_manual` | Pronto, mas fora da maquininha |

O problema: a venda é registrada como paga sem prova da transação. Não há NSU, código de autorização,
bandeira, parcelas confirmadas pela adquirente nem como estornar pelo sistema. É isso que o TEF resolve.

## 2. Os quatro caminhos de integração no Brasil

Não existe um "padrão TEF" único. Há quatro arranjos, e o OmniFlow vai suportar os três que fazem
sentido para um PDV que roda no navegador.

### 2.1 TEF dedicado com servidor e pinpad (SiTef, PayGo, Stone TEF)

O arranjo clássico do varejo. Um **servidor TEF** (SiTef da Software Express, PayGo da Setis/Elgin, ou
o TEF House usado pelo [TEF Stone](https://tefdoc.stone.com.br/reference/vis%C3%A3o-geral)) concentra as
transações e fala com as adquirentes; um **pinpad** ligado por USB ao caixa captura o cartão; e uma
**biblioteca nativa** (DLL no Windows, `.so` no Linux) é chamada pelo PDV.

- Vantagens: multiadquirência, bandeiras regionais, voucher, cartão frota, é o que a contabilidade e a
  conciliação do varejo esperam.
- Custo: exige credenciamento com a TEF House/adquirente, pinpad homologado com chave ABECS, e
  **não pode ser chamado de dentro do navegador** — nenhuma página web abre uma DLL nem uma porta USB.
- Conclusão: só funciona com um **agente local** (seção 3.3).

### 2.2 Maquininha na nuvem (terminal remoto)

A adquirente expõe uma API de internet que **manda a cobrança para a maquininha** do lojista: o PDV
cria uma intenção de pagamento, o aparelho acorda com o valor na tela, o cliente passa o cartão e o
resultado volta por webhook. Mercado Pago (Point), PagBank/PagSeguro (Pedido na maquininha), Cielo
(LIO Order) e SumUp têm esse modelo.

- Vantagens: **o PDV web fala direto com a API**, sem instalar nada no caixa; funciona em qualquer
  sistema operacional, inclusive tablet e celular; é o caminho mais rápido de entregar.
- Limites: uma adquirente por terminal, parcelamento conforme o contrato do lojista, e o aparelho
  precisa estar ligado e na internet.
- Conclusão: **este é o caminho padrão do OmniFlow.**

### 2.3 PDV dentro da maquininha (smart POS)

O navegador roda na própria maquininha Android (Stone, Cielo LIO, PagBank, Mercado Pago). A cobrança
é disparada por *deeplink*/intent do aparelho.

- Vantagens: um aparelho só; nenhuma infra.
- Limites: a tela é pequena, e cada fabricante tem seu deeplink.
- Conclusão: suportado como **modo deeplink** do agente, de baixo custo (é só montar uma URL).

### 2.4 Pix e link de pagamento (já existe)

Cobrança Pix pelo gateway já configurado (`pix_gateway`) ou link enviado ao cliente pelo WhatsApp.
Continua como está, e passa a aceitar **Pix pela maquininha** quando o terminal suportar.

## 3. Arquitetura escolhida

Espelha o que já existe em `app/Services/Payments` (interface + drivers + webhooks), para não inventar
um segundo padrão no mesmo sistema.

```
Tela de venda (React)
        │  POST /api/functions/tef   {action: start, ...}
        ▼
app/Functions/Tef.php  ──►  app/Services/Tef/TefManager.php
                                     │
        ┌────────────────────────────┼──────────────────────────────┐
        ▼                            ▼                              ▼
 SimuladoDriver            Nuvem (2.2)                      AgenteLocalDriver (2.1/2.3)
 (sem hardware)       MercadoPagoPointDriver                 HTTP em 127.0.0.1
                      PagBankTerminalDriver            (SiTef / PayGo / Stone / deeplink)
                      CieloLioDriver
```

### 3.1 Tabelas novas

`tef_terminals` — um registro por maquininha ou pinpad.

| Coluna | Para quê |
| --- | --- |
| `id`, `tenant_id`, `store_id` | A maquininha pertence a uma empresa e a uma loja |
| `name` | "Caixa 1", o que o operador vê |
| `provider` | `simulado` ou `marca.caminho` (ex.: `stone.smartpos`, `mercadopago.nuvem`, `sicredi.agente`) |
| `external_id` | Id do aparelho na adquirente (ou número de série) |
| `credentials` | JSON cifrado (token, chave, Stone Code). Nunca aparece na API |
| `settings` | JSON: parcelamento máximo, quem paga os juros, impressão no aparelho |
| `is_active`, `last_seen_at`, `last_error` | Estado para a tela mostrar verde/vermelho |

`tef_transactions` — uma linha por tentativa, nunca apagada (é prova fiscal e contábil).

| Coluna | Para quê |
| --- | --- |
| `id`, `tenant_id`, `terminal_id`, `service_order_id`, `cash_register_id` | Ligações |
| `kind` | `sale`, `cancel`, `refund`, `undo` |
| `status` | `pending`, `approved`, `declined`, `cancelled`, `undone`, `error`, `expired` |
| `amount`, `installments`, `method` | O que foi cobrado (`credit`, `debit`, `pix`, `voucher`) |
| `nsu`, `authorization_code`, `brand`, `card_last4`, `acquirer`, `terminal_serial` | Prova da transação, usada no comprovante e na NFC-e |
| `receipt_customer`, `receipt_merchant` | Cupons via de cliente e via do estabelecimento |
| `provider_payload` | Resposta crua, para auditoria |
| `idempotency_key` | Impede cobrar duas vezes se a rede cair |
| `started_at`, `finished_at`, `settled_at` | Prazos e conciliação |

A forma de pagamento da venda ganha o campo `tef_transaction_id`: a venda só fecha em cartão com TEF
ativo se houver transação aprovada amarrada a ela.

### 3.2 Função `tef`

`POST /api/functions/tef` com `action`, no padrão da função `pdv`:

| Ação | O que faz |
| --- | --- |
| `terminals` | Lista as maquininhas da loja com estado e provedor |
| `save_terminal`, `delete_terminal`, `test_terminal` | Cadastro (só admin) e teste de comunicação |
| `start` | Inicia a cobrança: valor, forma, parcelas, venda e caixa. Devolve o id da transação |
| `status` | Consulta o andamento (a tela faz *polling* de 2 s enquanto o cliente passa o cartão) |
| `confirm` / `undo` | Confirmação e **desfazimento**: se o PDV cair depois do cartão aprovado, a próxima abertura desfaz a transação pendente, como manda o fluxo TEF |
| `cancel` | Cancela a transação do dia (mesma maquininha, antes do fechamento) |
| `refund` | Estorno de venda já liquidada, amarrado à devolução do PDV |
| `reprint` | Reimprime a via do cliente ou do estabelecimento |
| `admin` | Funções administrativas do pinpad (reimpressão de resumo, atualização de tabelas) |
| `reconcile` | Importa a liquidação do dia e marca `settled_at` |

### 3.3 O agente local (para SiTef, PayGo, Stone TEF e deeplink)

Programa pequeno instalado no computador do caixa, que ouve em `127.0.0.1:4120` e expõe
`POST /tef/venda`, `/tef/cancelamento`, `/tef/status`, `/tef/desfazimento`, `/tef/admin`. Ele é quem
chama a DLL do SiTef/PayGo/Stone ou abre o deeplink da maquininha Android. O driver
`AgenteLocalDriver` do Laravel conversa com ele.

- O agente é um **projeto separado** (Go, um binário por sistema, como já fazemos na API WhatsApp BOB),
  para não prender o PDV a Windows.
- Autenticação por token gerado no cadastro do terminal; o agente só aceita chamadas de `localhost`.
- Enquanto o agente não existir, o provedor aparece na tela como "em breve" e **não** fica selecionável.

### 3.4 Modo simulado (sem maquininha)

Obrigatório, e é o que será implementado primeiro: permite usar, demonstrar, treinar e testar o PDV
inteiro sem hardware nenhum.

- Provedor `simulado`, marcado na tela com o selo **Simulado — não movimenta dinheiro**.
- Gera NSU e código de autorização fictícios com prefixo `SIM`, bandeira e 4 últimos dígitos
  fictícios, e um cupom com o aviso em destaque.
- Tem atrasos e resultados configuráveis: aprovar, recusar, cliente cancelou, sem comunicação,
  demorar 20 s. Serve para testar cada caminho do fluxo.
- A venda feita em modo simulado fica marcada no banco e nos relatórios, e **não** emite NFC-e de
  produção: na emissão o sistema avisa e exige ambiente de homologação.

## 4. Fluxos

### 4.1 Venda

1. O operador escolhe **Cartão de crédito** ou **débito** e, se houver maquininha ativa na loja, o
   PDV mostra o seletor de terminal em vez do campo livre de valor.
2. `tef start` cria a transação `pending` com `idempotency_key` e manda para o provedor.
3. A tela mostra "Siga na maquininha", com o valor e um botão **Cancelar na maquininha**.
4. `tef status` a cada 2 s, por até 3 minutos. O tempo limite é configurável.
5. Aprovado: a forma de pagamento recebe `tef_transaction_id`, NSU, autorização, bandeira e parcelas
   reais, e a venda segue o fluxo que já existe (estoque, caixa, comprovante, NFC-e).
6. Recusado ou expirado: a forma de pagamento não entra na venda; o operador tenta de novo ou troca de
   forma. Nada é gravado como pago.
7. O comprovante do PDV passa a imprimir a via do cliente do TEF (NSU, autorização, bandeira,
   parcelas), e a via do estabelecimento sai como segunda cópia quando o terminal pedir assinatura.

### 4.2 Queda no meio da transação (desfazimento)

Se o navegador fechar, o caixa cair ou a rede sumir entre o "aprovado" na maquininha e o registro no
sistema, fica uma transação `pending` com `started_at` antigo. Então:

- Ao abrir o PDV, a tela pergunta o que fazer com a transação pendente (consultar ou desfazer).
- O comando `tef:sweep`, a cada 5 minutos, desfaz automaticamente as `pending` com mais de 10 minutos
  que a adquirente confirma como não confirmadas, e registra tudo no log de auditoria.
- Nenhuma venda é fechada com transação `pending`.

### 4.3 Cancelamento e estorno

| Situação | Caminho |
| --- | --- |
| Mesmo dia, caixa aberto, venda inteira | **Cancelamento** (`tef cancel`): a adquirente desfaz; o valor nem entra na liquidação |
| Dia seguinte, ou venda já liquidada | **Estorno** (`tef refund`), total ou parcial, ligado à devolução do PDV |
| Devolução de parte dos itens | A devolução do PDV calcula o valor e oferece "estornar no cartão" ao lado de "crédito na loja" e "dinheiro do caixa" |
| Provedor que não aceita estorno por API | O sistema avisa, registra como pendente manual e manda fazer no portal da adquirente |

O cancelamento e o estorno exigem a permissão de devolução que o PDV já tem, e aparecem no log de
auditoria com usuário, motivo e NSU.

### 4.4 Conciliação

- `tef:reconcile` roda de madrugada, busca a liquidação de cada terminal (taxa, valor líquido, data de
  crédito) e preenche `settled_at`, `fee_amount`, `net_amount`.
- A tela **PDV › Conciliação** mostra, por dia e por terminal: vendas do sistema, transações da
  adquirente, divergências (no sistema e não na adquirente, e o contrário) e o total de taxas.
- O fechamento de caixa passa a comparar o contado por forma de pagamento com o aprovado no TEF, e
  aponta a diferença antes de fechar.

## 5. Parte fiscal

A NFC-e pela Focus NFe já funciona. O TEF melhora e completa:

1. **Dados do cartão na nota**: a NFC-e aceita, em cada pagamento, a bandeira (`tBand`), o CNPJ da
   credenciadora e o número de autorização (`cAut`). Hoje mandamos só o `tPag`. Com o TEF esses campos
   passam a ir preenchidos, que é o que a SEFAZ espera de venda com cartão.
2. **Pix na maquininha**: `tPag` 17 com os dados da transação.
3. **Contingência**: se a SEFAZ não responder, a venda não pode travar. Entra a emissão em contingência
   offline e o reenvio automático, com a venda já concluída e a nota pendente visível na tela.
4. **NF-e (modelo 55)** para venda a outra empresa (com CNPJ, transporte e duplicatas) e **NFS-e** para
   serviço da ordem de serviço: hoje só existe NFC-e. Entram como etapa própria, porque a NFS-e muda de
   prefeitura para prefeitura (o padrão nacional ajuda, mas não cobre todas).
5. **Segundo provedor fiscal** (além da Focus NFe) atrás da mesma interface, para o lojista não ficar
   preso a um fornecedor.

## 6. Etapas de entrega

Cada etapa é um PR com teste e documentação, e vai para a `main` ao terminar.

| Etapa | Conteúdo | Depende de hardware? |
| --- | --- | --- |
| **T1** | Tabelas, `TefManager`, interface dos drivers, função `tef`, driver **simulado** completo, tela de cadastro de maquininhas, fluxo de venda com TEF na tela do PDV, desfazimento, cancelamento, estorno, comprovante com NSU, permissões e auditoria | Não |
| **T2** | Comando `tef:sweep`, tela de conciliação, fechamento de caixa conferindo o TEF, relatório de taxas | Não |
| **T3** | Dados do cartão na NFC-e (bandeira, credenciadora, autorização) e contingência offline | Não |
| **T4** | Driver de maquininha na nuvem da adquirente escolhida pelo Kaik (Mercado Pago Point, PagBank, Cielo LIO ou SumUp) | **Sim**: exige conta, credenciamento e um aparelho para testar |
| **T5** | Agente local (projeto novo em Go) com SiTef, PayGo, Stone TEF e deeplink de smart POS | **Sim**: exige pinpad e credenciamento na TEF House |
| **T6** | NF-e modelo 55, NFS-e e segundo provedor fiscal | Não, mas exige certificado digital para testar de verdade |

T1, T2 e T3 saem sem depender de ninguém. T4 e T5 precisam de duas decisões que só o lojista pode
tomar: **qual adquirente** e **se vai usar pinpad com servidor TEF ou maquininha na nuvem**. Até essa
resposta, o código fica pronto com o driver simulado, e o provedor real entra depois sem mudar a tela
nem o banco.

## 7. Riscos e decisões já tomadas

- **Nunca cobrar duas vezes.** Toda chamada ao provedor leva `idempotency_key`; repetir o `start` com a
  mesma chave devolve a transação existente, não uma nova cobrança.
- **Nunca guardar dado de cartão.** Só os 4 últimos dígitos, bandeira, NSU e autorização. Trilha,
  número completo, CVV e senha não passam pelo OmniFlow — quem captura é o pinpad ou a maquininha.
- **A venda não fecha sem prova.** Com TEF ativo na loja, cartão só é aceito com transação aprovada.
  Existe uma permissão separada, com auditoria, para lançar cartão manualmente quando a maquininha
  estiver fora do ar.
- **Credenciais cifradas** em `tef_terminals.credentials`, como já é feito nos gateways de pagamento, e
  nunca devolvidas pela API.
- **Nada de dado pessoal ou de localização** nos exemplos, nos testes e nas capturas de tela.

## Fontes

- [TEF Stone — visão geral](https://tefdoc.stone.com.br/reference/vis%C3%A3o-geral) (servidor TEF House, pinpad com chave ABECS, Stone Code)
- [e-SiTef / Software Express — fluxo de pagamento REST](https://esitef-homologacao.softwareexpress.com.br/api/docs/pagamento-rest-fluxo)
- [PayGo — documentação para desenvolvedores](https://paygodev.readme.io/)
- [Cielo — API de gateway](https://docs.cielo.com.br/gateway/v1.0-en/docs/)

---

# Etapa T1 entregue: TEF com maquininha simulada

Esta parte descreve o que já está no sistema (versão 12.19.0).

## Cadastrar a maquininha

**Atendimentos › PDV › Maquininhas** (só administrador). Cada maquininha tem nome, provedor, loja e
tempo limite da cobrança. Os provedores que ainda vão entrar aparecem na lista marcados
**(em breve)** e não podem ser salvos, para ninguém cadastrar algo que não funciona.

A **maquininha simulada** é a que já funciona hoje e não precisa de hardware. Ela tem três ajustes:

| Ajuste | Para quê |
| --- | --- |
| O que a maquininha responde | `Aprovar`, `Recusar`, `Cliente cancelou`, `Sem comunicação` ou `Não responder (expirar)`. Serve para treinar o operador em cada caminho |
| Demora até responder | Em segundos. Com demora, a venda fica "Siga na maquininha" e o PDV consulta a cada 2 s, como numa maquininha de verdade |
| Bandeira no comprovante | Texto que sai no cupom simulado |

Tudo que sai da maquininha simulada é marcado: o NSU começa com `SIM`, a tela mostra o selo
**Simulado — não movimenta dinheiro** e o cupom traz o aviso na primeira e na última linha.

O botão **Testar** confere a comunicação e guarda a data da última resposta e o último erro, que
aparecem no cadastro.

## Vender com a maquininha

Com uma maquininha ativa na loja, clicar em **Cartão Crédito** ou **Cartão Débito** na venda abre a
cobrança na maquininha em vez de só lançar o valor:

1. Escolha a maquininha e toque em **Enviar para a maquininha**.
2. A tela mostra "Siga na maquininha" e acompanha sozinha até o fim. Dá para **cancelar na maquininha**
   enquanto o cliente não passou o cartão.
3. Aprovado, a forma de pagamento entra na venda já com NSU, autorização, bandeira, 4 últimos dígitos e
   as parcelas que a maquininha confirmou. O comprovante imprime esses dados.
4. Recusado, cancelado ou sem resposta, nada entra na venda. O operador tenta de novo ou troca de forma.

**A venda não fecha em cartão sem transação aprovada.** Quem precisa lançar cartão na mão (maquininha
fora do ar, por exemplo) precisa da permissão **Cartão sem maquininha**, em
**PDV › Permissões**, que fica desligada por padrão e registra quem usou na auditoria.

## Devolução com estorno no cartão

Na devolução, além de *crédito na loja* e *dinheiro do caixa*, existe **estorno no cartão**, disponível
só quando a venda foi paga na maquininha. O valor estornado é o da devolução, total ou parcial, e o
sistema não deixa estornar mais do que foi cobrado.

Se o provedor recusar o estorno, **a devolução continua registrada** e a tela avisa, com o motivo, para
estornar no portal da adquirente. O aviso também sai no comprovante da devolução.

## Quando o caixa cai no meio da transação

É o caso mais delicado do TEF: o cartão foi aprovado na maquininha e o PDV não soube. A transação fica
`pendente`, e:

- O comando `tef:sweep`, a cada 5 minutos, **primeiro consulta** a adquirente. Se ela confirma que
  aprovou, a transação é gravada como aprovada (ninguém perde dinheiro). Se continua pendente, manda o
  **desfazimento**, para o cliente não ser cobrado por uma venda que não existe.
- Nenhuma venda fecha com transação pendente.
- Para rodar na mão: `php artisan tef:sweep --minutos=10`.

## O que fica guardado

`tef_transactions` nunca é apagada: ela é a prova da transação. Guarda NSU, autorização, bandeira,
4 últimos dígitos, adquirente, cupons das duas vias, a resposta crua do provedor e os horários.
**Nunca** guarda número completo do cartão, trilha, CVV ou senha: quem captura isso é a maquininha.

Apagar uma maquininha que já tem venda aprovada só a **desativa**, pelo mesmo motivo.

As credenciais ficam cifradas na coluna `credentials` (prefixo `enc:`, igual aos gateways de pagamento)
e nunca voltam para o navegador.

## Testes

`tests/Feature/Tef/TefTest.php` cobre venda aprovada com NSU na venda do PDV, idempotência (a mesma
chave não cobra duas vezes), cartão barrado sem maquininha, permissão de cartão na mão, valor
divergente, transação recusada, a mesma transação em duas vendas, pendência com `tef:sweep`, tempo
limite, cancelamento, estorno total e parcial, estorno pela devolução do PDV, provedores sem driver,
credenciais cifradas, maquininha desativada em vez de apagada e falha de comunicação.

---

# Etapa T2 entregue: conciliação e fechamento conferido (12.20.0)

## Conciliação da maquininha

**Atendimentos › PDV › Conciliação.** Escolha o dia e a tela mostra, transação por transação: hora,
maquininha, tipo, NSU, valor, taxa, líquido, data do crédito e situação (liquidada, a liquidar, recusada).
No topo ficam os totais do dia: vendas aprovadas, estornos, taxas, líquido a receber e quantas já
liquidaram.

O botão **Buscar liquidação na adquirente** pede a liquidação agora, sem esperar a rotina da madrugada.
O que a adquirente informa é gravado na transação: taxa (`fee_amount`), líquido (`net_amount`), data do
crédito (`settlement_date`) e o momento da conciliação (`settled_at`).

Duas divergências aparecem em destaque:

| Divergência | O que significa |
| --- | --- |
| **Transação aprovada que a adquirente não confirmou** | O sistema tem a venda, a adquirente não tem a transação. É a que mais importa: some dinheiro |
| **Cartão lançado sem maquininha** | Alguém usou a permissão de cartão na mão. A tela lista as vendas pelo número |

`php artisan tef:reconcile` roda todo dia às 05:10 e concilia o dia anterior. Na mão:
`php artisan tef:reconcile --data=2026-11-28` (opcionalmente `--empresa=ID`).

Na maquininha simulada a liquidação também é simulada, com taxas coerentes para a tela ter dados de
verdade: 2,5% no crédito (crédito em D+30), 1,5% no débito e 0,99% no Pix (ambos em D+1).

## Fechamento de caixa conferido pela maquininha

O fechamento ganhou o bloco **Cartão conferido pela maquininha**, que compara:

- o que a maquininha aprovou neste caixa, e quantas transações foram;
- o que foi lançado em cartão nas vendas do caixa;
- os estornos feitos na maquininha.

Se bater, a tela diz que bate. Se não bater, mostra a diferença e o que ela quer dizer: valor positivo é
cartão lançado além do que passou na maquininha (o caso do lançamento na mão); valor negativo é transação
aprovada na maquininha que não entrou em venda nenhuma, e aí o caminho é a tela de conciliação.

O mesmo bloco sai no **relatório impresso do caixa**.

## Provedor que não informa liquidação

Nem toda adquirente devolve a liquidação por API. Nesse caso a conciliação não quebra: a linha da
maquininha vem com o aviso de que a liquidação precisa ser conferida no portal da adquirente, e as
transações continuam marcadas como "a liquidar".

---

# Etapa T3 entregue: cartão na NFC-e e contingência (12.21.0)

## Dados do cartão na nota

Antes, a NFC-e levava só o código da forma de pagamento (`tPag`). Agora, quando o pagamento é cartão, ela
leva também o que a SEFAZ espera de venda com cartão:

| Campo da NFC-e | De onde vem |
| --- | --- |
| `tipo_integracao` (tpIntegra) | `1` quando a cobrança passou pela maquininha, `2` quando o cartão foi lançado na mão |
| `bandeira_operadora` (tBand) | Bandeira que a maquininha informou, convertida para o código da SEFAZ (Visa 01, Mastercard 02, Amex 03, Sorocred 04, Diners 05, Elo 06, Hipercard 07, Aura 08, Cabal 09). Bandeira que não está na lista vai como `99` (outros) |
| `numero_autorizacao` (cAut) | Código de autorização da transação |
| `cnpj_credenciadora` | Campo **CNPJ da credenciadora** no cadastro da maquininha |

O CNPJ da credenciadora é o único desses dados que o sistema não tem como adivinhar: preencha no cadastro
da maquininha, em **PDV › Maquininhas**. Sem ele a nota continua saindo, só sem esse campo.

## Contingência: a venda nunca trava por causa da nota

Se a SEFAZ ou a internet caírem no meio da emissão, a venda já está fechada e não pode ficar presa. Então:

- A nota fica com a situação **Pendente (contingência)**, com a mensagem do que aconteceu e quantas
  tentativas já houve. A tela avisa o operador em vez de mostrar erro de nota rejeitada.
- `php artisan fiscal:retry` roda a cada 10 minutos e reenvia sozinho: emite de novo o que não saiu e
  consulta o que ficou em processamento. Aceita `--limite` e `--empresa`.
- Nota já autorizada nunca é reenviada.

Isso cobre a queda de comunicação, que é o caso comum. A **contingência offline de verdade** da NFC-e
(tpEmis 9, em que a nota é impressa na hora e transmitida depois) depende do provedor aceitar esse modo de
emissão: a Focus NFe decide isso pelo painel dela, e não há campo na API para o sistema forçar. Quando
houver um segundo provedor fiscal (etapa T6), o modo de emissão entra na interface comum.


---

# Etapa T4 entregue: as 15 marcas de maquininha

O pedido era claro: o PDV tem de ser compatível com Stone, PagBank, Cielo, Rede, Getnet, Mercado Pago,
Ton, InfinitePay, SumUp, Bin, SafraPay, Azulzinha, Sicredi, Sipag e Vero. As 15 estão no sistema, cada uma
pelo caminho que a **API pública dela** permite. Onde a marca não publica um caminho, está escrito aqui e
aparece na tela: o sistema avisa em vez de fingir que cobrou.

## Os três caminhos

| Caminho | Como funciona | O que o lojista precisa |
| --- | --- | --- |
| **Nuvem** | O sistema manda a cobrança pela internet e a maquininha do lojista acende sozinha | Só a conta e o aparelho. Nada instalado no caixa |
| **Smart POS** | O PDV abre na tela da própria maquininha Android e chama o aplicativo de pagamento por deeplink | A maquininha Android da marca |
| **Agente local** | Pinpad ligado ao computador do caixa, com servidor TEF (SiTef, PayGo, Stone TEF) | O agente OmniFlow TEF instalado naquele computador |

O provedor gravado no banco é `marca.caminho`. Trocar de caminho é trocar o cadastro da maquininha, sem
mexer no resto do PDV: venda, conciliação, fechamento de caixa e NFC-e são os mesmos para todos.

## Marca por marca

| Marca | Caminho recomendado | Também aceita | O que a API pública **não** permite |
| --- | --- | --- | --- |
| Stone | Smart POS (deeplink documentado) | Agente local | Não há API para acender a maquininha de fora |
| Ton | Smart POS (mesma plataforma da Stone) | Agente local | Idem Stone |
| PagBank (PagSeguro) | Smart POS | Agente local | A API pública (`/orders`) é venda on-line; o mundo físico é SmartPOS, PlugPag e TEF, todos no aparelho ou no caixa |
| Cielo (LIO e Smart) | Smart POS (a própria Cielo recomenda deeplink) | Agente local | A API remota (Order Manager) cria e consulta pedido, mas não escolhe a maquininha, não estorna e não tem webhook. O SDK Android antigo foi descontinuado |
| Rede | Smart POS | Agente local | Sem API de cobrança remota; o e-Rede público é on-line |
| Getnet | Smart POS | Agente local | Sem API de cobrança remota; o portal público é on-line |
| Mercado Pago Point | **Nuvem** (Orders API) | Smart POS | Estorno só por 90 dias; o parcelamento é escolhido na maquininha |
| InfinitePay | Smart POS | — | Sem API de cobrança remota |
| SumUp | **Nuvem** (Cloud API) | Smart POS | O token de comerciante vence em 15 minutos; parcelado até 12x |
| Bin (Fiserv) | Agente local (SiTef) | — | Sem API de cobrança remota |
| SafraPay | Smart POS | Agente local | Sem API de cobrança remota |
| Azulzinha (Caixa) | Agente local | Smart POS | A Caixa não publica integração; o caminho é o servidor TEF homologado |
| Sicredi | Agente local | Smart POS | Sem API de cobrança remota; TEF pedido à cooperativa |
| Sipag (Sicoob) | Agente local | Smart POS | Sem API de cobrança remota; TEF pedido à cooperativa |
| Vero (Banrisul) | Agente local | Smart POS | Sem API de cobrança remota |

Esse quadro é o que a documentação pública de cada marca dizia quando esta etapa foi feita. O catálogo
vive em `app/Services/Tef/Brands.php`: entrar uma marca nova, ou uma marca abrir uma API nova, é mexer
só nesse arquivo e, se for um caminho de nuvem, acrescentar um driver.

## Nuvem: Mercado Pago Point

`MercadoPagoPointDriver`, pela Orders API.

- Cobrança: `POST /v1/orders` com `type: "point"`, o valor como texto decimal em reais (`"24.00"`),
  `config.point.terminal_id` e `X-Idempotency-Key`. A chave é a mesma da transação: repetir o pedido
  não cobra duas vezes.
- Consulta: `GET /v1/orders/{id}`. `processed` é aprovado, `failed` recusado, `expired` sem resposta.
- Cancelamento: `POST /v1/orders/{id}/cancel` com `x-allow-cancelable-status: at_terminal`, para
  cancelar mesmo depois que o pedido chegou à maquininha.
- Estorno: `POST /v1/orders/{id}/refund`, total ou parcial, dentro de 90 dias.
- O botão **Testar** lista os aparelhos da conta (`GET /terminals/v1/list`) e avisa se o Terminal ID
  cadastrado não está nela.
- O número de parcelas é escolhido pelo cliente na maquininha; o sistema lê de volta quantas foram.

## Nuvem: SumUp

`SumUpCloudDriver`, pela Cloud API.

- Cobrança: `POST /v0.1/merchants/{merchant}/readers/{reader}/checkout` (ou `/go-checkout` no terminal
  Go), com o valor **em centavos**, `card_type` crédito ou débito (obrigatório no Brasil), parcelas
  até 12 e `return_url` apontando para o endereço de retorno do sistema.
- Consulta: `GET /v2.1/merchants/{merchant}/transactions` pela referência do integrador.
- Cancelamento: `POST .../readers/{reader}/terminate`, que só funciona enquanto o leitor espera o
  cartão e **não confirma nada na resposta**: quem confirma é a consulta seguinte.
- Estorno: `POST /v1.0/merchants/{merchant}/payments/{id}/refunds`.
- O botão **Testar** lista os leitores pareados da conta.

## Smart POS: deeplink na própria maquininha

`SmartPosDriver`. O PDV roda na tela do aparelho, o sistema monta o endereço do deeplink e o navegador
abre o aplicativo de pagamento da marca. O resultado volta para o endereço de retorno da transação.

A Stone (e a Ton) publica o deeplink, então já vem pronto: `payment-app://pay` para pagar e
`cancel-app://cancel` para cancelar, valor em centavos, `transaction_type` com CREDIT, DEBIT, PIX ou
VOUCHER, `installment_count` e `installment_type`. Na volta o sistema lê `code` (0 é aprovado), `atk`,
`authorization_code`, `brand`, `pan` (de onde saem os 4 últimos dígitos) e `installment_count`.

As outras marcas não publicam o deeplink abertamente. Para elas o cadastro da maquininha tem os campos
do deeplink: endereço de pagamento, endereço de cancelamento, se o valor vai em centavos ou reais, o nome
de cada parâmetro e o nome de cada campo na volta. Quem tem o manual de integração da adquirente preenche
uma vez e aquela maquininha passa a funcionar, sem mexer no sistema. Enquanto não estiver preenchido, a
cobrança não é enviada: o sistema avisa que falta o endereço do deeplink.

## Agente local: pinpad com servidor TEF

`AgenteLocalDriver`, para as marcas que só certificam pinpad. O agente OmniFlow TEF é um programa
instalado no computador do caixa, que fala com o servidor TEF da adquirente (SiTef, PayGo, Stone TEF).

Como o agente mora na rede do lojista, há dois modos:

- **navegador** (padrão): o sistema devolve ao PDV o que chamar, e o navegador do caixa chama o agente
  em `127.0.0.1:7890`, devolvendo o resultado ao sistema. Funciona com o sistema hospedado em qualquer
  lugar, inclusive na nuvem.
- **servidor**: o próprio sistema chama o agente pela rede. Só serve quando o sistema roda na rede da loja.

### Protocolo do agente OmniFlow TEF

O agente é um projeto separado (um binário por sistema operacional, como a API WhatsApp BOB) e expõe:

| Rota | O que faz |
| --- | --- |
| `GET /status` | Versão do agente e se o pinpad está conectado |
| `POST /venda` | `referencia`, `valor`, `forma`, `parcelas`, `parcelamento`, `empresa`, `terminal`, `servidor_tef` |
| `GET /transacao/{referencia}` | Situação da transação |
| `POST /transacao/{referencia}/cancelar` | Cancelamento do dia |
| `POST /transacao/{referencia}/desfazer` | Desfazimento |
| `POST /transacao/{referencia}/estornar` | Estorno, com `valor` |
| `POST /administrativo` | `operacao`: reimpressao, relatorio, reabertura, teste_pinpad, instalacao |

A resposta é sempre no mesmo formato: `situacao` (aprovada, recusada, pendente, cancelada, desfeita,
erro), `nsu`, `nsu_host`, `autorizacao`, `bandeira`, `final_cartao`, `adquirente`, `terminal`, `forma`,
`parcelas`, `mensagem`, `via_cliente` e `via_loja`.

Chamada do servidor vai com o cabeçalho `X-OmniFlow-Agente` e a senha do cadastro. Chamada do navegador
do caixa é autorizada pela origem liberada na instalação do agente, para a senha nunca ir para a tela.

## O retorno da maquininha

`GET|POST /api/tef/retorno/{transacao}/{segredo}` é por onde o resultado chega quando não vem da nuvem:
o aplicativo da maquininha depois do deeplink, o agente do caixa, ou o aviso do provedor.

- A rota é pública, porque quem chama não tem login. O que a protege é o segredo do endereço, calculado
  a partir do id da transação e da chave do sistema.
- O retorno **nunca** cria nem repete cobrança: ele só fecha uma transação que o sistema já tinha aberto.
- Retorno repetido devolve o que já está gravado, sem mudar nada.
- Transação que não recebe retorno dentro do tempo limite expira, e o `tef:sweep` fecha o que ficou para
  trás. Nos caminhos em que o sistema não pode garantir o desfazimento (smart POS e agente), ela fica
  como **erro** com a mensagem para conferir na maquininha, em vez de o sistema dizer que desfez algo que
  não desfez.

## O que ainda não existe

- Driver de nuvem para Cielo, PagBank, Rede, Getnet e as cooperativas: elas não publicam API de cobrança
  remota. Se publicarem, entra um driver novo e o caminho `nuvem` aparece para aquela marca.
- O agente OmniFlow TEF em si (o binário do caixa) é a etapa seguinte; o protocolo acima já está fechado
  e o sistema já fala com ele.
- Deeplink pronto das marcas que não o publicam: o campo existe no cadastro, mas quem tem o manual da
  adquirente é que preenche.

---

# Etapa T6a entregue: provedor fiscal pluggável e contingência offline (12.24.0)

A nota do PDV não depende mais de um provedor só. Cada provedor tem o seu driver em
`app/Services/Fiscal` e devolve a nota no formato do sistema; o `FiscalService` orquestra. Com isso
entrou a **Webmania** como segundo provedor, que é o que traz a **contingência offline de verdade da
NFC-e**: com a SEFAZ fora do ar, a nota sai offline com DANFE para entregar ao cliente na hora e é
transmitida sozinha depois.

O que a etapa T3 tinha deixado em aberto fecha aqui: a nota em contingência (ou em processamento) é
**consultada, nunca reemitida**, então a mesma venda não gera duas notas.

Como configurar, as situações da nota, o aviso do provedor e o cancelamento estão em
[docs/pdv/nota-fiscal.md](nota-fiscal.md).

---

# Etapa T6b entregue: NF-e modelo 55 e NFS-e (12.25.0)

O caixa escolhe o modelo da nota no painel fiscal da venda, quando o provedor emite mais de um:

- **NF-e modelo 55** nos dois provedores: Focus NFe (`/v2/nfe`, campos planos de destinatário) e Webmania
  (`modelo: nfe`, bloco `cliente`). O destinatário completo é pedido na tela e **guardado no cadastro do
  cliente**, então a próxima nota já vem preenchida.
- **NFS-e** pela Webmania, que é outra API dela (a 2.0, com Bearer e token próprio no cadastro). A
  discriminação do serviço é a lista dos itens da venda e o valor é o total.
- O que falta para a nota sair é dito campo por campo, em português, **antes** do envio. Nada é inventado
  para a nota "passar".
- Correção da T6a: o corpo da Webmania estava sem `operacao`, `natureza_operacao`, `pedido.presenca` e
  `pedido.modalidade_frete`, que a API exige nos dois modelos.

Detalhes em [docs/pdv/nota-fiscal.md](nota-fiscal.md).
