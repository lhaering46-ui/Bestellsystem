// Nur der Krypto-Teil von verbindung.js (Beweis der echten Kasse). Das Verbinden selbst braucht den Browser.
const test = require('node:test');
const assert = require('node:assert/strict');
const { abdruckVon, schluesselpaarErzeugen, beweisSchreiben, beweisPruefen, ABDRUCK_FORM } = require('./verbindung.js');

test('Fingerabdruck hat 22 Zeichen und passt zur Form', async () => {
  const p = await schluesselpaarErzeugen();
  assert.equal(p.abdruck.length, 22);
  assert.match(p.abdruck, ABDRUCK_FORM);
  assert.equal(await abdruckVon(p.oeffentlich), p.abdruck);
});

test('Unterschreiben und Prüfen klappt', async () => {
  const p = await schluesselpaarErzeugen();
  const antwort = await beweisSchreiben(p, 'zufall123');
  assert.equal(antwort.typ, 'beweis');
  assert.equal(await beweisPruefen(p.abdruck, 'zufall123', antwort), true);
});

test('Andere Zahl: Unterschrift gilt nicht', async () => {
  const p = await schluesselpaarErzeugen();
  const antwort = await beweisSchreiben(p, 'zufall123');
  assert.equal(await beweisPruefen(p.abdruck, 'andere', antwort), false);
});

test('Fremder Schlüssel mit richtigem Abdruck der echten Kasse scheitert', async () => {
  const echt = await schluesselpaarErzeugen(), betrueger = await schluesselpaarErzeugen();
  const antwort = await beweisSchreiben(betrueger, 'z');
  assert.equal(await beweisPruefen(echt.abdruck, 'z', antwort), false);
});

test('Betrüger schickt den echten öffentlichen Schlüssel, unterschreibt aber mit seinem', async () => {
  const echt = await schluesselpaarErzeugen(), betrueger = await schluesselpaarErzeugen();
  const antwort = { ...(await beweisSchreiben(betrueger, 'z')), oeffentlich: echt.oeffentlich };
  assert.equal(await beweisPruefen(echt.abdruck, 'z', antwort), false);
});

test('Falscher Abdruck und kaputte Daten scheitern', async () => {
  const p = await schluesselpaarErzeugen();
  const antwort = await beweisSchreiben(p, 'z');
  assert.equal(await beweisPruefen('A'.repeat(22), 'z', antwort), false);
  assert.equal(await beweisPruefen(p.abdruck, 'z', { oeffentlich: '!!', unterschrift: 'x' }), false);
  assert.equal(await beweisPruefen(p.abdruck, 'z', { ...antwort, unterschrift: 5 }), false);
  assert.equal(await beweisPruefen(p.abdruck, 'z', null), false);
});
