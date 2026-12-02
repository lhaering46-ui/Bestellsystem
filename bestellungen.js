// Bestellungen: Das Tablet prüft jede Bestellung vom Handy gegen die eigene Karte und rechnet die Preise selbst.
// stand = { naechsteNummer, liste } steht am Tablet im localStorage unter 'bestellStand'.

function leererStand() {
  return { naechsteNummer: 1, liste: [] };
}

// daten kommt vom Handy und ist nicht vertrauenswürdig: { id, tisch, posten: [{ id, anzahl }] }.
// Gibt { bestellung } oder { fehler } (deutscher Text fürs Handy) zurück. Ändert stand nur bei Erfolg.
function bestellungAnnehmen(daten, karte, stand, jetzt = Date.now()) {
  if (!daten || typeof daten.id !== 'string' || !daten.id || daten.id.length > 40) return { fehler: 'Ungültige Bestellung.' };
  const alt = stand.liste.find((b) => b.id === daten.id);
  if (alt) return { bestellung: alt }; // nach Verbindungsabbruch erneut gesendet: keine zweite Nummer
  const tisch = String(daten.tisch ?? '');
  if (tisch !== 'theke' && !/^\d{1,3}$/.test(tisch)) return { fehler: 'Ungültiger Tisch.' };
  if (!Array.isArray(daten.posten) || !daten.posten.length || daten.posten.length > 50) return { fehler: 'Die Bestellung ist leer.' };
  const artikel = new Map(karte.kategorien.flatMap((k) => k.artikel.map((a) => [a.id, a])));
  const posten = [];
  for (const p of daten.posten) {
    const a = artikel.get(p?.id);
    if (!a || posten.some((x) => x.id === a.id)) return { fehler: 'Ein Artikel ist nicht mehr auf der Karte.' };
    if (!Number.isInteger(p.anzahl) || p.anzahl < 1 || p.anzahl > 99) return { fehler: 'Ungültige Anzahl bei „' + a.name + '“.' };
    if (a.aus) return { fehler: '„' + a.name + '“ ist leider ausverkauft.' };
    posten.push({ id: a.id, name: a.name, preis: a.preis, anzahl: p.anzahl });
  }
  const summe = posten.reduce((s, p) => s + p.preis * p.anzahl, 0);
  const bestellung = { id: daten.id, nummer: stand.naechsteNummer++, tisch, zeit: jetzt, posten, summe, status: 'neu' };
  stand.liste.push(bestellung);
  return { bestellung };
}

// Erlaubte Wechsel: erledigt und abgelehnt sind Endstände.
const WECHSEL = { neu: ['fertig', 'erledigt', 'abgelehnt'], fertig: ['erledigt', 'abgelehnt'] };

// Gibt die geänderte Bestellung zurück, oder null (unbekannte ID, Wechsel nicht erlaubt, z. B. doppelter Tipp).
function statusSetzen(stand, id, status) {
  const b = stand.liste.find((x) => x.id === id);
  if (!b || !WECHSEL[b.status]?.includes(status)) return null;
  b.status = status;
  return b;
}

// Umsatz zählt nur, was bezahlt ist ('erledigt'). Name und Preis stammen aus der Bestellung, nie aus der heutigen Karte.
// Je Artikel und Preis eine Zeile (neuer Preis = zweite Zeile), beim Namen gewinnt der neueste.
function abrechnung(stand) {
  const zeilen = new Map();
  for (const b of stand.liste.filter((x) => x.status === 'erledigt')) {
    for (const p of b.posten) {
      const schluessel = p.id + ' ' + p.preis;
      const z = zeilen.get(schluessel) || { preis: p.preis, anzahl: 0, betrag: 0 };
      z.name = p.name;
      z.anzahl += p.anzahl;
      z.betrag += p.preis * p.anzahl;
      zeilen.set(schluessel, z);
    }
  }
  const verkauft = [...zeilen.values()].sort((a, b) => a.name.localeCompare(b.name, 'de') || a.preis - b.preis);
  return {
    verkauft,
    umsatz: verkauft.reduce((s, z) => s + z.betrag, 0),
    offen: stand.liste.filter((b) => b.status === 'neu' || b.status === 'fertig'),
    abgelehnt: stand.liste.filter((b) => b.status === 'abgelehnt'),
  };
}

if (typeof module !== 'undefined') module.exports = { leererStand, bestellungAnnehmen, statusSetzen, abrechnung }; // Node-Test; im Browser sind die Namen global
