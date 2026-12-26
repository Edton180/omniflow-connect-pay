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

## Etapa 1b (12.86.0): grupo, terceirizadas, histórico e dimensionamento

- **Grupo econômico** (`sst_companies.group_name`) e **terceirizada** (`contractor_company_id`, a empresa
  contratante, da mesma conta e nunca ela mesma). A contratante com terceirizada vinculada não é excluída.
- **Histórico de lotação** (`sst_employee_history`): a cada inclusão do funcionário, ou mudança de
  empresa, unidade, setor, cargo ou GHE, `SstRules::recordHistory` (chamado nos hooks depois de gravar)
  fecha o período aberto na data de hoje e abre outro. O primeiro começa na admissão. A tela só lê;
  setor, cargo, unidade e GHE que aparecem no histórico não são excluídos.
- **Importação pelo XML do eSocial**: o diálogo de importação aceita um ou mais XML de admissão
  (S-2200) ou de início de TSV (S-2300), também em lote; lê nome, CPF, nascimento, sexo, matrícula,
  admissão, cargo, CBO, telefone e e-mail.
- **Dimensionamento do SESMT (NR-4, Anexo II) e da CIPA (NR-5, Quadro I)** em
  `src/lib/sst-dimensioning.ts`, pela empresa toda e por unidade, contando quem não está desligado.
  É uma conta de referência: a tela avisa que a norma conta por estabelecimento.

Migração `2026_01_01_000082_sst_groups_history.php`.

## Etapa 2a (12.92.0): matriz de risco, inventário e plano de ação

- **Matriz de risco** (`sst_risk_matrices`): nomes dos níveis de probabilidade e de severidade (2 a 10
  cada), fórmula (`multiply` ou `sum`) e faixas `[{max, label, color}]` crescentes até a nota máxima.
  Uma matriz padrão por conta (`is_default`); a empresa pode usar outra (`sst_companies.risk_matrix_id`).
  Sem matriz cadastrada vale a embutida, 5 × 5, P × S (`RiskMatrix::builtin`). Só o administrador grava.
- **Inventário de riscos** (`sst_risks`): perigo/agente por setor, GHE e/ou cargo da mesma empresa,
  tipo, fonte, danos, exposição, avaliação qualitativa ou quantitativa (técnica, instrumento, valor,
  limite, unidade), tempo, código da tabela 24 do eSocial, atividade especial, controles, EPC, EPI,
  data e avaliador. `SstRules` calcula `score`, `level` e `level_color` e guarda em `matrix_id` a
  matriz usada; o que a tela mandar nessas colunas é descartado. Editar uma matriz recalcula os riscos
  avaliados nela; trocar a padrão não muda avaliações já feitas.
- **Plano de ação** (`sst_actions`): título, risco, tipo de medida pela hierarquia da NR-1, responsável,
  prazo e situação. Com `task_id`, a ação e a tarefa andam juntas (hooks de `sst_actions` e `tasks`).
- Matriz, risco ou setor/GHE/cargo/profissional em uso não são excluídos.

Migração `2026_01_01_000089_sst_risks.php`. Telas: `/sst/matriz` e as abas Riscos e Plano de ação da
ficha da empresa.

## Etapa 2b (12.95.0): programas PGR, PGRTR e PAE

- **Programas e documentos** (`sst_programs`): tipos `pgr`, `pgrtr`, `pae`, `ausencia` (declaração de
  ausência de risco) e `preliminar` (levantamento preliminar de perigos). Título, seções de texto
  `[{title, body}]`, responsável técnico, vigência e nota de revisão.
- Situações: `draft` (editável e excluível), `issued` (só pode virar `canceled`) e `canceled`
  (travado). Ao emitir, `SstPrograms` exige responsável, põe a vigência a partir de hoje (2 anos no
  PGR e no PGRTR, se vazia) e grava em `snapshot` a empresa, o número de trabalhadores, o
  responsável, a matriz, o inventário e o plano de ação daquele dia. `snapshot`, `issued_at` e
  `issued_by` mandados pela tela são descartados.
- **Renovar**: inserir com `previous_id` cria a versão seguinte como rascunho, copiando tipo, título,
  responsável e seções (só da mesma empresa e conta).
