// Verbindung Gast-Handy <-> Tablet an der Kasse über PeerJS (braucht peerjs.min.js davor).
// Die Kasse wartet unter einem festen Code (steht im QR-Code), das Handy wählt und wählt neu, bis es klappt.
const VORSATZ = 'bestell-';
const LAENGE = 8; // lang, weil niemand ihn abtippt: erschwert Spaßbestellungen von außen
const ZEICHEN = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // ohne 0 O 1 I L
const PING_MS = 5000;  // Handy meldet sich so oft bei der Kasse
const TOT_MS = 15000;  // so lange ohne Antwort gilt die Verbindung als tot (z. B. Funkloch)

function neuerCode() {
  const zufall = crypto.getRandomValues(new Uint8Array(LAENGE));
  return Array.from(zufall, (z) => ZEICHEN[z % ZEICHEN.length]).join('');
}

// Kasse: gibt den Code zurück, meldet die Zahl der verbundenen Handys und Nachrichten.
// beiNachricht(d, antworte, verbindung): antworte(x) schickt nur an das Handy, das d geschickt hat; verbindung erkennt angemeldete Geräte wieder.
function koppelKasse({ beiStatus, beiNachricht }) {
  // Eigener Name: Würstchenwürfeln liegt auf derselben Adresse und nutzt 'koppelCode'.
  let code = localStorage.getItem('kassenCode');
  if (!code || code.length !== LAENGE) localStorage.setItem('kassenCode', (code = neuerCode()));
  const handys = new Map(); // Verbindung -> Zeitpunkt der letzten Meldung
  let peer;

  const setzeStatus = () => beiStatus(handys.size);
  const weg = (v) => { if (handys.delete(v)) setzeStatus(); };
  function start() {
    peer = new Peer(VORSATZ + code);
    peer.on('open', setzeStatus); // angemeldet: ab jetzt erreichbar, auch mit 0 Handys
    peer.on('error', (e) => {
      // Nach dem Neuladen hält der Server den Code noch kurz für den alten Besuch.
      if (e.type === 'unavailable-id') { peer.destroy(); setTimeout(start, 2000); }
      else if (e.type === 'network' || e.type === 'server-error' || e.type === 'socket-error') setTimeout(() => peer.disconnected && !peer.destroyed && peer.reconnect(), 3000);
    });
    peer.on('disconnected', () => setTimeout(() => !peer.destroyed && peer.reconnect(), 3000));
    peer.on('connection', (neu) => {
      neu.on('open', () => { handys.set(neu, Date.now()); setzeStatus(); });
      neu.on('data', (d) => {
        handys.set(neu, Date.now());
        if (d.typ === 'ping') neu.send({ typ: 'pong' });
        else beiNachricht(d, (x) => neu.open && neu.send(x), neu);
      });
      neu.on('close', () => weg(neu));
    });
  }
  start();
  setInterval(() => {
    for (const [v, zuletzt] of handys) if (Date.now() - zuletzt > TOT_MS) { v.close(); weg(v); }
  }, 2000);
  return { code, senden: (d) => handys.forEach((_, v) => v.open && v.send(d)) };
}

// Handy: verbinden(code) startet das Wählen, senden(daten) schickt an die Kasse.
function koppelHandy({ beiStatus, beiNachricht }) {
  let code = null, peer = null, verbindung = null, offen = false, zuletzt = 0, versuchSeit = 0, timer = null;

  function ende() { // alles wegwerfen, später neu versuchen
    if (offen) { offen = false; beiStatus(false); }
    if (peer) peer.destroy();
    peer = verbindung = null;
    clearTimeout(timer);
    if (code) timer = setTimeout(versuche, 3000);
  }
  function versuche() {
    if (!code || peer) return;
    versuchSeit = Date.now();
    const p = (peer = new Peer());
    p.on('error', () => peer === p && ende()); // z. B. peer-unavailable, solange die Kasse noch nicht da ist
    p.on('open', () => {
      const v = (verbindung = p.connect(VORSATZ + code, { reliable: true }));
      v.on('open', () => { offen = true; zuletzt = Date.now(); beiStatus(true); });
      v.on('data', (d) => { zuletzt = Date.now(); if (d.typ !== 'pong') beiNachricht?.(d); });
      v.on('close', () => verbindung === v && ende()); // alte Verbindungen dürfen die neue nicht beenden
    });
  }
  setInterval(() => {
    if (!code) return;
    if (offen) {
      verbindung.send({ typ: 'ping' });
      if (Date.now() - zuletzt > TOT_MS) ende();
    } else if (peer && Date.now() - versuchSeit > 10000) ende(); // Versuch hängt
  }, PING_MS);
  // Nach Displaysperre oder wiederkehrendem Netz sofort prüfen statt warten.
  const jetzt = () => { if (code && !offen && !peer) { clearTimeout(timer); versuche(); } };
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && jetzt());
  addEventListener('online', jetzt);

  return {
    verbinden(neuerCodeText) {
      code = neuerCodeText.trim().toUpperCase();
      if (peer) peer.destroy(), (peer = verbindung = null), offen && ((offen = false), beiStatus(false));
      clearTimeout(timer);
      if (code.length === LAENGE) versuche(); else code = null;
      return code;
    },
    senden: (d) => offen && verbindung.send(d),
  };
}
