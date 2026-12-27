# Revenda: empresas parceiras e empresas-clientes

A revenda deixa uma empresa **parceira** vender o Omniflow com a marca dela. O parceiro cria as próprias
empresas-clientes, entra em cada uma para configurar e suspende ou reativa quando precisar.

Etapas da revenda:

- **Etapa 1 (pronta):** parceiro com marca própria que cria, acessa, suspende e reativa as empresas-clientes.
- **Etapa 2 (pronta):** planos e preços do próprio parceiro e cobrança dos clientes pelo gateway dele.
- **Etapa 3 (pronta):** carteira pré-paga do parceiro com o débito automático da taxa da plataforma.

## Como ligar uma empresa parceira (super admin)

1. Abra **Empresas e revenda › Revenda** no menu.
2. Clique em **Nova empresa parceira** e escolha a empresa (crie-a antes em **Todas Empresas**, se ainda não existir).
3. Se quiser, preencha o **Limite de clientes** (vazio = sem limite) e a **Taxa da plataforma (%)**.
4. Salve.

A tela Revenda lista todos os parceiros com clientes, taxa, modo de recebimento, saldo da carteira e
situação. **Abrir painel** mostra ao super admin os clientes, planos, faturas e a carteira do parceiro,
onde ele também faz o **ajuste manual de saldo**. Lá, **Entrar** em um cliente abre o sistema como o
administrador daquela empresa; **Voltar ao super admin** (faixa roxa) retorna. **Desligar** tira o painel de revenda do parceiro; os
clientes dele continuam funcionando. O mesmo ajuste também existe em **Todas Empresas › Editar**.

Só o super admin liga ou desliga o parceiro e muda o limite. O servidor ignora esses campos quando outra
pessoa tenta alterá-los.

## Tela "Meus clientes" (administrador do parceiro)

O administrador da empresa parceira vê o grupo **Revenda › Meus clientes** no menu.

- **Novo cliente:** informe o nome da empresa, o nome, o e-mail e a senha do responsável, e o limite de
  usuários. A empresa nasce com a marca do parceiro (logo, cores, fonte, slogan e tela de login), e o
  responsável já entra como administrador dela.
- **Entrar:** abre o sistema dentro da empresa-cliente. Uma faixa amarela no topo mostra em qual cliente
  você está, e **Voltar para minha empresa** retorna ao parceiro.
- **Suspender / Reativar:** suspender bloqueia o uso da empresa-cliente com o mesmo aviso de assinatura
  suspensa. Reativar libera de novo.
- **Aplicar minha marca:** copia a marca atual do parceiro para um cliente ou para todos de uma vez.

## Planos, preços e cobrança dos clientes

Em **Meus clientes** há três abas: **Clientes**, **Planos e preços** e **Faturas**.

1. **Onde você recebe:** cadastre a sua conta de gateway (Asaas, Mercado Pago, Stripe, PagBank, Pagar.me,
   Efí, OpenPix, PayPal, Cryptomus ou SumUp) em **Configurações › Pagamentos PDV**. É a mesma conta que você
   usa para cobrar os seus próprios clientes em Contas a receber. O dinheiro cai direto na sua conta.
2. **Planos e preços:** crie os planos que você vende (nome, preço mensal ou anual e limites de usuários e
   atendimentos). Pode editar e desativar quando quiser. O preço novo vale a partir da próxima fatura.
3. **Plano do cliente:** ao criar o cliente ou no botão **Plano** do cartão dele, escolha o plano e, se quiser,
   dias de teste grátis.
   - Com teste grátis, a primeira fatura sai perto do fim do teste.
   - Sem teste, a primeira fatura sai na hora e vence em 3 dias.
   - Trocar de plano cancela a fatura em aberto do plano antigo.
   - **Sem plano** deixa o cliente liberado e sem cobrança.
4. **Faturas:** as próximas faturas saem sozinhas antes do vencimento (a mesma rotina da plataforma). O
   cliente paga em **Faturas** pelo botão Pagar, com Pix, boleto ou cartão no seu gateway. Quando o gateway
   confirma, a fatura é baixada e o cliente é renovado.
