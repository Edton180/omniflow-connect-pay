import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";

// As telas são carregadas sob demanda. Depois de uma atualização do sistema, os arquivos
// antigos deixam de existir: recarrega a página uma vez para buscar a versão nova.
window.addEventListener("vite:preloadError", (event) => {
  const key = "omniflow:reload-after-update";
  const last = Number(sessionStorage.getItem(key) || 0);
  if (Date.now() - last > 30_000) {
    sessionStorage.setItem(key, String(Date.now()));
    event.preventDefault();
    window.location.reload();
  }
});

createRoot(document.getElementById("root")!).render(<App />);
