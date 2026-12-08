const test = require('node:test');
const assert = require('node:assert');
const { leereKarte, neueKategorie, neuerArtikel } = require('./karte');
const { leererStand, bestellungAnnehmen, statusSetzen, teilFertig } = require('./bestellungen');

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
  const g = karte.kategorien[0];
  const { bestellung, fehler } = bestellungAnnehmen({ id: 'a', tisch: '5', posten: [{ id: bier.id, anzahl: 2, preis: 1 }, { id: cola.id, anzahl: 1 }] }, karte, stand, 1000);
  assert.strictEqual(fehler, undefined);
  assert.deepStrictEqual(bestellung, {
    id: 'a', nummer: 1, tisch: '5', zeit: 1000, status: 'neu', summe: 850,
    posten: [{ id: bier.id, name: 'Bier', kat: g.id, preis: 300, anzahl: 2 }, { id: cola.id, name: 'Cola', kat: g.id, preis: 250, anzahl: 1 }],
  });
});

test('Nummern laufen hoch, doppelt gesendet gibt keine zweite Nummer', () => {
  const { karte, bier, stand } = beispiel();
  const d = { id: 'x', tisch: '5', posten: [{ id: bier.id, anzahl: 1 }] };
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
    { id: 'g2', tisch: 'theke', posten: p(bier.id, 1) },
    { id: 'g3', tisch: '1234', posten: p(bier.id, 1) },
    { id: 'h', tisch: '5', posten: [] },
    { id: 'i', tisch: '5' },
    { tisch: '5', posten: p(bier.id, 1) },
    null,
  ];
  for (const d of falsch) assert.ok(bestellungAnnehmen(d, karte, stand).fehler, JSON.stringify(d));
  assert.match(bestellungAnnehmen(falsch[0], karte, stand).fehler, /Wurst.*ausverkauft/);
  assert.deepStrictEqual(stand, leererStand());
});

test('Sorten: Sorte nötig, muss auf der Karte stehen, bei Artikeln ohne Sorten verboten', () => {
  const { karte, bier, cola, stand } = beispiel();
  bier.sorten = ['Bier', 'Radler'];
  const fehler = (posten) => bestellungAnnehmen({ id: 'z' + Math.random(), tisch: '5', posten }, karte, stand).fehler;
  assert.match(fehler([{ id: bier.id, anzahl: 1 }]), /Bitte bei „Bier“ eine Sorte wählen\./);
  assert.match(fehler([{ id: bier.id, sorte: '', anzahl: 1 }]), /Sorte wählen/);
  assert.match(fehler([{ id: bier.id, sorte: 'Cola-Bier', anzahl: 1 }]), /„Cola-Bier“ gibt es bei „Bier“ nicht mehr\./);
  assert.match(fehler([{ id: bier.id, sorte: 'radler', anzahl: 1 }]), /nicht mehr/); // genau wie auf der Karte
  assert.match(fehler([{ id: bier.id, sorte: 5, anzahl: 1 }]), /nicht mehr/);
  assert.ok(fehler([{ id: bier.id, sorte: 'x'.repeat(100), anzahl: 1 }]).length < 80); // Text gekürzt
  assert.match(fehler([{ id: cola.id, sorte: 'Radler', anzahl: 1 }]), /nicht mehr auf der Karte/);
  assert.match(fehler([{ id: bier.id, sorte: 'Radler', anzahl: 1 }, { id: bier.id, sorte: 'Radler', anzahl: 2 }]), /nicht mehr auf der Karte/);
  assert.deepStrictEqual(stand, leererStand());
  // ohne Sorten sind fehlend, null und '' in Ordnung
  for (const sorte of [undefined, null, '']) assert.ok(bestellungAnnehmen({ id: 'o' + sorte, tisch: '5', posten: [{ id: cola.id, sorte, anzahl: 1 }] }, karte, stand).bestellung);
});

