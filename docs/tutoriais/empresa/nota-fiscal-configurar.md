---
titulo: Configurar a nota fiscal (NFC-e, NF-e e NFS-e)
resumo: Dados fiscais, CSC da NFC-e, provedor, SEFAZ direto com certificado A1, NFS-e pelo emissor nacional e reforma tributária.
categoria: Empresa
ordem: 5
telas: /tenant/settings
perfil: admin
video: empresa/nota-fiscal-configurar
---

A emissão de nota fiscal é configurada em **Administração › Configurações**, aba **Fiscal**. Depois de configurada, a nota sai no fechamento da venda do PDV.

## Dados da empresa e NFC-e

1. Ligue **Ativar emissão fiscal**.
2. Confira **CNPJ**, **Inscrição Estadual**, **Razão Social**, **Nome Fantasia** e o endereço completo.
3. Em **Configuração NFC-e**, informe o **Token CSC** e o **ID CSC**, que a SEFAZ do seu estado fornece, e a série e o número da NFC-e.
4. Comece com o ambiente **Homologação (Testes)**: as notas não têm valor fiscal. Troque para Produção quando tudo estiver certo.

![Dados fiscais](midia/empresa/nota-fiscal-configurar-1.jpg)

## Provedor da nota

Em **Provedor NF-e**, escolha como a nota é emitida. Com um provedor contratado, informe as credenciais da API dele. Com **SEFAZ direto, sem provedor**, o próprio sistema monta, assina e envia a nota à SEFAZ, sem mensalidade de provedor.

Com SEFAZ direto aparecem a **Série da NF-e**, o **Próximo número da NF-e** e a **Alíquota de ICMS** (só regime normal).

![SEFAZ direto](midia/empresa/nota-fiscal-configurar-2.jpg)

## NFS-e pelo emissor nacional

Para nota de serviço, preencha **Inscrição municipal**, **Código de tributação nacional** (6 números), o código municipal se houver, a **Série da DPS**, o **Próximo número da DPS** e a **Alíquota do ISS** (só fora do Simples). O município precisa ter aderido ao emissor nacional.

![NFS-e](midia/empresa/nota-fiscal-configurar-3.jpg)

## Certificado digital A1

Clique em **Salvar**. Com SEFAZ direto salvo, aparece o quadro **Certificado digital A1**: envie o arquivo .pfx e a senha. A senha fica cifrada e nunca volta para a tela. **Testar conexão com a SEFAZ** confere se o certificado e o serviço estão funcionando. O quadro avisa quando a validade está perto do fim.

![Certificado digital A1](midia/empresa/nota-fiscal-configurar-4.jpg)

## Filiais com CNPJ próprio

Quando a empresa tem mais de uma loja (cadastradas em **Produtos › Lojas**), aparece o quadro **Filiais com CNPJ próprio**. A loja com CNPJ próprio emite com os dados e a numeração dela; as outras usam os dados da matriz.

![Filiais com CNPJ próprio](midia/empresa/nota-fiscal-configurar-5.jpg)

1. Clique em **CNPJ próprio** na loja.
2. Preencha CNPJ, razão social, nome fantasia, inscrição estadual e municipal, código IBGE da cidade e o endereço da filial.
3. Informe as séries e os próximos números de NFC-e, NF-e e NFS-e da filial e o CSC da NFC-e.
4. Ligue **Emitir com o CNPJ desta filial** e clique em **Salvar**.

![CNPJ próprio](midia/empresa/nota-fiscal-configurar-6.jpg)

Provedor, ambiente, regime e certificado digital vêm da matriz. No SEFAZ direto, o certificado da matriz vale para a filial de mesma raiz de CNPJ. Com Focus NFe ou Webmania, a filial pode ter token próprio (vazio usa o da matriz).

> **Dica:** em **Reforma tributária (CBS e IBS)** informe o regime, o código IBGE do município e a classificação tributária padrão. Confirme os códigos com o seu contador.
