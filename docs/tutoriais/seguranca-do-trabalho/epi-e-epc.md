---
titulo: EPI e EPC
resumo: Cadastrar EPI com o CA, entregar com assinatura na tela e selfie, controlar trocas, devoluções e estoque, imprimir a ficha de EPI e cuidar da manutenção dos EPC.
categoria: Segurança do Trabalho
ordem: 23
telas: /sst/epi
perfil: todos
video: seguranca-do-trabalho/epi-e-epc
---
## Para que serve

A tela **EPI e EPC** cuida de tudo o que a NR-6 pede sobre equipamentos de proteção:

- o catálogo de EPI com o CA (Certificado de Aprovação) e a validade;
- a entrega com assinatura do funcionário na tela, selfie, data, hora e local;
- a baixa automática no Estoque e a devolução;
- a troca periódica e o aviso de CA vencido;
- a ficha de EPI de cada funcionário;
- as etiquetas com QR Code;
- a manutenção dos equipamentos de proteção coletiva (EPC).

Abra **Segurança do Trabalho › EPI e EPC**.

![Painel de EPI e EPC](midia/seguranca-do-trabalho/epi-e-epc-1.jpg)

## Painel

Os quadros do topo mostram:

- quantos EPIs estão com o CA vencido;
- quantos vencem em 30 dias;
- as trocas dos próximos 7 dias;
- os EPIs abaixo do estoque mínimo;
- os EPC com manutenção vencida.

Em **Alertas**, cada aviso tem o botão para resolver: **Atualizar CA**, **Abrir Estoque**, **Trocar** ou **Registrar manutenção**. Também aparece quantas entregas ainda esperam a assinatura do funcionário.

## Cadastrar um EPI

1. Clique em **Novo EPI**.
2. Informe o **Nome** e o **Grupo** do anexo da NR-6 (cabeça, auditiva, membros superiores e outros).
3. Informe o **Número do CA** e a **Validade do CA**.
4. Em **Troca a cada (dias)**, informe o prazo de troca. O sistema calcula a próxima troca de cada entrega.
5. Em **Produto do Estoque**, escolha o produto que dá baixa na entrega. A entrada do EPI no estoque é feita em **Produtos**, inclusive pelo XML da nota de compra.
6. Marque **Uso em rodízio** para EPI compartilhado, como cinto de segurança.
7. Clique em **Salvar**.

![Novo EPI](midia/seguranca-do-trabalho/epi-e-epc-2.jpg)

EPI com CA vencido não pode ser entregue: o sistema recusa a entrega e mostra a data do vencimento.

## Catálogo, lote, CA e etiquetas

Na aba **Catálogo de EPI**:

- **Cadastro em lote**: cole uma linha por EPI, no formato nome; CA; validade do CA; troca em dias. Pode copiar direto da planilha.
- **Atualizar CAs pelo arquivo do Ministério**: o sistema já confere toda semana a base pública de CA do Ministério do Trabalho e atualiza a validade, a situação e o fabricante. Se o servidor não alcançar a base, baixe o arquivo de texto da base de CA no site do Ministério e envie por este botão.
- **Etiquetas com QR Code**: imprime uma etiqueta por EPI. Ao ler o QR Code com o celular, a tela de entrega abre com o EPI já escolhido.

![Catálogo de EPI](midia/seguranca-do-trabalho/epi-e-epc-3.jpg)

## Entregar um EPI

1. Clique em **Entregar EPI**.
2. Escolha o **EPI** e a **Empresa**.
3. Marque um ou vários funcionários. Com vários, a entrega é feita em lote. O botão **Todos** marca a empresa inteira.
4. Informe a **Quantidade**, o **Motivo** (primeira entrega, troca, perda, dano ou rodízio) e a data.
5. Clique em **Registrar entrega**.

![Entregar EPI](midia/seguranca-do-trabalho/epi-e-epc-4.jpg)

Na troca, a entrega anterior do mesmo EPI fica registrada como devolvida.

## Assinatura do funcionário

Depois de registrar, abre o quadro de assinatura:

1. O funcionário assina com o dedo, no celular ou no tablet.
2. Em **Foto do rosto (selfie)**, tire a foto do funcionário.
3. Clique em **Confirmar assinatura**.

A data e a hora são as do servidor, e o local do aparelho também fica gravado. A entrega assinada não pode mais ser alterada nem excluída. Na entrega em lote, colha cada assinatura pelo botão **Assinar** da lista.

![Assinatura na tela](midia/seguranca-do-trabalho/epi-e-epc-5.jpg)

## Entregas, devolução e ficha de EPI

A aba **Entregas** lista todas as entregas, com busca por funcionário ou EPI e filtro por empresa. A próxima troca aparece em laranja quando está perto ou atrasada.

- A **seta** registra a devolução, com o motivo. Marque **Voltar ao estoque** quando o EPI estiver em condições de uso, como no fim do rodízio.
- O ícone de **folha** imprime a **Ficha de controle de EPI** do funcionário, com todas as entregas, o CA de cada uma, as assinaturas, as fotos e a declaração da NR-6.

![Entregas](midia/seguranca-do-trabalho/epi-e-epc-6.jpg)

## EPC

Na aba **EPC** ficam os equipamentos de proteção coletiva, como exaustores, guarda-corpos e proteções de máquina.

1. Clique em **Novo EPC**.
2. Escolha a empresa, informe o nome, o local e de quantos em quantos dias é feita a manutenção.
3. Clique em **Salvar**.

A próxima manutenção entra em **Tarefas**. Ao concluir a tarefa, ou ao clicar em **Registrar manutenção**, a manutenção fica registrada e a próxima é agendada.

![EPC](midia/seguranca-do-trabalho/epi-e-epc-7.jpg)
