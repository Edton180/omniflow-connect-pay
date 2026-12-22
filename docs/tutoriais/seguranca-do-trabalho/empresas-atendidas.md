---
titulo: Painel e empresas atendidas
resumo: Liberar o módulo, ler o painel de pendências e cadastrar as empresas atendidas com setores, cargos, GHE e unidades.
categoria: Segurança do Trabalho
ordem: 10
telas: /sst, /sst/empresas, /sst/empresas/:id
perfil: todos
video: seguranca-do-trabalho/empresas-atendidas
---
## Para que serve

O módulo **Segurança do Trabalho** é para clínicas, consultorias e empresas que cuidam da saúde e segurança dos trabalhadores dos seus clientes. Nesta primeira etapa ele organiza os cadastros que todo o resto usa: empresas atendidas, a estrutura de cada uma (unidades, setores, cargos e GHE), os funcionários e os profissionais responsáveis.

## Como liberar

O módulo é **opcional** e vem desligado. O super admin liga no cadastro do plano, em **Módulos Habilitados** (marque **Segurança do Trabalho**), ou só para uma empresa, nas liberações de funções da empresa. Depois disso o menu ganha a seção **Segurança do Trabalho**.

![Menu Segurança do Trabalho](midia/seguranca-do-trabalho/empresas-atendidas-1.jpg)

## Painel SST

Mostra quantas empresas, funcionários ativos, afastados e profissionais você tem e, em **Pendências de cadastro**, o que falta para os próximos passos: empresa sem funcionários, sem médico coordenador do PCMSO ou sem responsável pelos registros ambientais, funcionário sem setor, cargo ou admissão e cargo sem CBO. Clique numa pendência para ir ao cadastro.

![Painel e pendências](midia/seguranca-do-trabalho/empresas-atendidas-2.jpg)

## Cadastrar uma empresa

1. Abra **Empresas atendidas**. Busque por nome, CNPJ ou cidade e use as abas **Ativas** e **Inativas**.

![Empresas atendidas](midia/seguranca-do-trabalho/empresas-atendidas-3.jpg)

2. Clique em **Nova empresa**.
3. Preencha **Razão social** e o documento. Escolha o tipo (CNPJ, CPF, CAEPF ou CNO). O número é conferido e não pode repetir outra empresa sua.

![Nova empresa](midia/seguranca-do-trabalho/empresas-atendidas-4.jpg)

4. **CNAE principal** e **Grau de risco (NR-4)** ajudam a dimensionar o atendimento. Ao digitar o **CEP**, o endereço é preenchido sozinho.
5. Escolha o **Médico coordenador do PCMSO** e o **Responsável pelos registros ambientais** entre os profissionais cadastrados (veja o tutorial Profissionais).

![Responsáveis da empresa](midia/seguranca-do-trabalho/empresas-atendidas-5.jpg)

6. Clique em **Salvar**. A ficha da empresa abre em seguida.

## Ficha da empresa

Clique numa empresa para ver os dados e as abas:

- **Funcionários:** os trabalhadores desta empresa (veja o tutorial Funcionários).
- **Setores:** as áreas da empresa, cada uma ligada a uma unidade. O número mostra quantos funcionários estão nela.
- **Cargos:** com o código **CBO** e a **descrição das atividades**, usados depois no PCMSO e nos laudos.
- **GHE:** grupos de trabalhadores com a mesma exposição a riscos.
- **Unidades:** filiais ou obras, cada uma com o próprio CNPJ ou CNO.

![Abas da ficha](midia/seguranca-do-trabalho/empresas-atendidas-6.jpg)

![Cargos com CBO](midia/seguranca-do-trabalho/empresas-atendidas-7.jpg)

Em cada aba, **Novo** cadastra, o **lápis** edita e a **lixeira** exclui. Um cadastro em uso (por exemplo, um setor com funcionários) não pode ser excluído, para não perder o histórico: edite e desmarque **Ativo**. **Editar dados** altera a empresa.
