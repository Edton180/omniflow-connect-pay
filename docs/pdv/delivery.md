# Delivery e retirada no balcão

Tela **Vendas › Delivery e retirada** (`/pdv/delivery`). O pedido é uma venda normal do PDV
(estoque, caixa, nota e cashback iguais ao balcão); a tela mostra o andamento em colunas:
**Recebidos**, **Em preparo** e **Pronto / saiu para entrega**. Referência: Sischef.

## Configurar (uma vez)

Clique em **Bairros e avisos** (só o administrador da empresa muda):

- **Bairros:** nome, taxa de entrega e tempo previsto (minutos). A taxa entra na venda como o item
  "Taxa de entrega - bairro"; o tempo vai na mensagem de pedido recebido.
- **Avisos ao cliente:** liga ou desliga as mensagens e escolhe **por qual WhatsApp** elas saem.
  Serve qualquer canal conectado em **Canais**: API BOB, Evolution Go, WhatsApp oficial (Cloud API),
  Z-API, Twilio e também Telegram. Em **Automático**, sai pelo canal da última conversa do cliente
  (ou pelo primeiro WhatsApp ativo). Se o canal escolhido estiver desconectado, vale o automático.

## No dia a dia

1. **Novo pedido:** escolha **Entrega** ou **Retirada no balcão**, o cliente e o WhatsApp/telefone, o
   endereço e o bairro (entrega), os produtos com observação e a forma de pagamento.
   - **Paga na entrega / retirada:** a venda fica "em andamento" e não precisa de caixa aberto agora;
     informe como vai pagar e, no dinheiro, o troco para quanto.
   - **Pago agora:** a venda é concluída na hora, no caixa aberto da loja.
   O cliente é achado pelo telefone (ou cadastrado) para receber os avisos.
2. **Começar preparo → Saiu para entrega** (informe o entregador, opcional) **→ Entregue.**
   Na retirada: **Começar preparo → Pronto para retirar → Entregue.**
3. Pedido pago na entrega: ao clicar **Entregue**, informe a forma e o valor recebido; a venda é
   concluída no caixa aberto (com troco no dinheiro).
4. **Cancelar (X):** cancela a venda e devolve o estoque (precisa da permissão de cancelar vendas).

Mensagens enviadas: pedido recebido (com a previsão do bairro), em preparo, pronto para retirar,
saiu para entrega (com o nome do entregador), entregue e cancelado. Falha no envio não trava o pedido.

**Encerrados hoje** mostra os pedidos entregues e cancelados do dia.

## Para quem mantém o sistema

- Tabelas `pdv_deliveries` e `pdv_delivery_zones`; colunas `pdv_settings.delivery_channel_id` e `delivery_notify`.
- Ações do PDV: `deliveries`, `delivery_get`, `delivery_create`, `delivery_status`, `delivery_zones`,
  `delivery_zone_save`, `delivery_zone_delete`, `delivery_settings`, `delivery_settings_save`
  (`App\Services\Pdv\DeliveryService`). Envio pelo `PdvService::notifyContact` (qualquer canal).
- Teste: `tests/Feature/Pdv/DeliveryTest.php`.
