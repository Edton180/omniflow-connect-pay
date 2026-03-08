

# OmniFlow v9.3 - PDV Completo, Fiscal, Agenda e Canais

## Problemas Identificados nos Screenshots e Codigo

1. **PDV - Formas de pagamento**: O painel de pagamento mostra "Formas de Pagamento" mas faltam metodos como PIX Gateway, PIX Manual, Carne, Boleto. Tambem falta campo de parcelas visivel para cartao credito
2. **PDV - Cadastro de cliente inline**: O Select de cliente so lista existentes, sem opcao de cadastrar novo
3. **PDV - Historico de caixas fechados**: Ao fechar caixa, dados somem — nao ha aba para consultar caixas anteriores
4. **PDV - Resumo por vendedor**: O cash dashboard nao quebra vendas por vendedor
5. **PDV - Editar/excluir ordens**: Excluir funciona, mas edicao de ordens pagas precisa de aviso
6. **Sidebar - `navigation.fiscalReports`**: Chave NAO existe em NENHUM dos 26 arquivos de traducao — aparece raw no sidebar (visivel no screenshot 3)
7. **EFI Bank**: Ainda mostra "Edi Bank" em `TenantPaymentConnections.tsx` (screenshot 2)
8. **Erro `common.unauthorized`**: Aparece no screenshot 1 — provavelmente RLS ou permissao faltando
9. **Agenda**: Design basico, precisa de melhorias visuais

---

## Plano de Implementacao

### 1. PDV - Cadastro de Cliente Inline (`ServiceOrders.tsx`)
- Adicionar botao `+ Novo Cliente` ao lado do Select de contatos (linha ~678)
- Abrir mini-dialog com campos: Nome, Telefone, CPF/CNPJ, Email
- Inserir em `contacts` com `tenant_id` e auto-selecionar

### 2. PDV - Formas de Pagamento Completas (`ServiceOrders.tsx`)
- Expandir array `paymentMethods` (linha 79-88) com:
  - `pix_gateway` — PIX via Gateway configurado
  - `pix_manual` — PIX sem sistema
  - `carne` — Carne
  - `boleto` — Boleto
- Adicionar campo de parcelas (1-12x) visivel no payment split quando metodo = `credit_card` ou `credit_installments`
- Para `cash`: campo "Valor Recebido" com calculo de troco automatico

### 3. PDV - Historico de Caixas Fechados (`ServiceOrders.tsx`)
- Novo botao "Caixas Fechados" no header
- Dialog/aba que query `cash_registers` com `status = 'closed'` filtrado por `store_id`
- Lista com: data abertura, fechamento, saldo inicial, vendas, movimentacoes, saldo final, diferenca
- Click para ver detalhes individuais
- Botao exportar CSV por caixa

### 4. PDV - Resumo por Vendedor (`ServiceOrders.tsx`)
- No cash dashboard, nova secao "Vendas por Vendedor"
- Agrupar `service_orders` por `created_by` cruzando com `profiles.full_name`
- Grafico de barras com Recharts

### 5. EFI Bank Rename (`TenantPaymentConnections.tsx`)
- Renomear `edibank`/`"Edi Bank"` para `efi_bank`/`"EFI Bank"` com descricao "PIX" apenas

### 6. Traducoes - `navigation.fiscalReports` (todos 26 arquivos i18n)
- Adicionar chave `fiscalReports` ao objeto `navigation` em cada arquivo
- PT-BR: "Relatorios Fiscais", EN: "Fiscal Reports", ES: "Informes Fiscales", etc.
- Tambem adicionar `allServiceOrders` e `allProducts` se faltarem

### 7. Permissoes PDV Expandidas (`PDVPermissionsDialog.tsx`)
- Adicionar novas permissoes: `can_edit_closed_sale`, `can_view_cash_history`, `can_export_reports`
- Migration SQL para adicionar colunas na tabela `pdv_permissions`

### 8. Agenda Design Melhorado (`AppointmentsCalendar.tsx`)
- View semanal com grade de horarios (8h-20h) lateral
- Gradientes coloridos nos cards de compromisso
- Indicadores de duracao e tooltip com detalhes do contato

### 9. Fiscal Reports Funcional (`FiscalReports.tsx`)
- Adicionar secao "Vendas por Vendedor" com grafico de barras
- Adicionar tabela "Itens Mais Vendidos" agrupando `service_order_items`
- Filtro por vendedor

### 10. Canais de Atendimento
- Verificar versoes de API nos webhooks existentes (Meta Graph API v24.0 ja em uso)
- Email channel ja implementado na iteracao anterior
- Nenhuma mudanca de API necessaria — APIs ja estao atualizadas

---

## Arquivos a Modificar

1. `src/pages/ServiceOrders.tsx` — cliente inline, pagamentos, historico caixas, resumo vendedor
2. `src/components/settings/TenantPaymentConnections.tsx` — EFI Bank rename
3. `src/components/serviceOrders/PDVPermissionsDialog.tsx` — novas permissoes
4. `src/pages/FiscalReports.tsx` — vendas por vendedor, itens vendidos
5. `src/pages/AppointmentsCalendar.tsx` — design melhorado
6. `src/i18n/translations/pt-BR.ts` + todos os 25 outros arquivos — chave fiscalReports
7. Migration SQL — colunas extras em `pdv_permissions`

## Sequencia de Implementacao
1. Traducoes (fix sidebar imediato)
2. EFI Bank rename (fix rapido)
3. PDV completo (cliente, pagamentos, historico, vendedor)
4. Permissoes PDV
5. Fiscal Reports
6. Agenda

