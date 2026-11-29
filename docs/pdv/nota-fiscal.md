<!-- OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados. -->

# Nota fiscal do PDV

A nota da venda do PDV sai por um **provedor de nota fiscal**, escolhido em
**Configurações › Fiscal**. O sistema fala com o provedor por um driver
(`app/Services/Fiscal`) e, daqui para fora, a nota tem sempre o mesmo formato:
a tela, o relatório e o reenvio automático não sabem de quem é a nota.

## Provedores

| Provedor | Emite | Contingência offline | Credenciais |
| --- | --- | --- | --- |
| **Focus NFe** | NFC-e (modelo 65) | Não | Token da API |
| **Webmania** | NFC-e (modelo 65) e NF-e (modelo 55) | **Sim, automática** | Consumer Key, Consumer Secret, Access Token, Access Token Secret e a classe de imposto |

O certificado A1 fica sempre no painel do provedor, nunca neste sistema.

### Focus NFe

Um campo só: o token da empresa, do mesmo ambiente escolhido na tela
(homologação ou produção). A emissão pode voltar já autorizada ou em
processamento, e a consulta resolve o resto. Se a SEFAZ cair, a nota fica
pendente e o sistema reenvia.

### Webmania

Quatro credenciais da API mais a **classe de imposto** cadastrada no painel da
Webmania: é ela que carrega CFOP, CST/CSOSN e alíquotas de cada produto, então o
sistema não repete esses dados item por item.

O motivo de a Webmania existir aqui é a **contingência offline de verdade da
NFC-e**: quando a SEFAZ está fora do ar, a Webmania emite a nota offline e
devolve o XML e o DANFE na mesma resposta, para o caixa entregar o cupom ao
cliente na hora, e transmite sozinha depois (ela consulta a SEFAZ a cada minuto,
por até 24 horas). Não existe campo para o sistema forçar esse modo, e isso é
melhor: quem decide é o estado da SEFAZ.

O botão **Testar** consulta o certificado da conta e mostra até quando ele vale.

## Situações da nota

O sistema normaliza a situação de qualquer provedor:

| Situação | O que significa | O que o caixa faz |
| --- | --- | --- |
| **Autorizada** | A SEFAZ autorizou. É prova fiscal. | Imprime o DANFE |
| **Contingência offline** | Emitida offline, com documento válido agora. O provedor transmite depois. | Imprime o DANFE e entrega ao cliente |
| **Processando** | Enviada, aguardando a SEFAZ. | Consultar |
| **Pendente (reenvio automático)** | Não chegou ao provedor (internet caiu). | Nada: o sistema reenvia |
| **Rejeitada / Erro / Denegada** | A SEFAZ não aceitou. | Corrige o que a mensagem diz e emite de novo |
| **Cancelada / Cancelando** | Cancelamento registrado ou em registro. | — |

Três regras valem para qualquer provedor:

1. **A venda nunca trava por causa da nota.** Se a comunicação cair, a venda
   fecha, a nota fica pendente e o comando `fiscal:retry` reenvia sozinho.
2. **Nota autorizada nunca é reenviada.**
3. **Nota em processamento ou em contingência é consultada, nunca reemitida** —
   reemitir sairia como uma segunda nota da mesma venda.

## Aviso do provedor (webhook)

Cada empresa tem um endereço próprio, com segredo derivado da chave do sistema:

```
GET|POST /api/webhooks/fiscal/{empresa}/{segredo}
```

O endereço vai na emissão (campo `url_notificacao` da Webmania). Como em todo
webhook deste sistema, o aviso só diz **qual** nota mudou: a situação é
**consultada de novo na API do provedor** antes de ser gravada. Aviso sem
identificação, com segredo errado ou de nota de outra empresa não muda nada.

## Cancelamento

O prazo é da SEFAZ, não do sistema: NFC-e aceita cancelamento em até 30 minutos
da autorização, com justificativa de 15 a 255 caracteres. Fora do prazo, o
caminho é a devolução (que no PDV já devolve o estoque e gera crédito ou
estorno no cartão).

## Troca de provedor

Trocar o provedor em Configurações › Fiscal vale para as notas **novas**. As
notas já emitidas guardam o provedor que as emitiu, então consulta e
cancelamento continuam indo para o lugar certo.

## O que ainda não entrou

- **NF-e modelo 55** pela tela do PDV (a Webmania já aceita, falta o cadastro do
  destinatário com endereço completo na venda).
- **NFS-e** (nota de serviço), que na Webmania é outra API, com autenticação
  própria.
