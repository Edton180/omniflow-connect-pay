import { useState, useEffect } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { db } from "@/lib/db";
import { useWabaFlows } from "@/components/flows/FlowSender";
import { Plus, Trash2, MessageSquare, GitBranch, Bot, Webhook, FileText } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type ActionType =
  | "send_message" | "send_file" | "forward_to_agent" | "forward_to_queue" | "forward_to_bot"
  | "send_evaluation" | "assistant_gpt" | "assistant_gemini" | "assistant_grok" | "submenu"
  | "end_conversation" | "collect_field" | "add_tag" | "create_task" | "call_webhook" | "send_flow";

export const MENU_ACTION_LABELS: Record<ActionType, string> = {
  send_message: "Enviar mensagem",
  send_file: "Enviar arquivo",
  forward_to_agent: "Encaminhar para atendente",
  forward_to_queue: "Encaminhar para fila",
  forward_to_bot: "Encaminhar para o chatbot",
  send_evaluation: "Enviar avaliação",
  assistant_gpt: "Assistente GPT",
  assistant_gemini: "Assistente Gemini",
  assistant_grok: "Assistente Grok",
  submenu: "Abrir submenu",
  end_conversation: "Encerrar conversa",
  collect_field: "Perguntar e salvar dado",
  add_tag: "Adicionar etiqueta ao contato",
  create_task: "Criar tarefa de retorno",
  call_webhook: "Chamar webhook / integração",
  send_flow: "Enviar WhatsApp Flow (formulário)",
};

const CONTACT_FIELDS = [
  { value: "name", label: "Nome" },
  { value: "email", label: "E-mail" },
  { value: "phone", label: "Telefone" },
];

interface Menu {
  id: string;
  name: string;
  description: string;
  level: number;
  greeting_message: string;
  timeout_message: string;
  offline_message: string;
  timeout_seconds: number;
  is_active: boolean;
}

interface MenuItem {
  id: string;
  option_key: string;
  option_label: string;
  action_type: ActionType;
  target_id: string | null;
  target_data: any;
  position: number;
  is_active: boolean;
  media_url?: string;
  media_type?: string;
  evaluation_message?: string;
  evaluation_options?: string;
  assistant_prompt?: string;
}