- **PDF**: `printProgram` (src/lib/sst-programs.ts) monta capa com a logo da conta, identificação,
  seções, matriz, inventário, plano, histórico de revisões e assinatura. O rascunho usa os dados atuais
  e sai com a marca RASCUNHO.
- Empresa ou profissional usados em programas não são excluídos.

Migração `2026_01_01_000092_sst_programs.php`. Tela: aba Programas da ficha da empresa.

## Etapa 2c (12.98.0): máquinas e equipamentos (NR-12)

- **Máquinas** (`sst_machines`): nome, tipo, setor da mesma empresa, fabricante, modelo, série, ano,
  capacidade, energia, localização, última inspeção, manual em português e operadores capacitados.
  `status`: `adequate` ou `pending` calculados pelo servidor (há não conformidade aberta?) e
  `blocked` (interditada), que só a tela põe ou tira.
- **Não conformidades** (`sst_machine_findings`): assunto da NR-12 (`SstRules::NR12_TOPICS`),
  descrição, gravidade `low|medium|high`, `open|fixed` com `fixed_at` e `action_id` (ação do plano
  da mesma empresa). Concluir a ação corrige as não conformidades ligadas; reabrir a ação reabre.
- Máquina com não conformidades, ação ligada a não conformidade e setor com máquina não são excluídos.

Migração `2026_01_01_000095_sst_machines.php`. Tela: aba Máquinas da ficha da empresa.

## Etapa 3a (12.103.0): exames, PCMSO e ASO

- **Exames** (`sst_exams`): catálogo da conta (nome, código do eSocial, `clinico|complementar`).
  Só o administrador altera. Tela `/sst/exames` com o catálogo e os exames vencidos ou a vencer em
  30 dias de todas as empresas.
- **Regras do PCMSO** (`sst_exam_rules`): exame por empresa, com cargo e GHE opcionais (vazio vale
  para todos), em que ASO entra (`on_admission`, `on_return`, `on_change`, `on_dismissal`) e
  `periodic_months` (1 a 120).
- **Exames feitos** (`sst_employee_exams`): `next_due` calculado pelo servidor (`SstPcmso::nextDue`)
  pela menor periodicidade das regras que valem para o funcionário.
- **ASO** (`sst_asos`): nasce rascunho; emitir exige médico e resultado e congela em `snapshot`
  empresa, funcionário, riscos a que ele está exposto, exames e médico. ASO emitido e os exames
  ligados a ele não mudam nem são excluídos.

Migração `2026_01_01_000099_sst_pcmso.php`. Telas: Exames, abas PCMSO e ASO da ficha da empresa.

## Etapa 3b (12.104.0): agenda de exames

- **Agendamentos** (`sst_exam_schedules`): funcionário, tipo do ASO, `scheduled_at` (UTC), duração,
  local, `scheduled|done|missed|canceled` e `remind`. Tela `/sst/agenda` em quadro; o botão Agendar
  em Exames abre já com o funcionário.
- `SstSchedule::sync` (depois de gravar): liga o funcionário a um contato pelo telefone (cria se
  preciso), mantém um compromisso em `appointments` (cancelado/concluído conforme a situação) e uma
  mensagem em `scheduled_messages` para a véspera pelo canal de WhatsApp ativo. Sem lembrete, grava
  o motivo em `reminder_note`. Excluir o agendamento tira da Agenda e apaga o lembrete pendente.
- `contact_id`, `appointment_id`, `reminder_id` e `reminder_note` só o servidor grava.

Migração `2026_01_01_000100_sst_exam_schedules.php`.

## Etapa 4a (12.111.0): laudos

- `sst_programs.kind` ganhou `ltcat`, `ltip` (insalubridade e periculosidade), `aep`, `aet`, `ppr` e
  `pca`, com modelos de texto em `src/lib/sst-programs.ts`. O LTCAT e o LTIP têm quadro de conclusão
  por risco no PDF; AEP, AET, PPR e PCA mostram inventário e plano de ação. Sem vigência padrão.
