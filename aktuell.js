// GitHub Pages lässt jede Datei 10 Minuten zwischenspeichern, auch beim Klick auf den alten Link.
// Darum fragt jede Seite die aktuelle Versionsnummer (version.txt, immer frisch) und lädt sich mit
// ?v=<Nummer> neu, wenn die Adresse eine andere trägt. Lokal und ohne Netz gibt es keine version.txt, dann passiert nichts.
(async () => {
  try {
    const r = await fetch('version.txt?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) return;
    const neu = (await r.text()).trim();
    const u = new URL(location.href);
    if (/^\d+$/.test(neu) && u.searchParams.get('v') !== neu) { u.searchParams.set('v', neu); location.replace(u); }
  } catch {}
})();
