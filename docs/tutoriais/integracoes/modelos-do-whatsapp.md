---
titulo: Modelos do WhatsApp oficial
resumo: Crie modelos (templates) para mandar à aprovação da Meta, acompanhe a situação e use os aprovados nos disparos.
categoria: Integrações
ordem: 2
telas: /whatsapp-templates
perfil: admin
video: integracoes/modelos-do-whatsapp
---

No WhatsApp oficial (API da Meta), a empresa só pode iniciar uma conversa ou responder depois de 24 horas com um **modelo** aprovado pela Meta. Os modelos servem para avisos de pedido, lembretes, campanhas e códigos de acesso.

![Modelos do WhatsApp](midia/integracoes/modelos-do-whatsapp-1.jpg)

## Ver os modelos

1. Em **Selecione o Canal**, escolha o número do WhatsApp oficial.
2. Cada modelo mostra a situação (**Aprovado**, **Pendente** ou **Rejeitado**, com o motivo), a categoria e o idioma.
3. **Sincronizar com Meta** traz os modelos criados direto na Meta e atualiza as situações.

![Lista de modelos](midia/integracoes/modelos-do-whatsapp-2.jpg)

Em cada modelo: copiar, ver, usar no disparo e apagar.

## Criar um modelo

1. Clique em **Criar Template**.
2. Na aba **Básico**, preencha o **Nome do Template** (letras minúsculas e sublinhado, sem espaço), a **Categoria** (Utilidade, Marketing ou Autenticação) e o **Idioma**.
3. Escreva o **Corpo da Mensagem**. Use `{{1}}`, `{{2}}` para as partes que mudam a cada envio, como o nome e o número do pedido. O **Rodapé** é opcional.
4. Na aba **Header**, adicione um título, uma imagem, um vídeo ou um documento. Na aba **Botões**, adicione respostas rápidas, link ou telefone.
5. A aba **Preview** mostra como o cliente vai ver.
6. Clique em **Criar e Enviar para Aprovação**. A Meta costuma responder em minutos.

![Prévia do modelo](midia/integracoes/modelos-do-whatsapp-3.jpg)

**Usar em Disparo** leva para o [Disparo em massa](#ferramentas/disparo-em-massa) com o modelo escolhido. Os custos de cada categoria estão em [Custos do WhatsApp oficial](#integracoes/custos-do-whatsapp).
