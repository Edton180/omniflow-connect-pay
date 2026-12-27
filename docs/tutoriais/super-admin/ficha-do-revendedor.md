---
titulo: Ficha do revendedor
resumo: Veja clientes, ganhos, carteira, histórico e anotações de um revendedor, mude as regras, suspenda a revenda e mova clientes.
categoria: Super admin
ordem: 4
telas: /admin/revenda/:id
perfil: super
video: super-admin/ficha-do-revendedor
---

Em **Revenda**, clique no nome de um revendedor para abrir a ficha dele. No alto ficam os **clientes ativos** (e o limite), o **faturamento mensal dos clientes**, as **faturas vencidas** dos clientes e **seus ganhos** com ele nos últimos 12 meses.

![Ficha do revendedor](midia/super-admin/ficha-do-revendedor-1.jpg)

## Abas

- **Resumo**: dados do revendedor (administrador, WhatsApp, CNPJ/CPF, cidade, domínio) e as regras da revenda.
- **Clientes**: plano, vencimento, usuários, faturas vencidas e situação de cada cliente. **Entrar** abre a empresa do cliente como o administrador dela.
- **Ganhos**: gráfico com quanto você ganhou com ele em cada mês.
- **Carteira**: recargas, taxas e ajustes, com o saldo depois de cada movimento.
- **Histórico**: clientes criados, planos trocados, recargas, suspensões e mudanças de regra, com data e quem fez.
- **Anotações**: lembretes internos (contrato, combinados, contatos). O revendedor não vê.

![Clientes do revendedor](midia/super-admin/ficha-do-revendedor-2.jpg)

## Mover e vincular clientes

- **Mover** (na linha do cliente): passe o cliente para outro revendedor ou deixe-o **sem revendedor** (atendido direto por você). O plano do revendedor antigo deixa de valer: o cliente fica sem plano e as faturas em aberto daquele revendedor são canceladas. O limite de clientes do destino é respeitado.
- **Vincular a este revendedor**: escolha uma empresa que não tem revendedor e traga para ele.

## Regras

Clique em **Regras** para mudar o limite de clientes, a taxa da plataforma, **como o revendedor recebe** (gateway dele, com a taxa saindo da carteira, ou divisão automática no gateway da plataforma), o prazo com a carteira zerada antes de suspender os clientes, o aviso de saldo baixo e os **módulos opcionais** que ele pode colocar nos planos dele. Ao retirar um módulo, ele sai também dos planos do revendedor.

![Regras da revenda](midia/super-admin/ficha-do-revendedor-3.jpg)

## Suspender a revenda

**Suspender revenda** deixa o revendedor só consultando o painel: ele não cria clientes, não troca planos e não suspende ninguém. Marque **Suspender também os clientes** para bloquear as empresas dele junto. Em **Reativar revenda**, tudo volta como estava, e cada cliente volta à situação que tinha (quem também está preso pela carteira zerada continua suspenso até a recarga).

![Suspender a revenda](midia/super-admin/ficha-do-revendedor-4.jpg)

**Abrir painel** mostra a tela Meus clientes do revendedor e **Entrar na empresa** abre o sistema como o administrador dele.
