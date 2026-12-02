const test = require('node:test');
const assert = require('node:assert');
const { leereKarte, neueKategorie, neuerArtikel } = require('./karte');
const { leererStand, bestellungAnnehmen } = require('./bestellungen');

function beispiel() {
  const karte = leereKarte();
  const g = neueKategorie(karte, 'Getränke');
  const bier = neuerArtikel(karte, g, 'Bier', 300);
  const cola = neuerArtikel(karte, g, 'Cola', 250);
  const wurst = neuerArtikel(karte, g, 'Wurst', 350);
  wurst.aus = true;
  return { karte, bier, cola, wurst, stand: leererStand() };
}

test('Preise und Summe rechnet das Tablet, Preise vom Handy zählen nicht', () => {
  const { karte, bier, cola, stand } = beispiel();
  const { bestellung, fehler } = bestellungAnnehmen({ id: 'a', tisch: '5', posten: [{ id: bier.id, anzahl: 2, preis: 1 }, { id: cola.id, anzahl: 1 }] }, karte, stand, 1000);
  assert.strictEqual(fehler, undefined);
  assert.deepStrictEqual(bestellung, {
    id: 'a', nummer: 1, tisch: '5', zeit: 1000, status: 'neu', summe: 850,
    posten: [{ id: bier.id, name: 'Bier', preis: 300, anzahl: 2 }, { id: cola.id, name: 'Cola', preis: 250, anzahl: 1 }],
  });
});

test('Nummern laufen hoch, doppelt gesendet gibt keine zweite Nummer', () => {
  const { karte, bier, stand } = beispiel();
  const d = { id: 'x', tisch: 'theke', posten: [{ id: bier.id, anzahl: 1 }] };
  assert.strictEqual(bestellungAnnehmen(d, karte, stand).bestellung.nummer, 1);
  assert.strictEqual(bestellungAnnehmen(d, karte, stand).bestellung.nummer, 1);
  assert.strictEqual(bestellungAnnehmen({ ...d, id: 'y' }, karte, stand).bestellung.nummer, 2);
  assert.strictEqual(stand.liste.length, 2);
});

test('Ausverkauft, unbekannt, falsche Anzahl, Tisch oder leer wird abgelehnt', () => {
  const { karte, bier, wurst, stand } = beispiel();
  const p = (id, anzahl) => [{ id, anzahl }];
  const falsch = [
    { id: 'a', tisch: '5', posten: p(wurst.id, 1) },
    { id: 'b', tisch: '5', posten: p(999, 1) },
    { id: 'c', tisch: '5', posten: p(bier.id, 0) },
    { id: 'd', tisch: '5', posten: p(bier.id, 1.5) },
    { id: 'e', tisch: '5', posten: p(bier.id, 100) },
    { id: 'f', tisch: '5', posten: [{ id: bier.id, anzahl: 1 }, { id: bier.id, anzahl: 1 }] },
    { id: 'g', tisch: '<b>', posten: p(bier.id, 1) },
    { id: 'h', tisch: '5', posten: [] },
    { id: 'i', tisch: '5' },
    { tisch: '5', posten: p(bier.id, 1) },
    null,
  ];
  for (const d of falsch) assert.ok(bestellungAnnehmen(d, karte, stand).fehler, JSON.stringify(d));
  assert.match(bestellungAnnehmen(falsch[0], karte, stand).fehler, /Wurst.*ausverkauft/);
  assert.deepStrictEqual(stand, leererStand());
});
