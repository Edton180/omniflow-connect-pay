# WhatsApp Flows (formulários no WhatsApp oficial)

Menu **Ferramentas › WhatsApp Flows** (administradores da empresa e super admin).

Um WhatsApp Flow é um formulário que abre dentro do próprio WhatsApp: o cliente toca no botão da mensagem,
preenche as telas e envia. Serve para agendamento, cadastro, orçamento, pesquisa de satisfação, pedido,
reclamação e qualquer coleta de dados. Existe só no **WhatsApp oficial (API da Meta)**; Evolution Go,
API WhatsApp BOB e os outros canais não têm Flows.

## Criar um Flow

1. Escolha o número do WhatsApp oficial no alto da tela e clique em **Novo Flow**.
2. Dê um nome, escolha as categorias (agendamento, cadastro, pesquisa...) e escreva o texto do botão
   e a mensagem que acompanha o botão na conversa.
3. Monte as telas. Cada tela tem um título, um botão (Continuar ou Enviar na última) e os campos:

| Campo | Para quê |
|---|---|
| Título / Subtítulo / Texto | Explicações na tela |
| Texto curto | Nome, CPF, endereço. Pode ser texto, número, e-mail ou telefone |
| Parágrafo | Observações longas |
| Lista | Escolha uma opção numa lista suspensa |
| Escolha única | Uma opção entre botões redondos |
| Várias escolhas | Marque quantas quiser |
| Data | Calendário |
| Aceite | Caixa "Li e aceito" (termos, LGPD) |

   A prévia ao lado mostra como fica no celular. Limites: 10 telas e 50 campos.
4. Clique em **Salvar na Meta**. O sistema gera o Flow JSON (versão 6.3), envia para a Meta como rascunho
   e mostra os avisos de validação, se houver.
5. Um rascunho já pode ser enviado para teste. Para usar com os clientes, clique em **Publicar**.

Depois de publicado, a Meta não deixa mais editar o Flow. Para mudar, use **Duplicar**, edite a cópia,
publique e desative (**Desativar**) a versão antiga. Só rascunhos podem ser apagados.

**Importar da Meta** traz os Flows criados direto no Gerenciador do WhatsApp; eles podem ser enviados
normalmente (as respostas chegam com os nomes de campo que o Flow usa).

## Enviar um Flow

- **No atendimento:** botão **Flow**, ao lado de **Template**, nas conversas do WhatsApp oficial. Escolha o
  Flow, ajuste a mensagem e envie.
- **No chatbot (menu do canal):** ação **Enviar WhatsApp Flow (formulário)**, com o Flow e uma mensagem
  opcional (aceita `{name}`, `{first_name}`, `{email}`, `{phone}`).

A Meta só aceita Flow como mensagem interativa com a **janela de 24 horas aberta**, ou seja, até 24 h depois
da última mensagem do cliente.

## Disparos e contatos fora da janela de 24 h

Para alcançar quem não escreveu nas últimas 24 horas (e para campanhas em massa), o Flow vai dentro de um
**modelo de mensagem com botão de Flow**, aprovado pela Meta:

1. Publique o Flow.
2. Na lista de Flows, clique no ícone de megafone (**Criar modelo para disparos**). Escolha o nome, a
   categoria (Marketing ou Utilidade), o texto e o texto do botão. O modelo vai para aprovação da Meta.
   Também dá para criar em **Templates WhatsApp › Novo template › Botões › Flow**.
3. Depois de aprovado, use o modelo em **Disparos** (aparece com a etiqueta "abre Flow") ou no botão
   **Template** do atendimento.

O sistema completa o botão sozinho no envio, com o código que liga a resposta ao Flow certo, então as respostas
de um disparo também caem na tabela e no CSV do Flow. O modelo é cobrado pela Meta conforme a categoria
(veja [custos-whatsapp-oficial.md](custos-whatsapp-oficial.md)).

## Respostas

Quando o cliente envia o formulário, a resposta aparece na conversa como texto legível e fica guardada no
Flow. Na lista, o número de **Respostas** abre a tabela com data, contato e cada campo; **Baixar CSV** exporta
tudo (separado por `;`, abre direto no Excel).

## Detalhes técnicos

- Função `waba-flows` (`POST /api/functions/waba-flows`): `channels`, `list`, `get`, `preview`, `save`, `sync`,
  `publish`, `deprecate`, `delete`, `duplicate`, `import`, `responses`, `export`, `send`, `template`.
- Tabelas `waba_flows` e `waba_flow_responses`.
- Graph API v27.0: `POST /{waba}/flows`, `POST /{flow}/assets`, `POST /{flow}/publish`,
  `POST /{flow}/deprecate`, `DELETE /{flow}`, `GET /{flow}`.
- O `flow_token` de cada envio identifica o Flow (`of_{id}_{aleatório}`), por isso a resposta é ligada ao Flow
  certo mesmo que o cliente tenha vários formulários abertos.
- São Flows estáticos (sem endpoint de dados). Flows com endpoint criptografado podem ser importados e
  enviados, mas o endpoint fica por sua conta.
