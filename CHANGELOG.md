# Changelog

O formato é baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.0.0/).

## [12.177.2] - 2027-01-02

### Segurança
- **Atualização do sistema pede a sua senha:** atualizar o sistema, a Evolution Go ou a API WhatsApp BOB e trocar o token do
  GitHub agora exigem a senha de quem está logado. Cinco senhas erradas travam por 10 minutos.
- **Pacote sem conferência é recusado:** se o SHA-256 do pacote não puder ser lido no GitHub, nada é instalado.

## [12.177.1] - 2027-01-02

### Segurança
- **Bibliotecas atualizadas:** PHP, JavaScript e o motor de WhatsApp (Go 1.27.5) nas versões mais novas compatíveis, sem
  falhas de segurança conhecidas.

### Corrigido
- Testes da reforma tributária não dependem mais da data do computador.

## [12.177.0] - 2026-12-27

### Adicionado
- **Plano Revendedor parceiro, sob consulta:** o sistema já traz o plano para quem quer revender. No site aparece com
  "Sob consulta" e o botão de contato, e não entra no Criar conta. A empresa colocada nele (em Empresas ou ao cadastrar)
  vira revendedora sozinha e aparece em Revenda. Qualquer plano pode virar de revenda pela chave nova ao editar, e a
  lista de planos mostra o selo "Revenda".

## [12.176.0] - 2026-12-27

### Adicionado
- **Plano Personalizado, sob consulta:** o sistema já traz o plano Personalizado. No site ele mostra "Sob consulta" e o
  botão "Fale com a gente" (link de contato do plano ou o Contato do rodapé) e não aparece no Criar conta. Qualquer
  plano pode virar sob consulta pela chave nova ao editar. Os textos do preço e do botão são editáveis no Editor do site.

### Corrigido
- **Janela de editar plano:** cabia só em parte na tela; agora rola. O campo de preço mostrava "(R$)" duas vezes.

## [12.175.0] - 2026-12-27

### Adicionado
- **Planos de assinatura prontos:** o sistema já vem com 8 planos reais, mensais e anuais (anual com 20% de desconto):
  Start (R$ 147/mês), Profissional (R$ 297/mês), Empresarial (R$ 547/mês) e Completo + Segurança do Trabalho
  (R$ 897/mês), com usuários, atendimentos, conexões e módulos de cada faixa. Aparecem no site e no Criar conta, e o
  super admin edita ou exclui em Pagamentos › Planos. Plano excluído não volta na atualização.
- **Plano ativo/inativo:** chave no plano para tirá-lo do site e do cadastro sem afetar quem já assina.

### Alterado
- **Sem planos de demonstração:** as empresas de demonstração usam os planos reais; os antigos planos de exemplo
  são apagados na atualização e quem estava neles passa para o plano completo.
- **Lista de planos:** mostra só os planos do sistema, do mais barato ao mais caro, com período (anual com o valor por
  mês), usuários, atendimentos, conexões e os módulos pelo nome.

### Corrigido
- **Excluir plano em uso:** em vez de um erro genérico, o sistema explica quantas empresas usam o plano e o que fazer.

## [12.174.0] - 2026-12-27

### Adicionado
- **Ficha do revendedor (super admin):** em Revenda, o nome de cada revendedor abre a ficha com clientes ativos,
  faturamento mensal dos clientes, faturas vencidas e os seus ganhos dos últimos 12 meses (gráfico mês a mês), e as abas
  Resumo, Clientes, Ganhos, Carteira, Histórico e Anotações internas (o revendedor não vê).
- **Regras por revendedor:** além de limite e taxa, o super admin escolhe como ele recebe, quantos dias a carteira
  pode ficar zerada antes de suspender os clientes e a partir de qual saldo avisar. Também libera os módulos
  opcionais (Segurança do Trabalho) que o revendedor pode colocar nos planos dele; retirar a liberação tira o módulo
  dos planos.
- **Suspender e reativar a revenda:** o revendedor passa a só consultar o painel; dá para suspender os clientes dele
  junto, e ao reativar cada cliente volta à situação que tinha.
- **Mover e vincular clientes:** passe um cliente para outro revendedor ou para a plataforma, ou traga uma empresa sem
  revendedor. O plano antigo sai, as faturas em aberto do revendedor anterior são canceladas e o limite do destino vale.
- **Lista da Revenda:** busca, filtros (revenda suspensa, saldo baixo, limite cheio, faturas vencidas), faturamento
  mensal e faturas vencidas por revendedor, e cadastro de empresa nova já como parceira.
- **Planos do revendedor com módulo opcional:** quando liberado, o plano ganha a chave "Incluir o módulo".
- **Ganhos mês a mês e alertas na Revenda:** gráfico dos seus ganhos nos últimos 12 meses e o quadro "Precisa de atenção"
  (carteira zerada com os dias até suspender os clientes, saldo baixo, limite de clientes cheio ou quase, faturas
  vencidas e revendas suspensas).
- **Exportar planilha da Revenda:** revendedores com todos os números e uma aba com os seus ganhos com cada um, mês a mês.

## [12.173.0] - 2026-12-27

### Adicionado
- **Sala de atendimento da clínica (Segurança do Trabalho › Sala de atendimento):** fila do dia com senha para cada
  chegada (dos agendados de hoje com **Chegou** ou pela **Chegada sem agendamento**), chamada por sala, **Atender**,
  **Faltou** e **Voltar à fila**, e quatro números do dia (aguardando, em atendimento, concluídos e espera média).
  Concluir o atendimento marca o agendamento como realizado na Agenda de exames; a falta marca como faltou.
- **Painel de chamada para a TV (`/sst/painel-chamada`):** senha em destaque, primeiro nome com a inicial do
  sobrenome, sala, últimas chamadas e aviso sonoro a cada nova chamada.
- **Consulta com ficha clínica, sinais vitais e exames do dia:** anamnese e exame físico pela ficha escolhida, médico
  examinador (já vem o profissional ligado ao login), pressão, frequência, saturação, temperatura, peso e altura com
  IMC calculado, e os exames que o PCMSO pede para o cargo, o GHE e o tipo de exame.
- **Audiometria, acuidade visual e espirometria digitais:** limiares de 250 a 8000 Hz por orelha com o audiograma na
  hora (acima de 25 dB o resultado vira Alterado sozinho, também no servidor), tabela de Snellen por olho com e sem
  correção e visão de cores, e CVF/VEF1 com a relação calculada.
- **Guia de encaminhamento impressa** com os dados da empresa, do funcionário e os exames a fazer.
- **Prontuário eletrônico do funcionário:** linha do tempo com atendimentos, exames, ASO, afastamentos e acidentes,
  e o audiograma de referência ao lado do mais recente. Também no botão Prontuário da lista de funcionários.
- **Fichas clínicas editáveis:** ficha padrão de anamnese pronta e editor com seções e perguntas de texto, sim ou
  não, número e lista de opções.
- **Vacinação dos funcionários (Segurança do Trabalho › Vacinas):** catálogo com as vacinas mais pedidas já
  prontas, esquema de doses e reforço, registro de cada dose com lote e local, próxima dose calculada sozinha, lista
  de atrasadas e a vencer e as vacinas na linha do tempo do prontuário.
- **Convocação de exames em massa:** em Exames, marque os vencidos ou a vencer e use **Convocar selecionados** para
  agendar todos de uma vez (data, primeiro horário e intervalo); quem já está agendado aparece marcado.
- **Relatório analítico anual do PCMSO** (NR-7): exames feitos por tipo e resultado, alterados por setor e cargo,
  com assinatura do médico coordenador, no botão **Relatório analítico** da aba PCMSO.
- **Mapa de riscos** impresso por setor, com os círculos coloridos por grupo de risco e tamanho pela gravidade, e
  **Cronograma do plano de ação** mês a mês, nas abas Riscos e Plano de ação.
- **Credenciados (Segurança do Trabalho › Credenciados):** clínicas e laboratórios parceiros com tabela de preço por
  exame; na consulta, cada exame mostra **Feito por** e o custo vem da tabela. Em **Repasses**, o total do mês por
  credenciado vira uma conta em Contas a pagar, e os exames pagos não mudam mais de credenciado nem de valor.
- **NFS-e do faturamento:** depois de lançar o faturamento do mês, **Emitir NFS-e** manda a nota pela configuração
  fiscal da empresa, com a empresa atendida como tomadora; o cartão mostra o número e o link da nota, ou o motivo da
  recusa com **Tentar a NFS-e de novo** (sem duplicar).
- **IA lê o laudo do exame:** na consulta, **Ler laudo** em cada exame recebe a foto ou o PDF do laudo e preenche
  resultado, medidas (audiometria, acuidade, espirometria) e observações. Só aparece com a IA do SST ligada.

### Alterado
- **Painel da Segurança do Trabalho:** **Hoje na clínica** (agendados, fila, em atendimento e atendidos), **Saúde da
  carteira** com a porcentagem de exames em dia, vencidos, a vencer em 30 dias e vacinas atrasadas, e **Acesso
  rápido** a cada área.
- Tutoriais novos e atualizados com vídeo (Sala de atendimento, Vacinação, Credenciados, Agenda de exames,
  Faturamento, PCMSO e Riscos); dados de demonstração com fila do dia, audiogramas, vacinas, credenciados e repasse
  (as empresas de demonstração são recriadas na próxima atualização).

### Corrigido
- Demonstração: as regras do PCMSO da metalúrgica não guardavam os exames de retorno, mudança e demissional.

## [12.172.0] - 2026-12-27

### Alterado
- **Voltar ao super admin:** o aviso grande no rodapé virou um selo pequeno no cabeçalho, ao lado dos botões
  (nome da conta + botão "Voltar"), sem cobrir nenhum botão da tela. No celular aparecem só os ícones. Nas telas
  sem cabeçalho (pagamento pendente, assistente inicial) o mesmo selo fica pequeno no canto de cima.

## [12.171.0] - 2026-12-27

### Alterado
- **IA da Segurança do Trabalho dentro de cada tela, sem tela própria:** a aba "Assistente de IA" saiu e a tela volta a
  se chamar **Indicadores**. **Sugerir exames do cargo** e **Rascunho do PCMSO** ficam na aba PCMSO da empresa atendida,
  **Riscos pela foto** na aba Riscos, **Preencher pelo atestado** no Novo afastamento e **Resumo para a diretoria** em
  Indicadores. O **Histórico da IA** virou um botão no alto dos Indicadores.

### Adicionado
- **De onde vem a IA:** cada janela de IA do SST mostra qual IA da empresa vai responder (a mesma de Chatbot ›
  Provedores de IA, sem chave separada). Quando a empresa ainda não tem uma, o botão **Configurar IA** abre direto os
  provedores (o link `/chatbot-settings?tab=ai-providers` agora abre a aba certa).
- **Ligar e desligar a IA do SST:** o super admin desliga no sistema todo (Configurações › Geral › IA da Segurança do
  Trabalho), numa empresa (Empresas › Funcionalidades) ou num plano (Planos › Módulos). Desligada, os botões somem e o
  servidor recusa os pedidos. Vem ligada: cada empresa usa a própria chave de IA.

## [12.170.0] - 2026-12-27

### Corrigido
- **PDV nas empresas de demonstração:** só a Bella Moda tinha loja e caixa; as outras sete abriam o PDV sem loja
  para vender. Agora cada uma tem loja (Loja do Centro e Padaria com matriz e filial), caixa aberto, vendas do dia e
  dos últimos dias e permissões do PDV para o atendente (desconto até 5%) e o supervisor.
- **Menu da equipe:** o atendente e o supervisor não viam PDV (caixa) e OS, CRM e Produtos, mesmo podendo usá-los.
  Agora aparecem para toda a equipe (o perfil de acesso e o plano continuam podendo esconder). Financeiro e
  Avaliações aparecem também para gerente e supervisor.

### Adicionado
- **Planos de exemplo na demonstração:** o super admin já encontra quatro planos (Essencial, Profissional, Completo +
  Segurança do Trabalho e Anual Profissional) para editar ou excluir, e cada revenda tem os seus planos para os
  clientes (Loja Start e Loja Plus, Conecta Básico e Conecta Pro). Todas as empresas de demonstração ficam num plano
  com todos os módulos. Desligar a chave apaga também esses planos.

## [12.169.0] - 2026-12-27

### Adicionado
- **Equipe da plataforma:** o super admin cadastra as pessoas da Empresa Master (atendentes, supervisores, gerentes)
  em Usuários, como em qualquer empresa, e em Configurações da empresa › Usuários › **Equipe da plataforma** (vale sempre
  para a Empresa Master, qualquer que seja a empresa aberta no topo) marca o
  que cada uma também pode fazer na plataforma: **Empresas e usuários** (criar e editar empresas, plano, validade,
  limites e os usuários delas), **Revenda** (parceiras, clientes e ganhos), **Suporte às empresas** (atender e ver as
  conversas, canais, CRM, produtos e ordens de serviço de todas as empresas e entrar como um usuário delas, sem aviso de
  que alguém assumiu), **Cobrança da plataforma** (receita, faturas, comprovantes e baixa de pagamentos) e **Aparência
  e site** (editor do site e temas). Cada pessoa vê no menu só as telas liberadas.
- O dono continua sendo o super admin: só ele libera ou tira essas áreas, cria outro super admin e mexe na conta dele.
  Servidor, backup, atualização, domínios, configurações do sistema e gateways de pagamento ficam só com ele. A equipe
  do suporte não entra na conta de quem é da Empresa Master, e ninguém da equipe apaga empresas.

## [12.168.0] - 2026-12-27

### Corrigido
- **Revenda › Abrir painel › Entrar não entrava no cliente:** o super admin voltava para o próprio Painel Super Admin.
  Agora **Entrar** abre a empresa do cliente como o administrador dela, com a faixa **Voltar ao super admin**.
- **Parceiro também não entrava no cliente:** a escolha do cliente era apagada durante a própria recarga da página. Agora
  **Entrar** abre a empresa-cliente e **Voltar para minha empresa** retorna.
- **Botão Entrar e selo Ativo ilegíveis** em alguns temas (fundo branco sem texto): cores fixas e legíveis.

## [12.167.0] - 2026-12-27

### Corrigido
- **Espiar atendimento:** ao espiar uma conversa que aguarda na fila, aparece um aviso "Você está espiando" com o botão
  Aceitar dentro da própria conversa (antes só dava para aceitar voltando à lista, o que no celular exigia sair da
  conversa). Espiar continua sem assumir o atendimento e sem marcar a mensagem do cliente como lida no WhatsApp.
- **Responder enquanto espia:** quem responde uma conversa aguardando passa a ser o responsável e ela sai de
  "Pendente" para "Aberto", igual ao botão Aceitar (antes ficava dele, mas ainda como pendente). Nota interna não aceita.

## [12.166.0] - 2026-12-27

### Adicionado
- **Toda a equipe de Segurança do Trabalho com login:** nas empresas de demonstração, cada profissional ativo (médica
  coordenadora, médico examinador, engenheiro, técnica de segurança, enfermeira e fonoaudióloga) aparece em Usuários com
  acesso próprio e ligado ao cadastro de profissionais. Nas outras empresas o e-mail leva o nome dela (medica.pet@,
  engenheiro.academia@...).
- **Equipe completa nas empresas menores:** supervisor e um segundo atendente em cada uma, com conversas distribuídas
  entre todos.
- **Mais revenda para testar:** a Loja do Centro também revendeu a Padaria Pão Quente, e a Agência Conecta Digital é
  uma segunda revendedora, com a Academia Movimento e o Auto Center Silva como clientes. As revendas têm extrato da
  carteira e os clientes têm mensalidades paga, a vencer e vencida. Todas com dados em todos os módulos e Segurança do
  Trabalho preenchida. A demonstração ligada é recriada sozinha na atualização.

## [12.165.0] - 2026-12-27

### Corrigido
- **Empresas de demonstração sem dados:** só a Bella Moda Atacado recebia a demonstração completa; Loja do Centro, Pet
  Feliz e Clínica Sorriso ficavam quase vazias e sem a Segurança do Trabalho. Agora as quatro têm conversas, contatos,
  filas, canal, CRM, produtos, agenda, tarefas, contas a receber e a pagar, financeiro e a Segurança do Trabalho liberada
  e preenchida (empresas atendidas, funcionários, médicos, ASO, EPI, treinamentos, CIPA, eSocial...).
- **Demonstração antiga depois de atualizar:** quem já estava com a demonstração ligada não recebia os dados novos. A
  atualização agora recria as empresas de demonstração quando os dados de exemplo mudam (só elas, são fictícias).
- **Faixa "Voltar ao super admin" ilegível** em alguns temas: cores fixas (roxo escuro com texto branco).

## [12.164.0] - 2026-12-27

### Corrigido
- **Atualizar a Evolution Go (pelo seu projeto e pelo oficial) parava em "go mod download":** a instalação que ainda
  tinha a receita antiga compilava com Go 1.25, e a Evolution Go 0.7.3 e o código oficial pedem Go 1.26. Agora a
  atualização baixa a receita de compilação (Dockerfile) do seu repositório antes de compilar, como já fazia com a
  versão; o download das dependências tenta de novo, cai para o GitHub se o proxy do Go falhar e limpa o cache
  corrompido; duas compilações ao mesmo tempo não disputam mais o cache. A mensagem de erro do painel mostra o
  motivo real (a linha "go: ...") em vez de só o resumo do Docker.
- **Super Admin › Atualização › Evolution Go:** selos e botão "Atualizar pelo meu projeto" ficavam brancos sem texto
  com cor de marca clara; agora têm cor própria (verde = em dia, âmbar = há novidade) e o botão segue o do oficial.

## [12.163.0] - 2026-12-27

### Adicionado
- **Mais pessoas nas empresas de demonstração (mesma chave de Configurações › Geral):** médico examinador,
  enfermeira e fonoaudióloga na Segurança do Trabalho (e um médico inativo); a médica coordenadora
  (medica@demo.omniflow) e a técnica de segurança (tecnico@demo.omniflow) entram com login próprio; 8 funcionários a
  mais nas empresas atendidas (recém-admitidos com ASO admissional pendente e desligados); atendentes na Loja do Centro
  (vendas.centro@) e na Pet Feliz (atendente.pet@); dono e recepção na Clínica Sorriso (clinica@, recepcao@); contatos
  nas três empresas. O quadro de Empresas de demonstração lista todos os acessos (senha demo12345). Desligar a chave
  apaga todos eles junto com as empresas.
- **Segurança do Trabalho › Profissionais › Acesso ao sistema:** liga o profissional a uma pessoa da equipe; as
  revisões de programas e laudos dele viram tarefa para essa pessoa. Só aceita alguém da própria empresa.
- Teste de ponta a ponta do módulo Segurança do Trabalho: abre as 19 telas e as fichas das empresas atendidas, passa
  por todas as abas e confere que cada botão de cadastro abre a janela, sem erro nem recusa da API.

### Corrigido
- Ficha da empresa atendida › Unidades: botão e janela diziam "Novo unidade"; agora "Nova unidade".

## [12.162.0] - 2026-12-27

### Adicionado
- **Super admin › Entrar como:** o dono do sistema entra na conta de qualquer usuário (agente, supervisor,
  administrador, revenda) de qualquer empresa e vê exatamente as telas, o menu, as permissões e o perfil dele.
  Em Usuários: menu ⋯ › "Entrar como este usuário". Em Empresas: menu ⋯ › "Entrar na empresa" (entra com o
  administrador mais antigo) e o botão de entrada em "Usuários e funcionalidades".
- Aviso roxo em todas as telas enquanto usa a conta de outra pessoa, com "Voltar ao super admin" (volta sem senha).
- No Perfil da conta assumida, trocar senha ou e-mail é confirmado com a senha do super admin. A verificação em duas
  etapas da pessoa não é pedida. A conta assumida não fica "lembrada" no navegador.
- Só o super admin pode entrar; não entra em outro super admin nem em usuário desativado. Entrada e volta ficam na
  auditoria do super admin ("Super admin entrou como o usuário"), sem aviso para a empresa.
- Tutorial "Entrar como um usuário ou empresa" (texto, imagens e vídeo) na Central de Suporte.

## [12.161.0] - 2026-12-27

### Adicionado
- **Empresas de demonstração na instalação:** a instalação nova já vem com empresas fictícias completas para
  testar tudo: Bella Moda Atacado (atendimento com conversas, filas, canais, chamadas, CRM com funil e negócios
  ganhos/perdidos, PDV com vendas, caixa e notas, estoque, financeiro com contas e DRE, disparos em massa, modelos e
  Flows do WhatsApp, IA e Segurança do Trabalho com empresas atendidas, funcionários, ASOs, EPIs, treinamentos, CIPA,
  acidentes e eSocial), Loja do Centro (revenda), Pet Feliz (cliente da revenda) e Clínica Sorriso (em teste).
  Acessos: dono@, gerente@, atendente@, parceiro@ e petfeliz@demo.omniflow, senha demo12345.
- **Configurações › Geral › Empresas de demonstração (super admin):** chave para desativar; ao desligar, as empresas
  fictícias, os usuários de demonstração e tudo o que foi feito nelas são apagados, sem tocar na empresa do super
  admin nem nas empresas dos clientes. Ligar de novo recria a demonstração do zero.
- Só instalação nova ganha a demonstração (uma única vez): quem atualiza um sistema já em uso não recebe empresas
  fictícias e pode ligar em Configurações. `OMNIFLOW_DEMO_COMPANIES=0` instala sem elas. Migração `000149`
  (`tenants.is_demo`).

## [12.160.0] - 2026-12-27

### Corrigido
- **Pessoa em mais de uma empresa:** o acesso aos dados vale só para a empresa ativa (a escolhida em Trocar de empresa). Antes, quem trabalhava em duas empresas conseguia ler e mudar dados das duas ao mesmo tempo, e o papel de uma (ex.: administrador) valia na outra. O administrador do sistema continua vendo todas.
- **Instalação da Evolution Go:** a versão oficial mais nova pede Go 1.26; a compilação passou a usar Go 1.26 e a baixar sozinha o Go que uma versão futura pedir.

## [12.159.0] - 2026-12-27

- **Site com todas as funções do sistema:** nova seção **Tudo o que o sistema faz** com 16 módulos (atendimento
  multicanal, WhatsApp, chamadas, agentes de IA, chatbot e fluxos, campanhas, CRM, PDV e nota fiscal, restaurante,
  cobranças, Segurança do Trabalho, relatórios, integrações, marca branca e revenda, segurança e LGPD, acesso de
  qualquer lugar) e **Perguntas frequentes**, com atalhos **Funções** e **Dúvidas** no topo. As duas também vão para
  o Google (lista de funções e resultado com perguntas).
- **Site 100% editável** no Editor da Landing Page, com prévia: aba **Funções** (adicionar, editar, ordenar, remover
  e restaurar o padrão), aba **Perguntas**, aba **Textos** (todos os textos fixos: menu, selos, títulos das seções,
  garantias, rodapé; vazio = texto padrão traduzido) e aba **Seções** (mostrar ou esconder cada parte do site).
  Lista igual à padrão fica salva vazia, para o site acompanhar as funções novas do sistema. Migração `000150`.

### Alterado
- **Começar agora** e o botão da chamada final abrem o cadastro (ou Entrar, se o cadastro estiver fechado).
- O editor deixou de ter dois formulários iguais (com e sem prévia): agora é um só.

## [12.158.0] - 2026-12-27

- **Limites de cada empresa:** em Empresas › Editar, o quadro **Limites desta empresa** define usuários, atendimentos
  por mês e canais só para ela (vazio = ilimitado). Escolher um plano preenche os limites dele; o limite da empresa
  vale antes do limite do plano. Migração `000151` (coluna `max_connections`).
- **Ganhos da revenda:** a tela Revenda mostra quanto o dono do sistema ganhou com cada parceira no mês e no total,
  somando a taxa debitada da carteira e a parte da plataforma na divisão automática do pagamento.

### Corrigido
- Salvar uma empresa sem limite trocava o vazio por 5 usuários e 100 atendimentos.
- Renovar a assinatura no mesmo plano apagava os limites individuais da empresa; agora só um plano novo troca os
  limites.

## [12.157.0] - 2026-12-27

### Adicionado
- **Site (página inicial):** barra no topo com a logo, Recursos, Planos, idioma, **Entrar** e **Criar conta** (ou
  **Ir para o painel** para quem está logado); seção **Planos** com os planos ativos e o botão que abre o cadastro
  com o plano escolhido.
- **Modo suporte do super admin:** na conversa de outra empresa ele responde sem assumir a conversa, sem a saudação
  de quem assumiu e sem assinatura, e o aviso "Modo suporte" aparece ao lado da caixa de mensagem.

### Corrigido
- **Ver Site** do editor da landing page abria o painel em vez do site para quem estava logado.
- Rodapé do site: links sem endereço apareciam apagados e sem funcionar; agora só aparecem os preenchidos, e
  **Status do Sistema** leva para /status. Texto de exemplo da imagem principal trocado e ano do rodapé atualizado.
- O botão de chat do site levava o visitante a uma tela que pede login; agora leva para Entrar.

### Alterado
- **Empresa do dono do sistema (Empresa Master):** sem limite de usuários, atendimentos, canais e espaço de
  Segurança do Trabalho e sem vencimento, mesmo com plano. A lista de Empresas mostra **Ilimitado**. Migração `000148`.

## [12.156.0] - 2026-12-27

### Corrigido
- **Rolagem que descia para uma área vazia:** em telas longas (ex.: Configurações da empresa) a barra de rolagem
  do navegador deixava descer além do fim do sistema, mostrando uma faixa vazia embaixo e cortando o menu em cima.
  Os campos invisíveis dos botões liga/desliga e das listas de escolha esticavam a página; agora ficam presos dentro
  da área do sistema e só o conteúdo da tela rola.
- **Quem trabalha em mais de uma empresa via dados da empresa errada:** CRM, Atendimentos, Avaliações e outras telas
  pegavam a empresa do primeiro papel cadastrado, não a empresa ativa escolhida em Trocar de empresa. Agora usam
  sempre a empresa ativa.

## [12.155.0] - 2026-12-27

### Corrigido
- **Testes de ponta a ponta:** a atendente da demonstração voltou a ter uma empresa só. O vínculo com a Loja do Centro
  (usado no tutorial Meu perfil para mostrar Trocar de empresa) passou a ser criado pelo próprio roteiro do tutorial.

## [12.154.0] - 2026-12-27

### Adicionado
- **Tutoriais novos (texto e vídeo):** Anúncios e origem dos clientes (relatório por campanha e anúncio, contas do
  Meta Ads e do Google Ads, selo de origem na conversa, nos contatos e no card do CRM), Webhooks de saída (para o
  administrador da empresa, com eventos e filtro por canal e fila) e Sugestões, status e páginas públicas (super admin).
- **Banco de demonstração:** contas de anúncio com 14 dias de investimento, origem nas conversas, contatos e cards
  (com vendas ganhas), um ano de avaliações com comentários e sugestões das empresas.

### Alterado
- **Tutoriais regravados:** Configurar a pesquisa de satisfação (quando enviar, estilos da nota com prévia, comentário,
  pesquisas por canal e equipe), Avaliações e ranking (Relatório de CSAT), Relatórios de atendimento (Desempenho,
  WhatsApp oficial e Anúncios), API e tokens (IPs autorizados, login integrado, ações e menus personalizados) e Meu
  perfil (Sugerir melhoria e Trocar de empresa). Vídeos atualizados no Drive.

## [12.153.0] - 2026-12-27

### Corrigido
- **Botões e faixas que "sumiam" com a cor da marca em rosa, magenta, laranja ou azul claro.** O texto ficava branco
  sobre uma cor média (contraste de cerca de 3:1) e, em telas de notebook vistas de lado, o botão parecia em branco
  (Finalizar, Cadastrar cliente, Adicionar, Favoritos). Agora o texto só fica branco quando tem contraste bom; nas
  outras cores ele fica escuro. O roxo padrão continua com texto branco.
- **PDV em telas baixas (notebook 1366x768):** a parte de baixo da venda (total, devolução, recibo, nota fiscal) ganha
  rolagem própria em vez de ficar cortada.
- **Produtos:** o título não quebra mais em três linhas, os botões do topo descem para a linha de baixo quando falta
  espaço, todas as abas aparecem (antes "Estoque por Loja" ficava cortada) e o preço sai como R$ 99,90.

## [12.152.0] - 2026-12-26

### Adicionado
- **Trocar de empresa:** quem trabalha em mais de uma empresa escolhe a empresa ativa no menu da conta. Cadastrar
  em Usuários um e-mail que já tem conta adiciona a pessoa à empresa (com a senha que ela já usa) em vez de dar erro;
  a lista de usuários mostra essa pessoa, e os papéis valem só na empresa ativa.
- **Sugerir melhoria:** botão no menu da conta para mandar ideia, problema ou elogio (com a tela em que a pessoa
  está); a pessoa acompanha a situação e a resposta em Minhas sugestões. O administrador do sistema lê, responde e
  muda a situação em Sistema › Sugestões e status.
- **Página pública de status (/status):** situação de cada módulo (painel, canais de WhatsApp, disparos, IA,
  pagamentos, API) com conferência automática do banco, das rotinas agendadas e da fila de envios, avisos publicados
  pelo administrador do sistema e histórico de 30 dias. API em `GET /api/status`.
- **Gerador de link do WhatsApp grátis (/gerador-de-link-whatsapp):** link wa.me com mensagem pronta e QR Code para
  baixar, aberto a qualquer pessoa, no sitemap e com perguntas frequentes para o Google. Migração `000147`.