- `sst_risks`: `insalubrity` (`minimo|medio|maximo`), `insalubrity_annex` (NR-15) e `danger_annex` (NR-16).
- `sst_programs.auth_code`: código de autenticidade de 10 caracteres, único, gerado pelo servidor na
  emissão; aparece na lista e no rodapé do PDF.

Migração `2026_01_01_000106_sst_reports.php`. A aba da empresa passou a se chamar Programas e laudos.

## Próximas etapas

PPP, CAT, afastamentos, simulador do FAP, nexo CNAE × CID, documentos e
laudos, treinamentos, EPI, CAT, eSocial (S-2210, S-2220, S-2240), portal do cliente e relatórios.

## Etapa 4b (12.112.0): afastamentos, acidentes, CAT, FAP e PPP

- Tela `/sst/afastamentos` (`src/pages/sst/SstLeaves.tsx`): painel, afastamentos, acidentes e CAT,
  simulador do FAP e relatório CNAE × capítulo da CID. Regras de tela em `src/lib/sst-leaves.ts`.
- `sst_accidents`: dados da CAT (`kind` `tipico|trajeto|doenca`, `cat_type` `inicial|reabertura|obito`,
  `status` `pending|issued`). Ao gravar, `SstLeaves::syncAccident` cria a tarefa "Emitir CAT" com o prazo
  legal (dia útil seguinte; óbito no mesmo dia) e a conclui quando a CAT é emitida.
- `sst_leaves`: afastamentos (`reason`, `cid`, `starts_on`, `ends_on`). `days` é calculado pelo servidor
  quando há retorno. O painel mostra quem passa de 15 dias (INSS) e quem precisa de exame de retorno
  (30 dias ou mais, exceto licença-maternidade).
- FAP: índice composto = (0,50 × gravidade + 0,35 × frequência + 0,15 × custo) × 0,02; abaixo de 1,
  FAP = 0,5 + 0,5 × índice; a partir de 1, FAP = índice (máximo 2,0).
- PPP: `printPpp` monta o documento a partir do histórico de lotação, dos riscos que valem para cada
  período, dos exames, das CATs emitidas e dos responsáveis da empresa.

## Etapa 4c (12.114.0): revisão, laudo externo e vencimentos

- `sst_programs.status` ganhou `review`. Rascunho → revisão pede `reviewer_id` (profissional) e cria a
  tarefa "Revisar ..." (`review_task_id`, com `assigned_to` = usuário do profissional, se houver). Em
  revisão nada muda além de `status` (`issued` aprova e emite; `draft` devolve com `review_note`) e
  `reviewed_at` é gravado. A tarefa é concluída quando a revisão é decidida.
- Laudo externo: `external` + `attachment_url` (PDF obrigatório para emitir). O arquivo vai para o bucket
  privado `sst-docs` (`/files/sst-docs/{empresa}/...`, só quem é da empresa abre).
- Painel SST: documentos emitidos vencidos ou que vencem em 60 dias (sem versão nova emitida) e os em
  revisão; "Afastados hoje" conta pelos `sst_leaves`.
- Assinatura ICP-Brasil nos PDFs fica para a fase 8, junto com o certificado A1 do eSocial.

## Fase 5 (12.116.0): EPI e EPC

- Tabelas `sst_ppe` (catálogo: CA, validade e situação do CA, fabricante, troca em dias, rodízio,
  `product_id` do Estoque), `sst_ppe_deliveries` (entrega com CA da data, próxima troca, assinatura,
  selfie, local, devolução) e `sst_epcs` (manutenção periódica com tarefa). Regras em `SstPpe`.
- Entrega: recusa EPI inativo ou com CA vencido (NR-6); guarda o CA da data; com produto ligado, dá
  baixa no Estoque (`PdvService::moveStock`, tipo `exit`); troca devolve a entrega anterior do mesmo EPI;
  devolução com "voltar ao estoque" faz a entrada; entrega não assinada excluída devolve ao estoque.
- Assinatura: PNG do quadro e selfie no bucket privado `sst-docs`; `signed_at` é a hora do servidor e a
  entrega assinada fica travada (só devolução e observações mudam) e não é excluída.
