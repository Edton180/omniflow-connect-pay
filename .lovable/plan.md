
Objetivo: corrigir de forma definitiva os erros globais reportados (Templates WhatsApp, filas, menus & roteamento, CRM kanban exclusão, chat interno convite e estabilidade geral), além de remover o erro de build atual.

Resumo do diagnóstico real (baseado no código + backend atual)
1) Erro de build bloqueante
- Arquivo: `supabase/functions/waba-webhook/index.ts`
- Erro: `accessToken` é usado nas linhas de processamento de mídia, mas não existe variável definida no escopo.
- Impacto: build falha e impede novas entregas.

2) Falha de RLS continua ativa em produção para filas e menus
- Apesar de existir migration nova no repositório, o estado atual do backend ainda está com políticas restritivas por role `tenant_admin` para escrita:
  - `queues`: política “Tenant admin manage queues”
  - `channel_menus`: política “Tenant admin manage channel_menus”
  - `menu_items`: política “Tenant admin manage menu_items”
- A função `has_tenant_access` no backend também está na versão antiga (sem fallback por profile).
- Impacto: criação de fila/menu falha para parte dos usuários e cenários multi-tenant (inclusive casos com troca de tenant por super admin).

3) WhatsApp Templates “não abre”
- Página `src/pages/WhatsAppTemplates.tsx` usa `useTenantAccess`, porém não tem guarda explícita de acesso/tenant e depende de tenant resolvido via roles.
- Em cenários com inconsistência de vínculo (ou atraso de contexto), a página pode abrir sem dados/fluxo quebrado.
- Impacto: experiência de “não abre / não carrega corretamente”.

4) CRM Kanban: criação ok, exclusão falha em alguns perfis
- Frontend (`src/pages/CRM.tsx`) está funcional para operações, mas exclusão depende de RLS efetivo em `crm_columns`/`crm_leads`.
- Como o backend está parcialmente divergente do esperado global, comportamento fica inconsistente por perfil.
- Impacto: “não consigo excluir coluna/lead”.

5) Chat interno: botão “Convidar Usuários” sem efeito prático
- Em `src/pages/InternalChat.tsx`, botão navega para:
  - super admin: `/admin/users`
  - tenant admin: `/tenant/settings?tab=users`
- O módulo usa lógica própria de tenant (não usa `useTenantAccess`) e pode ficar sem contexto de tenant em perfis com descompasso profile/role, levando a tela vazia e percepção de botão quebrado.
- Impacto: fluxo de convite inconsistente.

6) Menus & roteamento ainda falhando
- Frontend `src/components/channels/MenuBuilder.tsx` está enviando inserts corretos (`channel_id`, etc.).
- Falha principal é autorização de escrita no backend (RLS atual ainda restritivo/inconsistente para todos os cenários).
- Impacto: erro “new row violates row-level security policy for table channel_menus”.

7) Estabilidade de atendimento/histórico
- `src/pages/TicketsImproved.tsx` ainda recarrega lista completa em subscrição de `tickets` para qualquer evento, o que pode causar perda visual de foco e sensação de “sumir e voltar”.
- Impacto: UX instável durante atendimento contínuo.

Plano de implementação aprovado para executar agora (sem exceções)

Fase 1 — Desbloqueio de build (prioridade máxima)
1. Corrigir `supabase/functions/waba-webhook/index.ts`:
- Resolver credenciais WABA por canal antes do bloco de mídia:
  - `const channelConfig = channel.config as Record<string, any>;`
  - `const accessToken = channelConfig.access_token || ...fallback channel_configs...`
- Usar `accessToken` apenas após validação.
- Garantir fallback seguro quando token ausente (não quebrar fluxo de mensagem de texto).

Critério de aceite:
- Type check sem erro TS2304.
- Webhook continua processando texto e mídia.

Fase 2 — Correção global de autorização (RLS + função de acesso)
2. Criar migration corretiva única para alinhar backend real ao comportamento global esperado:
- Atualizar `public.has_tenant_access(_user_id, _tenant_id)` para:
  - permitir super admin
  - permitir vínculo via `user_roles`
  - permitir vínculo via `profiles.tenant_id` (fallback robusto)
- Recriar políticas de escrita para:
  - `queues`
  - `channel_menus`
  - `menu_items`
  - `crm_columns`
  - `crm_leads`
- Regra: manter leitura por tenant e escrita por acesso ao tenant (não só tenant_admin), com `WITH CHECK` explícito.
- Preservar política separada de super admin com `FOR ALL` + `WITH CHECK`.

