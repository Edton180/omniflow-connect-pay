
# OmniFlow v9.1 - Correções Críticas e Melhorias de PDV, Calendário, WebChat e WhiteLabel

## Diagnóstico Confirmado no Código

### 1. Google Calendar NÃO funciona
- **Causa raiz**: `google-calendar-sync` NÃO está registrada em `supabase/config.toml`, logo qualquer chamada retorna erro "slug: Invalid"
- **Bug lógico**: O `client_secret` é armazenado em `google_refresh_token_encrypted`. Quando o OAuth retorna o `refresh_token`, ele sobrescreve o `client_secret` (linha 68 do edge function). Depois, na ação `sync_events`, o `clientSecret` tenta ler do mesmo campo que agora contém o refresh_token — causando falha silenciosa
- **Fix**: Precisa de 2 campos separados: um para `client_id`, outro para `client_secret`, e outro para `refresh_token`. Usar `calendar_id` para client_id, adicionar campo ou usar metadata para client_secret

### 2. WebChat NÃO funciona
- **Causa raiz**: O `webchat.js` envia mensagens (POST) mas **nunca faz polling** para receber respostas dos agentes. O backend tem endpoint GET preparado para isso, mas o widget não chama
- Sem carregamento de histórico de mensagens ao reabrir
- Sem indicador de digitação
- Sem pre-chat form (nome/email)
- Visual básico, sem animações

### 3. PDV - Melhorias de UX
- Funciona bem estruturalmente (caixa abrir/fechar, sangria, suprimento OK)
- Cards de OS poderiam ter visual mais profissional (gradientes, ícones de status)
- Dialog PDV funcional mas painel de catálogo invisível no mobile (`hidden md:flex`)
- Falta botão para mostrar catálogo no mobile

### 4. Cupom Fiscal
- Layout NFC-e já está bom com QR code, chave de acesso, tributos Lei 12.741
- Pode melhorar: adicionar GTIN por item, ambiente de homologação mais visível, rodapé com dados do software emissor

### 5. WhiteLabel Super Admin
- `Branding.tsx` funciona para cores/logo mas Super Admin só salva em `landing_page_settings` (hero_title como nome)
- `LandingPageEditor.tsx` tem campos de testimonials no estado mas **sem UI para editá-los** (sem aba de depoimentos)
- Falta: aba de depoimentos, preview de email templates, gestão de links sociais no branding

---

## Plano de Implementação

### Fase 1 - Fix Google Calendar (config.toml + lógica de tokens)

**1.1** Adicionar `[functions.google-calendar-sync]` ao `config.toml` com `verify_jwt = false` (faz validação interna)

**1.2** Reescrever edge function `google-calendar-sync/index.ts`:
- Separar armazenamento: usar `calendar_id` para client_id, campo `sync_token` (ou metadata JSON) para client_secret, e `google_refresh_token_encrypted` exclusivamente para o refresh_token
- Na ação `exchange_code`: salvar refresh_token em `google_refresh_token_encrypted`, manter client_secret intacto
- Na ação `sync_events`: ler client_secret do campo correto

**1.3** Atualizar `AppointmentsCalendar.tsx`:
- No `saveGoogleConfigMutation`: salvar client_id no `calendar_id` e client_secret num campo metadata JSON (ex: `{client_secret: "xxx"}` no campo `sync_token`)
- Atualizar detecção de `isGoogleConnected` para checar se há refresh_token real (não o client_secret)

### Fase 2 - WebChat Funcional

**2.1** Reescrever `public/webchat.js` v3.0:
- Adicionar **polling de mensagens**: a cada 3s, fazer GET para `apiUrl?sessionId=X&tenantId=Y` e renderizar mensagens novas
- Adicionar **polling de typing**: a cada 2s, GET com `action=typing`
- Adicionar **pre-chat form**: antes da primeira mensagem, pedir nome e email (POST type="contact")
- Carregar **histórico de mensagens** ao abrir (GET messages)
- Indicador de digitação visual (3 dots animados)
- Animação de abertura/fechamento do chat
- Som de notificação para novas mensagens
- Restaurar mensagens do localStorage ao recarregar

**2.2** Melhorar `WebChatSetup.tsx`:
- Adicionar preview visual do widget ao lado das configurações
- Adicionar campo para mensagem offline
- Adicionar toggle para pre-chat form

### Fase 3 - PDV Profissional (UX Polish)

**3.1** `ServiceOrders.tsx` melhorias visuais:
- Mobile: adicionar botão toggle para mostrar/ocultar catálogo de produtos
- Cards de OS: adicionar gradiente sutil no topo baseado no status (verde=pago, amarelo=pendente, vermelho=cancelado)
- Barra do caixa: layout mais clean com ícones maiores e badges mais visíveis
- Dialog PDV: melhorar espaçamento e tipografia dos totais

**3.2** `ReceiptPrinter.tsx` ajustes:
- Adicionar código GTIN/EAN por item na tabela (se disponível no product)
- Ambiente de homologação: faixa vermelha visível "SEM VALOR FISCAL"
- Dados do software emissor no rodapé

### Fase 4 - WhiteLabel Expandido

**4.1** `LandingPageEditor.tsx`:
- Adicionar aba "Depoimentos" com campos para 3 testimonials (já existem no state mas sem UI)
- Adicionar aba "Links" para redes sociais e links do footer (campos já existem no state)

**4.2** `Branding.tsx` melhorias:
- Super Admin: adicionar seção "Temas do Dashboard" com cores de background, foreground, accent, muted
- Tenant Admin: mostrar preview mais completo incluindo sidebar e cards
- Adicionar importação de config JSON (complementa o export que já existe)

---

## Arquivos a Modificar

1. `supabase/config.toml` - adicionar google-calendar-sync
2. `supabase/functions/google-calendar-sync/index.ts` - fix token storage
3. `src/pages/AppointmentsCalendar.tsx` - fix save config
4. `public/webchat.js` - rewrite com polling + pre-chat
5. `src/pages/WebChatSetup.tsx` - preview + campos extras
6. `src/pages/ServiceOrders.tsx` - mobile toggle + visual polish
7. `src/components/serviceOrders/ReceiptPrinter.tsx` - GTIN + homologação
8. `src/pages/LandingPageEditor.tsx` - abas depoimentos + links
9. `src/pages/Branding.tsx` - temas + import config

## Sequência
1. Google Calendar (fix config.toml + edge function + frontend)
2. WebChat (rewrite widget + melhorias setup)
3. PDV polish (mobile + cards + receipt)
4. WhiteLabel (landing editor + branding)
