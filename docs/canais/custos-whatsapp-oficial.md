# Custos do WhatsApp oficial (API da Meta)

Menu **Ferramentas › Custos do WhatsApp** (administradores da empresa e super admin).

A Meta cobra por mensagem no WhatsApp oficial (Cloud API). Os outros canais (Evolution Go, API WhatsApp BOB,
Telegram etc.) não têm essa cobrança e não aparecem nesta tela.

## Como a Meta cobra

| Categoria | Quando | Cobrança |
|---|---|---|
| Marketing | Modelo de promoção, oferta, novidade | Sempre cobrado |
| Utilidade | Modelo de pedido, boleto, lembrete | Grátis dentro da janela de 24 h; cobrado fora |
| Autenticação | Modelo com código de acesso | Sempre cobrado |
| Atendimento | Respostas livres dentro da janela de 24 h | Grátis até 1.000 por número no mês (desde 01/10/2026); depois, cobrado |
| Anúncio clique para WhatsApp | Conversa iniciada por anúncio | Grátis por 72 h |

Receber mensagens é sempre grátis.

## O que a tela mostra

- **Respostas grátis no mês:** quantas das 1.000 respostas de atendimento já foram usadas no número.
- **Mensagens cobradas** por categoria, contadas a cada mensagem enviada (o status da Meta informa a
  categoria e se foi cobrada; cada mensagem conta uma vez, mesmo com os status enviado, entregue e lido).
- **Gasto do mês:** estimado pela tabela de preços do número ou, depois de clicar em
  **Buscar custo real na Meta**, o valor informado pela Meta (`pricing_analytics`, que substituiu o
  `conversation_analytics` em 01/11/2026). O sistema também busca sozinho a cada 3 horas
  (`php artisan waba:costs-sync`).
- **Limite de gastos** do mês com barra de uso.

Para buscar o custo real, o canal precisa do **ID da conta do WhatsApp Business** (`business_account_id`) e
o token precisa da permissão `whatsapp_business_management`.

## Preços, limite e avisos

- Os preços padrão (em dólar) são aproximados para o Brasil. Confira na fatura da Meta e ajuste por número.
- **Avisos:** os administradores da empresa recebem e-mail quando o número chega a 80% e 100% das respostas
  grátis do mês e a 80% e 100% do limite de gastos. Cada aviso é enviado uma vez por mês.
- **Pausar disparos com modelo** ao atingir o limite: as campanhas que precisam enviar modelo ficam pausadas
  (o contato volta para a fila e nada é perdido). Retome depois de aumentar o limite ou no mês seguinte.

## Disparos e a janela de 24 h

No **Disparo em massa** pelo WhatsApp oficial:

1. Quem escreveu para a empresa nas últimas 24 horas recebe a **mensagem livre** (texto ou mídia).
2. Os demais recebem o **modelo aprovado** escolhido no disparo, com as variáveis `{{1}}`, `{{2}}`...
   preenchidas por contato (aceita `{{nome}}`, `{{primeiro_nome}}`, `{{telefone}}`, `{{email}}`).
3. Sem modelo, quem está fora da janela é **pulado** (a Meta recusaria a mensagem) e aparece como falha com o motivo.

Antes de enviar, a tela mostra quantos contatos vão por mensagem livre, quantos por modelo, quantos serão
pulados e o custo estimado. Só modelos com status **Aprovado** podem ser usados; modelos com imagem, vídeo
ou documento no cabeçalho pedem o arquivo anexado.
