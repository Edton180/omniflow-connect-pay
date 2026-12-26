---
titulo: Indicadores e assistente de IA
resumo: Exames em dia, treinamentos, EPI, plano de ação, acidentes e absenteísmo; saúde da população atendida; e o assistente de IA que sugere exames, escreve o rascunho do PCMSO, aponta riscos numa foto, lê atestados e resume a situação para a empresa.
categoria: Segurança do Trabalho
ordem: 30
telas: /sst/indicadores
perfil: admin
video: seguranca-do-trabalho/indicadores
---
## Para que serve

Em **Segurança do Trabalho › Indicadores e IA** você acompanha os números de cada empresa atendida (ou de todas juntas) e usa a IA para adiantar o trabalho técnico. No alto da tela, escolha a **empresa** e o **período** (3, 6, 12 ou 24 meses).

![Indicadores e IA](midia/seguranca-do-trabalho/indicadores-1.jpg)

## Indicadores

| Indicador | Como é calculado |
| --- | --- |
| **Exames em dia** | Funcionários ativos sem nenhum exame vencido, pelo exame mais recente de cada tipo |
| **Exames vencendo** | Exames cuja próxima data cai nos próximos 30 dias |
| **Absenteísmo** | Dias de afastamento dentro do período ÷ (vidas ativas × dias do período) |
| **Acidentes** | Típicos, de trajeto e doenças do trabalho registrados no período |
| **ASO emitidos** | Por resultado: apto, apto com restrição e inapto |
| **Certificados** | Válidos e vencidos, pelo certificado mais recente de cada curso |
| **EPI** | Entregas no período, entregas sem assinatura e trocas vencidas |
| **Plano de ação** | Ações abertas, atrasadas e concluídas no período |

Os gráficos mostram, mês a mês, os exames e ASO feitos e os dias de afastamento e acidentes.

![Indicadores](midia/seguranca-do-trabalho/indicadores-2.jpg)

## Saúde da população

A aba **Saúde da população** mostra o retrato de quem está ativo, só com números, sem nomes:

- **Idade e sexo** em faixas;
- **Resultado dos ASO** por tipo de exame;
- **Afastamentos por grupo de doença**, pelo capítulo da CID-10 (por exemplo, lesões, doenças osteomusculares, transtornos mentais), com os dias perdidos;
- **Exames alterados** por exame e os **setores** com mais dias de afastamento.

Use esse retrato no relatório analítico do PCMSO e para escolher as campanhas de saúde.

![Saúde da população](midia/seguranca-do-trabalho/indicadores-3.jpg)

## Assistente de IA

O assistente usa a chave cadastrada em **Chatbot › Provedores de IA**. Para ler fotos e atestados, a chave precisa ser da OpenAI, da Anthropic ou do Google. Tudo o que a IA devolve é **sugestão**: você confere e só então aplica. Nomes e CPF não vão para a IA; fotos e atestados vão para o provedor de IA escolhido.

| Ferramenta | O que faz |
| --- | --- |
| **Exames do cargo** | Escolha a empresa e o cargo: a IA lê os riscos do inventário e sugere os exames pela NR-7, com a periodicidade e o motivo. Marque os que quer e clique em **Incluir no PCMSO do cargo** |
| **Rascunho do PCMSO** | Escreve o texto do programa a partir dos riscos e das regras de exame. Use **Copiar** para levar ao documento |
| **Riscos na foto** | Mande a foto do ambiente: a IA aponta os perigos visíveis, já na escala da matriz de risco da empresa. Marque e clique em **Incluir no inventário de riscos** |
| **Ler atestado** | Mande a foto ou o PDF: a IA lê CID, dias, início, médico e CRM. Escolha o funcionário e clique em **Lançar afastamento** |
| **Resumo para a empresa** | Resume os indicadores para a diretoria, com os pontos de atenção e as ações prioritárias |

Nos **Portais**, ao aprovar um atestado mandado pelo funcionário, o botão **Ler o atestado com IA** preenche o início, os dias e o CID.

![Assistente de IA](midia/seguranca-do-trabalho/indicadores-4.jpg)

## Histórico da IA

Cada uso fica no **Histórico da IA**, com quem pediu, a empresa e o provedor. Clique numa linha para rever o resultado.

![Histórico da IA](midia/seguranca-do-trabalho/indicadores-5.jpg)
