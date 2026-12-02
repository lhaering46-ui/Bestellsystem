// Die Karte: Kategorien mit Artikeln. Preise immer in Cent (ganze Zahlen), damit nie mit Kommazahlen gerechnet wird.
// Jede Kategorie und jeder Artikel hat eine feste Nummer (id), auf die sich später die Bestellungen beziehen.

function leereKarte() {
  return { naechsteId: 1, kategorien: [] };
}

// "2,50", "2.5", "2 €" -> 250. Ungültig oder negativ -> null.
function preisLesen(text) {
  const m = String(text).replace('€', '').trim().match(/^(\d+)(?:[.,](\d{1,2}))?$/);
  return m ? Number(m[1]) * 100 + Number((m[2] || '0').padEnd(2, '0')) : null;
}

// 250 -> "2,50" (ohne €, passt so auch ins Eingabefeld)
function preisText(cent) {
  return Math.floor(cent / 100) + ',' + String(cent % 100).padStart(2, '0');
}

function neueKategorie(karte, name) {
  const kat = { id: karte.naechsteId++, name, artikel: [] };
  karte.kategorien.push(kat);
  return kat;
}

function neuerArtikel(karte, kat, name, preis) {
  const art = { id: karte.naechsteId++, name, preis, aus: false };
  kat.artikel.push(art);
  return art;
}

// Tauscht liste[i] mit dem Nachbarn darüber (-1) oder darunter (+1). Am Rand passiert nichts.
function verschiebe(liste, i, richtung) {
  const j = i + richtung;
  if (j < 0 || j >= liste.length) return;
  [liste[i], liste[j]] = [liste[j], liste[i]];
}

// Text aus localStorage oder Sicherungsdatei -> geprüfte Karte. Wirft einen Fehler mit deutscher Meldung.
function karteLesen(text) {
  let k;
  try { k = JSON.parse(text); } catch { throw new Error('Die Datei ist keine Karte.'); }
  const fehler = (was) => { throw new Error('Die Karte ist beschädigt: ' + was); };
  if (!k || !Array.isArray(k.kategorien)) fehler('keine Kategorien');
  const ids = new Set();
  const pruefeId = (id) => {
    if (!Number.isInteger(id) || id < 1 || ids.has(id)) fehler('Nummer ' + id + ' doppelt oder ungültig');
    ids.add(id);
  };
  for (const kat of k.kategorien) {
    if (!kat || typeof kat.name !== 'string' || !Array.isArray(kat.artikel)) fehler('Kategorie ohne Namen oder Artikel');
    pruefeId(kat.id);
    for (const a of kat.artikel) {
      if (!a || typeof a.name !== 'string') fehler('Artikel ohne Namen');
      if (!Number.isInteger(a.preis) || a.preis < 0) fehler('Preis bei „' + a.name + '“');
      pruefeId(a.id);
    }
  }
  // Nur bekannte Felder übernehmen; die nächste Nummer immer selbst bestimmen, damit nie eine doppelt vergeben wird.
  return {
    naechsteId: Math.max(0, ...ids) + 1,
    kategorien: k.kategorien.map((kat) => ({
      id: kat.id, name: kat.name,
      artikel: kat.artikel.map((a) => ({ id: a.id, name: a.name, preis: a.preis, aus: a.aus === true })),
    })),
  };
}

if (typeof module !== 'undefined') module.exports = { leereKarte, preisLesen, preisText, neueKategorie, neuerArtikel, verschiebe, karteLesen }; // Node-Test; im Browser sind die Namen global
