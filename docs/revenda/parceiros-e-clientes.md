# Revenda: empresas parceiras e empresas-clientes

A revenda deixa uma empresa **parceira** vender o Omniflow com a marca dela. O parceiro cria as próprias
empresas-clientes, entra em cada uma para configurar e suspende ou reativa quando precisar.

Etapas da revenda:

- **Etapa 1 (pronta):** parceiro com marca própria que cria, acessa, suspende e reativa as empresas-clientes.
- **Etapa 2 (pronta):** planos e preços do próprio parceiro e cobrança dos clientes pelo gateway dele.
- **Etapa 3:** carteira pré-paga do parceiro com o débito automático da taxa da plataforma.

## Como ligar uma empresa parceira (super admin)

1. Abra **Todas as empresas** e clique em **Editar** na empresa.
2. Ligue **Empresa parceira (revenda)**.
3. Se quiser, preencha o **Limite de empresas-clientes**. Deixe vazio para não ter limite.
4. Salve.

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
- `invoices.billed_by_tenant_id` e `payments.billed_by_tenant_id` (migração `2026_01_01_000054`) dizem quem
  cobra. Um gancho preenche esse campo ao criar a fatura, com `PaymentManager::billingOwner()`.
- `PaymentManager` usa o gateway do parceiro (`payment_gateways.tenant_id`) nas faturas dos clientes dele. O
  aviso do gateway chega em `/api/webhooks/pagamentos/{gateway}/{parceiro}`, que já recebia as cobranças do
  parceiro. Um aviso do parceiro nunca baixa fatura da plataforma, nem o contrário.
- Testes em `tests/Feature/Tenants/PartnerBillingTest.php`.
