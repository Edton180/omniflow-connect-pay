

# OmniFlow v9.2 - N8N, WebChat, PDV, WhiteLabel e Documentacao

## Diagnostico

### 1. WebChat - NAO FUNCIONA
- **Bug critico**: O `webchat.js` faz polling via GET para `apiUrl + "?sessionId=..."` mas o `webchat-webhook` edge function usa `const url = new URL(req.url)` que funciona corretamente. O problema real e que o widget faz fetch sem CORS credentials e a URL do Supabase retorna erros de CORS nos GET requests pois o header `Access-Control-Allow-Headers` esta incompleto (falta `x-supabase-client-platform` etc.)
- **Bug de deduplicacao**: `renderedIds` usa `content + time` como chave, entao mensagens identicas em tempos diferentes duplicam, e mensagens com mesmo conteudo sao ignoradas
- **Sem mensagem offline configuravel** no WebChatSetup
- **Sem preview do widget** na pagina de configuracao

### 2. N8N - Funcional mas limitado
- Falta triggers: `new_contact`, `invoice_paid`, `queue_transfer`
- Falta acoes: `add_tag_to_contact`, `remove_tag`, `create_invoice`, `list_invoices`
- Documentacao na aba "docs" incompleta - falta exemplos de todos os novos eventos
- Sem log de execucoes (historico de webhooks enviados/recebidos)

### 3. PDV - Funcional mas pode melhorar
- Falta atalho F4 para aplicar desconto rapido
- Falta busca de cliente por CPF/telefone durante venda
- Falta totalizador em tempo real na barra superior do caixa
- Cards de OS sem indicador visual de tipo (venda rapida vs OS tecnica)

### 4. WhiteLabel - Items faltando
- **Landing Page Editor**: Modo sem preview (linhas 405-493) NAO tem abas "Depoimentos" e "Links" - apenas content/features/cta/style/seo (5 abas vs 7 no modo preview)
- **Branding.tsx**: Super Admin so salva nome, cores e logo. NAO salva temas de dashboard (accent, muted, background, foreground)
- **Branding.tsx**: Tenant Admin nao pode customizar favicon (mensagem diz que e so para super admin)
- **Sem aba de email templates** no branding

### 5. Documentacao desatualizada
- README.md diz versao 8.6.0, sistema esta em 9.1+
- Faltam referencias a PDV, Lojas, Caixas, Google Calendar
- CHANGELOG.md nao menciona v9.0/v9.1

---

## Plano de Implementacao

### Fase 1 - Fix WebChat (critico)

**`public/webchat.js`**:
- Corrigir CORS: adicionar headers completos no fetch (incluir `apikey` header com anon key do Supabase)
- Corrigir deduplicacao: usar `msg.id` (retornado pelo backend) como chave unica em vez de content+time
- Adicionar campo `offlineMessage` configuravel
- Adicionar preview widget inline na pagina de setup

**`supabase/functions/webchat-webhook/index.ts`**:
- Atualizar `corsHeaders` para incluir todos os headers obrigatorios do Supabase (`x-supabase-client-platform`, `x-supabase-client-platform-version`, `x-supabase-client-runtime`, `x-supabase-client-runtime-version`)
- Retornar `id` em cada mensagem no GET para deduplicacao correta
- Adicionar `message_id` unico nos responses

**`src/pages/WebChatSetup.tsx`**:
- Adicionar campo `offline_message`
- Adicionar toggle `pre_chat_enabled`
- Adicionar preview visual do widget ao lado das configuracoes

### Fase 2 - N8N Melhorado

**`supabase/functions/n8n-webhook/index.ts`** - novos eventos:
- `add_tags` - adicionar tags a contato
- `remove_tags` - remover tags de contato  
- `create_invoice` - criar fatura
- `list_invoices` - listar faturas do tenant
- `transfer_to_queue` - transferir ticket para fila
- `get_ticket_messages` - buscar mensagens de um ticket

**`src/pages/N8NIntegration.tsx`**:
- Adicionar aba "Historico" com log de webhooks enviados/recebidos (query `webhook_logs` filtrado por gateway=n8n)
- Expandir triggers com: `new_contact`, `invoice_paid`, `queue_transfer`
- Atualizar documentacao inline com todos os novos eventos e exemplos

### Fase 3 - PDV Polish

**`src/pages/ServiceOrders.tsx`**:
- Adicionar atalho F4 para dialog de desconto rapido
- Adicionar busca de cliente por CPF/telefone no dialog PDV
- Adicionar totalizador em tempo real na barra do caixa (total vendas + qtd vendas do dia)
- Badge visual nos cards: icone de carrinho para venda rapida, icone de chave para OS tecnica

**`src/components/serviceOrders/ReceiptPrinter.tsx`**:
- Adicionar campo NCM por item se disponivel
- Melhorar layout do troco com destaque visual

### Fase 4 - WhiteLabel Completo

**`src/pages/LandingPageEditor.tsx`**:
- Corrigir modo sem preview (linhas 405-493): adicionar abas "Depoimentos" e "Links" que existem no modo preview mas faltam no modo sem preview (atualmente so tem 5 abas, deveria ter 7)

**`src/pages/Branding.tsx`**:
- Adicionar secao "Temas do Dashboard" para Super Admin: campos de accent_color, muted_color, background_color, foreground_color
- Salvar temas extras em `landing_page_settings` como JSON (campo metadata ou campos dedicados)
- Permitir Tenant Admin fazer upload de favicon (remover restricao)
- Adicionar secao "Email Template" com preview de email de boas-vindas customizavel

### Fase 5 - Documentacao

**`README.md`**:
- Atualizar versao para 9.2
- Adicionar secoes: PDV/Caixa, Lojas/Filiais, Google Calendar, WebChat v3, N8N expandido
- Atualizar lista de features

**`CHANGELOG.md`**:
- Adicionar entradas v9.0, v9.1 e v9.2 com todas as mudancas

---

## Arquivos a Modificar

1. `public/webchat.js` - fix CORS + deduplicacao + offline msg
2. `supabase/functions/webchat-webhook/index.ts` - fix headers + message IDs
3. `src/pages/WebChatSetup.tsx` - offline msg + preview widget
4. `supabase/functions/n8n-webhook/index.ts` - novos eventos
5. `src/pages/N8NIntegration.tsx` - historico + docs expandida
6. `src/pages/ServiceOrders.tsx` - atalhos + busca cliente + totalizador
7. `src/components/serviceOrders/ReceiptPrinter.tsx` - NCM + troco
8. `src/pages/LandingPageEditor.tsx` - fix abas modo sem preview
9. `src/pages/Branding.tsx` - temas dashboard + favicon tenant + email template
10. `README.md` - atualizacao completa v9.2
11. `CHANGELOG.md` - entradas v9.0-9.2

## Sequencia
1. WebChat fix (critico - nao funciona)
2. N8N melhorias
3. PDV polish
4. WhiteLabel completo
5. Documentacao

