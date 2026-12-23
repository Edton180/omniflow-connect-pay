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
| **SEFAZ direto** | NFC-e (65), NF-e (55) e NFS-e nacional | **Sim, da NFC-e** | Certificado A1 da empresa e, na NFC-e, o CSC |

Na Focus NFe e na Webmania o certificado A1 fica no painel do provedor. Na
emissão **SEFAZ direto** não há provedor: o certificado fica no sistema,
criptografado.

### SEFAZ direto (sem provedor)

O sistema monta o XML da nota (leiaute 4.00, já com o grupo da reforma
tributária), valida no schema oficial, assina com o **certificado A1 da própria
empresa** e envia aos web services da SEFAZ do estado, que são gratuitos. O
DANFE (NF-e) e o DANFCE (NFC-e) são gerados aqui, com a **logo da nota** de
Configurações › Sua marca (ou a logo da empresa). XML e PDF ficam guardados no
servidor com nome aleatório.

O que a empresa preenche em Configurações › Fiscal:

- CNPJ, inscrição estadual, razão social e endereço completo, com o **estado**;
- **regime tributário** e **código IBGE do município** (no quadro da reforma
  tributária);
- o **certificado A1** (.pfx ou .p12) e a senha, no quadro *Certificado digital
  A1*. Arquivo e senha são guardados criptografados com a chave do sistema e não
  voltam para a tela: ela mostra só o titular e a validade, e avisa quando faltam
  menos de 30 dias. Certificados com criptografia antiga são convertidos sozinhos
  para o formato atual;
- na NFC-e, o **CSC** e o **ID do CSC**, gerados no site da SEFAZ do estado;
- série e próximo número da NFC-e e da NF-e.

O botão **Testar conexão com a SEFAZ** consulta o status do serviço do estado e
mostra até quando o certificado vale.

Impostos que o sistema monta sozinho (o resto vira uma mensagem clara antes do
envio, para o cadastro ser ajustado com o contador):

| Regime | ICMS | PIS e COFINS |
| --- | --- | --- |
| Simples Nacional e MEI (CRT 1 e 4) | CSOSN 102, 103, 300, 400 ou 500 | Sem destaque (CST 49) |
| Lucro Presumido (CRT 3) | CST 00 (com a alíquota de ICMS da empresa), 40, 41, 50 ou 60 | CST 01, 0,65% e 3% |
| Lucro Real (CRT 3) | Igual ao Presumido | CST 01, 1,65% e 7,6% |

CBS e IBS vão na nota quando a calculadora da Receita calculou, como na Focus
NFe. Na NF-e para outro estado, o CFOP 5xxx vira 6xxx e o código IBGE da cidade
do cliente vem do CEP (consulta pública ViaCEP), quando não é a mesma cidade da
loja.

**Numeração.** Cada venda recebe um número por modelo e ele é reaproveitado em
todas as tentativas: nota rejeitada volta com o mesmo número depois de corrigida,
e o sistema nunca pula nem repete número. Se a resposta da SEFAZ se perder, o
reenvio consulta a nota pela chave antes de mandar de novo, e uma duplicidade
também vira consulta.

**Contingência offline da NFC-e.** Se a SEFAZ não responder na hora da venda, a
NFC-e sai em contingência (tpEmis 9), com DANFCE e QR Code para entregar ao
cliente, e o reenvio automático (`fiscal:retry`, a cada 10 minutos) transmite a
mesma nota quando a SEFAZ voltar. A NF-e não tem contingência offline: fica
pendente e é reenviada.

**Cancelamento, carta de correção e inutilização** também vão direto à SEFAZ, e
o XML de cada evento fica guardado.

**Responsável técnico.** Alguns estados exigem o grupo do responsável técnico na
nota. Ele vem das variáveis `OMNIFLOW_FISCAL_RESP_CNPJ`, `_CONTATO`, `_EMAIL` e
`_FONE` do servidor; vazias, o grupo não vai.

| DANFCE (NFC-e) | DANFE (NF-e) |
| --- | --- |
| ![DANFCE gerado pelo sistema](../screenshots/empresa/danfce-sefaz-direto.png) | ![DANFE gerado pelo sistema](../screenshots/empresa/danfe-sefaz-direto.png) |