- CA: `php artisan sst:caepi` (toda segunda, 05:00) lê a base pública de CA (`SST_CAEPI_URL`, .zip ou
  .txt) e atualiza validade, situação e fabricante dos EPIs com aquele número. A tela aceita o mesmo
  arquivo enviado à mão.
- EPC: `next_due_on` = última manutenção + período; tarefa "Manutenção do EPC" em Tarefas. Concluir a
  tarefa (ou "Registrar manutenção") grava a manutenção de hoje e abre a próxima.
- Tela `/sst/epi`: painel de alertas, catálogo (lote, arquivo de CA, etiquetas com QR Code que abrem a
  entrega daquele EPI), entregas em lote, assinatura, devolução, ficha de EPI em PDF e EPC. O Painel SST
  mostra CA vencido, troca atrasada e EPC com manutenção vencida.

## Fase 6a (12.120.0): Treinamentos

- Tabelas `sst_courses` (carga, reciclagem em meses, conteúdo), `sst_course_requirements` (curso × empresa ×
  cargo; sem cargo = todos), `sst_trainings` (turma de curso ou evento, empresa ou turma aberta, vagas, valor,
  custo, `billed`) e `sst_training_participants` (presença, nota, aprovado, assinatura, certificado). Regras em
  `SstTrainings`.
- Inscrição: só da empresa da turma (quando tem), sem repetir e até as vagas; turma cancelada não recebe.
  Assinatura grava `signed_at` do servidor e marca presente; presença marca aprovado, falta reprova.
- Certificado: sai quando a turma está `done` e o participante está presente e aprovado; `valid_until` = fim
  da turma + reciclagem. Perdeu a condição, o certificado é cancelado. Participante com certificado e turma
  com certificado ou já cobrada não são excluídos.
- Turma → compromisso em `appointments`; lembrete em `scheduled_messages` na véspera para cada inscrito
  (mesmo canal e contato do agendamento de exames, `SstSchedule::contactFor`/`whatsappChannel`).
- `billed` = true lança uma conta em `accounts_receivable` por empresa (participantes sem os faltosos ×
  valor), com `metadata.sst_training_id`; não volta atrás.
- Conferência pública: `GET /api/validar/{código}` (sem login, 20/min) devolve o certificado (CPF mascarado)
  ou o programa/laudo emitido pelo `auth_code`; página `/validar/:code`. O PDF dos laudos traz o endereço.
- Tela `/sst/treinamentos`: Painel (pendências por funcionário), Turmas e eventos, Cursos, Financeiro.


## Fase 6b (12.125.0): CIPA, brigada e ordem de serviço

- Tabelas `sst_cipa_terms` (mandato: `planning` → `election` → `active` → `closed`, titulares e suplentes),
  `sst_cipa_candidates` (número, votos e resultado na apuração), `sst_cipa_voters` (link pessoal de 40
  caracteres, `voted_at`), `sst_cipa_ballots` (só mandato e candidato, sem data nem eleitor: voto secreto),
  `sst_cipa_members`, `sst_cipa_meetings`, `sst_brigade_members`, `sst_work_orders` e `sst_work_order_signs`.
  Regras em `SstCipa`.
- Votos e eleitores não são lidos nem gravados pela API genérica (403). Votação só abre com candidatos e
  prazo futuro; volta a planejamento só sem votos. Candidatos só em planejamento e da mesma empresa.
- Abrir a votação cria um eleitor por funcionário ativo e manda o link `/cipa/votar/{link}` pelo WhatsApp.
  `GET/POST /api/cipa/votar/{link}` (sem login, 30/min) mostra a cédula e grava o voto numa transação com
  trava do eleitor.
- Apuração ao passar para `active`: votos por candidato, titulares e depois suplentes, empate pela admissão
  mais antiga; eleitos viram membros. Presidente só da empresa, vice só dos eleitos, funções únicas.
- Reunião → compromisso em `appointments`. Ordem de serviço emitida e ciência assinada ficam travadas.
- Telas `/sst/cipa` (CIPA, Brigada de incêndio, Ordens de serviço) e `/cipa/votar/:token` (pública).

