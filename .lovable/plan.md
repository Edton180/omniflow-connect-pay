
# Correcao Completa OmniFlow v8.10.4 - Todas as Lacunas Restantes

## Diagnostico Real (confirmado no codigo)

### 1. Google Calendar nao funciona
- `AppointmentsCalendar.tsx` tem botao "Google Calendar" mas ao clicar so mostra toast "calendar.googleSetupRequired"
- Nao ha UI para inserir credenciais OAuth (Client ID / Secret)
- Nao ha edge function para sync bidirecional
- Tabela `calendar_integrations` existe mas nao ha fluxo para preenchimento

### 2. Service Orders (PDV/OS) - gaps
- **Sem excluir OS**: Nao ha botao de exclusao nem mutation de delete
- **Sem editar OS existente**: O card clica e abre dialog com dados, mas botao "Finalizar" sempre executa upsert - falta clareza visual de edicao vs criacao
- **Cupom fiscal/nao-fiscal basico demais**: `ReceiptPrinter.tsx` tem layout minimalista, sem campos obrigatorios de cupom fiscal (QR code, chave de acesso, tributos, forma de pgto, troco)
- **Sem importar/exportar estoque via NF**: Nenhum fluxo de importacao de XML de NF-e para dar entrada de produtos
- **Sem relatorios fiscais**: Nao ha pagina de relatorios fiscais (vendas por periodo, impostos, faturamento)

### 3. Tickets - status demora atualizar
- `TicketsImproved.tsx` usa realtime subscription (`postgres_changes`) mas no `UPDATE` handler (linha 136-139) faz merge parcial `{...t, ...newData}` sem re-fetch das relacoes (`contact`, `queue`)
- O `loadTickets()` faz full reload do banco mas nao eh chamado apos status change - `handleStatusChange` nao chama `loadTickets()` explicitamente apos sucesso, depende do realtime que pode ter lag

### 4. PDV frontend precisa ser mais moderno
- Dialog de 3 paineis usa `w-[25%]` fixo - nao responde bem em telas menores
- Sem animacoes de transicao ou feedback visual moderno
- Cards de OS na listagem sao basicos

### 5. Responsividade geral
- Dialog PDV usa `max-w-[95vw]` e `w-[25%]` que quebra em mobile
- Calendario usa `grid-cols-7` sem breakpoint mobile
- Sidebar ja tem mobile drawer (OK)

### 6. Temas com textos ilegiveis
- Dark mode: `--muted-foreground: 240 5% 65%` pode ser pouco contraste em fundos escuros
- Badges com `variant="outline"` e `className="text-green-600"` ficam invisiveis em dark mode (sem `dark:text-green-400`)
- Cards de OS usam `text-muted-foreground` que pode sumir

### 7. Super Admin sem acesso as novas funcoes
- Super Admin sidebar nao inclui links para: OS globais, Produtos globais, Agenda global, Relatorios fiscais globais
- Falta pagina `SuperAdminServiceOrders` e `SuperAdminProducts`

### 8. Menus/roteamento - confirmar em todos os canais
- Routing engine esta corrigida (try/catch). Preciso verificar que `normalizeChoice` usa `String()` em TODOS os webhooks inlined

---

## Plano de Implementacao

### Fase 1 - Hotfixes criticos (build + UX imediata)

**1.1 Excluir OS**
- Arquivo: `src/pages/ServiceOrders.tsx`
- Adicionar `deleteMutation` com `supabase.from("service_orders").delete().eq("id", id)` + delete items
- Adicionar botao "Excluir" (vermelho) no dialog quando `editingOrder` existe
- Verificar permissao `can_cancel_sale` antes de permitir

**1.2 Status do ticket - atualizacao imediata**
- Arquivo: `src/pages/TicketsImproved.tsx`
- Apos `handleStatusChange` sucesso, fazer update local otimista:
  - `setSelectedTicket(prev => ({...prev, status: newStatus}))`
  - `setTickets(prev => prev.map(t => t.id === selectedTicket.id ? {...t, status: newStatus} : t))`
- Fechar dialog de status imediatamente
- Adicionar `toast` de confirmacao

