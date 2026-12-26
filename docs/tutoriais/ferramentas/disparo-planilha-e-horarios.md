---
titulo: Disparo por planilha, horários e rascunho
resumo: Use uma planilha como público do disparo, limite os dias e horários de envio, ponha um prazo final e guarde a campanha como rascunho.
categoria: Ferramentas
ordem: 6
telas: /broadcast
perfil: admin
video: ferramentas/disparo-planilha-e-horarios
---
## Público por planilha

Em **Disparo em massa**, na aba **Novo Disparo**, escolha **Planilha** no lugar de **Contatos**. Vale arquivo **.xlsx** ou **.csv**, com até 50 mil linhas. **Baixar planilha modelo** traz um arquivo com as colunas prontas.

1. Clique para escolher o arquivo.
2. Em **Diga o que é cada coluna**, indique qual coluna é o **Telefone** e qual é o **Nome**.
3. As outras colunas viram **variáveis** da mensagem: a coluna "Número do pedido" vira `{{numero_do_pedido}}`, a coluna "Valor" vira `{{valor}}`. Use **Não importar** para deixar uma coluna de fora.

![Público por planilha](midia/ferramentas/disparo-planilha-e-horarios-1.jpg)

O quadro embaixo mostra quantos telefones estão prontos. Quem ainda não é contato é cadastrado. Quem pediu para não receber divulgação fica de fora.

## Escrever a mensagem

Dê o nome da campanha, escolha o canal e escreva a mensagem com as variáveis da planilha, por exemplo: "Oi {{nome}}! Seu pedido {{numero_do_pedido}} de R$ {{valor}} já saiu para entrega." **Usar modelo** traz o texto de um modelo de mensagem.

## Dias, horários e prazo

Em **Dias e horários de envio (opcional)**:

- marque os dias da semana (Dom a Sáb);
- informe a faixa de horário em **Das** e **Até** (ex.: das 9h às 18h);
- em **Prazo final**, informe até quando a campanha pode enviar.

Fora da faixa, a campanha espera e continua sozinha no próximo horário permitido. No prazo final, ela encerra: quem não recebeu até lá fica sem receber.

![Dias e horários de envio](midia/ferramentas/disparo-planilha-e-horarios-2.jpg)

## Rascunho

**Rascunho** guarda a campanha sem enviar. No **Histórico**, o botão **Disparar** manda o rascunho quando você quiser. O envio é feito pelo servidor: continua com a página fechada.

![Rascunho no histórico](midia/ferramentas/disparo-planilha-e-horarios-3.jpg)
