
Diagnóstico da varredura (estado real atual):

1) Roteamento de fila/opção ainda falha em cenários reais
- O código de menu/roteamento está duplicado (inlined) em múltiplos webhooks (`facebook-webhook`, `waba-webhook`, `twilio-webhook`, `evolution-webhook`, `webchat-webhook`) e não está 100% unificado.
- Há inconsistência de atribuição de agentes:
  - A função SQL `route_ticket_transaction` mais nova usa `queue_members`.
  - Porém criação/edição de usuários ainda grava em `user_queues` (`create-user` e `UserManagement`), então várias filas podem ficar sem membros válidos para auto-assign.
- Resultado: cliente escolhe opção, ticket pode até mudar de fila em alguns casos, mas não chega no responsável esperado de forma consistente.

2) PDV/OS implementado parcialmente
- `ServiceOrders.tsx` tem métodos de pagamento básicos, mas faltam partes importantes:
  - split payment (múltiplas formas na mesma venda),
  - campos e cálculo de taxas por método,
  - status completos de OS (ex.: aguardando peça, entregue),
  - checklist operacional estruturado.
- Existem componentes criados mas não conectados às telas:
  - `PDVPermissionsDialog.tsx`,
  - `TenantPaymentConnections.tsx`,
  - `FiscalConfigTab.tsx`.
- Traduções incompletas: várias chaves `serviceOrders.*` usadas no formulário não existem no `pt-BR/en`, por isso aparecem textos crus tipo `serviceOrders.paymentMethod` na UI.

3) Catálogo de produtos ainda simplificado
- `products` atual cobre nome/SKU/preço/estoque/imagem, mas não contempla estrutura profissional pedida (GTIN, EAN/UPC, NCM/CFOP/CST/CEST, favorito, tipo serviço/produto, etc).

4) Feature gating não aplicado no menu
- Hook `useFeatureAccess` existe, mas o `AppSidebar` não usa `hasFeature`; itens aparecem mesmo sem bloqueio de plano/override.

5) Documentação e GitHub workflows desatualizados
- README/API docs estão desalinhados com v8.10.x.
- Não existe diretório `.github` com CI para proteger PR externo (build/lint/typecheck/test).

Plano de implementação (correção completa por fases):

Fase 1 — Consertar roteamento e atribuição em todos os canais (prioridade máxima)
Objetivo: garantir “Opção -> Fila -> Responsável” em qualquer canal.

1.1 Unificar engine de roteamento
- Eliminar lógica inlined de menu dos webhooks e centralizar no módulo compartilhado (`supabase/functions/_shared/menu-routing.ts` + helper de roteamento).
- Webhooks passarão só contexto e sender, sem cópia de lógica.

1.2 Corrigir inconsistência de membership
- Padronizar em UMA fonte de verdade para distribuição:
  - manter `queue_members` como oficial para `route_ticket_transaction`.
- Atualizar:
  - `create-user` para inserir em `queue_members` (e manter compatibilidade de leitura com `user_queues` durante transição),
  - `UserManagement` para salvar em `queue_members`,
  - migrar dados existentes de `user_queues` -> `queue_members` (data migration segura).

1.3 Robustez no parse de opção
- Tornar `normalizeChoice` tolerante a qualquer tipo (cast para string), evitando quebra quando `option_key` vier numérico/nulo.
- Adicionar fallback por `position` e por label normalizado.

1.4 Cobertura de canais
- Aplicar pipeline único para:
  - Telegram, WABA, Evolution, Twilio, Facebook, Instagram, WebChat.
- Para API externa (`n8n-webhook`):
  - adicionar ação de roteamento por fila/opção e uso da mesma função atômica.
- Para email:
  - ligar mesmo mecanismo no ponto de ingestão (canal email) com mapeamento de fila padrão por canal/tenant.

1.5 Observabilidade
- Criar logs estruturados de roteamento (`routing_logs` ou `audit_logs` com entidade específica):
  - opção recebida, menu_item, fila alvo, agente atribuído, fallback aplicado, canal.
- Criar painel simples de monitoramento de roteamento na administração.

Fase 2 — Completar PDV/Ordem de Serviço profissional
Objetivo: fechar lacunas funcionais e UX inspirado nas referências enviadas (layout operacional claro).

2.1 Layout operacional
- Reestruturar tela PDV/OS em 3 painéis:
  - esquerda: catálogo/filtro/favoritos/busca por código/GTIN,
  - centro: itens da venda/OS,
  - direita: resumo financeiro, pagamentos e ações.
- Adicionar atalhos:
  - Alt+P busca produto,
  - Alt+N nova venda/OS.

2.2 Pagamentos completos
- Modelo de dados para múltiplos pagamentos por OS/venda:
  - nova tabela `service_order_payments` (método, valor, parcelas, taxa, status, referência gateway).
- Métodos obrigatórios:
  - PIX, link, crédito, débito, crédito parcelado, dinheiro, transferência, crédito interno.
- Parcelamento:
  - cálculo por parcela, total líquido com taxa e arredondamento.
- Status:
  - pendente, parcial, pago, estornado/cancelado.

2.3 OS técnico-profissional
- Campos obrigatórios e fluxo:
  - equipamento, defeito relatado, checklist, técnico responsável.
- Status OS:
  - aguardando, em andamento, aguardando peça, finalizado, entregue.
- Ações:
  - converter OS em venda,
  - gerar cobrança,
  - finalizar com forma de pagamento.