export function MenuBuilder({ channelId }: { channelId: string }) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [menus, setMenus] = useState<Menu[]>([]);
  const [selectedMenu, setSelectedMenu] = useState<Menu | null>(null);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [queues, setQueues] = useState<any[]>([]);
  const [agents, setAgents] = useState<{ id: string; full_name: string | null }[]>([]);
  const [channelTenantId, setChannelTenantId] = useState<string | null>(null);
  const [aiAgents, setAiAgents] = useState<{ id: string; name: string; is_active: boolean }[]>([]);
  useEffect(() => {
    if (!channelTenantId) return;
    db.functions.invoke("ai-agents", { body: { action: "list", tenant_id: channelTenantId } }).then(({ data }) => setAiAgents(data?.agents ?? []));
  }, [channelTenantId]);
  const flows = useWabaFlows(channelTenantId, channelId, menuItems.some((it) => it.action_type === "send_flow"));
  const [deleteDialog, setDeleteDialog] = useState<{ open: boolean; type: string; id: string }>({
    open: false,
    type: "",
    id: "",
  });

  useEffect(() => {
    loadChannelTenant();
    loadMenus();
  }, [channelId]);

  useEffect(() => {
    if (channelTenantId) {
      loadQueues(channelTenantId);
      loadAgents(channelTenantId);
    }
  }, [channelTenantId]);

  useEffect(() => {
    if (selectedMenu) {
      loadMenuItems(selectedMenu.id);
    }
  }, [selectedMenu]);

  const getDefaultTargetData = (actionType: MenuItem["action_type"]) => {
    if (actionType === "send_message") return { message: "Mensagem padrão" };
    if (actionType === "send_file") return { media_url: "", media_type: "document", message: "" };
    if (actionType === "forward_to_agent") return { message: "" };
    if (actionType === "collect_field") return { field: "email", label: "seu e-mail", validate: "email", message: "", next_message: "", next_menu_id: null };
    if (actionType === "add_tag") return { tags: "", message: "" };
    if (actionType === "create_task") return { title: "Retornar contato de {name}", due_hours: 24, priority: "medium", message: "" };
    if (actionType === "call_webhook") return { url: "", token: "", message: "" };
    if (actionType === "send_flow") return { flow_id: "", message: "" };
    if (["forward_to_bot", "assistant_gpt", "assistant_gemini", "assistant_grok"].includes(actionType)) return { agent_id: null, message: "" };
    return {};
  };

  const loadChannelTenant = async () => {
    try {
      const { data, error } = await db
        .from("channels")
        .select("tenant_id")
        .eq("id", channelId)
        .maybeSingle();

      if (error) throw error;
      setChannelTenantId(data?.tenant_id || null);
    } catch (error: any) {
      toast({
        title: "Erro ao identificar empresa do canal",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  const loadQueues = async (tenantId: string) => {
    try {
      const { data, error } = await db
        .from("queues")
        .select("id, name, color")
        .eq("tenant_id", tenantId)
        .eq("is_active", true);

      if (error) throw error;
      setQueues(data || []);
    } catch (error: any) {
      console.error("Error loading queues:", error);
    }
  };

  const loadAgents = async (tenantId: string) => {
    try {
      const { data, error } = await db
        .from("profiles")
        .select("id, full_name")
        .eq("tenant_id", tenantId)
        .order("full_name");
      if (error) throw error;
      setAgents(data || []);
    } catch (error: any) {
      console.error("Error loading agents:", error);
    }
  };

  /** Atualiza só na tela (enquanto digita); salva ao sair do campo. */
  const patchLocal = (itemId: string, updates: Partial<MenuItem>) =>
    setMenuItems((items) => items.map((it) => (it.id === itemId ? { ...it, ...updates } : it)));

  const patchData = (item: MenuItem, key: string, value: unknown) =>
    patchLocal(item.id, { target_data: { ...(item.target_data || {}), [key]: value } });

  const saveData = (itemId: string) => {
    const current = menuItems.find((it) => it.id === itemId);
    if (current) updateMenuItem(itemId, { target_data: current.target_data || {} });
  };

  const loadMenus = async () => {
    try {
      const { data, error } = await db
        .from("channel_menus")
        .select("*")
        .eq("channel_id", channelId)
        .order("position");

      if (error) throw error;
      setMenus(data || []);
      if (data && data.length > 0 && !selectedMenu) {
        setSelectedMenu(data[0]);
      }
    } catch (error: any) {
      toast({
        title: "Erro ao carregar menus",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  const loadMenuItems = async (menuId: string) => {
    try {
      const { data, error } = await db
        .from("menu_items")
        .select("*")
        .eq("menu_id", menuId)
        .order("position");

      if (error) throw error;
      setMenuItems((data || []) as MenuItem[]);
    } catch (error: any) {
      toast({
        title: "Erro ao carregar itens",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  const createMenu = async () => {
    setLoading(true);
    try {
      const { data, error } = await db
        .from("channel_menus")
        .insert({
          channel_id: channelId,
          name: "Novo Menu",
          description: "",
          level: 1,
          greeting_message: "Olá! Como posso ajudar?",
          timeout_message: "Tempo esgotado. Por favor, tente novamente.",
          offline_message: "Desculpe, estamos fora do horário de atendimento.",
          timeout_seconds: 60,
          is_active: true,
          position: menus.length,
        })
        .select()
        .single();

      if (error) throw error;
      toast({ title: "Menu criado com sucesso!" });
      loadMenus();
      setSelectedMenu(data);
    } catch (error: any) {
      toast({
        title: "Erro ao criar menu",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const updateMenu = async (menu: Partial<Menu>) => {
    if (!selectedMenu) return;

    try {
      const { error } = await db
        .from("channel_menus")
        .update(menu)
        .eq("id", selectedMenu.id);

      if (error) throw error;
      toast({ title: "Menu atualizado!" });
      loadMenus();
    } catch (error: any) {
      toast({
        title: "Erro ao atualizar menu",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  const deleteMenu = async (menuId: string) => {
    try {
      const { error } = await db.from("channel_menus").delete().eq("id", menuId);

      if (error) throw error;
      toast({ title: "Menu excluído!" });
      setSelectedMenu(null);
      loadMenus();
    } catch (error: any) {
      toast({
        title: "Erro ao excluir menu",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  const addMenuItem = async () => {
    if (!selectedMenu) return;

    setLoading(true);
    try {
      const { data, error } = await db
        .from("menu_items")
        .insert({
          menu_id: selectedMenu.id,
          option_key: String(menuItems.length + 1),
          option_label: "Nova Opção",
          action_type: "send_message",
          position: menuItems.length,
          is_active: true,
          target_data: getDefaultTargetData("send_message"),
        })
        .select()
        .single();

      if (error) throw error;
      toast({ title: "Item adicionado!" });
      loadMenuItems(selectedMenu.id);
    } catch (error: any) {
      toast({
        title: "Erro ao adicionar item",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const updateMenuItem = async (itemId: string, updates: Partial<MenuItem>) => {
    try {
      const validUpdates: Partial<MenuItem> = { ...updates };

      if (validUpdates.target_id && (validUpdates.action_type ?? itemActionType(itemId)) === "forward_to_queue") {
        const queueExists = queues.some((queue) => queue.id === validUpdates.target_id);
        if (!queueExists) {
          toast({
            title: "Fila inválida",
            description: "Selecione uma fila ativa e válida.",
            variant: "destructive",
          });
          return;
        }
      }

      if (validUpdates.action_type) {
        validUpdates.target_data = getDefaultTargetData(validUpdates.action_type);
        validUpdates.target_id = null;
      }

      const { error } = await db.from("menu_items").update(validUpdates).eq("id", itemId);

      if (error) throw error;

      if (selectedMenu) {
        await loadMenuItems(selectedMenu.id);
      }
    } catch (error: any) {
      toast({
        title: "Erro ao atualizar item",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  const itemActionType = (itemId: string) => menuItems.find((item) => item.id === itemId)?.action_type;

  const deleteMenuItem = async (itemId: string) => {
    try {
      const { error } = await db.from("menu_items").delete().eq("id", itemId);

      if (error) throw error;
      toast({ title: "Item excluído!" });
      loadMenuItems(selectedMenu!.id);
    } catch (error: any) {
      toast({
        title: "Erro ao excluir item",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  const getActionIcon = (type: string) => {
    switch (type) {
      case "forward_to_queue":
        return <MessageSquare className="h-4 w-4" />;
      case "assistant_gpt":
      case "assistant_gemini":
      case "assistant_grok":
        return <Bot className="h-4 w-4" />;
      case "submenu":
        return <GitBranch className="h-4 w-4" />;
      case "send_evaluation":
      case "call_webhook":
        return <Webhook className="h-4 w-4" />;
      default:
        return <FileText className="h-4 w-4" />;
    }
  };

  return (
    <div className="space-y-6">
      {/* Menu List */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <GitBranch className="h-5 w-5" />
                Menus do Canal
              </CardTitle>
              <CardDescription>Gerencie os menus e fluxos de atendimento</CardDescription>
            </div>
            <Button onClick={createMenu} disabled={loading}>
              <Plus className="h-4 w-4 mr-2" />
              Novo Menu
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex gap-2 flex-wrap">
            {menus.map((menu) => (
              <Button
                key={menu.id}
                variant={selectedMenu?.id === menu.id ? "default" : "outline"}
                onClick={() => setSelectedMenu(menu)}
              >
                {menu.name}
                {!menu.is_active && <Badge className="ml-2">Inativo</Badge>}
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Menu Configuration */}
      {selectedMenu && (
        <>
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Configurações do Menu</CardTitle>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() =>
                    setDeleteDialog({ open: true, type: "menu", id: selectedMenu.id })
                  }
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Nome do Menu</Label>
                  <Input
                    value={selectedMenu.name}
                    onChange={(e) => setSelectedMenu({ ...selectedMenu, name: e.target.value })}
                    onBlur={() => updateMenu({ name: selectedMenu.name })}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Timeout (segundos)</Label>
                  <Input
                    type="number"
                    value={selectedMenu.timeout_seconds}
                    onChange={(e) =>
                      setSelectedMenu({
                        ...selectedMenu,
                        timeout_seconds: parseInt(e.target.value) || 60,
                      })
                    }
                    onBlur={() => updateMenu({ timeout_seconds: selectedMenu.timeout_seconds })}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label>Descrição</Label>
                <Input
                  value={selectedMenu.description}
                  onChange={(e) =>
                    setSelectedMenu({ ...selectedMenu, description: e.target.value })
                  }
                  onBlur={() => updateMenu({ description: selectedMenu.description })}
                />
              </div>

              <div className="space-y-2">
                <Label>Mensagem de Saudação</Label>
                <Textarea
                  value={selectedMenu.greeting_message}
                  onChange={(e) =>
                    setSelectedMenu({ ...selectedMenu, greeting_message: e.target.value })
                  }
                  onBlur={() => updateMenu({ greeting_message: selectedMenu.greeting_message })}
                />
              </div>

              <div className="space-y-2">
                <Label>Mensagem de Timeout</Label>
                <Textarea
                  value={selectedMenu.timeout_message}
                  onChange={(e) =>
                    setSelectedMenu({ ...selectedMenu, timeout_message: e.target.value })
                  }
                  onBlur={() => updateMenu({ timeout_message: selectedMenu.timeout_message })}
                />
              </div>

              <div className="space-y-2">
                <Label>Mensagem Fora de Horário</Label>
                <Textarea
                  value={selectedMenu.offline_message}
                  onChange={(e) =>
                    setSelectedMenu({ ...selectedMenu, offline_message: e.target.value })
                  }
                  onBlur={() => updateMenu({ offline_message: selectedMenu.offline_message })}
                />
              </div>

              <div className="flex items-center space-x-2">
                <Switch
                  checked={selectedMenu.is_active}
                  onCheckedChange={(checked) => {
                    setSelectedMenu({ ...selectedMenu, is_active: checked });
                    updateMenu({ is_active: checked });
                  }}
                />
                <Label>Menu Ativo</Label>
              </div>
            </CardContent>
          </Card>

          {/* Menu Items */}
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Opções do Menu</CardTitle>
                <Button onClick={addMenuItem} disabled={loading}>
                  <Plus className="h-4 w-4 mr-2" />
                  Adicionar Opção
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {menuItems.map((item) => (
                <Card key={item.id}>
                  <CardContent className="pt-6 space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        {getActionIcon(item.action_type)}
                        <Badge>{MENU_ACTION_LABELS[item.action_type] ?? item.action_type}</Badge>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setDeleteDialog({ open: true, type: "item", id: item.id })
                        }
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label>Tecla/Opção</Label>
                        <Input
                          value={item.option_key}
                          onChange={(e) => patchLocal(item.id, { option_key: e.target.value })}
                          onBlur={(e) => updateMenuItem(item.id, { option_key: e.target.value })}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>Texto da Opção</Label>
                        <Input
                          value={item.option_label}
                          onChange={(e) => patchLocal(item.id, { option_label: e.target.value })}
                          onBlur={(e) => updateMenuItem(item.id, { option_label: e.target.value })}
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label>Tipo de Ação</Label>
                      <Select
                        value={item.action_type}
                        onValueChange={async (value: MenuItem["action_type"]) => {
                          const updatedItems = menuItems.map((currentItem) =>
                            currentItem.id === item.id
                              ? {
                                  ...currentItem,
                                  action_type: value,
                                  target_data: getDefaultTargetData(value),
                                  target_id: null,
                                }
                              : currentItem,
                          );
                          setMenuItems(updatedItems as MenuItem[]);
                          await updateMenuItem(item.id, { action_type: value });
                        }}
                      >
                         <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                         <SelectContent>
                          {(Object.keys(MENU_ACTION_LABELS) as ActionType[]).map((key) => (
                            <SelectItem key={key} value={key}>{MENU_ACTION_LABELS[key]}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {item.action_type === "forward_to_queue" && (
                      <div className="space-y-2">
                        <Label>Fila de Destino</Label>
                        <Select
                          value={item.target_id || ""}
                          onValueChange={(value) =>
                            updateMenuItem(item.id, { target_id: value })
                          }
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Selecione a fila" />
                          </SelectTrigger>
                          <SelectContent>
                            {queues.map((queue) => (
                              <SelectItem key={queue.id} value={queue.id}>
                                {queue.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}

                    {item.action_type === "forward_to_agent" && (
                      <div className="space-y-2">
                        <Label>Atendente de destino</Label>
                        <Select
                          value={item.target_id || ""}
                          onValueChange={(value) => updateMenuItem(item.id, { target_id: value })}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Selecione o atendente" />
                          </SelectTrigger>
                          <SelectContent>
                            {agents.map((agent) => (
                              <SelectItem key={agent.id} value={agent.id}>
                                {agent.full_name || "Sem nome"}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Label>Fila (opcional)</Label>
                        <Select
                          value={item.target_data?.queue_id || "none"}
                          onValueChange={(value) =>
                            updateMenuItem(item.id, { target_data: { ...item.target_data, queue_id: value === "none" ? null : value } })
                          }
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">Manter a fila atual</SelectItem>
                            {queues.map((queue) => (
                              <SelectItem key={queue.id} value={queue.id}>{queue.name}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Label>Mensagem ao cliente (opcional)</Label>
                        <Input
                          value={item.target_data?.message || ""}
                          onChange={(e) => patchData(item, "message", e.target.value)}
                          onBlur={() => saveData(item.id)}
                          placeholder="Ex.: {first_name}, a Ana vai continuar o seu atendimento."
                        />
                      </div>
                    )}

                    {item.action_type === "submenu" && (
                      <div className="space-y-2">
                        <Label>Submenu de Destino</Label>
                        <Select
                          value={item.target_id || ""}
                          onValueChange={(value) =>
                            updateMenuItem(item.id, { target_id: value })
                          }
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Selecione o submenu" />
                          </SelectTrigger>
                          <SelectContent>
                            {menus
                              .filter(m => m.id !== selectedMenu?.id)
                              .map((menu) => (
                                <SelectItem key={menu.id} value={menu.id}>
                                  {menu.name} (Nível {menu.level})
                                </SelectItem>
                              ))}
                          </SelectContent>
                        </Select>
                        <p className="text-xs text-muted-foreground">
                          Redireciona para outro menu quando o usuário seleciona esta opção
                        </p>
                      </div>
                    )}

                    {item.action_type === "send_message" && (
                      <div className="space-y-2">
                        <Label>Mensagem</Label>
                        <Textarea
                          value={item.target_data?.message || ""}
                          onChange={(e) => patchData(item, "message", e.target.value)}
                          onBlur={() => saveData(item.id)}
                          placeholder="Digite a mensagem a ser enviada"
                        />
                      </div>
                    )}

                    {item.action_type === "send_evaluation" && (
                      <div className="space-y-2">
                        <p className="text-sm text-muted-foreground">
                          Enviará uma mensagem de avaliação automaticamente quando o cliente selecionar esta opção.
                          Configure as mensagens e escalas de avaliação em Configurações da Empresa → Avaliações.
                        </p>
                      </div>
                    )}

                    {item.action_type === "send_file" && (
                      <div className="space-y-2">
                        <Label>URL do Arquivo/Mídia</Label>
                        <Input
                          value={item.target_data?.media_url || ""}
                          onChange={(e) => patchData(item, "media_url", e.target.value)}
                          onBlur={() => saveData(item.id)}
                          placeholder="https://... ou link público do arquivo"
                        />
                        <Label>Tipo de Mídia</Label>
                        <Select
                          value={item.target_data?.media_type || "document"}
                          onValueChange={(value) =>
                            updateMenuItem(item.id, {
                              target_data: { ...item.target_data, media_type: value },
                            })
                          }
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="image">Imagem</SelectItem>
                            <SelectItem value="video">Vídeo</SelectItem>
                            <SelectItem value="audio">Áudio</SelectItem>
                            <SelectItem value="document">Documento</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    )}

                    {item.action_type === "send_file" && (
                      <div className="space-y-2">
                        <Label>Legenda (opcional)</Label>
                        <Input
                          value={item.target_data?.message || ""}
                          onChange={(e) => patchData(item, "message", e.target.value)}
                          onBlur={() => saveData(item.id)}
                        />
                      </div>
                    )}

                    {item.action_type === "collect_field" && (
                      <div className="space-y-2">
                        <div className="grid grid-cols-2 gap-4">
                          <div className="space-y-2">
                            <Label>Salvar em</Label>
                            <Select
                              value={CONTACT_FIELDS.some((f) => f.value === item.target_data?.field) ? item.target_data?.field : "custom"}
                              onValueChange={(value) =>
                                updateMenuItem(item.id, {
                                  target_data: { ...item.target_data, field: value === "custom" ? "" : value },
                                })
                              }
                            >
                              <SelectTrigger><SelectValue /></SelectTrigger>
                              <SelectContent>
                                {CONTACT_FIELDS.map((f) => (
                                  <SelectItem key={f.value} value={f.value}>{f.label} do contato</SelectItem>
                                ))}
                                <SelectItem value="custom">Campo personalizado</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="space-y-2">
                            <Label>Validação</Label>
                            <Select
                              value={item.target_data?.validate || "none"}
                              onValueChange={(value) =>
                                updateMenuItem(item.id, {
                                  target_data: { ...item.target_data, validate: value === "none" ? null : value },
                                })
                              }
                            >
                              <SelectTrigger><SelectValue /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="none">Qualquer texto</SelectItem>
                                <SelectItem value="email">E-mail</SelectItem>
                                <SelectItem value="phone">Telefone</SelectItem>
                                <SelectItem value="cpf">CPF</SelectItem>
                                <SelectItem value="cnpj">CNPJ</SelectItem>
                                <SelectItem value="number">Número</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                        {!CONTACT_FIELDS.some((f) => f.value === item.target_data?.field) && (
                          <>
                            <Label>Nome do campo personalizado</Label>
                            <Input
                              value={item.target_data?.field || ""}
                              onChange={(e) => patchData(item, "field", e.target.value.replace(/[^a-z0-9_]/gi, "_").toLowerCase())}
                              onBlur={() => saveData(item.id)}
                              placeholder="ex.: cidade, numero_pedido"
                            />
                          </>
                        )}
                        <Label>Como chamar o dado na pergunta</Label>
                        <Input
                          value={item.target_data?.label || ""}
                          onChange={(e) => patchData(item, "label", e.target.value)}
                          onBlur={() => saveData(item.id)}
                          placeholder="ex.: seu e-mail"
                        />
                        <Label>Pergunta</Label>
                        <Textarea
                          value={item.target_data?.message || ""}
                          onChange={(e) => patchData(item, "message", e.target.value)}
                          onBlur={() => saveData(item.id)}
                          placeholder="ex.: {first_name}, qual é o seu e-mail?"
                        />
                        <Label>Mensagem depois de salvar (opcional)</Label>
                        <Input
                          value={item.target_data?.next_message || ""}
                          onChange={(e) => patchData(item, "next_message", e.target.value)}
                          onBlur={() => saveData(item.id)}
                          placeholder="ex.: Obrigado! Anotamos {email}."
                        />
                        <Label>Depois, abrir o menu</Label>
                        <Select
                          value={item.target_data?.next_menu_id || "none"}
                          onValueChange={(value) =>
                            updateMenuItem(item.id, {
                              target_data: { ...item.target_data, next_menu_id: value === "none" ? null : value },
                            })
                          }
                        >
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">Aguardar atendente</SelectItem>
                            {menus.map((menu) => (
                              <SelectItem key={menu.id} value={menu.id}>{menu.name} (Nível {menu.level})</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <p className="text-xs text-muted-foreground">
                          Se a resposta não passar na validação, o cliente é avisado e a pergunta é repetida (até 3 vezes).
                        </p>
                      </div>
                    )}

                    {item.action_type === "add_tag" && (
                      <div className="space-y-2">
                        <Label>Etiquetas (separadas por vírgula)</Label>
                        <Input
                          value={item.target_data?.tags || ""}
                          onChange={(e) => patchData(item, "tags", e.target.value)}
                          onBlur={() => saveData(item.id)}
                          placeholder="ex.: interessado, orçamento"
                        />
                        <Label>Mensagem ao cliente (opcional)</Label>
                        <Input
                          value={item.target_data?.message || ""}
                          onChange={(e) => patchData(item, "message", e.target.value)}
                          onBlur={() => saveData(item.id)}
                        />
                      </div>
                    )}

                    {item.action_type === "create_task" && (
                      <div className="space-y-2">
                        <Label>Título da tarefa</Label>
                        <Input
                          value={item.target_data?.title || ""}
                          onChange={(e) => patchData(item, "title", e.target.value)}
                          onBlur={() => saveData(item.id)}
                          placeholder="ex.: Retornar contato de {name}"
                        />
                        <div className="grid grid-cols-3 gap-4">
                          <div className="space-y-2">
                            <Label>Prazo (horas)</Label>
                            <Input
                              type="number"
                              min={1}
                              value={item.target_data?.due_hours ?? 24}
                              onChange={(e) => patchData(item, "due_hours", Number(e.target.value) || 1)}
                              onBlur={() => saveData(item.id)}
                            />
                          </div>
                          <div className="space-y-2">
                            <Label>Prioridade</Label>
                            <Select
                              value={item.target_data?.priority || "medium"}
                              onValueChange={(value) => updateMenuItem(item.id, { target_data: { ...item.target_data, priority: value } })}
                            >
                              <SelectTrigger><SelectValue /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="low">Baixa</SelectItem>
                                <SelectItem value="medium">Média</SelectItem>
                                <SelectItem value="high">Alta</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="space-y-2">
                            <Label>Responsável</Label>
                            <Select
                              value={item.target_data?.assigned_to || "none"}
                              onValueChange={(value) =>
                                updateMenuItem(item.id, { target_data: { ...item.target_data, assigned_to: value === "none" ? null : value } })
                              }
                            >
                              <SelectTrigger><SelectValue /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="none">Sem responsável</SelectItem>
                                {agents.map((agent) => (
                                  <SelectItem key={agent.id} value={agent.id}>{agent.full_name || "Sem nome"}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                        <Label>Mensagem ao cliente (opcional)</Label>
                        <Input
                          value={item.target_data?.message || ""}
                          onChange={(e) => patchData(item, "message", e.target.value)}
                          onBlur={() => saveData(item.id)}
                          placeholder="ex.: Recebemos sua solicitação. Vamos retornar em breve."
                        />
                      </div>
                    )}

                    {item.action_type === "call_webhook" && (
                      <div className="space-y-2">
                        <Label>URL do webhook</Label>
                        <Input
                          value={item.target_data?.url || ""}
                          onChange={(e) => patchData(item, "url", e.target.value)}
                          onBlur={() => saveData(item.id)}
                          placeholder="https://sua-integracao.com/webhook"
                        />
                        <Label>Token de assinatura (opcional)</Label>
                        <Input
                          type="password"
                          value={item.target_data?.token || ""}
                          onChange={(e) => patchData(item, "token", e.target.value)}
                          onBlur={() => saveData(item.id)}
                        />
                        <Label>Mensagem padrão (opcional)</Label>
                        <Input
                          value={item.target_data?.message || ""}
                          onChange={(e) => patchData(item, "message", e.target.value)}
                          onBlur={() => saveData(item.id)}
                        />
                        <p className="text-xs text-muted-foreground">
                          O sistema envia por POST os dados do contato, do ticket e da opção escolhida. Se a resposta for JSON com o campo "reply", esse texto é enviado ao cliente.
                        </p>
                      </div>
                    )}

                    {["forward_to_bot", "assistant_gpt", "assistant_gemini", "assistant_grok"].includes(item.action_type) && (
                      <div className="space-y-2">
                        <Label>Agente de IA</Label>
                        <Select
                          value={item.target_data?.agent_id || "auto"}
                          onValueChange={(v) => updateMenuItem(item.id, { target_data: { ...(item.target_data || {}), agent_id: v === "auto" ? null : v } })}
                        >
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="auto">Agente do canal</SelectItem>
                            {aiAgents.map((a) => (
                              <SelectItem key={a.id} value={a.id}>{a.name}{a.is_active ? "" : " (desativado)"}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Label>Mensagem ao encaminhar (opcional)</Label>
                        <Input
                          value={item.target_data?.message || ""}
                          onChange={(e) => patchData(item, "message", e.target.value)}
                          onBlur={() => saveData(item.id)}
                          placeholder="ex.: Pode perguntar, estou aqui para ajudar."
                        />
                        <p className="text-xs text-muted-foreground">
                          Depois desta opção, o agente de IA responde o cliente. Crie os agentes em Chatbot › Agentes de IA.
                        </p>
                      </div>
                    )}

                    {item.action_type === "send_flow" && (
                      <div className="space-y-2">
                        <Label>WhatsApp Flow</Label>
                        <Select
                          value={item.target_data?.flow_id || ""}
                          onValueChange={(v) => updateMenuItem(item.id, { target_data: { ...(item.target_data || {}), flow_id: v } })}
                        >
                          <SelectTrigger><SelectValue placeholder={flows === null ? "Carregando..." : "Escolha o Flow"} /></SelectTrigger>
                          <SelectContent>
                            {(flows ?? []).map((f) => (
                              <SelectItem key={f.id} value={f.id}>{f.name}{f.status === "DRAFT" ? " (rascunho)" : ""}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Label>Mensagem que acompanha o botão (opcional)</Label>
                        <Input
                          value={item.target_data?.message || ""}
                          onChange={(e) => patchData(item, "message", e.target.value)}
                          onBlur={() => saveData(item.id)}
                          placeholder="ex.: {first_name}, preencha seu agendamento."
                        />
                        <p className="text-xs text-muted-foreground">
                          Só no WhatsApp oficial (API da Meta). Os Flows são criados em Ferramentas › WhatsApp Flows. A resposta do cliente chega na conversa e fica guardada no Flow.
                        </p>
                      </div>
                    )}

                    {["send_message", "collect_field", "create_task", "add_tag", "forward_to_agent"].includes(item.action_type) && (
                      <p className="text-xs text-muted-foreground">
                        Variáveis disponíveis: {"{name}"}, {"{first_name}"}, {"{email}"}, {"{phone}"} e {"{nome_do_campo_personalizado}"}.
                      </p>
                    )}

                    <div className="flex items-center space-x-2">
                      <Switch
                        checked={item.is_active}
                        onCheckedChange={(checked) =>
                          updateMenuItem(item.id, { is_active: checked })
                        }
                      />
                      <Label>Opção Ativa</Label>
                    </div>
                  </CardContent>
                </Card>
              ))}

              {menuItems.length === 0 && (
                <div className="text-center py-8 text-muted-foreground">
                  Nenhuma opção criada. Clique em "Adicionar Opção" para começar.
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {/* Delete Dialog */}
      <AlertDialog open={deleteDialog.open} onOpenChange={(open) => setDeleteDialog({ ...deleteDialog, open })}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar Exclusão</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir este {deleteDialog.type === "menu" ? "menu" : "item"}?
              Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (deleteDialog.type === "menu") {
                  deleteMenu(deleteDialog.id);
                } else {
                  deleteMenuItem(deleteDialog.id);
                }
                setDeleteDialog({ open: false, type: "", id: "" });
              }}
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
