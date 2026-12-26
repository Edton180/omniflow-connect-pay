/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Roteiro de agentes de IA em equipe: supervisor, habilidades que consultam sistemas da empresa
 * (API e MCP), follow-up e arquivos na base de conhecimento (veja docs/ferramentas/gravar-tutoriais.cjs).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const dialogo = (h) => h.page.locator('[role=dialog]').last();
const campo = (h, rotulo) => dialogo(h).locator(`div:has(> label:text-is("${rotulo}"))`).last();
const opcao = async (h, alvo, valor) => { await h.clicar(alvo); await h.clicar(h.page.locator('[role=option]').filter({ hasText: valor }).first()); };
const habilidade = (h, nome) => dialogo(h).locator(`label:has-text("${nome}")`).first();

function tabela() {
    const arq = path.join(os.tmpdir(), 'Tabela-de-precos-atacado.csv');
    fs.writeFileSync(arq, 'Produto;Preço atacado;Pedido mínimo\nCamisa social slim;89,90;6 peças\nVestido midi azul;119,90;4 peças\nConjunto de linho;159,90;3 peças\nSaia plissada;79,90;6 peças\nCalça pantalona;99,90;6 peças\n');
    return arq;
}

module.exports = [
    {
        video: 'ia/equipe-de-agentes',
        login: 'admin',
        inicio: '/ai-agents',
        passos: [
            { legenda: 'Monte uma equipe: um supervisor lê a conversa e passa para o agente certo. Cada agente pode ganhar habilidades próprias.',
                acao: (h) => h.clicar('main button:has-text("Novo agente")', 1200) },
            { legenda: 'Crie o supervisor: dê o nome e, em Papel, escolha Supervisor (escolhe o agente).',
                acao: async (h) => {
                    await h.digitar(campo(h, 'Nome do agente').locator('input'), 'Recepção');
                    await h.digitar(campo(h, 'Instruções (como atender)').locator('textarea'), 'Cumprimente o cliente e entenda o assunto. Vendas e pedidos vão para a assistente de vendas.');
                    await opcao(h, campo(h, 'Papel').locator('[role=combobox]'), 'Supervisor');
                } },
            { legenda: 'Em Equipe do supervisor, marque os agentes. Ele usa a descrição de cada um para escolher; se não der para saber, faz uma pergunta.', foto: true,
                acao: async (h) => { await h.clicar(dialogo(h).locator('[data-testid="agent-team-members"] label:has-text("Assistente de vendas")'), 800); await h.mostrar(dialogo(h).locator('[data-testid="agent-team-members"]')); } },
            { legenda: 'Salve o supervisor. Na conversa, ele responde primeiro e passa para o agente da equipe.',
                acao: async (h) => { await h.clicar(dialogo(h).locator('button:has-text("Salvar agente")'), 1800); await h.mostrar('main :text("Recepção")'); } },
            { legenda: 'Agora os recursos de cada agente da equipe. Abra a Assistente de vendas em Editar e testar.',
                acao: (h) => h.clicar(h.page.locator('main :text("Assistente de vendas")').first().locator('xpath=ancestor::div[.//button[contains(., "Editar")]][1]').locator('button:has-text("Editar")'), 1500) },
            { legenda: 'Follow-up quando o cliente some: a IA retoma a conversa depois do tempo escolhido, quantas vezes quiser, e pode concluir o atendimento com a mensagem final.', foto: true,
                acao: async (h) => {
                    const f = dialogo(h).locator('[data-testid="agent-follow-up"]');
                    await h.clicar(f.locator('[role=switch]').first(), 900);
                    await h.digitar(f.locator('input[placeholder^="Vou encerrar"], textarea[placeholder^="Vou encerrar"]').first(), 'Vou encerrar por aqui. Quando quiser fazer o pedido, é só chamar!');
                    await h.mostrar(f);
                } },
            { legenda: 'Chamar API consulta um sistema da empresa: dê o nome, o método, o endereço, a chave e diga o que ela faz e quais dados pede.', foto: true,
                acao: async (h) => {
                    await h.clicar(habilidade(h, 'Chamar API'), 900);
                    const a = dialogo(h).locator('[data-testid="agent-apis"]');
                    await h.digitar(a.locator('input[placeholder="nome"]').first(), 'pedido');
                    await h.digitar(a.locator('input[placeholder^="https://seu-sistema.com"]').first(), 'https://erp.bellamoda.com.br/api/pedido');
                    await h.digitar(a.locator('input[placeholder^="O que ela faz"]').first(), 'Situação do pedido pelo número (numero)');
                } },
            { legenda: 'GET manda os dados no endereço; POST manda em JSON com a conversa e o contato. + API acrescenta outra (até 10).',
                acao: (h) => h.mostrar(dialogo(h).locator('[data-testid="agent-apis"] button:has-text("API")')) },
            { legenda: 'Consultar servidor MCP usa as ferramentas de um servidor MCP da empresa, com endereço e token.',
                acao: async (h) => {
                    await h.clicar(habilidade(h, 'Consultar servidor MCP'), 900);
                    await h.digitar(dialogo(h).locator('input[placeholder="https://seu-servidor.com/mcp"]'), 'https://agenda.bellamoda.com.br/mcp');
                } },
            { legenda: 'Salve o agente. O Histórico da IA mostra as habilidades usadas em cada conversa.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Salvar agente")'), 1800) },
            { legenda: 'Base de conhecimento com arquivos: em Chatbot › Base de Conhecimento, Enviar arquivo aceita PDF, Word, Excel, CSV e TXT.',
                acao: async (h) => { await h.ir('/chatbot-settings'); await h.clicar('[role=tab]:has-text("Base de Conhecimento")', 1200); await h.clicar('main button:has-text("Enviar arquivo")', 1000); } },
            { legenda: 'Excel e CSV viram tabelas: a primeira linha são os títulos e a IA consulta as linhas certas. A categoria separa o que cada agente usa.', foto: true,
                acao: async (h) => { await dialogo(h).locator('input[type=file]').setInputFiles(tabela()); await h.digitar(dialogo(h).locator('input[placeholder="Ex.: Vendas"]'), 'Vendas'); } },
            { legenda: 'Clique em Enviar. O arquivo aparece na lista e pode ser desligado ou apagado.',
                acao: async (h) => { await h.clicar(dialogo(h).locator('button:has-text("Enviar")').last(), 2500); await h.mostrar('main :text("Tabela-de-precos-atacado")'); } },
        ],
    },
];