**1.3 Correcoes de tema/contraste**
- Arquivo: `src/index.css`
- Dark mode: aumentar `--muted-foreground` para `240 5% 75%` (mais legivel)
- Arquivo: `src/pages/ServiceOrders.tsx`
- Badges de status: adicionar `dark:text-green-400 dark:border-green-400` etc
- Geral: auditar badges com cores hardcoded e adicionar variantes dark

### Fase 2 - Google Calendar funcional

**2.1 UI de configuracao**
- Arquivo: `src/pages/AppointmentsCalendar.tsx`
- Ao clicar "Google Calendar" (quando desconectado), abrir dialog de configuracao:
  - Campo Client ID e Client Secret (do Google Cloud Console do tenant)
  - Instrucoes simplificadas de como obter
  - Botao "Salvar Credenciais" -> salva em `calendar_integrations`
  - Botao "Autorizar" -> abre URL OAuth do Google com redirect
- Ao clicar (quando conectado): opcoes de "Sincronizar Agora" e "Desconectar"

**2.2 Edge function de sync**
- Arquivo: `supabase/functions/google-calendar-sync/index.ts`
- Endpoints:
  - `action: "auth_url"` - gera URL de autorizacao OAuth2
  - `action: "callback"` - recebe code, troca por tokens, salva refresh_token
  - `action: "sync"` - busca eventos do Google e upsert em `appointments` + push appointments locais para Google
- Usa `calendar_integrations.google_refresh_token_encrypted` para autenticacao

**2.3 Callback route**
- Adicionar rota `/calendar/callback` no router que captura o `code` e chama a edge function

### Fase 3 - Cupom fiscal/nao-fiscal profissional

**3.1 Reescrever ReceiptPrinter**
- Arquivo: `src/components/serviceOrders/ReceiptPrinter.tsx`
- **Cupom Fiscal (NFC-e style)**:
  - Cabecalho: razao social, CNPJ, IE, endereco completo
  - Itens: codigo, descricao, UN, qtd, vlr unitario, vlr total
  - Subtotal, desconto, acrescimo, TOTAL
  - Forma de pagamento (lista das formas usadas com valores)
  - Troco (se dinheiro)
  - Informacoes fiscais: serie, numero, chave acesso (placeholder), protocolo
  - Tributacao aproximada (Lei 12.741)
  - QR Code placeholder (area reservada)
  - Rodape: "DOCUMENTO AUXILIAR DA NOTA FISCAL DE CONSUMIDOR ELETRONICA"
- **Recibo nao fiscal**:
  - Cabecalho limpo com nome/logo
  - Itens tabelados
  - Formas de pagamento
  - Assinatura do cliente (linha pontilhada)
  - "RECIBO NAO FISCAL - SEM VALOR TRIBUTARIO"
- Ambos: layout 80mm (300px), fonte monospace, linhas tracejadas, visual profissional

**3.2 Relatorios fiscais**
- Criar: `src/pages/FiscalReports.tsx`
- Conteudo:
  - Filtro por periodo (data inicio/fim)
  - Resumo: total vendas, total impostos estimados, ticket medio
  - Tabela de vendas com: numero OS, data, valor, forma pgto, status fiscal
  - Export CSV/PDF
- Adicionar rota `/fiscal-reports` no router
- Adicionar link no sidebar (admin section)

### Fase 4 - Import/Export de estoque via NF

**4.1 Importar XML de NF-e**
- Arquivo: `src/pages/ProductCatalog.tsx` (adicionar botao "Importar NF-e")
- Componente: `src/components/products/NFImportDialog.tsx`
- Fluxo:
  - Upload de arquivo XML
  - Parse do XML (campos: `det/prod/cProd`, `xProd`, `qCom`, `vUnCom`, `cEAN`, `NCM`, `CFOP`)
  - Preview dos itens encontrados
  - Botao "Importar" -> upsert em `products` (match por barcode/sku)
  - Atualizar estoque automaticamente

**4.2 Exportar estoque**
- Botao "Exportar" no ProductCatalog
- Gera planilha XLSX com todos os campos do produto

### Fase 5 - PDV moderno e responsivo

