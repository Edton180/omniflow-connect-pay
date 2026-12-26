---
titulo: Chamadas de voz e vídeo
resumo: Ligar e atender pelo navegador nos números da API WhatsApp BOB, testar as chamadas, ver e apagar o histórico.
categoria: Atendimento
ordem: 70
telas: /calls
perfil: todos
video: atendimento/chamadas
---
## Para que serve

Fazer e atender ligações de voz e vídeo do WhatsApp direto pelo navegador, sem pegar o celular. Funciona nos números conectados pela **API WhatsApp BOB** com as chamadas ligadas.

## Onde fica

Menu **Atendimento › Chamadas**.

![Tela de chamadas](midia/atendimento/chamadas-1.jpg)

## Fazer uma ligação

1. Em **Canal**, escolha o número da empresa que vai ligar.
2. Em **Número**, digite o telefone do cliente com DDI e DDD, só os números (ex.: 5511987650274).
3. Clique em **Ligar** (voz) ou **Chamada de vídeo**. Na primeira vez o navegador pede permissão para usar o microfone e a câmera: clique em **Permitir**.

![Ligar](midia/atendimento/chamadas-2.jpg)

**Testar chamadas** confere se o microfone e a conexão com o servidor de chamadas estão funcionando antes de ligar para um cliente.

## Receber uma chamada

Quando um cliente liga, a chamada toca para todos os atendentes do canal. Quem atender primeiro fica com ela. Durante a chamada dá para ligar a câmera, **Transferir** para um colega e **Desligar**.

## Histórico

![Histórico](midia/atendimento/chamadas-3.jpg)

Cada linha mostra o cliente, o telefone, a data, quem atendeu e a duração. O ícone indica se foi recebida, feita, perdida ou recusada; a câmera indica chamada de vídeo. Filtre pela situação: encerradas, perdidas, recusadas ou com falha.

![Filtro do histórico](midia/atendimento/chamadas-4.jpg)

## Apagar do histórico

Administradores da empresa podem apagar chamadas do histórico:

- **Uma**: clique na lixeira no fim da linha.
- **Várias**: marque as bolinhas à esquerda das chamadas (ou **Selecionar todas**) e clique em **Apagar selecionadas**.
- **Todas**: clique em **Apagar todas**. Com um filtro escolhido (por exemplo, **Perdidas**), o botão vira **Apagar todas deste filtro** e apaga só as daquele tipo.

O sistema pede confirmação antes. A gravação e a transcrição da chamada também são apagadas, e não dá para desfazer. Chamadas tocando ou em andamento não podem ser apagadas.

![Apagar do histórico](midia/atendimento/chamadas-5.jpg)

## Importante

- Com um **Menu de voz** no canal, a ligação é atendida com a saudação enquanto ninguém atende; você continua podendo atender normalmente e a saudação para.
- O áudio só fica salvo se o administrador ligar **Gravar as ligações** no canal; com **Transcrever as ligações gravadas**, a conversa aparece separada entre cliente e atendente no **Histórico**. O vídeo nunca é gravado.
- Se aparecer "Nenhum canal com chamadas ligadas", ligue em **Canais › Conexão** do número da API WhatsApp BOB, opção **Chamadas de voz e vídeo**.
