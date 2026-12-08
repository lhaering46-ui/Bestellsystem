const test = require('node:test');
const assert = require('node:assert');
const { leereKarte, preisLesen, preisText, mengeLesen, sortenLesen, neueKategorie, neuerArtikel, verschiebe, karteLesen, beispielKarte } = require('./karte');

test('Preis lesen: Komma, Punkt, Euro-Zeichen, ungültig', () => {
  assert.deepStrictEqual(['2,50', '2.5', '2', ' 3,05 € ', '0', '0,1', '12,99'].map(preisLesen), [250, 250, 200, 305, 0, 10, 1299]);
  for (const falsch of ['', 'abc', '-1', '2,555', '2,', ',5', '1.000,00']) assert.strictEqual(preisLesen(falsch), null, falsch);
});

test('Menge lesen: 0 bis 99, leer = 0, Unsinn = alter Wert', () => {
  assert.deepStrictEqual(['5', ' 7 ', '0', '007', '99', '150', '99999999999999999999', '', '  '].map((t) => mengeLesen(t, 4)), [5, 7, 0, 7, 99, 99, 99, 0, 0]);
  for (const falsch of ['abc', '-3', '2,5', '1 5', '5x']) assert.strictEqual(mengeLesen(falsch, 4), 4, falsch);
});

test('Sorten lesen: trimmen, Leere und Doppelte raus, Kürzung, höchstens 20', () => {
  assert.deepStrictEqual(sortenLesen('Bier, Radler , ,Cola-Bier, bier'), ['Bier', 'Radler', 'Cola-Bier']);
  assert.deepStrictEqual(sortenLesen(''), []);
  assert.deepStrictEqual(sortenLesen(' , ,'), []);
  assert.strictEqual(sortenLesen('x'.repeat(60))[0].length, 40);
  assert.strictEqual(sortenLesen(Array.from({ length: 30 }, (_, i) => 'S' + i).join(',')).length, 20);
});

test('Preis anzeigen', () => {
  assert.deepStrictEqual([250, 5, 0, 1299].map(preisText), ['2,50', '0,05', '0,00', '12,99']);
  assert.strictEqual(preisLesen(preisText(305)), 305);
});

test('Nummern bleiben eindeutig, auch nach Löschen', () => {
  const k = leereKarte();
  const getraenke = neueKategorie(k, 'Getränke');
  const cola = neuerArtikel(k, getraenke, 'Cola', 250);
  getraenke.artikel.splice(0, 1);
  const bier = neuerArtikel(k, getraenke, 'Bier', 300);
  assert.notStrictEqual(bier.id, cola.id);
  assert.notStrictEqual(bier.id, getraenke.id);
  assert.strictEqual(bier.aus, false);
});

test('Verschieben, am Rand passiert nichts', () => {
  const l = ['a', 'b', 'c'];
  verschiebe(l, 0, -1); assert.deepStrictEqual(l, ['a', 'b', 'c']);
  verschiebe(l, 0, 1); assert.deepStrictEqual(l, ['b', 'a', 'c']);
  verschiebe(l, 2, -1); assert.deepStrictEqual(l, ['b', 'c', 'a']);
  verschiebe(l, 2, 1); assert.deepStrictEqual(l, ['b', 'c', 'a']);
});

test('Sicherung: speichern und wieder laden ergibt dieselbe Karte', () => {
  const k = leereKarte();
  const essen = neueKategorie(k, 'Essen');
  neuerArtikel(k, essen, 'Bratwurst', 350).aus = true;
  const geladen = karteLesen(JSON.stringify(k));
  assert.deepStrictEqual(geladen, k);
  // Neue Nummer nach dem Laden kollidiert nicht mit vorhandenen
  assert.strictEqual(neuerArtikel(geladen, geladen.kategorien[0], 'Pommes', 300).id, 3);
});

test('Sorten überleben Speichern und Laden, alte Karte ohne Sorten lädt', () => {
  const k = leereKarte();
  const g = neueKategorie(k, 'Getränke');
  assert.deepStrictEqual(neuerArtikel(k, g, 'Wasser', 100).sorten, []);
  neuerArtikel(k, g, 'Bier', 300).sorten = ['Bier', 'Radler'];
  assert.deepStrictEqual(karteLesen(JSON.stringify(k)), k);
  assert.deepStrictEqual(karteLesen(JSON.stringify(k)).kategorien[0].artikel[1].sorten, ['Bier', 'Radler']);
  const alt = { naechsteId: 3, kategorien: [{ id: 1, name: 'Essen', artikel: [{ id: 2, name: 'Wurst', preis: 350, aus: false }] }] };
  assert.deepStrictEqual(karteLesen(JSON.stringify(alt)).kategorien[0].artikel[0].sorten, []);
  alt.kategorien[0].artikel[0].sorten = ['A,B', 'a']; // Komma darf nie in einer Sorte bleiben
  assert.deepStrictEqual(karteLesen(JSON.stringify(alt)).kategorien[0].artikel[0].sorten, ['A', 'B']);
});

test('Sicherung: kaputte Dateien werden abgelehnt', () => {
  const gut = { naechsteId: 3, kategorien: [{ id: 1, name: 'Essen', artikel: [{ id: 2, name: 'Wurst', preis: 350, aus: false }] }] };
  const mit = (aendern) => { const k = structuredClone(gut); aendern(k); return JSON.stringify(k); };
  assert.throws(() => karteLesen('kein json'), /keine Karte/);
  assert.throws(() => karteLesen('null'), /beschädigt/);
  assert.throws(() => karteLesen('{}'), /beschädigt/);
  assert.throws(() => karteLesen(mit((k) => { k.kategorien[0].artikel[0].preis = 3.5; })), /Preis/);
  assert.throws(() => karteLesen(mit((k) => { k.kategorien[0].artikel[0].preis = -1; })), /Preis/);
  assert.throws(() => karteLesen(mit((k) => { k.kategorien[0].artikel[0].id = 1; })), /doppelt/);
  assert.throws(() => karteLesen(mit((k) => { delete k.kategorien[0].artikel[0].name; })), /Namen/);
  assert.throws(() => karteLesen(mit((k) => { k.kategorien[0].artikel[0].sorten = 'Radler'; })), /Sorten bei „Wurst“/);
  assert.throws(() => karteLesen(mit((k) => { k.kategorien[0].artikel[0].sorten = ['Radler', 5]; })), /Sorten/);
  // Falsche naechsteId in der Datei wird korrigiert
  assert.strictEqual(karteLesen(mit((k) => { k.naechsteId = 1; })).naechsteId, 3);
});

test('Beispielkarte ist eine gültige Karte mit Artikeln', () => {
  const k = beispielKarte();
  assert.deepStrictEqual(karteLesen(JSON.stringify(k)), k);
  assert.strictEqual(k.kategorien.length, 2);
  assert.ok(k.kategorien.every((kat) => kat.artikel.length > 0));
});
