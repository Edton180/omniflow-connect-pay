---
titulo: Revenda: empresas parceiras
resumo: Cadastre revendedores, defina limite, taxa e regras, acompanhe faturamento, faturas vencidas, carteira e os seus ganhos.
categoria: Super admin
ordem: 3
telas: /admin/revenda
perfil: super
video: super-admin/revenda
---

Para tornar uma empresa revendedora, coloque-a no plano **Revendedor parceiro** (sob consulta) em **Empresas**: ela vira revendedora sozinha. Veja [Cobrança da plataforma](#super-admin/cobranca-da-plataforma).

Na **Revenda**, uma empresa parceira vende o sistema com a marca dela para os próprios clientes. A plataforma cobra uma taxa da parceira, paga pela carteira dela ou separada na hora pelo gateway.

![Revenda](midia/super-admin/revenda-1.jpg)

## Números da revenda

No alto da tela ficam **Seus ganhos com a revenda neste mês**, o **total**, o **faturamento mensal dos revendedores** (soma dos planos dos clientes ativos deles) e quantas parceiras e clientes existem. O ganho é a taxa da plataforma sobre cada fatura paga pelos clientes das parceiras:

- na **divisão automática**, o gateway já separa a sua parte no pagamento, e ela fica registrada na fatura;
- com o **gateway da parceira**, a taxa sai da carteira pré-paga dela.

## Ganhos mês a mês e alertas

O gráfico **Seus ganhos com a revenda, mês a mês** mostra os últimos 12 meses. Ao lado, **Precisa de atenção** lista o que pede ação: carteira zerada (com quantos dias faltam para os clientes serem suspensos), saldo baixo, limite de clientes cheio ou quase, faturas vencidas dos clientes e revendas suspensas. Clique no nome para abrir a ficha.

![Ganhos e alertas](midia/super-admin/revenda-2.jpg)

**Exportar planilha** baixa um arquivo com duas abas: os revendedores com todos os números e os seus ganhos com cada um, mês a mês.

## Lista de revendedores

Cada linha mostra a empresa e o e-mail do administrador, os clientes (usados e o limite), o faturamento por mês, as **faturas vencidas** dos clientes, a taxa e como a parceira recebe, o saldo da carteira e **seus ganhos** com ela (no mês e no total). Revenda suspensa aparece em vermelho embaixo do nome.

Use a busca (nome ou e-mail) e o filtro: **Ativos**, **Revenda suspensa**, **Saldo baixo**, **Limite de clientes cheio** e **Com faturas vencidas**.

Ícones de cada linha:

- **Ficha** (ou clique no nome): tudo sobre o revendedor (veja [Ficha do revendedor](#super-admin/ficha-do-revendedor)).
- **Abrir painel**: abre a tela Meus clientes da parceira. Em cada cliente, **Entrar** abre o sistema como o administrador daquela empresa (a faixa roxa embaixo mostra de quem é a conta) e **Voltar ao super admin** traz você de volta.
- **Lápis**: as regras da revenda.
- **Desligar** (vermelho): tira a revenda da empresa. Os clientes dela continuam funcionando.

## Nova empresa parceira

1. Clique em **Nova empresa parceira**.
2. Escolha a **Empresa**. Se ela ainda não existe, clique em **Cadastrar empresa nova já como parceira**: abre o cadastro de [Empresas](#super-admin/empresas) com a revenda ligada.
3. Preencha as regras: **Limite de clientes** (vazio = sem limite), **Taxa da plataforma (%)**, **Dias com saldo zerado até suspender** (padrão 7), **Avisar quando o saldo ficar abaixo de** (padrão R$ 50) e os **módulos opcionais que ele pode vender** (por exemplo, Segurança do Trabalho).
4. Clique em **Salvar**.

![Nova empresa parceira](midia/super-admin/revenda-3.jpg)

O administrador da parceira passa a ver **Revenda › Meus clientes** no menu (veja [Revenda: meus clientes](#empresa/revenda-meus-clientes)).
