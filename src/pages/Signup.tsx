import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { Zap } from "lucide-react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { validateCNPJCPF, validatePasswordStrength, sanitizeText } from "@/lib/security";
import { PasswordStrengthIndicator } from "@/components/auth/PasswordStrengthIndicator";
import { lovable } from "@/integrations/lovable/index";

const signupSchema = z.object({
  email: z.string().email("Email inválido").min(1, "Email é obrigatório"),
  password: z.string().min(8, "Senha deve ter no mínimo 8 caracteres")
    .refine((pwd) => {
      const validation = validatePasswordStrength(pwd);
      return validation.valid;
    }, {
      message: "Senha fraca. Deve conter maiúsculas, minúsculas, números e caracteres especiais"
    }),
  fullName: z.string().min(2, "Nome deve ter no mínimo 2 caracteres").max(100, "Nome muito longo"),
  companyName: z.string().min(2, "Nome da empresa é obrigatório").max(100, "Nome muito longo"),
  cnpjCpf: z.string().min(11, "CPF/CNPJ é obrigatório")
    .refine((doc) => validateCNPJCPF(doc), {
      message: "CPF/CNPJ inválido"
    }),
  address: z.string().min(5, "Endereço completo é obrigatório").max(200, "Endereço muito longo"),
  city: z.string().min(2, "Cidade é obrigatória").max(100, "Cidade muito longa"),
  state: z.string().length(2, "Estado deve ter 2 caracteres (UF)"),
  zipCode: z.string().min(8, "CEP é obrigatório"),
  planId: z.string().min(1, "Selecione um plano"),
});

