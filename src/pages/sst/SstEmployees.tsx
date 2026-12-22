/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Segurança do Trabalho › Funcionários de todas as empresas atendidas.
 */
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmployeeTable } from "@/components/sst/EmployeeTable";
import { HardHat } from "lucide-react";

export default function SstEmployees() {
  return (
    <AppLayout>
      <div className="p-4 md:p-8 space-y-6 max-w-6xl mx-auto">
        <PageHeader icon={HardHat} title="Funcionários" description="Trabalhadores das empresas atendidas, com setor, cargo e GHE." />
        <EmployeeTable />
      </div>
    </AppLayout>
  );
}
