---
titulo: Inventário de riscos e plano de ação
resumo: Registrar os riscos de cada setor ou GHE, avaliar pela matriz e acompanhar as ações de prevenção.
categoria: Segurança do Trabalho
ordem: 15
telas: /sst/empresas/:id
perfil: todos
video: seguranca-do-trabalho/riscos-e-plano-de-acao
---
## Para que serve

O inventário de riscos é a base do PGR (NR-1): para cada setor, GHE ou cargo da empresa atendida você registra o perigo ou agente, como a pessoa fica exposta, o resultado da avaliação e as medidas de controle. O **plano de ação** lista o que vai ser feito para reduzir cada risco, com responsável e prazo.

Os dois ficam na ficha da empresa: **Segurança do Trabalho › Empresas atendidas**, clique na empresa e abra as abas **Riscos** e **Plano de ação**.

![Inventário de riscos](midia/seguranca-do-trabalho/riscos-e-plano-de-acao-1.jpg)

## Inventário de riscos

A lista começa pelos riscos de nível mais alto. A bolinha colorida mostra o tipo (físico, químico, biológico, ergonômico, acidente ou psicossocial). Filtre por **setor ou GHE** e por **tipo**. Na coluna Avaliação, o valor medido aparece em vermelho quando passa do limite de tolerância.

Para registrar um risco:

1. Clique em **Novo risco**.
2. Escolha o **Tipo** e escreva o **Perigo ou agente** (ex.: ruído contínuo, poeira de sílica, queda de altura).
3. Escolha onde ele está: **Setor**, **GHE** e/ou **Cargo**. Sem nenhum, o risco vale para a empresa toda.
4. Preencha a **Fonte geradora**, a **Exposição** (habitual, intermitente ou eventual) e as **Possíveis lesões**.

![Novo risco](midia/seguranca-do-trabalho/riscos-e-plano-de-acao-2.jpg)

5. Em **Avaliação**, escolha **Qualitativa** ou **Quantitativa (medição)**. Na quantitativa, informe o valor medido, o limite de tolerância e a unidade. Técnica, instrumento, tempo de exposição, código do eSocial (tabela 24), data e quem avaliou completam o registro. Marque **Atividade especial** quando a exposição dá direito a aposentadoria especial.
6. Em **Nível do risco**, clique na célula da matriz que cruza a probabilidade e a severidade. O nível aparece na hora, com a cor da faixa.

![Nível pela matriz](midia/seguranca-do-trabalho/riscos-e-plano-de-acao-3.jpg)

7. Escreva as **medidas de controle existentes**, o **EPC** e o **EPI**, e clique em **Salvar**.

A nota e o nível são calculados pelo sistema, a partir da matriz desta empresa (ou da padrão da clínica). Veja o tutorial **Matriz de risco**.

## Mapa de riscos

**Mapa de riscos**, na aba Riscos, imprime um quadro por setor com um círculo para cada tipo de risco, na cor usual (verde físico, vermelho químico, marrom biológico, amarelo ergonômico, azul acidente e roxo psicossocial). O tamanho do círculo mostra se o risco é pequeno, médio ou grande pela nota da matriz, e o número dentro dele é a quantidade de riscos. Afixe uma cópia em cada setor.

## Riscos pela foto (IA)

Em **Riscos pela foto**, escolha o setor e mande a foto do ambiente. A IA aponta os perigos que aparecem, já na escala da matriz de risco da empresa, com medidas de controle e EPI. Marque os que quer e clique em **Incluir no inventário de riscos**. Para ler fotos, a IA precisa ser da OpenAI, da Anthropic ou do Google.

Usa a IA que a empresa já cadastrou em **Chatbot › Provedores de IA** (não há chave separada para o SST). A janela mostra qual IA vai responder e, se a empresa ainda não tiver uma, o botão **Configurar IA** abre essa tela. Tudo é **sugestão** para conferir; nomes e CPF não vão para a IA.

## Plano de ação

A aba **Plano de ação** mostra as ações abertas, com as atrasadas em vermelho. Troque a situação direto na lista: A fazer, Em andamento, Concluída ou Cancelada.

![Plano de ação](midia/seguranca-do-trabalho/riscos-e-plano-de-acao-4.jpg)

1. Clique em **Nova ação**.
2. Escreva **O que fazer**, escolha o **Risco tratado** e o **Tipo de medida**, seguindo a ordem da NR-1: eliminação, substituição, proteção coletiva, medida administrativa e, por último, EPI.
3. Informe **Responsável** e **Prazo**.
4. Deixe marcado **Criar tarefa em Tarefas** para a ação aparecer também na sua lista de tarefas, com o mesmo prazo.
5. Clique em **Salvar**.

![Nova ação](midia/seguranca-do-trabalho/riscos-e-plano-de-acao-5.jpg)

Ação e tarefa andam juntas: concluir a tarefa em **Tarefas** conclui a ação, e reabrir a ação reabre a tarefa.

Um risco com ações no plano não pode ser excluído. Desmarque **Ativo** para ele sair do inventário.

## Cronograma

**Cronograma**, na aba Plano de ação, imprime as ações do ano escolhido em uma linha do tempo de janeiro a dezembro: cada ação vai do mês em que foi criada até o prazo, em verde quando concluída, azul em andamento, cinza a fazer e vermelho quando passou do prazo.
