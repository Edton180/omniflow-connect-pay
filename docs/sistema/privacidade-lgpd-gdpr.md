# Privacidade: LGPD e GDPR no OmniFlow

OmniFlow · Propriedade de Edton Braz - Todos os direitos reservados.

O OmniFlow guarda dados pessoais de quem conversa com as empresas (nome, telefone, e-mail, mensagens,
arquivos, gravações de atendimento) e de quem usa o painel (atendentes e administradores). Esta página
explica o que o sistema faz para cumprir a **LGPD** (Lei 13.709/2018, Brasil), o **GDPR** (Regulamento
UE 2016/679) e leis parecidas (UK GDPR, CCPA/CPRA da Califórnia, Lei 25.326 da Argentina, Lei 19.628 do
Chile, entre outras), e o que continua sendo responsabilidade de cada empresa.

> O sistema entrega as ferramentas. A adequação completa depende também de documentos e decisões que
> só a empresa pode tomar (veja **O que a empresa precisa fazer**). Este texto não é parecer jurídico.

## Papéis

| Quem | Papel na LGPD | Papel no GDPR |
| --- | --- | --- |
| Empresa cliente (quem atende pelo OmniFlow) | Controladora | Controller |
| Quem opera o OmniFlow (instalação SaaS) | Operadora | Processor |
| Contato que conversa com a empresa | Titular | Data subject |

## Onde fica no sistema

**Menu › Administração › Privacidade (LGPD)**, para o administrador da empresa e o super admin. A tela tem
quatro abas:

1. **Pedidos dos titulares**: acesso, portabilidade, correção, exclusão, descadastro, oposição e revisão
   de decisão automatizada. Cada pedido nasce com prazo (15 dias pela LGPD ou 30 pelo GDPR, escolha na
   configuração) e os atrasados aparecem em vermelho.
2. **Dados de uma pessoa**: procure pelo nome, telefone ou e-mail e
   - **Baixar dados**: gera um JSON com tudo o que a empresa guarda sobre a pessoa (cadastro,
     atendimentos, mensagens, anotações, CRM, agenda, vendas, ligações, consentimentos e pedidos).
     Atende o direito de acesso e de portabilidade (LGPD art. 18, II e V; GDPR art. 15 e 20).
   - **Não enviar / Voltar a enviar**: tira ou devolve a pessoa da divulgação.
   - **Apagar dados**: nome, telefone, e-mail, foto, anotações, arquivos e o texto das mensagens saem;
     o atendimento continua contando nos relatórios como "Titular removido" (LGPD art. 16 e 18, VI;
     GDPR art. 17). Não pode ser desfeito e fica registrado na auditoria.
3. **Consentimento**: o histórico de quem aceitou e de quem recusou, com finalidade, base legal,
   origem, prova (texto recebido, IP, navegador) e versão da política. É gravado só pelo servidor e
   não pode ser alterado nem apagado pela tela.
4. **Configuração**: encarregado de dados (DPO), endereços da política de privacidade e dos termos,
   versão da política, aviso de cookies, aviso no chat do site, palavras de descadastro e resposta
   automática, prazo dos pedidos, anonimização de contatos parados e transferência internacional.

## O que acontece sozinho

- **Descadastro pelo WhatsApp e demais canais**: quando o contato escreve só "SAIR", "PARAR",
  "DESCADASTRAR", "CANCELAR", "STOP" (ou as palavras configuradas), ele sai da divulgação na hora,
  recebe a confirmação e a recusa fica registrada. Funciona até fora do horário de atendimento.
- **Disparos em massa respeitam o descadastro**: quem saiu não entra em campanha nova e é pulado se
  pedir para sair com a campanha em andamento.
- **Aceite no cadastro**: a criação de conta guarda a prova do aceite dos Termos e da Política de
  Privacidade, com IP, navegador e versão.
- **Chat do site**: o widget recebe o aviso de privacidade e o link da política; quem informa nome,
  e-mail ou telefone fica com o consentimento de atendimento registrado.
- **Aviso de cookies** na página inicial, com "Só os essenciais" e "Aceitar todos".
- **Anonimização de contatos parados** (opcional, por empresa): todo dia às 03:50 a rotina
  `privacy:anonymize-inactive` anonimiza quem está sem atendimento há mais dias que o prazo escolhido.
  Atendimentos abertos ou fechados recentemente nunca são tocados.
- **Retenção de mídias e mensagens** continua em **Super Admin › Saúde do sistema** (prazos por
  sistema, plano e empresa).
- **Auditoria**: mudanças na configuração de privacidade, pedidos, exportações, exclusões e
  descadastros aparecem em **Auditoria** com quem fez, quando e de onde.

## Para cada usuário do painel

**Perfil › Meus dados**: qualquer usuário baixa um JSON com a própria conta, perfis de acesso,
empresas, consentimentos e acessos registrados, e pode **pedir a exclusão da conta**, que vira um
pedido para o administrador tratar no prazo.

## O que a empresa precisa fazer

O sistema não decide por você. Antes de dizer que está adequada, a empresa precisa:

1. **Nomear o encarregado de dados (DPO)** e preencher nome e e-mail em Privacidade › Configuração.
   O contato precisa estar público no site (LGPD art. 41; GDPR art. 37 a 39).
2. **Publicar a Política de Privacidade e os Termos de Uso** e colocar os endereços na configuração e
   no Editor da página inicial (rodapé). Há um modelo em `docs/sistema/modelo-politica-privacidade.md`
   para revisar com um advogado.
3. **Definir a base legal de cada uso**: atendimento costuma ser execução de contrato ou legítimo
   interesse; divulgação por WhatsApp exige consentimento ou legítimo interesse bem documentado.
4. **Registrar as operações de tratamento** (LGPD art. 37; GDPR art. 30): o que coleta, para quê, por
   quanto tempo e com quem compartilha (Meta/WhatsApp, provedores de IA, gateways de pagamento, nuvem).
5. **Ter contrato de operador/DPA** com quem hospeda o sistema e com os fornecedores que recebem dados.
6. **Marcar "Os dados saem do país"** quando usar nuvem ou IA no exterior e descrever a garantia
   (cláusulas-padrão, decisão de adequação).
7. **Ter um plano de incidente**: em vazamento, avisar a ANPD e os titulares em prazo razoável
   (LGPD art. 48; GDPR art. 33 e 34: 72 horas para a autoridade).
8. **Escolher prazos de retenção** compatíveis com a finalidade e com obrigações legais (fiscais,
   consumidor) em Saúde do sistema e em Privacidade › Anonimizar contatos parados.

## Referências

- LGPD: <https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm>
- ANPD: <https://www.gov.br/anpd>
- GDPR: <https://eur-lex.europa.eu/eli/reg/2016/679/oj>
