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
            { legenda: 'Em Empresas atendidas ficam os clientes da sua clínica ou consultoria.',
                acao: (h) => h.clicar('aside a[href="/sst/empresas"]', 1500) },
            { legenda: 'Busque por nome, CNPJ ou cidade e filtre ativas e inativas.', foto: true,
                acao: (h) => h.digitar('main input[placeholder^="Buscar"]', 'Vale') },
            { legenda: 'Para cadastrar, clique em Nova empresa.',
                acao: async (h) => { await h.digitar('main input[placeholder^="Buscar"]', ''); await h.clicar('main button:has-text("Nova empresa")'); } },
            { legenda: 'Preencha a razão social e o documento. O sistema aceita CNPJ, CPF, CAEPF ou CNO e confere se o número é válido.', foto: true,
                acao: async (h) => { await h.digitar(campo(h, 'Razão social *'), 'Transportes Rota Sul Ltda'); await h.digitar(campo(h, 'Nome fantasia'), 'Rota Sul'); await h.digitar(campo(h, 'Número *'), '11444777000161'); } },
            { legenda: 'CNAE e grau de risco ajudam a dimensionar o atendimento. Ao digitar o CEP, o endereço é preenchido sozinho.',
                acao: (h) => h.digitar(campo(h, 'CNAE principal'), '4930202') },
            { legenda: 'Escolha o médico coordenador do PCMSO e o responsável pelos registros ambientais entre os profissionais cadastrados.', foto: true,
                acao: (h) => h.mostrar(dialogo(h).getByText('Médico coordenador do PCMSO', { exact: false })) },
            { legenda: 'Clique em Salvar. A ficha da empresa nova abre em seguida.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Salvar")'), 1500) },
            { legenda: 'Volte para a lista e clique numa empresa para abrir a ficha completa.',
                acao: async (h) => { await h.clicar('main a:has-text("Empresas atendidas")', 1200); await h.clicar('main :text("Metalúrgica Horizonte") >> nth=0', 1500); } },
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
            { legenda: 'Para trazer muitos de uma vez, use Importar planilha.', foto: true,
                acao: (h) => h.clicar('main button:has-text("Importar planilha")') },
            { legenda: 'Baixe o modelo, preencha no Excel e envie o arquivo .xlsx ou .csv. O sistema mostra a prévia com os erros antes de gravar.',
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
            { legenda: 'Clique em Salvar. Só o administrador da empresa cadastra e altera profissionais.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Salvar")'), 1500) },
        ],
    },
];
