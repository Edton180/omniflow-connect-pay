import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import tailwindcss from "@tailwindcss/vite";
import path from "path";

// A interface é compilada para public/build e servida pelo Laravel.
// Em desenvolvimento (npm run dev), as chamadas /api e /files vão para o
// Laravel em http://127.0.0.1:8000 (php artisan serve).
export default defineConfig(({ command }) => ({
  base: command === "build" ? "/build/" : "/",
  publicDir: false,
  server: {
    host: "::",
    port: 8080,
    proxy: {
      "/api": "http://127.0.0.1:8000",
      "/files": "http://127.0.0.1:8000",
      "/up": "http://127.0.0.1:8000",
    },
  },
  build: {
    outDir: "public/build",
    emptyOutDir: true,
    manifest: true,
  },
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));
