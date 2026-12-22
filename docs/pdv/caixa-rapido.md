# Caixa mais rápido: Pix com QR Code, câmera como leitor e teclas de atalho

## Pix do caixa (QR Code)

O caixa mostra o QR Code do Pix com o valor da venda. O cliente lê com o app do banco e só confirma. O dinheiro cai direto na conta da chave, sem taxa do sistema e sem depender de internet no caixa (o código é montado no próprio navegador).

**Ligar (administrador):** PDV › Configurações do caixa › **Pix do caixa**. Informe a chave Pix, o nome do recebedor (até 25 letras) e a cidade (até 15). Sem chave, o QR não aparece.

**No dia a dia:**

1. Na finalização, escolha a forma **PIX (Manual)**.
2. Clique em **Mostrar QR Code do Pix** e vire a tela para o cliente (ou use **Imprimir**).
3. Confira o Pix no celular da loja e feche a venda.

**QR fixo do balcão:** em Configurações do caixa, botão **QR Code fixo para imprimir no balcão**. Esse QR não tem valor: o cliente digita o valor e mostra o comprovante. Serve para quando o caixa está ocupado ou sem tela virada para o cliente.

O sistema não confirma o Pix sozinho nesse modo. Para confirmação automática, use **PIX (Gateway)** com um gateway ligado em Pagamentos.

![Configurações do caixa: Pix do caixa](../screenshots/barra-lateral/pdv-configuracoes-do-caixa.png)

![QR Code do Pix com o valor da venda](../screenshots/barra-lateral/pdv-pix-qr-code.png)

## Câmera do celular como leitor de código de barras

No caixa, o botão de câmera fica dentro do campo de busca de produto. Aponte para o código de barras (EAN, Code 128 ou a etiqueta da balança) e o produto entra na venda.

Na **contagem de estoque** (Produtos › Inventário), o botão de câmera conta por bipagem: cada leitura soma 1 no produto. A câmera fica aberta até você fechar.

Funciona no Chrome e no Edge (Android e computador com câmera). O Safari do iPhone ainda não tem o leitor do navegador: lá o botão não aparece, e o caminho é um leitor USB ou Bluetooth.

## Teclas de atalho da empresa

As ações do caixa usam F1 a F12. O padrão é o de sempre (F1 ajuda, F2 finalizar, F3 cliente, F4 desconto, F5 produto, F6 espera ou sangria, F7 vendas em espera ou suprimento, F8 pagamento, F9 tirar o último item, F10 detalhes).

Para trocar: Configurações do caixa › **Teclas de atalho**. Ao escolher uma tecla que já era de outra ação, as duas trocam de lugar. **Voltar ao padrão** desfaz tudo. Vale para todos os caixas da empresa, e a ajuda (tecla de ajuda) mostra as teclas atuais.

Alt+P (buscar produto), Alt+N (nova venda) e Esc continuam fixos.

## O que já existia e continua igual

- **Forma de pagamento padrão** e **Gerar NFC-e ao fechar**: na janela de pagamento, em "Ao fechar a venda". Ficam guardados no computador do caixa.

## Para quem mantém o sistema

- Colunas novas em `pdv_settings` (migração `pdv_pix_and_shortcuts`): `pix_key`, `pix_name`, `pix_city` e `shortcuts` (JSON ação → tecla).
- Gravação e validação em `LoyaltyService::save` (ações em `SHORTCUT_ACTIONS`, só F1–F12, sem repetir).
- Código do Pix: `src/lib/pixCode.ts` (BR Code com CRC16, conferido com o exemplo do Banco Central no teste e2e). Tela: `PixQrDialog.tsx`.
- Leitor: `src/components/common/CameraScanner.tsx` (BarcodeDetector do navegador, sem biblioteca).
