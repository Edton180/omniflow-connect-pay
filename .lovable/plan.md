
# OmniFlow v8.9.8 - Correção Completa de Menus & Roteamento em Todos os Canais

## Diagnostico Completo

Apos analise detalhada de todos os webhooks, banco de dados e dependencias, identifiquei os seguintes problemas criticos:

### PROBLEMA 1: facebook-webhook e waba-webhook nao estao deployados
- O codigo ja foi atualizado com menu-routing inlined na v8.9.7
- Porem as funcoes nunca foram deployadas com sucesso
- **Acao**: Deploy imediato

### PROBLEMA 2: Funcao `route_ticket_transaction` nao existe no banco
- Todas as funcoes de menu routing chamam `supabaseAdmin.rpc("route_ticket_transaction", ...)` quando a opcao e `forward_to_queue`
- A funcao **nao existe** no banco de dados
- O `.catch()` faz fallback para update direto, mas nao e ideal
- **Acao**: Criar a funcao RPC no banco via migracao SQL

### PROBLEMA 3: Menu routing so funciona para tickets NOVOS no Facebook/Instagram/WABA
- No `facebook-webhook` (linhas 462) e `waba-webhook`, o bloco de menu routing esta dentro de `if (!existingTickets)` / `if (isNewTicket)`
- Quando o usuario responde "1" ou "2" em um ticket existente, o menu routing **nao e chamado**
- No `telegram-webhook` isso ja esta correto (processa menu para todos os tickets)
- **Acao**: Mover processamento de menu para fora do bloco `isNewTicket` em todos os webhooks

### PROBLEMA 4: twilio-webhook e evolution-webhook totalmente quebrados
- Ambos importam de `../../../src/core/messageProcessor.ts` - caminho invalido para edge functions
- `messageProcessor.ts` depende de tabelas `conversations` e `processed_messages` que **nao existem**
- Resultado: deploy falha ou funcao retorna erro 500
- **Acao**: Reescrever ambos como self-contained (mesmo padrao do telegram-webhook)

### PROBLEMA 5: webchat-webhook sem menu routing
- O webchat so envia `welcome_message` estatica
- Nenhuma integracao com menus/filas
- **Acao**: Adicionar menu routing ao webchat-webhook

---

## Plano de Implementacao

### Fase 1: Migracao SQL - Criar funcao `route_ticket_transaction`

Criar a funcao RPC que faz o roteamento atomico de ticket para fila:

```sql
CREATE OR REPLACE FUNCTION public.route_ticket_transaction(
  p_ticket_id uuid,
  p_queue_id uuid,
  p_conversation_id uuid DEFAULT NULL,
  p_metadata jsonb DEFAULT '{}'::jsonb
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  UPDATE tickets
  SET queue_id = p_queue_id,
      status = CASE WHEN status = 'open' THEN 'in_progress' ELSE status END,
      updated_at = now()
  WHERE id = p_ticket_id;
END;
$$;
```

### Fase 2: Corrigir facebook-webhook - Menu routing para TODOS os tickets

Problema atual: menu routing so roda para `isNewTicket`. 
Correcao: chamar `processMenuRouting` apos salvar mensagem, independente de ser novo ou existente. Passar `isNewTicket` corretamente para que o menu mostre saudacao apenas no primeiro contato.

Mudancas no `facebook-webhook/index.ts`:
- Mover bloco de menu routing de dentro de `if (!existingTickets)` para logo apos salvar mensagem
- Manter business hours check para todos os tickets
- Garantir que `isNewTicket` seja passado corretamente

Mesmo padrao para `processInstagramMessage` (funcao dentro do mesmo arquivo).

### Fase 3: Corrigir waba-webhook - Menu routing para TODOS os tickets

Mesma correcao: mover `processMenuRouting` para fora do `if (isNewTicket)`, passando o flag correto.

### Fase 4: Reescrever twilio-webhook como self-contained

Remover imports de `src/core/messageProcessor.ts` e `_shared/message-status.ts`.
Inlinar toda a logica diretamente no arquivo, seguindo o mesmo padrao do `telegram-webhook`:
- Criar/encontrar contato
- Criar/encontrar ticket
- Salvar mensagem
- Business hours check
- Menu routing (inlined)
- Chatbot fallback

### Fase 5: Reescrever evolution-webhook como self-contained

Mesmo tratamento do twilio-webhook:
- Remover imports de `src/core/`
- Inlinar business-hours e menu-routing
- Manter handlers de `connection.update` e `qrcode.updated`
- Adicionar menu routing ao handler de `messages.upsert`

### Fase 6: Adicionar menu routing ao webchat-webhook

Inlinar as funcoes de menu-routing e business-hours.
Apos criar ticket/mensagem, chamar `processMenuRouting` com sendMessage que retorna resposta no JSON de resposta.

### Fase 7: Deploy de todas as funcoes

Deploy simultaneo de:
- `facebook-webhook`
- `waba-webhook`
- `twilio-webhook`
- `evolution-webhook`
- `webchat-webhook`
- `telegram-webhook` (redeploy para garantir sincronia)

---

## Arquivos a Modificar

| Arquivo | Mudanca |
|---------|---------|
| Nova migracao SQL | Criar `route_ticket_transaction` |
| `supabase/functions/facebook-webhook/index.ts` | Menu routing para todos os tickets (novo + existente) |
| `supabase/functions/waba-webhook/index.ts` | Menu routing para todos os tickets |
| `supabase/functions/twilio-webhook/index.ts` | Reescrita self-contained com menu routing |
| `supabase/functions/evolution-webhook/index.ts` | Reescrita self-contained com menu routing |
| `supabase/functions/webchat-webhook/index.ts` | Adicionar menu routing |

## Resultado Esperado

Apos implementacao:
1. Menus funcionam em TODOS os canais: Telegram, WhatsApp (WABA), Facebook, Instagram, Twilio, Evolution, WebChat
2. Opcoes de menu exibem labels corretos (nao "undefined")
3. Selecao de opcao funciona tanto no primeiro contato quanto em respostas subsequentes
4. Roteamento para filas funciona via funcao RPC atomica
5. Business hours validado em todos os canais
6. Nenhum webhook depende de imports de `src/core/` (que nao funciona em edge functions)
7. Todas as funcoes deployadas e sincronizadas

## Detalhes Tecnicos

### Por que `messageProcessor.ts` nao funciona em edge functions?

Edge functions rodam em ambiente Deno isolado. O caminho `../../../src/core/messageProcessor.ts` aponta para o diretorio `src/` do projeto React, que:
1. Nao esta disponivel no runtime da edge function
2. Importa de caminhos relativos que assumem bundling do Vite
3. Depende de tabelas (`conversations`, `processed_messages`) que nao existem no banco

A solucao e tornar cada webhook **self-contained**, inlinando toda a logica necessaria diretamente no arquivo `index.ts`.

### Por que menu routing precisa rodar em tickets existentes?

O fluxo correto e:
1. Novo ticket -> Exibe saudacao + menu
2. Usuario responde "1" -> Ticket JA EXISTE -> Menu routing precisa processar a resposta
3. Se menu routing falhar em tickets existentes, o usuario nunca consegue selecionar opcao

O `telegram-webhook` ja faz isso corretamente. Os demais webhooks precisam do mesmo padrao.
