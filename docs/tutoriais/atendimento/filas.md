---
titulo: Filas e distribuição de atendimentos
resumo: Criar setores, definir SLA, distribuição automática, limite por atendente, transbordo, membros e horário da fila.
categoria: Atendimento
ordem: 90
telas: /queues
perfil: supervisor
video: atendimento/filas
---
## Para que serve

Filas são os setores do atendimento (Vendas, Suporte, Financeiro). Cada conversa entra numa fila e é entregue aos atendentes dela.

## Onde fica

Menu **Atendimento › Filas** (administrador da empresa e supervisores). Cada cartão mostra o SLA e se a fila está ativa.

![Filas](midia/atendimento/filas-1.jpg)

## Criar uma fila

1. Clique em **Nova Fila**.
2. **Nome** e **Descrição**.
3. **Mensagem de Direcionamento:** enviada ao cliente quando ele cai nesta fila. Use `{queue_name}` para incluir o nome da fila.

![Nova fila](midia/atendimento/filas-2.jpg)

4. **Cor:** ajuda a reconhecer a fila na lista de conversas.
5. **SLA (minutos):** tempo para responder antes de virar atraso nos relatórios.
6. **Distribuição:**
   - **Manual (quem aceitar):** a conversa fica em Pendentes até alguém aceitar.
   - **Rodízio:** entrega uma conversa para cada atendente online, na vez.
   - **Menor carga:** entrega para quem tem menos conversas abertas.
7. **Limite por atendente:** o máximo de conversas abertas ao mesmo tempo. Com todos no limite, a conversa espera na fila.
8. **Transbordo (minutos offline):** se o responsável ficar offline esse tempo com o cliente esperando, a conversa passa para outro membro online, com uma nota interna.

![Distribuição e transbordo](midia/atendimento/filas-3.jpg)

9. **Fila Ativa** e **Membros da Fila:** marque quem atende. Na distribuição automática, só membros online recebem.
10. Clique em **Criar**.

## Horário da fila

Clique no **relógio** do cartão. Ligue **Usar horário de atendimento**, preencha início e fim de cada dia e use **Copiar para todos** para repetir. Fora do horário, o cliente direcionado para a fila fica sabendo que o setor está fechado e que a resposta vem quando abrir. Clique em **Salvar Horários**.

![Horário da fila](midia/atendimento/filas-4.jpg)

O **lápis** edita a fila e a **lixeira** apaga.