- **Tokens da API com IPs autorizados:** cada token aceita uma lista de IPs ou faixas (CIDR); de outro endereço a
  API responde 403. **Ajustar** muda os IPs de um token que já existe.
- **Login integrado:** token com a opção ligada chama `POST /api/v1/login-link` e recebe um link de uso único,
  válido por 2 minutos, que faz a pessoa da empresa entrar sem senha, já na tela escolhida. Não vale para o
  administrador do sistema nem para quem usa verificação em duas etapas; cada entrada fica no histórico.
- **Revenda cria cliente pela API:** `POST /api/v1/empresas` (só para empresa parceira) cria a empresa cliente,
  o administrador, o plano e o período de teste.
- **Ações e menus personalizados:** botões no topo da conversa (**Ações**) ou itens no menu lateral (**Seus
  sistemas**) que abrem uma tela do sistema da empresa dentro do OmniFlow ou em nova aba, com `omniflow_token`
  (JWT HS256, 5 minutos) trazendo a pessoa, o atendimento e o contato; segredo próprio por empresa, com troca;
  escolha de quem vê cada ação.
- **Webhooks com mais eventos e filtros:** card criado, card mudou de etapa, card ganho/perdido, nota interna,
  etiquetas do contato alteradas e modelo de mensagem criado; filtro por canais e filas. A tela **Configurar
  webhooks** agora também aparece para o administrador da empresa em Integrações. Migração `000146`.

## [12.151.0] - 2026-12-26

### Adicionado
- **Origem dos anúncios:** a conversa, o contato e o card do CRM guardam de onde o cliente veio: o anúncio do
  Facebook/Instagram com clique para o WhatsApp (plataforma, anúncio) ou a UTM do chat do site (utm_source,
  utm_medium, utm_campaign, utm_term, utm_content, gclid, fbclid, guardada por 30 dias no navegador). Conversa nova
  do mesmo contato em até 30 dias herda a origem; o contato guarda a primeira. Selo **Origem** no painel do contato da
  conversa, na lista de contatos e no card do CRM; no card, a equipe informa, troca ou remove a origem à mão; filtro
  de cards por origem.
- **Relatórios › Anúncios:** conversas e cards por campanha e por anúncio, com investimento, cliques, custo por
  conversa, custo por card (CPL), vendas dos cards ganhos e retorno (ROAS), com filtro por plataforma.
- **Contas de anúncio (Meta Ads e Google Ads):** o administrador conecta as contas; o investimento diário por
  anúncio dos últimos 30 dias é trazido na hora e a cada 3 horas (comando `ads:sync`). Tokens criptografados, nunca
  devolvidos à tela. Migrações `000141` (origem) e `000142` (contas e investimento).

## [12.150.0] - 2026-12-26

### Adicionado
- **Pesquisa de satisfação (CSAT) completa:** estilo da nota em carinhas (3 níveis), emojis (5 níveis), estrelas
  (1 a 5) ou nota de 0 a 10, com prévia. No WhatsApp oficial a pergunta vai com botões ou lista; nos outros
  canais, com opções numeradas, e o cliente responde tocando na opção ou mandando o número.
- **Quando enviar:** sempre ao encerrar ou somente se um atendente respondeu o cliente (não pesquisa quem só
  falou com o chatbot ou a IA).
- **Comentário depois da nota:** o cliente pode escrever o motivo (ou responder "não"); vai para o relatório.
- **Pesquisas por canal e equipe:** até 20 pesquisas próprias (canais, equipes, estilo, pergunta e
  agradecimento); vale a mais específica, senão a configuração geral.
- **Relatório de CSAT** (Avaliações › Relatório de CSAT): % de satisfeitos, média de 0 a 5, taxa de resposta,
  CSAT dos últimos 12 meses, tabelas por equipe, atendente e canal, e últimos comentários.
- **Relatórios › Desempenho:** primeira resposta e duração pela mediana, capacidade (novos x encerrados por dia),
  CSAT e qualidade por equipe e por atendente.
- **Relatórios › WhatsApp oficial:** mensagens contadas pela Meta, cobradas e custo estimado por categoria,
  número, equipe e autor (atendente ou automático).
- **Contatos únicos por mês** de cada empresa no painel do super admin (aba Relatórios).
- Índices de atendimentos por empresa e data para os relatórios.

### Corrigido
- O CSAT do alto de Relatórios usa o mesmo cálculo do Relatório de CSAT (antes era a média das notas × 20).
- Ranking, painel de avaliações e média do Dashboard tratam notas de escalas diferentes (3, 5 e 0 a 10)
  na mesma faixa de 0 a 5, sem misturar uma nota 3 de 3 com uma nota 3 de 5.

## [12.149.0] - 2026-12-26

### Adicionado
- **Segurança do Trabalho, fase 11: treinamentos pelas normas em vigor.** Cada turma agora tem **modalidade**
  (presencial, semipresencial ou a distância), que sai no certificado. Pela Portaria MTE nº 1.259/2026, a NR-35 só
  aceita treinamento presencial desde 16/07/2026: o sistema recusa turma de NR-35 que não seja presencial a partir
  dessa data, e o painel mostra quem tem certificado de NR-35 feito a distância ou semipresencial, com prazo até
  16/07/2027 para refazer, e o botão para inscrever numa turma presencial. Para o novo texto da NR-10 (Portaria
  MTE nº 737/2026, em vigor a partir de 01/06/2027), turma de NR-10 só a distância deixa de ser aceita nessa data.
- Botão **Cursos das NRs** em Treinamentos: cadastra os cursos que faltam com carga horária e reciclagem das
  normas, incluindo os da nova NR-10 (básico 40 h, SEP 40 h, SEC 16 h, áreas classificadas 16 h, reciclagem 16 h
  a cada 2 anos).
- Varredura final das telas do módulo (todas as abas, sem erros) e tutorial de Treinamentos atualizado, com vídeo.

### Corrigido
- Segurança do Trabalho: **eSocial (SST)**, **Portais**, **Faturamento SST**, **Integração SST** e **Avaliação psicossocial**
  saem do menu e da busca de quem não é administrador, gerente ou supervisor, e as rotas passam a exigir esses
  perfis. Antes o atendente via os itens, mas o servidor recusava e a tela ficava vazia.

### Técnico
- Migração `000140`: `sst_trainings.modality` (padrão `presencial`). Regra no `beforeSave` de
  `App\Services\Sst\SstTrainings::modalityRule` e espelhada em `src/lib/sst-trainings.ts` (`modalityProblem`,
  `nr35ToRegularize`). Teste `tests/Feature/Sst/SstNormsTest`.

## [12.148.0] - 2026-12-26

### Corrigido
- **PDV: várias formas de pagamento na mesma venda.** As formas ficam sempre à mostra: digite o valor e clique na
  forma (ex.: R$ 50 no Pix e o resto no dinheiro). Sem valor, a forma fica com o que falta. Ao mudar o valor de uma
  forma, a última se ajusta sozinha para fechar o total. A tela mostra o que já foi pago, o que falta e o troco, e
  não deixa fechar a venda com valor faltando. Antes, a primeira forma ocupava o total e não havia como dividir.
  Vale também para a **Ordem de Serviço**: Pix + dinheiro, com o troco calculado no campo "Recebido" e impresso no
  comprovante.
- **PDV: item avulso procura no estoque.** Ao digitar no item avulso aparecem os produtos do estoque (nome, código,
  estoque e preço); escolher um troca o item pelo produto, com preço, promoção e baixa de estoque. Sem escolher, o
  texto fica como item avulso. Linha avulsa deixada em branco não entra mais na venda.
- **PDV no celular e no tablet:** a lista de itens mostra quantidade, preço, desconto e subtotal de cada item (antes
  ficava espremida e sem dar para editar), a tela da venda rola inteira e o total com o botão de finalizar fica
  preso embaixo. Valores aceitam vírgula (10,50) e aparecem no formato R$ 10,50.
- **PDV: editar venda.** Ao mudar os itens de uma venda já feita, o pagamento acompanha o total novo; a mensagem
  diz "atualizada". O leitor de código de barras sem Enter não perde mais o último dígito nem lança o produto duas
  vezes.

### Alterado
- **PDV reorganizado:** o pagamento virou a aba **Pagamento** da própria tela da venda (Produto, Cliente,
  Pagamento, Detalhes), com os itens à vista ao lado; F2 abre o pagamento e F2 de novo fecha a venda. O cabeçalho
  ficou em grupos: **Nova venda**, **Nova OS**, **Pré-venda**, **Pedidos** (orçamentos, consignados, separação,
  mesas, delivery, cozinha), **Relatórios** (vendas, conciliação, resumo), **Configurar** (caixa, maquininhas,
  permissões, atalhos) e **Caixa** (resumo, sangria, suprimento, reimprimir, devolução, parcial, caixas das lojas,
  histórico, fechar). No menu lateral, o item passa a se chamar **PDV (caixa) e OS**.

## [12.147.0] - 2026-12-26

### Alterado
- **Tutoriais do atendimento regravados** com as funções novas: **Encaminhar** mensagem para outra conversa,
  **Enviar e encerrar** (olho riscado), nota interna em conversa encerrada, velocidade do áudio (1x, 1,5x, 2x) e
  **Transcrever**. Contatos, filas, canais (com QR Code real), configurar canal, chat interno e os demais vídeos do
  atendimento foram gravados de novo na tela atual. O vídeo de **Chamadas** mostra como apagar chamadas do histórico.
- **Novo tutorial: Personalizar etapas e abas do CRM** (texto e vídeo): menu ⋮ da etapa, renomear, Nova etapa,
  excluir etapa movendo os cards e Abas do painel.

## [12.146.0] - 2026-12-26

### Corrigido
- **Configurações da empresa (super admin)** não quebra mais com "Cannot read properties of null (reading 'id')". A
  empresa que o navegador guardava podia ter sido apagada, desativada ou ser de um banco anterior (reinstalação);
  agora ela é conferida antes de usar e, se não existir, o sistema escolhe outra empresa ativa. Sem nenhuma empresa,
  a tela mostra um aviso em vez do erro.
- **Atualização do sistema depois de uma falha**: com a última atualização marcada como "interrompida" e o código já
  no mais novo, o botão ficava desligado e não dava para tentar de novo. Agora aparece **Atualizar de novo**, que
  reaplica o código atual. E o `instalar.sh --atualizar` rodado à mão no servidor, ao terminar bem, limpa o aviso de
  falha que tinha ficado no painel.

## [12.145.0] - 2026-12-26

### Adicionado
- **Menu de voz nas ligações da API WhatsApp BOB:** até 10 menus por empresa (Canais › API WhatsApp BOB ›
  Conectar › Chamadas de voz e vídeo › **Menu de voz**). A ligação recebida é atendida com a saudação
  enquanto a equipe não atende; passado o tempo de espera, fora do horário do canal ou sem ninguém on-line,
  toca o aviso de indisponível, desliga e manda a mensagem do menu na conversa. O primeiro atendente que
  atender entra na hora. Áudio criado com IA a partir do texto (chave da OpenAI) ou enviado em arquivo.
  Precisa da API WhatsApp BOB 2.12.0 ou mais nova.

## [12.144.0] - 2026-12-26

### Adicionado
- **CRM: colunas e abas editáveis pelo próprio quadro.** Cada etapa ganhou o menu ⋮ com Renomear (ou clique
  duplo no nome), Cor, Automações e Excluir etapa, e o fim do quadro tem **Nova etapa**. As abas Em aberto,
  Ganhos, Perdidos e Todos podem ser renomeadas, escondidas e reordenadas, e dá para criar abas novas (ex.:
  Pedidos) que mostram só as etapas escolhidas. Cada painel guarda as próprias abas.

### Corrigido
- Excluir uma etapa do CRM apagava os cards dela. Agora a tela pergunta para qual etapa os cards vão (inclusive
  os da lixeira), e a exclusão direta de uma etapa com cards é recusada.

## [12.143.0] - 2026-12-26

### Alterado
- **Menu lateral reorganizado por assunto, para todos os perfis.** Grupos da empresa: Atendimento (conversas,
  ligações, contatos, chat interno, mensagens agendadas, tarefas, agenda, filas e canais), Campanhas (disparo em
  massa, modelos e WhatsApp Flows), Automação e IA (fluxos do robô, chatbot, agentes de IA e assistente de
  configuração), Vendas e CRM, Restaurante e delivery, Segurança do Trabalho, Relatórios (análises, avaliações,
  custos do WhatsApp, relatórios fiscais e transações), Administração, Integrações e Ajuda. O grupo vago
  "Ferramentas" deixou de existir.
- Super admin: os grupos da plataforma vêm logo abaixo do Painel (Empresas e revenda, Visão de todas as
  empresas, Cobrança da plataforma, Aparência e site, Servidor) e, depois, os mesmos grupos da empresa. Telas
  que apareciam em dois grupos (IA, integrações, privacidade, relatórios) agora aparecem uma vez só.
- Nenhuma tela saiu do menu e cada perfil continua vendo as mesmas telas de antes. Tutoriais, manual,
  capturas e os vídeos "Conhecendo o sistema" e "Faturas e pagamento" atualizados com os nomes novos.

## [12.142.0] - 2026-12-26

### Adicionado
- **Apagar o histórico de chamadas** (tela **Chamadas**): administradores apagam uma chamada (lixeira na linha),
  várias (seleção + **Apagar selecionadas**) ou todas (**Apagar todas**, ou só as do filtro escolhido), com
  confirmação. A gravação e a transcrição saem junto, e o registro também é apagado na API WhatsApp BOB (2.13.0).
  Chamadas tocando ou em andamento ficam. Rota `DELETE /api/calls/history`. Tutorial de Chamadas atualizado.

## [12.141.0] - 2026-12-26

### Corrigido
- **Botão "Atualizar agora" desligado (cinza) mesmo com atualizações novas**: um pedido antigo que o agente
  do servidor nunca aplicou (agente fora do ar) ou uma atualização que parou no meio ficavam marcados como
  "em andamento" para sempre, e o painel desligava todos os botões de atualizar. Agora o pedido parado há
  mais de 2 minutos sem agente, a execução parada há mais de 1 hora e o progresso sem processo há mais de
  5 minutos aparecem como erro, com o motivo e o comando para resolver, e o botão volta a funcionar.
- **Atualização da API WhatsApp BOB presa em "Atualizando..."** travava todos os botões (sistema, Evolution
  Go e BOB). O agente agora dá um tempo máximo a cada atualização (1 hora para a BOB e a Evolution Go, 2 horas
  para o sistema) e encerra a etapa presa (rede, compilação, computador que dormiu). Rodar
  `sudo bash instalar.sh --atualizar` à mão também encerra um agente antigo preso, que segurava a trava e
  impedia qualquer pedido novo do painel.
- **Todos os Canais (super admin)** não quebra mais a tela inteira com "Cannot read properties of null":
  canal ou empresa sem dados completos é mostrado com "—". O erro de uma tela também não derruba mais o
  menu lateral (o resto do sistema continua navegável), e a mensagem de erro passa a mostrar o componente e a
  tela onde quebrou, para o suporte achar a causa pela foto.

## [12.140.0] - 2026-12-26

### Corrigido
- **Central de Suporte: vídeos dos tutoriais.** Vídeos, legendas e imagens passam a vir de `/manual/midia?f=...`,
  um endereço sem `.mp4`/`.jpg` no caminho. Hospedagens com Nginx, LiteSpeed ou cache na frente, que servem esses
  arquivos direto do disco, davam erro ao assistir. O endereço antigo continua funcionando.
- **Instalação por Docker:** a imagem passa a levar o manual, as capturas e os tutoriais (antes a pasta `docs`
  ficava fora e a Central de Suporte ficava sem tutoriais e sem vídeos).
- **Central de Suporte › Vídeos e links:** **Assistir** toca o vídeo dentro do sistema (YouTube, Google Drive ou
  arquivo .mp4), com miniatura; outros links abrem em outra aba. Os links padrão antigos para seções do manual
  saem da lista: os tutoriais do sistema, com vídeo, cobrem esses temas.
- **Central de ajuda (Configurações):** sem empresa escolhida (super admin), a tela explica o que fazer em vez de
  deixar a chave e o botão **Novo artigo** sem resposta; erro ao carregar a central aparece na tela.

## [12.139.0] - 2026-12-26

### Adicionado
- **Segurança do Trabalho, fase 10a: indicadores e assistente de IA** (nova tela **Indicadores e IA**). Por
  empresa atendida ou de todas, no período escolhido: exames em dia e vencendo, absenteísmo, acidentes, ASO por
  resultado, certificados válidos e vencidos, EPI sem assinatura e trocas vencidas, plano de ação, com gráficos mês
  a mês. **Saúde da população**: idade e sexo, resultado dos ASO, exames alterados e afastamentos por capítulo da
  CID-10 e por setor, só com números.
- **Assistente de IA**, com a chave de IA da própria empresa: sugere os exames do cargo pelos riscos do inventário
  (NR-7) e inclui os escolhidos no PCMSO, escreve o rascunho do PCMSO, aponta os riscos numa foto do ambiente já
  na matriz de risco da empresa e põe os escolhidos no inventário, lê atestados (foto ou PDF) e lança o
  afastamento, e resume a situação para a diretoria. Nomes e CPF não vão para a IA. Histórico de cada uso.
- Nos **Portais**, o botão **Ler o atestado com IA** preenche início, dias e CID do atestado mandado pelo
  funcionário.
- **Segurança do Trabalho, fase 10b: faturamento** (nova tela **Faturamento SST**). Contratos por empresa
  atendida com mensalidade, valor por vida com mínimo de vidas, dia da fatura, prazo de vencimento, categoria,
  centro de custo e tabela de preços de exames, treinamentos, programas e laudos. **Pré-faturamento** do mês com
  prévia, rascunho ajustável (linhas avulsas ficam ao refazer) e lançamento em Contas a receber, com aviso
  opcional pelo WhatsApp; treinamentos lançados não são cobrados de novo.
- **Propostas comerciais** de SST mandadas por link no WhatsApp: o cliente vê os valores no celular, sem senha,
  e aceita ou recusa dizendo o nome. Aceita, a empresa é cadastrada, o contrato é criado com os preços da
  proposta e uma tarefa avisa quem a fez. A lista mostra quando foi aberta, aceita, recusada (com o motivo) ou
  vencida.
- **Centros de custo no Financeiro**: cadastro em Categorias, campo nas contas a pagar, contas a receber,
  lançamentos de caixa e contas fixas, e filtro por centro de custo no DRE.
- **Segurança do Trabalho, fase 10c: integração** (nova tela **Integração SST**). **Pasta de importação** de
  funcionários: planilha .xlsx ou .csv, XML de admissão do eSocial (S-2200 e S-2300) ou lista pela API; CPF já
  cadastrado é atualizado, unidade, setor, cargo e GHE são criados pelo nome, desligamento informado desliga, e
  cada arquivo fica no histórico com os erros por linha e a cópia do arquivo.
- **API para ERP e folha** (`/api/v1/sst/...`, com o token de Integrações › API): empresas, funcionários (consulta
  e envio), ASO emitidos, exames e afastamentos. Só responde quando o plano inclui o módulo.
- **Espaço de documentos por plano**: novo campo no plano (MB) para os arquivos de Segurança do Trabalho; o envio
  que passaria do limite é recusado com aviso e a tela de integração mostra o uso.

### Corrigido
- Ao aprovar um atestado nos Portais, o motivo do afastamento não fica mais gravado como motivo de recusa.

## [12.138.0] - 2026-12-26

### Adicionado
- **Segurança do Trabalho, fase 9: portais da empresa e do funcionário** (nova tela **Portais**). O funcionário
  entra em `/portal` com um código de 10 letras, sem senha, mandado pelo WhatsApp, e vê ASO, certificados, fichas
  de EPI, programas e laudos (inclusive os de insalubridade e periculosidade), assina a entrega de EPI no celular,
  responde questionários, manda atestado com foto e conversa com a clínica. A empresa cliente recebe um link
  próprio com resumo, documentos, exames vencendo, funcionários, eventos do eSocial, pedidos e conversa, e pede o
  cadastro de setor, cargo e funcionário ou o agendamento de exame (até de quem não foi cadastrado), que a clínica
  aprova ou recusa com motivo. Documentos da clínica (GED) com versões e escolha do que cada portal vê.
- **Clínica de SST** (Integrações): a empresa cliente que também usa o sistema liga a própria conta à da clínica
  com um código de convite e vê o mesmo portal sem outro login; qualquer lado pode desligar.
- ASO emitido ganha código de autenticidade e QR code no PDF, conferido na página pública de validação.

## [12.137.0] - 2026-12-26

### Adicionado
- **Tutoriais das telas novas de disparos, modelos, fluxos e agentes de IA (texto e vídeo) na Central de Suporte:** disparo por planilha com dias, horários, prazo final e rascunho; permissões, aprovação e funil das campanhas; modelos de mensagem (onde usar, filas, Usar modelo na campanha e no atendimento); testar o fluxo, opções do menu vindas de outro sistema e bloco Modelo do WhatsApp; equipe de agentes com supervisor, follow-up, Chamar API, servidor MCP e arquivos e tabelas na base de conhecimento.
- Vídeo do Disparo em massa regravado com a tela nova (Contatos ou Planilha, Rascunho e Usar modelo).

## [12.136.0] - 2026-12-26

### Adicionado
- **Gravação das ligações da API WhatsApp BOB:** por canal (Canais › API WhatsApp BOB › Conectar › Chamadas
  de voz e vídeo › **Gravar as ligações**). O áudio de cada ligação atendida vai para o **Histórico** de
  Chamadas; o vídeo nunca é gravado. Precisa da API WhatsApp BOB 2.11.0 ou mais nova.
- **Transcrição das ligações gravadas** com a chave de IA da empresa (OpenAI ou Groq): cada lado da ligação
  é transcrito à parte, e a conversa aparece separada entre cliente e atendente.
- **Ligações pelo WhatsApp oficial** (API da Meta): o cliente liga para o número oficial e a equipe atende
  no navegador; a equipe também liga para o cliente. Só voz; a ligação fica com quem atendeu.
- **Permissão do cliente:** no atendimento, botão de ligar › **Pedir permissão para ligar** manda o
  “Podemos te ligar?” do WhatsApp; a resposta aparece na conversa e o botão de ligar confere a permissão.
- **Gravação e transcrição da Meta:** com a gravação ligada no canal, a Meta avisa o cliente e manda o
  áudio e a conversa transcrita (atendente e cliente), que abrem no **Histórico** de Chamadas.
- Configuração por canal (Canais › Configurar › Conta e API): ligar as ligações, gravar, transcrever,
  esconder o botão de ligar do cliente, aceitar só no horário de atendimento e quem recebe.

## [12.135.0] - 2026-12-26

### Adicionado
- **Segurança do Trabalho, fase 8: eSocial (SST)** (nova tela **eSocial (SST)**). Gera do que já está no sistema
  a **CAT (S-2210)**, o **monitoramento da saúde (S-2220)** a partir do ASO com os exames e o médico, o **exame
  toxicológico (S-2221)** e as **condições ambientais (S-2240)** com os riscos do inventário, a medição, o EPI com
  o CA das entregas e o responsável pelos registros. XML no leiaute S-1.3, conferido com os esquemas oficiais.
- **Envio direto** com o certificado digital A1 (guardado criptografado): assinatura, lotes de até 50 eventos,
  ambiente de testes ou produção, consulta automática do recibo a cada 10 minutos, mensagens do eSocial em
  português, **retificação** e **exclusão (S-3000)**.
- **Pendências**: ASO e CATs emitidos sem evento e funcionários sem o S-2240 ou com setor, cargo, riscos ou EPI
  alterados desde o último envio.
- **Contador**: link de leitura por empresa (sem senha, desativável) com a situação, o recibo e o XML de cada
  evento, e ZIP com os XML do período.
- **Assinatura digital ICP-Brasil** de arquivos (PDF de laudos, PGR, PCMSO) com o mesmo certificado (.p7s).
- Tutorial "eSocial (SST)" com vídeo.

## [12.134.0] - 2026-12-26

### Adicionado
- **Tutoriais do Financeiro e da parte fiscal (texto e vídeo) na Central de Suporte:** resumo do negócio, DRE e fluxo de caixa; conciliação bancária com extrato OFX; assistente do dono no WhatsApp e resumo do dia; notas avulsas e naturezas de operação; espaço do contador. Os tutoriais de configuração da nota fiscal e de devolução de compra ganharam as filiais com CNPJ próprio e o botão NF-e de devolução.
- Banco de demonstração com vendas dos últimos 30 dias, custo dos produtos vendidos e categorias nos lançamentos, para o resumo, o DRE e o fluxo de caixa mostrarem números reais.

### Corrigido
- **Espaço do contador:** o nome do mês aparecia com "De" maiúsculo (ex.: "Novembro De 2026"). Agora aparece "Novembro de 2026".

## [12.133.0] - 2026-12-26

### Adicionado
- **Modelos de mensagem** (aba Modelos em Disparo em massa): título, atalho, variáveis, mídia, onde cada
  modelo pode ser usado (atendimento, campanhas, sequências, agendadas) e filas do atendimento. Botão
  **Usar modelo** na campanha, nas sequências e nas agendadas; no atendimento aparecem só os modelos da fila
  e o nome do cliente já é trocado. Nível por usuário: todos, só os seus ou só usar.
- **Disparos em massa:** público por **planilha** (.xlsx ou .csv, até 50 mil linhas) com DE-PARA das colunas;
  as colunas viram variáveis da mensagem e do modelo aprovado (`{{numero_do_pedido}}`). Quem ainda não é
  contato é cadastrado e quem pediu para não receber divulgação fica de fora.
- **Dias e horários de envio** e **prazo final** por campanha: fora da faixa a campanha espera e continua
  sozinha; depois do prazo, quem não recebeu fica sem receber.
- **Rascunho**, **arquivar** e **desarquivar** campanhas.
- **Funil** da campanha (enviadas, entregues, lidas e respondidas), lista de cada envio com busca e filtro
  e **exportação** em planilha. Entregue e lida vêm do recibo do canal; respondida, da resposta do contato.
- **Permissões** por usuário (gestão completa, criador de campanhas, sem acesso) e **aprovação antes do
  envio** para as campanhas de quem é criador.

### Segurança
- Campanhas só são criadas e alteradas pela função do servidor, que confere a permissão; o atendente não
  consegue mudar o próprio nível de acesso.

## [12.132.0] - 2026-12-26

### Adicionado
- **Segurança do Trabalho, fase 7: avaliação psicossocial** (nova tela **Avaliação psicossocial**), para os riscos psicossociais exigidos pela NR-1. Questionários prontos (COPSOQ II curto e HSE-IT) ou próprios, com fatores e pesos.
- Pesquisa **anônima** pelo link, **QR Code** (cartaz para imprimir), convite pelo **WhatsApp**, **e-mail** ou **SMS**, questionário em papel ou planilha. A resposta guarda só o setor e o dia.
- **Resultado por setor** com nota de 0 a 100 e semáforo por fator, setor com poucas respostas oculto, comparação com a avaliação anterior, leitura pela **IA** e relatório para o PGR.
- **Levar ao PGR**: fatores em atenção viram risco psicossocial no inventário, ação no plano com responsável, prazo e forma de aferição, e tarefa. O Painel SST avisa a avaliação encerrada sem plano.
- Tutorial "Avaliação psicossocial" com vídeo.

## [12.131.1] - 2026-12-26

### Documentação
- Proposta comercial atualizada (e o slide de revenda sem texto cortado) com o financeiro novo (conciliação do extrato, DRE, fluxo de caixa, resumo e assistente no WhatsApp), a emissão fiscal nova (notas avulsas, filial com CNPJ próprio, pacote do contador) e o estoque (conferência por bipagem, separação, produção e planilhas).

## [12.131.0] - 2026-12-26

### Adicionado
- **Tutoriais dos fluxos do robô e da IA (texto e vídeo) na Central de Suporte:** montar um fluxo de boas-vindas com menu e transferência; blocos e ações do editor (variações, pergunta com validação, condição, copiar e colar, organizar, número de teste, gatilho por palavra, exportar e importar); agentes de IA com habilidades; assistente de configuração; chatbot com provedores de IA, intenções e base de conhecimento. Com isso, todas as telas do menu têm tutorial.

### Corrigido
- **Fluxos do robô:** o quadro de um fluxo com poucos blocos abria ampliado demais. Agora abre no tamanho normal.

## [12.130.0] - 2026-12-26

### Adicionado
- **Testar o fluxo** (Fluxos do robô › Testar): conversa com o desenho atual, mesmo sem salvar, como se
  fosse o cliente. Nada é enviado nem gravado; ações aparecem descritas.
- **Menu com opções de outro sistema:** as opções vêm de uma lista em JSON buscada na hora (até 30), com
  saídas "Escolheu uma opção" e "Sem opções"; a escolha e o valor ficam em variáveis.
- **Bloco Modelo do WhatsApp** com variáveis do contato e do fluxo, texto para outras conexões e
  **Novo modelo** para criar e mandar para aprovação sem sair do fluxo.

## [12.129.0] - 2026-12-26

