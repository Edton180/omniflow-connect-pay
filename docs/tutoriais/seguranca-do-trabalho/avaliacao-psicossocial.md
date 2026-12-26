---
titulo: Avaliação psicossocial
resumo: Avaliar os riscos psicossociais exigidos pela NR-1 com uma pesquisa anônima por link, QR Code, WhatsApp, e-mail, SMS ou papel, ver o resultado por setor com semáforo e levar os fatores em atenção para o PGR.
categoria: Segurança do Trabalho
ordem: 27
telas: /sst/psicossocial
perfil: admin
video: seguranca-do-trabalho/avaliacao-psicossocial
---
## Para que serve

Desde 26/05/2026, a NR-1 exige que o gerenciamento de riscos inclua os **fatores de riscos psicossociais** relacionados ao trabalho: excesso de demandas, falta de apoio, assédio, insegurança, entre outros. Eles precisam ser identificados, avaliados, registrados no inventário do PGR e tratados com um plano de ação.

A tela **Avaliação psicossocial** faz isso com uma pesquisa **anônima** com os funcionários. Só administradores e gerentes veem a tela.

Abra **Segurança do Trabalho › Avaliação psicossocial**.

![Avaliação psicossocial](midia/seguranca-do-trabalho/avaliacao-psicossocial-1.jpg)

## Criar a avaliação

1. Clique em **Nova avaliação** e escolha a **empresa**.
2. Escolha o **questionário**:
   - **COPSOQ II (versão curta)**: exigências, influência, reconhecimento, apoio, liderança, saúde e comportamentos ofensivos;
   - **HSE-IT**: os 7 fatores de estresse no trabalho (demandas, controle, apoio da chefia, apoio dos colegas, relacionamentos, papel e mudanças);
   - **Questionário próprio**: você monta as perguntas.
3. Ajuste as perguntas, se quiser. Cada pergunta pertence a um **fator**. Marque **"Sempre" é bom** nas perguntas positivas, como "A chefia ajuda você?". O **peso** (de 0,5 a 3) dá mais importância à pergunta no fator.
4. Marque os **setores** que participam. Sem marcar nenhum, participam todos.
5. Em **Mínimo de respostas por setor**, defina o número abaixo do qual o setor não aparece no resultado (pelo menos 3). Assim ninguém é identificado.
6. Em **Comparar com**, escolha a avaliação anterior da mesma empresa.
7. Clique em **Salvar** e depois em **Abrir**.

Depois da primeira resposta, as perguntas não mudam. Para mudar, faça uma nova avaliação.

![Nova avaliação](midia/seguranca-do-trabalho/avaliacao-psicossocial-2.jpg)

## Divulgar

Clique em **Divulgar**:

- **WhatsApp**, **E-mail** ou **SMS** enviam o convite com o link a cada funcionário ativo dos setores da avaliação, uma vez por canal, pelo canal conectado em **Canais**;
- **Cartaz** imprime uma folha com o **QR Code** para os murais;
- o **link** pode ser copiado e enviado em grupos.

![Divulgar](midia/seguranca-do-trabalho/avaliacao-psicossocial-3.jpg)

O funcionário abre o link, escolhe o **setor** e responde cada pergunta de **Nunca** a **Sempre**. A pesquisa não pede nome, CPF, telefone nem e-mail. A resposta guarda só o setor e o dia.

![Pesquisa no celular](midia/seguranca-do-trabalho/avaliacao-psicossocial-4.jpg)

## Respostas em papel ou planilha

Para quem não usa celular, clique em **Lançar**:

1. **Imprimir questionário em branco** gera a folha para distribuir, sem campo de nome.
2. Recolha as folhas numa urna. Para cada folha, escolha o setor marcado, toque nas respostas e clique em **Gravar e próxima folha**.
3. Para importar uma **planilha** (CSV), use uma linha por questionário, a coluna **setor** com o nome do setor e uma coluna por pergunta, com o código (c1, c2...) ou o número (1, 2...), com respostas de 1 a 5.

![Lançar respostas](midia/seguranca-do-trabalho/avaliacao-psicossocial-5.jpg)

## Resultado

Clique em **Resultado**. Cada fator recebe uma **nota de risco de 0 a 100** (quanto maior, pior), para a empresa toda e para cada setor:

- **verde**, abaixo de 33,4: risco baixo;
- **amarelo**, de 33,4 a 66,6: atenção;
- **vermelho**, a partir de 66,7: risco alto.

As **setas** mostram se o fator piorou ou melhorou em relação à avaliação anterior. Setor com menos respostas que o mínimo aparece como oculto.

![Resultado por setor](midia/seguranca-do-trabalho/avaliacao-psicossocial-6.jpg)

## Levar ao PGR

Clique em **Levar ao PGR**. Cada fator em amarelo ou vermelho de cada setor vira:

- um **risco psicossocial** no inventário de riscos da empresa, com a nota medida;
- uma **ação no plano de ação**, com responsável e prazo (30 dias no vermelho, 90 no amarelo) e a forma de aferir o resultado (nova avaliação do setor);
- uma **tarefa** em **Tarefas**.

Clicar de novo não duplica. Os riscos e as ações aparecem em **Riscos e PGR** e entram no documento do PGR na próxima emissão.

**Analisar com IA** escreve uma leitura do resultado, com os setores prioritários e sugestões de ações. Só as notas por setor vão para a IA, nunca respostas individuais. **Relatório** imprime o resultado com a análise, para anexar ao PGR.

![Levar ao PGR](midia/seguranca-do-trabalho/avaliacao-psicossocial-7.jpg)

## Dicas

- Repita a avaliação pelo menos a cada revisão do PGR (no máximo a cada 2 anos) e depois das ações, para medir o efeito.
- O **Painel SST** avisa quando uma avaliação foi encerrada sem plano de ação no PGR.
- Denúncias de assédio e violência têm o seu próprio canal, em **Inspeções e denúncias**.
