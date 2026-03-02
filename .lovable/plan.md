
Objetivo desta execução: fazer uma correção completa e verificável do que ficou incompleto/quebrado, com prioridade para o bug crítico de roteamento (opção/fila), depois PDV/OS profissional, integração de agenda Google, conexões PIX por tenant, permissões/hierarquia e documentação/CI.

Diagnóstico real da varredura (confirmado em código/logs)

1) Bug crítico no roteamento de menu/fila (causa principal do “cliente escolhe e não encaminha”)
- Logs da função `telegram-webhook` mostram erro em runtime:
  - `TypeError: supabaseAdmin.rpc(...).catch is not a function`
- Isso ocorre no bloco de roteamento inlined dos webhooks.
- Resultado prático: opção é recebida, mas o encaminhamento atômico falha e não conclui atribuição corretamente.

2) Engine de roteamento ainda duplicada e divergente
- `menu-routing` está duplicado dentro de vários webhooks (`telegram`, `waba`, `facebook`, `webchat`, etc.), além de `_shared/menu-routing.ts`.
- Divergência entre cópias gera comportamento inconsistente por canal.

3) Inconsistência de membership (fila -> usuário)
- `route_ticket_transaction` usa `queue_members` (correto).
- `UserManagement` ainda salva/edita filas só em `user_queues`.
- `create-user` já faz dual-write, mas edição de usuário não sincroniza `queue_members`.
- Consequência: fila pode receber ticket sem responsável elegível.

4) Build quebrando no frontend
- Erro TypeScript ativo:
  - `src/pages/ServiceOrders.tsx(204,24): Expected 0 arguments, but got 1`
- Causa: `useKeyboardShortcuts` atual não aceita configuração por parâmetro, mas `ServiceOrders` chama com array de atalhos.

5) PDV/OS ainda incompleto para o escopo pedido
- `ServiceOrders.tsx` tem layout e split básico, mas faltam partes-chave:
  - edição de pagamento por parcela/taxa por linha,
  - persistência normalizada de múltiplos pagamentos,
  - mais labels ainda hardcoded,
  - checklist/OS técnico não totalmente operacional.
- `PDVPermissionsDialog` existe e foi plugado na página, mas sem enforcement completo backend.

6) Catálogo de produtos incompleto no frontend
- Migração adicionou campos fiscais/profissionais (`barcode`, `gtin`, `ncm`, `cfop`, etc.),
- `ProductCatalog.tsx` ainda usa formulário simplificado (não expõe esses campos).

7) Componentes criados porém não conectados
- `TenantPaymentConnections` e `FiscalConfigTab` existem, mas não estão integrados nas telas de configuração (`Settings`/`TenantSettings`).

8) Agenda sem sincronização Google real
- `AppointmentsCalendar.tsx` não possui fluxo de conexão/sincronização Google em uso.
- Não há função backend de sync do Google Calendar implantada.

9) Feature gating do menu não aplicado
- `AppSidebar` ainda lista módulos sem usar `useFeatureAccess().hasFeature(...)`.

Plano de implementação (execução completa, em ordem segura)

Fase 0 — Hotfix imediato (bloqueadores)
1. Corrigir build de `ServiceOrders.tsx`
- Remover chamada inválida de `useKeyboardShortcuts([...])`.
- Implementar atalhos locais via `window.addEventListener('keydown', ...)` ou adaptar para API atual do hook.
- Validar typecheck limpo.

2. Corrigir erro de runtime no roteamento
- Substituir `await supabaseAdmin.rpc(...).catch(...)` por `try/catch` explícito em todos os webhooks com roteamento inlined.
- Manter fallback de update manual do `tickets.queue_id` no catch.

Fase 1 — Roteamento omnichannel unificado (Opção -> Fila -> Responsável)
1. Unificar engine
- Tornar `_shared/menu-routing.ts` a única fonte de verdade.
- Remover duplicações inlined de menu-routing dos webhooks e importar/replicar versão única consistente.

2. Robustez de parsing de opção
- Ajustar `normalizeChoice` para aceitar `unknown` e converter para string de forma segura (evitar quebra com `option_key` numérico).
- Melhorar matching: option_key, label, e fallback por posição.

3. Garantia de atribuição por fila
- Garantir uso de `route_ticket_transaction` em todos os canais.
- Confirmar persistência em `conversation_metadata` (`menu_item_id`, `routed_target_id`, `conversation_state`).

4. Cobertura de canais
- Aplicar o mesmo pipeline em: Telegram, WABA, Facebook/Instagram, WebChat, Twilio, Evolution.
- Integrar também entrada de API externa (`n8n-webhook`) no mesmo roteador.