### Adicionado
- **Segurança do Trabalho, fase 6c: inspeções e denúncias** (nova tela **Inspeções e denúncias**). Checklists com seções e modelos prontos.
- **Inspeções pelo celular** com Conforme, Não conforme e Não se aplica, anotações e até 6 fotos por item, porcentagem de conformidade e relatório com fotos. Sem internet, a inspeção fica no aparelho e é enviada quando a conexão volta, sem duplicar.
- Item não conforme vira **ação no plano de ação** da empresa e **tarefa** em Tarefas.
- **Investigação de acidentes**: equipe, sequência dos fatos, causas imediatas, até 5 porquês, causa raiz, conclusão, ações no plano e em Tarefas, e relatório em PDF.
- **Canal de denúncias anônimo** (Lei 14.457/2022) por empresa, com link e cartaz com QR Code (nova página pública). Quem denuncia recebe protocolo e senha para acompanhar a resposta. Nada que identifique a pessoa é guardado. Só administradores e gerentes veem as denúncias, com histórico de quem abriu, mudou a situação, respondeu ou anotou. Denúncias não são apagadas.
- **Quadro de acidentes da NR-4** por setor e período, com taxas de frequência e de gravidade por milhão de horas trabalhadas e impressão.
- Painel SST avisa denúncias aguardando apuração e acidentes sem investigação. Tutorial "Inspeções, investigação de acidentes e canal de denúncias" com vídeo.

## [12.128.0] - 2026-12-26

### Adicionado
- **Notas avulsas** (Relatórios fiscais › Notas avulsas): NF-e sem venda para devolução ao fornecedor, remessa para conserto ou demonstração, retorno, bonificação, transferência entre lojas, perda e ajuste. A nota mexe no estoque uma vez ao ser autorizada e devolve ao ser cancelada; rascunho pode ser editado ou apagado. Na devolução ao fornecedor, o botão "NF-e de devolução" já monta a nota com os itens e a chave da nota de compra.
- **Naturezas de operação** (Relatórios fiscais › Naturezas): oito naturezas prontas com CFOP de dentro e de fora do estado, finalidade e se a nota tira, devolve ou não mexe no estoque. Dá para criar e editar as suas.
- **Espaço do contador** (Relatórios fiscais › Contador): pacote do mês em ZIP com os XML das notas autorizadas e canceladas por modelo, planilhas das notas, das inutilizações e do resumo do mês. O administrador gera um link só de leitura para o contador baixar sem senha, com validade, e pode revogar quando quiser.
- **Filial com CNPJ próprio** (Configurações › Nota fiscal › Filiais): cada loja pode emitir com o próprio CNPJ, inscrição estadual, série e numeração, usando o certificado e o token da matriz ou os seus. A inutilização escolhe o CNPJ.

## [12.127.0] - 2026-12-26

### Adicionado
- **Tutoriais do PDV (texto e vídeo) na Central de Suporte:** orçamentos, consignado, avisos automáticos por situação do pedido, tabelas de preço e comissão, produção e formação de preço, separação de pedidos, caixa sem internet e cardápio digital por QR Code. Vídeo da cozinha regravado.
- **Contatos:** o tutorial e o vídeo mostram como juntar cadastros duplicados.
- Banco de demonstração com insumos da cozinha (ficha técnica do pão de queijo) e um contato repetido para a tela Duplicados.

### Corrigido
- **Caixa sem internet:** quando o computador perdia a conexão, o botão Fechar venda ficava girando e a venda não era guardada. Agora ela vai para a fila do computador na hora e é enviada quando a internet volta.
- **Tabela de preço do cliente no caixa:** o produto escolhido pelo item em foco (Enter, Enter) entrava pelo preço normal. Agora vale o menor entre a tabela e a promoção, como na busca.
- Documentação e comentários do PDV sem citar sistemas de terceiros.

## [12.126.0] - 2026-12-26

### Adicionado
- **Fluxos do robô, novos gatilhos:** atendimento novo vindo de anúncio do Facebook ou do Instagram
  (qualquer anúncio ou só os números escolhidos) e atendimento novo fora do horário, que responde no lugar
  do aviso padrão da conexão. A palavra-chave pode valer também no meio da frase.
- **Origem de anúncio no atendimento:** número, título e link do anúncio de clique para WhatsApp ficam
  gravados no atendimento, pela API oficial e pela conexão por QR Code.
- **Variações da mensagem:** o bloco Mensagem sorteia o texto entre a mensagem e as variações; o botão
  **Gerar 5 com IA** escreve cinco variações mantendo as variáveis.
- **Copiar e colar blocos** entre fluxos (botões e Ctrl+C / Ctrl+V), com as setas entre os blocos copiados.
- Guia novo em `docs/fluxos/fluxos-do-robo.md` e seção no manual.

## [12.125.0] - 2026-12-26

### Adicionado
- **Segurança do Trabalho, fase 6b: CIPA, brigada e ordem de serviço** (nova tela **CIPA e brigada**). Mandatos da CIPA por empresa com titulares e suplentes, inscrição de candidatos com número na cédula.
- **Eleição online com voto secreto**: cada funcionário recebe no WhatsApp um link pessoal para votar uma vez pelo celular (nova página pública de votação). A tela mostra quem votou, nunca em quem.
- **Apuração** automática (titulares, suplentes e desempate pelo tempo de empresa), **ata da apuração** em PDF e eleitos lançados como membros, com presidente, vice e secretário.
- **Reuniões** com calendário anual de 12 ordinárias na **Agenda**, extraordinárias, pauta, ata e PDF para assinar; botão **Marcar SIPAT**, que cria o evento em Treinamentos.
- **Brigada de incêndio** por empresa, com função, turno e a validade do curso NR-23.
- **Ordem de serviço da NR-1** gerada com os riscos do cargo e os EPIs entregues, emitida e travada, com **ciência assinada na tela** e PDF com as assinaturas.
- Tutorial "CIPA, brigada e ordem de serviço" com vídeo.

## [12.124.0] - 2026-12-26

### Corrigido
- **Atualização pelo painel parada**: o botão Atualizar gravava o pedido, mas o agente do servidor não o
  aplicava. O cron roda o agente só com `PATH=/usr/bin:/bin`, sem `/usr/sbin` (onde fica o `runuser`) nem
  `/usr/local/bin` (composer). Na instalação direta no servidor o agente não conseguia nem ler o pedido, e
  sem mostrar erro. Os scripts agora completam o PATH sozinhos, os arquivos do cron já levam o PATH e o
  agente grava no registro (`/var/log/omniflow-atualizador.log`) quando não consegue falar com o sistema.
- Atualização interrompida no meio (servidor reiniciado, falta de memória) não deixa mais o botão travado
  por 1 hora em "Já existe uma atualização em andamento": a próxima volta do agente encerra o pedido com o
  motivo. Com o agente fora do ar, um clique novo substitui o pedido parado.
- No Docker o painel mostrava o comando para ligar o agente com a pasta de dentro do contêiner
  (`/var/www/html`), que não existe no servidor. Agora mostra a pasta de verdade.

### Adicionado
- `php artisan omniflow:atualizacao --pedir=sistema` e `--estado`: pedem e acompanham a atualização como o
  botão do painel (suporte e testes).
- O CI testa a atualização pelo painel de ponta a ponta, com o agente rodando como o cron, no Docker e na
  instalação direta no servidor.

## [12.123.0] - 2026-12-23

### Adicionado
- **Conciliação bancária** (Financeiro › Conciliação): importe o extrato do banco em OFX e confira linha a linha. O sistema sugere o lançamento com o mesmo valor (até 5 dias de diferença), dá baixa numa conta a pagar em aberto com a data do banco ou cria o lançamento da linha (tarifa, rendimento, Pix recebido). O que bate certinho é conciliado sozinho, o mesmo extrato não entra duas vezes e a lista mostra o que está no sistema e não apareceu no banco.
- **Fluxo de caixa:** saldo de hoje das contas mais o que está a receber, menos as contas a pagar e as contas fixas ainda não lançadas, dia a dia, por 30 a 180 dias, com gráfico e aviso do dia em que o saldo ficaria negativo. Mostra também o realizado dos últimos meses.
- **DRE gerencial** (Financeiro › DRE e fluxo de caixa): mês a mês com total, de receita bruta, descontos, devoluções, custo dos produtos vendidos, taxa da maquininha, outras receitas e despesas por categoria até o resultado e a margem. Baixa em Excel.
- **Resumo do negócio** (Financeiro › Resumo, a primeira aba): vendas de hoje e do mês com comparação com o mês passado até o mesmo dia, ticket médio, saldo nas contas, a receber e a pagar hoje com o vencido, orçamentos em aberto, pedidos para separar, vendas dos últimos 30 dias, formas de pagamento, mais vendidos e estoque baixo.
- **Assistente do dono no WhatsApp:** o administrador manda #resumo, #hoje, #mes, #saldo, #contas, #top ou #estoque para o WhatsApp da empresa, do telefone do perfil, e recebe os números na hora, sem abrir atendimento. Em Financeiro › Ajustes dá para desligar o assistente e ligar o resumo do dia no horário escolhido.

### Corrigido
- O financeiro não apaga uma conta com extrato importado (só desativa), o fluxo de caixa põe o lançamento com data futura no dia dele e o resumo conta todo orçamento ainda válido.

## [12.122.0] - 2026-12-23

### Adicionado
- **Tutoriais do super admin** na Central de Suporte, com texto, imagens reais e vídeo legendado: empresas,
  usuários, revenda, configurações do sistema, cobrança da plataforma, visão de todas as empresas, servidor
  (saúde, backup, atualização e domínios), servidores de WhatsApp, site e temas, webhooks e auditoria.
- **Tutoriais do CRM refeitos**: painéis, ganhar e perder com motivo, atrasados, lista, calendário e lixeira;
  tutorial novo de automações das etapas, follow-up automático, campos personalizados e relatório de vendas.
- **Tutoriais do Financeiro**: contas a pagar, contas fixas e categorias; caixa e bancos com transferências,
  fechamento do caixa do PDV e taxas da maquininha; aviso de vencimento, multa e juros e ficha do cliente.
  O vídeo de contas a receber foi regravado na tela nova.
- Banco de demonstração com negócios ganhos e perdidos, contas e despesas do Financeiro, usuários de revenda
  e faturas com comprovante e vencida.

### Corrigido
- Faturas e pagamentos do super admin mostravam "Empresa não encontrada": a relação com a empresa pegava a
  coluna de quem cobra em vez da empresa cobrada.
- A busca do CRM sumia ao filtrar quando apareciam o total de resultados e os atrasados.
- As taxas da maquininha sumiam da tela depois de salvar, até recarregar a página.
- As janelas de novo usuário e de comprovante de pagamento passavam da altura da tela.

## [12.121.0] - 2026-12-23

### Adicionado
- **Base de conhecimento com arquivos** (Chatbot › Base de conhecimento › Enviar arquivo): PDF, Word (.docx),
  TXT, Excel (.xlsx) e CSV. Texto vira consulta da IA; planilhas viram tabelas e a IA recebe só as linhas
  ligadas à conversa (ex.: preço e estoque do produto citado).
- **Categorias da base por agente**: cada agente de IA usa só as categorias marcadas.
- O chatbot e os agentes recebem os trechos dos arquivos ligados ao que o cliente escreveu.

## [12.120.0] - 2026-12-23

### Adicionado
- **Segurança do Trabalho, fase 6a: Treinamentos** (nova tela **Treinamentos**). Cursos das NRs com carga horária, reciclagem e conteúdo programático, exigidos por empresa ou por cargo.
- Painel com os funcionários sem o treinamento exigido, com certificado vencido ou vencendo em 60 dias, e botão para inscrever na próxima turma. O Painel SST também avisa.
- **Turmas e eventos** (palestra, SIPAT, simulado) com vagas, turma aberta a várias empresas, instrutor, compromisso na **Agenda** e **lembrete no WhatsApp** na véspera para cada inscrito.
- **Lista de presença** com assinatura na tela, nota e aprovação; lista em PDF com as assinaturas.
- **Certificados** emitidos ao concluir a turma, com validade pela reciclagem e **QR Code** que abre a nova página pública **Conferir documento** (`/validar`), que também confere laudos e programas pelo código de autenticidade.
- **Financeiro** das turmas: receita, custo e resultado, e cobrança que lança uma conta por empresa em **Contas a Receber**.
- Tutorial "Treinamentos" com vídeo.

### Corrigido
- Turma com certificado emitido não troca de curso, e turma já cobrada não aceita novas inscrições nem exclusões (a cobrança fica certa).

## [12.119.0] - 2026-12-23

### Adicionado
- **Conferência por bipagem na entrada:** na Entrada de nota (XML) e no Receber do pedido de compra, bipe cada peça com o leitor ou a câmera (`3*código` soma 3). A coluna Bipado mostra o que bate, falta ou sobra, e código fora da lista é avisado. Dá para dar entrada só no que foi conferido. A conferência (esperado, bipado, quem conferiu e quando) fica guardada na entrada, e o texto com as diferenças é copiado para mandar ao fornecedor.
- **Separação de pedidos** (PDV › Separação): a venda vai para a fila pelo botão **Separar**. Quem separa abre o pedido, imprime a lista se quiser e bipa cada item com o leitor ou a câmera. Concluir só libera com tudo bipado, ou "com N em falta", que fica registrado. O cliente pode ser avisado no WhatsApp quando o pedido está pronto. A aba Separados mostra quem separou e quando.
- **Reajuste de preços em lote:** por categoria ou fornecedor, em percentual sobre o preço atual ou pela formação de preço, com arredondamento para ,90 ou ,99. Mostra a prévia antes de aplicar.
- **Formação de preço** (Produtos › Preços, só administrador): frete, impostos, taxa do cartão, comissão, despesas fixas e lucro desejado. O cadastro do produto mostra o preço sugerido pelo custo, com o botão "Usar este preço".
- **Produção** (Produtos › Produção): ficha técnica de cada produto fabricado (insumos e quantidade por unidade) e ordem de produção. Ao concluir, os insumos saem do estoque, o produto pronto entra e o custo médio dele é atualizado com o custo dos insumos. As movimentações aparecem como "Produção" no histórico.
- **Importar por planilha** (.xlsx ou .csv, até 5.000 linhas): produtos e saldo de estoque em Produtos › Planilha, e clientes (com CPF/CNPJ, endereço, nascimento, limite de crédito e etiquetas) em Contatos › Planilha de clientes. A prévia mostra o que fica novo, o que muda, o que já está igual e o que tem erro, e os erros saem numa planilha para corrigir. O saldo importado fica no histórico como "Importação (planilha)". Só administrador.

## [12.118.0] - 2026-12-23

### Adicionado
- **Tutoriais da empresa** na Central de Suporte, com texto, imagens reais e vídeo legendado: dados e sua marca, regras de atendimento, usuários e perfis de acesso, avaliações, nota fiscal (SEFAZ direto e certificado A1), pagamentos do PDV, marca branca, privacidade (LGPD) e faturas com pagamento por comprovante.
- **Tutoriais de ferramentas e relatórios**, com texto e vídeo: disparo em massa, sequências, mensagens agendadas, tarefas, agenda, avaliações e ranking, relatórios de atendimento e exportar com ações em massa.
- **Tutoriais de integrações**, com texto e vídeo: API e tokens, modelos, custos e Flows do WhatsApp oficial, N8N, Typebot, chat do site e Central de ajuda para os clientes. Também os tutoriais da Central de Suporte e da revenda (Meus clientes).
- Banco de demonstração com faturas do plano e a forma de pagamento manual (Pix com comprovante) para os vídeos.

### Corrigido
- Histórico de transações: a aba "checkout sessions" agora se chama "Sessões de pagamento".
- Modelos do WhatsApp: a tela ganhou o espaçamento das demais.
- Disparo em massa: "Selecionar todos" marca só os contatos que aparecem na lista (busca, canal e etiqueta) e clicar no texto também marca.

## [12.117.0] - 2026-12-23

### Adicionado
- **Follow-up do agente de IA**: quando o cliente para de responder, a IA retoma a conversa depois do tempo
  escolhido (até 5 tentativas) e depois manda a mensagem final, podendo concluir o atendimento.
- **Habilidade "Chamar API"**: o agente consulta sistemas da empresa (GET ou POST, com cabeçalho de chave) e
  responde o cliente com o resultado.
- **Habilidade "Consultar servidor MCP"**: o agente usa as ferramentas de um servidor MCP da empresa.
- **Habilidade "Iniciar fluxo do robô"**: o agente começa um fluxo na conversa.
- Comando `ai:follow-ups` (a cada minuto).

### Segurança
- Chave das APIs e token do servidor MCP só aparecem para o administrador; só endereços públicos são aceitos.

## [12.116.0] - 2026-12-23

### Adicionado
- **Segurança do Trabalho, fase 5: EPI e EPC** (nova tela **EPI e EPC**). Catálogo de EPI com o número e a validade do CA, grupo da NR-6, fabricante, troca periódica, uso em rodízio e ligação com o produto do Estoque. Cadastro em lote.
- Validade e situação do CA atualizadas toda semana pela base pública do Ministério do Trabalho, ou pelo arquivo da base enviado na tela.
- **Entrega de EPI** para um ou vários funcionários, com **assinatura na tela** (dedo ou caneta), **selfie**, data, hora e local. EPI com CA vencido não é entregue. Entrega assinada fica travada.
- Baixa automática no Estoque, devolução (com volta ao estoque), troca que devolve a entrega anterior e aviso de troca vencendo.
- **Ficha de controle de EPI** em PDF, com o CA de cada entrega, as assinaturas e a declaração da NR-6, e **etiquetas com QR Code** que abrem a entrega daquele EPI no celular.
- **EPC** com manutenção periódica: a tarefa vai para Tarefas e, ao ser concluída, registra a manutenção e agenda a próxima.
- Painel SST com CA vencido, troca atrasada e EPC com manutenção vencida. Tutorial "EPI e EPC" com vídeo.

## [12.115.0] - 2026-12-23

### Corrigido
- **PDV:** a venda que acabou de ser aberta mostrava "Concluída" no topo antes de ser salva. Agora mostra "Nova venda" (ou "Nova" na OS), e o campo de situação diz "Status ao salvar".

### Alterado
- **Proposta comercial:** o slide de Gestão mostra a tela do Financeiro (caixa e bancos) e lista contas a pagar e a receber, contas fixas, categorias, aviso de vencimento no WhatsApp, fechamento do caixa na conta, taxa da maquininha, multa e juros e ficha financeira do cliente.

## [12.114.0] - 2026-12-23

### Adicionado
- **Segurança do Trabalho, etapa 4c:** **revisão** de programas e laudos antes da emissão. O revisor recebe a tarefa em Tarefas, o documento fica travado em revisão e o revisor aprova e emite, ou devolve com a observação.
- **Laudo externo**: laudo de outro prestador com o PDF anexado (guardado em pasta privada da empresa), vigência e entrada no painel de vencimentos.
- No Painel SST, o quadro **Programas e laudos a vencer ou em revisão** e o número de **afastados hoje** pelos afastamentos lançados.
- Tutoriais "Laudos" e "Painel e empresas atendidas" atualizados, com vídeo.

### Corrigido
- Só o revisor escolhido (ou o administrador) aprova ou devolve um documento em revisão; revisor sem acesso ao sistema deixa a tarefa com quem mandou para revisão.
- Prazo da CAT pula os feriados cadastrados da empresa e é recalculado quando a data do acidente muda ou o óbito é marcado.
- Afastamentos: "pago pelo INSS" conta só os dias já passados e não vale para licença-maternidade; o total de dias do ano conta só a parte do afastamento dentro do ano.
- PPP: cada período usa os riscos do LTCAT (ou PGR) emitido na época, e não os riscos de hoje.

## [12.133.0] - 2026-12-22

### Adicionado
- **Equipe de agentes de IA** (Chatbot › Agentes de IA): agente **supervisor** que entende o que o cliente
  quer e passa a conversa para o agente certo da equipe (ou faz uma pergunta quando não dá para saber).
- **Habilidades do agente**: pôr e tirar etiquetas, transferir para uma fila, passar para outro agente,
  concluir o atendimento, criar e mover card no CRM, alterar e ler os dados do contato e inscrever em
  sequência. Cada uma com "quando usar" e a lista do que está liberado; o servidor bloqueia o resto.
- **Tom** (simpático, formal, direto), **tamanho da resposta** (curta, média, completa) e **quebra de textos
  longos** em várias mensagens.
- **Modo silencioso**: o agente só usa as habilidades, sem responder.
- **Histórico da IA**: cada resposta, passagem, habilidade usada, ação bloqueada e erro, com link para a conversa.
- O **Testar conversa** mostra as ações que o agente usaria, sem executá-las.

## [12.112.0] - 2026-12-22

### Adicionado
- **Segurança do Trabalho, etapa 4b:** nova tela **Afastamentos e acidentes**, com painel de afastados hoje, de quem já recebe pelo INSS (a partir do 16º dia), CATs a emitir e dias de afastamento no ano.
- Lista de quem precisa de **exame de retorno** (afastamento de 30 dias ou mais), com atalho para a Agenda de exames.
- **Acidentes com a CAT**: cadastro completo, PDF da CAT e tarefa "Emitir CAT" criada em Tarefas com o prazo legal (primeiro dia útil seguinte ou no mesmo dia em caso de óbito), concluída quando a CAT é marcada como emitida.
- **Simulador do FAP** com RAT ajustado e economia ou custo extra por mês, e relatório de afastamentos por **CNAE e capítulo da CID**.
- **PPP** em PDF na lista de funcionários, montado com o histórico de lotação, os riscos de cada período, os exames e as CATs.
- Tutorial "Afastamentos, acidentes e CAT", com vídeo.

## [12.111.0] - 2026-12-22

### Adicionado
- **Segurança do Trabalho, etapa 4a:** laudos na aba **Programas e laudos** da empresa: LTCAT, laudo de insalubridade e periculosidade, AEP e AET (NR-17), PPR e PCA, com modelos de texto, versões e renovação.
- Nos riscos, **grau de insalubridade** e anexo da NR-15 e **periculosidade** pelo anexo da NR-16. O LTCAT e o laudo de insalubridade e periculosidade trazem o quadro de conclusão por risco.
- **Código de autenticidade** gerado na emissão de cada programa ou laudo, na lista e no PDF.
- Tutorial "Laudos", com vídeo.

## [12.107.0] - 2026-12-22

### Alterado
- **Proposta comercial:** o slide de Vendas e CRM passa a citar os vários painéis (quadro, lista e calendário),
  ganho e perda com motivo, prazos, campos personalizados, relatório de vendas, automações por etapa com
  follow-up, carteira de clientes e junção de contatos duplicados. PDF refeito.

## [12.106.0] - 2026-12-22

### Adicionado
- **Taxas da maquininha** (Financeiro › Caixa e bancos): taxa por forma (crédito ou débito), bandeira e faixa de parcelas, em % e com valor fixo. No fechamento do caixa, a soma das taxas sai da conta do banco num lançamento à parte, e reabrir o caixa tira esse lançamento também.
- **Multa e juros no atraso** (Financeiro › Ajustes, novo nome da aba Aviso no WhatsApp): a multa entra uma vez, e os juros ao mês contam por dia. A lista A receber mostra "Com multa e juros" nas parcelas vencidas.
- **Ficha financeira do cliente:** mostra o que está em aberto, as vencidas com multa e juros, o maior atraso, o limite disponível, o crédito na loja, as parcelas e as últimas compras. Ela abre pelo cadastro do contato, pelo PDV (ao escolher o cliente) e pelo nome do cliente em A receber.

## [12.105.0] - 2026-12-22

### Adicionado
- **Financeiro, caixa e bancos:** nova aba com as contas da empresa (gaveta, banco e outras), com saldo inicial e saldo atual. O extrato por período mostra o saldo antes do período e o saldo a cada linha. Também traz lançamentos de entrada e saída com categoria e transferências entre contas. Conta com lançamentos é desativada, e não apagada.
- **Pagar uma conta** pergunta de qual conta saiu o dinheiro, já com a conta padrão escolhida. Desfazer o pagamento tira o lançamento do extrato.
- **Fechamento do caixa do PDV:** o dinheiro das vendas entra na conta da gaveta, e Pix, cartões e transferência entram na conta do banco escolhida. Boleto, crediário, carnê e crédito da loja ficam de fora (viram contas a receber). Devoluções em dinheiro e estornos no cartão saem como lançamentos próprios. Reabrir o caixa desfaz o lançamento, e fechar de novo não duplica.

## [12.104.0] - 2026-12-22

### Adicionado
- **Segurança do Trabalho, etapa 3b:** tela **Agenda de exames** em quadro (agendados, realizados, faltas e cancelados).
- Cada agendamento entra na **Agenda** do sistema e, se o funcionário tem WhatsApp, agenda um **lembrete no WhatsApp** para a véspera. Remarcar move os dois; cancelar apaga o lembrete que ainda não saiu.
- Botão **Agendar** nos exames vencidos ou a vencer da tela Exames.
- Tutorial "Agenda de exames", com vídeo.

## [12.103.0] - 2026-12-22

### Adicionado
- **Segurança do Trabalho, etapa 3a:** tela **Exames** com o catálogo de exames da clínica (com botão para adicionar os exames mais comuns) e a lista de exames vencidos ou que vencem em 30 dias de todas as empresas atendidas.
- Aba **PCMSO** na ficha da empresa: que exames cada cargo ou GHE faz, em que tipo de ASO e a periodicidade. Mostra a situação dos exames de cada funcionário (em dia, vencendo, vencido ou pendente); o vencimento é calculado sozinho.
- Aba **ASO**: atestado com os exames sugeridos pelo PCMSO, resultado de cada exame, médico e conclusão (apto, apto com restrição ou inapto). Emitido, fica travado e sai em PDF com os riscos, os exames e os campos de assinatura.
- Tutorial "Exames, PCMSO e ASO", com vídeo.
## [12.102.0] - 2026-12-22

### Adicionado
- **Carteira de clientes** (Configurações › Atendimento): **única** (um dono por contato, para pré-venda)
  ou **múltipla** (um dono por fila, para pós-venda), com prazo de 1 a 12 meses. O atendimento novo do
  contato vai primeiro para o dono da carteira naquela fila.
- **Carteirização automática**: quem assume o atendimento ou quem ganha o negócio no CRM vira dono do
  contato (só quando a carteira está vazia ou vencida). Carteiras vencidas são liberadas sozinhas.
- **Atendente só vê os contatos da carteira dele** (opcional, conferido no servidor). Administrador e
  supervisor veem todos.
- **Contatos duplicados** (Contatos › Duplicados): acha contatos com o mesmo telefone (com ou sem o nono
  dígito) ou e-mail e junta num só, levando conversas, negócios, tarefas, agendamentos e etiquetas.

## [12.101.0] - 2026-12-22

### Adicionado
- **Financeiro:** o item "Contas a Receber" do menu virou **Financeiro**, com as abas A pagar, A receber, Contas fixas, Categorias e Aviso no WhatsApp. O endereço antigo abre a aba A receber.
- **Contas a pagar:** lançamento com fornecedor, categoria, documento (nota, boleto ou Pix) e parcelas mensais. Totais de vencidas, de hoje, dos próximos 7 dias e do pago no mês. Pagar (com valor, data e forma), editar, cancelar e desfazer.
- **Contas fixas:** aluguel, internet e salário são lançados sozinhos todo mês no dia escolhido. Se o dia já passou, a primeira conta é lançada no mês seguinte.
- **Categorias de receita e despesa**, criadas já com sugestões. Categoria com lançamentos é desativada, e não apagada. As parcelas a receber também ganham categoria.
- **Aviso de vencimento no WhatsApp** dos administradores, uma vez por dia a partir das 8h, com as contas vencidas e as que vão vencer (antecedência de 0 a 15 dias). Comando `finance:daily`. Doc: `docs/pdv/financeiro.md`.

## [12.100.0] - 2026-12-22

### Adicionado
- **Automações por etapa do CRM** (Etapas › Automações): quando o card entra na etapa, o sistema pode
  mandar uma mensagem ao cliente, inscrever numa sequência, criar uma tarefa com prazo e pôr uma etiqueta
  no contato. Vale para cards movidos na tela, pela lista, pelos fluxos e para os criados pelo atendimento.
- **Follow-up automático**: se o card fica parado na etapa por N dias (1 a 90) e o cliente não manda nada,
  o sistema envia a mensagem da etapa uma vez. Mudar de etapa libera de novo.
- Ao sair da etapa, o cliente sai das sequências que ela iniciou. As mensagens vão pelo canal da última
  conversa do contato e aparecem em **Mensagens agendadas**.

## [12.99.0] - 2026-12-22

### Alterado
- **Proposta comercial:** o slide do PDV passa a citar orçamentos (PDF, WhatsApp e faturamento em partes), tabelas de preço, comissão por produto, consignado e o aviso automático ao cliente nas ordens de serviço. PDF refeito.

## [12.98.0] - 2026-12-22

### Adicionado
- **Segurança do Trabalho, etapa 2c:** aba **Máquinas** na ficha da empresa atendida, com o inventário de máquinas e equipamentos da NR-12 (tipo, setor, série, ano, energia, manual, capacitação dos operadores e última inspeção).
- **Não conformidades** por assunto da NR-12 e gravidade. Cada uma pode virar ação do plano de ação: concluir a ação corrige a não conformidade. A situação da máquina (adequada, com pendências ou interditada) se atualiza sozinha.
- Tutorial "Máquinas e equipamentos (NR-12)", com vídeo.

## [12.97.0] - 2026-12-22

### Adicionado
- **CRM em lista** com edição direto na célula: etapa, valor, prazo e campos personalizados.
- **Calendário** do CRM: os cards aparecem no dia do prazo; atrasados em vermelho.
- **Prazo do card** e **alerta de atraso**: o card mostra o prazo e fica vermelho quando vence; o botão
  "N atrasados" filtra só esses.
