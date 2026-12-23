---
titulo: WhatsApp Flows
resumo: Monte formulários que o cliente preenche dentro do WhatsApp (agendamento, cadastro, pesquisa, orçamento) e receba as respostas na conversa.
categoria: Integrações
ordem: 4
telas: /whatsapp-flows
perfil: admin
video: integracoes/whatsapp-flows
---

**WhatsApp Flows** são formulários que abrem dentro do WhatsApp oficial. O cliente preenche sem sair da conversa: escolhe um horário, faz um cadastro, responde uma pesquisa ou pede um orçamento. As respostas chegam na conversa e ficam guardadas.

![WhatsApp Flows](midia/integracoes/whatsapp-flows-1.jpg)

## Como funciona

- Cada Flow pertence a um número do WhatsApp oficial.
- Um Flow em **Rascunho** pode ser editado e enviado para teste. Para os clientes, **publique**.
- Um Flow publicado não pode ser editado: use **Duplicar** e publique a cópia.
- O envio acontece no atendimento (botão Flow) ou no robô (ação "Enviar WhatsApp Flow"), dentro da janela de 24 horas.

## Criar um Flow

1. Clique em **Novo Flow**. (**Importar da Meta** traz os Flows criados lá.)
2. Preencha o **Nome do Flow**, o **Texto do botão na conversa** e a **Mensagem que acompanha o botão**.
3. Marque as **Categorias** (agendamento, captação de clientes, cadastro, fale conosco, pesquisa e outras).
4. Monte as telas. Cada tela tem título e texto do botão. Adicione os campos: **Título**, **Texto**, **Resposta curta**, **Parágrafo**, **Lista**, **Escolha única**, **Várias escolhas**, **Data** e **Aceite**. Marque os obrigatórios.
5. A prévia ao lado mostra como fica no celular.
6. Clique em **Salvar na Meta**. O Flow vai como rascunho, e os avisos de validação da Meta aparecem na tela.

![Montar as telas](midia/integracoes/whatsapp-flows-2.jpg)

## Ações da lista

Em cada Flow: **Editar**, **Atualizar com a Meta**, **Publicar**, **Duplicar**, **Baixar respostas (CSV)**, **Apagar** e **Desativar**. O número em Respostas abre o que os clientes enviaram.

![Ações do Flow](midia/integracoes/whatsapp-flows-3.jpg)

Para disparos e para quem está fora da janela de 24 horas, use o ícone de megafone de um Flow publicado: ele cria um [modelo](#integracoes/modelos-do-whatsapp) com o botão do Flow. Depois que a Meta aprovar, escolha esse modelo no disparo.