5. **Recebi por fora:** na aba **Faturas**, o botão **Recebi** dá baixa manual (dinheiro, transferência) e
   renova o cliente. A aba também mostra o total em aberto e o recebido no mês.

### Como o parceiro recebe: divisão automática ou gateway próprio

No topo da aba **Planos e preços**, o cartão **Como você recebe** tem dois modos:

- **Divisão automática** (o dinheiro passa pela plataforma): o cliente paga no gateway da plataforma, e o
  próprio gateway separa na hora a parte do parceiro e manda para a conta dele. A plataforma fica com a taxa.
  O parceiro informa a conta dele em pelo menos um destes gateways:
  - **Asaas:** o `walletId` da conta Asaas do parceiro. A plataforma precisa ter a divisão (split) liberada
    no Asaas (Integrações › Segurança).
  - **Stripe:** o ID da conta conectada do parceiro (`acct_...`), no Stripe Connect da plataforma.
  - **OpenPix/Woovi:** a chave Pix da subconta do parceiro. Só Pix, e a divisão é liberada pelo suporte da
    OpenPix.

  O cliente vê só os gateways da plataforma em que o parceiro tem conta. PagBank e Pagar.me ficaram de fora
  por enquanto: eles pedem a conta da própria plataforma dentro de cada divisão (e o Pagar.me só para PSP).
- **Meu gateway** (padrão): o cliente paga no gateway do próprio parceiro, como descrito acima. A taxa da
  plataforma sai da carteira pré-paga do parceiro (veja abaixo).

**Taxa da plataforma:** o super admin define a porcentagem de cada parceiro em **Empresas › editar ›
Taxa da plataforma**. Na divisão automática, o parceiro recebe `100% - taxa` de cada pagamento. Só o super
admin muda a taxa. O parceiro escolhe o modo e as contas pelo cartão.

### Carteira pré-paga (modo "meu gateway")

Aba **Carteira** em Meus clientes:

- **Recarregar:** o parceiro informa o valor (mínimo R$ 10,00) e paga com Pix, boleto ou cartão no gateway da
  plataforma. O saldo entra quando o pagamento é confirmado. Uma recarga nova substitui a que estava em aberto.
- **Taxa:** a cada fatura de cliente paga (pelo gateway do parceiro ou pelo botão **Recebi**), sai do saldo a taxa
  da plataforma (% definida pelo super admin). Cada fatura desconta uma vez só.
- **Extrato:** recargas, taxas e ajustes, com o saldo depois de cada lançamento.
- **Saldo baixo** (menos de R$ 50,00): aparece um aviso na aba.
- **Saldo zerado:** o parceiro não cria clientes novos. Depois de 7 dias sem recarregar, os clientes dele são
  suspensos e veem "Acesso suspenso pelo seu fornecedor". Com a recarga, eles voltam sozinhos à situação de antes.
- **Ajuste manual:** o super admin vê na mesma aba um campo para creditar ou debitar, com o motivo (fica no extrato
  e nos Logs de auditoria como `partner.wallet_adjusted`).

A carteira não é usada na divisão automática (a taxa já sai em cada pagamento) nem quando o parceiro não tem taxa.

O que os clientes pagam ao parceiro **não entra** nos relatórios de receita, faturas e transações do super
admin. O cliente de um parceiro também não envia comprovante para a plataforma: quem confere é o parceiro.

## Regras de acesso

- O parceiro enxerga e administra só as empresas-clientes que ele criou (`parent_tenant_id`).
- Um cliente não enxerga o parceiro nem os outros clientes.
- Cada cliente criado, suspenso ou reativado e cada marca aplicada fica nos Logs de auditoria
  (`partner.client_created`, `partner.client_suspended`, `partner.client_activated` e `partner.brand_applied`).

## Para quem programa

- Colunas novas em `tenants`: `is_partner`, `partner_max_clients` e `parent_tenant_id`
  (migração `2026_01_01_000053`).
- Função `partner-clients` com as ações `list`, `create`, `set_active` e `apply_brand`
  (`app/Functions/PartnerClientsFunction.php`).