test('Sorten: zwei Sorten desselben Artikels in einer Bestellung, Name und Summe stimmen', () => {
  const { karte, bier, cola, stand } = beispiel();
  bier.sorten = ['Bier', 'Radler'];
  const { bestellung, fehler } = bestellungAnnehmen({ id: 'a', tisch: '5', posten: [
    { id: bier.id, sorte: 'Radler', anzahl: 2 }, { id: bier.id, sorte: 'Bier', anzahl: 3 }, { id: cola.id, anzahl: 1 },
  ] }, karte, stand, 1000);
  assert.strictEqual(fehler, undefined);
  assert.deepStrictEqual(bestellung.posten, [
    { id: bier.id, sorte: 'Radler', name: 'Bier: Radler', kat: karte.kategorien[0].id, preis: 300, anzahl: 2 },
    { id: bier.id, sorte: 'Bier', name: 'Bier: Bier', kat: karte.kategorien[0].id, preis: 300, anzahl: 3 },
    { id: cola.id, name: 'Cola', kat: karte.kategorien[0].id, preis: 250, anzahl: 1 },
  ]);
  assert.strictEqual(bestellung.summe, 1750);
});

test('Status: neu → erledigt oder abgelehnt, Endstände bleiben, Unbekanntes ändert nichts', () => {
  const { karte, bier, stand } = beispiel();
  const id = (n) => bestellungAnnehmen({ id: n, tisch: '5', posten: [{ id: bier.id, anzahl: 1 }] }, karte, stand).bestellung.id;
  id('a'); id('b'); id('c');
  assert.strictEqual(statusSetzen(stand, 'a', 'fertig'), null); // gibt es nicht mehr
  assert.strictEqual(statusSetzen(stand, 'a', 'erledigt').status, 'erledigt');
  assert.strictEqual(statusSetzen(stand, 'a', 'erledigt'), null); // doppelter Tipp
  assert.strictEqual(statusSetzen(stand, 'c', 'abgelehnt').status, 'abgelehnt');
  for (const s of ['neu', 'fertig', 'erledigt', 'abgelehnt']) {
    assert.strictEqual(statusSetzen(stand, 'a', s), null);
    assert.strictEqual(statusSetzen(stand, 'c', s), null);
  }
  assert.strictEqual(statusSetzen(stand, 'zzz', 'erledigt'), null);
  assert.strictEqual(statusSetzen(stand, 'b', 'quatsch'), null);
  assert.deepStrictEqual(stand.liste.map((b) => b.status), ['erledigt', 'neu', 'abgelehnt']);
});

test('Kategorie wird je Posten gespeichert (für Geräte mit Kategorien-Auswahl)', () => {
  const { karte, bier, stand } = beispiel();
  const essen = neueKategorie(karte, 'Essen');
  const brot = neuerArtikel(karte, essen, 'Brot', 200);
  const { bestellung } = bestellungAnnehmen({ id: 'k', tisch: '1', posten: [{ id: bier.id, anzahl: 1 }, { id: brot.id, anzahl: 1 }] }, karte, stand);
  assert.deepStrictEqual(bestellung.posten.map((p) => p.kat), [karte.kategorien[0].id, essen.id]);
});

test('teilFertig: ergänzt ohne Doppelte, Bestellung bleibt offen, Unsinn und Endstände ändern nichts', () => {
  const { karte, bier, stand } = beispiel();
  const neu = (id) => bestellungAnnehmen({ id, tisch: '5', posten: [{ id: bier.id, anzahl: 1 }] }, karte, stand).bestellung;
  neu('a'); neu('b');
  assert.deepStrictEqual(teilFertig(stand, 'a', [2]).fertig, [2]);
  assert.deepStrictEqual(teilFertig(stand, 'a', [2, 3, 3]).fertig, [2, 3]);
  assert.strictEqual(stand.liste[0].status, 'neu');
  assert.strictEqual(teilFertig(stand, 'zzz', [1]), null);
  for (const k of [undefined, null, 5, 'x', [], ['1'], [1.5], [NaN], [null], [1, 'a'], Array(51).fill(1)]) assert.strictEqual(teilFertig(stand, 'b', k), null, JSON.stringify(k));
  assert.strictEqual(stand.liste[1].fertig, undefined);
  statusSetzen(stand, 'a', 'erledigt');
  assert.strictEqual(teilFertig(stand, 'a', [4]), null); // Endstand
  assert.deepStrictEqual(stand.liste[0].fertig, [2, 3]);
});
