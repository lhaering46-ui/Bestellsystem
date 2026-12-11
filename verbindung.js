// Verbindung Gast-Handy <-> Tablet an der Kasse über PeerJS (braucht peerjs.min.js davor).
// Die Kasse wartet unter einem festen Code (steht im QR-Code), das Handy wählt und wählt neu, bis es klappt.
const VORSATZ = 'bestell-';
const LAENGE = 8; // lang, weil niemand ihn abtippt: erschwert Spaßbestellungen von außen
const ZEICHEN = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // ohne 0 O 1 I L
const PING_MS = 5000;  // Handy meldet sich so oft bei der Kasse
const TOT_MS = 15000;  // so lange ohne Antwort gilt die Verbindung als tot (z. B. Funkloch)

// Beweis der echten Kasse: Die Kasse hat ein Schlüsselpaar (ECDSA P-256). Nur der Fingerabdruck des öffentlichen Teils steht im QR-Code (Parameter k).
// Das Handy schickt eine Zufallszahl, die Kasse unterschreibt sie, das Handy prüft Fingerabdruck und Unterschrift.
const ABDRUCK_FORM = /^[A-Za-z0-9_-]{22}$/;
const KURVE = { name: 'ECDSA', namedCurve: 'P-256' };
const SIGNATUR = { name: 'ECDSA', hash: 'SHA-256' };
const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (t) => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const beweisText = (zahl) => new TextEncoder().encode('bestellsystem-kasse:' + zahl);
// Fingerabdruck = die ersten 16 Byte von SHA-256 des rohen öffentlichen Schlüssels (base64url), 22 Zeichen
async function abdruckVon(oeffentlich) {
  return b64((await crypto.subtle.digest('SHA-256', unb64(oeffentlich))).slice(0, 16));
}
async function schluesselpaarErzeugen() {
  const paar = await crypto.subtle.generateKey(KURVE, true, ['sign', 'verify']);
  const oeffentlich = b64(await crypto.subtle.exportKey('raw', paar.publicKey));
  return { privat: await crypto.subtle.exportKey('jwk', paar.privateKey), oeffentlich, abdruck: await abdruckVon(oeffentlich) };
}
// Antwort der Kasse auf { typ: 'beweis?', zahl }
async function beweisSchreiben(paar, zahl) {
  const key = await crypto.subtle.importKey('jwk', paar.privat, KURVE, false, ['sign']);
  return { typ: 'beweis', oeffentlich: paar.oeffentlich, unterschrift: b64(await crypto.subtle.sign(SIGNATUR, key, beweisText(zahl))) };
}
// Handy: stimmt die Antwort d zum Fingerabdruck aus dem QR-Code? Kaputte Daten ergeben false.
async function beweisPruefen(abdruck, zahl, d) {
  try {
    if (typeof d?.oeffentlich !== 'string' || typeof d.unterschrift !== 'string' || (await abdruckVon(d.oeffentlich)) !== abdruck) return false;
    const key = await crypto.subtle.importKey('raw', unb64(d.oeffentlich), KURVE, false, ['verify']);
    return await crypto.subtle.verify(SIGNATUR, key, unb64(d.unterschrift), beweisText(zahl));
  } catch { return false; }
}

function neuerCode() {
  const zufall = crypto.getRandomValues(new Uint8Array(LAENGE));
  return Array.from(zufall, (z) => ZEICHEN[z % ZEICHEN.length]).join('');
}

