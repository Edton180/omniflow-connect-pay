---
titulo: Funcionários das empresas atendidas
resumo: Cadastrar, buscar e importar (planilha ou XML do eSocial) os trabalhadores, com setor, cargo, GHE, situação e histórico de lotação.
categoria: Segurança do Trabalho
ordem: 21
telas: /sst/funcionarios
perfil: todos
video: seguranca-do-trabalho/funcionarios
---
## Para que serve

Reúne os trabalhadores de todas as empresas atendidas. Cada funcionário fica ligado a uma empresa e, dentro dela, a uma unidade, um setor, um cargo e um GHE. A mesma lista aparece na aba **Funcionários** da ficha de cada empresa.

![Funcionários](midia/seguranca-do-trabalho/funcionarios-1.jpg)

## Encontrar

- As abas separam **Ativos**, **Afastados**, **Desligados** e **Todos**.
- **Todas as empresas** filtra por empresa.
- A busca encontra por nome, CPF ou matrícula.

## Cadastrar

1. Clique em **Novo funcionário**.
2. Escolha a **Empresa** e preencha **Nome completo** e **CPF**. O CPF é conferido e não pode repetir na mesma empresa.

![Novo funcionário](midia/seguranca-do-trabalho/funcionarios-2.jpg)

3. **Matrícula (eSocial)**, **Data de nascimento**, **Sexo** e **Admissão** são os dados pedidos pelo eSocial.
4. Escolha **Unidade**, **Setor**, **Cargo** e **GHE** (só aparecem os da empresa escolhida).
5. **Situação:** Ativo, Afastado ou Desligado. Para desligado, informe a data de desligamento.
6. Clique em **Salvar**.

## Histórico de lotação

Ao abrir um funcionário com o **lápis**, o fim da janela mostra o **Histórico de lotação**: cada período com a unidade, o setor, o cargo e o GHE, de quando até quando. O sistema grava sozinho: sempre que você muda um desses campos e salva, o período anterior é fechado na data de hoje e um novo começa. O primeiro período começa na data de admissão. Esse histórico é a base do PPP e dos exames por mudança de função.

O botão **PPP** de cada linha (ícone de documento) gera o Perfil Profissiográfico Previdenciário em PDF. Ele junta os dados da empresa e do funcionário, os períodos do histórico de lotação, os riscos de cada período (com intensidade, EPC, EPI e insalubridade), os exames, as CATs emitidas e os responsáveis pelos registros ambientais e pela monitoração biológica.

![Histórico de lotação](midia/seguranca-do-trabalho/funcionarios-3.jpg)

## Importar de planilha ou do eSocial

1. Clique em **Importar** e escolha a empresa.
2. Clique em **Baixar planilha modelo**, preencha no Excel (uma linha por funcionário) e envie o arquivo **.xlsx** ou **.csv**.
   Ou envie um ou mais **XML do eSocial** de admissão (**S-2200**) ou de início de trabalhador sem vínculo (**S-2300**), um por arquivo ou em lote. Nome, CPF, nascimento, sexo, matrícula, admissão, cargo, CBO, telefone e e-mail vêm do XML.
3. Confira a prévia: linhas com CPF inválido ou sem nome aparecem com o erro e não são gravadas.
4. Clique em **Importar**. Setores, cargos e GHE que ainda não existem são criados pelo nome, e quem já está cadastrado com o mesmo CPF é atualizado.

![Importar funcionários](midia/seguranca-do-trabalho/funcionarios-4.jpg)

O **lápis** edita e a **lixeira** exclui. Para quem saiu da empresa, prefira mudar a situação para **Desligado**, que mantém o histórico.