![Certificado A1 em Configurações › Fiscal](../screenshots/empresa/sefaz-direto.png)

**Testes.** A homologação da SEFAZ é feita por cada empresa com o certificado
dela. Os testes automáticos do sistema usam uma SEFAZ simulada e um certificado
gerado na hora (`tests/Feature/Pdv/SefazDirectTest.php`).

#### NFS-e pelo emissor nacional

A nota de serviço também sai sem provedor, pela **Sefin Nacional** (o emissor
nacional da NFS-e, do governo, gratuito), com o mesmo certificado A1. O sistema
monta a **DPS** (Declaração de Prestação de Serviço, leiaute 1.01), assina
(RSA-SHA256), valida no schema oficial e envia à API do governo identificando a
empresa pelo próprio certificado. A Sefin devolve a NFS-e com a chave de acesso
de 50 números; o XML e o **DANFSe oficial** (PDF do ambiente nacional) ficam
guardados na venda.

Antes de emitir:

- o **município da empresa** precisa ter aderido ao emissor nacional, e a
  empresa precisa estar habilitada nele (para testar, também na produção
  restrita, que é a homologação da NFS-e);
- em Configurações › Fiscal, no SEFAZ direto: **código de tributação nacional**
  do serviço (6 números: item da lista da LC 116, subitem e desdobro),
  **inscrição municipal** (se o município pedir), código municipal (opcional),
  série e próximo número da DPS, e a **alíquota do ISS** só para quem não é do
  Simples (vazia, vale a do município);
- o **NBS** de cada serviço fica no cadastro do produto. Serviço não precisa de
  NCM.

| Regime | Situação no Simples (opSimpNac) |
| --- | --- |
| MEI | 2 |
| Simples Nacional | 3, apuração pelo Simples |
| Simples com excesso de sublimite | 3, ISS e tributos federais por fora |
| Lucro Presumido e Real | 1 (não optante) |

O tomador vai quando o caixa informa CPF ou CNPJ; empresa precisa de razão
social e endereço completo com CEP. **Resposta perdida:** o reenvio consulta a
DPS pelo Id na Sefin antes de mandar de novo, então a nota não sai duas vezes.
**Cancelamento** é um evento assinado (e101101) enviado à Sefin, e o XML do
evento fica guardado. A Sefin não tem carta de correção nem inutilização na
NFS-e: corrige-se por substituição, que ainda não entrou.

![NFS-e nacional em Configurações › Fiscal](../screenshots/empresa/nfse-nacional.png)

A versão do leiaute enviada pode ser trocada pela variável
`OMNIFLOW_NFSE_VERSAO` do servidor (padrão `1.01`), para quando o governo pedir
uma versão nova antes da atualização do sistema. Testes automáticos:
`tests/Feature/Pdv/NfseNacionalTest.php`, com a API do governo simulada.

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

O prazo é da SEFAZ, não do sistema: veja a tabela em "Prazos de cancelamento". A
justificativa tem de 15 a 255 caracteres.

## Carta de correção (CC-e)

Só para **NF-e autorizada** (a NFC-e não tem carta de correção: o caminho é cancelar no prazo ou devolver).
No painel da nota, botão **Carta de correção**.

- **Serve para corrigir texto**: endereço e dados do destinatário que não mudam quem ele é, dados de
  transporte (peso, volumes, transportadora), dados adicionais, data de saída, descrição do produto sem mudar
  o imposto.
- **Não corrige**: valor, quantidade, base de cálculo ou alíquota de imposto, quem vende, quem compra, nem a
  data de emissão. Nesses casos, cancela (no prazo) ou faz a devolução.
- Texto de **15 a 1000 caracteres**. A SEFAZ aceita **até 20 cartas por nota** e **a última substitui as
  anteriores**: por isso a tela já abre com o texto da carta anterior, para a pessoa acrescentar o que falta.
- Cada carta fica guardada na venda (`cartas_correcao` dentro da nota), com a situação, o texto, a data e o
  link do PDF quando o provedor devolve. Carta recusada também fica registrada, com o motivo.

