// Búsqueda de actualizaciones al arrancar en la carcasa Tauri
// (docs/app-investigation.md §5: «Tauri usa su updater»). El plugin
// updater se registra en Rust solo en escritorio y aquí se entra
// únicamente en runtime Tauri (lo garantiza quien llama, en main.ts);
// los paquetes del plugin se importan de forma diferida para que la
// build web y la carcasa Capacitor ni los carguen.
//
// Sin UI propia: si hay actualización, se descarga, se instala y la
// app se relanza (el patrón de la referencia del plugin). Cualquier
// fallo — sin red, sin release, firma inválida — se traga en
// silencio: no hay actualización disponible es el caso normal y la
// comprobación jamás debe romper el arranque.
export async function checkForUpdatesOnStartup(): Promise<void> {
  try {
    const { check } = await import("@tauri-apps/plugin-updater");
    const update = await check();
    if (!update) return;
    await update.downloadAndInstall();
    const { relaunch } = await import("@tauri-apps/plugin-process");
    await relaunch();
  } catch {
    // La app sigue con la versión instalada.
  }
}