## Fase 6c (12.129.0): inspeções, investigação de acidentes e canal de denúncias

- Tabelas `sst_checklists` (itens em JSON: id, seção, texto) e `sst_inspections` (respostas em JSON com
  `ok`/`nok`/`na`, anotação, fotos e "gerar ação"; contagens e % calculadas no servidor; `client_uid` único
  para a fila sem internet não duplicar). Inspeção concluída fica travada e não é excluída. Regras em
  `SstInspections`.
- Concluir cria, para cada item `nok` com ação, uma tarefa e uma linha em `sst_actions` (`inspection_id`).
- `sst_accidents.investigation` (JSON: equipe, sequência, causas imediatas, porquês, causa raiz, conclusão),
  `investigation_status` e `investigated_at`; concluir exige causa raiz. Ações em `sst_actions.accident_id`.
- Canal de denúncias: `sst_companies.report_key` (32 caracteres, sempre gerado no servidor; vazio desliga).
  `GET/POST /api/denuncia/{link}` e `POST /api/denuncia/acompanhar` (sem login, com limite por minuto).
  `sst_reports` guarda só o relato, o protocolo e o hash da senha; inserção só pelo link, a equipe muda só
  situação e resposta, nada é excluído. `sst_report_events` é o histórico (recebida, aberta, situação,
  resposta, anotação), sem alteração. Leitura de denúncias só para administradores e gerentes.
- Quadro NR-4: soma no navegador dos acidentes (menos trajeto) por setor, dias perdidos pelos afastamentos
  ligados ao acidente; taxas = valor × 1.000.000 ÷ horas trabalhadas.
- Fila sem internet no `localStorage` do aparelho (a tela precisa estar aberta antes de perder o sinal).
- Telas `/sst/inspecoes` e `/denuncia/:key` (pública).

## Fase 7 (12.132.0): avaliação psicossocial (NR-1)

- Tabelas `sst_psy_surveys` (perguntas em JSON: id, fator, texto, invertida, peso; setores; mínimo por setor,
  pelo menos 3; `token` de 32 caracteres gerado ao abrir; resultado calculado em `results`), `sst_psy_responses`
  (só setor, canal, respostas e dia; sem quem respondeu nem a hora; fora da API de dados) e `sst_psy_invites`
  (um convite por funcionário e canal, mensagem em `scheduled_messages`). `sst_risks.psy_survey_id` e
  `sst_actions.psy_survey_id`. Regras em `SstPsychosocial`; só administradores e gerentes.
- Nota por fator de 0 a 100: média ponderada de `(v-1)/4` (ou `(5-v)/4` na invertida). Semáforo: verde < 33,4,
  amarelo < 66,7, vermelho. Setor abaixo do mínimo sai como oculto. Perguntas travam após a primeira resposta.
- `GET/POST /api/psicossocial/{link}` (sem login, 30 por minuto) e `POST /api/functions/sst-psy` com `results`,
  `add` (papel ou planilha), `invite` (whatsapp, email, sms), `analyze` (IA recebe só as notas agregadas) e
  `to_pgr` (risco psicossocial, ação com responsável, prazo de 30 ou 90 dias e aferição, e tarefa; sem duplicar).
- Telas `/sst/psicossocial` e `/psicossocial/:token` (pública).

## Fase 8 (12.135.0): eSocial (SST)

- Tabelas `sst_esocial_config` (por empresa cliente do sistema: ambiente 1 produção ou 2 produção restrita,
  certificado A1 e senha criptografados, titular, documento e validade) e `sst_esocial_events` (evento, origem,
  `event_id` de 36 caracteres, `ind_retif`, `original_id`, recibo, dados completados na tela, XML sem assinatura,
  situação ready, error, sent, accepted, rejected, replaced ou excluded, mensagens e protocolo do lote).
  `sst_companies.esocial_key` (link do contador) e `sst_employees.esocial_category` (sem matrícula).
- `App\Services\Sst\Esocial\EsocialEvents` monta S-2210, S-2220, S-2221, S-2240 e S-3000; `EsocialXml` confere
  com os XSD oficiais em `resources/esocial/v_S_01_03_00` (sem assinatura, com uma cópia em que a assinatura é
  opcional) e assina (RSA-SHA256, C14N, referência ao documento todo); `EsocialClient` envia o lote (grupo 2) e
  consulta o processamento por SOAP 1.1 com o certificado do cliente.