5. Visibilidade operacional
- Exibir no chat/ticket a fila escolhida pelo cliente e responsável atribuído.
- Adicionar logging estruturado de roteamento para auditoria (opção recebida, fila, agente, fallback).

Fase 2 — Sincronização de membership e hierarquia de acesso PDV
1. Sincronizar edição de usuário com `queue_members`
- Em `UserManagement.tsx`, ao salvar filas:
  - atualizar `user_queues` (legado) e `queue_members` (fonte atual do roteamento).
- Manter consistência em create/edit/delete.

2. Enforcement de permissões PDV (frontend + backend)
- Frontend: bloquear UI por `pdv_permissions` (cancelamento, desconto, preço, forma de pagamento).
- Backend: validação real em operações críticas de OS/pagamentos para evitar bypass por cliente.

Fase 3 — PDV/OS profissional completo
1. Finalizar módulo `ServiceOrders`
- Fechar fluxo de venda/OS com:
  - split payment completo (edição de valor, método, parcelas, taxa por método),
  - status OS avançados (aguardando peça, entregue, etc.),
  - checklist técnico editável,
  - conversão OS -> venda e finalização com pagamento.

2. Persistência de pagamentos (normalizada)
- Criar `service_order_payments` (1:N com `service_orders`) para múltiplos meios por venda.
- Manter `payment_details` como compatibilidade de leitura durante migração.

3. UX inspirada nas referências enviadas
- Manter estrutura 3 painéis, reforçar clareza de fluxo operacional.
- Melhorar indicadores visuais de status/fila/pagamento.

Fase 4 — Catálogo de produtos profissional (frontend + regras)
1. Expandir formulário `ProductCatalog.tsx`
- Expor campos profissionais já no banco:
  - barcode/gtin/internal_code, tipo produto/serviço, favorito,
  - estoque mínimo/localização/lote/validade,
  - NCM/CFOP/CST/CEST/origem, custo/venda/margem.
2. Busca operacional
- Busca por SKU, barcode, GTIN, nome.
- Preparar leitura rápida por scanner (USB keyboard emulation).

Fase 5 — Agenda + Google Calendar (sincronização real)
1. Conectar Agenda com Google
- Adicionar configuração por tenant (credenciais OAuth) em tela de settings.
- Criar função backend para sync (criar/atualizar/excluir eventos) e estado de conexão.
2. UX na agenda
- Botão “Conectar Google Calendar”, status de conexão e ações de sincronização.

Fase 6 — Conexões PIX do cliente (white-label) realmente utilizáveis
1. Integrar `TenantPaymentConnections` e `FiscalConfigTab` em `TenantSettings` (abas novas).
2. Criptografia de credenciais de gateway
- Evitar persistência de token sensível em texto simples no frontend.
- Mover gestão sensível para backend function com criptografia.
3. Fluxo PDV
- Ao gerar cobrança PIX, usar a conexão ativa do tenant.
- Atualizar status de pagamento via webhook.

Fase 7 — Feature gating, i18n e acabamento
1. AppSidebar com `useFeatureAccess`
- Exibir/ocultar módulos por plano + override.
2. Guardas de rota para módulos desabilitados.
3. i18n final
- Eliminar hardcoded em `ServiceOrders`, `ProductCatalog`, dialogs de PDV e pagamento.
- Cobrir PT-BR/EN com fallback consistente.

Fase 8 — Documentação + GitHub hardening
1. Atualizar README, API_REFERENCE, CHANGELOG, CONTRIBUTING:
- roteamento omnichannel unificado,
- permissões PDV por papel,
- fluxo PIX white-label,
- integração agenda Google,
- modelo de dados novo.
2. Criar CI em `.github/workflows`:
- lint + typecheck + build (frontend),
- validação de funções backend,
- validação de migrações SQL.

Critérios de aceite (obrigatórios)
- Cliente envia opção (ex.: “1”) e ticket é roteado corretamente para fila em todos os canais.
- Ticket mostra visualmente fila selecionada e agente responsável.
- `route_ticket_transaction` atribui agente ativo da fila com distribuição balanceada.
- PDV/OS aceita múltiplas formas de pagamento com parcelas e status corretos.
- Catálogo de produtos exibe e salva campos profissionais/fiscais.
- Tenant configura gateway PIX próprio e usa no PDV.
- Agenda conecta/sincroniza com Google.
- Sem chave de tradução crua na UI.
- Build/typecheck limpos, documentação e CI atualizados.

Sequência de execução na próxima etapa (implementação)
1) Fase 0 (hotfix build + runtime routing)
2) Fase 1 (roteamento omnichannel unificado)
3) Fase 2 (membership + permissões)
4) Fase 3 e 4 (PDV/OS + catálogo)
5) Fase 5 e 6 (Google + PIX)
6) Fase 7 e 8 (gating, i18n, docs, CI)