| Provedor | Como envia |
| --- | --- |
| Focus NFe | `POST /v2/nfe/{referência}/carta_correcao` com `correcao`. Síncrono. |
| Webmania | `POST /1/nfe/cartacorrecao/` com a `chave`, `correcao`, `evento` (nº da carta) e `ambiente`. Devolve `xml` e `dacce` (PDF). |

## Inutilização de numeração

**Configurações › Fiscal › Inutilizar numeração.** Use quando a sequência de NF-e ou NFC-e **pulou
números que nunca viraram nota** (nota rejeitada que não vai ser reemitida com aquele número, falha do
sistema). A SEFAZ pede para fechar o buraco na sequência. Nota **autorizada não se inutiliza**: cancela.

- Escolha o modelo (NF-e ou NFC-e), a série, o número inicial e o final (um número só: deixe o final em
  branco) e a justificativa (15 a 255 caracteres). No máximo 10.000 números por vez.
- É definitivo: a tela pede confirmação.
- Cada pedido fica na lista abaixo do formulário (tabela `fiscal_disablements`), inutilizado ou recusado, com o
  link do XML do protocolo.
- O prazo varia por estado (em São Paulo, por exemplo, até o dia 10 do mês seguinte ao do pulo). Na dúvida,
  pergunte ao contador.

| Provedor | Como envia |
| --- | --- |
| Focus NFe | `POST /v2/nfe/inutilizacao` ou `/v2/nfce/inutilizacao` com `cnpj`, `serie`, `numero_inicial`, `numero_final`, `justificativa` |
| Webmania | `PUT /1/nfe/inutilizar/` com `sequencia` ("101-109"), `motivo`, `ambiente`, `serie`, `modelo` (1 = NF-e, 2 = NFC-e) |

## Prazos de cancelamento

O sistema não trava pelo relógio: quem recusa fora do prazo é a SEFAZ, e a tela mostra a mensagem dela.

| Documento | Prazo |
| --- | --- |
| NFC-e | 30 minutos após a autorização |
| NF-e | 24 horas na maioria dos estados (alguns dão mais, como PR e RS com 7 dias) e só se a mercadoria não saiu |
| NFS-e | Prazo da prefeitura |

Fora do prazo, o caminho é a **devolução** (no PDV ela devolve o estoque e gera crédito ou estorno) ou a nota
de ajuste que o contador indicar.

## Troca de provedor

Trocar o provedor em Configurações › Fiscal vale para as notas **novas**. As
notas já emitidas guardam o provedor que as emitiu, então consulta e
cancelamento continuam indo para o lugar certo.

## Notas avulsas e naturezas de operação

Em **Relatórios Fiscais › Notas avulsas** sai a NF-e que não nasce de uma venda:
devolução de compra ao fornecedor, remessa para conserto ou demonstração e o
retorno, transferência entre filiais, bonificação, devolução de venda (entrada) e
outras. Usa o mesmo provedor e a mesma configuração da empresa (Focus NFe,
Webmania ou SEFAZ direto).

1. Clique em **Nova nota avulsa**, escolha a natureza, preencha o destinatário
   (com endereço completo e UF) e os itens.
2. Quando a natureza pede, informe a **chave da nota referenciada** (44 números),
   por exemplo a nota de compra na devolução ao fornecedor.
3. Salve o rascunho e clique em **Emitir**. Se o provedor ainda estiver
   processando, use **Atualizar**. Autorizada, aparecem o DANFE e o XML.
4. Para cancelar, use **Cancelar** com o motivo (de 15 a 255 letras).

O CFOP muda sozinho: o de dentro do estado quando o destinatário é da mesma UF da
empresa, o de fora quando é de outra. A natureza define também a finalidade
(normal, complementar, ajuste ou devolução) e se a nota mexe no estoque. O
estoque sai (ou entra) uma vez, quando a nota é autorizada, e volta se ela for
cancelada. No histórico do produto aparece como "Nota avulsa".

Em **Estoque › Devoluções ao fornecedor**, o botão **NF-e de devolução** cria o
rascunho já com o fornecedor, os itens pelo custo, a chave da nota de compra e o
motivo. Como a devolução já baixou o estoque, essa nota não baixa de novo.

