/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Roteiros: módulo Segurança do Trabalho (painel, empresas atendidas, funcionários e profissionais).
 * Veja docs/ferramentas/gravar-tutoriais.cjs.
 */
const dialogo = (h) => h.page.locator('[role=dialog]').last();
const campo = (h, rotulo) => dialogo(h).locator(`label:text-is("${rotulo}") + *`).first();
const opcao = async (h, gatilho, valor) => { await h.clicar(gatilho); await h.clicar(h.page.locator('[role=option]').filter({ hasText: valor }).first()); };

module.exports = [
    {
        video: 'seguranca-do-trabalho/empresas-atendidas',
        login: 'admin',
        inicio: '/sst',
        passos: [
            { legenda: 'Segurança do Trabalho é um módulo opcional. Com ele liberado no plano, o menu ganha a seção Segurança do Trabalho.', foto: true,
                acao: (h) => h.mostrar('aside a[href="/sst"]') },
            { legenda: 'O Painel SST mostra quantas empresas, funcionários ativos, afastados e profissionais você tem.',
                acao: (h) => h.mostrar('main a[href="/sst/empresas"] >> nth=1') },
            { legenda: 'Pendências de cadastro avisa o que falta para os próximos passos, como empresa sem médico coordenador ou cargo sem CBO. Clique para ir direto ao cadastro.', foto: true,
                acao: (h) => h.mostrar('main :text("Pendências de cadastro") >> xpath=ancestor::div[contains(@class,"rounded")][1]') },
            { legenda: 'Abaixo, Programas e laudos a vencer ou em revisão lista o que venceu, o que vence em 60 dias e o que espera o revisor. Clique para abrir a empresa.',
                acao: (h) => h.mostrar('main :text("Programas e laudos a vencer") >> xpath=ancestor::div[contains(@class,"rounded")][1]') },
            { legenda: 'Em Empresas atendidas ficam os clientes da sua clínica ou consultoria.',
                acao: (h) => h.clicar('aside a[href="/sst/empresas"]', 1500) },
            { legenda: 'Busque por nome, CNPJ, cidade ou grupo e filtre ativas e inativas. Empresas do mesmo grupo e terceirizadas aparecem indicadas abaixo do nome.', foto: true,
                acao: (h) => h.digitar('main input[placeholder^="Buscar"]', 'Vale') },
            { legenda: 'Para cadastrar, clique em Nova empresa.',
                acao: async (h) => { await h.digitar('main input[placeholder^="Buscar"]', ''); await h.clicar('main button:has-text("Nova empresa")'); } },
            { legenda: 'Preencha a razão social e o documento. O sistema aceita CNPJ, CPF, CAEPF ou CNO e confere se o número é válido.', foto: true,
                acao: async (h) => { await h.digitar(campo(h, 'Razão social *'), 'Transportes Rota Sul Ltda'); await h.digitar(campo(h, 'Nome fantasia'), 'Rota Sul'); await h.digitar(campo(h, 'Número *'), '11444777000161'); } },
            { legenda: 'Grupo econômico junta empresas do mesmo dono. Se esta empresa for prestadora de serviço de outra cliente sua, escolha a contratante em Terceirizada.',
                acao: (h) => h.digitar(campo(h, 'Grupo econômico'), 'Grupo Rota') },
            { legenda: 'CNAE e grau de risco ajudam a dimensionar o atendimento. Ao digitar o CEP, o endereço é preenchido sozinho.',
                acao: (h) => h.digitar(campo(h, 'CNAE principal'), '4930202') },
            { legenda: 'Escolha o médico coordenador do PCMSO e o responsável pelos registros ambientais entre os profissionais cadastrados.', foto: true,
                acao: (h) => h.mostrar(dialogo(h).getByText('Médico coordenador do PCMSO', { exact: false })) },
            { legenda: 'Clique em Salvar. A ficha da empresa nova abre em seguida.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Salvar")'), 1500) },
            { legenda: 'Volte para a lista e clique numa empresa para abrir a ficha completa.',
                acao: async (h) => { await h.clicar('main a:has-text("Empresas atendidas")', 1200); await h.clicar('main a:text-is("Metalúrgica Horizonte")', 1500); } },
            { legenda: 'A ficha tem os dados da empresa e abas para funcionários, setores, cargos, GHE e unidades.', foto: true,
                acao: (h) => h.mostrar('main [role=tablist]') },
            { legenda: 'Em Setores, cadastre as áreas da empresa. O número ao lado mostra quantos funcionários estão em cada uma.',
                acao: (h) => h.clicar('main [role=tab]:has-text("Setores")') },
            { legenda: 'Em Cargos, informe o código CBO e a descrição das atividades, que vão para o PCMSO e para os laudos.', foto: true,
                acao: (h) => h.clicar('main [role=tab]:has-text("Cargos")') },
            { legenda: 'GHE agrupa quem tem a mesma exposição a riscos. Unidades são as filiais ou obras, cada uma com o próprio CNPJ ou CNO.',
                acao: async (h) => { await h.clicar('main [role=tab]:has-text("GHE")'); await h.clicar('main [role=tab]:has-text("Unidades")'); } },
            { legenda: 'Um cadastro em uso não pode ser excluído, para não perder o histórico. Nesse caso, edite e desmarque Ativo.',
                acao: (h) => h.mostrar('main button[aria-label="Editar"] >> nth=0') },
            { legenda: 'A aba SESMT e CIPA calcula o dimensionamento pela NR-4 e pela NR-5, com o grau de risco e o número de funcionários da empresa e de cada unidade.', foto: true,
                acao: (h) => h.clicar('main [role=tab]:has-text("SESMT e CIPA")', 1200) },
        ],
    },
    {
        video: 'seguranca-do-trabalho/funcionarios',
        login: 'admin',
        inicio: '/sst/funcionarios',
        passos: [
            { legenda: 'Funcionários reúne os trabalhadores de todas as empresas atendidas, com setor, cargo e situação.', foto: true,
                acao: (h) => h.mostrar('aside a[href="/sst/funcionarios"]') },
            { legenda: 'As abas separam ativos, afastados e desligados. Filtre também por empresa.',
                acao: (h) => h.clicar('main [role=tab]:has-text("Afastados")') },
            { legenda: 'Busque por nome, CPF ou matrícula.',
                acao: async (h) => { await h.clicar('main [role=tab]:has-text("Ativos")'); await h.digitar('main input[placeholder^="Buscar"]', 'Adriano'); } },
            { legenda: 'Para cadastrar um, clique em Novo funcionário.',
                acao: async (h) => { await h.digitar('main input[placeholder^="Buscar"]', ''); await h.clicar('main button:has-text("Novo funcionário")'); } },
            { legenda: 'Escolha a empresa e preencha nome e CPF. O CPF é conferido e não se repete na mesma empresa.', foto: true,
                acao: async (h) => { await opcao(h, dialogo(h).locator('[role=combobox]').first(), 'Metalúrgica Horizonte'); await h.digitar(campo(h, 'Nome completo *'), 'Otávio Mendes'); await h.digitar(campo(h, 'CPF *'), '39053344705'); } },
            { legenda: 'Matrícula, nascimento, sexo e admissão são os dados pedidos pelo eSocial. Depois escolha unidade, setor, cargo e GHE.',
                acao: (h) => h.mostrar(dialogo(h).getByText('Matrícula (eSocial)', { exact: false })) },
            { legenda: 'Clique em Salvar.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Salvar")'), 1500) },
            { legenda: 'Ao abrir um funcionário, o Histórico de lotação mostra cada setor e cargo que ele teve, de quando até quando. O sistema grava sozinho a cada mudança.', foto: true,
                acao: async (h) => { await h.digitar('main input[placeholder^="Buscar"]', 'Carlos'); await h.clicar('main button[aria-label="Editar"] >> nth=0', 1200); await h.mostrar(dialogo(h).getByText('Histórico de lotação')); } },
            { legenda: 'Para trazer muitos de uma vez, use Importar.', foto: true,
                acao: async (h) => { await h.tecla('Escape'); await h.digitar('main input[placeholder^="Buscar"]', ''); await h.clicar('main button:has-text("Importar")'); } },
            { legenda: 'Envie a planilha do modelo (.xlsx ou .csv) ou os XML de admissão do eSocial (S-2200 ou S-2300). O sistema mostra a prévia com os erros antes de gravar.',
                acao: (h) => h.mostrar(dialogo(h).locator('button:has-text("modelo")')) },
            { legenda: 'Setores, cargos e GHE que ainda não existem são criados pelo nome. Quem já está cadastrado com o mesmo CPF é atualizado.',
                acao: (h) => h.tecla('Escape') },
        ],
    },
    {
        video: 'seguranca-do-trabalho/profissionais',
        login: 'admin',
        inicio: '/sst/profissionais',
        passos: [
            { legenda: 'Profissionais são os médicos, engenheiros e técnicos de segurança da sua equipe.', foto: true,
                acao: (h) => h.mostrar('aside a[href="/sst/profissionais"]') },
            { legenda: 'Clique em Novo profissional.',
                acao: (h) => h.clicar('main button:has-text("Novo profissional")') },
            { legenda: 'Informe nome, função, conselho (CRM, CREA, MTE), número do registro e UF. Esses dados saem nos documentos assinados.', foto: true,
                acao: async (h) => { await h.digitar(campo(h, 'Nome *'), 'Dr. Paulo Viana'); await h.digitar(campo(h, 'Número do registro'), '654321'); } },
            { legenda: 'Em Acesso ao sistema, escolha quem da equipe é este profissional. As revisões de programas e laudos viram tarefa para ele.', foto: true,
                acao: (h) => opcao(h, dialogo(h).locator('[aria-label="Acesso ao sistema"]'), 'Patrícia Gomes') },
            { legenda: 'Clique em Salvar. Só o administrador da empresa cadastra e altera profissionais.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Salvar")'), 1500) },
        ],
    },
    {
        video: 'seguranca-do-trabalho/riscos-e-plano-de-acao',
        login: 'admin',
        inicio: '/sst/empresas',
        passos: [
            { legenda: 'O inventário de riscos fica na ficha da empresa atendida. Abra a empresa e clique na aba Riscos.', foto: true,
                acao: async (h) => { await h.clicar('main a:text-is("Metalúrgica Horizonte")', 1500); await h.clicar('main [role=tab]:has-text("Riscos")', 1200); } },
            { legenda: 'Os riscos de nível mais alto vêm primeiro. Filtre por setor ou GHE e por tipo de risco.',
                acao: async (h) => { await opcao(h, 'main [aria-label="Filtrar por setor ou GHE"]', 'Setor: Solda'); await opcao(h, 'main [aria-label="Filtrar por setor ou GHE"]', 'Todos os setores'); } },
            { legenda: 'Para registrar um risco, clique em Novo risco.',
                acao: (h) => h.clicar('main button:has-text("Novo risco")') },
            { legenda: 'Escolha o tipo, escreva o perigo ou agente e diga onde ele está: setor, GHE ou cargo.', foto: true,
                acao: async (h) => { await opcao(h, campo(h, 'Tipo *'), 'Físico'); await h.digitar(campo(h, 'Perigo ou agente *'), 'Calor'); await opcao(h, campo(h, 'Setor'), 'Solda'); await h.digitar(campo(h, 'Fonte geradora / atividade'), 'Forno de pré-aquecimento'); } },
            { legenda: 'Na avaliação, escolha qualitativa ou quantitativa. Na quantitativa, informe valor medido, limite e unidade.',
                acao: async (h) => { await h.clicar(dialogo(h).locator('label:has-text("Quantitativa")')); await h.digitar(campo(h, 'Valor medido'), '27.5'); await h.digitar(campo(h, 'Limite de tolerância'), '25'); await h.digitar(campo(h, 'Unidade'), '°C IBUTG'); } },
            { legenda: 'Clique na célula da matriz que cruza probabilidade e severidade. O nível aparece na hora, com a cor da faixa.', foto: true,
                acao: (h) => h.clicar(dialogo(h).locator('button[aria-label="Probabilidade 3, severidade 3: Moderado"]'), 800) },
            { legenda: 'Escreva as medidas de controle, o EPC e o EPI, e clique em Salvar.',
                acao: async (h) => { await h.digitar(campo(h, 'EPI'), 'Vestimenta com proteção térmica'); await h.clicar(dialogo(h).locator('button:has-text("Salvar")'), 1500); } },
            { legenda: 'A aba Plano de ação mostra o que vai ser feito para reduzir os riscos, com responsável, prazo e as ações atrasadas em vermelho.', foto: true,
                acao: (h) => h.clicar('main [role=tab]:has-text("Plano de ação")', 1200) },
            { legenda: 'Clique em Nova ação, escreva o que fazer e escolha o risco tratado e o tipo de medida, na ordem da NR-1.',
                acao: async (h) => { await h.clicar('main button:has-text("Nova ação")'); await h.digitar(campo(h, 'O que fazer *'), 'Instalar ventilação no forno'); await opcao(h, campo(h, 'Risco tratado'), 'Calor'); await opcao(h, campo(h, 'Tipo de medida (hierarquia da NR-1)'), 'Proteção coletiva'); } },
            { legenda: 'Informe responsável e prazo. Com Criar tarefa marcado, a ação também entra em Tarefas: concluir uma conclui a outra.', foto: true,
                acao: async (h) => { await h.digitar(campo(h, 'Responsável'), 'Manutenção'); await h.mostrar(dialogo(h).getByText('Criar tarefa em Tarefas', { exact: false })); } },
            { legenda: 'Clique em Salvar. Troque a situação direto na lista quando a ação andar.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Salvar")'), 1500) },
        ],
    },
    {
        video: 'seguranca-do-trabalho/programas-pgr-e-pae',
        login: 'admin',
        inicio: '/sst/empresas',
        passos: [
            { legenda: 'PGR, PGRTR, PAE, declaração de ausência de risco e levantamento preliminar ficam na aba Programas e laudos da empresa atendida. Vencidos e a vencer aparecem destacados.', foto: true,
                acao: async (h) => { await h.clicar('main a:text-is("Metalúrgica Horizonte")', 1500); await h.clicar('main [role=tab]:has-text("Programas")', 1200); } },
            { legenda: 'Para criar um documento, clique em Novo documento e escolha o tipo. O texto já vem com as seções do modelo.',
                acao: async (h) => { await h.clicar('main button:has-text("Novo documento")'); await h.mostrar(h.page.locator('[role=menuitem]').first()); await h.page.keyboard.press('Escape'); } },
            { legenda: 'Quando o PGR está perto de vencer, clique em Renovar. O sistema cria a versão 2 como rascunho, com o texto da anterior.', foto: true,
                acao: (h) => h.clicar('main button:has-text("Renovar")', 1500) },
            { legenda: 'No lápis você edita o rascunho: responsável técnico, vigência, o que mudou nesta versão e as seções do texto.', foto: true,
                acao: async (h) => { await h.clicar(h.page.locator('main button[aria-label="Editar"]').first(), 800); await h.digitar(campo(h, 'O que mudou nesta versão'), 'Revisão bienal com novos riscos da solda'); } },
            { legenda: 'Clique em Salvar rascunho. A Prévia mostra o documento com a marca RASCUNHO.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Salvar rascunho")'), 1500) },
            { legenda: 'Clique em Emitir. O inventário de riscos e o plano de ação daquele dia ficam gravados no documento, que não muda mais.', foto: true,
                acao: async (h) => { h.page.once('dialog', (d) => d.accept()); await h.clicar(h.page.locator('main button:has-text("Emitir")').first(), 2000); } },
            { legenda: 'No PDF saem a capa com a sua logo, a identificação da empresa, as seções, a matriz, o inventário, o plano de ação, o histórico de revisões e a assinatura do responsável.',
                acao: (h) => h.mostrar(h.page.locator('main button[aria-label="Imprimir ou salvar PDF"]').first()) },
        ],
    },
    {
        video: 'seguranca-do-trabalho/laudos',
        login: 'admin',
        inicio: '/sst/empresas',
        passos: [
            { legenda: 'Os laudos ficam na aba Programas e laudos, junto com o PGR. O emitido mostra o código de autenticidade, que também sai no PDF.', foto: true,
                acao: async (h) => { await h.clicar('main a:text-is("Metalúrgica Horizonte")', 1500); await h.clicar('main [role=tab]:has-text("Programas e laudos")', 1200); } },
            { legenda: 'Em Novo documento escolha o laudo: LTCAT, insalubridade e periculosidade, AEP, AET, PPR ou PCA. O texto já vem com as seções do modelo.', foto: true,
                acao: async (h) => { await h.clicar('main button:has-text("Novo documento")'); await h.clicar(h.page.locator('[role=menuitem]').filter({ hasText: 'LTCAT' }).first(), 1000); } },
            { legenda: 'Escolha o responsável técnico e clique em Salvar rascunho. A Prévia mostra o laudo; o quadro de conclusão sai dos riscos da empresa.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Salvar rascunho")'), 1500) },
            { legenda: 'Para pedir revisão antes de emitir, clique em Revisão e escolha o revisor. Ele recebe a tarefa em Tarefas e, enquanto revisa, o laudo não muda.', foto: true,
                acao: async (h) => { await h.clicar(h.page.locator('main button:has-text("Revisão")').first()); await opcao(h, campo(h, 'Revisor'), 'Eng. Roberto Lins'); } },
            { legenda: 'O revisor aprova e emite, ou devolve para rascunho dizendo o que precisa mudar.',
                acao: async (h) => { await h.clicar(dialogo(h).locator('button:has-text("Enviar")'), 1500); await h.mostrar(h.page.locator('main button:has-text("Aprovar e emitir")').first()); } },
            { legenda: 'Laudo feito por outro prestador? Em Novo documento, escolha Laudo externo, diga o tipo e anexe o PDF. Ele fica na lista com a vigência e entra no painel de vencimentos.', foto: true,
                acao: async (h) => { await h.clicar('main button:has-text("Novo documento")'); await h.clicar(h.page.locator('[role=menuitem]').filter({ hasText: 'Laudo externo' }).first(), 1000); } },
            { legenda: 'A conclusão vem de cada risco, na aba Riscos: atividade especial para o LTCAT, grau e anexo da NR-15 e anexo da NR-16 para o laudo de insalubridade e periculosidade.', foto: true,
                acao: async (h) => { await h.page.keyboard.press('Escape'); await h.page.waitForTimeout(500); await h.clicar('main [role=tab]:text-is("Riscos")', 1200); await h.clicar(h.page.locator('main button[aria-label="Editar"]').first(), 1000); await h.mostrar(dialogo(h).getByText('Insalubridade (NR-15)')); } },
        ],
    },
    {
        video: 'seguranca-do-trabalho/maquinas-nr-12',
        login: 'admin',
        inicio: '/sst/empresas',
        passos: [
            { legenda: 'As máquinas e equipamentos da NR-12 ficam na aba Máquinas da empresa atendida, com a situação de cada uma: adequada, com pendências ou interditada.', foto: true,
                acao: async (h) => { await h.clicar('main a:text-is("Metalúrgica Horizonte")', 1500); await h.clicar('main [role=tab]:has-text("Máquinas")', 1200); } },
            { legenda: 'Clique na seta para ver as não conformidades da máquina. A que já está no plano de ação mostra isso na linha.', foto: true,
                acao: (h) => h.clicar(h.page.locator('main div.flex:has(p:text-is("Torno mecânico")) > button[aria-label="Ver não conformidades"]'), 800) },
            { legenda: 'Para registrar um problema, clique em Não conformidade, escolha o assunto da NR-12, descreva e escolha a gravidade.', foto: true,
                acao: async (h) => { await h.clicar('main button:has-text("Não conformidade")'); await opcao(h, campo(h, 'Assunto da NR-12 *'), 'Sinalização'); await h.digitar(campo(h, 'O que está errado *'), 'Falta placa de uso obrigatório de protetor facial'); await opcao(h, campo(h, 'Gravidade'), 'Baixa'); } },
            { legenda: 'Com Criar ação marcado, a correção entra no plano de ação. Concluir a ação corrige a não conformidade e a situação da máquina se atualiza.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Salvar")'), 1500) },
            { legenda: 'Para cadastrar outra máquina, clique em Nova máquina e preencha nome, tipo, setor, série, ano, energia, manual e capacitação dos operadores.', foto: true,
                acao: async (h) => { await h.clicar('main button:has-text("Nova máquina")'); await h.digitar(campo(h, 'Nome *'), 'Furadeira de bancada'); await h.digitar(campo(h, 'Tipo'), 'Furadeira'); await opcao(h, campo(h, 'Energia'), 'Elétrica'); } },
            { legenda: 'Clique em Salvar. Marque Máquina interditada quando ela não puder ser usada até a correção.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Salvar")'), 1500) },
        ],
    },
    {
        video: 'seguranca-do-trabalho/pcmso-e-aso',
        login: 'admin',
        inicio: '/sst/exames',
        passos: [
            { legenda: 'Em Exames ficam o catálogo de exames da clínica e os exames vencidos ou que vencem em 30 dias, de todas as empresas atendidas.', foto: true,
                acao: (h) => h.mostrar('aside a[href="/sst/exames"]') },
            { legenda: 'Para começar o catálogo, use Adicionar exames comuns ou cadastre um a um em Novo exame, com o código do eSocial.',
                acao: (h) => h.mostrar('main button:has-text("Adicionar exames comuns")') },
            { legenda: 'O PCMSO de cada empresa fica na aba PCMSO da ficha: que exames cada cargo ou GHE faz e de quanto em quanto tempo. Embaixo, a situação de cada funcionário.', foto: true,
                acao: async (h) => { await h.clicar('aside a[href="/sst/empresas"]', 1200); await h.clicar('main a:text-is("Metalúrgica Horizonte")', 1500); await h.clicar('main [role=tab]:has-text("PCMSO")', 1200); } },
            { legenda: 'Clique em Adicionar exame, escolha o exame, para quem vale, a periodicidade em meses e em que tipos de ASO ele entra.', foto: true,
                acao: async (h) => { await h.clicar('main button:has-text("Adicionar exame")'); await opcao(h, campo(h, 'Exame *'), 'Acuidade visual'); await h.digitar(campo(h, 'Periódico a cada (meses)'), '24'); } },
            { legenda: 'Clique em Salvar. O vencimento de cada exame feito passa a seguir esta regra.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Salvar")'), 1500) },
            { legenda: 'Os atestados ficam na aba ASO, com o tipo, a data, o resultado e se já foram emitidos.', foto: true,
                acao: (h) => h.clicar('main [role=tab]:has-text("ASO")', 1200) },
            { legenda: 'Em Novo ASO, escolha o funcionário e o tipo. Os exames que o PCMSO pede aparecem sozinhos; informe a data e o resultado de cada um.', foto: true,
                acao: async (h) => { await h.clicar('main button:has-text("Novo ASO")'); await opcao(h, campo(h, 'Funcionário *'), 'Fernanda Lopes'); await opcao(h, campo(h, 'Tipo *'), 'Admissional'); await opcao(h, campo(h, 'Resultado'), 'Apto'); } },
            { legenda: 'Clique em Salvar. O ASO fica como rascunho e ainda pode ser editado.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Salvar")'), 1500) },
            { legenda: 'Clique em Emitir. O ASO emitido fica travado, com empresa, riscos, exames e médico daquele dia, e ganha o botão PDF para imprimir e assinar.', foto: true,
                acao: async (h) => { h.page.once('dialog', (d) => d.accept()); await h.clicar(h.page.locator('main div.flex:has(p:text-is("Fernanda Lopes"))').locator('button:has-text("Emitir")').first(), 1500); } },
        ],
    },
    {
        video: 'seguranca-do-trabalho/agenda-de-exames',
        login: 'admin',
        inicio: '/sst/agenda',
        passos: [
            { legenda: 'A Agenda de exames mostra em colunas os exames agendados, realizados, as faltas e os cancelados. Cada agendamento também entra na Agenda do sistema.', foto: true,
                acao: (h) => h.mostrar('aside a[href="/sst/agenda"]') },
            { legenda: 'Quando o funcionário tem WhatsApp no cadastro, ele recebe um lembrete na véspera. O cartão mostra se o lembrete foi agendado.',
                acao: (h) => h.mostrar(h.page.getByText('Lembrete no WhatsApp').first()) },
            { legenda: 'Para agendar, clique em Agendar exame, escolha a empresa, o funcionário, o tipo, a data e a hora e o local.', foto: true,
                acao: async (h) => { await h.clicar('main button:has-text("Agendar exame")'); await opcao(h, campo(h, 'Empresa *'), 'Metalúrgica Horizonte'); await opcao(h, campo(h, 'Funcionário *'), 'Fernanda Lopes'); await opcao(h, campo(h, 'Tipo *'), 'Periódico'); await campo(h, 'Data e hora *').fill('2027-01-05T08:30'); await h.digitar(campo(h, 'Local'), 'Clínica, unidade Centro'); } },
            { legenda: 'Deixe marcado Avisar pelo WhatsApp na véspera e clique em Salvar.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Salvar")'), 1500) },
            { legenda: 'No dia, marque Realizado ou Faltou. O lápis remarca, e o lembrete e a Agenda acompanham a nova data. O X cancela.', foto: true,
                acao: (h) => h.mostrar(h.page.locator('main button:has-text("Realizado")').first()) },
            { legenda: 'Em Exames, cada exame vencido ou perto de vencer tem o botão Agendar, que já abre o agendamento com o funcionário escolhido.', foto: true,
                acao: (h) => h.clicar('aside a[href="/sst/exames"]', 1500) },
            { legenda: 'Para convocar vários de uma vez, marque os exames, clique em Convocar selecionados e informe o dia, o primeiro horário e os minutos por pessoa.', foto: true,
                acao: async (h) => { await h.clicar('main label:has-text("Selecionar todos")'); await h.clicar('main button:has-text("Convocar selecionados")', 1000); await h.digitar('#cv-place', 'Clínica, unidade Centro'); } },
            { legenda: 'Clique em Convocar. Cada funcionário ganha um horário na Agenda de exames, com o lembrete no WhatsApp na véspera.',
                acao: async (h) => { await h.clicar(dialogo(h).locator('button:has-text("Convocar")'), 1500); await h.clicar('aside a[href="/sst/agenda"]', 1500); } },
        ],
    },
    {
        video: 'seguranca-do-trabalho/credenciados',
        login: 'admin',
        inicio: '/sst/credenciados',
        passos: [
            { legenda: 'Credenciados guarda as clínicas e os laboratórios parceiros que fazem exames para você, com a tabela de preço de cada um.', foto: true,
                acao: (h) => h.mostrar('aside a[href="/sst/credenciados"]') },
            { legenda: 'Em Novo credenciado, informe o nome, o CNPJ e o contato. Na tabela de preço, diga quanto ele cobra por exame.', foto: true,
                acao: async (h) => { await h.clicar('main button:has-text("Novo credenciado")'); await h.digitar('#pv-name', 'Clínica Imagem Norte'); await h.digitar('#pv-city', 'Campinas'); await h.digitar('#pv-uf', 'SP'); await h.digitar(dialogo(h).locator('input[aria-label^="Preço de Hemograma"]'), '20'); } },
            { legenda: 'Clique em Salvar. Na sala de atendimento, cada exame do dia tem o campo Feito por, e o custo sai da tabela do credenciado.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Salvar")'), 1500) },
            { legenda: 'Na aba Repasses ficam os exames do mês de cada credenciado. Lançar repasse cria a conta em Financeiro, A pagar.', foto: true,
                acao: (h) => h.clicar('main [role="tab"]:has-text("Repasses")', 1800) },
        ],
    },
    {
        video: 'seguranca-do-trabalho/vacinacao',
        login: 'admin',
        inicio: '/sst/vacinas',
        passos: [
            { legenda: 'A Vacinação mostra a carteira de vacinação dos funcionários, as doses atrasadas, as que vencem em 30 dias e quem está em dia.', foto: true,
                acao: (h) => h.mostrar('aside a[href="/sst/vacinas"]') },
            { legenda: 'Na aba Vacinas fica o catálogo, com o número de doses, o intervalo entre elas e o reforço. Adicionar vacinas comuns traz as mais usadas.', foto: true,
                acao: (h) => h.clicar('main [role="tab"]:has-text("Vacinas")', 1200) },
            { legenda: 'Para registrar, clique em Registrar vacina, escolha o funcionário e a vacina. A dose já vem com a próxima. Informe a data, o lote e o local.', foto: true,
                acao: async (h) => { await h.clicar('main button:has-text("Registrar vacina")'); await opcao(h, campo(h, 'Funcionário *'), 'Elias Moura'); await opcao(h, campo(h, 'Vacina *'), 'Febre amarela'); await h.digitar('#vd-lot', 'FA2611'); await h.digitar('#vd-place', 'Clínica, unidade Centro'); } },
            { legenda: 'Ao salvar, a carteira mostra a próxima dose ou o reforço. Em vermelho ficam as atrasadas, e Registrar dose já abre a dose seguinte.', foto: true,
                acao: async (h) => { await h.clicar(dialogo(h).locator('button:has-text("Salvar")'), 1200); await h.clicar('main [role="tab"]:has-text("Carteira")', 800); await h.clicar('main .cursor-pointer >> nth=0', 1200); } },
        ],
    },
    {
        video: 'seguranca-do-trabalho/sala-de-atendimento',
        login: 'admin',
        inicio: '/sst/atendimento',
        passos: [
            { legenda: 'A Sala de atendimento mostra a fila do dia: quem aguarda, quem foi chamado ou está em consulta e quem já terminou, com a senha de cada um.', foto: true,
                acao: (h) => h.mostrar('aside a[href="/sst/atendimento"]') },
            { legenda: 'Quem chegou sem agendamento entra pela Chegada sem agendamento: escolha a empresa, o funcionário e o tipo de exame.', foto: true,
                acao: async (h) => { await h.clicar('main button:has-text("Chegada sem agendamento")'); await opcao(h, campo(h, 'Empresa *'), 'Metalúrgica Horizonte'); await opcao(h, campo(h, 'Funcionário *'), 'Elias Moura'); } },
            { legenda: 'Clique em Registrar chegada. A pessoa entra na fila com a próxima senha.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Registrar chegada")'), 1500) },
            { legenda: 'Escolha a sala e clique em Chamar. A senha e o nome aparecem no painel da TV, com aviso sonoro.', foto: true,
                acao: (h) => h.clicar(h.page.locator('main button:has-text("Chamar")').first(), 1500) },
            { legenda: 'Atender abre a consulta. Na Ficha clínica ficam a anamnese, o exame físico, o médico examinador e a conclusão.', foto: true,
                acao: async (h) => { await h.clicar(h.page.locator('main .shadow-sm').filter({ hasText: 'Beatriz Fonseca' }).getByRole('button', { name: 'Atender', exact: true }), 1500); await h.digitar(dialogo(h).locator('textarea').first(), 'Sem queixas no momento.'); } },
            { legenda: 'Em Sinais vitais, lance pressão, frequência, saturação, peso e altura. O IMC sai na hora, com a classificação.', foto: true,
                acao: async (h) => { await h.clicar(dialogo(h).locator('[role=tab]:has-text("Sinais vitais")'), 800); await h.digitar('#v-pas', '130'); await h.digitar('#v-pad', '85'); await h.digitar('#v-fc', '76'); await h.digitar('#v-weight', '92'); await h.digitar('#v-height', '1.70'); } },
            { legenda: 'Em Exames do dia estão os exames que o PCMSO pede. Na audiometria, os limiares viram o audiograma na hora e acima de 25 dB o resultado fica Alterado.',
                acao: (h) => h.clicar(dialogo(h).locator('[role=tab]:has-text("Exames do dia")'), 1500) },
            { legenda: 'Salvar guarda a consulta. O botão Prontuário mostra a linha do tempo do funcionário, com os audiogramas de referência e mais recente lado a lado.', foto: true,
                acao: async (h) => { await h.clicar(dialogo(h).locator('button:has-text("Salvar")'), 1200); await h.clicar(dialogo(h).locator('button:has-text("Prontuário")'), 1800); } },
            { legenda: 'Na aba Fichas clínicas ficam os modelos de anamnese. Dá para criar a ficha padrão ou montar uma nova com seções e perguntas.', foto: true,
                acao: async (h) => { await h.page.keyboard.press('Escape'); await h.page.waitForTimeout(400); await h.page.keyboard.press('Escape'); await h.page.waitForTimeout(400); await h.clicar('main [role="tab"]:has-text("Fichas clínicas")', 1200); } },
            { legenda: 'O painel de chamada vai para a TV da recepção: senha em destaque, primeiro nome com a inicial e a sala.', foto: true,
                acao: (h) => h.ir('/sst/painel-chamada') },
        ],
    },
    {
        video: 'seguranca-do-trabalho/afastamentos-e-acidentes',
        login: 'admin',
        inicio: '/sst/afastamentos',
        passos: [
            { legenda: 'Afastamentos e acidentes mostra quem está afastado hoje, quantos já são pagos pelo INSS, as CATs a emitir e os dias de afastamento no ano.', foto: true,
                acao: (h) => h.mostrar('aside a[href="/sst/afastamentos"]') },
            { legenda: 'Quem ficou 30 dias ou mais afastado precisa de exame de retorno. O botão Agendar retorno já abre a Agenda de exames com o funcionário.', foto: true,
                acao: (h) => h.mostrar(h.page.locator('main a:has-text("Agendar retorno")').first()) },
            { legenda: 'Para lançar um afastamento, clique em Novo afastamento, escolha a empresa, o funcionário, o motivo, o CID e o início. O retorno fica em branco até a pessoa voltar.', foto: true,
                acao: async (h) => { await h.clicar('main button:has-text("Novo afastamento")'); await opcao(h, campo(h, 'Empresa *'), 'Metalúrgica Horizonte'); await opcao(h, campo(h, 'Funcionário *'), 'Elias Moura'); await h.digitar(campo(h, 'CID'), 'M545'); } },
            { legenda: 'Clique em Salvar. O sistema conta os dias e avisa quando passar dos 15 dias pagos pela empresa.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Salvar")'), 1500) },
            { legenda: 'Para um acidente, clique em Registrar acidente e preencha o que aconteceu: data e hora, tipo, local, parte do corpo, agente causador, lesão e CID.', foto: true,
                acao: async (h) => { await h.clicar('main button:has-text("Registrar acidente")'); await opcao(h, campo(h, 'Empresa *'), 'Metalúrgica Horizonte'); await opcao(h, campo(h, 'Funcionário *'), 'Beatriz Fonseca'); await campo(h, 'Data e hora *').fill('2026-12-22T09:15'); await h.digitar(campo(h, 'Local'), 'Usinagem, torno 2'); await h.digitar(campo(h, 'Parte do corpo atingida'), 'Dedo indicador'); await h.digitar(campo(h, 'Agente causador'), 'Ferramenta de corte'); await h.digitar(campo(h, 'Natureza da lesão'), 'Corte'); } },
            { legenda: 'Ao salvar, entra em Tarefas a tarefa Emitir CAT, com o prazo legal. Na aba Acidentes e CAT, o botão CAT gera o PDF.',
                acao: async (h) => { await h.clicar(dialogo(h).locator('button:has-text("Salvar")'), 1500); await h.clicar('main [role="tab"]:has-text("Acidentes e CAT")', 1000); } },
            { legenda: 'No Simulador do FAP, informe o RAT, a folha e os percentis do extrato. Ele mostra o FAP, o RAT ajustado e quanto a empresa economiza ou paga a mais.', foto: true,
                acao: (h) => h.clicar('main [role="tab"]:has-text("Simulador do FAP")', 1000) },
            { legenda: 'Em CNAE × CID, os afastamentos aparecem agrupados pela atividade da empresa e pelo capítulo da CID, com dias e casos ligados ao trabalho.', foto: true,
                acao: (h) => h.clicar('main [role="tab"]:has-text("CNAE")', 1000) },
        ],
    },
    {
        video: 'seguranca-do-trabalho/epi-e-epc',
        login: 'admin',
        inicio: '/sst/epi',
        passos: [
            { legenda: 'EPI e EPC mostra os alertas: CA vencido ou vencendo, trocas dos próximos dias, estoque abaixo do mínimo e EPC com manutenção vencida.', foto: true,
                acao: (h) => h.mostrar('aside a[href="/sst/epi"]') },
            { legenda: 'Cada alerta tem o botão para resolver: atualizar o CA, abrir o Estoque, trocar o EPI ou registrar a manutenção.',
                acao: (h) => h.mostrar(h.page.locator('main button:has-text("Trocar")').first()) },
            { legenda: 'Para cadastrar um EPI, clique em Novo EPI. Informe o nome, o grupo, o número e a validade do CA e de quantos em quantos dias ele é trocado.', foto: true,
                acao: async (h) => { await h.clicar('main button:has-text("Novo EPI")'); await h.digitar(campo(h, 'Nome'), 'Avental de raspa'); await opcao(h, campo(h, 'Grupo (NR-6)'), 'Tronco'); await h.digitar(campo(h, 'Número do CA'), '15532'); await campo(h, 'Validade do CA').fill('2028-03-31'); await h.digitar(campo(h, 'Troca a cada (dias)'), '90'); } },
            { legenda: 'Ligue o EPI a um produto do Estoque: cada entrega dá baixa sozinha. A entrada é feita em Produtos, inclusive pelo XML da nota de compra.',
                acao: async (h) => { await h.mostrar(campo(h, 'Produto do Estoque (baixa na entrega)')); await h.clicar(dialogo(h).locator('button:has-text("Salvar")'), 1500); } },
            { legenda: 'No Catálogo de EPI ficam o cadastro em lote, a atualização dos CAs pelo arquivo do Ministério do Trabalho e as etiquetas com QR Code.', foto: true,
                acao: (h) => h.clicar('main [role="tab"]:has-text("Catálogo de EPI")', 1000) },
            { legenda: 'Para entregar, clique em Entregar EPI. Escolha o EPI, a empresa e um ou vários funcionários. Com vários, a entrega é feita em lote.', foto: true,
                acao: async (h) => { await h.clicar('main button:has-text("Entregar EPI")'); await opcao(h, campo(h, 'EPI'), 'Óculos de proteção'); await opcao(h, campo(h, 'Empresa'), 'Metalúrgica Horizonte'); await h.clicar(dialogo(h).locator('label:has-text("Elias Moura") button[role=checkbox]')); } },
            { legenda: 'Clique em Registrar entrega. O funcionário assina na tela com o dedo e pode tirar uma selfie. A data, a hora e o local ficam gravados.', foto: true,
                acao: async (h) => {
                    await h.clicar(dialogo(h).locator('button:has-text("Registrar entrega")'), 1500);
                    const box = await dialogo(h).locator('canvas').boundingBox();
                    await h.page.mouse.move(box.x + 30, box.y + 80); await h.page.mouse.down();
                    for (let i = 0; i < 36; i++) await h.page.mouse.move(box.x + 30 + i * 10, box.y + 80 + Math.sin(i / 2.2) * 28 - i * 0.6, { steps: 2 });
                    await h.page.mouse.up();
                } },
            { legenda: 'Clique em Confirmar assinatura. A entrega assinada não pode mais ser alterada nem excluída.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Confirmar assinatura")'), 2000) },
            { legenda: 'Em Entregas, a seta registra a devolução, que pode voltar ao estoque, e o ícone de folha imprime a ficha de EPI do funcionário.', foto: true,
                acao: (h) => h.mostrar(h.page.locator('main button[aria-label="Ficha de EPI do funcionário"]').first()) },
            { legenda: 'Em EPC ficam os equipamentos de proteção coletiva. Cada um tem a manutenção periódica com tarefa em Tarefas. Concluir a tarefa já agenda a próxima.', foto: true,
                acao: (h) => h.clicar('main [role="tab"]:has-text("EPC")', 1000) },
        ],
    },
    {
        video: 'seguranca-do-trabalho/treinamentos',
        login: 'admin',
        inicio: '/sst/treinamentos',
        passos: [
            { legenda: 'Treinamentos mostra quem está sem o treinamento exigido, quem tem o certificado vencido ou vencendo e as turmas previstas.', foto: true,
                acao: (h) => h.mostrar('aside a[href="/sst/treinamentos"]') },
            { legenda: 'Na lista de pendências, o botão Inscrever leva o funcionário para a próxima turma daquele curso.',
                acao: (h) => h.mostrar(h.page.locator('main button:has-text("Inscrever")').first()) },
            { legenda: 'Desde 16/07/2026 a NR-35 só vale presencial. Quem fez o curso a distância aparece aqui, com prazo até 16/07/2027 para refazer numa turma presencial.',
                acao: (h) => h.mostrar(h.page.getByText('Inscrever em turma presencial').first()) },
            { legenda: 'Em Cursos ficam os treinamentos das NRs, com a carga horária, a reciclagem e as empresas ou cargos que exigem cada um.', foto: true,
                acao: (h) => h.clicar('main [role="tab"]:has-text("Cursos")', 1000) },
            { legenda: 'O botão Cursos das NRs cadastra de uma vez os cursos que faltam, já com a carga horária e a reciclagem das normas, inclusive os da nova NR-10.',
                acao: (h) => h.mostrar('main button:has-text("Cursos das NRs")') },
            { legenda: 'Clique em Novo curso. Informe o nome, a norma, a carga horária, a reciclagem e o conteúdo, que vai no certificado. Em Exigido para, escolha a empresa e o cargo.', foto: true,
                acao: async (h) => {
                    await h.clicar('main button:has-text("Novo curso")');
                    await h.digitar(campo(h, 'Nome'), 'Espaço confinado'); await h.digitar(campo(h, 'Norma'), 'NR-33');
                    await h.digitar(campo(h, 'Carga horária (h)'), '16'); await h.digitar(campo(h, 'Reciclagem (meses)'), '12');
                    await h.digitar(campo(h, 'Conteúdo programático'), 'Reconhecimento e controle de riscos; permissão de entrada; resgate');
                    await h.clicar(dialogo(h).locator('button:has-text("Empresa ou cargo")'));
                    await opcao(h, dialogo(h).locator('button[role=combobox]').nth(0), 'Metalúrgica Horizonte');
                    await opcao(h, dialogo(h).locator('button[role=combobox]').nth(1), 'Soldador');
                } },
            { legenda: 'Salve. Para marcar a turma, clique em Nova turma ou evento, escolha o curso, a empresa, a modalidade, a data, o local, o instrutor, as vagas e o valor por participante. NR-35 só aceita turma presencial.', foto: true,
                acao: async (h) => {
                    await h.clicar(dialogo(h).locator('button:has-text("Salvar")'), 1500);
                    await h.clicar('main button:has-text("Nova turma ou evento")');
                    await opcao(h, campo(h, 'Curso'), 'Espaço confinado'); await opcao(h, campo(h, 'Empresa'), 'Metalúrgica Horizonte');
                    const d = new Date(Date.now() + 8 * 864e5); const z = (n) => String(n).padStart(2, '0');
                    await campo(h, 'Início').fill(`${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T08:00`);
                    await h.digitar(campo(h, 'Local'), 'Sala de treinamento'); await opcao(h, campo(h, 'Instrutor'), 'Eng. Roberto Lins');
                    await h.digitar(campo(h, 'Vagas'), '10'); await h.digitar(campo(h, 'Valor por participante'), '350'); await h.digitar(campo(h, 'Custo da turma'), '900');
                } },
            { legenda: 'Ao salvar, a turma entra na Agenda. Clique em Inscrever e em Só quem precisa: entram os funcionários que ainda não têm o curso em dia.', foto: true,
                acao: async (h) => {
                    await h.clicar(dialogo(h).locator('button:has-text("Salvar")'), 2000);
                    await h.clicar(dialogo(h).locator('button:has-text("Inscrever")'));
                    await h.clicar(dialogo(h).locator('button:has-text("Só quem precisa")'));
                } },
            { legenda: 'Os inscritos com WhatsApp recebem o lembrete na véspera. No dia, cada um assina a presença na tela.',
                acao: async (h) => {
                    await h.clicar(dialogo(h).locator('button:has-text("Inscrever")').last(), 1500);
                    await h.clicar(dialogo(h).locator('button:has-text("Assinar")').first());
                    const box = await dialogo(h).locator('canvas').boundingBox();
                    await h.page.mouse.move(box.x + 30, box.y + 80); await h.page.mouse.down();
                    for (let i = 0; i < 36; i++) await h.page.mouse.move(box.x + 30 + i * 10, box.y + 80 + Math.sin(i / 2.2) * 28 - i * 0.6, { steps: 2 });
                    await h.page.mouse.up();
                    await h.clicar(dialogo(h).locator('button:has-text("Confirmar presença")'), 1500);
                } },
            { legenda: 'Marque a presença, a nota e a aprovação. Em Concluir turma saem os certificados, com validade e QR Code de conferência. A Lista de presença imprime as assinaturas.', foto: true,
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Concluir turma")'), 1800) },
            { legenda: 'Em Financeiro aparecem a receita, o custo e o resultado de cada turma. Cobrar lança uma conta em Contas a Receber para cada empresa.', foto: true,
                acao: async (h) => { await h.page.keyboard.press('Escape'); await h.clicar('main [role="tab"]:has-text("Financeiro")', 1000); } },
        ],
    },
    {
        video: 'seguranca-do-trabalho/cipa-e-brigada',
        login: 'admin',
        inicio: '/sst/cipa',
        passos: [
            { legenda: 'CIPA e brigada reúne os mandatos da CIPA de cada empresa, a brigada de incêndio e as ordens de serviço da NR-1.', foto: true,
                acao: (h) => h.mostrar('aside a[href="/sst/cipa"]') },
            { legenda: 'Para começar a eleição de uma empresa, clique em Novo mandato. Informe a empresa, o nome, o período e quantos titulares e suplentes serão eleitos.', foto: true,
                acao: async (h) => {
                    await h.clicar('main button:has-text("Novo mandato")');
                    await opcao(h, campo(h, 'Empresa'), 'Metalúrgica Horizonte');
                    await h.digitar(campo(h, 'Nome'), 'CIPA 2027/2028');
                    const y = new Date().getFullYear() + 1;
                    await campo(h, 'Início do mandato').fill(`${y}-02-01`); await campo(h, 'Fim do mandato').fill(`${y + 1}-01-31`);
                } },
            { legenda: 'Salve. Em Inscrever candidato, escolha cada funcionário que se candidatou. O número na cédula segue a ordem de inscrição.', foto: true,
                acao: async (h) => {
                    await h.clicar(dialogo(h).locator('button:has-text("Salvar")'), 1500);
                    for (const nome of ['Fernanda Lopes', 'Daniela Barros']) {
                        await h.clicar(dialogo(h).locator('button:has-text("Inscrever candidato")'));
                        await h.clicar(campo(h, 'Funcionário'));
                        const op = h.page.locator('[role=option]').filter({ hasText: nome }).first();
                        await h.clicar((await op.count()) ? op : h.page.locator('[role=option]').first());
                        await h.clicar(dialogo(h).locator('button:has-text("Inscrever")').last(), 1200);
                    }
                } },
            { legenda: 'Clique em Abrir votação e escolha até quando ela vai. Cada funcionário recebe no WhatsApp um link pessoal para votar uma vez, pelo celular.', foto: true,
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Abrir votação")')) },
            { legenda: 'O voto é secreto: a tela mostra só quem já votou, nunca em quem. Para quem não tem WhatsApp, copie o link e entregue só a essa pessoa.', foto: true,
                acao: async (h) => { await h.clicar(dialogo(h).locator('button:has-text("Abrir votação")'), 2000); await h.mostrar(dialogo(h).getByText('votaram', { exact: false }).first()); } },
            { legenda: 'No fim, Encerrar e apurar conta os votos. Os mais votados entram como titulares e suplentes, e a Ata da apuração sai pronta para imprimir.',
                acao: (h) => h.mostrar(dialogo(h).locator('button:has-text("Encerrar e apurar")')) },
            { legenda: 'No mandato em curso ficam os membros, com presidente, vice e secretário, e as reuniões. Gerar calendário anual cria as 12 reuniões ordinárias na Agenda.', foto: true,
                acao: async (h) => {
                    await h.page.keyboard.press('Escape'); await h.page.waitForTimeout(600);
                    await h.clicar(h.page.locator('main tr').filter({ hasText: 'Em mandato' }).first(), 1500);
                    await h.mostrar(dialogo(h).getByText('Reuniões', { exact: true }));
                } },
            { legenda: 'Em cada reunião, Registrar guarda a pauta e a ata. Marcar SIPAT cria o evento em Treinamentos, com inscrição e lembrete.',
                acao: (h) => h.mostrar(dialogo(h).locator('button:has-text("Marcar SIPAT")')) },
            { legenda: 'Na aba Brigada de incêndio ficam os brigadistas de cada empresa. A validade vem do certificado do curso NR-23 feito em Treinamentos.', foto: true,
                acao: async (h) => { await h.page.keyboard.press('Escape'); await h.page.waitForTimeout(600); await h.clicar('main [role="tab"]:has-text("Brigada de incêndio")', 1000); } },
            { legenda: 'Em Ordens de serviço, clique em Nova ordem de serviço, escolha a empresa e o cargo e clique em Gerar texto: entram os riscos do cargo e os EPIs entregues.', foto: true,
                acao: async (h) => {
                    await h.clicar('main [role="tab"]:has-text("Ordens de serviço")', 1000);
                    await h.clicar('main button:has-text("Nova ordem de serviço")');
                    await opcao(h, campo(h, 'Empresa'), 'Metalúrgica Horizonte');
                    await opcao(h, campo(h, 'Cargo'), 'Soldador');
                    await h.clicar(dialogo(h).locator('button:has-text("Gerar texto")'), 1500);
                } },
            { legenda: 'Revise e clique em Emitir. Cada funcionário do cargo assina a ciência na tela, e Imprimir com as ciências gera o documento com as assinaturas.', foto: true,
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Emitir")'), 2000) },
        ],
    },
    {
        video: 'seguranca-do-trabalho/inspecoes-e-denuncias',
        login: 'admin',
        inicio: '/sst/inspecoes',
        passos: [
            { legenda: 'Inspeções e denúncias reúne as inspeções com checklist, a investigação de acidentes, o canal de denúncias anônimo e o quadro de acidentes da NR-4.', foto: true,
                acao: (h) => h.mostrar('aside a[href="/sst/inspecoes"]') },
            { legenda: 'Em Checklists ficam os modelos de inspeção, com os itens agrupados por seção. Há modelos prontos para começar.', foto: true,
                acao: (h) => h.clicar('main [role="tab"]:has-text("Checklists")', 1000) },
            { legenda: 'Para inspecionar, clique em Nova inspeção, escolha a empresa e o checklist e informe o local. Funciona no celular.', foto: true,
                acao: async (h) => {
                    await h.clicar('main [role="tab"]:has-text("Inspeções")', 800);
                    await h.clicar('main button:has-text("Nova inspeção")');
                    await opcao(h, campo(h, 'Empresa'), 'Metalúrgica Horizonte');
                    await opcao(h, campo(h, 'Checklist'), 'Inspeção geral de segurança');
                    await h.digitar(campo(h, 'Local'), 'Setor de solda');
                } },
            { legenda: 'Marque cada item como Conforme, Não conforme ou Não se aplica. No item não conforme, anote o que encontrou e tire fotos com o celular.', foto: true,
                acao: async (h) => {
                    const itens = dialogo(h).locator('div.rounded-lg.border');
                    const n = await itens.count();
                    for (let i = 0; i < n; i++) {
                        const b = itens.nth(i).locator(`button:text-is("${i === 2 ? 'Não conforme' : 'Conforme'}")`);
                        if (await b.count()) await h.clicar(b.first(), 150);
                    }
                    await h.digitar(dialogo(h).locator('textarea[placeholder="O que foi encontrado"]').first(), 'Extintor do corredor vencido em novembro');
                    await h.mostrar(dialogo(h).getByText('Gerar ação no plano e tarefa').first());
                } },
            { legenda: 'Concluir inspeção grava o resultado. Cada item não conforme vira uma ação no plano de ação da empresa e uma tarefa em Tarefas. Sem internet, a inspeção fica no aparelho e é enviada quando o sinal voltar.', foto: true,
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Concluir inspeção")'), 2000) },
            { legenda: 'Na aba Investigação de acidentes, clique em Investigar. Registre a equipe, a sequência dos fatos, as causas e os por quês até a causa raiz.', foto: true,
                acao: async (h) => {
                    await h.clicar('main [role="tab"]:has-text("Investigação de acidentes")', 1000);
                    await h.clicar(h.page.locator('main button:has-text("Investigar")').first(), 1000);
                } },
            { legenda: 'Inclua as ações para não acontecer de novo. Elas entram no plano e em Tarefas. O ícone de documento imprime o relatório da investigação.',
                acao: (h) => h.mostrar(dialogo(h).getByText('Ações para não acontecer de novo')) },
            { legenda: 'Em Denúncias, ative o canal de cada empresa. Divulgue o link ou imprima o cartaz com o QR Code. Quem denuncia não precisa se identificar.', foto: true,
                acao: async (h) => {
                    await h.page.keyboard.press('Escape'); await h.page.waitForTimeout(600);
                    await h.clicar('main [role="tab"]:has-text("Denúncias")', 1000);
                    await h.clicar(h.page.locator('main button:has-text("Metalúrgica Horizonte")').first(), 1500);
                } },
            { legenda: 'Cada denúncia tem protocolo. Mude a situação, responda ao denunciante e faça anotações internas. Tudo fica no histórico, com quem abriu e quando.', foto: true,
                acao: async (h) => {
                    await h.page.keyboard.press('Escape'); await h.page.waitForTimeout(600);
                    await h.clicar(h.page.locator('main tr').filter({ hasText: 'Em apuração' }).first(), 1500);
                } },
            { legenda: 'O Quadro NR-4 mostra os acidentes por setor no período. Informe as horas trabalhadas para ver as taxas de frequência e de gravidade, e imprima.', foto: true,
                acao: async (h) => {
                    await h.page.keyboard.press('Escape'); await h.page.waitForTimeout(600);
                    await h.clicar('main [role="tab"]:has-text("Quadro NR-4")', 1000);
                    await h.digitar(h.page.locator('main label:text-is("Horas trabalhadas no período") + *'), '176000');
                } },
        ],
    },
    {
        video: 'seguranca-do-trabalho/avaliacao-psicossocial',
        login: 'admin',
        inicio: '/sst/psicossocial',
        passos: [
            { legenda: 'A Avaliação psicossocial atende à NR-1: pesquisa anônima com os funcionários, resultado por setor e plano de ação no PGR.', foto: true,
                acao: (h) => h.mostrar('aside a[href="/sst/psicossocial"]') },
            { legenda: 'Em Nova avaliação, escolha a empresa e um questionário pronto, ou monte o seu. Cada pergunta tem um fator e um peso. Setor com menos respostas que o mínimo não aparece no resultado.', foto: true,
                acao: async (h) => {
                    await h.clicar('main button:has-text("Nova avaliação")', 1200);
                    await opcao(h, campo(h, 'Empresa'), 'Metalúrgica Horizonte');
                    await h.mostrar(dialogo(h).getByText('Perguntas (').first());
                } },
            { legenda: 'Com a avaliação aberta, clique em Divulgar. Envie o convite pelo WhatsApp, e-mail ou SMS, ou imprima o cartaz com o QR Code. O link não identifica quem responde.', foto: true,
                acao: async (h) => {
                    await h.tecla('Escape');
                    await h.clicar(h.page.locator('main button:has-text("Divulgar")').first(), 1500);
                } },
            { legenda: 'O funcionário abre o link no celular, escolhe o setor e responde de Nunca a Sempre. Não pedimos nome, CPF, telefone nem e-mail.', foto: true,
                acao: async (h) => {
                    const link = await dialogo(h).locator('input[readonly]').inputValue();
                    await h.ir(new URL(link).pathname + '?c=qr');
                    await opcao(h, h.page.locator('button[role="combobox"]').first(), 'Solda');
                    const grupos = h.page.locator('[role="radiogroup"]');
                    for (let i = 0; i < Math.min(4, await grupos.count()); i++) await h.clicar(grupos.nth(i).locator('button').nth(1 + (i % 3)), 150);
                } },
            { legenda: 'Respondeu no papel? Em Lançar, imprima o questionário em branco e digite cada folha. Também dá para importar uma planilha.', foto: true,
                acao: async (h) => {
                    await h.ir('/sst/psicossocial');
                    await h.clicar(h.page.locator('main button:has-text("Lançar")').first(), 1500);
                } },
            { legenda: 'Em Resultado, cada fator tem uma nota de 0 a 100 por setor, com semáforo: verde, amarelo ou vermelho. As setas comparam com a avaliação anterior.', foto: true,
                acao: async (h) => {
                    await h.tecla('Escape');
                    await h.clicar(h.page.locator('main button:has-text("Resultado")').first(), 1500);
                } },
            { legenda: 'Levar ao PGR registra os fatores em amarelo e vermelho no inventário de riscos, com ação no plano, responsável, prazo e tarefa. Analisar com IA sugere as prioridades, e Relatório imprime tudo.', foto: true,
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Levar ao PGR")'), 2000) },
        ],
    },
    {
        video: 'seguranca-do-trabalho/matriz-de-risco',
        login: 'admin',
        inicio: '/sst/matriz',
        passos: [
            { legenda: 'A matriz de risco transforma probabilidade e severidade no nível do risco. Enquanto a clínica não cadastra a sua, vale a padrão do sistema, 5 por 5.', foto: true,
                acao: (h) => h.mostrar('aside a[href="/sst/matriz"]') },
            { legenda: 'Para montar a matriz da clínica, clique em Nova matriz.',
                acao: (h) => h.clicar('main button:has-text("Nova matriz")') },
            { legenda: 'Dê um nome, escolha a fórmula e use menos e mais para ter de 2 a 10 níveis de probabilidade e de severidade.', foto: true,
                acao: async (h) => { await h.digitar(campo(h, 'Nome *'), 'Matriz 4 × 4 da clínica'); await h.clicar(dialogo(h).locator('button[aria-label="Tirar nível"]').nth(0)); await h.clicar(dialogo(h).locator('button[aria-label="Tirar nível"]').nth(1)); } },
            { legenda: 'Cada faixa tem cor, nome e nota máxima. As notas crescem e a última vai até a nota máxima da matriz.',
                acao: (h) => h.mostrar(dialogo(h).getByText('Faixas de nível', { exact: false })) },
            { legenda: 'A grade mostra como a matriz vai ficar. Marque Matriz padrão e clique em Salvar.', foto: true,
                acao: (h) => h.mostrar(dialogo(h).locator('table')) },
            { legenda: 'Pronto. Riscos novos passam a usar esta matriz. Cada empresa pode usar outra, na aba Riscos da ficha.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Salvar")'), 1500) },
        ],
    },
    {
        video: 'seguranca-do-trabalho/esocial',
        login: 'admin',
        inicio: '/sst/esocial',
        passos: [
            { legenda: 'Em eSocial, a CAT, o ASO, o exame toxicológico e as condições ambientais saem do que já está no sistema, conferidos com o leiaute oficial.', foto: true,
                acao: (h) => h.mostrar('aside a[href="/sst/esocial"]') },
            { legenda: 'Envie o certificado A1, da empresa ou do escritório com procuração. Comece no ambiente de testes e passe para a produção quando estiver tudo certo.', foto: true,
                acao: (h) => h.clicar(h.page.getByRole('button', { name: 'Certificado', exact: true }), 1200) },
            { legenda: 'Pendências mostra os ASO emitidos, as CATs e os funcionários sem o S-2240 ou com riscos, setor ou EPI alterados. Gerar todos monta os eventos de uma vez.', foto: true,
                acao: async (h) => {
                    await h.tecla('Escape');
                    const todos = h.page.locator('main button:has-text("Gerar todos")').last();
                    await h.mostrar(todos);
                    await h.clicar(todos, 2500);
                } },
            { legenda: 'Na CAT, data, hora, CID e descrição vêm do acidente. Informe os códigos das tabelas do eSocial, o local e o atendimento médico.', foto: true,
                acao: async (h) => {
                    await h.clicar(h.page.locator('main button:has-text("Preencher")').first(), 1200);
                    await h.mostrar(dialogo(h).getByText('Parte do corpo atingida').first());
                } },
            { legenda: 'Na Fila, envie os eventos prontos. Os que têm Falta informação mostram o que corrigir. Aceito traz o recibo, com Retificar e Excluir.', foto: true,
                acao: async (h) => {
                    await h.tecla('Escape');
                    await h.clicar(h.page.getByRole('tab', { name: 'Fila e recibos' }), 1200);
                } },
            { legenda: 'Na aba Contador, crie o link de leitura da empresa ou baixe o ZIP com os XML do período.', foto: true,
                acao: async (h) => {
                    await h.clicar(h.page.getByRole('tab', { name: 'Contador' }), 800);
                    await h.clicar(h.page.locator('main tr:has-text("Metalúrgica")').locator('button:has-text("Criar link")'), 1500);
                } },
            { legenda: 'O contador abre o link sem senha, vê a situação e o recibo de cada evento e baixa os XML.', foto: true,
                acao: async (h) => {
                    const link = await h.page.locator('main tr:has-text("Metalúrgica") span.font-mono').textContent();
                    await h.ir(new URL(link).pathname);
                } },
        ],
    },
    {
        video: 'seguranca-do-trabalho/portais',
        login: 'admin',
        inicio: '/sst/portais',
        passos: [
            { legenda: 'Em Portais ficam os pedidos e as conversas do portal da empresa cliente e do portal do funcionário, os acessos sem senha, os documentos e as contas ligadas.', foto: true,
                acao: (h) => h.mostrar('aside a[href="/sst/portais"]') },
            { legenda: 'Em Pedidos chegam os cadastros e os exames pedidos pela empresa e os atestados mandados pelo funcionário. Abra o arquivo, aprove ou recuse com o motivo.', foto: true,
                acao: (h) => h.mostrar(h.page.locator('main table')) },
            { legenda: 'Para aprovar um exame, escolha a data, a hora e o local. Quem ainda não estava cadastrado entra no cadastro junto com o agendamento.', foto: true,
                acao: async (h) => {
                    await h.clicar(h.page.locator('main tr:has-text("Agendar exame")').locator('button:has-text("Aprovar")'), 1200);
                    await h.mostrar(dialogo(h).locator('input[type=datetime-local]'));
                } },
            { legenda: 'Clique em Aprovar. A resposta aparece na conversa do portal da empresa.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Aprovar")'), 1500) },
            { legenda: 'Em Conversas, responda a empresa ou o funcionário. Marque o aviso pelo WhatsApp para a pessoa saber que há mensagem nova.', foto: true,
                acao: async (h) => {
                    await h.clicar(h.page.getByRole('tab', { name: /Conversas/ }), 800);
                    await h.clicar(h.page.locator('main button:has-text("Metalúrgica")').first(), 1200);
                } },
            { legenda: 'Em Acessos, escolha a empresa. Link da empresa cria o acesso do RH; Código do funcionário cria o código de 10 letras e números. Os dois vão pelo WhatsApp.', foto: true,
                acao: async (h) => {
                    await h.clicar(h.page.getByRole('tab', { name: 'Acessos' }), 800);
                    await opcao(h, h.page.getByRole('combobox', { name: 'Empresa' }), 'Metalúrgica Horizonte');
                    await opcao(h, h.page.getByRole('combobox', { name: 'Funcionário' }), 'Adriano Costa');
                    await h.clicar(h.page.getByRole('button', { name: 'Código do funcionário' }), 1500);
                    h.codigo = (await h.page.locator('main b.font-mono').first().textContent()).trim();
                } },
            { legenda: 'Em Documentos, envie contratos, laudos externos e outros arquivos, com versões. Escolha se a empresa e o funcionário veem no portal.', foto: true,
                acao: (h) => h.clicar(h.page.getByRole('tab', { name: 'Documentos' }), 1200) },
            // Sem clicar em Gerar convite: um convite novo cancela o do banco de demonstração, usado no tutorial Clínica de SST
            { legenda: 'Em Contas ligadas, clique em Gerar convite e mande o código para a empresa cliente que também usa o sistema ver o portal dentro da conta dela.', foto: true,
                acao: async (h) => {
                    await h.clicar(h.page.getByRole('tab', { name: 'Contas ligadas' }), 800);
                    await h.mostrar(h.page.getByRole('button', { name: 'Gerar convite' }));
                } },
            { legenda: 'O funcionário entra no portal pelo celular com o código, sem senha: ASO, certificados, laudos e ficha de EPI.', foto: true,
                acao: (h) => h.ir('/portal?codigo=' + h.codigo) },
            { legenda: 'Na aba EPI, ele assina a entrega na tela, com foto opcional. A data, a hora e o local ficam registrados.', foto: true,
                acao: async (h) => {
                    await h.clicar(h.page.getByRole('tab', { name: 'EPI' }), 800);
                    await h.clicar(h.page.getByRole('button', { name: 'Assinar' }).first(), 1200);
                } },
        ],
    },
    {
        video: 'seguranca-do-trabalho/indicadores',
        login: 'admin',
        inicio: '/sst/indicadores',
        passos: [
            { legenda: 'Em Indicadores você acompanha os números de cada empresa atendida, ou de todas juntas, no período escolhido.', foto: true,
                acao: (h) => h.mostrar('aside a[href="/sst/indicadores"]') },
            { legenda: 'Exames em dia, exames vencendo, absenteísmo, acidentes, ASO, certificados, EPI e plano de ação, com os gráficos mês a mês.', foto: true,
                acao: async (h) => {
                    await h.clicar(h.page.getByRole('combobox', { name: 'Empresa' }), 600);
                    await h.clicar(h.page.locator('[role=option]').filter({ hasText: 'Metalúrgica' }).first(), 2000);
                } },
            { legenda: 'Em Saúde da população: idade e sexo, resultado dos ASO, exames alterados e afastamentos por grupo de doença da CID, sem nomes.', foto: true,
                acao: (h) => h.clicar(h.page.getByRole('tab', { name: 'Saúde da população' }), 1500) },
            { legenda: 'O Resumo para a diretoria usa a IA que a empresa já cadastrou em Chatbot, Provedores de IA. A janela mostra qual IA responde e, se faltar, leva para configurar.', foto: true,
                acao: (h) => h.clicar(h.page.getByRole('button', { name: 'Resumo para a diretoria' }), 1800) },
            { legenda: 'No Histórico da IA fica cada uso feito nas telas do SST, com quem pediu. Aqui, os riscos que a IA viu na foto da usinagem.', foto: true,
                acao: async (h) => {
                    await h.tecla('Escape', 600);
                    await h.clicar(h.page.getByRole('button', { name: 'Histórico da IA' }), 1200);
                    await h.clicar(h.page.locator('[role=dialog] tr').filter({ hasText: 'Foto do setor' }).first(), 1500);
                } },
        ],
    },
    {
        video: 'seguranca-do-trabalho/faturamento',
        login: 'admin',
        inicio: '/sst/faturamento',
        passos: [
            { legenda: 'Em Faturamento SST você cobra as empresas atendidas: o pré-faturamento do mês soma a mensalidade, as vidas ativas e os exames, laudos e treinamentos feitos.', foto: true,
                acao: (h) => h.mostrar('aside a[href="/sst/faturamento"]') },
            { legenda: 'Em Ajustar você muda valores, tira linhas ou põe um serviço avulso. Depois, Lançar cria a conta a receber com a categoria e o centro de custo do contrato.', foto: true,
                acao: async (h) => {
                    await h.mostrar(h.page.getByRole('button', { name: 'Lançar e avisar no WhatsApp' }), 1200);
                    await h.clicar(h.page.getByRole('button', { name: 'Ajustar' }), 1500);
                } },
            { legenda: 'Em Contratos ficam a mensalidade, o valor por vida com mínimo, o dia da fatura, o centro de custo e a tabela de preços de exames, laudos e treinamentos.', foto: true,
                acao: async (h) => {
                    await h.tecla('Escape', 600);
                    await h.clicar(h.page.getByRole('tab', { name: 'Contratos' }), 900);
                    await h.clicar(h.page.getByRole('button', { name: 'Editar' }).first(), 1800);
                } },
            { legenda: 'Em Propostas você monta o orçamento e manda o link pelo WhatsApp. A lista mostra quando foi aberta, aceita ou recusada, com o motivo.', foto: true,
                acao: async (h) => {
                    await h.tecla('Escape', 600);
                    await h.clicar(h.page.getByRole('tab', { name: 'Propostas' }), 1500);
                } },
            { legenda: 'O cliente abre o link, vê os valores e aceita dizendo o nome. Aceita, a proposta vira contrato e a empresa é cadastrada, com uma tarefa para você.', foto: true,
                acao: (h) => h.ir('/proposta-sst/PropostaDemo0000000000000000000000000001') },
        ],
    },
    {
        video: 'seguranca-do-trabalho/integracao',
        login: 'admin',
        inicio: '/sst/integracao',
        passos: [
            { legenda: 'Em Integração SST os funcionários das empresas atendidas chegam da folha de pagamento por arquivo ou pela API, sem digitar.', foto: true,
                acao: (h) => h.mostrar('aside a[href="/sst/integracao"]') },
            { legenda: 'Escolha a empresa e solte a planilha ou o XML de admissão do eSocial na pasta. CPF já cadastrado é atualizado e o resto é criado.', foto: true,
                acao: (h) => h.mostrar(h.page.getByRole('button', { name: 'Escolher arquivos para importar' }), 1500) },
            { legenda: 'Cada arquivo fica no histórico, pela tela ou pela API. Clique para ver as linhas com erro, corrigir e mandar de novo.', foto: true,
                acao: (h) => h.clicar(h.page.locator('main tr').filter({ hasText: 'admissoes-folha.csv' }).first(), 1800) },
            { legenda: 'O ERP ou a folha usam a API com o token de Integrações › API: mandam funcionários e buscam ASO, exames e afastamentos.', foto: true,
                acao: async (h) => {
                    await h.tecla('Escape', 600);
                    await h.mostrar(h.page.getByText('API para ERP e folha', { exact: true }), 1500);
                } },
        ],
    },
];
