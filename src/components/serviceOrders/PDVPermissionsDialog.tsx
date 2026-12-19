import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { db } from "@/lib/db";
import { useToast } from "@/hooks/use-toast";
import { Loader2 } from "lucide-react";
import { useLanguage } from "@/hooks/useLanguage";

interface PDVPermissionsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tenantId: string | null;
}

const PDV_PERMISSIONS = [
  { id: "can_create_sale", label: "Criar Venda", description: "Permite criar novas vendas/OS" },
  { id: "can_cancel_sale", label: "Cancelar Venda", description: "Permite cancelar vendas existentes" },
  { id: "can_give_discount", label: "Dar Desconto", description: "Permite aplicar descontos" },
  { id: "can_view_reports", label: "Ver Relatórios", description: "Acesso a relatórios de vendas" },
  { id: "can_change_payment", label: "Alterar Pagamento", description: "Permite alterar forma de pagamento" },
  { id: "can_change_price", label: "Alterar Preço", description: "Permite alterar preços de itens" },
  { id: "can_card_without_tef", label: "Cartão sem maquininha", description: "Permite lançar cartão na mão quando a maquininha está fora do ar" },
  { id: "can_edit_closed_sale", label: "Editar Venda Fechada", description: "Permite editar vendas já finalizadas" },
  { id: "can_view_cash_history", label: "Ver Histórico Caixa", description: "Acesso ao histórico de caixas fechados" },
  { id: "can_export_reports", label: "Exportar Relatórios", description: "Permite exportar relatórios em CSV" },
];

export function PDVPermissionsDialog({ open, onOpenChange, tenantId }: PDVPermissionsDialogProps) {
  const { toast } = useToast();
  const { t } = useLanguage();
  const [loading, setLoading] = useState(false);
  const [users, setUsers] = useState<any[]>([]);
  const [permissions, setPermissions] = useState<Record<string, Record<string, any>>>({});

  useEffect(() => {
    if (open && tenantId) fetchData();
  }, [open, tenantId]);

  const fetchData = async () => {
    if (!tenantId) return;
    setLoading(true);
    try {
      const { data: profiles } = await db.from("profiles").select("id, full_name").eq("tenant_id", tenantId);
      setUsers(profiles || []);

      const { data: perms } = await db.from("pdv_permissions").select("*").eq("tenant_id", tenantId);
      const permMap: Record<string, Record<string, any>> = {};
      for (const p of perms || []) {
        permMap[p.user_id] = {
          can_create_sale: p.can_create_sale,
          can_cancel_sale: p.can_cancel_sale,
          can_give_discount: p.can_give_discount,
          can_view_reports: p.can_view_reports,
          can_change_payment: p.can_change_payment,
          can_change_price: p.can_change_price,
          can_card_without_tef: p.can_card_without_tef,
          max_discount_percent: p.max_discount_percent,
          commission_percent: p.commission_percent,
        };
      }
      setPermissions(permMap);
    } catch (err: any) {
      toast({ title: "Erro", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const togglePermission = (userId: string, permId: string) => {
    setPermissions((prev) => ({
      ...prev,
      [userId]: { ...prev[userId], [permId]: !prev[userId]?.[permId] },
    }));
  };

  const handleSave = async () => {
    if (!tenantId) return;
    setLoading(true);
    try {
      for (const user of users) {
        const userPerms = permissions[user.id] || {};
        await db.from("pdv_permissions").upsert({
          user_id: user.id,
          tenant_id: tenantId,
          can_create_sale: userPerms.can_create_sale ?? true,
          can_cancel_sale: userPerms.can_cancel_sale ?? false,
          can_give_discount: userPerms.can_give_discount ?? false,
          can_view_reports: userPerms.can_view_reports ?? false,
          can_change_payment: userPerms.can_change_payment ?? false,
          can_change_price: userPerms.can_change_price ?? false,
          can_card_without_tef: userPerms.can_card_without_tef ?? false,
          max_discount_percent: userPerms.max_discount_percent === "" || userPerms.max_discount_percent == null ? null : Number(userPerms.max_discount_percent),
          commission_percent: userPerms.commission_percent === "" || userPerms.commission_percent == null ? null : Number(userPerms.commission_percent),
        }, { onConflict: "user_id,tenant_id" });
      }
      toast({ title: "Permissões salvas", description: "Permissões do PDV atualizadas com sucesso." });
      onOpenChange(false);
    } catch (err: any) {
      toast({ title: "Erro", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("serviceOrders.pdvPermissions") || "Permissões do PDV"}</DialogTitle>
          <DialogDescription>Configure as permissões de cada operador no PDV. O desconto máximo vale para quem pode dar desconto; acima dele, só o gerente.</DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex justify-center py-8"><Loader2 className="h-8 w-8 animate-spin" /></div>
        ) : users.length === 0 ? (
          <p className="text-center text-muted-foreground py-8">Nenhum usuário encontrado nesta empresa.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b">
                  <th className="text-left py-2 px-3 font-medium">Usuário</th>
                  {PDV_PERMISSIONS.map((p) => (
                    <th key={p.id} className="text-center py-2 px-2 font-medium text-xs">{p.label}</th>
                  ))}
                  <th className="text-center py-2 px-2 font-medium text-xs" title="Quanto o operador pode dar de desconto, em % da venda. Vazio = sem limite. Promoções do produto não contam.">Desconto máx. (%)</th>
                  <th className="text-center py-2 px-2 font-medium text-xs" title="Comissão sobre as vendas do vendedor, no Relatório de vendas. Vazio = sem comissão.">Comissão (%)</th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => (
                  <tr key={user.id} className="border-b hover:bg-muted/50">
                    <td className="py-2 px-3 font-medium">{user.full_name || "Sem nome"}</td>
                    {PDV_PERMISSIONS.map((p) => (
                      <td key={p.id} className="text-center py-2 px-2">
                        <Checkbox
                          checked={permissions[user.id]?.[p.id] ?? (p.id === "can_create_sale")}
                          onCheckedChange={() => togglePermission(user.id, p.id)}
                        />
                      </td>
                    ))}
                    <td className="py-2 px-2">
                      <Input type="number" min="0" max="100" step="0.5" className="h-8 w-20 mx-auto text-center" placeholder="sem limite"
                        value={permissions[user.id]?.max_discount_percent ?? ""}
                        onChange={(e) => setPermissions((prev) => ({ ...prev, [user.id]: { ...prev[user.id], max_discount_percent: e.target.value } }))} />
                    </td>
                    <td className="py-2 px-2">
                      <Input type="number" min="0" max="100" step="0.5" className="h-8 w-20 mx-auto text-center" placeholder="—"
                        value={permissions[user.id]?.commission_percent ?? ""}
                        onChange={(e) => setPermissions((prev) => ({ ...prev, [user.id]: { ...prev[user.id], commission_percent: e.target.value } }))} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-4">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={handleSave} disabled={loading}>
            {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Salvar Permissões
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
