---
titulo: Equipe de agentes, consultas a sistemas e arquivos na base
resumo: Monte um supervisor que passa a conversa para o agente certo, dê ao agente acesso a APIs e servidores MCP da empresa, retome conversas paradas e envie planilhas e documentos para a IA.
categoria: Inteligência artificial
ordem: 2
telas: /ai-agents, /chatbot-settings
perfil: admin
video: ia/equipe-de-agentes
---
## Supervisor e equipe

Um **supervisor** lê a conversa e passa para o agente certo da equipe.

1. Em **Agentes de IA**, clique em **Novo agente**.
2. Dê o nome (ex.: Recepção) e as instruções.
3. Em **Papel**, escolha **Supervisor (escolhe o agente)**.
4. Em **Equipe do supervisor**, marque os agentes. O supervisor usa a **descrição** de cada agente para escolher; se não der para saber o assunto, ele faz uma pergunta ao cliente.
5. Clique em **Salvar agente**.

![Equipe do supervisor](midia/ia/equipe-de-agentes-1.jpg)

Escreva uma boa **descrição** em cada agente da equipe (ex.: "Vendas no atacado, tamanhos e prazos"): é ela que o supervisor lê.

## Follow-up quando o cliente some

No agente que atende, ligue **Follow-up quando o cliente some**:

- **Esperar (minutos):** quanto tempo sem resposta antes de retomar;
- **Tentativas:** quantas vezes a IA retoma a conversa de onde parou;
- **Mensagem final:** enviada depois da última tentativa;
- **Concluir o atendimento depois da mensagem final**, se quiser.

![Follow-up](midia/ia/equipe-de-agentes-2.jpg)

## Chamar API e servidor MCP

Em **Habilidades**, marque **Chamar API** para o agente consultar um sistema da empresa (pedido, estoque, agenda):

- dê o **nome**, o método (**GET** manda os dados no endereço; **POST** manda em JSON com a conversa e o contato) e o **endereço**;
- se o sistema pede chave, informe o **cabeçalho** (ex.: Authorization) e o valor;
- diga **o que ela faz e quais dados pede** (ex.: "Situação do pedido pelo número (numero)");
- **+ API** acrescenta outra, até 10. **Quando usar** diz em que situação o agente chama.

A IA recebe a resposta do sistema e responde o cliente com ela.

![Chamar API](midia/ia/equipe-de-agentes-3.jpg)

**Consultar servidor MCP** usa as ferramentas de um servidor MCP da empresa: informe o endereço e, se precisar, o token. Clique em **Salvar agente**.

## Arquivos e tabelas na base de conhecimento

Em **Chatbot › Base de Conhecimento**, **Enviar arquivo** aceita PDF, Word (.docx), Excel (.xlsx), CSV, TXT e MD, até 8 MB:

- PDF, Word e TXT viram texto que a IA consulta;
- Excel e CSV viram **tabelas**: a primeira linha são os títulos e a IA recebe só as linhas ligadas à conversa (ex.: tabela de preços, estoque, taxas de entrega).

Informe a **categoria** (opcional): em Agentes de IA dá para escolher quais categorias cada agente usa. Clique em **Enviar**.

![Arquivo na base](midia/ia/equipe-de-agentes-4.jpg)

O arquivo aparece na lista com o tipo (Arquivo ou Tabela), a categoria e a chave que liga e desliga. A lixeira apaga.