- `POST /api/functions/sst-esocial`: status, environment, certificate, remove_certificate, pending, generate,
  rebuild, retify, exclude, delete, send, check, xml, export, accountant_key e sign_file (assinatura destacada
  CAdES .p7s pelo `openssl cms`). Só administradores e gerentes.
- `GET /api/esocial-contador/{link}` e `/xml/{id}` (sem login, 30 por minuto); tela pública `/contador/esocial/:key`.
- `php artisan sst:esocial-check` a cada 10 minutos consulta os lotes enviados.
- S-2240 volta às pendências quando muda a impressão digital da exposição (setor, cargo, unidade, responsável e
  riscos com código da tabela 24, medição e EPC/EPI).

## Fase 9 (12.138.0): portais

- Tabelas `sst_portal_access` (código do funcionário ou link da empresa; só o SHA-256 fica no banco, código novo
  revoga o antigo), `sst_documents` (GED com `group_id` e `version`, `share_company`, `share_employee`, validade),
  `sst_portal_messages`, `sst_account_links` (convite de 12 caracteres por 7 dias, só o SHA-256) e
  `sst_portal_requests` (sector, role, employee, exam, atestado; pending, approved ou refused com motivo).
  `sst_ppe_deliveries.signed_via` (painel ou portal) e `sst_asos.auth_code`.
- `App\Services\Sst\SstPortal` resolve o acesso, monta as visões do funcionário e da empresa, valida os pedidos
  (CPF, setor e cargo da própria empresa, CID) e, na aprovação, cria setor, cargo, funcionário, agendamento de
  exame ou afastamento com o atestado no GED.
- Público: `GET /api/portal`, `aso/{id}`, `programa/{id}`, `arquivo/{tipo}/{id}`; `POST epi/{id}/assinar`, `pedidos`,
  `mensagens`. A chave vai no cabeçalho `X-Portal-Key`. Limites nomeados `sst-portal` (120 por minuto por IP) e
  `sst-portal-write` (20 por minuto por chave e IP). Arquivos só dentro de `sst-docs/{empresa do sistema}/`.
- `POST /api/functions/sst-portal`: acessos, pedidos, conversas, convites e ligações (gestor da clínica) e as ações
  `client_*` da empresa cliente ligada (gestor da própria conta).
- Telas `/sst/portais`, `/clinica-sst`, `/portal` e `/portal/empresa/:key`.

## Fase 10a (12.139.0): indicadores e assistente de IA

- Tabela `sst_ai_runs` (tipo exams, pcmso, photo, atestado ou summary, título, parâmetros, resposta já conferida,
  provedor, modelo, autor). As imagens não ficam guardadas.
- `App\Services\Sst\SstIndicators`: indicadores (exames pelo mais recente de cada funcionário e exame, certificados
  pelo mais recente de cada curso, absenteísmo = dias de afastamento no período ÷ vidas × dias) e população (faixas
  de idade e sexo, ASO por tipo e resultado, exames alterados, capítulos da CID-10, setores).
- `App\Services\Sst\SstAi`: toda resposta é lida como JSON e conferida (exame só do catálogo, tipo de risco
  válido, probabilidade e severidade dentro da matriz, CID e datas no formato). Aplicar grava pelo `Store` com as
  regras de sempre (`sst_exam_rules`, `sst_risks`).
- `AiProviders::vision()` manda texto e imagem (JPG, PNG, WEBP ou PDF, até 6 MB) à OpenAI, Anthropic ou Google da
  cadeia de reserva da empresa e registra o uso em `ai_usage_logs`.
- `POST /api/functions/sst-ai`: indicators, population, exams, apply_exams, pcmso, photo, add_risks, atestado
  (imagem ou `request_id` do pedido do portal), summary e history. Equipe da empresa.
- Tela `/sst/indicadores`.

## Fase 10b (12.139.0): faturamento, propostas e centros de custo

