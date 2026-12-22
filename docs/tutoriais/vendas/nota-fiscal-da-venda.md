---
titulo: Nota fiscal da venda
resumo: Emita NFC-e ou NF-e de uma venda, imprima o DANFE, consulte, cancele e faça carta de correção.
categoria: Vendas e CRM
ordem: 17
telas: /service-orders
perfil: todos
video: vendas/nota-fiscal-da-venda
---
## Onde fica

A nota fiscal de cada venda fica dentro da própria venda. No PDV, clique na venda na lista: o quadro **Nota fiscal** mostra a situação, o número, a série e a chave de acesso.

![Nota autorizada](midia/vendas/nota-fiscal-da-venda-1.jpg)

A emissão é ligada pelo administrador em **Configurações › Fiscal**. Em homologação, a nota é de teste e não tem valor fiscal.

## Nota autorizada

- **Imprimir DANFE:** abre a nota para imprimir ou mandar ao cliente.
- **Cancelar:** pede a justificativa (mínimo 15 letras). A SEFAZ só aceita o cancelamento dentro do prazo (NFC-e em até 30 minutos; NF-e em até 24 horas).
- **Carta de correção** (só NF-e): corrige dados que não mudam valor, quantidade, imposto, quem vende ou quem compra. A última carta substitui as anteriores, então escreva todas as correções que valem.

![Cancelar nota](midia/vendas/nota-fiscal-da-venda-2.jpg)

## Emitir a nota de uma venda

1. Abra a venda sem nota.
2. Escolha o modelo (**NFC-e** para consumidor, **NF-e** para empresa ou entrega).
3. Informe o CPF ou CNPJ do cliente, se ele quiser. Na NF-e, preencha também nome e endereço (ficam guardados no cadastro do cliente para a próxima nota).
4. Clique em **Emitir**.

![Emitir nota](midia/vendas/nota-fiscal-da-venda-3.jpg)

**Consultar** atualiza a situação na SEFAZ. Em contingência (SEFAZ fora do ar), a nota sai offline: entregue o DANFE ao cliente e o sistema transmite sozinho quando a SEFAZ voltar.
