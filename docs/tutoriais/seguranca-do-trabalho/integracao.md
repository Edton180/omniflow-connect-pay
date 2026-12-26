---
titulo: Integração com ERP e folha, pasta de importação e espaço de documentos
resumo: Receba os funcionários da folha de pagamento por arquivo ou pela API, acompanhe cada importação com os erros por linha, consulte ASO, exames e afastamentos pelo seu ERP e veja o espaço de documentos do plano.
categoria: Segurança do Trabalho
ordem: 32
telas: /sst/integracao
perfil: admin
video: seguranca-do-trabalho/integracao
---
## Para que serve

Em **Segurança do Trabalho › Integração SST** a clínica mantém o cadastro de funcionários das empresas atendidas em dia sem digitar: o arquivo da folha cai na **pasta de importação** e o sistema cria e atualiza os funcionários. O ERP ou a folha da empresa também podem mandar e buscar os dados pela **API**. Só administradores e gerentes veem esta tela.

![Integração SST](midia/seguranca-do-trabalho/integracao-1.jpg)

## Pasta de importação

1. Escolha a **empresa atendida**.
2. Arraste o arquivo para a pasta (ou clique nela para escolher). Pode mandar vários de uma vez.

Arquivos aceitos, até 10 MB e 5.000 funcionários cada:

- **Planilha** .xlsx ou .csv com as colunas **Nome** e **CPF** na primeira linha. As outras são opcionais: Matrícula, Nascimento, Sexo, Admissão, Desligamento, Situação, Unidade, Setor, Cargo, CBO, GHE, WhatsApp e E-mail. Clique em **Modelo** para baixar uma planilha pronta.
- **XML de admissão do eSocial** (S-2200 e S-2300), um evento por arquivo ou um lote.

Como o sistema trata cada linha:

- **CPF já cadastrado** na empresa: o funcionário é atualizado.
- **CPF novo**: o funcionário é criado como ativo.
- Unidade, setor, cargo e GHE que ainda não existem são **criados pelo nome**.
- Linha com **data de desligamento** (ou situação "Desligado") passa o funcionário para **desligado**.
- A mudança de setor ou cargo entra no **histórico de lotação** do funcionário.

![Pasta de importação](midia/seguranca-do-trabalho/integracao-2.jpg)

## Histórico da pasta

Cada arquivo recebido, pela tela ou pela API, fica no **Histórico da pasta** com a empresa, quem mandou (a pessoa ou o token da API), quantos foram criados e atualizados e a situação: **Importado**, **Com erros** ou **Falhou**. Clique na linha para ver **cada linha com erro** (por exemplo, CPF inválido ou data inválida) e baixar o arquivo recebido. Corrija só essas linhas e mande de novo.

![Erros da importação](midia/seguranca-do-trabalho/integracao-3.jpg)

## API para ERP e folha

Crie um token em **Integrações › API** e use-o no cabeçalho `Authorization: Bearer`. A API só responde se o plano da clínica inclui o módulo de Segurança do Trabalho.

| Método | Endereço | O que faz |
| --- | --- | --- |
| GET | `/api/v1/sst/empresas` | Empresas atendidas |
| GET | `/api/v1/sst/funcionarios` | Funcionários (filtros `empresa_id`, `cpf`, `situacao`) |
| POST | `/api/v1/sst/funcionarios` | Manda funcionários para a pasta de importação: lista em `funcionarios` ou arquivo em `arquivo` |
| GET | `/api/v1/sst/asos` | ASO emitidos desde a data em `desde` |
| GET | `/api/v1/sst/exames` | Exames feitos, com a próxima data |
| GET | `/api/v1/sst/afastamentos` | Afastamentos com CID e dias, para a folha |

As listas usam `pagina` e `por_pagina` (até 500) e respondem com `data` e `meta`. O exemplo da tela já vem com o id da empresa escolhida.

![API](midia/seguranca-do-trabalho/integracao-4.jpg)

## Espaço de documentos

O quadro **Espaço de documentos** mostra quanto a clínica usa com laudos externos, fotos das inspeções, assinaturas, atestados, documentos dos portais e arquivos importados. Quando o plano tem limite, aparece a barra com o percentual. Um envio que passaria do limite é recusado com o aviso; apague arquivos antigos ou fale com o suporte para ampliar.

O limite é definido por plano em **Planos › Espaço para documentos de Segurança do Trabalho (MB)**. Em branco, o plano não limita.