- **Campos personalizados** (botão **Campos**): texto, número, data, lista de opções ou sim/não, para o
  painel aberto ou para todos. Aparecem no card, no cadastro e na lista.
- **Relatório de vendas** do painel: ganhos e perdidos no período (7, 30, 90 dias ou 12 meses), taxa de
  ganho, ticket médio, tempo médio até fechar, motivos de perda e o que está em aberto por etapa.

## [12.96.0] - 2026-12-22

### Adicionado
- **Consignado (PDV):** botão "Consignado" no rodapé da venda manda os produtos com o cliente (revendedora, sacoleira) sem ser venda: eles saem do estoque na hora, com data do acerto e observações. Em "Consignados" (topo do PDV): filtros Com o cliente, Atrasados, Acertados e Tudo voltou; romaneio para imprimir e o cliente assinar; "Acertar no caixa" abre os produtos na venda, o operador tira o que voltou e finaliza (só o vendido é cobrado e baixado); "Tudo voltou" encerra sem venda e devolve tudo ao estoque. Doc: `docs/pdv/consignado.md`.

## [12.95.0] - 2026-12-22

### Adicionado
- **Segurança do Trabalho, etapa 2b:** aba **Programas** na ficha da empresa, com PGR, PGRTR (rural), PAE, declaração de ausência de risco e levantamento preliminar de perigos. O texto vem de um modelo editável por seções; a matriz, o inventário de riscos e o plano de ação entram sozinhos.
- **Emitir** grava o inventário e o plano daquele dia no documento, que não muda mais. **Renovar** cria a próxima versão com o texto da anterior; vencidos e a vencer em 60 dias aparecem em destaque.
- PDF com capa e logo da conta, histórico de revisões e assinatura do responsável técnico; o rascunho sai com a marca RASCUNHO.
- Tutorial "Programas (PGR, PGRTR e PAE)", com vídeo.
## [12.94.0] - 2026-12-22

### Adicionado
- **Vários painéis no CRM** (botão **Painéis**): cada painel tem as próprias etapas e é de **vendas**
  (valor, ganho e perda) ou de **gestão** (processos como entregas, suporte e implantação, sem valor).
  Dá para criar, renomear, **duplicar** (copia as etapas) e mandar para a lixeira.
- **Ganhar e perder**: botões no card; ao perder, escolha o motivo (com cadastro rápido) e uma
  observação. Abas **Em aberto, Ganhos, Perdidos e Todos**; os indicadores usam o que foi ganho de fato.
- **Comemoração** com confete ao ganhar um negócio.
- **Perda automática**: no painel de vendas, cards parados há 7, 15, 30, 45, 60 ou 90 dias viram
  perdidos com a observação "Sem movimentação há N dias".
- **Lixeira de 30 dias** para cards e painéis, com **Restaurar**; depois disso somem de vez.
- Fluxos: o bloco do CRM mostra as etapas com o nome do painel e abre um card novo quando o anterior do
  contato já foi ganho, perdido ou está na lixeira.

### Alterado
- Empresas que já usavam o CRM ganham o painel "Funil de vendas" com as etapas que já tinham. Cards
  criados automaticamente pelo atendimento entram na primeira etapa do primeiro painel de vendas.

## [12.93.0] - 2026-12-22

### Adicionado
- **Avisos automáticos por situação do pedido (PDV):** em Configurações do caixa › Avisos de cada situação do pedido, o administrador escolhe em quais situações (Aberta, Em andamento, Aguardando peças, Pronta, Entregue) o cliente recebe a mensagem no WhatsApp sozinho, com texto próprio e os campos `{nome}`, `{numero}`, `{equipamento}`, `{valor}` e `{situacao}`. Cada mudança de situação gera o evento `order.status_changed` para webhooks e n8n. Doc: `docs/pdv/situacoes-do-pedido.md`.
- **Faturamento do orçamento em partes:** ao finalizar a venda de um orçamento com menos itens ou quantidades, ele fica "Faturado em parte" com só o que falta (o desconto geral já usado sai do restante) e pode virar outras vendas; quando tudo é vendido, vira venda. A lista mostra as vendas já geradas.

## [12.92.0] - 2026-12-22

### Adicionado
- **Segurança do Trabalho, etapa 2a:** **matriz de risco** configurável em Segurança do Trabalho › Matriz de risco (2 a 10 níveis de probabilidade e severidade, nota P × S ou P + S, faixas com nome e cor, uma matriz padrão e outra por empresa, se quiser).
- **Inventário de riscos** na ficha da empresa (aba Riscos): perigo ou agente por setor, GHE ou cargo, exposição, avaliação qualitativa ou quantitativa (técnica, instrumento, valor medido e limite), código do eSocial, atividade especial, medidas de controle, EPC e EPI. O nível sai clicando na matriz e é calculado pelo servidor.
- **Plano de ação** (aba Plano de ação): medidas pela hierarquia da NR-1, com responsável, prazo e atrasadas em destaque. A ação pode virar tarefa em Tarefas: concluir uma conclui a outra.
- Tutoriais "Inventário de riscos e plano de ação" e "Matriz de risco", com vídeo.
## [12.91.0] - 2026-12-22

### Adicionado
- **Sequências** (Disparo em massa › Sequências): mensagens em etapas para cada contato, com intervalo
  entre as etapas (minutos, horas ou dias), mensagem ou fluxo do robô em cada etapa, horário e dias de
  envio, parada quando o cliente responde e opção de recomeçar no fim (no mínimo um dia depois).
- Inscrição por contatos escolhidos, por etiqueta, pelo bloco **Inscrever em sequência** do fluxo e pela
  API (`GET /api/v1/sequencias`, `POST /api/v1/sequencias/{id}/inscrever`).
- WhatsApp oficial: cada etapa pode ter um modelo aprovado para quem está fora da janela de 24 h; sem
  modelo, a etapa falha para esse contato com o motivo e não conta como enviada.
- Acompanhamento: contagem por situação (em andamento, concluiu, respondeu, falhou), envios por etapa e
  lista de inscritos com a etapa atual, o próximo envio e o botão **Tirar**.
- Manual: Sequências e Mensagens agendadas (conversa, CRM, fluxo, painel) com capturas novas.

## [12.90.0] - 2026-12-22

### Adicionado
- **Tutoriais de vendas (22):** CRM e funil, PDV (nova venda, pré-venda e aprovação de desconto, recebimento da pré-venda, atalhos/espera/favoritos, ordem de serviço, caixa, devolução e troca, maquininha e conciliação, relatório, configurações do caixa e permissões), nota fiscal da venda, produtos e variações, ajuste/inventário/etiquetas, entrada de nota (XML), lojas e transferência, reposição e pedidos de compra, reservas e devolução de compra, mesas e comandas, cozinha, delivery, contas a receber e relatórios fiscais. Todos com texto, imagens e vídeo legendado gravado no sistema.
- **Banco de demonstração:** produtos de cafeteria que vão para a cozinha (mesas, cozinha e delivery) e parcelas de crediário (contas a receber).

### Corrigido
- **Janelas de texto no lugar do aviso do navegador:** cancelar nota, carta de correção, criar/renomear loja e motivo de cancelamento no delivery e no PDV agora abrem uma janela do sistema, com mínimo de letras quando a SEFAZ exige.
- **Busca de produtos sem acento:** "cafe" encontra "Café" no PDV, mesas, delivery, catálogo, inventário e etiquetas.
- **Venda nova:** o título provisório "Venda #123456" passa a ser o número oficial da venda ao salvar.
- **Relatórios fiscais:** vendas canceladas deixam de entrar no total vendido e no imposto estimado; formas de pagamento aparecem em português (antes "pix_manual", "credit_installments") e o gráfico de vendedores mostra o nome de todos.

## [12.89.0] - 2026-12-22

### Adicionado
- **Tabelas de preço (PDV):** em Configurações do caixa › Tabelas de preço, o administrador cria tabelas (ex.: Revenda, Atacado) com ajuste em % sobre o preço do produto, preço próprio por produto e os clientes da tabela (um cliente por tabela). Ao escolher o cliente na venda, os produtos entram pelo preço da tabela e aparece a etiqueta "Tabela: nome"; se a promoção do produto for mais barata, vale a promoção. O servidor aceita o preço da tabela sem a permissão de alterar preço. Doc: `docs/pdv/tabelas-de-preco.md`.
- **Comissão por produto:** campo "Comissão do vendedor neste produto (%)" no cadastro do produto (aba Financeiro). No Relatório de vendas, a comissão soma a % do produto nos produtos que têm comissão própria e a % do vendedor no resto, considerando desconto e devoluções.

## [12.88.0] - 2026-12-22

### Adicionado
- **Agendar mensagem pela conversa e pelo card do CRM:** "Agendar mensagem" no menu ⋮ da conversa e botão de calendário no card do CRM, com datas rápidas (em 1 hora, amanhã às 9h, em 3 dias, próxima segunda, em 30 dias), escolha do canal, texto com {{nome}} e {{primeiro_nome}}, resposta rápida ou um fluxo do robô.
- **Agendar um fluxo do robô:** no horário, o fluxo escolhido começa na conversa do contato, mesmo desligado em Fluxos do robô.
- **Painel de Mensagens agendadas:** busca por contato ou mensagem, filtro por canal, aba Canceladas, cancelar várias de uma vez e reagendar (também as que falharam ou foram canceladas).
- **Indicador no card do CRM:** azul quando há mensagem agendada, laranja quando falhou e cinza quando já foi enviada.

## [12.86.0] - 2026-12-22

### Adicionado
- **Segurança do Trabalho, etapa 1b:** empresa atendida com **grupo econômico** (filtro na lista) e **terceirizada** (escolhe a empresa contratante; a ficha da contratante lista quem a atende).
- **Histórico de lotação do funcionário:** cada mudança de unidade, setor, cargo ou GHE fecha o período anterior e abre outro, gravado pelo servidor; a janela do funcionário mostra os períodos. Cadastro que aparece no histórico não é excluído.
- **Importar funcionários pelo XML do eSocial:** o botão Importar aceita, além da planilha, um ou mais XML de admissão (S-2200) ou de início de trabalhador sem vínculo (S-2300).
- **Dimensionamento do SESMT (NR-4) e da CIPA (NR-5):** nova aba "SESMT e CIPA" na ficha da empresa, pelo grau de risco e pelos funcionários da empresa e de cada unidade.
- Tutoriais de empresas atendidas e de funcionários atualizados, com vídeo.


## [12.85.1] - 2026-12-22

### Documentação
- Manual: tempo de segurança, encaminhar, transcrever áudio, "Enviar e encerrar", nota em atendimento encerrado e ações em massa, com capturas em `docs/screenshots/atendimento/`.
- Proposta comercial (HTML, Markdown e PDF) com as novidades do atendimento.
## [12.85.0] - 2026-12-22

### Adicionado
- **NFS-e pelo emissor nacional, sem provedor:** no "SEFAZ direto", a nota de serviço vai à Sefin Nacional com o certificado A1 da própria empresa. O sistema monta a DPS (leiaute 1.01), assina, valida no schema oficial e envia; guarda o XML da NFS-e e o DANFSe oficial. Cancelamento por evento assinado. Resposta perdida vira consulta da DPS antes de reenviar, para a nota não sair duas vezes. A competência é o dia do serviço.
- **Configurações › Fiscal:** inscrição municipal, código de tributação nacional, código municipal, série e próximo número da DPS e alíquota do ISS (fora do Simples).

### Corrigido
- Serviço na NFS-e não pede mais NCM no cadastro do produto (vale também para a Webmania).

## [12.84.0] - 2026-12-22

### Adicionado
- **Orçamentos no PDV:** botão "Orçamento" no rodapé da venda guarda a venda da tela como orçamento, com validade em dias e observações para o cliente, sem mexer no estoque nem no caixa. Botão "Orçamentos" no topo do PDV lista os orçamentos (abertos, enviados, aprovados, vencidos e que viraram venda) com envio pelo WhatsApp, impressão ou PDF, aprovado/recusado e cancelar. "Abrir na venda" leva o orçamento para a tela: ao finalizar (ou quando o caixa fechar a pré-venda) ele vira venda; salvar de novo cria a versão seguinte com o mesmo número. Doc: `docs/pdv/orcamentos.md`.

## [12.82.0] - 2026-12-22

### Adicionado
- **Ações em massa nos atendimentos:** em Relatórios › Exportar, o administrador filtra atendimentos por situação, fila, canal e período, vê quantos são e pode exportar as mensagens em um arquivo .zip (um .txt por atendimento, até 500 por vez) ou encerrar todos de uma vez (até 5.000), sem despedida e sem pesquisa de satisfação.
- **Código de confirmação por e-mail:** encerrar em massa exige um código de 6 dígitos enviado ao e-mail do administrador, válido por 10 minutos, com até 5 tentativas e uso único.

## [12.81.0] - 2026-12-22

### Adicionado
- **Enviar e encerrar (atendimento oculto):** novo botão ao lado de Enviar na conversa. A mensagem sai e o atendimento encerra na hora, sem mensagem de despedida e sem pesquisa de satisfação; a conversa só volta para a fila se o cliente responder. O motivo fica registrado como "Atendimento oculto".
- **Nota interna em atendimento encerrado:** com o cadeado ligado, dá para anotar em conversas já encerradas (nas duas telas de conversa).

### Corrigido
- **Nota interna não assume a conversa:** escrever uma nota num atendimento novo (sem ninguém) não faz mais o atendente assumir a conversa; só uma resposta ao cliente assume.

## [12.80.0] - 2026-12-22

### Adicionado
- **Nota fiscal direto na SEFAZ, sem provedor:** novo provedor "SEFAZ direto" em Configurações › Fiscal. O sistema monta o XML da NFC-e e da NF-e (leiaute 4.00 com a reforma tributária), valida no schema oficial, assina com o certificado A1 da própria empresa e envia aos web services oficiais e gratuitos da SEFAZ do estado. DANFE e DANFCE gerados pelo sistema, com a logo da nota. Consulta, cancelamento, carta de correção (NF-e) e inutilização também direto na SEFAZ.
- **Certificado digital A1:** quadro em Configurações › Fiscal para enviar o .pfx e a senha (guardados criptografados, nunca voltam para a tela), com titular, validade, aviso de vencimento e "Testar conexão com a SEFAZ". Certificados com criptografia antiga são convertidos sozinhos.
- **Contingência offline da NFC-e:** se a SEFAZ não responder na venda, a NFC-e sai em contingência com DANFCE e QR Code, e o reenvio automático a transmite quando a SEFAZ voltar.
- **Numeração própria:** um número por venda e modelo, reaproveitado no reenvio (sem pular nem repetir); resposta perdida e duplicidade viram consulta pela chave. Série e próximo número da NF-e e alíquota de ICMS (regime normal) na tela.
- **NF-e para outro estado:** CFOP 5xxx vira 6xxx e o código IBGE da cidade do cliente vem do CEP.
- **CEP da empresa** no cadastro fiscal.
- Doc: seção "SEFAZ direto" em `docs/pdv/nota-fiscal.md`.

## [12.78.1] - 2026-12-22

### Documentação
- **Proposta comercial:** o slide do PDV cita o Pix com QR Code no caixa, a câmera do celular como leitor, a pré-venda e a aprovação de desconto pelo gerente; PDF refeito.

## [12.78.0] - 2026-12-22

### Adicionado
- **Pré-venda (PDV):** botão "Pré-venda" para o vendedor montar a venda sem caixa aberto (até pelo celular) e clicar em "Enviar ao caixa". O caixa recebe em Vendas em espera, com aviso na tela, e clica em "Receber" para cobrar. Só um caixa consegue receber a mesma pré-venda; o estoque só sai quando a venda fecha.
- **Aprovação de desconto pelo gerente:** quando o operador passa do limite de desconto, o PDV oferece "Pedir aprovação". O gerente (administrador ou quem dá desconto sem limite) aprova no botão "Descontos para aprovar" ou pelo link que chega no WhatsApp, e a venda fecha sozinha. A aprovação vale uma vez, para aquele operador, até o valor aprovado e por 30 minutos.

## [12.77.0] - 2026-12-22

### Adicionado
- **Módulo Segurança do Trabalho (opcional, etapa 1: cadastros):** nova seção do menu, liberada por plano ou por empresa. Painel com números e pendências de cadastro; empresas atendidas (CNPJ, CPF, CAEPF ou CNO conferidos, CNAE, grau de risco, endereço pelo CEP, médico coordenador do PCMSO e responsável pelos registros ambientais); ficha da empresa com unidades, setores, cargos (CBO e descrição das atividades) e GHE; funcionários com matrícula, admissão, situação e importação de planilha (.xlsx ou .csv, com prévia dos erros); profissionais responsáveis com conselho e registro. Regras no servidor: documentos validados, vínculos só dentro da mesma empresa e da mesma conta, e cadastro em uso não pode ser excluído. Doc: `docs/sst/modulo.md`.
- **CNPJ alfanumérico** (formato novo da Receita) aceito nos cadastros de Segurança do Trabalho.
- **Módulos opcionais nos planos:** um módulo marcado como opcional fica desligado em planos que ainda não configuraram módulos, sem mudar o que os outros módulos já liberam.
- **Tutoriais de Segurança do Trabalho (3):** painel e empresas atendidas, funcionários e profissionais, com vídeo e legenda.

### Corrigido
- **Planos › Módulos Habilitados:** desmarcar um módulo num plano sem configuração salva desligava também os outros; agora o plano grava todos os módulos explicitamente.

## [12.76.0] - 2026-12-22

### Adicionado
- **Transcrever áudio:** cada áudio da conversa ganhou o botão "Transcrever"; o texto aparece embaixo do áudio para todos da equipe. Usa a chave da OpenAI (modelo `gpt-transcribe`) ou da Groq (`whisper-large-v3-turbo`) cadastrada em Configurações › IA.
- **Transcrição automática:** em Configurações da empresa, "Transcrever áudios recebidos" transcreve sozinho todo áudio que o cliente manda.
- Só são transcritos arquivos guardados no próprio servidor, até 25 MB, respeitando quem pode ver a conversa.

## [12.73.1] - 2026-12-22

### Corrigido
- **Super admin sem o papel de administrador da empresa** voltava ao painel ao abrir Configurações da empresa e outras telas da empresa; agora abre todas, como o menu mostra.
- **Revenda › Abrir painel › Entrar:** o super admin entra de fato na empresa-cliente escolhida (antes ficava na empresa que estava selecionada).
- **WebChat no menu do administrador** some quando o plano da empresa não inclui o módulo, como os outros itens.

## [12.73.0] - 2026-12-22

### Adicionado
- **Pix do caixa (PDV):** em Configurações do caixa, a empresa informa a chave Pix, o nome e a cidade. No pagamento "Pix (manual)" aparece "Mostrar QR Code do Pix" com o valor da venda (copia e cola e imprimir), e há um QR Code fixo, sem valor, para imprimir e deixar no balcão. O código segue o padrão do Banco Central.
- **Câmera como leitor de código de barras:** botão de câmera na busca de produtos do PDV e na contagem de estoque (cada leitura soma 1). Funciona no Chrome e no Edge, inclusive no celular Android.
- **Teclas de atalho da empresa:** em Configurações do caixa, cada ação do PDV (ajuda, finalizar, cliente, desconto, produto, espera, pagamento etc.) pode usar qualquer tecla de F1 a F12; a ajuda (F1 por padrão) mostra as teclas escolhidas.

### Alterado
- **PDV:** o botão "Cashback e balança" virou "Configurações do caixa". Doc: `docs/pdv/caixa-rapido.md`.

## [12.72.0] - 2026-12-22

### Adicionado
- **Tempo de segurança no envio:** em Configurações da empresa dá para escolher de 5 a 60 segundos de espera antes de a mensagem do atendente sair. Enquanto o contador corre, a própria mensagem mostra "Envia em Xs" e o botão "Cancelar envio"; a mensagem cancelada fica marcada como "Envio cancelado" e nunca chega ao cliente.
- **Juntar mensagens seguidas:** com o tempo de segurança ligado, textos que o atendente manda em sequência na mesma conversa saem numa mensagem só (cada texto novo reinicia a contagem). Arquivos e respostas citadas continuam saindo separados.
- **Encaminhar mensagem:** novo item "Encaminhar" no menu da mensagem; busca o contato pelo nome e copia texto e arquivo para uma conversa aberta dele, saindo pelo canal daquela conversa. Notas internas não são encaminhadas.
- **Velocidade do áudio:** o player de áudio da conversa ganhou o botão 1x / 1,5x / 2x.

## [12.71.1] - 2026-12-22

### Documentação
- **Capturas de todas as telas refeitas** com o menu novo (Minha empresa, Configurações do sistema, Revenda) e a galeria do manual.
- **Manual:** Revenda no super admin e o grupo Minha empresa explicados.
- **Proposta comercial:** o slide de revenda fala dos revendedores (clientes, planos, divisão automática e carteira) e mostra a tela Revenda; PDF regerado.
- **Banco de demonstração:** a Loja do Centro é empresa parceira e a Pet Feliz é cliente dela, para as capturas e os tutoriais mostrarem a revenda.

## [12.71.0] - 2026-12-22

### Adicionado
- **Revenda no super admin** (menu Gestão › Revenda, `/admin/revenda`): lista das empresas parceiras com clientes (usados / limite), taxa da plataforma, modo de recebimento, saldo da carteira e situação. Botões para tornar uma empresa parceira (com limite e taxa), editar, desligar a revenda e **Abrir painel**, que mostra ao super admin os clientes, planos, faturas e a carteira do parceiro, com o ajuste manual de saldo (antes essa opção existia, mas nenhuma tela levava até ela).

### Corrigido
- **Faturas aberta por um atendente:** o quadro do Pix Automático só aparece para o administrador, e a tela não pede mais ao servidor um dado que o atendente não pode ver (erro 403 escondido).

## [12.70.0] - 2026-12-22

### Corrigido
- **Telas que existiam mas não apareciam no menu:**
  - Super admin: novo grupo **Minha empresa** com **Configurações da empresa** (atendimento, perfis de acesso, feriados, motivos de encerramento, Sua marca, fiscal) e **Central de ajuda**, e o item **Configurações do sistema** (e-mail SMTP, boas-vindas, verificação em duas etapas obrigatória) no grupo Sistema.
  - Administrador da empresa: **Privacidade** (LGPD) em Administração e **WebChat** em Integrações.
  - No painel do super admin, o atalho "Secrets de Pagamento" passou a se chamar **Configurações do sistema**, que é a tela que ele abre.
- **Busca da barra de cima (Ctrl+K):** acha todas as telas do menu da pessoa pelo nome, e não só cinco. Itens repetidos saíram, e "Relatórios de Agentes" só aparece para quem abre essa tela.

## [12.69.0] - 2026-12-22

### Adicionado
- **Tutoriais do sistema na Central de Suporte:** aba "Tutoriais do sistema" com busca (ignora acentos) e categorias. Cada tutorial tem o texto com imagens reais e o mesmo passo a passo em vídeo gravado no próprio sistema, com legendas em português ligadas por padrão. Cada pessoa vê só os tutoriais das telas a que tem acesso (mesmas regras do menu).
- **Botão "?" na barra de cima:** abre o tutorial da tela atual sem sair dela; página própria em `/support/tutorial/<tutorial>` com "Abrir esta tela" e "Próximo".
- **Primeiros tutoriais (16):** conhecendo o sistema, meu perfil, atender uma conversa, encaminhar/pausar/resolver, nova conversa, filtros e ações em lote, painel do contato, quadro de tickets, ações da mensagem, página do atendimento, chamadas, contatos, filas, canais, configurar canal e chat interno.
- **Baixar vídeo e legenda** em cada tutorial (MP4 e VTT), e `docs/ferramentas/videos-youtube.cjs`, que gera os vídeos com a legenda gravada na imagem, prontos para o YouTube.
- **Verificação no CI:** `docs/ferramentas/verificar-tutoriais.cjs` falha se uma tela nova ficar sem tutorial (as que ainda faltam estão em `docs/tutoriais/pendentes.txt`), se faltar vídeo, legenda ou imagem, ou se o tutorial mostrar uma tela a um perfil que não tem acesso a ela.
- **Gravador dos vídeos:** `BANCO_DEMO=1 node docs/ferramentas/gravar-tutoriais.cjs` recria o banco de demonstração e regrava vídeos, legendas e imagens a partir dos roteiros em `docs/ferramentas/roteiros/` (recusa rodar em produção).
- **Banco de demonstração:** administradora da empresa (`gerente@demo.omniflow`), canal WhatsApp com chamadas de exemplo.

### Corrigido
- **Filas:** o botão Criar/Atualizar ficava fora da tela em monitores baixos (a janela agora rola) e clicar no nome do membro também marca a caixa.
- **Tema:** o botão de tema ganhou nome para leitores de tela.

## [12.68.0] - 2026-12-22

### Adicionado
- **Pix Automático do plano (Asaas):** em Faturas, o administrador paga a fatura aberta por um QR Code que também autoriza, no app do banco, as próximas cobranças. A partir daí as renovações são pagas sozinhas: o sistema cria a cobrança na autorização de 3 a 13 dias antes do vencimento. Cancelamento no mesmo quadro ou no banco. Avisos do Asaas (ativada, cancelada, recusada, expirada) atualizam o quadro. Doc: `docs/pagamentos/pix-automatico.md`.

## [12.67.0] - 2026-12-21

### Adicionado
- **CBS e IBS na nota fiscal (Focus NFe):** ao emitir NFC-e ou NF-e no regime regular, cada item leva situação tributária, classificação, base, alíquotas e valores de CBS, IBS estadual e IBS municipal, com os totais da nota. Quem calcula é a calculadora oficial da Receita. Simples Nacional e MEI ficam de fora. Se a calculadora não responder, a nota sai como antes.
- **Sua marca:** botão "Enviar à nota" para mandar a logo ao provedor fiscal depois de ativar a emissão, e aviso quando a emissão está desligada.

## [12.66.0] - 2026-12-21

### Adicionado
- **Sua marca (Configurações › Empresa):** a empresa envia a própria logo e a equipe dela passa a ver a logo e o nome da empresa no menu, na barra de cima e na aba do navegador. Vale só para as contas daquela empresa; quem não põe logo segue com a marca do sistema.
- **Login com a marca da empresa:** endereço `/entrar/{empresa}` com a logo e o nome dela (só para empresa ativa com logo; sem a aba de criar conta).
- **Logo na nota fiscal:** ao salvar a logo, o sistema manda um PNG de até 200x200 para o cadastro da empresa na Focus NFe (DANFE/DANFCE). Se o token não puder mudar o cadastro, avisa como colocar a logo no painel do provedor. O comprovante não fiscal já usa a mesma logo.
- **Logo própria da nota fiscal:** campo "Logo da nota fiscal" em Sua marca (`tenants.fiscal_logo_url`). Vazio, a nota usa a logo da empresa.

## [12.65.1] - 2026-12-21

### Alterado
- **Manual e proposta comercial:** capturas de todas as telas refeitas com o design novo (`docs/screenshots`, galeria do manual). A proposta ganhou a página "Fluxos do robô" e foi regerada em PDF (versão 12.65 na capa).

### Corrigido
- **Chat Interno** não abria ("Algo deu errado") quando um atendente estava em pausa: o indicador de presença agora entende "Em pausa" e qualquer estado novo.
- **Assistente de configuração** e teste dos **Agentes de IA** quebravam no Chrome mais novo, em que rolar até a última mensagem devolve uma promessa.

## [12.65.0] - 2026-12-21

### Adicionado
- **Fluxos do robô, integrações:** novo grupo "Integrações" no editor.
  - **Webhook (n8n, Make…):** POST com contato, atendimento e variáveis em JSON (ou GET). Saídas "Deu certo" e "Falhou". Um campo da resposta (ex.: `data.status`) pode virar variável do fluxo. Só endereços públicos, sem seguir redirecionamento, 10 s de limite.
  - **Pergunta à IA:** manda um pedido aos provedores de IA da empresa, guarda a resposta numa variável e, se marcado, envia ao cliente.
  - **Oportunidade no CRM:** cria a oportunidade do contato na coluna escolhida (com valor) ou move a que já existe.
  - **Anotação no contato:** grava uma anotação (com variáveis) no contato.
  - **Agendar mensagem:** agenda uma mensagem para daqui a X minutos pelo mesmo canal (aparece em Mensagens agendadas).
  - **Pesquisa de satisfação**, **Criar tarefa** e **Formulário do WhatsApp** (WhatsApp Flows) como blocos.
  - **Pergunta** valida a resposta (e-mail, telefone, CPF, CNPJ, número; na terceira tentativa chama um atendente) e salva também em telefone ou campo personalizado do contato.
  - No menu, "menu", "voltar" ou "0" voltam ao começo do fluxo.

### Alterado
- **Menus dos canais viraram fluxos:** a tela antiga de menu (Canais › Configurar › Menus) saiu. Na atualização, cada menu ligado é convertido num fluxo "Menu do canal …" com o mesmo comportamento (submenus, filas, atendente, mensagens, arquivos, coleta de dados, etiquetas, tarefas, webhook, IA, avaliação, formulário, encerrar) e o menu antigo fica desligado; os dados continuam no banco. A fila sem texto no bloco usa a mensagem de direcionamento da fila e avisa quando a fila está fora do horário.

## [12.64.0] - 2026-12-21

