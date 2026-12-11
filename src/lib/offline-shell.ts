/** Registra a cópia do app no aparelho (service worker) para abrir sem internet. */
export function registerOfflineShell() {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Sem a cópia, o app simplesmente precisa de internet para abrir.
    });
  });
}
