# Revenda: empresas parceiras e empresas-clientes

A revenda deixa uma empresa **parceira** vender o Omniflow com a marca dela. O parceiro cria as próprias
empresas-clientes, entra em cada uma para configurar e suspende ou reativa quando precisar.

Esta é a **etapa 1** da revenda. As próximas etapas são:

- **Etapa 2:** planos e preços do próprio parceiro e cobrança dos clientes pelo gateway.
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