**5.1 Dialog PDV responsivo**
- Arquivo: `src/pages/ServiceOrders.tsx`
- Mobile: stack vertical (catalog hidden, toggle to show)
- Tablet: 2 paineis (items + payment)
- Desktop: 3 paineis com ResizablePanel
- Adicionar animacoes com framer-motion nas transicoes de painel

**5.2 Cards de OS modernos**
- Gradiente sutil no card header conforme status
- Badge de pagamento colorido (pendente=amarelo, pago=verde, parcial=laranja)
- Indicador visual de tipo (venda vs OS tecnica)
- Hover com elevacao e borda glow

**5.3 Responsividade do calendario**
- Mobile: lista de dias vertical em vez de grid 7 colunas
- Stats cards: `grid-cols-1 sm:grid-cols-3`

### Fase 6 - Super Admin com novas funcoes

**6.1 Adicionar itens no sidebar super admin**
- Arquivo: `src/components/layout/AppSidebar.tsx`
- Novos `superAdminItems`:
  - "Todas OS" -> `/admin/all-service-orders`
  - "Todos Produtos" -> `/admin/all-products`
  - "Relatorios Fiscais" -> `/admin/fiscal-reports`

**6.2 Paginas super admin**
- `src/pages/SuperAdminServiceOrders.tsx` - lista OS de todas as empresas com filtro por tenant
- `src/pages/SuperAdminProducts.tsx` - lista produtos de todas as empresas
- Reusar componentes existentes com `TenantSelector`

**6.3 Rotas no router**
- Adicionar rotas protegidas para as novas paginas

### Fase 7 - Verificacao de roteamento em todos os canais

**7.1 Auditar webhooks**
- Verificar que TODOS os webhooks inlined usam `String(i.option_key)` no `normalizeChoice`
- Confirmar `try/catch` no `rpc("route_ticket_transaction")` em:
  - `telegram-webhook` (OK)
  - `facebook-webhook` (OK)
  - `evolution-webhook`
  - `waba-webhook`
  - `webchat-webhook`
  - `twilio-webhook`
- Se algum ainda tiver `.catch(async` pattern, corrigir

### Fase 8 - i18n e polimento final

**8.1 Strings hardcoded restantes**
- Auditar `ServiceOrders.tsx`: "Sem cliente", "R$", placeholders em portugues
- Auditar `TicketsImproved.tsx`: "Atualizar", "Cancelar" no dialog de status
- Adicionar chaves faltantes em `pt-BR.ts` e `en.ts`

**8.2 Dark mode audit**
- Verificar todas as telas com cores hardcoded (`text-green-600`, `text-blue-600`, `text-orange-600`)
- Adicionar variantes `dark:` correspondentes
- Testar contraste em fundos escuros

---

## Sequencia de execucao
1. Fase 1 (hotfixes: delete OS, status ticket rapido, contraste temas)
2. Fase 3 (cupom fiscal profissional + relatorios)
3. Fase 4 (import/export NF-e)
4. Fase 5 (PDV moderno + responsividade)
5. Fase 2 (Google Calendar funcional)
6. Fase 6 (Super Admin novas funcoes)
7. Fase 7 (auditoria routing)
8. Fase 8 (i18n + dark mode)

## Arquivos principais a criar/modificar
- `src/pages/ServiceOrders.tsx` - delete, responsividade, dark mode
- `src/components/serviceOrders/ReceiptPrinter.tsx` - rewrite completo
- `src/pages/TicketsImproved.tsx` - update otimista de status
- `src/pages/AppointmentsCalendar.tsx` - Google config dialog
- `src/pages/FiscalReports.tsx` - NOVO
- `src/components/products/NFImportDialog.tsx` - NOVO
- `src/pages/ProductCatalog.tsx` - botoes import/export
- `src/pages/SuperAdminServiceOrders.tsx` - NOVO
- `src/pages/SuperAdminProducts.tsx` - NOVO
- `supabase/functions/google-calendar-sync/index.ts` - NOVO
- `src/components/layout/AppSidebar.tsx` - novos links super admin
- `src/index.css` - contraste dark mode
- `src/i18n/translations/pt-BR.ts` e `en.ts` - chaves faltantes
- `src/App.tsx` - novas rotas
