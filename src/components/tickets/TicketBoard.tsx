import { useMemo, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  ArrowRight, Columns3, Eye, List, Loader2, MessageCircle, MoreVertical, Plus, RefreshCw, Trash2, User,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { TicketChannelBadge } from "@/components/tickets/TicketChannelBadge";

export type BoardMode = "lista" | "kanban";

/** Status dos tickets, na ordem das colunas do kanban. */
export const TICKET_STATUSES = [
  { id: "open", label: "Abertos", single: "Aberto", dot: "bg-green-500", badge: "bg-green-500 text-white" },
  { id: "in_progress", label: "Em atendimento", single: "Atendendo", dot: "bg-yellow-500", badge: "bg-yellow-500 text-yellow-950" },
  { id: "pending", label: "Pendentes", single: "Pendente", dot: "bg-orange-500", badge: "bg-orange-500 text-white" },
  { id: "closed", label: "Fechados", single: "Fechado", dot: "bg-gray-500", badge: "bg-gray-500 text-white" },
] as const;

const PAGE = 50;

const statusInfo = (status: string) => TICKET_STATUSES.find((s) => s.id === status);

function StatusBadge({ status }: { status: string }) {
  const info = statusInfo(status);
  return <Badge className={`${info?.badge ?? "bg-muted text-foreground"} text-[11px]`}>{info?.single ?? status}</Badge>;
}

function since(date?: string) {
  if (!date) return "";
  try {
    return formatDistanceToNow(new Date(date), { addSuffix: true, locale: ptBR });
  } catch {
    return "";
  }
}

/** Nome do responsável só quando a relação carregada ainda bate com o ticket (muda em tempo real). */
const assignedName = (t: any) =>
  t.assigned_user && (!t.assigned_to || t.assigned_user.id === t.assigned_to) ? t.assigned_user.full_name : null;

interface TicketBoardProps {
  /** Tickets já filtrados pela busca e pela fila da tela Atendimentos. */
  tickets: any[];
  loading?: boolean;
  mode: BoardMode;
  onModeChange: (mode: BoardMode) => void;
  /** Abre a conversa do ticket no chat de Atendimentos. */
  onOpen: (ticket: any) => void;
  onStatusChange: (ticket: any, status: string) => Promise<void> | void;
  onForward: (ticket: any) => void;
  onDetails: (ticket: any) => void;
  /** Sem onDelete (atendente sem permissão) o menu não mostra Excluir. */
  onDelete?: (ticket: any) => Promise<void> | void;
  onNewTicket: () => void;
  onRefresh: () => void;
  /** Busca e filtro de fila da tela Atendimentos, mostrados na barra do quadro. */
  filters?: React.ReactNode;
}

/**
 * Quadro de tickets dentro de Atendimentos: a mesma lista de conversas em duas visões
 * (lista com filtros por status e kanban com arrastar e soltar).
 */
export function TicketBoard({
  tickets, loading, mode, onModeChange, onOpen, onStatusChange, onForward, onDetails, onDelete, onNewTicket, onRefresh, filters,
}: TicketBoardProps) {
  const [statusTab, setStatusTab] = useState("all");
  const [listLimit, setListLimit] = useState(PAGE);
  const [columnLimit, setColumnLimit] = useState<Record<string, number>>({});
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<any | null>(null);
  const [deleting, setDeleting] = useState(false);

  const byStatus = useMemo(() => {
    const map: Record<string, any[]> = {};
    for (const s of TICKET_STATUSES) map[s.id] = [];
    for (const t of tickets) (map[t.status] ??= []).push(t);
    return map;
  }, [tickets]);

  // "Em atendimento" só aparece quando há tickets nesse status
  const columns = TICKET_STATUSES.filter((s) => s.id !== "in_progress" || byStatus.in_progress.length > 0);

  const listTickets = statusTab === "all" ? tickets : byStatus[statusTab] ?? [];

  const confirmDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await onDelete?.(toDelete);
      setToDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  const actionsMenu = (ticket: any) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 shrink-0"
          title="Ações do ticket"
          onClick={(e) => e.stopPropagation()}
        >
          <MoreVertical className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuItem onClick={() => onOpen(ticket)}>
          <MessageCircle className="h-4 w-4 mr-2" /> Abrir conversa
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onForward(ticket)}>
          <ArrowRight className="h-4 w-4 mr-2" /> Encaminhar
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onDetails(ticket)}>
          <Eye className="h-4 w-4 mr-2" /> Detalhes do ticket
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-xs text-muted-foreground">Mover para</DropdownMenuLabel>
        {TICKET_STATUSES.filter((s) => s.id !== ticket.status).map((s) => (
          <DropdownMenuItem key={s.id} onClick={() => onStatusChange(ticket, s.id)}>
            <span className={`h-2 w-2 rounded-full mr-2 ${s.dot}`} /> {s.single}
          </DropdownMenuItem>
        ))}
        {onDelete && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => setToDelete(ticket)}>
              <Trash2 className="h-4 w-4 mr-2" /> Apagar conversa
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const handleDrop = (e: React.DragEvent, status: string) => {
    e.preventDefault();
    setDragOver(null);
    const id = e.dataTransfer.getData("ticketId");
    const ticket = tickets.find((t) => t.id === id);
    if (ticket && ticket.status !== status) onStatusChange(ticket, status);
  };

  return (
    <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
      {/* Barra do quadro */}
      <div className="border-b bg-card px-3 py-2 flex flex-wrap items-center gap-2 justify-between">
        <div className="flex items-center gap-2">
          <ToggleGroup
            type="single"
            size="sm"
            variant="outline"
            value={mode}
            onValueChange={(v) => v && onModeChange(v as BoardMode)}
          >
            <ToggleGroupItem value="lista" aria-label="Ver em lista" className="gap-1.5 px-2.5">
              <List className="h-4 w-4" /> Lista
            </ToggleGroupItem>
            <ToggleGroupItem value="kanban" aria-label="Ver em kanban" className="gap-1.5 px-2.5">
              <Columns3 className="h-4 w-4" /> Kanban
            </ToggleGroupItem>
          </ToggleGroup>
          <span className="text-xs text-muted-foreground hidden sm:inline">{tickets.length} tickets</span>
        </div>
        {filters && <div className="flex flex-1 min-w-[220px] max-w-xl items-center gap-2 order-last sm:order-none basis-full sm:basis-auto">{filters}</div>}
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={onRefresh} title="Atualizar">
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </Button>
          <Button size="sm" onClick={onNewTicket}>
            <Plus className="h-4 w-4 mr-1" /> Novo ticket
          </Button>
        </div>
      </div>

      {loading && tickets.length === 0 ? (
        <div className="flex-1 flex items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      ) : mode === "kanban" ? (
        <div className="flex-1 overflow-x-auto p-3">
          <div className="flex gap-3 h-full min-w-max">
            {columns.map((col) => {
              const items = byStatus[col.id] ?? [];
              const limit = columnLimit[col.id] ?? PAGE;
              return (
                <div
                  key={col.id}
                  className={`w-[280px] sm:w-[300px] flex flex-col rounded-lg border bg-muted/30 transition-colors ${
                    dragOver === col.id ? "ring-2 ring-primary bg-primary/5" : ""
                  }`}
                  onDragOver={(e) => { e.preventDefault(); setDragOver(col.id); }}
                  onDragLeave={() => setDragOver((c) => (c === col.id ? null : c))}
                  onDrop={(e) => handleDrop(e, col.id)}
                >
                  <div className="p-3 border-b bg-card rounded-t-lg flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className={`h-2.5 w-2.5 rounded-full ${col.dot}`} />
                      <h3 className="font-semibold text-sm">{col.label}</h3>
                    </div>
                    <Badge variant="secondary">{items.length}</Badge>
                  </div>
                  <div className="flex-1 overflow-y-auto p-2 space-y-2">
                    {items.length === 0 ? (
                      <p className="text-center text-xs text-muted-foreground py-8">Nenhum ticket</p>
                    ) : (
                      items.slice(0, limit).map((ticket) => (
                        <div
                          key={ticket.id}
                          draggable
                          onDragStart={(e) => e.dataTransfer.setData("ticketId", ticket.id)}
                          onClick={() => onOpen(ticket)}
                          className="rounded-md border bg-card p-3 cursor-pointer hover:shadow-md hover:border-primary/40 transition-all"
                        >
                          <div className="flex items-start gap-2.5">
                            <Avatar className="h-9 w-9 shrink-0">
                              <AvatarImage src={ticket.contact?.avatar_url} />
                              <AvatarFallback><User className="h-4 w-4" /></AvatarFallback>
                            </Avatar>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-start justify-between gap-1">
                                <span className="font-medium text-sm truncate">{ticket.contact?.name || "Sem nome"}</span>
                                {actionsMenu(ticket)}
                              </div>
                              <p className="text-xs text-muted-foreground line-clamp-2">
                                {ticket.last_message || "Sem mensagens"}
                              </p>
                              <div className="flex flex-wrap items-center gap-1.5 mt-2">
                                {(ticket.channel || ticket.source_channel) && (
                                  <TicketChannelBadge
                                    channel={ticket.source_channel?.type || ticket.channel}
                                    name={ticket.source_channel?.name}
                                    size="sm"
                                  />
                                )}
                                {ticket.queue && (
                                  <Badge
                                    variant="outline"
                                    className="text-[11px]"
                                    style={{ borderColor: ticket.queue.color, color: ticket.queue.color }}
                                  >
                                    {ticket.queue.name}
                                  </Badge>
                                )}
                              </div>
                              <div className="flex items-center justify-between gap-2 mt-2 text-[11px] text-muted-foreground">
                                <span className="truncate">{assignedName(ticket) ?? "Sem responsável"}</span>
                                <span className="whitespace-nowrap">{since(ticket.updated_at || ticket.created_at)}</span>
                              </div>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                    {items.length > limit && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="w-full text-xs"
                        onClick={() => setColumnLimit((c) => ({ ...c, [col.id]: limit + PAGE }))}
                      >
                        Mostrar mais ({items.length - limit})
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto">
          <div className="p-3 border-b">
            <Tabs value={statusTab} onValueChange={(v) => { setStatusTab(v); setListLimit(PAGE); }}>
              <TabsList className="h-auto flex-wrap justify-start">
                <TabsTrigger value="all" className="text-xs gap-1.5">
                  Todos <Badge variant="secondary" className="text-[10px] px-1.5 py-0">{tickets.length}</Badge>
                </TabsTrigger>
                {columns.map((s) => (
                  <TabsTrigger key={s.id} value={s.id} className="text-xs gap-1.5">
                    {s.label}
                    <Badge variant="secondary" className="text-[10px] px-1.5 py-0">{byStatus[s.id]?.length ?? 0}</Badge>
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          </div>
          {listTickets.length === 0 ? (
            <p className="text-center text-sm text-muted-foreground py-16">Nenhum ticket encontrado</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Contato</TableHead>
                  <TableHead className="hidden lg:table-cell">Última mensagem</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="hidden md:table-cell">Canal</TableHead>
                  <TableHead className="hidden md:table-cell">Fila</TableHead>
                  <TableHead className="hidden xl:table-cell">Responsável</TableHead>
                  <TableHead className="hidden sm:table-cell">Atualizado</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {listTickets.slice(0, listLimit).map((ticket) => (
                  <TableRow key={ticket.id} className="cursor-pointer" onClick={() => onOpen(ticket)}>
                    <TableCell>
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar className="h-8 w-8 shrink-0">
                          <AvatarImage src={ticket.contact?.avatar_url} />
                          <AvatarFallback><User className="h-4 w-4" /></AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <p className="font-medium text-sm truncate max-w-[160px] sm:max-w-[220px]">
                            {ticket.contact?.name || "Sem nome"}
                          </p>
                          <p className="text-xs text-muted-foreground truncate">
                            #{String(ticket.id).slice(0, 8)}
                            {ticket.contact?.phone ? ` · ${ticket.contact.phone}` : ""}
                          </p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="hidden lg:table-cell">
                      <p className="text-xs text-muted-foreground truncate max-w-[280px]">{ticket.last_message || "Sem mensagens"}</p>
                    </TableCell>
                    <TableCell><StatusBadge status={ticket.status} /></TableCell>
                    <TableCell className="hidden md:table-cell">
                      {(ticket.channel || ticket.source_channel) && (
                        <TicketChannelBadge
                          channel={ticket.source_channel?.type || ticket.channel}
                          name={ticket.source_channel?.name}
                          size="sm"
                        />
                      )}
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      {ticket.queue ? (
                        <Badge
                          variant="outline"
                          className="text-[11px]"
                          style={{ borderColor: ticket.queue.color, color: ticket.queue.color }}
                        >
                          {ticket.queue.name}
                        </Badge>
                      ) : (
                        <span className="text-xs text-muted-foreground">-</span>
                      )}
                    </TableCell>
                    <TableCell className="hidden xl:table-cell text-xs text-muted-foreground">
                      {assignedName(ticket) ?? "-"}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell text-xs text-muted-foreground whitespace-nowrap">
                      {since(ticket.updated_at || ticket.created_at)}
                    </TableCell>
                    <TableCell onClick={(e) => e.stopPropagation()}>{actionsMenu(ticket)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          {listTickets.length > listLimit && (
            <div className="p-3 text-center">
              <Button variant="outline" size="sm" onClick={() => setListLimit((l) => l + PAGE)}>
                Mostrar mais ({listTickets.length - listLimit})
              </Button>
            </div>
          )}
        </div>
      )}

      <AlertDialog open={!!toDelete} onOpenChange={(o) => !o && !deleting && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Apagar esta conversa?</AlertDialogTitle>
            <AlertDialogDescription>
              Todas as mensagens e os arquivos da conversa com {toDelete?.contact?.name || "este contato"} serão apagados do OmniFlow para liberar espaço. O contato continua cadastrado.
              Essa ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); confirmDelete(); }}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting && <Loader2 className="h-4 w-4 mr-2 animate-spin" />} Apagar conversa
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
