/*
 * Preparo dos testes: banco limpo com a demonstração e a sessão de cada perfil
 * (Super Admin, Admin da Empresa e Atendente) gravada em tests/e2e/.auth.
 */
import { chromium, type FullConfig } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { USERS, type Role, authFile } from "./users";

function artisan(args: string[]) {
  execFileSync("php", ["artisan", ...args], { stdio: "inherit", env: process.env });
}

export default async function globalSetup(config: FullConfig) {
  if (!existsSync("public/build/manifest.json")) {
    execFileSync("npm", ["run", "build"], { stdio: "inherit" });
  }
  if (!process.env.E2E_SKIP_SEED) {
    // Cria o banco de testes se ainda não existir (mesmo servidor e usuário do .env)
    execFileSync(
      "php",
      [
        "-r",
        `require 'vendor/autoload.php'; $app = require 'bootstrap/app.php'; $app->make(Illuminate\\Contracts\\Console\\Kernel::class)->bootstrap();
         $c = config('database.connections.mysql'); $db = $c['database'];
         if (! preg_match('/^[A-Za-z0-9_]+$/', $db)) { fwrite(STDERR, "nome de banco inválido\\n"); exit(1); }
         $pdo = new PDO("mysql:host={$c['host']};port={$c['port']}", $c['username'], $c['password']);
         $pdo->exec("CREATE DATABASE IF NOT EXISTS \`$db\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");`,
      ],
      { stdio: "inherit", env: process.env },
    );
    artisan(["config:clear", "-q"]);
    artisan(["migrate:fresh", "--force", "--seeder=E2eSeeder", "-q"]);
  }

  const baseURL = config.projects[0].use.baseURL as string;
  mkdirSync("tests/e2e/.auth", { recursive: true });
  const browser = await chromium.launch();
  for (const role of Object.keys(USERS) as Role[]) {
    const ctx = await browser.newContext({ baseURL, locale: "pt-BR" });
    const page = await ctx.newPage();
    await page.goto("/auth");
    await page.locator('input[type="email"]').first().fill(USERS[role].email);
    await page.locator('input[type="password"]').first().fill(USERS[role].password);
    await page.keyboard.press("Enter");
    await page.waitForURL((u) => !u.pathname.startsWith("/auth"), { timeout: 30_000 });
    await ctx.storageState({ path: authFile(role) });
    await ctx.close();
  }
  await browser.close();
}
