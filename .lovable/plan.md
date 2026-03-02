
# Varredura Completa e Correção Final - OmniFlow v8.10.3

## Auditoria Real (o que funciona vs o que falta)

### Funcionando corretamente
- Motor de roteamento: `_shared/menu-routing.ts` e todas as copias inlined nos webhooks usam `try/catch` (sem `.catch(async)`)
- `ServiceOrders.tsx`: layout 3 painéis, split payment, barcode scanner, checklist, permissoes PDV
- `ProductCatalog.tsx`: campos fiscais completos (NCM, CFOP, CST, CEST, barcode, GTIN, tabs)
- Chaves i18n `serviceOrders.*` existem no pt-BR e en
- `QueueDialog` salva em `queue_members`

### Lacunas confirmadas (5 itens criticos)

1. **UserManagement nao sincroniza `queue_members`** - Ao editar usuario e atribuir filas, salva APENAS em `user_queues` (linhas 276-293). A funcao `route_ticket_transaction` usa `queue_members` para auto-assign. Resultado: agentes editados pelo admin nao recebem tickets roteados.

2. **TenantSettings sem abas Fiscal e Pagamento** - Componentes `FiscalConfigTab` e `TenantPaymentConnections` existem como arquivos separados mas NAO estao importados nem renderizados em `TenantSettings.tsx`. Abas atuais: Empresa, Usuarios, Avaliacoes, Faturas.

3. **AppSidebar sem feature gating** - O hook `useFeatureAccess` existe mas NAO eh usado no sidebar. Todos os modulos aparecem independentemente do plano/override do tenant.

4. **Agenda sem sincronizacao Google Calendar** - `AppointmentsCalendar.tsx` nao tem botao de conexao Google, nao usa `calendar_integrations`, sem OAuth flow.

5. **Strings hardcoded no dialog do PDV** - Textos como "Itens", "Detalhes OS", "Pagamento", "Subtotal", "Desconto", "Finalizar (F2)", "Adicionar Item Manual" estao em portugues direto no codigo em vez de usar `t()`.

---

## Plano de Implementacao

### 1. Sincronizar UserManagement com queue_members
**Arquivo:** `src/components/admin/UserManagement.tsx`

Ao salvar filas do usuario (linhas 275-294), apos o insert em `user_queues`, adicionar dual-write para `queue_members`:
- Deletar registros antigos em `queue_members` para o user
- Inserir novos registros com queue_id, user_id, tenant_id, is_active
- Manter `user_queues` para compatibilidade legada

### 2. Integrar FiscalConfigTab e TenantPaymentConnections no TenantSettings
**Arquivo:** `src/pages/TenantSettings.tsx`

- Importar `FiscalConfigTab` e `TenantPaymentConnections`
- Adicionar 2 novas abas: "Fiscal" e "Pagamentos PDV"
- Atualizar array `ALLOWED_TABS` para incluir `fiscal` e `payments`
- Renderizar componentes nas respectivas TabsContent

### 3. Feature gating no AppSidebar
**Arquivo:** `src/components/layout/AppSidebar.tsx`

- Importar `useFeatureAccess`
- No render dos `navItems`, verificar `hasFeature()` para modulos condicionais:
  - `service-orders`, `products`, `sales-funnel`, `calendar`, `crm`
- Super admin sempre ve tudo
- Itens sem feature flag (dashboard, tickets, contacts, queues, channels) ficam sempre visiveis

### 4. Google Calendar - botao de conexao e estado
**Arquivo:** `src/pages/AppointmentsCalendar.tsx`

- Adicionar botao "Conectar Google Calendar" no header
- Verificar estado de conexao via `calendar_integrations`
- Mostrar status (conectado/desconectado)
- Nota: OAuth real com Google requer credenciais do projeto Google Cloud configuradas por tenant; implementar a UI e estado, com placeholder para fluxo OAuth completo

### 5. Traduzir strings hardcoded do PDV
**Arquivo:** `src/pages/ServiceOrders.tsx`

Substituir todas as strings hardcoded no dialog de 3 paineis:
- "Itens" -> `t("serviceOrders.items")`
- "Detalhes OS" -> `t("serviceOrders.orderDetails")`
- "Pagamento" -> `t("serviceOrders.paymentMethod")`
- "Subtotal" / "Desconto" / "Total" / "Finalizar (F2)" / "Adicionar Item Manual"
- Adicionar chaves faltantes ao pt-BR e en

### 6. Atualizar documentacao
**Arquivos:** `README.md`, `CHANGELOG.md`

- Documentar roteamento omnichannel unificado
- Documentar PDV profissional (split payment, permissoes, fiscal)
- Documentar integracao PIX white-label por tenant
- Atualizar versao para v8.10.3

### 7. CI workflow basico
**Arquivo:** `.github/workflows/ci.yml`

- Job de lint + typecheck + build frontend
- Executar em push para main e PRs

---

## Sequencia de execucao
1. UserManagement dual-write (fix critico de roteamento)
2. TenantSettings com abas fiscal/pagamento
3. AppSidebar feature gating
4. Traducoes do PDV
5. Calendar Google state
6. Docs + CI

## Resultado esperado
- Admin edita filas do usuario e agente recebe tickets roteados corretamente
- Tenant configura dados fiscais e gateways de pagamento nas configuracoes
- Modulos aparecem/desaparecem conforme plano do tenant
- Zero string hardcoded no PDV
- UI de conexao Google Calendar presente na agenda
- Documentacao e CI atualizados
