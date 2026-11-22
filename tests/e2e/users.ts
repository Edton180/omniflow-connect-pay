/* Contas criadas pelo database/seeders/E2eSeeder.php (senha demo12345). */
export type Role = "superAdmin" | "tenantAdmin" | "agent";

export const USERS: Record<Role, { email: string; password: string; name: string }> = {
  superAdmin: { email: "admin@demo.omniflow", password: "demo12345", name: "Kaik Braz" },
  tenantAdmin: { email: "gestor@demo.omniflow", password: "demo12345", name: "Gestora da Loja" },
  agent: { email: "atendente@demo.omniflow", password: "demo12345", name: "Mariana Alves" },
};

export const authFile = (role: Role) => `tests/e2e/.auth/${role}.json`;
