# OmniFlow · Proposta comercial

![Capa da proposta](capa.png)

**Atendimento, vendas e PDV num só lugar.** WhatsApp, Instagram, Telegram, Facebook, e-mail e o chat do site
numa única caixa de entrada, com IA, CRM, PDV com nota fiscal e cobrança automática.

> Versão para enviar ao cliente: **[proposta-comercial.pdf](proposta-comercial.pdf)** (14 slides). A versão
> editável é o [proposta-comercial.html](proposta-comercial.html); depois de mudar, gere o PDF de novo com
> `node docs/ferramentas/gerar-proposta.cjs`. As capturas são do banco de demonstração (dados fictícios).

## Por que o OmniFlow

Mensagens espalhadas em vários celulares, vendas anotadas em papel e cobrança feita na mão fazem a empresa
perder cliente e dinheiro. O OmniFlow junta tudo numa tela, com histórico, responsáveis e números.

| 8 canais de atendimento | 8 provedores de IA | 27 idiomas | 10 meios de pagamento |
|---|---|---|---|

- **Ninguém fica sem resposta:** todas as conversas entram numa caixa só, são distribuídas por fila e cada uma
  tem um responsável. A IA responde fora do horário.
- **Atendimento que vira venda:** do chat para o CRM, do CRM para o PDV, com o mesmo cliente e o mesmo histórico.
- **Gestão com números:** tempo de resposta, satisfação do cliente, ranking da equipe, faturamento e caixa do dia.

## Atendimento omnicanal

WhatsApp (Evolution Go, API WhatsApp BOB, API oficial da Meta, Z-API, Twilio), Instagram, Facebook, Telegram,
e-mail e chat do site. Filas por setor, distribuição automática, transferência, notas internas, respostas
rápidas, etiquetas, quadro Kanban e chamadas de voz e vídeo do WhatsApp pelo navegador.
Áudio transcrito pela IA, tempo para cancelar o envio, "Enviar e encerrar" e encerramento em massa com
código por e-mail.

| Conversa com a ficha do cliente | Quadro Kanban |
|---|---|
| ![Conversa](../screenshots/06-conversa.png) | ![Kanban](../screenshots/07-kanban.png) |

## Marketing no WhatsApp

Disparos em massa enviados pelo servidor (com pausa, retomada e histórico), sequências de mensagens em
etapas (param quando o cliente responde), mensagens agendadas pela conversa ou pelo CRM (texto ou fluxo do
robô), modelos aprovados da Meta, WhatsApp Flows e controle dos custos do WhatsApp oficial.

![Disparo em massa](../screenshots/barra-lateral/disparo-em-massa.png)

## Inteligência artificial

Agentes de IA que respondem pela base de conhecimento da empresa e passam a conversa para a equipe quando
preciso. OpenAI, Gemini, Claude, Grok, DeepSeek, Mistral, Cohere e Groq, com reserva automática.

![Agentes de IA](../screenshots/barra-lateral/agentes-de-ia.png)

## Vendas e CRM

| CRM | Funil de vendas |
|---|---|
| ![CRM](../screenshots/barra-lateral/crm-kanban.png) | ![Funil](../screenshots/08-funil-de-vendas.png) |

Vários painéis (vendas e gestão) em quadro, lista ou calendário; ganho e perda com motivo, perda automática
por inatividade e lixeira de 30 dias; prazo com alerta de atraso, campos personalizados e relatório de vendas.
Automações por etapa (mensagem, sequência, tarefa, etiqueta) com follow-up automático. Carteira de clientes
única ou por equipe, com prazo e carteirização automática, e junção de contatos duplicados.

Catálogo com estoque por loja, lotes e validade, entrada por XML da nota com conferência por bipagem, pedidos de compra,
etiquetas, separação de pedidos, ordem de produção com ficha técnica e formação de preço, e importação por planilha.

## PDV e nota fiscal

Caixa com sangria, suprimento e fechamento por forma de pagamento; pagamento dividido, troca e devolução;
maquininha integrada com conciliação das taxas; NFC-e, NF-e e NFS-e com contingência e cálculo da reforma
tributária (CBS e IBS); Pix com QR Code no caixa, câmera do celular como leitor (Chrome e Edge), pré-venda do vendedor e
desconto acima do limite aprovado pelo gerente pelo WhatsApp. Orçamentos com versões, PDF e envio no WhatsApp,
faturados em partes; tabelas de preço por cliente e comissão por produto; consignado com acerto no caixa (só o vendido é
cobrado); ordens de serviço com aviso automático ao cliente nas situações escolhidas.