- Tabelas `finance_cost_centers`, `sst_contracts`, `sst_contract_prices`, `sst_billings` (uma por contrato e
  mês, rascunho ou lançada) e `sst_quotes`; coluna `cost_center_id` em `accounts_payable`,
  `accounts_receivable`, `finance_transactions` e `finance_recurring`.
- `App\Services\Sst\SstBilling`: vidas do mês = funcionários admitidos até o fim do mês e não desligados antes do
  começo, com o mínimo do contrato; exames feitos no mês com preço na tabela; programas e laudos emitidos no mês;
  turmas concluídas e ainda não cobradas, por participante da empresa. Lançar cria a conta a receber com a
  categoria e o centro de custo do contrato e marca as turmas como cobradas.
- `App\Services\Sst\SstQuotes`: o link é um segredo de 40 letras guardado só como SHA-256; um link novo desativa o
  anterior. Aceite e recusa travam a linha (`lockForUpdate`), exigem nome e guardam IP e hora; a proposta vencida
  responde 410. O aceite cria a empresa (pelo `Store`, com as regras de sempre) e o contrato com os preços.
- `POST /api/functions/sst-billing` (só administradores e gerentes): contracts, contract_save, contract_delete,
  billings, generate, billing_save, bill, billing_cancel, quotes, quote_save, quote_send e quote_delete.
- Rotas públicas `GET /api/proposta-sst/{link}`, `POST .../aceitar` e `POST .../recusar`, com limite por IP.
- `finance`: ações cost_centers, cost_center_save, cost_center_delete e receivable_cost_center; `dre` aceita
  `cost_center_id` (sem vendas do PDV nem custo dos produtos, que não têm centro de custo).
- Telas `/sst/faturamento` e `/proposta-sst/:link`.

## Fase 10c (12.139.0): integração com ERP e folha, pasta de importação e espaço por plano

- Tabela `sst_imports` (empresa, origem upload ou api, arquivo, formato, situação, contagens, erros por linha,
  cópia do arquivo em `sst-docs/{empresa}/importacao`, autor ou token).
- `App\Services\Sst\SstEmployeeImport`: lê CSV (Windows-1252 ou UTF-8, `;` ou `,`), XLSX (primeira aba, sem
  biblioteca externa), XML S-2200/S-2300 e JSON; até 10 MB e 5.000 linhas. Grava pelo `Store`, então valem as
  regras do cadastro e o histórico de lotação.
- `App\Services\Sst\SstPlan`: módulo ligado (plano ou liberação da empresa, a mesma regra da tela) e espaço de
  documentos (`plans.features.sst_storage_mb`; vazio = sem limite). O uso é somado da pasta `sst-docs/{empresa}` e
  guardado por 10 minutos; o envio pelo `StorageController` e os arquivos dos portais conferem o limite (413).
- `App\Http\Controllers\ApiV1\SstApiController` em `/api/v1/sst`: `GET empresas`, `GET funcionarios`,
  `POST funcionarios` (lista em `funcionarios` ou arquivo em `arquivo`), `GET asos`, `GET exames` e
  `GET afastamentos` (`desde`, até 2 anos), paginados com `pagina` e `por_pagina` (até 500).
- `POST /api/functions/sst-integration` (só administradores e gerentes): overview e import.
- Tela `/sst/integracao`; campo do espaço em Planos.

## Fase 11 (12.140.0): treinamentos pelas normas em vigor

- `sst_trainings.modality`: `presencial` (padrão), `semipresencial` ou `ead` (migração `000140`).
- NR-35 (Portaria MTE nº 1.259/2026): a partir de 16/07/2026, turma de NR-35 só presencial (422 no servidor e
  aviso na tela). Certificados de NR-35 válidos de turmas não presenciais aparecem no painel para regularização até
  16/07/2027, menos para quem já tem certificado presencial.
- NR-10 (Portaria MTE nº 737/2026, vigência 01/06/2027): turma de NR-10 só a distância é recusada a partir de
  01/06/2027 (a parte prática é presencial). Cursos-padrão com as cargas do novo texto.
- A regra vale na gravação e na alteração da modalidade, do curso ou da data de início.

