# Cardápio digital (QR Code na mesa)

O cliente aponta a câmera do celular para o QR Code da mesa, vê o cardápio e faz o pedido sem
baixar aplicativo e sem login. O pedido aparece na tela **Mesas e comandas** e só entra na conta
(e na cozinha) depois que o garçom **confirma**. Referência: Sischef.

## Como ligar

1. Em **Produtos**, abra cada produto que deve aparecer e ligue **📱 Mostrar no cardápio digital**.
   A categoria do produto vira a seção do cardápio; a foto e a descrição também aparecem.
   Produtos com variações (tamanho/cor) não entram no cardápio.
2. Em **PDV › Mesas**, clique em **Cardápio QR** e ligue **Cardápio digital ligado** (só o administrador da empresa).
3. Escolha as mesas (ex.: da 1 até a 20) e clique em **Imprimir QR Codes**. Cole cada QR na mesa certa.
   Com mais de uma loja, escolha a loja antes: o QR leva a loja junto.

## No dia a dia

- O pedido do cliente aparece em amarelo no alto da tela **Mesas**, com a mesa, o nome (se ele informou)
  e as observações. **Confirmar** abre a mesa (se ainda não estiver aberta) e lança os itens; os produtos
  marcados "Vai para a cozinha" seguem para a tela da cozinha. **Recusar** descarta o pedido.
- O cliente acompanha no celular: "aguardando o garçom", "confirmado" ou "não aceito".
- O preço mostrado já considera a oferta do produto. O valor final, a taxa de serviço e o desconto
  são conferidos no fechamento da conta, como em qualquer mesa.

## Segurança

- O link tem um código secreto da empresa. **Gerar novo código** invalida todos os QR antigos
  (imprima de novo). Desligar o cardápio tira o link do ar na hora.
- Cada mesa aceita no máximo 5 pedidos esperando confirmação, e o envio é limitado por aparelho,
  para evitar abuso. Nada entra na conta sem o garçom confirmar.

## Para quem mantém o sistema

- Tabela `pdv_menu_requests`; colunas `products.show_in_menu`, `pdv_settings.menu_enabled` e `menu_token`.
- Rotas públicas: `GET /api/cardapio/{código}`, `POST /api/cardapio/{código}/pedido` e
  `GET /api/cardapio/{código}/pedido/{id}` (`App\Http\Controllers\Public\MenuController`).
- Ações do PDV: `menu_settings`, `menu_settings_save`, `menu_requests`, `menu_accept`, `menu_reject`
  (`App\Services\Pdv\MenuService`). Teste: `tests/Feature/Pdv/MenuTest.php`.
