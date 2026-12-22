# Segurança do Trabalho

Módulo opcional para clínicas, consultorias e empresas que cuidam da saúde e segurança dos
trabalhadores de seus clientes. É vendido à parte: fica desligado até o super admin marcar
**Segurança do Trabalho** em **Módulos Habilitados** do plano ou liberar para uma empresa.

## Etapa 1 (12.77.0): cadastros

| Tela | Endereço | O que faz |
|---|---|---|
| Painel SST | `/sst` | Números e pendências de cadastro |
| Empresas atendidas | `/sst/empresas` | Lista e cadastro das empresas clientes |
| Ficha da empresa | `/sst/empresas/:id` | Dados, funcionários, setores, cargos, GHE e unidades |
| Funcionários | `/sst/funcionarios` | Todos os trabalhadores, com importação de planilha |
| Profissionais | `/sst/profissionais` | Médicos, engenheiros e técnicos responsáveis |

### Tabelas

`sst_professionals`, `sst_companies`, `sst_units`, `sst_sectors`, `sst_roles`, `sst_ghes` e
`sst_employees` (migração `2026_01_01_000077_create_sst_tables.php`). Todas têm `tenant_id` e passam
pela API de dados com as regras de `app/Data/policies.php`: cadastros abertos a toda a equipe da
empresa; profissionais só o administrador grava.

### Regras no servidor (`app/Services/Sst/SstRules.php`)

- CPF, CNPJ, CAEPF e CNO gravados só com números e conferidos (dígitos verificadores de CPF e CNPJ).
- Unidade, setor, cargo e GHE de um funcionário precisam ser da mesma empresa; empresa, contato e
  profissionais, da mesma conta.
- Cadastro em uso não é excluído (resposta 409); a tela orienta a inativar.
- Empresas, funcionários e profissionais entram no registro de auditoria.

### Integração com o restante do sistema

- `contact_id` na empresa e no funcionário liga o cadastro a um contato do atendimento (usado nas
  próximas etapas para convocações e avisos por WhatsApp).
- Menu, liberação por plano e perfis de acesso usam o mesmo mecanismo dos outros módulos
  (`src/hooks/useFeatureAccess.tsx`, chave `sst`, marcada como opcional).

## Próximas etapas

Riscos e inventário (PGR), PCMSO e exames, ASO, agenda de exames integrada à Agenda, documentos e
laudos, treinamentos, EPI, CAT, eSocial (S-2210, S-2220, S-2240), portal do cliente e relatórios.
