---
titulo: Canais e conexão do WhatsApp
resumo: Criar canais, conectar o WhatsApp por QR Code ou código, ver a situação, webhook e filas vinculadas.
categoria: Atendimento
ordem: 100
telas: /channels
perfil: admin
video: atendimento/canais
---
## Para que serve

Canais são os números e contas por onde os clientes falam com a empresa: WhatsApp, Instagram, Messenger, Telegram, SMS, e-mail e chat do site.

## Onde fica

Menu **Atendimento › Canais** (administrador da empresa). O número ao lado do menu mostra quantos canais estão conectados.

![Canais](midia/atendimento/canais-1.jpg)

## O cartão de cada canal

- **Situação:** Conectado ou Desconectado. As **setas giratórias** conferem a conexão de novo.
- **Webhook URL:** endereço que o provedor usa para avisar o sistema das mensagens. Copie quando o provedor pedir.
- **Filas Vinculadas:** o **+** escolhe para quais filas as conversas do canal vão.
- **Configurações:** comportamento do canal (veja o tutorial *Configurar um canal*).
- **Conectar / Conexão:** abre o QR Code nos canais de WhatsApp. **Lixeira:** apaga o canal.

## Criar um canal

1. Clique em **Novo Canal**.
2. Dê um **Nome** e escolha o **Tipo de Canal**. Para WhatsApp pelo QR Code, use **WhatsApp (API WhatsApp BOB)**.

![Novo canal](midia/atendimento/canais-2.jpg)

3. Cada tipo pede os dados do provedor: token do bot no Telegram, ID do número e token da Meta no WhatsApp oficial, IMAP e SMTP no e-mail, e assim por diante.
4. Clique em **Criar Canal**.

## Conectar o WhatsApp pelo QR Code

1. Logo depois de criar (ou no botão **Conectar**), abre a janela de conexão. Clique em **Gerar QR Code**.
2. No celular, abra o WhatsApp › **Configurações** › **Aparelhos conectados** › **Conectar um aparelho** e aponte a câmera para o código. Ele se renova sozinho a cada 20 segundos.

![QR Code](midia/atendimento/canais-3.jpg)

3. Sem câmera? A aba **Código no celular** gera um código para digitar no WhatsApp.
4. Quando conectar, o cartão passa para **Conectado**.

Na mesma janela: **Reconectar**, **Reaplicar webhook**, **Desconectar**, **Sair do WhatsApp** (desliga o aparelho conectado) e **Apagar instância**.

## Dicas

- Use um número só para a empresa; o mesmo número não deve estar aberto no WhatsApp Web em outro lugar.
- Se o cartão ficar Desconectado, clique em **Conectar** e leia o QR Code de novo.
