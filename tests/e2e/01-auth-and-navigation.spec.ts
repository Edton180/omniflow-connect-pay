import { test, expect, as, open } from "./fixtures";
import { USERS } from "./users";
import { COMMON, ADMINS, TENANT_ADMIN_ONLY, SUPER_ADMIN_ONLY } from "./routes";

test.describe("login", () => {
  test("senha errada não entra e mostra o aviso", async ({ page }) => {
    await page.goto("/auth");
    await page.locator('input[type="email"]').first().fill(USERS.agent.email);
    await page.locator('input[type="password"]').first().fill("senha-errada");
    await page.keyboard.press("Enter");
    await expect(page.getByText(/inválid|incorret|erro/i).first()).toBeVisible();
    await expect(page).toHaveURL(/\/auth/);
  });

  test("idioma escolhido é baixado e aplicado na tela de login", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("omniflow_language", "en"));
    await page.goto("/auth");
    await expect(page.getByRole("button", { name: "Sign In" }).first()).toBeVisible();
  });

  test("visitante é mandado para o login", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/auth/);
  });

  for (const role of ["superAdmin", "tenantAdmin", "agent"] as const) {
    test(`${role} entra e sai`, async ({ page }) => {
      await page.goto("/auth");
      await page.locator('input[type="email"]').first().fill(USERS[role].email);
      await page.locator('input[type="password"]').first().fill(USERS[role].password);
      await page.keyboard.press("Enter");
      await page.waitForURL((u) => !u.pathname.startsWith("/auth"));
      const session = await page.request.get("/api/auth/session");
      expect(session.ok()).toBeTruthy();
      expect(JSON.stringify(await session.json())).toContain(USERS[role].email);
      // Sai como a tela faz: com o token CSRF do cookie
      const status = await page.evaluate(async () => {
        const m = document.cookie.match(/(?:^|; )XSRF-TOKEN=([^;]*)/);
        const r = await fetch("/api/auth/logout", {
          method: "POST",
          credentials: "same-origin",
          headers: { Accept: "application/json", "X-XSRF-TOKEN": m ? decodeURIComponent(m[1]) : "" },
        });
        return r.status;
      });
      expect(status).toBeLessThan(400);
      await page.goto("/dashboard");
      await expect(page).toHaveURL(/\/auth/);
    });
  }
});

test.describe("navegação do Atendente", () => {
  as("agent");
  for (const path of COMMON) {
    test(`abre ${path}`, async ({ page }) => {
      await open(page, path);
    });
  }
  test("não abre telas de administrador", async ({ page }) => {
    for (const path of ["/admin/tenants", "/api-tokens", "/tenant/settings", "/admin/saude"]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle").catch(() => undefined);
      expect(new URL(page.url()).pathname, `atendente abriu ${path}`).not.toBe(path);
    }
  });
});

test.describe("navegação do Admin da Empresa", () => {
  as("tenantAdmin");
  for (const path of [...COMMON, ...ADMINS, ...TENANT_ADMIN_ONLY]) {
    test(`abre ${path}`, async ({ page }) => {
      await open(page, path);
    });
  }
  test("não abre telas do Super Admin", async ({ page }) => {
    for (const path of ["/admin/tenants", "/admin/saude", "/admin/backup"]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle").catch(() => undefined);
      expect(new URL(page.url()).pathname, `admin da empresa abriu ${path}`).not.toBe(path);
    }
  });
});

test.describe("navegação do Super Admin", () => {
  as("superAdmin");
  for (const path of [...COMMON, ...ADMINS, ...SUPER_ADMIN_ONLY]) {
    test(`abre ${path}`, async ({ page }) => {
      await open(page, path);
    });
  }
});
