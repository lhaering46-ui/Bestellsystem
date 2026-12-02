// Gemeinsam für Laptop und Handy: Bildschirm anlassen und Vollbild.
let sperre;
async function wachBleiben() {
  try { sperre = await navigator.wakeLock.request('screen'); } catch {} // nicht überall verfügbar
}
wachBleiben();
// Die Sperre geht beim Verlassen der Seite verloren, darum neu holen.
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && wachBleiben());

// Immer Vollbild. Der Browser erlaubt es nur nach einem Tipp, darum ruft jede Seite das bei jedem Tipp auf. hochkant = Handy.
async function vollbild(hochkant) {
  if (document.fullscreenElement) return;
  try {
    await document.documentElement.requestFullscreen();
    if (hochkant) await screen.orientation.lock('portrait'); // geht nur im Vollbild, Android Chrome
  } catch {}
}