As naturezas ficam em **Relatórios Fiscais › Naturezas de operação**. Toda empresa
começa com oito prontas e pode criar outras ou desativar as que não usa. Saída usa
CFOP começando com 5 e 6; entrada, com 1 e 2. O aviso do provedor (webhook) atualiza
a nota avulsa como faz com a da venda.

Pela API (função `pdv`, só administrador): `fiscal_operations`,
`fiscal_operation_save`, `fiscal_notes`, `fiscal_note_save`,
`fiscal_note_from_return`, `fiscal_note_delete`, `fiscal_note_issue`,
`fiscal_note_refresh` e `fiscal_note_cancel`.

## Espaço do contador

Em **Relatórios Fiscais › Contador**:

- **Pacote do mês:** escolha o mês e clique em **Baixar pacote**. Vem um ZIP com
  os XMLs das notas autorizadas e canceladas (vendas e notas avulsas, separados
  por modelo), a lista das notas (`notas.csv`), as inutilizações do mês
  (`inutilizacoes.csv`) e o resumo do resultado (`resumo.csv`: vendas,
  descontos, devoluções, custo, taxas e resultado). Se o XML de alguma nota não
  puder ser baixado do provedor, ela aparece em `xml-nao-baixados.csv` com o
  endereço.
- **Link para o contador:** informe o nome (e, se quiser, o e-mail e os dias de
  validade, até 365) e clique em **Criar link**. Copie o link na hora: ele só
  aparece completo essa vez. O contador abre o link, vê os últimos 12 meses com
  quantas notas cada um tem e baixa o pacote que quiser, sem login e sem ver mais
  nada do sistema. A lista mostra quantos downloads houve e o último acesso;
  **Desativar** corta o link na hora.

O sistema guarda só um resumo (hash) do código do link, nunca o link inteiro.

## Filial com CNPJ próprio

Quando uma loja tem CNPJ próprio (filial), em **Configurações › Fiscal › Filiais com
CNPJ próprio** clique em **CNPJ próprio** ao lado da loja e preencha CNPJ, IE,
razão social, endereço, código IBGE da cidade, CSC (NFC-e) e a série e o próximo
número de cada modelo. As vendas e notas avulsas dessa loja saem com esses dados
e com a numeração dela; as outras lojas continuam com os dados da matriz.

Provedor, ambiente, regime e alíquotas vêm sempre da matriz. O token do provedor
da filial é opcional: vazio, usa o da matriz. No SEFAZ direto, o certificado A1 da
matriz vale para a filial de mesma raiz de CNPJ (os 8 primeiros números). Tokens e
CSC nunca voltam para a tela: deixe o campo vazio para manter o que está salvo.

Desligar a chave **Emitir com o CNPJ desta filial** faz a loja voltar a emitir pela
matriz. Na inutilização de numeração, escolha de qual CNPJ é a faixa.

## O que ainda não entrou

- **Substituição de NFS-e** (evento e105102) no SEFAZ direto: para corrigir uma
  NFS-e, cancele e emita outra.
- **Contingência da NF-e** (SVC e EPEC) no SEFAZ direto: a NF-e fica pendente e
  é reenviada quando a SEFAZ volta.

- **NFS-e pela Focus NFe**: a API dela é por município, com campos de cada
  prefeitura. Quem emite serviço usa a Webmania.
- **Lote de RPS** na NFS-e: o sistema emite uma nota por venda, que é o caso do
  PDV. A Webmania aceita até 50 por requisição, e isso só valeria para emissão em
  massa fora do PDV.
- **Manifestação do destinatário (MD-e)** e download automático das notas de compra
  emitidas contra o CNPJ da loja: hoje a entrada é pelo XML que o fornecedor manda.

## Reforma tributária (CBS e IBS)

A estimativa de CBS e IBS de cada venda, feita pela calculadora oficial da
Receita Federal, está em [reforma-tributaria.md](reforma-tributaria.md). Na Focus
NFe e no SEFAZ direto, os valores calculados também vão na nota (grupo de CBS/IBS
de cada item e totais), só no regime regular.
