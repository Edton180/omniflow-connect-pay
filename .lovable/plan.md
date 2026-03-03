
# OmniFlow v9.0 - PDV Profissional com Caixa, Lojas e Melhorias Completas

## Diagnostico Confirmado

### Bugs criticos encontrados
1. **Save/Edit/Delete OS falha** - `ServiceOrders.tsx` linhas 302-307 enviam `JSON.stringify()` para colunas `jsonb` (`checklist` e `payment_details`). Supabase rejeita string onde espera JSON nativo. Fix: remover `JSON.stringify()` e enviar objetos diretos.
2. **Google Calendar** - Botao apenas mostra toast. Sem UI de configuracao de credenciais OAuth nem edge function de sync.
3. **Cupom fiscal** - Layout basico sem logo, sem campos GTIN por item, sem chave de acesso real.

### Lacunas arquiteturais (PDV profissional)
- Nao existem tabelas `stores` (lojas/filiais), `cash_registers` (caixas), `cash_movements` (sangrias/suprimentos)
- Sem conceito de "abrir/fechar caixa do dia" com conferencia
- Sem dashboard de vendas por vendedor/produto/forma de pagamento por caixa
- Sem estoque por loja/armazem
- Sem relatorios filtrados por loja

---

## Plano de Implementacao

### Fase 0 - Fix critico de Save/Edit/Delete OS (imediato)

**Arquivo:** `src/pages/ServiceOrders.tsx`
- Linha 302: `checklist: JSON.stringify(formData.checklist)` -> `checklist: formData.checklist`
- Linha 307: `payment_details: JSON.stringify(payments)` -> `payment_details: payments`
- Linha 405: `JSON.parse(order.checklist)` -> `order.checklist` (ja eh JSONB)
- Linha 409: `JSON.parse(order.payment_details)` -> `order.payment_details`
- Isso resolve save, edit e delete de OS de uma vez

### Fase 1 - Infraestrutura de Lojas, Caixas e Movimentacoes (Migracao DB)

Criar tabelas:

```text
stores (filiais/lojas)
  id, tenant_id, name, address, phone, manager_id, is_active

store_users (acesso por loja)
  id, store_id, user_id, role (manager/operator)

cash_registers (caixas do dia)
  id, tenant_id, store_id, opened_by, closed_by,
  opened_at, closed_at, opening_balance, closing_balance,
  expected_balance, difference, status (open/closed/audited), notes

cash_movements (sangrias, suprimentos, retiradas)
  id, cash_register_id, type (withdrawal/supplement/adjustment),
  amount, reason, created_by, created_at

-- Vincular service_orders ao caixa:
ALTER TABLE service_orders ADD COLUMN store_id UUID REFERENCES stores(id);
ALTER TABLE service_orders ADD COLUMN cash_register_id UUID REFERENCES cash_registers(id);

-- Estoque por loja:
store_inventory (estoque por armazem/loja)
  id, store_id, product_id, quantity, min_quantity, location
```

RLS: todas as tabelas com `has_tenant_access` + super_admin bypass.

### Fase 2 - PDV com Caixa Profissional (Frontend completo)

**Arquivo:** `src/pages/ServiceOrders.tsx` - rewrite significativo

Novo fluxo de tela:
1. **Tela inicial**: Selecao de loja (se empresa tem varias) + status do caixa
2. **Caixa fechado**: Botao "Abrir Caixa" -> dialog com saldo inicial
3. **Caixa aberto**: Interface PDV com 3 paineis (catalogo, itens, pagamento)
4. **Barra superior do caixa**: nome da loja, operador, hora abertura, total vendas do dia
5. **Sidebar do caixa**: botoes para Sangria, Suprimento, Fechar Caixa
6. **Fechar Caixa**: Dialog com conferencia - mostra totais por forma de pagamento, saldo esperado, campo para saldo real, calculo de diferenca

Dashboard do caixa (dentro da tela):
- Total vendas do dia
- Vendas por vendedor (grafico)
- Vendas por produto (top 10)
- Vendas por forma de pagamento (pizza)
- Lista de movimentacoes (sangrias/suprimentos)
- Lista de vendas/OS do caixa atual

Cards de OS: visual moderno com gradiente de status, badge de pagamento colorido, indicador de tipo (venda vs OS tecnica).

