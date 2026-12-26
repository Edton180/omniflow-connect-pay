---
titulo: Maquininha de cartão e conciliação
resumo: Cadastrar a maquininha do caixa, testar, usar a maquininha simulada e conferir as liquidações.
categoria: Vendas e CRM
ordem: 15
telas: /service-orders
perfil: todos
video: vendas/pdv-maquininha-e-conciliacao
---
## Para que serve

Liga a maquininha de cartão ao PDV. Com uma maquininha ativa, o cartão só entra na venda depois de aprovado nela, e a venda recebe NSU, autorização, bandeira, últimos quatro dígitos e parcelas. A conciliação mostra o que a adquirente pagou.

## Maquininhas

No PDV, abra **Configurar › Maquininhas de cartão**. Cada maquininha cadastrada mostra a loja, se está ativa e quando respondeu pela última vez.

![Maquininhas do PDV](midia/vendas/pdv-maquininha-e-conciliacao-1.jpg)

- **Testar:** confere a comunicação com a maquininha.
- **Editar** e a **lixeira:** mudam ou apagam o cadastro.
- **Nova maquininha:** escolha a **marca**, a **loja**, o **CNPJ da credenciadora** (vai na NFC-e) e o **tempo limite da cobrança**. A tela mostra o que a API da marca escolhida permite.

![Cadastro da maquininha](midia/vendas/pdv-maquininha-e-conciliacao-2.jpg)

A **maquininha simulada** não precisa de aparelho: serve para demonstrar, treinar e testar. Nenhum dinheiro se move e tudo que sai dela fica marcado como simulado.

## Conciliação

Abra **Relatórios › Conciliação da maquininha**. Escolha o dia e veja as vendas aprovadas, os estornos, as taxas, o líquido a receber e quantas transações já foram liquidadas. **Buscar liquidação na adquirente** atualiza com o que a marca informa.

![Conciliação](midia/vendas/pdv-maquininha-e-conciliacao-3.jpg)

## Dicas

- Se a maquininha não responder, o sistema desfaz a cobrança sozinho, para o cliente não pagar por uma venda que não fechou.
- O estorno no cartão é feito dentro da devolução.