### Adicionado
- **Fluxos do robô, roteamento:** blocos novos no editor.
  - **Horário:** dias da semana e faixa de horas, com saídas "Dentro do horário" e "Fora do horário". Usa o fuso da empresa e os feriados cadastrados contam como fora do horário.
  - **Ir para outro fluxo:** a conversa continua no Início de outro fluxo da empresa (sub-fluxo). O fluxo chamado pode ficar desligado e só rodar quando chamado.
  - **Transferir para IA:** passa a conversa para um agente de IA (Chatbot › Agentes de IA), com mensagem opcional.
  - **Desligar robô:** nenhum robô (fluxo, menu do canal ou IA) responde mais o contato; a conversa vai direto para a equipe (o bloco encerra o fluxo e distribui o atendimento). No painel do contato, em Atendimentos, a linha "Robô" liga de novo (coluna `contacts.bot_disabled`).
  - **Condição por etiqueta:** "contato tem a etiqueta" e "contato não tem a etiqueta", para separar públicos (ex.: clientes VIP).

## [12.63.0] - 2026-12-21

### Adicionado
- **Menu lateral:** grupo "Fixados" no topo (a estrela ao passar o mouse fixa ou solta qualquer tela) e contador de conexões ao lado de Canais (conectadas / total).
- **Barra de cima:** botão "Nova conversa" em todas as telas e status do atendente no menu da conta: "Pausar (não receber novos)" e "Ficar online". Em pausa, a distribuição automática não entrega atendimentos novos; a bolinha do avatar fica âmbar.
- **Lista de atendimentos:** filtros Individuais, Grupos e Robô (conversas ainda sem fila e sem atendente), com contadores.
- **Carteira do atendente:** no painel do contato, o administrador escolhe o atendente dono do cliente. Atendimento novo desse cliente vai primeiro para ele, se estiver online e livre na fila; senão segue o rodízio normal (coluna `contacts.owner_id`).
- **LGPD, esconder dados do cliente:** em Configurações › Atendimento, "Esconder telefone e e-mail dos atendentes". O servidor manda só os 4 últimos números e a primeira letra do e-mail para atendentes (também dentro do atendimento) e não deixa a máscara sobrescrever o valor real. Administradores veem tudo (`tenants.hide_contact_data`).
- **Aniversário da equipe:** data de aniversário em Meu perfil; no dia, a equipe recebe o aviso no sino (`profiles.birth_date`).
- **Perfis de acesso:** em Configurações › Usuários, a empresa cria perfis (ex.: "Vendas", "Financeiro") marcando as telas liberadas e escolhe o perfil de cada atendente ou supervisor. O menu esconde as outras telas e o endereço direto mostra "Esta tela não está liberada para você". Administradores da empresa sempre veem tudo; o atendente não troca o próprio perfil (tabela `access_profiles`, coluna `profiles.access_profile_id`). O bloqueio é de telas; o que cada papel pode gravar continua nas regras do servidor.

### Alterado
- **Super Admin repaginado:** Empresas e Usuários viram tabelas com busca, filtros (situação, papel e empresa) e ações no menu ⋯; textos em português ("Empresas", "Admin da empresa", "Atendente").
- Selo de situação único (`StatusBadge`) com cor que diz o estado: verde ativo/conectado, azul em teste, âmbar atenção, vermelho erro, cinza inativo. Usado em Empresas, Usuários, Todos os canais e gateways de pagamento.
- Títulos das telas no mesmo padrão: sem quadrado em degradê, sem letra em degradê e sem seta de voltar repetida nas telas do menu (Faturas, Comprovantes, Receita, Webhooks recebidos, Web Chat, Configurar canal); títulos grandes padronizados.

## [12.62.0] - 2026-12-21

### Adicionado
- **Fluxos do robô, novos blocos:** Localização (nome, endereço e coordenadas), Cartão de contato, Cobrança Pix (chave, tipo e nome de quem recebe) e Esperar (o fluxo continua sozinho depois de X minutos; se um atendente assumir antes, o robô para).
- **Menu de opções com botões ou lista:** cada menu escolhe entre texto numerado, botões (até 3) ou lista (até 10). O clique volta com o id da opção e segue pela saída certa. Conexão sem botões ou lista recebe as opções numeradas.
- Comando `flows:resume` (de minuto em minuto no agendador) retoma as conversas do bloco Esperar.
- IA: Claude Sonnet 5.6, Claude Opus 5.6 e Claude Fable 5.2 no catálogo. Sonnet e Opus 5.5 passam sozinhos para a 5.6 (migração 000068); o padrão da Anthropic agora é `claude-sonnet-5-6`.

### Corrigido
- Fluxos: clique em botão ou lista com título longo (cortado em 20 ou 24 caracteres) é reconhecido; lista com mais de 10 opções vai como texto numerado.
- Messenger e Instagram: figurinha recebida chega como figurinha (a Meta passou a mandar o tipo `sticker` em 30/08/2026), e não mais como documento.

## [12.61.0] - 2026-12-21

### Adicionado
- **Fluxos do robô** (menu Atendimento › Fluxos do robô): editor visual em que a conversa é desenhada com blocos ligados por setas. Blocos: Início, Mensagem, Arquivo ou mídia, Pergunta (guarda a resposta numa variável e, se quiser, no nome ou e-mail do contato), Menu de opções (uma saída por opção e outra para quando o cliente não entende 3 vezes), Condição (se), Transferir para fila, Transferir para atendente, Etiquetar contato e Encerrar atendimento (com motivo).
- No editor: Desfazer, Organizar (arruma os blocos em camadas), Importar e Exportar em JSON, avisos de blocos soltos ou incompletos, escolha das conexões e do gatilho (todo atendimento novo ou palavras-chave) e número de teste (enquanto preenchido, o fluxo só responde a esse número).
- Lista de fluxos com situação, número de blocos e conversas, duplicar e apagar. "Trazer menu de uma conexão" transforma o menu atual de uma conexão em fluxo (rascunho).
- Variáveis nas mensagens: `{name}`, `{first_name}`, `{greeting}` (bom dia/boa tarde/boa noite), `{protocol}`, `{email}`, `{phone}`, campos personalizados e as criadas no fluxo.
- Servidor: `App\Services\Flows\FlowRunner` segue o desenho (tabelas `flows` e `flow_sessions`, que já existiam). Fluxo ativo da conexão tem a vez; sem fluxo, vale o menu da conexão como antes. Quando um atendente assume, o robô sai da conversa.

### Segurança
- Dependências de desenvolvimento atualizadas (`npm audit fix`: vite e semver).

## [12.60.0] - 2026-12-21

### Adicionado
- **Carência pós-atendimento** (Configurações da empresa › Configurações de Atendimento): se o cliente voltar a escrever até X minutos depois do encerramento, o mesmo atendimento reabre com quem atendeu, sem passar de novo pelo robô e pela fila. Não vale para o chat do site nem para grupos. Vazio = desligada.
- **Horário da fila** (Filas › ícone de calendário): cada fila tem o seu horário (mesmo formato do horário do canal). Quem for direcionado pelo menu para uma fila fechada fica sabendo que o setor está fora do horário e que a resposta vem quando abrir.
- **Feriados** (Configurações da empresa): datas avulsas ou que repetem todo ano. No feriado, o atendimento automático responde com a mensagem de fora do horário de cada canal.
- Migração 000067: `tenants.reopen_grace_minutes`, `queues.business_hours` e tabela `holidays`.

## [12.59.0] - 2026-12-21

### Adicionado
- **Pausar atendimento** (Atendimentos › ⋮ Mais ações › Pausar/Retomar): o atendimento pausado mostra a etiqueta "Pausado", não passa por transbordo nem é encerrado por inatividade e volta sozinho quando o cliente responde.
- **Motivos de encerramento cadastráveis** (Configurações da empresa › Configurações de Atendimento): a empresa cadastra os próprios motivos, que aparecem como atalhos no Resolver. Sem cadastro, ficam os motivos sugeridos.
- **Exigir motivo ao resolver**: com a chave ligada, o botão Resolver só encerra depois de escolher ou escrever o motivo.
- Migração 000066: tabela `close_reasons`, `tenants.require_close_reason` e `tickets.paused_at`.

## [12.58.0] - 2026-12-21

### Adicionado
- **Quem vê os atendimentos** (Configurações da empresa › Configurações de Atendimento):
  - **Todos veem todos** (padrão, como antes).
  - **Atendente vê os seus, os das filas dele e os sem fila.**
  - **Atendente vê só os seus e os que esperam nas filas dele** (para poder aceitar).
  - Administrador e supervisor sempre veem todos. A regra vale na lista, no link direto, no tempo real e nas mensagens, e é conferida no servidor.
- **Conexões por usuário** (Usuários › Editar › Conexões que atende): marcadas, o atendente só vê as conversas dessas conexões. Nenhuma marcada = todas. O atendimento que já é dele continua visível.
- Migração 000065: `tenants.ticket_visibility` e tabela `user_channels`.

## [12.57.0] - 2026-12-21

### Adicionado
- **Transbordo da fila.** Em Filas › Editar (com Rodízio ou Menor carga), o campo **Transbordo (minutos offline)** liga a regra: se o responsável ficar offline por esse tempo e a última mensagem for do cliente, o atendimento passa para outro membro online da fila. Fica uma nota interna na conversa dizendo de quem para quem passou. Vazio = desligado.
  - Roda a cada minuto (`php artisan tickets:overflow`, já no agendador).
  - Migração 000064: `queues.overflow_minutes`.

## [12.56.0] - 2026-12-21

### Adicionado
- **Distribuição automática por fila.** Em Filas › Editar, o campo **Distribuição** escolhe:
  - **Manual (quem aceitar)**: como era antes, o atendimento espera alguém clicar em Aceitar.
  - **Rodízio**: um atendimento para cada membro online da fila, em sequência.
  - **Menor carga**: vai para o membro online com menos atendimentos abertos (empate segue o rodízio).
  - **Limite por atendente** (opcional): quem chegou ao limite de atendimentos abertos não recebe mais até liberar.
  - Vale para conversas novas que nenhum robô/IA atendeu e para atendimentos transferidos para a fila sem atendente. Sem ninguém online, o atendimento espera na fila e o cliente recebe a posição, como antes.
  - Migração 000063: `queues.distribution_mode` e `queues.max_tickets_per_agent`.

### Alterado
- **Presença online em todas as telas.** Antes o atendente só aparecia online com o Chat interno aberto; agora conta em qualquer tela do sistema.

## [12.55.0] - 2026-12-21

### Adicionado
- **Atendimentos: motivo do encerramento.** O botão **Resolver** pergunta o motivo (Resolvido, Venda feita, Dúvida respondida, Sem resposta do cliente, Encaminhado a outro setor, Spam ou engano, ou um texto livre). O motivo fica no atendimento (coluna nova `tickets.close_reason`, migração 000062) e aparece no painel do contato.
- **Menu "Mais ações" no cabeçalho da conversa:**
  - **Buscar na conversa**: mostra só as mensagens com o texto procurado e quantas são.
  - **Exportar conversa (PDF)**: abre o histórico limpo e a impressão do navegador ("Salvar como PDF"); notas internas saem marcadas.
  - **Copiar link do atendimento**: `/view-tickets?ticket=…` abre a conversa direto para quem tem acesso a ela.
  - **Mudar status** passou para este menu.

## [12.54.0] - 2026-12-21

### Adicionado
- **Atendimentos: lista com Aceitar/Espiar, fixar, não lidas e ações em lote.**
  - Atendimento aguardando sem responsável mostra **Aceitar** (passa para você e fica Aberto) e **Espiar** (abre a conversa sem assumir).
  - **Fixar no topo** e **marcar como não lida** pelos botões que aparecem ao passar o mouse no cartão.
  - Conversa com novidade desde a última vez que você abriu fica em negrito com um ponto; o botão **Não lidas** filtra só elas e mostra quantas são.
  - **Selecionar**: marque várias (ou todas) e use **Resolver**, **Marcar lidas** ou **Fixar** de uma vez.
  - Fixadas e lidas ficam guardadas no navegador de cada atendente (não passam para outro computador).

## [12.53.0] - 2026-12-21