const Signup = () => {
  const [formData, setFormData] = useState({
    email: "",
    password: "",
    fullName: "",
    companyName: "",
    cnpjCpf: "",
    address: "",
    city: "",
    state: "",
    zipCode: "",
    planId: "",
  });
  const [loading, setLoading] = useState(false);
  const [plans, setPlans] = useState<any[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const navigate = useNavigate();
  const { signUp, user } = useAuth();
  const { toast } = useToast();

  useEffect(() => {
    if (user) {
      navigate("/dashboard");
    }
    loadPlans();
  }, [user, navigate]);

  const loadPlans = async () => {
    try {
      const { data, error } = await supabase
        .from("plans")
        .select("*")
        .eq("is_active", true)
        .order("price");

      if (error) throw error;
      setPlans(data || []);
    } catch (error: any) {
      console.error("Error loading plans:", error);
    }
  };

  const handleChange = (field: string, value: string) => {
    setFormData({ ...formData, [field]: value });
    // Clear error for this field
    if (errors[field]) {
      setErrors({ ...errors, [field]: "" });
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrors({});

    try {
      // Sanitizar inputs
      const sanitizedData = {
        ...formData,
        fullName: sanitizeText(formData.fullName),
        companyName: sanitizeText(formData.companyName),
        cnpjCpf: formData.cnpjCpf.replace(/\D/g, ''), // Remove não-numéricos
        address: sanitizeText(formData.address),
        city: sanitizeText(formData.city),
      };

      // Validate input
      const validatedData = signupSchema.parse(sanitizedData);

      // Create auth user
      const { data: authData, error: authError } = await signUp(
        validatedData.email,
        validatedData.password,
        validatedData.fullName
      );

      if (authError) throw authError;

      // Create tenant with additional info
      const { data: tenant, error: tenantError } = await supabase
        .from("tenants")
        .insert({
          name: validatedData.companyName,
          slug: validatedData.companyName.toLowerCase().replace(/\s+/g, "-"),
          cnpj_cpf: validatedData.cnpjCpf,
          address: validatedData.address,
          city: validatedData.city,
          state: validatedData.state,
          zip_code: validatedData.zipCode,
          plan_id: validatedData.planId,
          subscription_status: "trial",
          is_active: true,
        })
        .select()
        .single();

      if (tenantError) throw tenantError;

      // Assign user to tenant as admin
      if (authData.user && tenant) {
        await supabase.from("user_roles").insert({
          user_id: authData.user.id,
          tenant_id: tenant.id,
          role: "tenant_admin",
        });

        await supabase.from("profiles").update({
          tenant_id: tenant.id,
        }).eq("id", authData.user.id);
      }

      toast({
        title: "Cadastro realizado!",
        description: "Sua conta foi criada com sucesso.",
      });
      navigate("/dashboard");
    } catch (error) {
      if (error instanceof z.ZodError) {
        const fieldErrors: Record<string, string> = {};
        error.errors.forEach((err) => {
          if (err.path[0]) {
            fieldErrors[err.path[0] as string] = err.message;
          }
        });
        setErrors(fieldErrors);
      } else {
        toast({
          title: "Erro ao criar conta",
          description: error instanceof Error ? error.message : "Erro desconhecido",
          variant: "destructive",
        });
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen gradient-hero flex items-center justify-center p-4">
      <div className="w-full max-w-2xl">
        <div className="text-center mb-6">
          <div className="inline-flex items-center gap-2 mb-4">
            <div className="w-12 h-12 rounded-xl gradient-primary flex items-center justify-center shadow-glow">
              <Zap className="w-6 h-6 text-white" />
            </div>
            <span className="text-2xl font-bold">OmniFlow</span>
          </div>
        </div>

        <Card className="border-border/50 shadow-xl">
          <CardHeader>
            <CardTitle>Criar Nova Conta</CardTitle>
            <CardDescription>
              Preencha os dados para começar sua experiência
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSignUp} className="space-y-6">
              {/* Dados Pessoais */}
              <div className="space-y-4">
                <h3 className="font-semibold text-sm">Dados Pessoais</h3>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="fullName">Nome Completo *</Label>
                    <Input
                      id="fullName"
                      value={formData.fullName}
                      onChange={(e) => handleChange("fullName", e.target.value)}
                      placeholder="Seu nome"
                    />
                    {errors.fullName && <p className="text-sm text-destructive">{errors.fullName}</p>}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="email">Email *</Label>
                    <Input
                      id="email"
                      type="email"
                      value={formData.email}
                      onChange={(e) => handleChange("email", e.target.value)}
                      placeholder="seu@email.com"
                    />
                    {errors.email && <p className="text-sm text-destructive">{errors.email}</p>}
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="password">Senha *</Label>
                  <Input
                    id="password"
                    type="password"
                    value={formData.password}
                    onChange={(e) => handleChange("password", e.target.value)}
                    placeholder="Mínimo 8 caracteres"
                  />
                  <PasswordStrengthIndicator password={formData.password} />
                  {errors.password && <p className="text-sm text-destructive">{errors.password}</p>}
                </div>
              </div>

              {/* Dados da Empresa */}
              <div className="space-y-4 pt-4 border-t">
                <h3 className="font-semibold text-sm">Dados da Empresa</h3>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="companyName">Nome da Empresa *</Label>
                    <Input
                      id="companyName"
                      value={formData.companyName}
                      onChange={(e) => handleChange("companyName", e.target.value)}
                      placeholder="Minha Empresa LTDA"
                    />
                    {errors.companyName && <p className="text-sm text-destructive">{errors.companyName}</p>}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="cnpjCpf">CPF/CNPJ *</Label>
                    <Input
                      id="cnpjCpf"
                      value={formData.cnpjCpf}
                      onChange={(e) => handleChange("cnpjCpf", e.target.value)}
                      placeholder="00.000.000/0000-00"
                    />
                    {errors.cnpjCpf && <p className="text-sm text-destructive">{errors.cnpjCpf}</p>}
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="address">Endereço Completo *</Label>
                  <Input
                    id="address"
                    value={formData.address}
                    onChange={(e) => handleChange("address", e.target.value)}
                    placeholder="Rua, número, bairro"
                  />
                  {errors.address && <p className="text-sm text-destructive">{errors.address}</p>}
                </div>
                <div className="grid grid-cols-3 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="city">Cidade *</Label>
                    <Input
                      id="city"
                      value={formData.city}
                      onChange={(e) => handleChange("city", e.target.value)}
                      placeholder="São Paulo"
                    />
                    {errors.city && <p className="text-sm text-destructive">{errors.city}</p>}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="state">Estado (UF) *</Label>
                    <Input
                      id="state"
                      value={formData.state}
                      onChange={(e) => handleChange("state", e.target.value.toUpperCase())}
                      placeholder="SP"
                      maxLength={2}
                    />
                    {errors.state && <p className="text-sm text-destructive">{errors.state}</p>}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="zipCode">CEP *</Label>
                    <Input
                      id="zipCode"
                      value={formData.zipCode}
                      onChange={(e) => handleChange("zipCode", e.target.value)}
                      placeholder="00000-000"
                    />
                    {errors.zipCode && <p className="text-sm text-destructive">{errors.zipCode}</p>}
                  </div>
                </div>
              </div>

              {/* Seleção de Plano */}
              <div className="space-y-4 pt-4 border-t">
                <h3 className="font-semibold text-sm">Escolha seu Plano</h3>
                <div className="space-y-2">
                  <Label htmlFor="planId">Plano *</Label>
                  <Select value={formData.planId} onValueChange={(value) => handleChange("planId", value)}>
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione um plano" />
                    </SelectTrigger>
                    <SelectContent>
                      {plans.map((plan) => (
                        <SelectItem key={plan.id} value={plan.id}>
                          {plan.name} - R$ {plan.price}/{plan.billing_period === "monthly" ? "mês" : "ano"}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {errors.planId && <p className="text-sm text-destructive">{errors.planId}</p>}
                </div>
              </div>

              <div className="flex gap-2 pt-4">
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1"
                  onClick={() => navigate("/auth")}
                >
                  Voltar
                </Button>
                <Button type="submit" className="flex-1 gradient-primary" disabled={loading}>
                  {loading ? "Criando conta..." : "Criar Conta"}
                </Button>
              </div>

              <div className="relative my-2">
                <div className="absolute inset-0 flex items-center"><span className="w-full border-t" /></div>
                <div className="relative flex justify-center text-xs uppercase"><span className="bg-card px-2 text-muted-foreground">ou</span></div>
              </div>
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={async () => {
                  const { error } = await lovable.auth.signInWithOAuth("google", {
                    redirect_uri: window.location.origin,
                  });
                  if (error) toast({ title: "Erro ao conectar com Google", description: String(error), variant: "destructive" });
                }}
              >
                <svg className="h-4 w-4 mr-2" viewBox="0 0 24 24"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/></svg>
                Cadastrar com Google
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default Signup;
