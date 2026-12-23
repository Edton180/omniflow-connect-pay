---
titulo: Webhooks e auditoria
resumo: Configure webhooks de saída com assinatura, veja os webhooks recebidos e consulte o registro de auditoria.
categoria: Super admin
ordem: 10
telas: /webhook-config, /webhooks, /audit-logs
perfil: super
video: super-admin/webhooks-e-auditoria
---

## Webhooks de saída

Um webhook de saída avisa outro sistema (um ERP, por exemplo) a cada evento. O sistema faz um POST com o evento em JSON, assinado com o token.

1. Clique em **Novo webhook**.
2. Dê um **Nome** e informe o **Endereço (URL)**.
3. Em **Token de assinatura**, clique em **Gerar**. O outro sistema usa o token para conferir que o aviso veio da plataforma.
4. Marque os **Eventos**: novo ticket, mensagem recebida, status do ticket, ticket encerrado, atribuído ou transferido, novo contato, avaliação, nova tarefa, venda finalizada no PDV, situação do pedido ou OS, devolução ou troca e fatura paga.
5. Deixe **Ativo** ligado e clique em **Salvar**.

![Webhooks de saída](midia/super-admin/webhooks-e-auditoria-1.jpg)

![Novo webhook](midia/super-admin/webhooks-e-auditoria-2.jpg)

## Webhooks recebidos

Os avisos que chegaram dos gateways de pagamento e dos canais, com o total, processados, falhados e pendentes. Filtre por gateway, situação ou busque pelo tipo ou ID do evento.

![Webhooks recebidos](midia/super-admin/webhooks-e-auditoria-3.jpg)

## Auditoria

Quem fez o quê e quando: ação, área, empresa e IP. Filtre por período, ação, área e empresa, ou busque por nome, valor, IP ou ID. **Exportar CSV** baixa o resultado. Senhas e chaves nunca aparecem aqui.

![Auditoria](midia/super-admin/webhooks-e-auditoria-4.jpg)