### Alterado
- **Atendimentos: cabeçalho da conversa mais enxuto.** Nome, protocolo (#E89AC73A), telefone, canal, fila e responsável em duas linhas; ações numa linha só: status, ligar, **Resolver** (verde, encerra na hora) ou **Reabrir**, Encaminhar, mudar status, dados do contato e apagar conversa.

### Adicionado
- **Painel do contato ao lado da conversa**: foto, telefone, e-mail, etiquetas (saíram do cabeçalho), protocolo, data de abertura, canal, fila, responsável, link para Detalhes do ticket e as anotações do contato. Em telas largas fica fixo (fecha e reabre pelo botão, o sistema lembra); em telas menores abre por cima da conversa.

## [12.52.0] - 2026-12-21

### Adicionado
- **Atendimentos: nota interna.** Botão do cadeado ao lado do microfone: a mensagem fica só para a equipe (bolha amarela "Nota interna"), não vai para o cliente e não muda a última mensagem do atendimento. Antes só existia em Detalhes do ticket.
- **Atendimentos: janela de 24 h do WhatsApp oficial.** Faixa acima da caixa de texto com o horário em que a janela fecha (ou o aviso de que fechou) e os botões **Template** e **Flow**, que antes só apareciam em Detalhes do ticket.

### Alterado
- **Conversa mais fácil de ler** (Atendimentos e Detalhes do ticket): separador de dia ("Hoje", "Ontem", "segunda-feira, 21 de dezembro") e a hora exata em cada mensagem (14:32; a data completa aparece ao parar o mouse em cima), no lugar de "há 3 horas".

## [12.51.0] - 2026-12-21

### Alterado
- **Design novo, etapa 2: menu lateral mais limpo.** O menu deixou o fundo roxo e ficou claro (escuro no tema escuro), com o roxo só no item da tela aberta. Os grupos (Atendimento, Vendas & CRM, Ferramentas, Administração...) recolhem com um clique e o sistema lembra quais ficaram fechados; o grupo da tela aberta fica sempre aberto.
- Meu perfil, Tema e Sair saíram do menu: ficam na barra superior (menu da conta).
- Sombras dos cartões neutras (sem o tom roxo), para o roxo marcar só a marca, os botões principais e o que está selecionado.

## [12.50.0] - 2026-12-21

### Alterado
- **Design novo, etapa 1: todas as telas internas com o mesmo menu e a mesma barra superior.** Canais, Contatos, Filas, Atendimentos, Chat Interno, Disparos, Marca Branca, Configurações, Meu Perfil, Usuários, Web Chat, Editor da página inicial, Detalhes do ticket e Configurar canal tinham cabeçalho próprio e escondiam o menu lateral; agora ficam dentro do layout padrão como as demais.
  - Barra superior: nome da empresa, **busca** (o mesmo Ctrl+K/⌘K, agora também com clique), **avisos** (atendimentos aguardando e minhas tarefas atrasadas, atualiza a cada minuto), tema e menu da conta (Meu perfil, Sair) com o indicador de online.
  - Os botões Voltar, Tema e Sair repetidos em cada tela saíram (Voltar ficou só onde é uma subtela: Detalhes do ticket, Configurar canal, Web Chat, Editor da página inicial e quadro de tickets).
  - Essas telas passam a respeitar os recursos do plano da empresa, como as outras dentro do layout.

## [12.49.1] - 2026-12-20

### Corrigido
- **"API WhatsApp BOB: oferta SDP inválida: failed to unmarshal SDP: EOF" ao ligar e ao atender** (voz e vídeo): o servidor aparava o texto da oferta do navegador e tirava a quebra de linha final, sem a qual a BOB não lê a oferta; o celular tocava e a chamada caía. A oferta das chamadas não é mais aparada. A BOB 2.10.1 também aceita a oferta sem a quebra.

## [12.49.0] - 2026-12-20

### Corrigido
- **Chamada pela API WhatsApp BOB que tocava e caía como "perdida".** A causa é o áudio do navegador não chegar à porta das chamadas da BOB (40000/UDP): depois de 30 s a BOB desligava e o celular mostrava "perdida", sem nenhum aviso no OmniFlow. Com a BOB 2.10.0:
  - A chamada que cai por isso fica como **Falhou** no histórico, com o motivo "o navegador não conectou ao áudio", e o atendente vê o aviso na hora. Recebida que cai assim abre atendimento para retornar, como a perdida.
  - Botão **Testar chamadas** na tela Chamadas: confere, sem ligar para ninguém, se o áudio deste navegador chega à BOB e diz o que liberar se não chegar.
  - O filtro do histórico tem a opção **Falhou**.
  - O instalador da BOB (`whatsapp-bob.sh`, também no `atualizar`) inclui o IP da rede local nos endereços de áudio, para quem usa o OmniFlow na mesma rede do servidor.

### Adicionado
- **Apagar conversa** (administradores da empresa, revenda e super admin): no cabeçalho da conversa, nos Detalhes e no quadro de Atendimentos. Apaga do OmniFlow as mensagens, os arquivos guardados no servidor (fotos, áudios, vídeos, documentos) e os registros ligados, para liberar espaço; o contato continua. Vale para qualquer canal (API BOB, Evolution, WhatsApp oficial, Telegram...). Arquivo encaminhado que outra conversa usa fica. Atendente comum não vê o botão e o servidor recusa (antes qualquer atendente podia apagar e os arquivos ficavam no disco).

## [12.48.0] - 2026-12-20

### Corrigido
- **Chamadas pela API WhatsApp BOB funcionam sem procurar a opção escondida.**
  - Canal novo da BOB no servidor do OmniFlow já nasce com as chamadas de voz e vídeo ligadas (quem desligou continua desligado).
  - A tela Chamadas lista os canais da BOB com as chamadas desligadas e tem o botão **Ligar chamadas** (antes dizia para ir em "Conectar", que não existe).
  - No atendimento, o botão de ligar aparece em qualquer conversa: se o canal da conversa não faz chamadas, a ligação sai pelo canal da BOB da empresa que faz.
  - Com a BOB 2.9.2, o histórico mostra o telefone de quem ligou no lugar do código LID.
- **Canais › Configurar salva e respeita o que foi configurado.**
  - A chave **Respostas automáticas ligadas** (antes "Chatbot Ativo") era salva e ignorada. Desligada, o canal não responde nada sozinho: sem saudação, menu, robô de IA, resposta padrão, posição na fila nem aviso de fora do horário. As mensagens de quando o atendente assume, transfere ou encerra continuam.
  - Mensagem em branco fica em branco e não é enviada. Antes o texto padrão voltava ao abrir a tela e era gravado no próximo "Salvar", passando a ser enviado sem ninguém ter escrito nada.
  - Salvar o Comportamento não apaga mais o que outra aba gravou no mesmo canal.
  - **Horários:** nova chave **Usar horário de atendimento**. Os dias eram salvos, mas o horário nunca valia, porque faltava ligar o horário do canal.

## [12.47.2] - 2026-12-20

### Corrigido
- **Atualização não deixa mais o sistema fora do ar.** Vale para todos os tipos de instalação:
  - **Docker:** antes de montar a imagem nova, a que está no ar é guardada como `omniflow/app:anterior`. Se a
    atualização falhar, essa imagem volta na hora, sem montar nada de novo e sem depender da internet (antes a
    volta remontava a imagem do zero, já com as imagens-base novas, e podia falhar de novo).
  - **VPS e hospedagem com git:** a interface é compilada em `public/build.novo` e só troca no fim. Durante a
    compilação, e se ela falhar (por exemplo por falta de memória), o site segue com a interface anterior.
    Antes a pasta `public/build` era apagada no começo e o site ficava em branco.
  - **Todos:** ao terminar a atualização pelo painel, dando certo ou não, o agente religa o que estiver
    parado (contêineres no Docker; MariaDB, PHP-FPM, Nginx, Redis, fila e motor na VPS).
- **Pacote `omniflow.zip` sem `.env`.** O pacote levava um `.env` com uma APP_KEY pronta; agora cada instalação
  gera a sua. O instalador de cPanel/computador baixa o pacote do último código (release `codigo-atual`), e não
  mais a última versão marcada (12.4.2).

## [12.47.1] - 2026-12-19

### Melhorado
- **Telas abrem mais rápido.** Só o português (idioma padrão e reserva) vem no pacote inicial; os outros 25
  idiomas são baixados quando escolhidos. O arquivo de idiomas caiu de 452 KB para 33 KB.

## [12.47.0] - 2026-12-19

### Novo
- **Obrigar verificação em duas etapas para administradores.** Nova chave em Configurações do sistema
  (desligada por padrão). Ligada, super admins e administradores de empresa sem a verificação veem só a tela
  para ligá-la (aplicativo autenticador e códigos de recuperação); o servidor recusa as demais chamadas até lá.
  Com a regra ligada, o administrador não consegue desligar a própria verificação.

### Segurança
- **Mídia recebida e figurinha por URL não acessam a rede interna do servidor.** O download de mídia dos
  webhooks dos canais (Messenger, Twilio, Z-API) e a figurinha criada a partir de um link passam pelo mesmo
  filtro dos webhooks.

## [12.46.1] - 2026-12-19

### Corrigido
- **Estado da conversa não era salvo no primeiro contato.** Quando a IA passava a conversa para um atendente, ou o
  cliente errava a opção do menu logo na primeira mensagem, o banco recusava a gravação (faltavam canal e contato).
  Agora grava normalmente.
- **Menu lateral recriado a cada atualização da tela.** O menu não pisca mais nem perde a rolagem.
- **Bibliotecas do servidor atualizadas** (guzzle 8.8.1 e symfony 7.4.27): 4 alertas de segurança de 16/12 resolvidos.
- **Testes não acessam mais a internet:** qualquer chamada externa sem simulação falha na hora.

## [12.46.0] - 2026-12-19

### Novo
- **Revenda, etapa 3: carteira pré-paga do parceiro.** Nova aba **Carteira** em Meus clientes. No modo "meu
  gateway", a taxa da plataforma de cada fatura paga pelos clientes sai do saldo. O parceiro recarrega com Pix,
  boleto ou cartão no gateway da plataforma e vê o extrato. Saldo baixo mostra aviso. Saldo zerado impede criar
  clientes novos e, depois de 7 dias, suspende os clientes do parceiro, que voltam sozinhos com a recarga. O super
  admin faz ajustes manuais com motivo. Guia em `docs/revenda/parceiros-e-clientes.md`.

## [12.45.0] - 2026-12-19

### Novo
- **Revenda: divisão automática do pagamento.** O parceiro escolhe, em Meus clientes › Planos e preços, como
  recebe: **divisão automática** (o cliente paga no gateway da plataforma e o gateway manda na hora a parte do
  parceiro para a conta dele) ou **meu gateway** (como antes). A divisão funciona com Asaas, Stripe e
  OpenPix/Woovi. O super admin define a taxa da plataforma de cada parceiro (em %) no cadastro da empresa.
  Guia em `docs/revenda/parceiros-e-clientes.md`. A carteira pré-paga do modo "meu gateway" vem a seguir.

## [12.44.0] - 2026-12-19

### Novo
- **Caixa sem internet (PDV, rodada 6).** Se a internet ou o servidor cair, o PDV avisa e continua vendendo em
  dinheiro, cartão na maquininha, Pix conferido e transferência; a venda fica guardada no computador e é
  enviada sozinha quando a conexão volta, sem duplicar (código próprio por venda). Guia em
  `docs/pdv/caixa-sem-internet.md`.

## [12.43.0] - 2026-12-19

### Novo
- **Delivery e retirada no balcão (PDV, rodada 6, referência Sischef).** Tela **Delivery e retirada** com as
  colunas recebidos, em preparo e pronto/saiu; taxa de entrega e tempo previsto por bairro; entregador;
  pagamento na entrega (com troco) ou na hora. O cliente recebe cada etapa pelo **WhatsApp que a empresa
  escolher** (API BOB, Evolution Go, WhatsApp oficial, Z-API, Twilio ou Telegram). Guia em `docs/pdv/delivery.md`.

### Alterado
- Os avisos do PDV (comprovante e cashback) passam por um envio único que aceita qualquer canal conectado.

## [12.42.0] - 2026-12-19

### Novo
- **Cardápio digital por QR Code (PDV, rodada 6, referência Sischef).** Em **Mesas**, o botão **Cardápio QR**
  liga o cardápio e imprime o QR Code de cada mesa. O cliente abre o cardápio no celular (sem login), escolhe
  os itens com observação e manda o pedido; o pedido aparece nas Mesas e só entra na conta e na cozinha depois
  que o garçom confirma. Produto ganhou **Mostrar no cardápio digital**. Guia em `docs/pdv/cardapio-digital.md`.

## [12.40.1] - 2026-12-19

### Corrigido
- **Mesas:** fechar a mesma conta duas vezes (clique duplo ou dois caixas ao mesmo tempo) não gera mais duas
  vendas; a troca e a junção de mesas também ficam travadas durante a operação.
- **Cozinha:** o aviso sonoro não toca mais ao abrir a tela nem ao trocar de loja, só quando chega pedido novo.
- Texto da tela de fechamento aponta para o nome certo do menu da taxa de serviço.

## [12.40.0] - 2026-12-19

### Novo
- **Mesas, comandas e cozinha (PDV, rodada 5, referência Sischef).** Tela **Mesas e comandas**: abrir mesa
  ou comanda, lançar itens com observação para a cozinha, trocar ou juntar mesas, pré-conta, fechar a conta
  com taxa de serviço, desconto e divisão por pessoa; a mesa vira uma venda normal do PDV. Tela **Cozinha**
  com as colunas na fila, preparando e pronto, atualização sozinha e aviso sonoro. Produto ganhou **Vai para
  a cozinha**. Guia em `docs/pdv/mesas-e-comandas.md`.

## [12.39.0] - 2026-12-19

### Novo
- **PDV, rodada 4.**
  Promoções no produto (oferta por período, atacarejo e leve X pague Y) aplicadas sozinhas no caixa e
  conferidas pelo servidor; etiqueta de balança (preço ou peso); venda em espera (F6/F7); limite de crédito do
  cliente no crediário, com parcelas vencidas na aba Cliente; limite de desconto e comissão por operador;
  cashback como crédito na loja, com aviso pelo WhatsApp; comprovante da venda pelo WhatsApp; relatório de
  vendas com comissão e curva ABC. Nada do que existia foi tirado. Guia em `docs/pdv/promocoes-e-fidelidade.md`.

## [12.38.0] - 2026-12-15

### Novo
- **Revenda, etapa 2: planos e preços do parceiro e cobrança dos clientes.** Meus clientes ganhou as abas
  **Planos e preços** e **Faturas**. O parceiro cria os planos que vende, escolhe o plano de cada cliente
  (com dias de teste grátis) e o sistema gera as faturas. O cliente paga pelo gateway do parceiro, e o
  dinheiro cai na conta dele. O botão **Recebi** dá baixa manual. As cobranças dos parceiros ficam fora dos
  relatórios de receita do super admin. Guia em `docs/revenda/parceiros-e-clientes.md`.

## [12.37.1] - 2026-12-15

### Corrigido
- **Integrações de IA no formato atual de cada provedor.** OpenAI (GPT-6, que raciocina) passa a receber
  `max_completion_tokens` sem `temperature`. A Anthropic usa a versão nova da API (`2026-10-21`). Vale para o
  servidor e para o motor em Go. A tela Chatbot › Provedores de IA mostra os modelos atuais de cada provedor.
  Detalhes em `docs/ia/agentes-de-ia.md`.

## [12.37.0] - 2026-12-15

### Novo
- **Revenda, etapa 1: empresas parceiras e empresas-clientes.** O super admin marca uma empresa como
  parceira (com limite opcional de clientes). O administrador do parceiro ganha **Revenda › Meus clientes**:
  cria empresas-clientes já com a marca dele, entra em cada uma (com a faixa "Voltar para minha empresa"),
  suspende, reativa e aplica a marca a um cliente ou a todos. O parceiro vê só os próprios clientes, e cada
  ação fica nos Logs de auditoria. Guia em `docs/revenda/parceiros-e-clientes.md`. Planos e cobrança do
  parceiro (etapa 2) e carteira pré-paga (etapa 3) vêm a seguir.

## [12.36.0] - 2026-12-15

### Novo
- **Assistente de configuração (IA)** em Administração (também pelo Ctrl+K): o administrador escreve o que quer
  ("monte o atendimento da minha loja") e a IA da própria empresa, de qualquer provedor cadastrado em Chatbot ›
  Provedores de IA, monta um plano. O plano pode criar filas, etapas e negócios do CRM, respostas rápidas, base
  de conhecimento, intenções e mensagens do chatbot, agentes de IA (criados desligados), campos e contatos,
  produtos e tarefas, e encontra contatos e negócios. Nada muda antes de conferir e clicar em Aplicar. Ele não
  apaga nada, pula o que já existe e grava cada aplicação nos Logs de auditoria (`AI_SETUP`). Guia em
  `docs/ia/assistente-de-configuracao.md`.

- **Modelos de IA atualizados (dez/2026)**, com só os melhores de cada provedor:
  - OpenAI: GPT-6 Luna, GPT-6.2 Sol e GPT-6.3 Astra.
  - Gemini: 3.5 Flash-Lite, 4 Hydrogen e 4 Carbon.
  - Claude: Haiku, Sonnet e Opus 5.5.
  - Grok: 4.3 e 4.7.
  - DeepSeek: V4.1 Flash e V4 Pro.
  - Mistral: Small, Medium e Large.
  - Cohere: Command R7B, Command A e Command A+.
  - Groq: GPT-OSS 20B e 120B.

  Saíram os modelos desligados ou de saída: GPT-4.1 e GPT-4o (saem em 14/01/2027), Gemini 2.5 e 3.1, Grok 3,
  deepseek-chat e deepseek-reasoner, Command R e R+, e Llama no Groq. O modelo padrão do chatbot e os agentes
  que usavam um deles passam sozinhos para o equivalente atual (migração 000052). O motor em Go também usa os
  novos modelos padrão.

### Corrigido
- O manual apontava para um guia "agentes de IA e IA global" que não existe mais (a IA global saiu na 12.16.0).

## [12.35.0] - 2026-12-13

### Segurança
- **Verificação em duas etapas** no login: em Perfil, cada pessoa liga o código de 6 dígitos de um aplicativo
  autenticador (QR code), com 8 códigos de recuperação. Com ela ligada, a senha sozinha não entra. O
  administrador da empresa desliga a verificação de um funcionário que perdeu o celular (Usuários › Editar).
- **IP real só de proxy confiável**: `TRUSTED_PROXIES=auto` (novo padrão, também para quem tinha `*`) aceita o
  IP informado só pela própria máquina, rede interna e Cloudflare. Antes, quem acessava direto podia forjar o IP
  e escapar das travas de login. `any` mantém o comportamento antigo.
- **Editar Usuário** ficou mais rígido: o administrador de uma empresa não altera quem também está em outra
  empresa (evita tomar a conta de alguém de fora), nem a própria conta por esta tela (o Perfil pede a senha atual).
- **Uploads**: todo arquivo novo precisa estar na pasta do usuário ou da empresa; avatar e figurinhas passaram
  a usar a pasta do usuário.
- **Planilha do relatório sem o SheetJS** (`xlsx`), que tinha falhas sem correção no npm: `npm audit --omit=dev`
  agora sem nenhum alerta.
- **Webhooks** não seguem redirecionamento e conferem também os endereços IPv6 (sem ponte para a rede interna).

## [12.34.0] - 2026-12-13

### Melhorado
- **O sistema abre mais rápido.** Antes, todas as telas vinham num único arquivo de 4,9 MB (1,35 MB compactado)
  logo no primeiro acesso. Agora só a página inicial e o login vêm de início; cada tela chega quando é aberta.
  O arquivo inicial caiu para 1,3 MB (357 kB compactado, cerca de 4 vezes menor). Depois de uma atualização do
  sistema, se a página aberta pedir um arquivo antigo, ela recarrega sozinha uma vez.
- **Áudios gravados e anexos do chat** ficam na pasta da empresa, separados por mês e com nome único. Antes
  ficavam soltos (dois áudios no mesmo instante disputavam o mesmo nome) e fora da pasta da empresa.

### Corrigido
- **Editar Usuário** (Empresas › usuários): trocar o **e-mail** ou a **senha** de um usuário sempre dava erro,
  porque o servidor não tinha essa ação. Agora funciona, com as mesmas regras da criação (o administrador da
  empresa só altera os usuários da própria empresa e só o administrador do sistema altera outro administrador do
  sistema). As sessões abertas do usuário são encerradas e a troca fica na auditoria.
- **Empresa criada pelo assistente inicial** ficava sem vencimento (uso grátis sem limite). Agora começa em
  período de teste, com os mesmos dias do cadastro pelo site.

### Segurança
- Bibliotecas do servidor atualizadas (Laravel 13.46, Symfony 7.4.26, Guzzle 8.7 e outras): o `composer audit`
  apontava 51 alertas de segurança e agora não aponta nenhum.
- Bibliotecas da interface atualizadas (`npm audit fix`, DOMPurify 3.5.1): restou só o alerta do `xlsx`, sem
  correção publicada, usado apenas para gerar planilhas (não lê arquivos de terceiros).

## [12.33.1] - 2026-12-12

### Documentação
- **Capturas de tela refeitas** na versão 12.33 com o banco de demonstração (dados fictícios): todas as telas da
  barra lateral, **60 abas internas** (pasta `docs/screenshots/abas/`), o PDV de ponta a ponta (venda, atalhos,
  pagamento, comprovante, resumo e caixas das lojas, maquininhas, conciliação e venda com nota), celular, tablet
  e tema escuro. Capturas de telas que deixaram de existir (Analytics, Relatórios de agentes, Relatórios
  financeiros, Exportar relatórios, Departamentos) foram retiradas.
- **Manual do sistema** atualizado com as capturas novas, as abas de cada tela e a seção **Privacidade (LGPD e
  GDPR)**; nova **[galeria](docs/manual/galeria.md)** com todas as telas numa página.
- **Proposta comercial** nova em `docs/comercial/`: apresentação de 14 slides (PDF e HTML editável) e versão em
  Markdown, com módulos, benefícios, planos de referência e implantação.
- `docs/ferramentas/capturar-telas.cjs` captura também as abas, percorre o PDV e refaz a galeria;
  `docs/ferramentas/gerar-proposta.cjs` gera o PDF da proposta.

### Corrigido
- O item **Privacidade** da barra lateral aparecia como `navigation.privacy`: faltava a tradução nos 27 idiomas.
- Dados de demonstração sem nome de pessoa real no super admin.

## [12.33.0] - 2026-12-12

### Alterado (funções repetidas unificadas)
- **Receita e Faturamento** ganhou a aba **Por mês e gateway**, com período e exportação em CSV, que era a tela
  "Relatórios Financeiros" (as duas mostravam receita e faturas). `/financial-reports` leva para a aba.
- **Avaliações** juntou o ranking e o antigo "Dashboard de Avaliações" (aba **Painel**, com notas por dia e
  comentários). `/evaluation-dashboard` leva para a aba.
- **Análises e relatórios** juntou Analytics, "Relatórios de agentes" (aba **Agentes**) e "Exportar relatórios"
  (aba **Exportar**). Agentes e exportação continuam abertos para todos os planos; só os gráficos de análise
  dependem do módulo Analytics. Os endereços antigos levam para as abas.
- **Departamentos viraram Filas**: as duas telas guardavam nome, descrição e equipe, mas só as filas
  distribuem atendimentos. A migração copia cada departamento para uma fila (ou junta numa fila de mesmo nome)
  com a equipe e o supervisor. `/departments` leva para Filas.
- A equipe de cada fila tem uma fonte só (`queue_members`): a tela de usuários lia `user_queues`, que a tela
  de Filas não atualizava; a migração copia quem só estava lá.
- **Configurações da Empresa:** sem a aba Faturas (fica no menu Faturas; `?tab=invoices` leva para lá) e sem
  logo e cores, que ficam em Marca Branca (com envio de imagem, login, fonte e domínio). Ao trocar o domínio
  em Marca Branca o webhook dos bots do Telegram é recadastrado.
- **Configurações do sistema:** sem a aba Integrações, que guardava chaves de gateway que o sistema não lia;
  as chaves valem em Pagamentos › Gateways. As funções `get-system-secrets` e `save-system-secrets` saíram.
- Backend: um só utilitário para tirar dígitos (`App\Support\Digits`) no lugar de cinco cópias.

### Adicionado
- Super admin › Empresas: **Funcionalidades desta empresa** (ligar/desligar módulos só para a empresa). O
  sistema já respeitava essa configuração, mas a tela não estava em nenhum menu.

### Corrigido
- O atalho Configurações do Painel levava a uma página inexistente; agora abre Configurações da Empresa (ou
  o perfil, para atendentes). O Voltar do reset do sistema também.

### Removido
- 29 arquivos que nada usava (componentes antigos de tickets, disparo, landing, modelos, IA, permissões por
  usuário e a tela antiga de funil), duplicando partes que já existem nas telas atuais.

## [12.32.0] - 2026-12-12

### Adicionado
- **Lotes múltiplos por produto**, com número, fabricação, validade e saldo. Entram pela entrada de nota (lidos
  do grupo de rastreabilidade do XML) ou pelo ajuste de estoque; a venda baixa do **lote que vence primeiro** e a
  devolução/cancelamento devolve aos mesmos lotes. Repor e validade passa a listar cada lote que vence.
- **Kit**: produto formado por outros, que na venda baixa os componentes, com custo e "dá para montar".
- **Variações** (tamanho, cor e outras, até 3 características e 100 combinações): cada combinação vira um produto
  com SKU, código de barras, preço e estoque próprios; o principal não é vendido.
- **Reservas de estoque** para um cliente até uma data, com o disponível descontado, vencimento automático e
  botão no PDV para trazer as reservas do cliente para a venda.
- **Devolução de compra** ao fornecedor, numerada, limitada ao que entrou pela nota, com espelho impresso para a
  NF-e de devolução (finalidade 4, CFOP 5.202/6.202, chave referenciada).

## [12.31.0] - 2026-12-11

### Adicionado
- **Pedidos de compra** (Produtos › Pedidos de compra): pedido numerado ao fornecedor com previsão de
  entrega e loja de destino; geração automática pela lista de reposição (um rascunho por fornecedor);
  envio com o texto pronto para o WhatsApp e impressão; **recebimento conferido item a item, inclusive em
  partes**, que dá entrada no estoque com custo médio e liga a entrada ao pedido.
- **Etiquetas com código de barras** (Code 128) em 50×30, 40×25, 60×40, 33×22 mm (3 colunas) e folha A4
  Pimaco 6180, com nome e preço opcionais e quantidade por produto.
- **Teclas de atalho do caixa** F1 a F10 (cliente, desconto, busca, pagamento, tirar último item, sangria,
  suprimento) e painel de ajuda com F1.

## [12.30.0] - 2026-12-11

### Adicionado
- **Reforma tributária: estimativa de CBS e IBS** nas vendas do PDV, nas ordens de serviço e na venda
  finalizada, item por item, feita pela **Calculadora de Tributos oficial da Receita Federal**
  (código aberto, licença MIT). Mostra o motivo de cada item que ficou de fora e nunca trava a venda.
- Serviço opcional **`calculadora-rtc`** no Docker (perfil `fiscal`), montado a partir do código oficial
  da Receita (`infra/calculadora-rtc`, versão em `RTC_REF`), que funciona sem internet depois de construído.
- **Configurações › Fiscal**: regime tributário da empresa, código IBGE do município, classificação
  tributária padrão, alíquotas de CBS/IBS a partir de 2027 e a situação da calculadora (versão e tabelas).
- **Produtos › Fiscal**: classificação tributária de CBS/IBS (cClassTrib) e NBS de serviço, com busca nas
  tabelas oficiais da Receita por código ou texto.
- Documentação: `docs/pdv/reforma-tributaria.md`.

## [12.29.0] - 2026-12-11

### Adicionado
- **Entrada de nota de compra pelo XML** (Produtos › Entrada de nota): agora feita pelo servidor numa
  transação só. Soma o estoque (geral ou da loja escolhida), recalcula o **custo médio ponderado**, guarda o
  fornecedor e o código dele no produto, permite novo preço de venda por item, liga os itens aos produtos pelo
  código de barras ou código do fornecedor e **recusa a mesma nota duas vezes** (pela chave de 44 números).
- **Inventário (balanço)**: contagem de vários produtos de uma vez, por loja ou estoque geral, com a
  diferença de cada um e o valor da diferença a preço de custo.
- **Repor e validade**: produtos no estoque mínimo com sugestão de compra (dobro do mínimo ou o vendido em
  30 dias), lista de compras em planilha e produtos com validade nos próximos 30 dias.
- **Carta de correção (CC-e)** da NF-e autorizada, pela Focus NFe e pela Webmania, com limite de 20 por nota
  e histórico na venda.
- **Inutilização de numeração** de NF-e e NFC-e em Configurações › Fiscal, com a lista do que foi
  inutilizado.
- Documentação: `docs/pdv/estoque.md` e as seções novas de `docs/pdv/nota-fiscal.md` (CC-e, inutilização e
  prazos de cancelamento).

### Corrigido
- O saldo do produto não é mais editado direto no cadastro (passava por fora do histórico); o saldo inicial
  do produto novo entra como movimentação.
- A importação de XML somava estoque sem registrar movimentação e trocava o custo pelo da última nota.
- O saldo de estoque aceita três casas decimais (venda por quilo, metro ou litro).
- O aviso de cancelamento dizia "30 minutos" também para a NF-e; agora mostra o prazo de cada modelo.

## [12.28.0] - 2026-12-10

### Adicionado
- **WhatsApp oficial: clientes com nome de usuário.** Quem adotou nome de usuário no WhatsApp e chega sem
  telefone vira contato pelo BSUID (`metadata.bsuid`), com o `@usuario` como nome, e recebe as respostas por
  `recipient`. Quando aparece depois com o telefone, é o mesmo contato. Os avisos `user_changed_number` e
  `user_changed_user_id` da Meta atualizam o contato. Erros 131062 e 131070 explicados na tela.
- **Regras do grupo na criação** (API BOB 2.8.0+): em Canais › Conta, **Novo grupo** tem as opções só
  administradores enviam, editam, adicionam ou compartilham o histórico recente, e aprovação de entrada.
- **Evolution Go com WhatsApp Web mais novo**: `scripts/evolution-go.sh update --whatsmeow COMMIT` compila a
  versão oficial com a biblioteca do WhatsApp Web atualizada (para quando o WhatsApp muda antes de sair uma
  Evolution Go nova).
- Modelos de IA atuais: GPT-6 Luna, GPT-6.2 Sol e GPT-6.2 Astra (OpenAI), Gemini 3.5 Flash, 3.1 Flash-Lite e
  3.1 Pro (Google). Novo padrão: GPT-6 Luna e Gemini 3.5 Flash.

### Alterado
- **Graph API da Meta v27.0** (antes v24.0) no WhatsApp oficial, Messenger e Instagram. `META_GRAPH_VERSION`
  no `.env` troca a versão sem mexer no código.
- Robô de IA com modelo desligado pelo provedor (Gemini 2.5 saiu em 01/12/2026; GPT-4.1 e GPT-4o saem em
  14/01/2027) passa a usar sozinho o modelo atual do mesmo provedor, sem parar o atendimento.

### Corrigido
- **Atalhos de teclado do menu** (G+D, G+T, G+C, G+S, / e ?) não funcionavam: a função existia mas não
  estava ligada. Agora valem em todas as telas com o menu lateral, não disparam enquanto se digita e G+S só
  leva às Configurações quem é administrador. A lista do botão **Atalhos** foi corrigida (Enter envia,
  Shift+Enter quebra a linha). Veja `docs/sistema/atalhos-de-teclado.md`.
- **Novo contato pela paleta de comandos** (Ctrl+K) abria a lista de contatos sem abrir o cadastro.
- **Instalação Docker sem o motor em Go:** o instalador nunca ligava o motor (o `.env.example` vem com `OMNIFLOW_ENGINE_ENABLED=false`); agora liga quando o Redis sobe.
- **Teste de segurança de arquivos** vermelho na main: o upload confere a permissão de substituir antes do conteúdo.

## [12.27.0] - 2026-11-30

### Adicionado
- **Renovação automática do certificado HTTPS pelo agente do servidor**, duas vezes por dia
  (`/etc/cron.d/omniflow-dominios`): no Docker garante que o Caddy está no ar e o faz conferir os
  certificados; no modo direto roda `certbot renew`, liga o timer do certbot e deixa um gancho que recarrega
  o Nginx depois de cada renovação. Servidores já instalados ganham a linha nova no cron sozinhos.
- **Certificado HTTPS em Domínios e SSL**: validade, dias que faltam e emissor de cada domínio, quem renova
  (Caddy, certbot ou AutoSSL da hospedagem), resultado da última renovação e os botões **Conferir agora** e
  **Renovar agora**.
- **Aviso de vencimento**: o sistema confere os certificados às 7h e às 19h e manda e-mail aos super
  administradores quando faltam 14 dias ou menos ou o certificado está inválido (no máximo a cada 3 dias).
- **Emissão quando o DNS propaga**: instalado com o domínio antes de o DNS apontar para o servidor, o
  sistema pede a emissão sozinho assim que o domínio passa a apontar para cá.
- `WHATSAPP_BOB_UPDATE_TOKEN` (opcional) no `.env` do OmniFlow: token só do repositório da BOB, para quando
  ela é privada em outra conta. Sem ele vale o `OMNIFLOW_UPDATE_TOKEN`.
- `scripts/whatsapp-bob.sh` explica a falha de leitura do repositório: ramo inexistente, sem internet,
  endereço SSH, privado sem token ou token recusado.

### Corrigido
- **Atualização com repositório público ou privado**: com o repositório da API WhatsApp BOB privado e sem
  token (ou com o token recusado), o painel dizia "Em dia com o repositório da BOB" e o botão ficava
  desligado. Agora mostra o motivo (privado sem token, token recusado, ramo que não existe, sem internet ou
  limite do GitHub) e o botão Atualizar responde com a mesma explicação.
- Token vencido ou sem acesso no `.env` não trava mais repositório público em nenhuma consulta do painel
  (código novo, o que mudou, versão da Evolution Go fixada, pacote e lista de mudanças da BOB): o GitHub
  recusou o token, a consulta é refeita sem ele. O pacote só é baixado com o token quando ele foi preciso.
- Lista de mudanças da BOB com o repositório privado: usa o token (antes vinha vazia).
- Versão da Evolution Go fixada no repositório: no limite de 60 consultas por hora, lida pelo
  raw.githubusercontent.com (painel e `scripts/evolution-go.sh`).

## [12.26.0] - 2026-11-29

### Adicionado
- **PDV na demonstração**: loja, caixa aberto, vendas fechadas em dinheiro, cartão e Pix, maquininha
  simulada com transação aprovada, recusada e liquidada, e notas fiscais autorizadas. Serve à demonstração,
  ao treinamento e aos testes de ponta a ponta, sem falar com adquirente nem com provedor fiscal nenhum.
- **Manual do sistema**: três seções novas no PDV, com imagens — maquininha de cartão (TEF), conciliação do
  cartão e nota fiscal da venda (escolha do modelo, nota autorizada, DANFE e cancelamento).
- **Testes de ponta a ponta** das telas novas: maquininhas, conciliação, venda com NSU e autorização, nota na
  venda, modelos oferecidos pelo provedor e recusa de leitura da maquininha de outra empresa.

### Alterado
- O painel da nota passa a listar os modelos do provedor mesmo com a emissão desativada: a tela mostra o que
  dá para emitir e a emissão é que avisa para ativar em Configurações › Fiscal.

## [12.25.0] - 2026-11-29

### Adicionado
- **NF-e modelo 55 pelo PDV**, nos dois provedores: Focus NFe (`/v2/nfe`) e Webmania (`modelo: nfe`). O
  caixa escolhe o modelo da nota no painel fiscal da venda quando o provedor emite mais de um.
- **NFS-e (nota de serviço)** pela Webmania, que é outra API dela (2.0, com Bearer): token próprio e
  classe de imposto própria no cadastro. Sem o token, a NFS-e nem aparece como opção no PDV. A
  discriminação do serviço é a lista dos itens da venda e o valor é o total.
- **Destinatário da nota na tela**: nome, endereço, número, bairro, cidade, UF, CEP e inscrição estadual,
  pedidos só nos modelos que exigem. O que falta é dito campo por campo, em português, antes de a nota ser
  enviada, e o endereço digitado fica guardado no cadastro do cliente para a próxima nota.

### Corrigido
- O corpo da Webmania estava sem `operacao`, `natureza_operacao`, `pedido.presenca` e
  `pedido.modalidade_frete`, que a API exige tanto na NFC-e quanto na NF-e.

### Observação
- NFS-e pela Focus NFe não entrou: a API dela é por município, com campos de cada prefeitura. Quem emite
  serviço usa a Webmania. Lote de RPS, carta de correção e inutilização de numeração também não entraram,
  porque nenhuma delas nasce do PDV.

## [12.24.0] - 2026-11-29

### Adicionado
- **Provedor de nota fiscal pluggável**: a nota do PDV passou a sair por um driver
  (`app/Services/Fiscal`), com a situação normalizada pelo sistema. A tela, o relatório e o reenvio
  automático não dependem mais de um provedor específico.
- **Webmania como segundo provedor**, com NFC-e (modelo 65) e NF-e (modelo 55), as quatro credenciais da
  API e a classe de imposto do painel dela.
- **Contingência offline de verdade na NFC-e**: com a SEFAZ fora do ar, a Webmania emite a nota offline e
  devolve o DANFE na mesma resposta, para o caixa entregar ao cliente na hora; ela transmite à SEFAZ
  sozinha quando a SEFAZ volta. Nota em contingência (ou em processamento) é **consultada, nunca
  reemitida**, para a mesma venda não gerar duas notas.
- **Aviso do provedor** em `GET|POST /api/webhooks/fiscal/{empresa}/{segredo}`: o aviso só diz qual nota
  mudou e a situação é consultada de novo na API antes de ser gravada.
- Documentação nova: [docs/pdv/nota-fiscal.md](docs/pdv/nota-fiscal.md).

### Alterado
- O painel fiscal da venda mostra o nome do documento conforme o modelo (NFC-e, NF-e ou NFS-e) e tem a
  situação "Contingência offline", com o DANFE para imprimir e o botão Consultar.

### Observação
- NF-e pela tela do PDV e NFS-e ainda não entraram: a NF-e precisa do cadastro do destinatário com
  endereço na venda e a NFS-e é outra API no provedor.

## [12.23.0] - 2026-11-29

### Adicionado
- **Gateway SumUp**: o cliente paga na página hospedada da SumUp, então o servidor nunca toca em dado de
  cartão. Serve nos dois lugares: no super admin, para cobrar as assinaturas das empresas, e dentro da
  empresa, para ela cobrar os clientes dela.
- **Quadro "marcas de maquininha e os gateways"** na tela de gateways do super admin, dizendo com qual
  gateway cobrar à distância em cada marca, e quais marcas atendem só no balcão.
- Documentação nova: [docs/pagamentos/gateways-e-maquininhas.md](docs/pagamentos/gateways-e-maquininhas.md).

### Observação
- Cielo, Rede, Getnet, InfinitePay, Bin, SafraPay, Azulzinha, Sicredi, Sipag e Vero não entraram como
  gateway porque não publicam cobrança on-line integrável: a da Cielo exige receber o número do cartão no
  servidor de quem integra, o que este sistema não faz em nenhum gateway. Stone e Ton cobram on-line pelo
  Pagar.me, que já é um gateway; Mercado Pago e PagBank também já eram.

## [12.22.0] - 2026-11-29

### Adicionado
- **As 15 marcas de maquininha no PDV**: Stone, PagBank (PagSeguro), Cielo, Rede, Getnet, Mercado Pago, Ton,
  InfinitePay, SumUp, Bin (Fiserv), SafraPay, Azulzinha (Caixa), Sicredi, Sipag (Sicoob) e Vero (Banrisul).
  Cada marca entra pelo caminho que a API pública dela permite, e o cadastro mostra, marca por marca, o que
  aquela API **não** permite.
- **Maquininha na nuvem de verdade** para as duas marcas que publicam API de cobrança remota: Mercado Pago
  Point (Orders API, com cancelamento na maquininha e estorno) e SumUp (Cloud API, leitor Solo e terminal Go).
  O botão Testar lista os aparelhos da conta e avisa se o cadastrado não está nela.
- **PDV na própria maquininha (smart POS)**: o PDV chama o aplicativo de pagamento por deeplink e recebe o
  resultado de volta. A Stone e a Ton já vêm prontas, porque a Stone publica o deeplink; para as outras
  marcas o endereço e os parâmetros do deeplink são campos do cadastro, para quem tem o manual da adquirente
  preencher uma vez.
- **Pinpad com servidor TEF pelo agente local** (SiTef, PayGo, Stone TEF), com o protocolo do agente fechado
  e dois modos de acesso: pelo navegador do caixa (padrão, funciona com o sistema na nuvem) ou pelo próprio
  sistema, quando ele roda na rede da loja.
- **Retorno da maquininha** em `GET|POST /api/tef/retorno/{transacao}/{segredo}`: fecha uma transação já
  aberta, uma vez só, e nunca cria nem repete cobrança.

### Mudado
- O cadastro da maquininha agora é por **marca e caminho** (`stone.smartpos`, `mercadopago.nuvem`,
  `sicredi.agente`), com os campos de credencial que cada caminho pede. Os nomes antigos de provedor
  continuam funcionando.
- Transação sem retorno nos caminhos em que o sistema não pode garantir o desfazimento fica como **erro**,
  com a mensagem para conferir na maquininha, em vez de o sistema dizer que desfez o que não desfez.

## [12.21.0] - 2026-11-29

### Adicionado
- **Dados do cartão na NFC-e**: a nota passa a levar o tipo de integração (maquininha ou lançamento na mão),
  a bandeira no código da SEFAZ, o número de autorização e o CNPJ da credenciadora, que é um campo novo no
  cadastro da maquininha.
- **Contingência da nota**: se a SEFAZ ou a internet caírem, a venda não trava; a nota fica como
  **Pendente (contingência)** e o comando `fiscal:retry`, a cada 10 minutos, reenvia e consulta sozinho.

## [12.20.0] - 2026-11-29

### Adicionado
- **Conciliação da maquininha** (Atendimentos › PDV › Conciliação): transação por transação do dia com NSU,
  taxa, líquido, data do crédito e situação, mais os totais de vendas, estornos, taxas e líquido a receber.
  Aponta as duas divergências que importam: transação que o sistema aprovou e a adquirente não confirmou, e
  cartão lançado na mão sem passar na maquininha.
- **`tef:reconcile`**, todo dia às 05:10 (e na mão com `--data`): busca a liquidação de cada maquininha e
  grava taxa, valor líquido e data do crédito.
- **Fechamento de caixa conferido pela maquininha**: bloco novo comparando o que a maquininha aprovou com o
  que foi lançado em cartão nas vendas, com a diferença explicada, também no relatório impresso do caixa.

## [12.19.0] - 2026-11-29

### Adicionado
- **TEF no PDV** (`docs/pdv/tef.md`): cartão de crédito e débito passam na maquininha antes de a venda fechar,
  com NSU, código de autorização, bandeira e parcelas confirmadas pela adquirente, impressos no comprovante.
  - **Atendimentos › PDV › Maquininhas** (administrador): cadastro por loja, teste de comunicação e tempo limite.
  - **Maquininha simulada**, que faz o PDV inteiro funcionar sem hardware: resultado configurável (aprovar,
    recusar, cliente cancelou, sem comunicação, expirar), demora até responder e selo "Simulado — não movimenta
    dinheiro" na tela e no cupom.
  - **Desfazimento automático** (`tef:sweep`, a cada 5 minutos): se o caixa cair depois do cartão aprovado, o
    sistema primeiro consulta a adquirente e, se ela não confirmou, desfaz, para o cliente não ser cobrado.
  - **Cancelamento** no mesmo dia e **estorno** total ou parcial, com a opção "estorno no cartão" na devolução
    do PDV, ao lado de crédito na loja e dinheiro do caixa.
  - Nova permissão **Cartão sem maquininha**, desligada por padrão, para lançar cartão na mão com registro na
    auditoria quando a maquininha estiver fora do ar.
  - Chave de idempotência em toda cobrança (nunca cobra duas vezes) e nenhum dado de cartão guardado além dos
    4 últimos dígitos, bandeira, NSU e autorização.

## [Não lançado]

### Adicionado
- **Token do GitHub no painel**: Super Admin › Atualização ganhou o quadro "Acesso ao GitHub", que mostra se
  cada repositório (sistema e API WhatsApp BOB) está público, privado com token, privado sem token ou com o
  token recusado. O token de leitura é conferido antes de salvar, fica criptografado no banco e vale para o
  botão de atualização, o `instalar.sh --atualizar` e a BOB, no lugar do `OMNIFLOW_UPDATE_TOKEN` do `.env`.
- **Lembretes no CRM**: o lead ganhou o bloco Lembretes (as tarefas do lead e do contato, com prazo, responsável e
  aviso na tela na hora marcada), e o cartão do funil mostra quantos lembretes há e o próximo prazo, em vermelho
  quando atrasado.
- **Testar a API** (Integrações › API): com um token, confere o token e os canais, envia uma mensagem de teste
  (texto ou arquivo) e mostra o status do envio, com o código HTTP, o tempo e a resposta em JSON.
- **Formulário antes do chat do site** mais completo: título do chat, título e texto do formulário, e e-mail e
  WhatsApp como "não pedir", "opcional" ou "obrigatório", com validação no próprio chat. O WhatsApp informado
  liga o visitante ao mesmo contato do WhatsApp.

## [Não lançado]

### Adicionado
- **Motor em Go** (`infra/omniflow-engine`), opcional e ligado por padrão no Docker e na VPS:
  - **Tempo real por WebSocket** (`/ws`): as telas recebem o aviso na hora, separado por empresa e usuário, com
    token curto assinado pela `APP_KEY`. Sem o motor (ex.: cPanel), continua a consulta periódica.
  - **Entrada rápida de webhooks** (`/go-webhooks/...`): responde em menos de 1 ms, guarda na fila do Redis e o
    Laravel processa com as mesmas validações de sempre (`php artisan engine:webhooks`).
  - **Disparos em massa simultâneos**: várias campanhas ao mesmo tempo por empresa, pausa e cancelamento na hora.
    O agendador deixa de enviar quando o motor está no ar (nunca manda em dobro).
  - **IA com tempo limite e reserva** entre os 8 provedores, com cada tentativa registrada no uso de IA.
  - Instalação: serviços `redis` e `engine` no `docker-compose.yml`, `scripts/motor.sh` (instalar, atualizar,
    status, logs, desligar) na VPS, Nginx/Apache encaminhando `/ws` e `/go-webhooks`, `--sem-motor` no
    `instalar.sh` e conferência no `--diagnostico`.
- Nova rota `GET /api/realtime/token` e rotas internas assinadas `/api/engine/campaigns/*`.
- Testes do motor (`go test -race`) e da ponte com o Laravel no CI.

### Corrigido
- Auditoria: `console.log` retirados das telas e a tela de tokens de API restrita a administradores.

## [12.18.0] - 2026-11-21

### Adicionado
- **A empresa cobra os seus clientes pelo gateway dela**: em Configurações › Pagamentos cada empresa conecta o
  próprio gateway (Asaas, Mercado Pago, Stripe, PayPal, PagBank, Pagar.me, Efí, Woovi/OpenPix e Cryptomus),
  com as credenciais cifradas e a mesma tela do Super Admin. Em Contas a Receber, o botão **Cobrar** gera Pix,
  boleto, cartão ou link na conta da empresa e envia a cobrança no WhatsApp do cliente (pela cobrança nativa da
  API WhatsApp BOB 2.7.0 quando o canal é BOB), com reenviar, conferir pagamento, copiar Pix e linha digitável.
  O aviso do gateway chega em `/api/webhooks/pagamentos/{gateway}/{empresa}`, a situação é sempre reconsultada
  no gateway e a baixa acontece uma única vez; a conferência agendada (`payments:check-pending`) também cobre
  essas cobranças. O dinheiro cai direto na conta da empresa.
- **Extrair membros de grupos e tarefas em massa pela API BOB** (canal → Conta e API, só administradores):
  extrai os participantes de um ou mais grupos e salva em Contatos sem repetir quem está em mais de um,
  com etiqueta opcional; confere quais números têm WhatsApp; e inicia tarefas que a própria API BOB
  executa um item por vez: adicionar uma lista a um grupo ou comunidade (quem não aceita ser adicionado
  recebe o link de convite), mandar a mesma mensagem para a lista (`{{numero}}`) e criar vários grupos.
  Pausar, retomar, cancelar e relatório item a item; a tarefa pausa sozinha se o WhatsApp limitar o
  número. Extrair contatos e iniciar tarefas fica na auditoria (LGPD). Requer a API BOB 2.6.0.
- **Campanha de adicionar contatos a um grupo** na mesma fila dos disparos (intervalo mínimo de 10 s,
  até 1.000 contatos), feita pela rota nativa da API BOB; se o WhatsApp limitar o número, o contato volta
  para a fila e a campanha pausa. A lista de grupos passa a indicar as comunidades.
- **Fotos do WhatsApp em Contatos**: o botão "Fotos do WhatsApp" busca a foto de perfil de quem ainda não
  tem (contatos importados, da agenda ou extraídos de grupos); quem manda mensagem já tinha a foto buscada
  sozinha. Foto com link quebrado volta para o ícone.
- **Privacidade (LGPD e GDPR)**: nova tela **Privacidade** para o administrador da empresa, com os
  pedidos dos titulares (acesso, portabilidade, correção, exclusão, descadastro) e prazo de 15 ou 30
  dias, busca de uma pessoa para **baixar todos os dados dela** ou **apagá-los** (o atendimento segue
  nos relatórios como "Titular removido"), histórico de consentimento que não pode ser alterado e a
  configuração do encarregado (DPO), da política, dos avisos e das palavras de descadastro.
  Quem escreve **SAIR**, **PARAR** ou **DESCADASTRAR** no WhatsApp sai da divulgação na hora e os
  disparos em massa pulam quem saiu. O cadastro guarda a prova do aceite dos termos, o chat do site
  mostra o aviso de privacidade, a página inicial ganhou o aviso de cookies e o Perfil ganhou
  **Meus dados** (baixar os próprios dados e pedir a exclusão da conta). Rotina diária opcional
  anonimiza contatos parados. Ver `docs/sistema/privacidade-lgpd-gdpr.md` e o modelo de política em
  `docs/sistema/modelo-politica-privacidade.md`.

### Removido
- `tenant_payment_connections`: as conexões antigas (que guardavam a chave sem cifrar e só a tela usava) passam
  automaticamente para os gateways da empresa na migração.

### Documentação
- **Manual com as telas novas**: seções e capturas de **Chamadas**, **Custos do WhatsApp oficial**,
  **WhatsApp Flows**, **Agentes de IA**, **API WhatsApp BOB**, **Saúde do sistema** e **Atualização do
  sistema**. Todas as capturas foram refeitas. O banco de demonstração ganhou um WhatsApp oficial com custos
  do mês, dois Flows com respostas e um agente de IA (tudo fictício, sem falar com a Meta).

### Corrigido
- **Atualização pelo painel e pelo `instalar.sh --atualizar` com o repositório público**: o painel
  mostrava "GitHub respondeu HTTP 403" e o instalador dizia "O repositório é privado" mesmo com o
  repositório público. Era o limite da API do GitHub (60 consultas por hora sem token). Agora o commit
  mais novo é lido pelo endereço do `git fetch`, sem esse limite, e a API fica só para os detalhes. O
  instalador separa "sem internet", "repositório privado" e "token salvo vencido" (com o repositório
  público ele segue sem token), e a API WhatsApp BOB atualiza também com o repositório privado usando
  o token `OMNIFLOW_UPDATE_TOKEN`. Comandos manuais em `docs/instalacao/atualizacao.md`.
- **Margem das telas**: Custos do WhatsApp, WhatsApp Flows, Agentes de IA, Analytics e N8N mostravam o
  conteúdo colado na borda da tela.
- **Senha do PostgreSQL da API WhatsApp BOB**: depois de uma reinstalação, o banco da BOB guardava a senha
  antiga e recusava a nova. O instalador agora sincroniza a senha (sem apagar o volume), como já fazia na
  Evolution Go. Comando manual: `sudo bash scripts/whatsapp-bob.sh sincronizar-senha`.
- **Testes do instalador isolados**: rodar `bash tests/instalador/executar.sh` num servidor com
  `/opt/omniflow` podia disparar uma atualização de verdade nessa instalação. Os testes agora nunca
  enxergam a instalação real (25 testes).

## [12.17.0] - 2026-11-21

### Adicionado
- **Quem recebe chamadas**: em Canais › API WhatsApp BOB › Chamadas o administrador da empresa escolhe quais
  atendentes recebem as chamadas do canal. Sem ninguém marcado, todos recebem.
- **Super admin escolhe a empresa** nas telas de disparo em massa e de mensagens agendadas, e vê os canais e o
  histórico de chamadas de todas as empresas.
- **Licença da BOB**: a tela da BOB no Super Admin e a documentação informam que, a partir da BOB 2.5.0, o uso
  comercial por empresas exige licença comercial do autor. Não há chave de ativação.
- **Páginas públicas preparadas para o Google (SEO)**: o servidor passa a entregar título, descrição,
  endereço canônico, marcações de compartilhamento (WhatsApp, Facebook, LinkedIn), dados estruturados
  (schema.org) e um resumo do conteúdo em cada endereço público: página inicial, criar conta, entrar,
  manual e centrais de ajuda das empresas. Antes a interface React entregava o HTML vazio e os
  buscadores não viam o conteúdo. Painel, atendimentos e administração ficam fora da busca
  (`noindex`). O `/robots.txt` agora é gerado pelo sistema (bloqueando `/api/`, `/files/`, `/admin/` e
  as demais áreas internas) e há `/sitemap.xml` com as páginas públicas e os artigos de ajuda
  publicados, sempre com o domínio por onde o sistema foi aberto. Ver `docs/sistema/seo-google.md`.
- **Boas-vindas da empresa nova** (Super admin › Empresas): ao cadastrar uma empresa, o administrador dela recebe as
  credenciais de acesso por WhatsApp, pelo número do super admin e nativamente pela API WhatsApp BOB, e por e-mail.
  Textos, assunto, canal que envia e liga/desliga em Configurações › Boas-vindas, com as marcas `{nome}`,
  `{empresa}`, `{email}`, `{senha}`, `{link}`, `{vencimento}` e `{sistema}`. Uma falha de envio não impede o
  cadastro: fica no log e volta na resposta da tela.
- **Mensagens do atendimento por canal** (Canais › Configurar › Comportamento): saudação quando o atendente assume a
  conversa, aviso de transferência para outro atendente ou fila, posição na fila de espera e despedida ao encerrar,
  com as marcas `{nome}`, `{atendente}`, `{fila}`, `{posicao}` e `{protocolo}`.
- **Encerramento automático** das conversas sem resposta (`tickets:auto-close`, a cada 5 minutos), com o tempo e a
  mensagem escolhidos em cada canal.
- **Resposta padrão** por canal quando o cliente escreve, o robô não entende e ainda não há atendente, com um texto
  próprio para quando ele manda só um arquivo; no máximo uma a cada 30 minutos por conversa.
- **Parabéns no aniversário do contato**: novo campo Aniversário no cadastro do contato e mensagem por canal
  (`contacts:birthdays`, de hora em hora das 9h às 20h no fuso da empresa, tentando de novo o que falhar), uma vez por ano, com `{primeiro_nome}` e `{idade}`. Quem pediu
  para sair da divulgação não recebe.
- **Exigir etiqueta para encerrar** (por canal): o atendente só encerra a conversa com o contato etiquetado; o
  encerramento automático não é afetado.

### Corrigido
- Salvar o Comportamento do canal apagava as outras opções guardadas no chatbot do canal; agora só muda o que
  está na tela.

### Corrigido
- **Chamadas ligadas no canal sumiam**: uma consulta de status rodando ao mesmo tempo gravava a configuração
  antiga por cima e apagava `calls_enabled`. A tela de Chamadas mostrava "Nenhum canal com chamadas ligadas" e o
  softphone não tocava. A configuração agora é relida e mesclada antes de gravar.
- **Chamada sem áudio**: o instalador passa a entregar também `127.0.0.1` em `WHATSAPP_BOB_PUBLIC_IP`, para quem
  atende na mesma máquina do servidor. Requer a BOB 2.4.2 ou mais nova.
- **Mensagem recebida não criava o contato**: conversas com número oculto (`@lid`) eram descartadas. Agora criam
  o contato, que ganha o telefone quando o WhatsApp informa. Requer a BOB 2.5.0 para o telefone vir junto.
- **Contato existente não era reconhecido**: telefones salvos com máscara, sem o 55 ou sem o nono dígito agora
  são encontrados.
- **Disparo em massa e mensagens agendadas para o super admin**: as telas olhavam uma empresa diferente da que
  tem os canais e os contatos, e por isso vinham vazias.

### Segurança
- **Isolamento entre empresas reforçado**: um usuário conseguia mudar o próprio perfil para outra empresa pela API
  de dados e passar a enxergar os dados dela. Agora ninguém troca a própria empresa, o administrador só move
  usuários entre empresas que administra e nenhuma tabela aceita gravação com a empresa de outra pessoa.
- A permissão é conferida antes dos efeitos de uma gravação (envio de mensagem, webhooks), e filtros em tabelas
  relacionadas só enxergam o que a pessoa pode ler.
- **Trocar e-mail ou senha exige a senha atual** e encerra as sessões abertas em outros aparelhos. A tela Perfil
  ganhou o campo "Senha atual" (antes, trocar o e-mail gravava a senha digitada como nova senha).
- **Login**: pausa de 15 minutos após 20 senhas erradas na mesma conta, somando todos os endereços (ataque
  distribuído), e resposta com o mesmo tempo para e-mail cadastrado ou não.
- **Conta desativada perde o acesso na hora**, mesmo com a sessão aberta.
- **Cabeçalhos de segurança em todas as respostas**, em qualquer hospedagem: HSTS sob HTTPS, proteção contra
  clickjacking, `nosniff`, política de referência e de permissões do navegador.
- **Arquivos**: apagar ou substituir um arquivo existente só vale na pasta do próprio usuário ou empresa (a logo
  do sistema e as imagens da página inicial podiam ser trocadas por qualquer usuário logado); mais extensões
  perigosas recusadas; arquivos enviados são servidos isolados, sem poder rodar script.
- **Webhook global da Evolution Go e da API WhatsApp BOB** exige o token da instância (antes bastava conhecer o
  identificador da instância para injetar mensagens).
- Mensagens internas em tempo real chegam só a quem enviou, recebeu ou é da equipe; o painel da Evolution Go
  aberto pelo OmniFlow recusa chamadas vindas de outros sites.

### Removido
- **IA global do super admin** (Sistema › IA global): a tela, a configuração global de modelos e personalidade e as
  chaves de IA do sistema compartilhadas entre empresas saíram. Cada empresa usa a própria chave em Chatbot ›
  Provedores de IA, com o modelo padrão de Chatbot › Configurações ou o modelo de cada agente. Empresas que usavam
  a chave do sistema precisam cadastrar a própria chave.

### Alterado
- **Evolution Go 0.7.3** (antes 0.7.2). Se a versão nova não subir, o instalador volta para a anterior.
- **Nova logo do OmniFlow**: favicon, ícones do navegador e do celular, tela de login, cadastro, barra lateral,
  carregamento do painel, página inicial, instalador e notificações do navegador usam a nova logo. A logo que cada
  empresa configura em Marca Branca continua tendo prioridade.

## [12.16.0] - 2026-11-15

### Corrigido
- **`infra/evolution-go/.env` virando pasta**: o arquivo era montado com a sintaxe curta do Compose; quando a pasta do
  sistema era apagada ou movida com os contêineres existindo, o Docker recriava o caminho como PASTA e nada subia
  ("not a directory"). As montagens de arquivo usam `create_host_path: false` e o instalador guarda a pasta errada,
  aproveita o `.env` de dentro dela e recupera as senhas dos contêineres antigos.
- **Erro 28P01 do PostgreSQL e "Access denied" do MySQL** depois de reinstalar: a senha nova do `.env` não valia para o
  volume antigo. As senhas são sincronizadas com os bancos existentes (PostgreSQL pelo acesso local, MySQL pela
  senha de root ou em modo de manutenção), sem apagar volumes.
- **`--atualizar` na pasta errada**: identifica a instalação real (Git ou pacote, pasta dos contêineres, Compose) e
  continua por lá; numa pasta incompleta explica o que falta e não baixa nada.
- Desinstalação parava sem aviso quando não havia imagem da Evolution Go.

### Adicionado
- Instalador modular (`scripts/lib/instalador-comum.sh`): situação da pasta (primeira, reinstalação, interrompida,
  volumes antigos, contêineres de outra pasta), subida em ordem com healthcheck, tempo limite e novas tentativas
  (`--tempo-limite`, `--tentativas`), causa explicada de cada falha, relatório e registro sem segredos.
- `--atualizar` em todos os modos: backup antes, cópia dos `.env`, migrações controladas, imagem refeita só se o
  código mudou, testes no fim e volta automática (informada com honestidade quando não for possível).
- `--diagnostico` com APROVADO, ALERTA, FALHA e REQUER INTERVENÇÃO, e `--relatorio` para compartilhar sem senhas.
- `--desinstalar` em 5 níveis, com plano, cópia de segurança, `--simular` e confirmação escrita para apagar dados.
- Estados da Evolution Go: instalada, iniciada, saudável, licença pendente (não é falha), indisponível, falha do
  PostgreSQL. `scripts/evolution-go.sh estado` e `sincronizar-senha`.
- Windows (Docker Desktop): corrige o `.env` que virou pasta, recupera e sincroniza as senhas e sobe em ordem.
- 23 testes automáticos do instalador (`tests/instalador/executar.sh`) e novos passos no CI (atualização,
  recuperação do `.env`, relatório sem segredos, desinstalação e reinstalação com os mesmos dados).
- Navegação: Voltar do quadro de tickets volta para Atendimentos; botões Voltar voltam à tela anterior (com
  destino padrão do módulo quando a página foi aberta direto).
- Guias: atualização, desinstalação, recuperação, diagnóstico, contêineres e volumes, testes do instalador.

## [12.15.1] - 2026-11-08

### Corrigido
- **QR Code e código de pareamento (BOB e Evolution Go)**: a tela consulta o QR a cada poucos segundos, e cada
  consulta chamava `connect` de novo e, sem QR na hora, `reconnect`. Quando o celular lia o QR o servidor ainda
  estava pareando, e esse reconnect derrubava o pareamento ("não foi possível conectar o dispositivo"). Agora o
  OmniFlow só conecta se a sessão estiver fechada e só recria a sessão presa com o socket fechado, no máximo uma
  vez por minuto. Requer a BOB 2.4.1, que também deixou de derrubar a conexão no pareamento.
- Código de pareamento: espera o WebSocket abrir antes de pedir o código (o WhatsApp respondia "websocket
  disconnected before info query returned response").
- **BOB "Fora do ar" / "ainda não instalada" depois de `whatsapp-bob.sh instalar` no Docker**: o OmniFlow ficava com
  a configuração antiga (endereço `127.0.0.1:4100`, sem chave). O Docker já aponta para `http://whatsapp-bob:4000`
  e o instalador recria os contêineres do OmniFlow mostrando os erros, e confere se a BOB responde pela rede interna.

### Adicionado
- **A API WhatsApp BOB é instalada junto com o OmniFlow** pelo `instalar.sh` (Docker e VPS). `--sem-bob` pula.
  Em `--atualizar` a BOB já instalada é religada ao sistema.
- **Chave de acesso da BOB (GLOBAL_API_KEY)**: gerada na instalação e mostrada no fim dela, no arquivo de
  credenciais, em `whatsapp-bob.sh status` e no novo `whatsapp-bob.sh chave`. No painel, Super Admin › API WhatsApp
  BOB mostra a chave (só para o super admin, com botões de mostrar e copiar).
- `whatsapp-bob.sh ligar`: liga de novo a BOB já instalada ao OmniFlow.

## [12.15.0] - 2026-11-08

### Adicionado
- **Chamadas de voz e vídeo do WhatsApp pelo navegador** (canais da API WhatsApp BOB 2.4): a chamada recebida
  toca para todos os atendentes da empresa, em qualquer tela, e o primeiro que atender leva (os outros recebem
  "outro atendente já atendeu"). Durante a chamada: tempo, microfone, câmera, transferir para outro atendente
  sem derrubar o contato, abrir o atendimento e desligar. A janela pode ser minimizada.
- Botões de ligar (voz e vídeo) no topo do atendimento e a página **Chamadas**, com discador e histórico
  (perdidas, encerradas, recusadas), em `/calls`.
- Cada chamada vira uma linha na conversa do contato; uma chamada perdida sem atendimento aberto cria um.
- Chave **Chamadas de voz e vídeo** na conexão do canal da BOB (administradores). Ligar inscreve o webhook do
  canal nos eventos de chamada e reconecta o número na BOB com a mesma sessão.
- Tabela `calls` (separada por empresa) com o registro das chamadas. O áudio e o vídeo **não são gravados**.
- Textos das chamadas nos 26 idiomas do sistema.

### Infraestrutura
- `infra/whatsapp-bob`: porta UDP das chamadas (`WHATSAPP_BOB_WEBRTC_PORT`, 40000), IP público
  (`WHATSAPP_BOB_PUBLIC_IP`, preenchido pelo instalador) e STUN/TURN opcionais. A senha TURN entregue ao
  navegador é temporária; o segredo fica no servidor.

## [12.14.1] - 2026-11-08

### Alterado
- **API WhatsApp BOB 2.3.0**: o `infra/whatsapp-bob/docker-compose.yml` passa as variáveis novas da BOB. O
  histórico da BOB fica por 30 dias (`WHATSAPP_BOB_STORE_MESSAGES_DAYS`) e instâncias que parecem conectadas
  mas não recebem nada há 6 horas são reconectadas (`WHATSAPP_BOB_RECONNECT_IDLE_HOURS`). Saem as variáveis
  que a BOB não lê mais (`DATABASE_SAVE_MESSAGES`, `LOGTYPE`, `LOG_DIRECTORY`).
- Na BOB 2.3.0, quando o WhatsApp recusa a versão (erro 405) ela busca a versão atual do WhatsApp Web e
  reconecta sozinha, e um QR que falhou é descartado antes de gerar outro. As 30 rotas que o OmniFlow usa
  continuam iguais (conferidas uma a uma).

### Corrigido
- Erros vindos da API WhatsApp BOB apareciam com o nome "Evolution Go" (no aviso da tela de conexão e nas
  mensagens do servidor). Agora citam a BOB e o comando certo (`scripts/whatsapp-bob.sh status`).

### Documentação
- `docs/whatsapp-bob/README.md` explica o que a BOB 2.2 e 2.3 trazem (histórico, webhook no padrão v2,
  conexão mais estável).
- Prints novos: Sistema › API WhatsApp BOB e a conexão de um número pela BOB.
## [12.14.0] - 2026-11-08

### Adicionado
- **Agentes de IA** (Chatbot › Agentes de IA): conversam com o cliente em qualquer canal usando o histórico do
  atendimento e a base de conhecimento, com instruções, modelo, canais, fila de passagem e limite de respostas
  por agente. Chat de teste na própria tela. Passam para um atendente quando o cliente pede, quando não sabem
  responder, no limite de respostas ou se a IA falhar.
- Menu do canal: a opção "Encaminhar para o chatbot" escolhe qual agente de IA atende.
- **Chaves de IA do sistema** (Super admin › IA global › Chaves do sistema): empresas sem chave própria usam as
  chaves do sistema, com limite mensal de respostas (padrão e por empresa) e tabela de uso.
- Uso da IA registrado por empresa. Guia em `docs/ia/agentes-e-ia-global.md`.

### Corrigido
- O robô de IA não responde mais atendimentos que o menu já mandou para um atendente ou fila.
- O campo "Prompt do assistente" das opções do menu não era usado; foi trocado pela escolha do agente.

## [12.13.0] - 2026-11-08

### Adicionado
- **WhatsApp Flows em disparos e fora da janela de 24 h**: modelo de mensagem com botão de Flow, criado direto
  de um Flow publicado (ícone de megafone) ou em Templates WhatsApp (novo tipo de botão "Flow"). Em Disparos
  esses modelos aparecem com a etiqueta "abre Flow".
- O envio de qualquer modelo com botão de Flow (disparos, atendimento, API) completa o botão com o
  `flow_token`, e as respostas ficam ligadas ao Flow certo.

## [12.12.0] - 2026-11-08

### Adicionado
- **WhatsApp Flows** (Ferramentas › WhatsApp Flows), só no WhatsApp oficial: construtor de telas e campos
  (texto, número, e-mail, telefone, parágrafo, lista, escolha única, várias escolhas, data e aceite) com
  prévia no celular. O sistema gera o Flow JSON, cria e atualiza o Flow na Meta, mostra os avisos de
  validação e a prévia oficial, publica, desativa, duplica, apaga rascunhos e importa os Flows já criados
  no Gerenciador do WhatsApp.
- Envio do Flow no atendimento (botão **Flow**, ao lado de Template, com a janela de 24 h aberta) e no
  chatbot (ação **Enviar WhatsApp Flow**).
- As respostas dos clientes ficam guardadas por Flow, com tabela na tela e exportação em CSV, além de
  aparecerem na conversa como texto. Guia em `docs/canais/whatsapp-flows.md`.

### Corrigido
- `channel-send` com tipo `flow` caía no envio de texto simples; agora sai como mensagem interativa.

## [12.11.1] - 2026-11-07

### Corrigido
- **API WhatsApp BOB**: a versão aparecia como `main` no Super Admin e no `whatsapp-bob.sh status`, porque a
  compilação forçava esse texto. Agora vem do arquivo `VERSION` do repositório da BOB (hoje 2.1.0).

### Documentação
- `docs/whatsapp-bob/README.md` explica o que a BOB 2.1 traz (grupos, comunidades, canais, vídeo redondo,
  rotas no padrão v2). Todas as rotas que o OmniFlow usa continuam iguais na 2.1.0 (conferidas uma a uma).

## [12.11.0] - 2026-11-07

### Adicionado
- **Saúde do sistema** (Sistema › Saúde do sistema): disco, inodes, memória, CPU, banco (maiores tabelas),
  fila e espaço das mídias, logs e backups. O painel inicial do super admin ganhou um atalho que fica
  vermelho quando há problema.
- **Retenção dos dados** por prazo (0 = guardar para sempre, o padrão): mídias das conversas (a mensagem fica,
  com o aviso "Mídia expirada pela política de retenção"), mensagens de atendimentos fechados, registros de
  webhooks e falhas da fila. Prazos por plano e por empresa. Roda todo dia às 03:30 (`data:prune`) em lotes,
  sem travar o sistema.
- **Guardião** a cada 5 minutos (`system:guardian`): alerta e limpeza de emergência de logs quando o disco
  enche, sem nunca apagar conversas, contatos, canais ou sessões.
- **Afinação para o hardware**: PHP-FPM, banco e workers da fila ajustados à memória e aos núcleos
  (`scripts/otimizar-hardware.sh`, pelo agente do servidor), também sozinha depois de um upgrade da VPS.
- Índices para a limpeza não varrer tabelas inteiras. Guia em `docs/sistema/saude-e-retencao.md`.

## [12.10.1] - 2026-11-07

### Alterado
- **API WhatsApp BOB 2.0, independente.** A BOB passou a ter motor próprio (sobre a biblioteca whatsmeow),
  painel web próprio e nenhuma licença para ativar. O menu **Sistema › API WhatsApp BOB** troca o cartão de
  licença pelo botão **Abrir painel da BOB** e deixa de mostrar o aviso de origem. A atualização mantém os números
  conectados, porque a BOB 2.0 lê as mesmas tabelas da 1.x.
- `scripts/whatsapp-bob.sh status` mostra versão e endereço do painel; `EVOLUTION_OPERATOR_EMAIL` saiu da pilha da BOB.

### Corrigido
- O banco da BOB passa a se chamar `bob-postgres` na rede `omniflow`. Antes ele tinha o mesmo nome do banco da
  Evolution Go (`postgres`) e às vezes a BOB tentava entrar no banco errado. O script remove só o contêiner antigo;
  os dados ficam na mesma pasta.

## [12.10.0] - 2026-11-07

### Adicionado
- **Nova tela de venda do PDV**, no fluxo de frente de caixa: à esquerda a busca por descrição, SKU ou código de
  barras, o **item em foco** (imagem, preço, quantidade e desconto antes de lançar) e os **Favoritos** em blocos
  ou lista; à direita a lista dos itens com quantidade, unitário, desconto e subtotal, e o **total** em destaque.
  Abas **Produto**, **Cliente** (com o crédito de devolução do cliente) e **Detalhes** (dados da OS).
- **Finalizar (F2)** abre o resumo com as formas de pagamento e **Ao fechar a venda**: imprimir comprovante e
  gerar NFC-e de uma vez. **Forma de pagamento padrão** do caixa entra sozinha.
- **Desconto por item**, em reais ou percentual, também no desconto da venda. Vai para o comprovante e para a
  NFC-e (rateado com o desconto da venda).
- **Devolução e troca**, total ou parcial: o estoque volta e o valor vira **crédito do cliente na loja** (usado
  na troca pela forma **Crédito de devolução**) ou sai em dinheiro do caixa. Comprovante de devolução impresso e
  aviso quando a venda tinha NFC-e. Evento `sale.returned` para webhooks e n8n.
- Menu **Ações** do caixa: sangria, suprimento, **reimprimir última venda**, devolução e troca, parcial do caixa,
  histórico e fechar caixa.
- **Fechamento de caixa conferido por forma de pagamento** (gaveta, cartões, Pix...) com a diferença de cada uma
  e **relatório impresso** do caixa; no histórico, imprimir o relatório e **reabrir caixa** (administrador).

## [12.9.0] - 2026-11-07

### Adicionado
- **Custos do WhatsApp oficial** (menu Ferramentas › Custos do WhatsApp): mensagens cobradas por número,
  categoria e mês, uso das 1.000 respostas grátis do mês, gasto estimado pela tabela de preços (editável) e
  custo real buscado na Meta (`pricing_analytics`, a cada 3 horas ou no botão). Cada mensagem conta uma vez.
- **Avisos por e-mail** aos administradores em 80% e 100% da franquia de respostas grátis e do limite de gastos,
  com opção de pausar os disparos com modelo quando o limite for atingido.
- **Disparos conferem a janela de 24 h** no WhatsApp oficial: quem escreveu nas últimas 24 h recebe a mensagem
  livre e os demais recebem o modelo aprovado escolhido (variáveis por contato). Sem modelo, quem está fora da
  janela é pulado com o motivo. Prévia de quantos vão por texto, por modelo e do custo antes de enviar.
- Documentação: `docs/canais/custos-whatsapp-oficial.md`.

## [12.8.1] - 2026-11-07

### Adicionado
- **PDV: tela de comprovantes ao finalizar a venda.** Logo depois de **Finalizar (F2)** abre a tela **Venda
  finalizada** com o total e o troco e as opções **Comprovante não fiscal**, **Recibo com assinatura** e, com a
  emissão fiscal ativa, **Emitir NFC-e** (já com o CPF/CNPJ do cliente) e **Imprimir DANFE** depois de
  autorizada. Tem **Nova venda** para seguir no caixa e a opção de abrir o comprovante automaticamente.

### Corrigido
- O comprovante agora mostra o valor recebido e o troco em dinheiro, as formas Pix, Carnê e Boleto pelo
  nome, e a pré-visualização na tela fica igual à impressão da bobina de 80 mm.
## [12.8.0] - 2026-11-07

### Corrigido
- **QR Code da Evolution Go e da API WhatsApp BOB.** Quando a sessão ficava presa no servidor (QR expirado
  ou falha ao abrir a conexão com o WhatsApp), o servidor nunca mais gerava QR Code até reiniciar o contêiner.
  Agora o OmniFlow percebe que não veio QR, pede ao servidor para recriar a sessão (`/instance/reconnect`) e
  busca o QR de novo. Se mesmo assim não vier, a tela explica o motivo em vez de ficar em branco.
- Na API WhatsApp BOB (1.1.1) a causa foi corrigida no motor: o login passa a usar a versão atual do
  WhatsApp Web, e o cliente que falha na conexão é liberado para uma nova tentativa.

### Adicionado
- **Instâncias "zumbis"** (aparecem conectadas, mas param de receber mensagens): a rotina de 10 em 10
  minutos confere o status real no servidor, e uma **sanitização diária** (04:30 Evolution Go, 04:40 BOB)
  reinicia, sem pedir QR, os números conectados que estão sem nenhum evento há mais de 6 horas
  (`EVOLUTION_GO_ZOMBIE_HOURS` / `WHATSAPP_BOB_ZOMBIE_HOURS`). Manual: `php artisan evolution-go:reconnect --sanitizar`.
- **WhatsApp oficial (Cloud API), mudanças da Meta em 2026:**
  - Graph API atualizada de v21.0 para v24.0.
  - Cobrança por mensagem: desde 01/10/2026 as respostas dentro da janela de 24 h também são cobradas depois
    de 1.000 por número no mês. A categoria e se a mensagem foi cobrada (`pricing`) ficam salvas em cada
    mensagem enviada (`payload.meta_pricing`), base para o relatório de custos.
  - Usernames do WhatsApp: o identificador do cliente sem telefone (BSUID) fica salvo no contato.
  - **WhatsApp Flows** (formulário dentro da conversa): envio com `type: flow` (ID do Flow publicado na Meta,
    texto do botão e tela inicial) e a resposta do cliente chega como texto legível no atendimento.
- Logo oficial da API WhatsApp BOB no menu da BOB e no cartão dos canais BOB.

## [12.7.0] - 2026-11-07

### Alterado
- **Atendimentos, Tickets e Kanban numa só tela**: o Kanban de atendimento e a lista de tickets foram unidos
  e ficam dentro de **Atendimentos**. O botão discreto **▦** no topo (ao lado do tema) abre o **quadro de
  tickets**, com a chave **Lista / Kanban**; o mesmo botão volta para o chat. A tela de escolha "Ver
  Atendimentos" deixou de existir: o menu abre direto a caixa de entrada.
- **Quadro de tickets**: usa os mesmos tickets, a mesma busca (nome, telefone ou mensagem) e o mesmo filtro de
  fila do chat, atualiza em tempo real e lembra a última visão escolhida.
  - **Kanban:** colunas Abertos, Pendentes e Fechados (e "Em atendimento" quando houver), arraste e solte para
    mudar o status, canal, fila, responsável e "Mostrar mais" nas colunas grandes.
  - **Lista:** abas por status com contagem, contato, última mensagem, status, canal, fila, responsável e
    última atualização.
  - Em cada ticket: **Abrir conversa** (vai para o chat com o ticket aberto), **Encaminhar**, **Detalhes do
    ticket**, **Mover para** outro status (também no celular, onde não dá para arrastar) e **Excluir** com
    confirmação. **Novo ticket** abre a conversa criada direto no chat.
- Endereços antigos continuam funcionando: `/tickets` abre o quadro em lista, `/ticket-kanban` em kanban e
  `/tickets-improved` o chat. "Novo Ticket" do Painel e da paleta de comandos (Ctrl+K) abre o formulário
  dentro de Atendimentos.

### Corrigido
- O Kanban abria o ticket num endereço inexistente (`/ticket/...`) e caía na página não encontrada.
- Ao reabrir um ticket fechado, o horário de fechamento antigo é limpo.
- O ticket aberto a partir de Contatos ficava preso: a cada atualização da lista o chat voltava para ele.

## [12.6.0] - 2026-11-07

### Adicionado
- **API WhatsApp BOB integrada ao OmniFlow**, como a Evolution Go: canal próprio (**WhatsApp (API WhatsApp
  BOB)**), menu **Sistema › API WhatsApp BOB** com saúde, licença, canais e aviso de que ela é baseada na
  Evolution Go, e QR Code/código de pareamento iguais aos da Evolution Go. Os dois motores funcionam lado a
  lado; cada canal recebe os webhooks pelo seu endereço.
- **Instalação e atualização da BOB** com `sudo bash scripts/whatsapp-bob.sh instalar|atualizar`: compila
  direto do repositório da BOB, com backup antes, só o que mudou recompilado e volta automática se a versão
  nova não subir. O botão **Atualizar** (no menu da BOB e em **Atualização**) só libera quando há commit novo
  e mostra os commits que vão entrar. As sessões dos números são mantidas.
- Guia em `docs/whatsapp-bob/README.md`.

## [12.5.3] - 2026-11-02

### Alterado
- **Endereço da Evolution Go automático em todos os modos de instalação.** O instalador grava
  `EVOLUTION_GO_PUBLIC_URL`: `https://evolution.seudominio` com domínio, `http://IP:4000` na VPS sem domínio
  e `http://localhost:4000` no computador (Linux e Windows). **Domínios e SSL** mostra o endereço atual com
  link para o Manager e já vem com o subdomínio sugerido (`evolution.seudominio`) preenchido. Ao salvar o
  domínio do sistema sem informar o da Evolution Go, o sugerido é usado; se o DNS dele ainda não existir, o
  domínio do sistema é aplicado do mesmo jeito e o aviso explica o que falta.
- **Atualização incremental da Evolution Go**, como a do sistema: o painel compara o código instalado com o
  do seu projeto e com o do projeto oficial, lista os commits e arquivos que mudaram e só libera o botão
  quando há novidade. A compilação guarda módulos e pacotes em cache no servidor: só o que mudou é baixado
  e recompilado. A versão atual continua no ar durante a troca e volta sozinha se a nova falhar.

## [12.5.2] - 2026-11-02

### Corrigido
- **Disparo em massa**: o seletor **Canal de Envio** listava só canais de tipos antigos e ficava vazio com a
  Evolution Go. Agora mostra todos os canais que enviam disparos (Evolution Go, WhatsApp oficial, Z-API,
  Twilio, Telegram, Facebook, Instagram, WebChat e e-mail), com o nome e o tipo; os desconectados aparecem
  desativados com o aviso para conectar.
- **Figurinhas**: antes do envio a imagem vira WebP 512x512 (até 500 KB), o formato que o WhatsApp aceita em
  todas as APIs. GIF e imagens grandes falhavam na Evolution Go. Arquivos do servidor são reconhecidos mesmo
  quando o painel é acessado por outro endereço (IP, www).
- **Ações nas mensagens**: o botão de ações das mensagens enviadas herdava a cor branca do balão e ficava
  invisível. Agora aparece em todas as mensagens (e fica sempre visível no celular), com Responder, Copiar,
  Reagir, Editar (até 15 min), Apagar para todos (até 2 dias, só mensagens enviadas, como no WhatsApp) e
  Apagar para mim. O motivo da falha e as reações também aparecem na tela **Atendimentos**.
- **Dashboard de Webhooks** e **Relatórios Financeiros** abriam sem o menu lateral e sem botão de voltar.

### Adicionado
- **Configurações › E-mail (SMTP)** no Super Admin: servidor de e-mail do "Esqueceu a senha?", dos avisos
  de cobrança e dos convites, com provedores prontos (Gmail, Outlook, Hostinger, Zoho, SendGrid, Amazon
  SES, Brevo, cPanel), senha criptografada e botão **Enviar teste**. Vale na hora e tem prioridade sobre o
  `.env`. Sem e-mail configurado, o "Esqueceu a senha?" avisa o motivo em vez de fingir que enviou.
- **Nome do canal** em Atendimentos, ticket, Kanban, Tickets e Todos os Tickets: com vários WhatsApps, cada
  conversa mostra o nome do número por onde o cliente chegou (ex.: "Vendas"), no lugar de "Evolution_go".
- Um atendimento aberto por contato **e por canal**: o cliente que escreve para o número de vendas e para o
  de suporte fica em conversas separadas, e a resposta sai pelo mesmo número.
- **Foto de perfil** dos contatos buscada pela API do canal na primeira mensagem e revista a cada 7 dias
  (Evolution Go, Z-API, Telegram, Facebook e Instagram), com cópia guardada no servidor. A API oficial do
  WhatsApp (Cloud API) e a Twilio não oferecem foto de perfil.

## [12.5.1] - 2026-11-01

### Alterado
- Atualização pelo último código do GitHub, sem depender de versão publicada. **Sistema › Atualização**
  compara o commit instalado com o do ramo (`OMNIFLOW_UPDATE_BRANCH`, padrão `main`), lista o que mudou e
  atualiza com um clique. Cada push na `main` monta o `omniflow.zip` na release fixa `codigo-atual`, usada
  pelo cPanel e pela hospedagem.
- Evolution Go: atualiza pelo **seu projeto** (versão de `infra/evolution-go/VERSION` lida do seu
  repositório no GitHub) ou pelo **projeto oficial** (último código, compilado no servidor). Também na
  tela **Sistema › Atualização**.

### Segurança dos dados
- `instalar.sh --atualizar`: se qualquer etapa falhar, volta sozinho para o código anterior e reaplica,
  com o sistema no ar e sem perder conversas ou dados (backup do banco antes).
- Evolution Go: a imagem nova é preparada com a atual no ar; se não compilar, não baixar ou não responder,
  a versão anterior volta sozinha, com as mesmas sessões.

## [12.5.0] - 2026-11-01

### Adicionado
- Vários números da Evolution Go por empresa: a opção **WhatsApp (Evolution Go)** voltou à lista de
  tipos em **Canais → Novo canal**; instâncias com o mesmo nome ganham um sufixo.
- Painel da Evolution Go com login automático para o super admin (`/evolution-go/painel`), por um
  proxy que injeta a chave global no servidor.
- Figurinhas: aba **Figurinhas** no seletor de emoji; envio por `/send/sticker` (Evolution Go),
  `/send-sticker` (Z-API), `type: sticker` (WhatsApp oficial) e `sendSticker` (Telegram).
- **Apagar para mim** (só no OmniFlow) ao lado de **Apagar para todos**; responder mensagem citada
  no chat principal.
- Sincronizar contatos da agenda dos números Evolution Go e Z-API (`contacts-sync`).
- Agente de atualização (`scripts/atualizador.sh`): os botões de atualizar o sistema e a Evolution Go
  funcionam em VPS e Docker. O instalador já deixa o agente rodando.
- Favicon e ícones próprios do OmniFlow.

### Corrigido
- Botões e selos invisíveis: a cor do texto agora acompanha a cor do tema (texto escuro sobre cores
  claras), as cores do tema são reaplicadas ao trocar entre claro e escuro, e selos de prioridade,
  filas e etapas usam texto legível.
- Seletor de empresa da importação de contatos sumia no modo escuro.
- Menu lateral: mantém a posição ao trocar de tela (não volta mais ao topo) e o texto acompanha a cor
  do tema.
- Celular, tablet e TV: no celular, Atendimentos mostra a lista ou a conversa (com botão de voltar);
  botões dos cabeçalhos e grupos de botões quebram linha em vez de sair da tela; em telas muito
  grandes o texto fica maior.

## [12.4.2] - 2026-11-01

### Adicionado
- Instalador: a Evolution Go já sai com endereço próprio para abrir o Manager no navegador. Com
  domínio, sugere `evolution.` + o domínio (pergunta, `--dominio-evolution` ou `DOMINIO_EVOLUTION`),
  confere o DNS e publica com HTTPS (Caddy no Docker, Nginx + Certbot no modo direto). Só com IP,
  fica em `http://IP:4000`; no computador, em `http://localhost:4000`.
- O fim da instalação e o arquivo de credenciais mostram o endereço `/manager` e a `GLOBAL_API_KEY`
  (também no Windows). O `--diagnostico` confere o endereço da Evolution Go.

## [12.4.1] - 2026-11-01

### Corrigido
- Instalador com Docker (`--docker`, VPS modo Docker e Windows opção 1): confere o Docker antes de
  começar e explica em português cada caso (não instalado, serviço parado, Snap, sem permissão no
  socket, sem Compose v2). Oferece instalar o Docker, ligar o serviço e colocar o usuário no grupo
  `docker`, continuando na mesma sessão sem precisar sair e entrar.
- Pasta vinda do `omniflow.zip` no modo Docker: o instalador completa com o código do GitHub
  (Dockerfile, `docker/`, interface) mantendo o `.env` e os dados.
- Windows opção 1: avisa quando falta o código completo e quando o usuário não está no grupo
  `docker-users`.
- Download com token: o comando dos guias pede o token, o instalador recusa o texto `SEU_TOKEN` e
  confere o token antes de baixar; guia do computador com o jeito sem token (zip pela aba Releases).

## [12.4.0] - 2026-11-01

### Adicionado
- **Auto instaladores completos:** o `instalar.sh` baixa o sistema sozinho (código do GitHub ou pacote
  da última versão, pedindo o token do repositório privado), cria o banco e o usuário, configura o
  domínio e o HTTPS, cria o super administrador e instala a Evolution Go junto. Pode ser rodado de novo
  sem perder nada e mostra em que etapa parou se algo falhar.
- `instalar.sh --docker`: sistema completo com Evolution Go no computador (Linux, macOS, WSL).
- Windows: `instalar-windows.bat` com duas opções, Docker Desktop (completo, com Evolution Go) e
  Laragon/XAMPP (cria o banco sozinho).
- `instalar.sh --local` e `--cpanel` criam o banco e o usuário (MySQL/MariaDB local ou UAPI do cPanel).
- `instalar.sh --diagnostico` confere site, banco, fila, agendador, Evolution Go, licença, certificado
  e disco.
- Evolution Go com volumes do Docker no computador (`EVOLUTION_GO_VOLUME_*`), com backup.
- Documentação de instalação reescrita: como funciona cada forma, passo a passo de VPS, Docker,
  Windows, computador e cPanel, primeiros passos e problemas comuns.
- GitHub Actions instala o sistema de verdade (Docker e modo direto) e testa o login a cada envio.

### Corrigido
- Modo direto da VPS: banco MariaDB quando não há MySQL, usuário do banco em `localhost` e
  `127.0.0.1`, HTTP quando o certificado ainda não saiu (o login não quebra), Node só quando precisa.
- Instalador do navegador aceita a senha do banco em branco quando o auto instalador já gravou a senha.
- Agendador do Windows (Laragon/XAMPP) não rodava em laço.
- Comandos do Laravel no Docker rodam como `www-data` (sem arquivos de cache com dono errado).

## [12.3.0] - 2026-11-01

### Adicionado
- **Empresa vencida sem pagamento:** o administrador e os funcionários perdem só o acesso às telas
  (o servidor responde 402); canais, webhooks e robôs continuam funcionando e as mensagens continuam
  chegando. Ao entrar, o admin vê a fatura e paga ali mesmo; o funcionário vê um aviso para falar com
  o administrador. O pagamento confirmado libera a equipe na hora.
- Rotina `billing:check` (de hora em hora): gera a fatura de renovação antes do vencimento, marca
  faturas vencidas e bloqueia as empresas vencidas, sem desconectar canais.
- Função `billing-status` e escolha de plano na tela de pagamento quando a empresa não tem plano.
- Configurações do sistema: dias antes do vencimento para gerar a fatura e tolerância após o vencimento.
- Login: "Esqueci minha senha", redefinição por e-mail, confirmação de e-mail e reenvio.
- Configurações do sistema gravadas no servidor (cadastro pelo site, confirmação de e-mail, tempo de
  sessão, modo manutenção com mensagem, dias de teste).
- Limites do plano aplicados: número de canais e atendimentos por mês; telas de módulos fora do plano
  ficam bloqueadas.

### Corrigido
- Cadastro de empresa pelo site (a empresa agora é criada no servidor com período de teste).
- `/manual-payment-proof` caía em 404.
- Comprovantes manuais não apareciam para o Super Admin; agora ficam em pasta privada (só a empresa e o
  Super Admin abrem).
- Fatura de plano paga não aplicava o plano nem os limites na empresa.
- Fatura vencida não mostrava o botão "Pagar"; comprovante em análise e motivo da recusa aparecem.
- Criar empresa ignorava WhatsApp e vencimento; senha mínima unificada em 8 caracteres.

## [12.2.0] - 2026-11-01

### Adicionado
- **Tarefas** (menu Ferramentas): retornos e pendências com prazo, prioridade, responsável e contato;
  abas Abertas, Atrasadas e Concluídas; filtro por atendente; lembrete na hora do prazo (aviso na tela
  e notificação do navegador).
- Cartão **Tarefas** na lateral da conversa, com criação rápida ligada ao contato e ao atendimento.
- **Central de ajuda** (Administração): artigos com categorias, rascunho/publicado e visualização;
  página pública `/ajuda/<empresa>` com busca, artigos relacionados e contagem de visualizações.
- A busca de Contatos aceita `?q=` no endereço (links das tarefas abrem o contato filtrado).

## [12.1.0] - 2026-11-01

### Adicionado
- Funções de gestão de todas as APIs de canal, conferidas na documentação oficial de cada uma
  (tabela em `docs/canais/recursos-por-canal.md`):
  - Na conversa (botão ⚙): verificar número, atualizar foto, dados do perfil, etiquetas do WhatsApp
    Business, bloquear/desbloquear, arquivar, fixar, silenciar, marcar como não lida, limpar e apagar
    a conversa no aparelho.
  - Em Canais › Configurar › **Conta e API**: perfil da conta (nome, recado, foto; no WhatsApp
    oficial também descrição, e-mail, endereço e sites), verificar números, bloqueados, etiquetas,
    grupos (criar, participantes, admins, nome, descrição, foto, link de convite, sair), comandos do
    bot do Telegram, saudação/Começar/perguntas/menu fixo do Messenger e Instagram, boas-vindas,
    sugestões e comandos do WhatsApp oficial.
  - Botão de pagamento **PIX** (Evolution Go e Z-API) e botão "copiar código" (Evolution Go).
- Ações que mudam a conta só para administradores e registradas na auditoria.

### Corrigido
- Telegram: métodos que devolvem só "ok" (apagar mensagem, por exemplo) davam erro interno.

## [12.0.0] - 2026-11-01

### Adicionado
- PDV pelo servidor com emissão de NFC-e, ordem de serviço, estoque por loja e caixa do dia por loja.
- Campos personalizados de contato; webhooks de saída e gatilhos para o n8n.
- Conversa: citar mensagem, reagir, editar e apagar (nos canais que suportam), modelos aprovados do
  WhatsApp oficial com variáveis, aviso da janela de 24 h do Meta.
- Recursos ricos em todos os canais: botões, lista, enquete, localização e contato. Nos canais sem
  suporte nativo o envio vira texto formatado.
- Backup profissional: completo, só banco ou só arquivos; envio em partes com retomada; conferência
  por SHA-256 antes de restaurar; backup de segurança automático antes de qualquer restauração.
- Atualização pelo painel (Administração › Atualização) ou `php artisan omniflow:atualizar --github`:
  confere o pacote, faz backup e cópia do código, troca os arquivos sem tirar o sistema do ar,
  pausa só a fila durante a troca e volta tudo sozinho se algo falhar. Webhooks e conexões dos
  canais continuam funcionando.
- Auditoria completa: entradas e saídas do sistema, tentativas de login, alterações mostrando antes
  e depois, filtros, exportação CSV e limpeza automática por prazo.
- Menu automático do canal: perguntar e salvar dados do cliente (com validação de e-mail, CPF, CNPJ,
  telefone e número), adicionar etiqueta, criar tarefa de retorno, chamar webhook com resposta
  dinâmica, encaminhar para um atendente escolhido na lista, "0" ou "menu" para voltar ao início.

### Alterado
- Painel e login muito mais leves (de 79 para 12 e de 127 para 18 requisições).
- WhatsApp: removida a Evolution API antiga; fica só a Evolution Go.
- Construtor de menu salva cada campo ao sair dele, sem gravar a cada letra digitada.

### Corrigido
- Avaliação pelo menu agora envia a pesquisa de verdade; menu não interrompe mais um atendimento já
  encaminhado; opção inválida repete o menu e, após 3 tentativas, chama um atendente.
- Removidos os últimos resquícios do Supabase e do Lovable (configurações antigas de IA migradas).

## [11.0.0] - 2026-11-01

### Alterado
- Servidor refeito em Laravel 13 com MySQL/MariaDB no lugar do Supabase, mantendo a interface React.
  Dados de cada empresa isolados por regras no servidor; chaves e credenciais criptografadas no banco.
- Instaladores no mesmo padrão dos outros sistemas: VPS (`instalar.sh`, com HTTPS e Evolution Go),
  cPanel (instalador pelo navegador ou `bash instalar.sh --cpanel`), Linux/macOS (`--local`) e Windows
  (`instalar-windows.bat`). Pacote `omniflow.zip` gerado pelo GitHub Actions.
- Disparos em massa enviados pelo servidor (tarefa `broadcasts:run`): continuam com a página fechada,
  campanhas agendadas começam sozinhas, intervalo entre mensagens com variação, pausar, continuar e
  cancelar, progresso na tela e variáveis `{{primeiro_nome}}` e `{{email}}`.

### Adicionado
- WhatsApp pela Evolution Go, instalada e configurada junto (QR Code ou código de pareamento).
- API externa v1 (`/api/v1`) com tokens por empresa: enviar mensagens, cadastrar e buscar contatos,
  listar tickets e mudar status. Tela Integrações › API e tokens.
- Mensagens agendadas para um contato (tarefa `messages:send-scheduled`).
- Backup e restauração do banco e dos arquivos pela tela e pelo terminal (`omniflow:backup`,
  `omniflow:restaurar`), automáticos todos os dias; atualização com `omniflow:atualizar`.
- Manual do sistema com capturas de tela reais (`docs/manual`) e script que refaz as capturas
  (`docs/ferramentas/capturar-telas.cjs`) com o banco de demonstração (`DemoSeeder`).
- Testes automáticos de envio e recebimento de todos os canais: WhatsApp Cloud API, Telegram, Twilio,
  Z-API, Evolution API, Messenger, Instagram e Evolution Go.

### Corrigido
- O cadastro automático do webhook (Telegram, Z-API, Evolution API, Facebook e Instagram) falhava sempre;
  no Telegram o segredo do canal agora vai junto desde o primeiro cadastro.
- Tela Todos os tickets dava erro ao carregar; Chat do site falhava com mais de um canal de chat.
- Ícones em degradê das telas apareciam em branco; abas de status do chat se sobrepunham; prioridade
  aparecia em inglês na lista de tickets.
- Textos sem tradução em um idioma passam a aparecer em português em vez do nome da chave.

## [10.2.0] - 2026-10-31

### Removido
- Toda dependência do Lovable: pacotes `@lovable.dev/cloud-auth-js` e `lovable-tagger`, pasta `.lovable/`,
  login com Google pelo serviço do Lovable, imagens e textos do Lovable nas telas e na documentação.
- Gateway de IA do Lovable (`LOVABLE_API_KEY`), que limitava o uso a créditos de terceiros.
- Arquivo `.env` que estava publicado no repositório (agora ignorado pelo Git).
- Relatórios automáticos de correções e verificações que poluíam a raiz do projeto.
- Avisos de doação por Pix nos scripts e na documentação.

### Alterado
- IA chama os provedores diretamente com a chave de API de cada empresa: OpenAI, Google Gemini, Anthropic
  Claude, xAI, DeepSeek, Mistral, Cohere e Groq, com reserva automática entre provedores. Código único em
  `supabase/functions/_shared/ai-providers.ts`.
- O teste de conexão da IA passou a exigir login para testar a chave cadastrada da empresa.
- Os scripts de instalação baixavam arquivos de outro repositório (`aginfranco/omniflow-connect-pay`); agora
  usam `Edton180/omniflow-connect-pay`.
- Licença proprietária (LICENSE), avisos de terceiros (THIRD-PARTY-NOTICES.md), crédito "Desenvolvido por
  Edton Braz" no painel, na página inicial e nas telas de acesso, e README novo.

---

## [10.1.0] - 2026-03-20

### 🐛 Corrigido
- **Banners Landing Page**: Banners com `image_url` vazio eram salvos no banco, causando carrossel invisível. Agora são filtrados antes do save.
- **Support Chat**: "Nenhum administrador disponível" era exibido falsamente. Agora busca `tenant_admin` como fallback quando não há `super_admin`.
- **Webchat Widget**: Botão flutuante da landing page agora usa ring animation estável (não faz o botão inteiro pulsar). Ícone maior e mais visível.
- **Webchat público (webchat.js)**: Responsivo em mobile (fullscreen no celular), bubble 64px, sombra mais forte, padding melhorado.
- **Branding**: `accent_color` incluído no save do tenant mode. Todos os campos de branding são salvos corretamente.

### 🔄 Alterado
- Webchat widget: Janela de chat 400px desktop, fullscreen em mobile (<480px)
- Landing Page: Botão de suporte com animação de anel separada (não faz o ícone tremer)
- InternalChat: Busca de admins inclui fallback para `tenant_admin` quando não existem `super_admin`

---


## [9.2.0] - 2026-03-07

### ✨ Adicionado
- **WebChat v3.2**: Fix CORS com headers completos do Supabase, deduplicação por `msg.id` do servidor, campo `anonKey` no widget, preview inline na página de setup
- **WebChat Setup**: Campo de mensagem offline, toggle de formulário pré-chat, preview visual do widget ao lado das configurações
- **N8N Expandido**: 6 novos eventos (`add_tags`, `remove_tags`, `create_invoice`, `list_invoices`, `transfer_to_queue`, `get_ticket_messages`), log automático de execuções via `webhook_logs`
- **Landing Page Editor**: Modo sem preview agora tem 7 abas (adicionado Depoimentos e Links que faltavam)

### 🔄 Alterado
- `webchat-webhook` edge function: CORS headers atualizados com `x-supabase-client-platform*`, retorno de `id` por mensagem para dedup
- `n8n-webhook` edge function: Deno 0.208.0 + Supabase-JS 2.74.0, CORS headers completos, log de execuções
- README.md atualizado para v9.2 com seções PDV, N8N, Google Calendar

### 🐛 Corrigido
- WebChat não funcionava por CORS (faltava header `apikey` nos requests do widget)
- Deduplicação de mensagens no widget usava `content+time` causando duplicatas
- Landing Page Editor: modo sem preview tinha apenas 5 abas (faltavam Depoimentos e Links)

---

## [9.1.0] - 2026-03-06

### ✨ Adicionado
- **PDV Profissional**: 3 painéis (Catálogo, Itens, Pagamento), caixa com abertura/fechamento, sangrias/suprimentos
- **Cupom Fiscal NFC-e**: Logo, QR Code, chave de acesso, tributos Lei 12.741
- **Estoque por Loja**: Tabela cruzada produto x loja, transferências entre lojas
- **Relatórios Fiscais**: Filtros por período/loja, KPIs, gráficos, export CSV
- **Google Calendar**: OAuth2, sincronização de agendamentos
- Barcode scanner via teclado, atalhos Alt+P, Alt+N, F2
- Split payment com múltiplas formas de pagamento

### 🐛 Corrigido
- JSON.stringify em colunas jsonb (checklist, payment_details)
- Dark mode badges com variantes corretas

---

## [9.0.0] - 2026-03-05

### ✨ Adicionado
- **Lojas e Filiais**: Tabelas `stores`, `store_users`, `store_inventory`
- **Caixas Registradores**: `cash_registers`, `cash_movements`
- **Produtos Avançados**: GTIN, NCM, CFOP, CST, CEST, margem de lucro
- **PDV Permissions**: Controle granular por usuário
- **Fiscal Config**: CNPJ, IE, endereço, ambiente homologação/produção

### 🔐 Segurança
- RLS em `system_secrets` (apenas super_admin)
- `delete-all-users` reforçado com rate limiting e validação JWT
- `n8n-webhook` com validação obrigatória de API key por tenant

---

## [8.9.5] - 2026-02-09

### Fixed
- Queues, Channel Menus, Menu Items, CRM Columns/Leads RLS policies
- CRM.tsx refactored to use `useTenantAccess`
- Chat history disappearing after sending message

---

## [8.9.4] - 2026-02-07

### Fixed
- TicketsImproved, TicketList, ContactList with proper tenant access
- Connection test button for all channel types

---

## [8.9.3] - 2026-02-06

### Fixed
- Super Admin tenant access across all pages
- Sidebar flickering, logout issues
- Broadcast expanded to all channels

---

## [8.9.2] - 2026-02-04

### Added
- Landing Page Editor with real-time preview
- Branding preview, favicon upload, config export
- WhatsApp Template Library and Preview
- Robust signup edge function

---

## [8.9.0] - 2026-02-03

### Added
- Session refs, retry logic, Framer Motion transitions
- Mobile gestures, glassmorphism UI
- All Edge Functions updated to Deno 0.208.0

---

## [8.6.0] - 2026-01-10

### Added
- Shared utilities consolidation
- Twilio Content API templates
- Skeleton loaders
- AI Chatbot with knowledge base
- Instagram API v21.0

---

## Versões anteriores

Consulte o histórico completo de versões no repositório.

---

## Legenda

- ✨ **Adicionado** - Novas funcionalidades
- 🔄 **Alterado** - Mudanças em funcionalidades existentes
- 🗑️ **Removido** - Funcionalidades removidas
- 🐛 **Corrigido** - Correção de bugs
- 🔐 **Segurança** - Melhorias de segurança