Critério de aceite:
- Criar fila, menu, item de menu, coluna CRM e excluir coluna/lead funciona em perfis com acesso ao tenant.
- Super admin continua com acesso global via tenant selecionado.

Fase 3 — Correção de WhatsApp Templates (abertura e robustez)
3. Ajustar `src/pages/WhatsAppTemplates.tsx`:
- Adicionar guardas explícitas:
  - loading de tenant
  - sem acesso
  - sem tenant selecionado
- Mostrar mensagens orientativas (não tela “morta”).
- Validar seleção de canal ativa antes de ações de template.

Critério de aceite:
- Página sempre renderiza estado válido (carregando / sem acesso / pronto).
- Não há travamento silencioso.

Fase 4 — CRM Kanban (exclusão coluna + lead)
4. Em `src/pages/CRM.tsx`:
- Reforçar fluxo de exclusão com tratamento explícito de erro de permissão.
- Garantir refresh consistente de colunas e leads após delete.
- Opcional robustez: remover estados de loading não usados e corrigir cleanup de realtime no `useEffect`.

Critério de aceite:
- Excluir coluna remove coluna (e leads relacionados conforme regra backend) sem erro inesperado.
- Excluir lead funciona em todos os perfis com acesso ao tenant.

Fase 5 — Chat interno convite e contexto de tenant
5. Em `src/pages/InternalChat.tsx`:
- Unificar resolução de tenant com `useTenantAccess` (mesmo padrão global).
- Garantir que botão “Convidar Usuários” só apareça com rota realmente acessível ao perfil.
- Se não houver permissão, mostrar CTA alternativo com mensagem clara (sem botão “morto”).

Critério de aceite:
- Botão sempre leva para uma tela válida para o perfil.
- Lista de usuários/equipes não fica vazia por falta de tenant context.

Fase 6 — Menus & roteamento (validação ponta a ponta)
6. Em `src/components/channels/MenuBuilder.tsx`:
- Manter inserts atuais, mas adicionar mensagens de erro mais específicas (RLS/tenant/sem fila).
- Validar `channelTenantId` antes de operações.
- Melhorar UX quando canal não pertence ao tenant em contexto.

Critério de aceite:
- “Novo Menu” cria menu sem erro de policy quando usuário tem acesso.
- Adicionar item/menu e salvar alterações funciona.

Fase 7 — Estabilidade do histórico no atendimento
7. Em `src/pages/TicketsImproved.tsx`:
- Evitar `loadTickets()` indiscriminado em todo evento de ticket na subscrição.
- Atualizar estado local do ticket alterado e manter `selectedTicket` estável.
- Preservar conversa aberta até ação explícita do usuário.

Critério de aceite:
- Mensagens não “somem e voltam”.
- Conversa permanece aberta após envio.

Arquivos a ajustar
- `supabase/functions/waba-webhook/index.ts`
- Nova migration SQL (RLS + função `has_tenant_access`)
- `src/pages/WhatsAppTemplates.tsx`
- `src/pages/CRM.tsx`
- `src/pages/InternalChat.tsx`
- `src/components/channels/MenuBuilder.tsx`
- `src/pages/TicketsImproved.tsx`
- `CHANGELOG.md` (registro técnico)

Sequência de execução recomendada
1) Corrigir build da função WABA.
2) Aplicar migration corretiva de backend (RLS + função).
3) Ajustar front (templates, CRM, internal chat, menu builder, tickets).
4) Validar fluxos completos por perfil (super admin + tenant user com acesso).
5) Revisão final de regressão.

Validação final (checklist objetivo)
- Filas: criar/editar/excluir sem erro de RLS.
- Menus do canal: criar menu, adicionar item, salvar.
- Templates WhatsApp: página abre e opera com tenant selecionado.
- CRM: criar e excluir coluna/lead.
- Chat interno: “Convidar Usuários” funciona com destino válido.
- Atendimento: conversa permanece estável após envio.
- Build: sem TS error em `waba-webhook`.

Observações técnicas importantes
- Não mover roles para profiles/users (mantido em `user_roles`).
- Não validar admin por localStorage.
- Garantir `WITH CHECK` nas políticas de escrita.
- Manter isolamento por tenant no backend com fallback seguro de contexto.

Resultado esperado após implementação
- Correções realmente globais (não apenas super admin), com consistência de acesso por tenant.
- Menus & roteamento e filas funcionando de forma estável.
- Templates WhatsApp acessíveis.
- CRM com exclusão funcional.
- Chat interno e atendimento sem comportamento intermitente.
