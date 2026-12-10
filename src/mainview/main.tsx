import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/geist";
import "./index.css";
import App from "./App";
import { ConfirmProvider } from "@/components/ui/confirm";
import { installBackspaceNavigationGuard } from "@/lib/backspace-navigation";

import { api } from "@/lib/api";
import { getLocale, onSystemLanguageChange, subscribeLocale, syncDocumentLocale } from "@/lib/i18n/locale";

syncDocumentLocale();
// Serialize native updates so rapidly switching languages cannot leave an
// earlier locale applied. A headless browser has no tray or native menu.
let nativeLocaleSync = Promise.resolve();
const syncNativeLocale = () => {
  const locale = getLocale();
  nativeLocaleSync = nativeLocaleSync.then(() => api.syncNativeUiLocale(locale)).then(() => {}, () => {});
};
subscribeLocale(syncNativeLocale);
syncNativeLocale();
window.addEventListener("languagechange", onSystemLanguageChange);
installBackspaceNavigationGuard();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ConfirmProvider>
      <App />
    </ConfirmProvider>
  </StrictMode>,
);