**Nota direto na SEFAZ, sem intermediário:** o sistema monta, assina com o certificado A1 da própria empresa e
envia a NFC-e e a NF-e aos web services oficiais e gratuitos da SEFAZ do estado, e a NFS-e ao emissor nacional do governo, com DANFE e DANFCE gerados
pelo sistema, cancelamento, carta de correção, inutilização e contingência offline da NFC-e. Também emite notas avulsas
(devolução ao fornecedor, remessa, retorno, transferência e perda), cada loja pode emitir com o próprio CNPJ, e o contador
baixa o pacote do mês (XML e planilhas) por um link só de leitura.

| Certificado A1 e SEFAZ direto | DANFCE gerado pelo sistema |
|---|---|
| ![SEFAZ direto](../screenshots/empresa/sefaz-direto.png) | ![DANFCE](../screenshots/empresa/danfce-sefaz-direto.png) |

| Tela de venda | Finalizar venda |
|---|---|
| ![Tela de venda](../screenshots/barra-lateral/pdv-tela-de-venda.png) | ![Finalizar](../screenshots/barra-lateral/pdv-finalizar-venda.png) |

## Gestão

| Painel | Financeiro |
|---|---|
| ![Painel](../screenshots/barra-lateral/dashboard.png) | ![Financeiro](../screenshots/abas/financeiro--caixa-e-bancos.png) |

