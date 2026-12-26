/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Roteiros de Relatórios fiscais: naturezas de operação, notas avulsas e espaço do contador
 * (veja docs/ferramentas/gravar-tutoriais.cjs).
 */
const dialogo = (h) => h.page.locator('[role=dialog]').last();
const aba = (h, nome) => h.clicar(`main [role=tab]:has-text("${nome}")`, 1200);
const opcao = async (h, campo, valor) => { await h.clicar(campo); await h.clicar(h.page.locator('[role=option]').filter({ hasText: valor }).first(), 900); };
const campo = (h, rotulo) => dialogo(h).locator(`input[aria-label="${rotulo}"]`);

module.exports = [
    {
        video: 'vendas/notas-avulsas-e-naturezas',
        login: 'admin',
        inicio: '/fiscal-reports?tab=naturezas',
        passos: [
            { legenda: 'Naturezas de operação: o sistema já traz as mais usadas, com o CFOP de dentro e de fora do estado.', foto: true,
                acao: (h) => h.mostrar('main :text("Remessa para conserto")') },
            { legenda: 'Clique no lápis para ajustar: tipo (entrada ou saída), finalidade, CFOP, CST, se mexe no estoque e o texto padrão da nota.', foto: true,
                acao: async (h) => { await h.clicar(h.page.locator('main tr').filter({ hasText: 'Remessa para conserto' }).locator('button').first(), 1200); await h.mostrar(dialogo(h).locator(':text("CFOP dentro do estado")')); } },
            { legenda: 'Nova natureza cria outra quando precisar. Feche sem mudar.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Fechar")'), 900) },
            { legenda: 'Notas avulsas são NF-e que não vêm de uma venda: remessa para conserto, demonstração, transferência, bonificação, devolução.',
                acao: (h) => aba(h, 'Notas avulsas') },
            { legenda: 'Clique em Nova nota avulsa e escolha a natureza da operação.',
                acao: async (h) => { await h.clicar('main button:has-text("Nova nota avulsa")', 1200); await opcao(h, dialogo(h).locator('[role=combobox]').first(), 'Remessa para conserto'); } },
            { legenda: 'Preencha o destinatário: nome, CPF ou CNPJ, endereço, cidade com o código IBGE, UF e CEP.',
                acao: async (h) => {
                    await h.digitar(campo(h, 'Nome ou razão social'), 'Oficina Costura Fina Ltda');
                    await h.digitar(campo(h, 'CPF ou CNPJ'), '11222333000181');
                    await h.digitar(campo(h, 'Endereço'), 'Rua das Linhas');
                    await h.digitar(campo(h, 'Número'), '120');
                    await h.digitar(campo(h, 'Bairro'), 'Brás');
                    await h.digitar(campo(h, 'Cidade'), 'São Paulo');
                    await h.digitar(campo(h, 'Código IBGE da cidade'), '3550308');
                    await h.digitar(campo(h, 'UF'), 'SP');
                    await h.digitar(campo(h, 'CEP'), '03005000');
                } },
            { legenda: 'Adicione os produtos. O valor vem do custo do produto; ajuste a quantidade e o valor se precisar.', foto: true,
                acao: async (h) => { await opcao(h, dialogo(h).locator('[role=combobox]:has-text("Adicionar produto")'), 'Camisa social slim'); await h.mostrar(dialogo(h).locator(':text("Itens")').first()); } },
            { legenda: 'Na devolução e no retorno, informe a chave da nota de origem. Use as informações complementares se precisar.',
                acao: (h) => h.mostrar(dialogo(h).locator(':text("Chave da nota referenciada")')) },
            { legenda: 'Salvar rascunho guarda a nota. Nada vai à SEFAZ e o estoque não mexe até você emitir.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Salvar rascunho")'), 1800) },
            { legenda: 'Na lista, Emitir manda a nota (com a emissão fiscal ligada em Configurações › Fiscal). Depois vêm o DANFE, o XML e o Cancelar.', foto: true,
                acao: async (h) => { if (await dialogo(h).count()) await h.tecla('Escape', 800); await h.mostrar('main button:has-text("Emitir") >> nth=0'); } },
        ],
    },
    {
        video: 'vendas/espaco-do-contador',
        login: 'admin',
        inicio: '/fiscal-reports?tab=contador',
        passos: [
            { legenda: 'Na aba Contador, Pacote do mês baixa um ZIP com os XMLs das notas autorizadas e canceladas, a lista das notas, as inutilizações e o resumo do mês.', foto: true,
                acao: (h) => h.mostrar('main :text("Pacote do mês")') },
            { legenda: 'Escolha o mês e clique em Baixar pacote.',
                acao: (h) => h.mostrar('main a:has-text("Baixar pacote")') },
            { legenda: 'Ou crie um link para o contador baixar sozinho: informe o nome do escritório, o e-mail e por quantos dias o link vale.',
                acao: async (h) => { await h.digitar('main input[aria-label="Nome do contador"]', 'Escritório Contábil Exemplo'); await h.digitar('main input[aria-label="E-mail"]', 'contato@contabil.exemplo'); } },
            { legenda: 'Clique em Criar link. Copie na hora: o link completo só aparece esta vez.', foto: true,
                acao: (h) => h.clicar('main button:has-text("Criar link")', 1800) },
            { legenda: 'A lista mostra até quando o link vale, quantos downloads teve e o último acesso. Desativar corta o acesso na hora.',
                acao: (h) => h.mostrar('main :text("downloads") >> nth=0') },
            { legenda: 'O contador abre o link, sem login, e baixa os pacotes dos últimos 12 meses. Ele não vê mais nada do sistema.', foto: true,
                acao: async (h) => { const url = await h.page.locator('main input[aria-label="Link criado"]').inputValue(); await h.ir(new URL(url).pathname); await h.esperar(1500); } },
        ],
    },
];