### Fase 3 - Cupom Fiscal e Nao Fiscal Profissional

**Arquivo:** `src/components/serviceOrders/ReceiptPrinter.tsx` - rewrite

**Cupom Fiscal (NFC-e):**
- Logo da empresa no topo (imagem do tenant.logo_url)
- Cabecalho completo: Razao Social, Nome Fantasia, CNPJ, IE, IM, endereco formatado
- Itens com: codigo (GTIN/EAN), descricao, UN, qtd, vl unitario, vl total
- Subtotal, desconto, acrescimo, TOTAL em destaque
- Formas de pagamento (codigos SAT/NFC-e: 01=Dinheiro, 02=Cheque, 03=Cartao Credito, 04=Cartao Debito, 05=Credito Loja, 10=Vale Alimentacao, 11=Vale Refeicao, 12=Vale Presente, 13=Vale Combustivel, 15=Boleto, 16=Deposito, 17=PIX, 99=Outros)
- Troco calculado
- Informacoes fiscais: numero sequencial, serie, data/hora emissao
- Tributos aproximados (Lei 12.741/2012): federal, estadual, municipal
- QR Code real (usando biblioteca `qrcode` ja instalada) com dados simulados
- Chave de acesso (placeholder formatado em 11 blocos de 4 digitos)
- Protocolo de autorizacao
- Rodape: "DOCUMENTO AUXILIAR DA NOTA FISCAL DE CONSUMIDOR ELETRONICA"
- Ambiente: producao vs homologacao

**Recibo Nao Fiscal:**
- Logo da empresa no topo
- Cabecalho limpo: nome, CNPJ/CPF, telefone, endereco
- Numero do recibo, data/hora
- Dados do cliente (nome, CPF se disponivel)
- Itens tabelados com bordas
- Totais formatados
- Formas de pagamento
- Troco
- Linha para assinatura do cliente
- "RECIBO NAO FISCAL - SEM VALOR TRIBUTARIO"
- Mensagem de agradecimento personalizavel

### Fase 4 - Google Calendar Funcional

**Arquivo:** `src/pages/AppointmentsCalendar.tsx`
- Dialog de configuracao ao clicar "Google Calendar":
  - Instrucoes passo-a-passo de como criar credenciais no Google Cloud Console
  - Campos: Client ID e Client Secret
  - Salvar em `calendar_integrations`
  - Botao "Autorizar" que abre popup OAuth
- Status de conexao visual (badge verde/vermelho)
- Botoes "Sincronizar Agora" e "Desconectar"

**Arquivo:** `supabase/functions/google-calendar-sync/index.ts` (NOVO)
- Actions: `get_auth_url`, `exchange_code`, `sync_events`, `disconnect`
- OAuth2 flow completo com Google Calendar API
- Sync bidirecional: local -> Google e Google -> local

### Fase 5 - Relatorios de Vendas por Loja e Periodo

**Arquivo:** `src/pages/FiscalReports.tsx` - expandir
- Filtro por loja (select de stores)
- Filtro por periodo (diario, semanal, mensal, anual, customizado)
- Filtro por vendedor
- Dashboard: faturamento bruto, liquido, impostos estimados, ticket medio, qtd vendas
- Graficos: vendas por dia (linha), por forma de pagamento (pizza), por produto (barras)
- Tabela detalhada com paginacao
- Export CSV e PDF

### Fase 6 - Estoque por Loja/Armazem

**Arquivo:** `src/pages/ProductCatalog.tsx` - expandir
- Aba "Estoque por Loja" mostrando quantidade em cada store
- Transferencia entre lojas
- Historico de movimentacao de estoque
- Alerta de estoque minimo por loja

### Fase 7 - Super Admin com Visao Global

**Arquivo:** `src/components/layout/AppSidebar.tsx`
- Novos itens super admin: "Lojas", "Caixas", "Relatorios Globais"

**Paginas super admin existentes:** atualizar para incluir filtro por loja

### Fase 8 - White Label do Super Admin

