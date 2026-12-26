---
titulo: Testar o fluxo, opções de outro sistema e modelo do WhatsApp
resumo: Converse com o fluxo antes de ligar, monte um menu com opções que vêm de outro sistema e mande modelos aprovados do WhatsApp oficial.
categoria: Fluxos e robô
ordem: 3
telas: /flows, /flows/:id
perfil: admin
video: fluxos/fluxos-testar-e-integracoes
---
## Testar o fluxo

No editor do fluxo, clique em **Testar**. Abre uma conversa com o fluxo como se você fosse o cliente:

- usa o desenho atual, mesmo sem salvar;
- nada é enviado nem gravado;
- ações como transferir e etiquetar só aparecem descritas.

Mande a primeira mensagem (ex.: "oi") e responda como o cliente. **Recomeçar** volta ao início.

![Testar o fluxo](midia/fluxos/fluxos-testar-e-integracoes-1.jpg)

Quando o fluxo chega ao fim, o teste mostra **Fluxo terminou**.

![Fluxo terminou](midia/fluxos/fluxos-testar-e-integracoes-2.jpg)

## Opções de outro sistema

O **Menu de opções** pode buscar as opções em outro sistema (horários livres, lojas, produtos):

1. No bloco Menu, marque **Opções de outro sistema**.
2. Informe o endereço (GET). Variáveis entram no endereço, por exemplo `{cidade}`.
3. Diga **onde está a lista no JSON** (ex.: `data.slots`; vazio quando a resposta já é a lista).
4. Informe o **campo do texto** (ex.: `name`) e o **campo do valor** (ex.: `id`) de cada opção.

Na hora do menu, o robô busca a lista (até 30 itens) e mostra cada item como opção. A escolha fica na variável de **Guardar a resposta como** e o valor em `variavel_valor` (ex.: `{horario}` e `{horario_valor}`). Se o outro sistema não responder ou a lista vier vazia, o fluxo segue pela saída **Sem opções**.

![Opções de outro sistema](midia/fluxos/fluxos-testar-e-integracoes-3.jpg)

## Modelo do WhatsApp

O bloco **Modelo do WhatsApp** manda um modelo aprovado pela Meta. Ele sai mesmo depois de 24 horas sem resposta do cliente (cada envio é cobrado pela Meta).

1. Escolha a **Conexão oficial**.
2. Escolha o **Modelo aprovado**. O botão de atualizar busca os modelos de novo e **Novo modelo** cria um ali mesmo.
3. Preencha as variáveis do modelo.
4. Em **Texto para outras conexões**, escreva o que vai quando a conversa não é pela conexão oficial.

![Modelo do WhatsApp](midia/fluxos/fluxos-testar-e-integracoes-4.jpg)
