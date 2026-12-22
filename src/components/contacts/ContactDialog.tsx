import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { db } from "@/lib/db";
import { useAuth } from "@/hooks/useAuth";
import { Loader2, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ContactNotes } from "./ContactNotes";
import { CustomFieldInputs, missingRequired, useContactFields } from "./customFields";
import { CustomerFinanceDialog } from "@/components/finance/CustomerFinanceDialog";

interface ContactDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contact?: any;
  onSuccess: () => void;
}

export const ContactDialog = ({ open, onOpenChange, contact, onSuccess }: ContactDialogProps) => {
  const { toast } = useToast();
  const { profile } = useAuth();
  const [loading, setLoading] = useState(false);
  const [tagInput, setTagInput] = useState("");
  const [custom, setCustom] = useState<Record<string, unknown>>({});
  const { fields } = useContactFields(contact?.tenant_id || profile?.tenant_id);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [formData, setFormData] = useState({
    name: "",
    phone: "",
    email: "",
    avatar_url: "",
    birth_date: "",
    credit_limit: "",
    tags: [] as string[],
  });

  useEffect(() => {
    if (contact) {
      setFormData({
        name: contact.name || "",
        phone: contact.phone || "",
        email: contact.email || "",
        avatar_url: contact.avatar_url || "",
        birth_date: (contact.birth_date || "").slice(0, 10),
        credit_limit: contact.credit_limit != null ? String(Number(contact.credit_limit)) : "",
        tags: contact.tags || [],
      });
      setCustom((typeof contact.custom_fields === "string" ? JSON.parse(contact.custom_fields || "{}") : contact.custom_fields) || {});
    } else {
      setFormData({
        name: "",
        phone: "",
        email: "",
        avatar_url: "",
        birth_date: "",
        credit_limit: "",
        tags: [],
      });
      setCustom({});
    }
  }, [contact, open]);

  const handleAddTag = () => {
    if (tagInput.trim() && !formData.tags.includes(tagInput.trim())) {
      setFormData({ ...formData, tags: [...formData.tags, tagInput.trim()] });
      setTagInput("");
    }
  };

  const handleRemoveTag = (tag: string) => {
    setFormData({ ...formData, tags: formData.tags.filter(t => t !== tag) });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const missing = missingRequired(fields, custom);
    if (missing.length) {
      toast({ title: "Preencha os campos obrigatórios", description: missing.join(", "), variant: "destructive" });
      return;
    }
    setLoading(true);

    try {
      const dataToSave = {
        ...formData,
        birth_date: formData.birth_date || null,
        // Vazio = sem limite no crediário do PDV
        credit_limit: formData.credit_limit.trim() === "" ? null : Math.max(0, Number(formData.credit_limit) || 0),
        custom_fields: custom,
        tenant_id: contact?.tenant_id || profile?.tenant_id,
      };

      if (contact) {
        const { error } = await db
          .from("contacts")
          .update(dataToSave)
          .eq("id", contact.id);

        if (error) throw error;

        toast({
          title: "Contato atualizado",
          description: "O contato foi atualizado com sucesso.",
        });
      } else {
        const { error } = await db
          .from("contacts")
          .insert([dataToSave]);

        if (error) throw error;

        toast({
          title: "Contato criado",
          description: "O contato foi criado com sucesso.",
        });
      }

      onSuccess();
      onOpenChange(false);
    } catch (error: any) {
      toast({
        title: "Erro",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const renderForm = () => (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="name">Nome *</Label>
        <Input
          id="name"
          value={formData.name}
          onChange={(e) => setFormData({ ...formData, name: e.target.value })}
          required
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="phone">Telefone</Label>
          <Input
            id="phone"
            value={formData.phone}
            onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
            placeholder="+55 11 99999-9999"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            value={formData.email}
            onChange={(e) => setFormData({ ...formData, email: e.target.value })}
            placeholder="contato@exemplo.com"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="birth_date">Aniversário</Label>
          <Input
            id="birth_date"
            type="date"
            value={formData.birth_date}
            onChange={(e) => setFormData({ ...formData, birth_date: e.target.value })}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="credit_limit">Limite de crédito no PDV (R$)</Label>
          <Input
            id="credit_limit"
            type="number"
            min="0"
            step="0.01"
            placeholder="Sem limite"
            value={formData.credit_limit}
            onChange={(e) => setFormData({ ...formData, credit_limit: e.target.value })}
          />
          <p className="text-xs text-muted-foreground">Máximo em aberto no carnê, boleto e crédito interno.</p>
          {contact?.id && <Button type="button" variant="outline" size="sm" onClick={() => setSheetOpen(true)}>Ficha financeira</Button>}
          <CustomerFinanceDialog contactId={sheetOpen && contact?.id ? contact.id : null} onClose={() => setSheetOpen(false)} />
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="avatar_url">Avatar URL</Label>
        <Input
          id="avatar_url"
          value={formData.avatar_url}
          onChange={(e) => setFormData({ ...formData, avatar_url: e.target.value })}
          placeholder="https://exemplo.com/avatar.jpg"
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="tags">Tags</Label>
        <div className="flex gap-2">
          <Input
            id="tags"
            value={tagInput}
            onChange={(e) => setTagInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleAddTag();
              }
            }}
            placeholder="Adicionar tag"
          />
          <Button type="button" onClick={handleAddTag} variant="secondary">
            Adicionar
          </Button>
        </div>
        {formData.tags.length > 0 && (
          <div className="flex flex-wrap gap-1 mt-2">
            {formData.tags.map((tag, index) => (
              <Badge key={index} variant="secondary" className="gap-1">
                {tag}
                <X
                  className="h-3 w-3 cursor-pointer"
                  onClick={() => handleRemoveTag(tag)}
                />
              </Badge>
            ))}
          </div>
        )}
      </div>

      {fields.length > 0 && (
        <div className="space-y-2 border-t pt-3">
          <p className="text-sm font-medium">Campos personalizados</p>
          <CustomFieldInputs fields={fields} values={custom} onChange={setCustom} />
        </div>
      )}

      <div className="flex justify-end gap-2 pt-4">
        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
          Cancelar
        </Button>
        <Button type="submit" disabled={loading}>
          {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {contact ? "Atualizar" : "Criar"}
        </Button>
      </div>
    </form>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{contact ? "Editar Contato" : "Novo Contato"}</DialogTitle>
          <DialogDescription>
            {contact ? "Atualize as informações do contato" : "Cadastre um novo contato"}
          </DialogDescription>
        </DialogHeader>

        {contact ? (
          <Tabs defaultValue="info" className="w-full">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="info">Informações</TabsTrigger>
              <TabsTrigger value="notes">Notas</TabsTrigger>
            </TabsList>

            <TabsContent value="info">
              {renderForm()}
            </TabsContent>

            <TabsContent value="notes">
              <ContactNotes contactId={contact.id} />
            </TabsContent>
          </Tabs>
        ) : (
          renderForm()
        )}
      </DialogContent>
    </Dialog>
  );
};
