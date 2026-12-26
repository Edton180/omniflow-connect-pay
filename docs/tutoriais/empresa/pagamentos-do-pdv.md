---
titulo: Contas de pagamento da empresa (Pix, link e boleto no PDV)
resumo: Ligar o gateway de pagamento da própria empresa para receber no caixa por Pix com QR Code, link e boleto.
categoria: Empresa
ordem: 6
telas: /tenant/settings
perfil: admin
video: empresa/pagamentos-do-pdv
---

Para o caixa gerar Pix com QR Code automático, link de pagamento ou boleto, a empresa liga a própria conta de um gateway de pagamento. O dinheiro cai direto na conta da empresa. Isso fica em **Administração › Configurações**, aba **Pagamentos PDV**.

## Ver os gateways ligados

O quadro **Gateways de pagamento da empresa** lista os gateways já conectados e as formas de pagamento de cada um.

![Gateways da empresa](midia/empresa/pagamentos-do-pdv-1.jpg)

## Conectar um gateway

1. Clique em **Conectar gateway**.
2. Escolha o gateway em que a empresa já tem conta. Cada opção mostra as formas que ele aceita (Pix, cartão, boleto).

![Escolher o gateway](midia/empresa/pagamentos-do-pdv-2.jpg)

3. Informe as credenciais que o painel do gateway fornece (chave da API e, se houver, o token do aviso de pagamento) e o ambiente.
4. Clique em **Testar conexão** e depois salve. As credenciais ficam cifradas no servidor.

![Credenciais do gateway](midia/empresa/pagamentos-do-pdv-3.jpg)

Depois de ligado, no fechamento da venda aparece a forma **PIX (Gateway)**: o QR Code sai com o valor da venda e a venda é confirmada sozinha quando o cliente paga.

> **Dica:** sem gateway, o caixa ainda pode receber Pix pela chave da loja, em **PDV › Configurar › Configurações do caixa › Pix do caixa**. Nesse caso o operador confere o pagamento no celular antes de fechar.
