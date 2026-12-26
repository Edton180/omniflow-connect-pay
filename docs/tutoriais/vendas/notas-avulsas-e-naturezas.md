---
titulo: Notas avulsas e naturezas de operação
resumo: Emita NF-e que não vem de uma venda (remessa, retorno, transferência, bonificação, devolução) e ajuste as naturezas de operação.
categoria: Vendas e CRM
ordem: 46
telas: /fiscal-reports
perfil: admin
video: vendas/notas-avulsas-e-naturezas
---
## Naturezas de operação

Em **Relatórios fiscais**, abra a aba **Naturezas de operação**. O sistema já traz oito naturezas prontas, cada uma com o CFOP de dentro e de fora do estado:

- Devolução de compra e Devolução de venda (entrada);
- Remessa para conserto e Retorno de conserto;
- Remessa em demonstração, Transferência entre filiais, Remessa em bonificação ou brinde e Outra saída.

O CFOP de dentro do estado vale quando o destinatário é da mesma UF da empresa; o de fora, quando é de outra.

![Naturezas de operação](midia/vendas/notas-avulsas-e-naturezas-1.jpg)

Clique no lápis para ajustar: **Tipo** (entrada ou saída), **Finalidade** (normal, complementar, ajuste ou devolução), CFOP, **CST/CSOSN** (vazio usa o do produto), **Estoque** (sai, entra ou não mexe), o texto padrão das informações complementares e se a natureza **pede nota referenciada**. **Nova natureza** cria outra.

![Editar natureza](midia/vendas/notas-avulsas-e-naturezas-2.jpg)

## Nova nota avulsa

1. Abra a aba **Notas avulsas** e clique em **Nova nota avulsa**.
2. Escolha a **natureza da operação**.
3. Preencha o **destinatário**: nome ou razão social, CPF ou CNPJ, inscrição estadual (se tiver), endereço, cidade com o **código IBGE**, UF e CEP.
4. Em **Adicionar produto**, escolha os itens. O valor vem do custo do produto; ajuste quantidade e valor se precisar.
5. Na devolução e no retorno, informe a **chave da nota referenciada** (44 números, uma por linha).
6. Clique em **Salvar rascunho**.

![Nova nota avulsa](midia/vendas/notas-avulsas-e-naturezas-3.jpg)

O rascunho não vai à SEFAZ e não mexe no estoque.

## Emitir

Na lista, clique em **Emitir**. A nota sai pelo provedor configurado em **Configurações › Fiscal** (a emissão fiscal precisa estar ligada). O estoque só mexe quando a nota é autorizada, conforme a natureza.

![Notas avulsas](midia/vendas/notas-avulsas-e-naturezas-4.jpg)

Depois de autorizada, a linha mostra **DANFE**, **XML** e **Cancelar** (com o motivo, de 15 a 255 letras). O botão de atualizar consulta a situação na SEFAZ. Rascunho pode ser editado (lápis) ou apagado.

A devolução ao fornecedor registrada em **Produtos › Devolução de compra** gera o rascunho sozinha pelo botão **NF-e de devolução**.