**Arquivo:** `src/pages/LandingPageEditor.tsx` e `src/pages/Branding.tsx`
- Landing Page Editor: melhorar preview mobile, adicionar secoes de depoimentos, FAQ, rodape customizavel
- Branding: upload de favicon, OG image, meta tags SEO, cores do tema completas (background, foreground, accent, muted)
- Preview em tempo real do tema aplicado

### Fase 9 - Responsividade e Temas

- PDV: mobile usa stack vertical com bottom sheet para pagamento
- Calendario: mobile usa lista vertical em vez de grid 7 colunas
- Dark mode: auditar todas as badges com cores hardcoded, adicionar variantes `dark:`
- Muted foreground: aumentar contraste

---

## Tabelas a criar (migracao)

```text
stores
  id UUID PK DEFAULT gen_random_uuid()
  tenant_id UUID NOT NULL REFERENCES tenants(id)
  name TEXT NOT NULL
  address TEXT
  phone TEXT
  manager_id UUID REFERENCES profiles(id)
  is_active BOOLEAN DEFAULT true
  created_at TIMESTAMPTZ DEFAULT now()

store_users
  id UUID PK DEFAULT gen_random_uuid()
  store_id UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE
  role TEXT DEFAULT 'operator'
  UNIQUE(store_id, user_id)

cash_registers
  id UUID PK DEFAULT gen_random_uuid()
  tenant_id UUID NOT NULL REFERENCES tenants(id)
  store_id UUID NOT NULL REFERENCES stores(id)
  opened_by UUID NOT NULL REFERENCES profiles(id)
  closed_by UUID REFERENCES profiles(id)
  opened_at TIMESTAMPTZ DEFAULT now()
  closed_at TIMESTAMPTZ
  opening_balance NUMERIC DEFAULT 0
  closing_balance NUMERIC
  expected_balance NUMERIC
  difference NUMERIC
  status TEXT DEFAULT 'open' CHECK (status IN ('open','closed','audited'))
  notes TEXT
  created_at TIMESTAMPTZ DEFAULT now()

cash_movements
  id UUID PK DEFAULT gen_random_uuid()
  cash_register_id UUID NOT NULL REFERENCES cash_registers(id) ON DELETE CASCADE
  type TEXT NOT NULL CHECK (type IN ('withdrawal','supplement','adjustment'))
  amount NUMERIC NOT NULL
  reason TEXT
  created_by UUID NOT NULL REFERENCES profiles(id)
  created_at TIMESTAMPTZ DEFAULT now()

store_inventory
  id UUID PK DEFAULT gen_random_uuid()
  store_id UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE
  quantity INTEGER DEFAULT 0
  min_quantity INTEGER DEFAULT 0
  location TEXT
  UNIQUE(store_id, product_id)

ALTER TABLE service_orders ADD COLUMN store_id UUID REFERENCES stores(id);
ALTER TABLE service_orders ADD COLUMN cash_register_id UUID REFERENCES cash_registers(id);
```

## Arquivos a criar/modificar

### Criar
- `supabase/functions/google-calendar-sync/index.ts`

### Modificar
- `src/pages/ServiceOrders.tsx` - fix JSON.stringify + PDV com caixa
- `src/components/serviceOrders/ReceiptPrinter.tsx` - cupom profissional com logo
- `src/pages/AppointmentsCalendar.tsx` - Google Calendar config
- `src/pages/FiscalReports.tsx` - filtros por loja/periodo
- `src/pages/ProductCatalog.tsx` - estoque por loja
- `src/components/layout/AppSidebar.tsx` - novos links
- `src/pages/LandingPageEditor.tsx` - melhorias white label
- `src/pages/Branding.tsx` - melhorias white label
- `src/App.tsx` - novas rotas
- `src/index.css` - dark mode contraste
- `src/i18n/translations/pt-BR.ts` e `en.ts` - chaves novas

## Sequencia de execucao
1. Fase 0 (fix JSON.stringify - resolve save/edit/delete imediato)
2. Fase 1 (migracao DB - stores, cash_registers, etc.)
3. Fase 2 (PDV com caixa profissional)
4. Fase 3 (cupom fiscal/nao fiscal bonito)
5. Fase 4 (Google Calendar)
6. Fase 5 (relatorios por loja)
7. Fase 6 (estoque por loja)
8. Fase 7+8 (super admin + white label)
9. Fase 9 (responsividade + temas)