- `App\Data\Viewer` junta as empresas-clientes às empresas que o administrador do parceiro pode ver e
  administrar.
- No painel, `usePartner()` diz se o usuário administra um parceiro e em qual cliente ele entrou.
- Etapa 2: ações `plans`, `save_plan`, `set_plan`, `invoices` e `mark_paid` na função `partner-clients`.
  Os planos do parceiro ficam em `plans.tenant_id`.
- Divisão automática: colunas `tenants.partner_payout_mode` (`own_gateway` ou `split`),
  `partner_split_accounts` (gateway => conta) e `partner_fee_percent` (migração `2026_01_01_000057`), só
  graváveis pelo super admin. `PaymentManager::account()` diz onde a fatura é cobrada (dono do gateway,
  contas da divisão e a parte do parceiro). Os drivers Asaas (`split[].walletId`), Stripe
  (`payment_intent_data.transfer_data`) e OpenPix (`splits[].pixKey`) recebem a divisão em
  `PaymentContext::$split`. Ações `plans` (campo `payout`) e `save_payout` na função `partner-clients`.
- Carteira: `App\Services\Payments\PartnerWallet`, tabela `partner_wallet_entries` e colunas
  `tenants.partner_wallet_balance`, `partner_wallet_empty_since` e `wallet_suspended_status` (migração
  `2026_01_01_000061`). A recarga é uma fatura do parceiro com `metadata.kind = wallet_topup`;
  `PaymentManager::markPaid()` chama `PartnerWallet::onInvoicePaid()`, que credita a recarga (sem renovar a
  assinatura) ou debita a taxa. `Billing::run()` (de hora em hora) chama `PartnerWallet::enforce()`. Ações
  `wallet`, `wallet_topup` e `wallet_adjust` (só super admin) na função `partner-clients`.
- `invoices.billed_by_tenant_id` e `payments.billed_by_tenant_id` (migração `2026_01_01_000054`) dizem quem
  cobra. Um gancho preenche esse campo ao criar a fatura, com `PaymentManager::billingOwner()`.
- `PaymentManager` usa o gateway do parceiro (`payment_gateways.tenant_id`) nas faturas dos clientes dele. O
  aviso do gateway chega em `/api/webhooks/pagamentos/{gateway}/{parceiro}`, que já recebia as cobranças do
  parceiro. Um aviso do parceiro nunca baixa fatura da plataforma, nem o contrário.
- Testes em `tests/Feature/Tenants/PartnerBillingTest.php`.

## Gestão dos revendedores pelo super admin

A tela **Revenda** tem busca, filtros (ativos, revenda suspensa, saldo baixo, limite cheio, com faturas
vencidas) e, por revendedor, o faturamento mensal dos clientes e as faturas vencidas. A **ficha do
revendedor** (`/admin/revenda/<id>`, função `reseller-admin`) reúne:

- resumo com dados e regras; clientes com plano, vencimento e situação; ganhos dos últimos 12 meses;
  extrato da carteira; histórico (registros `partner.*` e `reseller.*` da auditoria); anotações internas
  (tabela `reseller_notes`, só o super admin lê);
- **Regras** por revendedor: limite, taxa, modo de recebimento, prazo com a carteira zerada
  (`partner_grace_days`, padrão 7) e aviso de saldo baixo (`partner_low_balance`, padrão R$ 50), e os
  módulos opcionais liberados para os planos dele (`partner_allowed_modules`, hoje `sst`). Retirar um
  módulo tira o módulo também dos planos do revendedor;
- **Suspender revenda** (`partner_suspended_at`): o parceiro só consulta (lista, planos, faturas, carteira
  e recarga). Com "suspender também os clientes", a situação de cada cliente fica guardada em
  `partner_hold_status` e volta ao reativar;
- **Mover** um cliente para outro revendedor ou para a plataforma, e **Vincular** uma empresa sem
  revendedor. O plano do revendedor antigo sai, as faturas em aberto cobradas por ele são canceladas e o
  limite do destino é respeitado.