**Financeiro completo:** contas a pagar e a receber, contas fixas mensais, categorias de receita e despesa, aviso de
vencimento no WhatsApp do dono, caixa e bancos com extrato e transferências, fechamento do caixa do PDV lançado na conta,
taxa da maquininha por bandeira e parcelas, multa e juros no atraso, ficha financeira do cliente, conciliação do extrato
do banco (OFX), DRE gerencial, fluxo de caixa projetado, resumo do negócio e assistente do dono no WhatsApp (#resumo, #saldo). Análises por canal,
fila e atendente, CSAT e relatórios em PDF, CSV e Excel.

## Ligações, satisfação e anúncios

| Relatório de anúncios | Pesquisa de satisfação |
|---|---|
| ![Anúncios](../screenshots/anuncios/anuncios.png) | ![CSAT](../screenshots/avaliacoes/csat-relatorio.png) |

Ligações pelo WhatsApp (API oficial e API WhatsApp BOB) com gravação, transcrição e menu de voz que atende enquanto a
equipe não pega. Pesquisa de satisfação em carinhas, emojis, estrelas ou nota de 0 a 10, por canal e equipe.
Origem do anúncio (Meta Ads e Google Ads) em cada conversa e card do CRM, com investimento, custo por card e retorno.
Relatórios de desempenho (medianas, capacidade, qualidade por equipe) e de custos do WhatsApp oficial.

## Integrações

| Ação na conversa abrindo o ERP | Gerador de link do WhatsApp |
|---|---|
| ![Ações](../screenshots/integracoes/conversa-acao-painel.png) | ![Gerador](../screenshots/extras/gerador.png) |

API com tokens limitados por IP e login integrado, webhooks de cards, notas, etiquetas e modelos com filtro por canal e
fila, botões e menus que abrem o sistema da empresa com token assinado, revenda que cria clientes pela API, troca de
empresa para quem trabalha em várias, botão Sugerir melhoria, página pública de status e gerador grátis de link do
WhatsApp para o site.

## Segurança do Trabalho (módulo opcional)

Para clínicas e consultorias de saúde e segurança do trabalho: empresas atendidas (CNPJ, CPF, CAEPF ou CNO
conferidos, CNAE, grau de risco, grupo econômico e terceirizadas), unidades, setores, cargos com CBO, GHE,
funcionários com histórico de lotação e importação de planilha ou do XML do eSocial (S-2200/S-2300),
dimensionamento do SESMT (NR-4) e da CIPA (NR-5), profissionais responsáveis, matriz de risco configurável,
inventário de riscos por setor, GHE ou cargo (avaliação qualitativa ou quantitativa), plano de ação ligado às Tarefas
documentos PGR, PGRTR e PAE com logo, versões, renovação e PDF, laudos (LTCAT, insalubridade e periculosidade, AEP, AET, PPR e PCA) com revisão antes da emissão, código de autenticidade e laudos externos anexados, painel de documentos a vencer, máquinas da NR-12 com não conformidades, e medicina do trabalho com catálogo de exames, PCMSO por cargo e GHE, vencimentos, agenda de exames com lembrete no WhatsApp, ASO em PDF, afastamentos com aviso do INSS, acidentes com CAT e prazo nas Tarefas, PPP, simulador do FAP e relatório por CNAE e CID, e EPI com CA atualizado pela base do Ministério do Trabalho, entrega com assinatura na tela e selfie, baixa no Estoque, troca periódica, ficha de EPI e manutenção de EPC, e treinamentos das NRs por cargo, com turmas, lista de presença assinada, certificado com QR Code de conferência e cobrança, CIPA com eleição online e voto secreto pelo WhatsApp, apuração, atas e SIPAT, brigada de incêndio, ordens de serviço da NR-1 com ciência assinada, inspeções com checklist e fotos pelo celular mesmo sem internet, investigação de acidentes, quadro da NR-4, canal de denúncias anônimo com protocolo avaliação de riscos psicossociais da NR-1 com pesquisa anônima, resultado por setor e plano de ação no PGR, e eSocial de SST (CAT, ASO, exame toxicológico e condições ambientais) gerado do que já está no sistema, com envio direto pelo certificado digital, recibo, retificação, link de leitura para o contador e assinatura digital de laudos.
Contratado à parte, em qualquer plano.

| Painel | Funcionários |
|---|---|
| ![Painel SST](../screenshots/barra-lateral/painel-sst.png) | ![Funcionários](../screenshots/barra-lateral/funcionarios.png) |

## Para quem revende

Várias empresas no mesmo servidor, marca branca (nome, logo, cores, login, e-mails e domínio), planos e
módulos por empresa, teste grátis e cobrança automática por Pix, boleto ou cartão. O sistema já vem com empresas de
demonstração completas (conversas, CRM, vendas, financeiro, Segurança do Trabalho), com equipe fictícia (donos,
atendentes, médicos e técnicos de segurança com login) e funcionários, para testar e apresentar; um clique em
Configurações apaga todas. O dono do sistema entra na conta de qualquer usuário ou empresa com um clique
para dar suporte e conferir tudo, e volta à própria conta sem senha.

![Marca branca](../screenshots/barra-lateral/marca-branca.png)

## Segurança e mobilidade

LGPD e GDPR (pedidos dos titulares, consentimento, anonimização), perfis de acesso, auditoria, chaves
criptografadas, HTTPS automático e backup diário. Funciona no celular, tablet e computador, com tema escuro.

<img src="../screenshots/13-celular.png" alt="Celular" width="260"> <img src="../screenshots/12-tema-escuro.png" alt="Tema escuro" width="520">

## Planos

| | Start | Profissional | Empresarial | Completo + SST |
|---|---|---|---|---|
| **Mensal** | R$ 147 | R$ 297 | R$ 547 | R$ 897 |
| **Anual (20% de desconto)** | R$ 1.410 | R$ 2.850 | R$ 5.250 | R$ 8.610 |
| Usuários | até 3 | até 8 | até 20 | até 40 |
| Conexões | 1 | 2 | 4 | 6 |
| Atendimentos por mês | 3.000 | 15.000 | ilimitados | ilimitados |
| Atendimentos, contatos, filas, CRM, agenda, chat interno, avaliações, chat do site | ✓ | ✓ | ✓ | ✓ |
| Chatbot, disparos, funil de vendas, produtos, ordens de serviço, relatórios | | ✓ | ✓ | ✓ |
| Integrações (N8N e webhooks) | | | ✓ | ✓ |
| Segurança do Trabalho com IA | | | | ✓ |

Os planos já vêm cadastrados em **Pagamentos › Planos**, onde o administrador edita, desativa ou exclui cada um.
Sob consulta: plano Personalizado (mais usuários, conexões ou algo específico) e plano Revendedor parceiro (revenda com marca branca, seus clientes e seus preços). O WhatsApp oficial segue a tabela da Meta e as chaves
de IA são da própria empresa. Implantação e treinamento à parte.

## Como começamos

1. **Conversa:** entendemos os canais, a equipe e o que a empresa vende.
2. **Implantação:** criamos a empresa, conectamos os canais, as filas e os usuários.
3. **Treinamento:** equipe treinada com o [manual ilustrado](../manual/README.md).
4. **Acompanhamento:** suporte pela central do sistema e atualizações sem parar o atendimento.
