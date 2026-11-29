<!-- OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados. -->

# Nota fiscal do PDV

A nota da venda do PDV sai por um **provedor de nota fiscal**, escolhido em
**Configurações › Fiscal**. O sistema fala com o provedor por um driver
(`app/Services/Fiscal`) e, daqui para fora, a nota tem sempre o mesmo formato:
a tela, o relatório e o reenvio automático não sabem de quem é a nota.

## Provedores

| Provedor | Emite | Contingência offline | Credenciais |
| --- | --- | --- | --- |
| **Focus NFe** | NFC-e (modelo 65) e NF-e (modelo 55) | Não | Token da API |
| **Webmania** | NFC-e (65), NF-e (55) e NFS-e | **Sim, automática** | Consumer Key, Consumer Secret, Access Token, Access Token Secret e a classe de imposto; a NFS-e tem token próprio |

O certificado A1 fica sempre no painel do provedor, nunca neste sistema.

### Focus NFe

Um campo só: o token da empresa, do mesmo ambiente escolhido na tela
(homologação ou produção). A emissão pode voltar já autorizada ou em
processamento, e a consulta resolve o resto. Se a SEFAZ cair, a nota fica
pendente e o sistema reenvia.

A Focus NFe também emite NFS-e, mas por município, com campos próprios de cada
prefeitura. Isso não entrou aqui: no OmniFlow a nota de serviço sai pela
Webmania.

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

A **NFS-e é outra API da Webmania** (a 2.0, com Bearer), então ela tem campos
próprios no cadastro: o *Access Token da API 2.0* e, se quiser, uma classe de
imposto só do serviço (vazio usa a mesma da NFC-e). Sem esse token, a NFS-e nem
aparece como opção no PDV.

O botão **Testar** consulta o certificado da conta, mostra até quando ele vale e,
quando há token de NFS-e, diz se o município da loja já está homologado para nota
de serviço.

## Qual nota emitir

No painel fiscal da venda, quando o provedor emite mais de um documento, o caixa
escolhe o modelo:

| Modelo | Quando | O que o sistema pede |
| --- | --- | --- |
| **NFC-e** | Venda de mercadoria no balcão | Nada. CPF/CNPJ é opcional |
| **NF-e** | Venda de mercadoria com destinatário identificado (empresa, entrega, outro estado) | CPF/CNPJ, nome ou razão social e endereço completo (rua, número, bairro, cidade, UF, CEP), mais a inscrição estadual quando o destinatário tiver |
| **NFS-e** | Venda de serviço | Pessoa física: CPF e nome. Empresa: também o endereço completo |

Quem falta é dito campo por campo na tela, em português, antes de a nota ser
enviada: nada é inventado para a nota "passar".

O endereço digitado fica guardado no cadastro do cliente da venda, então a nota
seguinte para o mesmo cliente já vem preenchida. Na NFS-e, a discriminação do
serviço é a lista dos itens da venda, uma linha por item, e o valor do serviço é
o total da venda.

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

- **NFS-e pela Focus NFe**: a API dela é por município, com campos de cada
  prefeitura. Quem emite serviço usa a Webmania.
- **Lote de RPS** na NFS-e: o sistema emite uma nota por venda, que é o caso do
  PDV. A Webmania aceita até 50 por requisição, e isso só valeria para emissão em
  massa fora do PDV.
- **Carta de correção (CC-e)** e **inutilização de numeração**: nenhuma das duas
  nasce do PDV; o caminho hoje é cancelar e emitir de novo, ou a devolução.