// Kasse: gibt den Code zurück, meldet die Zahl der verbundenen Handys und Nachrichten.
// beiNachricht(d, antworte, verbindung): antworte(x) schickt nur an das Handy, das d geschickt hat; verbindung erkennt angemeldete Geräte wieder.
// abdruck (Fingerabdruck für die QR-Codes) ist null, bis das Schlüsselpaar da ist; bereit liefert ihn als Promise. Links und QR-Codes erst danach bauen.
// beiBelegt(true): der Kassen-Code ist seit über 20 s woanders belegt; beiBelegt(false): wieder frei.
function koppelKasse({ beiStatus, beiNachricht, beiBelegt }) {
  // Eigene Namen: Würstchenwürfeln liegt auf derselben Adresse und nutzt 'koppelCode'.
  let code = localStorage.getItem('kassenCode');
  if (!code || code.length !== LAENGE) localStorage.setItem('kassenCode', (code = neuerCode()));
  // 'kassenSchluessel': { privat (JWK), oeffentlich, abdruck }. Fehlt er oder ist er kaputt, wird er neu erzeugt (der Kassen-Code bleibt).
  let paar = null;
  const schluesselBereit = (async () => {
    let s = null;
    try {
      s = JSON.parse(localStorage.getItem('kassenSchluessel'));
      if (!(s?.privat && s.oeffentlich && (await abdruckVon(s.oeffentlich)) === s.abdruck)) s = null;
    } catch { s = null; }
    if (!s) localStorage.setItem('kassenSchluessel', JSON.stringify((s = await schluesselpaarErzeugen())));
    return (paar = s);
  })();
  const handys = new Map(); // Verbindung -> Zeitpunkt der letzten Meldung
  let peer, belegtSeit = 0, belegt = false;

  const setzeStatus = () => beiStatus(handys.size);
  const weg = (v) => { if (handys.delete(v)) setzeStatus(); };
  function start() {
    peer = new Peer(VORSATZ + code);
    peer.on('open', () => { // angemeldet: ab jetzt erreichbar, auch mit 0 Handys
      belegtSeit = 0;
      if (belegt) { belegt = false; beiBelegt?.(false); }
      setzeStatus();
    });
    peer.on('error', (e) => {
      // Nach dem Neuladen hält der Server den Code noch kurz für den alten Besuch. Hält es länger an, sitzt jemand anderes darauf.
      if (e.type === 'unavailable-id') {
        belegtSeit ||= Date.now();
        if (!belegt && Date.now() - belegtSeit > 20000) { belegt = true; beiBelegt?.(true); }
        peer.destroy(); setTimeout(start, 2000);
      }
      else if (e.type === 'network' || e.type === 'server-error' || e.type === 'socket-error') setTimeout(() => peer.disconnected && !peer.destroyed && peer.reconnect(), 3000);
    });
    peer.on('disconnected', () => setTimeout(() => !peer.destroyed && peer.reconnect(), 3000));
    peer.on('connection', (neu) => {
      neu.on('open', () => { handys.set(neu, Date.now()); setzeStatus(); });
      neu.on('data', (d) => {
        handys.set(neu, Date.now());
        if (d.typ === 'ping') neu.send({ typ: 'pong' });
        else if (d.typ === 'beweis?') { // das Handy will wissen, ob das hier die echte Kasse ist
          if (typeof d.zahl === 'string' && d.zahl.length <= 64) schluesselBereit.then((p) => beweisSchreiben(p, d.zahl)).then((a) => neu.open && neu.send(a)).catch(() => {});
        } else beiNachricht(d, (x) => neu.open && neu.send(x), neu);
      });
      neu.on('close', () => weg(neu));
    });
  }
  start();
  setInterval(() => {
    for (const [v, zuletzt] of handys) if (Date.now() - zuletzt > TOT_MS) { v.close(); weg(v); }
  }, 2000);
  return {
    code,
    get abdruck() { return paar?.abdruck ?? null; },
    bereit: schluesselBereit.then((p) => p.abdruck),
    senden: (d) => handys.forEach((_, v) => v.open && v.send(d)),
  };
}

// Handy: verbinden(code, abdruck) startet das Wählen, senden(daten) schickt an die Kasse.
// Verbunden (beiStatus(true)) gilt erst, wenn die Kasse ihren Beweis geliefert hat. Bis dahin wird alles andere ignoriert und nichts gesendet.
// Stimmt der Beweis nicht (eine falsche Kasse): beiFalsch(), danach wie sonst neu versuchen.
function koppelHandy({ beiStatus, beiNachricht, beiFalsch }) {
  let code = null, abdruck = null, zahl = null, peer = null, verbindung = null, offen = false, zuletzt = 0, versuchSeit = 0, timer = null;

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
      v.on('open', () => v.send({ typ: 'beweis?', zahl: (zahl = b64(crypto.getRandomValues(new Uint8Array(16)))) })); // kommt keine Antwort, greift die Zeitüberschreitung unten
      v.on('data', async (d) => {
        if (!offen) {
          if (d?.typ !== 'beweis' || !zahl) return;
          const z = zahl;
          zahl = null; // nur eine Antwort zählt
          const ok = await beweisPruefen(abdruck, z, d);
          if (verbindung !== v) return;
          if (!ok) { beiFalsch?.(); return ende(); }
          offen = true; zuletzt = Date.now(); beiStatus(true);
          return;
        }
        zuletzt = Date.now();
        if (d.typ !== 'pong') beiNachricht?.(d);
      });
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
    verbinden(neuerCodeText, neuerAbdruck) {
      code = neuerCodeText.trim().toUpperCase();
      abdruck = ABDRUCK_FORM.test(neuerAbdruck) ? neuerAbdruck : null;
      if (peer) peer.destroy(), (peer = verbindung = null), offen && ((offen = false), beiStatus(false));
      clearTimeout(timer);
      if (code.length === LAENGE && abdruck) versuche(); else code = null;
      return code;
    },
    senden: (d) => offen && verbindung.send(d),
  };
}

if (typeof module !== 'undefined') module.exports = { abdruckVon, schluesselpaarErzeugen, beweisSchreiben, beweisPruefen, ABDRUCK_FORM }; // Node-Test; im Browser sind die Namen global