2.4 Catálogo profissional
- Expandir `products` com:
  - GTIN/EAN/UPC, código interno, favorito, tipo (serviço/produto), estoque mínimo, localização, lote/validade, NCM/CFOP/CST/CEST/origem, preço custo/venda e margem.
- Indexação:
  - SKU, GTIN/código barras, tenant_id + ativos.

2.5 Scanner código de barras / QR
- Fluxo de scanner USB (captura teclado com debounce),
- Busca instantânea por código,
- Modo câmera QR (web) como opcional com fallback manual,
- feedback sonoro ao item reconhecido.

Fase 3 — Hierarquia de acesso PDV (super admin / admin / supervisor / operador)
Objetivo: controle real de permissão por tenant.

3.1 Conectar permissões já criadas à interface
- Integrar `PDVPermissionsDialog` na tela de OS/PDV e em configurações de tenant.
- Definir perfis padrão:
  - supervisor: cancelar/alterar preço/desconto,
  - operador: vender sem ações administrativas.

3.2 Enforcement backend + frontend
- Frontend: esconder/desabilitar ações conforme permissão.
- Backend: validação efetiva em inserts/updates críticos de OS e pagamentos (não só UI).

Fase 4 — PIX white-label (conta bancária própria do cliente)
Objetivo: cliente receber direto na própria conta.

4.1 Conectar `TenantPaymentConnections` no Tenant Settings
- Aba dedicada para gateways por tenant.
- Salvar tokens de forma segura (criptografia real com chave do backend; não plain text no campo `api_key_encrypted`).

4.2 Geração e confirmação
- No PDV, geração PIX usa conexão do tenant.
- Confirmar por webhook e atualizar `service_order_payments` automaticamente.
- Suporte inicial: gateways já existentes do sistema + extensível.

4.3 Limites realistas
- Conciliação automática com maquininha depende API do adquirente/TEF; implementar por integração suportada (quando fornecedor expõe endpoint/webhook).

Fase 5 — i18n completo e correção de textos crus
Objetivo: zero chave crua na interface e nomes conforme idioma do cliente.

5.1 Completar chaves faltantes em `pt-BR` e `en` (com fallback nos demais idiomas)
- `serviceOrders.paymentInfo`, `paymentMethod`, `paymentStatus`, `discount`, `equipment`, `defectReported`, `selectPayment`, etc.
- `products` e `salesFunnel` adicionais.
- textos dos novos dialogs (permissões PDV, conexões de pagamento, fiscal).

5.2 Padronizar strings hardcoded
- Remover português hardcoded de componentes novos e usar `t()` em tudo.

Fase 6 — Feature gating e navegação
Objetivo: refletir plano/override no que aparece e no que pode executar.

6.1 Aplicar `useFeatureAccess` no `AppSidebar`
- Mostrar/ocultar `service-orders`, `products`, `sales-funnel`, `calendar`, etc por módulo habilitado.
- Tratar super admin com acesso total.

6.2 Guardas de rota
- Bloquear acesso direto via URL quando módulo desabilitado.

Fase 7 — Documentação e GitHub hardening
Objetivo: alinhamento técnico e segurança para contribuições externas.

7.1 Atualizar docs
- `README.md`, `API_REFERENCE.md`, `CONTRIBUTING.md`:
  - fluxo de roteamento omnichannel,
  - tabela de permissões PDV,
  - fluxo de pagamentos PDV/PIX white-label,
  - estrutura das novas tabelas.
- Changelog com versão nova e breaking changes.

7.2 CI para PR externo
- Criar workflows:
  - lint + typecheck + build frontend,
  - validação edge functions,
  - checagem de migrações SQL.
- Política recomendada:
  - PR obrigatório para main,
  - checks obrigatórios,
  - sem merge com build quebrado.

Sequência de execução recomendada
1) Fase 1 (roteamento/fila)  
2) Fase 5 (i18n mínimo para remover textos crus imediatos)  
3) Fase 2 (PDV/OS profissional completo)  
4) Fase 3 (hierarquia de acesso PDV)  
5) Fase 4 (PIX white-label robusto)  
6) Fase 6 (feature gating efetivo)  
7) Fase 7 (docs + CI/GitHub)

Critérios de aceite (para considerar “feito com excelência”)
- Escolha “1/2/texto” em qualquer canal roteia corretamente para fila e atribui responsável válido.
- Logs mostram trilha completa de roteamento.
- PDV/OS permite múltiplas formas de pagamento e parcelamento correto.
- Permissões PDV bloqueiam ações críticas para operadores sem acesso.
- Conexão de gateway por tenant funciona e pagamento PIX atualiza status automaticamente.
- Nenhum texto cru de i18n aparece na UI.
- Documentação e pipeline CI atualizados e passando.

Riscos e mitigação
- Divergência histórica `user_queues` vs `queue_members`: migração com compatibilidade temporária e auditoria.
- Tokens sensíveis de pagamento: criptografia server-side e mascaramento na UI.
- Complexidade omnichannel: criar suíte de testes de roteamento por canal + fallback padrão.

Resumo objetivo
A varredura confirma que parte relevante ficou incompleta/inconsistente. O plano acima corrige primeiro o bug crítico de fila/opção em todos os canais e depois fecha o PDV profissional (pagamentos, permissões, catálogo avançado, PIX white-label), além de i18n, feature gating e documentação/CI para estabilidade contínua.
