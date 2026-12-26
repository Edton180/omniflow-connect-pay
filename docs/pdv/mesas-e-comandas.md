# Mesas, comandas e cozinha

PDV, rodada 5 (versão 12.40.0), para restaurante, bar e lanchonete. Tudo soma ao PDV
de balcão: a mesa fechada vira uma venda normal (estoque, cashback, nota, caixa e relatório iguais).

## Preparar

- **Produtos › editar › Geral:** ligue **Vai para a cozinha** nos pratos e lanches. Bebida e item de
  prateleira ficam desligados: entram na conta sem passar pela cozinha.
- **PDV › Cashback, taxa de serviço e balança:** defina a **taxa de serviço** (ex.: 10%). 0 = sem taxa.
- Abra o caixa da loja no PDV: a conta só fecha com o caixa aberto.

## Mesas e comandas (menu Vendas › Mesas e comandas, `/pdv/mesas`)

1. **Abrir mesa ou comanda:** escolha Mesa ou Comanda, o número e quantas pessoas. A mesma mesa não abre
   duas vezes na mesma loja.
2. Clique na mesa para lançar: busque o produto, ajuste a quantidade e escreva a **observação para a
   cozinha** (ex.: sem cebola). Promoções do produto valem (oferta, atacado, leve X pague Y).
3. O cartão da mesa mostra o total, o tempo aberta, as pessoas, o garçom, o que está na cozinha e o que
   está **pronto** para servir.
4. **Trocar/juntar com:** digite outra mesa. Se ela estiver livre, a mesa muda de número; se estiver
   aberta, as contas são juntadas.
5. **Pré-conta:** imprime a conta para levar à mesa, com a taxa de serviço (opcional) e o valor por pessoa.
6. **Fechar conta:** liga ou desliga a taxa de serviço, dá desconto, mostra o valor dividido por pessoa e
   aceita várias formas de pagamento (cada pessoa paga de um jeito). Confirmar grava a venda no caixa
   aberto da loja e libera a mesa. A taxa de serviço entra como item à parte. Depois abre a tela de venda
   finalizada (comprovante, nota, WhatsApp).
7. **Cancelar item** ou **Cancelar mesa** com itens pede a permissão **Cancelar Venda**.

O garçom precisa da permissão **Criar Venda** no PDV. A tela atualiza sozinha a cada 15 segundos.

## Cozinha (menu Vendas › Cozinha, `/pdv/cozinha`)

Três colunas: **Na fila**, **Preparando** e **Pronto para servir**. Toque em **Começar**, **Pronto** e
**Entregue** para avançar. A tela atualiza a cada 10 segundos, toca um aviso quando chega pedido novo e
marca em vermelho o pedido com 20 minutos ou mais. Deixe aberta num tablet ou TV na cozinha.

## Servidor

Tabelas `pdv_tabs` e `pdv_tab_items` (migration `2026_01_01_000056_create_pdv_tabs`), `products.kitchen`
e `pdv_settings.service_fee_percent`. Regras em `app/Services/Pdv/TabService.php`; ações do `pdv`:
`tabs`, `tab_get`, `tab_open`, `tab_update`, `tab_add_items`, `tab_item_status`, `tab_transfer`,
`tab_close`, `tab_cancel` e `kitchen`. Testes em `tests/Feature/Pdv/TabsTest.php`.

Ainda não tem: integração com iFood. Cardápio digital e delivery estão em [cardapio-digital.md](cardapio-digital.md) e [delivery.md](delivery.md).
