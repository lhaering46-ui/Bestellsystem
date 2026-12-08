// Bestellungen: Das Tablet prüft jede Bestellung vom Handy gegen die eigene Karte und rechnet die Preise selbst.
// stand = { naechsteNummer, liste } steht am Tablet im localStorage unter 'bestellStand'.

function leererStand() {
  return { naechsteNummer: 1, liste: [] };
}

// daten kommt vom Handy und ist nicht vertrauenswürdig: { id, tisch, posten: [{ id, sorte?, anzahl }] }.
// Gibt { bestellung } oder { fehler } (deutscher Text fürs Handy) zurück. Ändert stand nur bei Erfolg.
function bestellungAnnehmen(daten, karte, stand, jetzt = Date.now()) {
  if (!daten || typeof daten.id !== 'string' || !daten.id || daten.id.length > 40) return { fehler: 'Ungültige Bestellung.' };
  const alt = stand.liste.find((b) => b.id === daten.id);
  if (alt) return { bestellung: alt }; // nach Verbindungsabbruch erneut gesendet: keine zweite Nummer
  const tisch = String(daten.tisch ?? '');
  if (!/^\d{1,3}$/.test(tisch)) return { fehler: 'Ungültiger Tisch.' };
  if (!Array.isArray(daten.posten) || !daten.posten.length || daten.posten.length > 50) return { fehler: 'Die Bestellung ist leer.' };
  const artikel = new Map(karte.kategorien.flatMap((k) => k.artikel.map((a) => [a.id, { ...a, kat: k.id }])));
  const posten = [];
  for (const p of daten.posten) {
    const a = artikel.get(p?.id);
    const sorte = p?.sorte || undefined; // fehlend, null und '' heißen: keine Sorte
    const hatSorten = a?.sorten?.length > 0;
    if (!a || (!hatSorten && sorte !== undefined)) return { fehler: 'Ein Artikel ist nicht mehr auf der Karte.' };
    if (hatSorten && sorte === undefined) return { fehler: 'Bitte bei „' + a.name + '“ eine Sorte wählen.' };
    if (hatSorten && !a.sorten.includes(sorte)) return { fehler: '„' + String(sorte).slice(0, 40) + '“ gibt es bei „' + a.name + '“ nicht mehr.' };
    if (posten.some((x) => x.id === a.id && x.sorte === sorte)) return { fehler: 'Ein Artikel ist nicht mehr auf der Karte.' };
    if (!Number.isInteger(p.anzahl) || p.anzahl < 1 || p.anzahl > 99) return { fehler: 'Ungültige Anzahl bei „' + a.name + '“.' };
    if (a.aus) return { fehler: '„' + a.name + '“ ist leider ausverkauft.' };
    posten.push({ id: a.id, ...(sorte && { sorte }), name: sorte ? a.name + ': ' + sorte : a.name, kat: a.kat, preis: a.preis, anzahl: p.anzahl }); // kat: für Geräte, die nur ihre Kategorien zeigen
  }
  const summe = posten.reduce((s, p) => s + p.preis * p.anzahl, 0);
  const bestellung = { id: daten.id, nummer: stand.naechsteNummer++, tisch, zeit: jetzt, posten, summe, status: 'neu' };
  stand.liste.push(bestellung);
  return { bestellung };
}

// Erlaubte Wechsel: erledigt und abgelehnt sind Endstände.
const WECHSEL = { neu: ['erledigt', 'abgelehnt'] };

// Gibt die geänderte Bestellung zurück, oder null (unbekannte ID, Wechsel nicht erlaubt, z. B. doppelter Tipp).
function statusSetzen(stand, id, status) {
  const b = stand.liste.find((x) => x.id === id);
  if (!b || !WECHSEL[b.status]?.includes(status)) return null;
  b.status = status;
  return b;
}

// Ein Gerät mit Kategorien-Auswahl (z. B. Küche) meldet seinen Teil fertig. Die Bestellung bleibt offen (b.fertig = Kategorie-ids).
// Gibt die geänderte Bestellung zurück, oder null (unbekannte ID, nicht mehr offen, kats keine Liste ganzer Zahlen).
function teilFertig(stand, id, kats) {
  const b = stand.liste.find((x) => x.id === id);
  if (!b || b.status !== 'neu' || !Array.isArray(kats) || !kats.length || kats.length > 50 || !kats.every(Number.isInteger)) return null;
  b.fertig = [...new Set([...(b.fertig || []), ...kats])];
  return b;
}

if (typeof module !== 'undefined') module.exports = { leererStand, bestellungAnnehmen, statusSetzen, teilFertig }; // Node-Test; im Browser sind die Namen global
