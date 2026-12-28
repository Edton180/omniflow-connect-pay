import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Package, Plus, Edit, Trash2 } from "lucide-react";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { PlanDialog } from "./PlanDialog";
import { ALL_MODULES } from "@/hooks/useFeatureAccess";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useLanguage } from "@/hooks/useLanguage";

export function PlansList() {
  const { t } = useLanguage();
  const [plans, setPlans] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState<any>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [planToDelete, setPlanToDelete] = useState<any>(null);

  useEffect(() => {
    fetchPlans();
  }, []);

  const fetchPlans = async () => {
    try {
      const { data, error } = await db
        .from("plans")
        .select("*")
        // Só os planos do sistema; os planos das revendas ficam em Revenda
        .is("tenant_id", null)
        .order("price", { ascending: true });

      if (error) throw error;
      // Plano sob consulta (preço 0) vai por último
      setPlans((data || []).sort((x: any, y: any) => Number(!!x.features?.custom) - Number(!!y.features?.custom)));
    } catch (error: any) {
      console.error("Error fetching plans:", error);
      toast.error(t('errors.loadError'));
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = () => {
    setSelectedPlan(null);
    setDialogOpen(true);
  };

  const handleEdit = (plan: any) => {
    setSelectedPlan(plan);
    setDialogOpen(true);
  };

  const handleDeleteClick = (plan: any) => {
    setPlanToDelete(plan);
    setDeleteDialogOpen(true);
  };

  const handleDelete = async () => {
    if (!planToDelete) return;

    try {
      const { error } = await db
        .from("plans")
        .delete()
        .eq("id", planToDelete.id);

      if (error) throw error;
      toast.success(t('plans.planDeleted'));
      fetchPlans();
    } catch (error: any) {
      console.error("Error deleting plan:", error);
      // Ex.: plano em uso por empresas (o servidor explica o que fazer)
      toast.error(error?.message || t('errors.deleteError'));
    } finally {
      setDeleteDialogOpen(false);
      setPlanToDelete(null);
    }
  };

  if (loading) {
    return (
      <Card className="gradient-card">
        <CardContent className="py-12">
          <div className="text-center">{t('common.loading')}</div>
        </CardContent>
      </Card>
    );
  }

  if (plans.length === 0) {
    return (
      <>
        <Card className="gradient-card">
          <CardHeader>
            <CardTitle>{t('plans.subscriptions')}</CardTitle>
            <CardDescription>
              {t('plans.createManage')}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-center py-12">
              <Package className="h-16 w-16 mx-auto text-muted-foreground mb-4" />
              <h3 className="text-lg font-semibold mb-2">{t('plans.noPlans')}</h3>
              <p className="text-sm text-muted-foreground mb-4">
                {t('plans.createFirst')}
              </p>
              <Button onClick={handleCreate}>
                <Plus className="w-4 h-4 mr-2" />
                {t('plans.createFirstPlan')}
              </Button>
            </div>
          </CardContent>
        </Card>
        <PlanDialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          plan={selectedPlan}
          onSuccess={fetchPlans}
        />
      </>
    );
  }

  return (
    <>
      <div className="flex justify-between items-center mb-6">
        <div>
          <h2 className="text-2xl font-bold">{t('plans.title')}</h2>
          <p className="text-sm text-muted-foreground">{t('plans.subtitle')}</p>
        </div>
        <Button onClick={handleCreate}>
          <Plus className="w-4 h-4 mr-2" />
          {t('common.add')}
        </Button>
      </div>

      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
        {plans.map((plan) => (
          <Card key={plan.id} className="gradient-card">
            <CardHeader>
              <div className="flex items-start justify-between">
                <div>
                  <CardTitle className="text-xl">{plan.name}</CardTitle>
                  {plan.features?.partner && <span className="mt-1 mr-1 inline-block text-xs px-2 py-0.5 rounded bg-primary/10 text-primary">Revenda</span>}
                  {plan.is_active === false && <span className="mt-1 inline-block text-xs px-2 py-0.5 rounded bg-muted text-muted-foreground">Inativo (fora do site)</span>}
                  {plan.description && (
                    <CardDescription className="mt-2">{plan.description}</CardDescription>
                  )}
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <div className="text-3xl font-bold text-primary">
                  {plan.features?.custom ? "Sob consulta" : Number(plan.price || 0).toLocaleString("pt-BR", { style: "currency", currency: plan.currency || "BRL" })}
                </div>
                <div className="text-sm text-muted-foreground">
                  {plan.features?.custom ? "Preço combinado com cada cliente" : plan.billing_period === "yearly"
                    ? `por ano (${(Number(plan.price || 0) / 12).toLocaleString("pt-BR", { style: "currency", currency: plan.currency || "BRL" })}/mês)`
                    : t('common.perMonth')}
                </div>
              </div>

              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{t('common.users')}:</span>
                  <span className="font-medium">{plan.max_users ?? "Ilimitados"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Atendimentos por mês:</span>
                  <span className="font-medium">{plan.max_tickets ? Number(plan.max_tickets).toLocaleString("pt-BR") : "Ilimitados"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{t('common.connections')}:</span>
                  <span className="font-medium">{plan.features?.num_connections ?? "Ilimitadas"}</span>
                </div>
              </div>

              {plan.features?.modules && (
                <div className="space-y-1">
                  <div className="text-sm font-medium">{t('common.resources')}:</div>
                  <div className="flex flex-wrap gap-1">
                    {ALL_MODULES.filter((m) => plan.features.modules[m.key]).map((m) => (
                      <span key={m.key} className="text-xs px-2 py-1 bg-primary/10 text-primary rounded">{m.label}</span>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex gap-2 pt-4">
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1"
                  onClick={() => handleEdit(plan)}
                >
                  <Edit className="w-4 h-4 mr-1" />
                  {t('common.edit')}
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => handleDeleteClick(plan)}
                >
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <PlanDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        plan={selectedPlan}
        onSuccess={fetchPlans}
      />

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('common.confirmDelete')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('plans.deleteConfirm')} "{planToDelete?.name}"? {t('plans.deleteWarning')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground">
              {t('common.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}