// Reine Rechenfunktionen ohne Zugriff auf die Seite.
// Getestet in tests/rechnen.test.mjs.

const ganzeZahl = new Intl.NumberFormat("de-DE");
const eineStelle = new Intl.NumberFormat("de-DE", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/** 150148 → „150.148“ */
export const ganz = (zahl) => ganzeZahl.format(zahl);

/** 2.7 → „2,7“ */
const komma = (zahl) => eineStelle.format(zahl);

/** Anteil als Text, mit geschütztem Leerzeichen: „34,7 %“ */
export function prozent(teil, summe, stellen = 0) {
  const wert = summe ? (100 * teil) / summe : 0;
  if (stellen === 0 && wert > 0 && wert < 0.5) return "unter 1\u00a0%";
  return `${stellen ? komma(wert) : ganz(Math.round(wert))}\u00a0%`;
}

/** Zeigt so viele Stellen, dass ein Wert knapp neben einer Grenze nicht so aussieht, als läge er genau darauf. */
function nebenGrenze(wert, grenzen) {
  let stellen = 1;
  while (stellen < 3 && !grenzen.includes(wert) && grenzen.includes(Number(wert.toFixed(stellen)))) stellen += 1;
  return new Intl.NumberFormat("de-DE", { minimumFractionDigits: stellen, maximumFractionDigits: stellen }).format(wert);
}

/** Faktor der Ampel als Text: 4.71 → „4,7“, aber 3.014 → „3,01“, denn über 3 beginnt Rot. */
export const faktorText = (faktor) => nebenGrenze(faktor, [1, 2, 3]);

/** Anteil neben seiner Grenze: 30.03 % bei der Grenze 30 → „30,03 %“ */
export const anteilText = (teil, summe, grenze) => `${nebenGrenze((100 * teil) / summe, [grenze])}\u00a0%`;

/** Macht aus [gattung, anzahl, gattung, anzahl, …] eine Liste von Paaren. */
export function paare(flach) {
  const liste = [];
  for (let i = 0; i < flach.length; i += 2) liste.push([flach[i], flach[i + 1]]);
  return liste;
}

/**
 * Teilt einen Baum-Mix für den Kartenstapel auf: Häufige Gattungen bekommen eine
 * eigene Karte, der Rest teilt sich eine. Ist der Rest nur eine Gattung, bekommt
 * auch sie ihre eigene.
 */
export function stapelTeilen(mix, { hoechstens = 6, abProzent = 4.5 } = {}) {
  const alle = paare(mix);
  const summe = alle.reduce((s, [, menge]) => s + menge, 0);
  const eigene = alle.filter(([, menge], i) => i === 0 || (i < hoechstens && menge * 100 >= abProzent * summe));
  const rest = alle.slice(eigene.length);
  if (rest.length === 1) eigene.push(rest.pop());
  return { summe, eigene, rest: { gattungen: rest.length, menge: rest.reduce((s, [, menge]) => s + menge, 0) } };
}

/** Was fehlt, wenn `fehlend` von `summe` Bäumen ausfallen? */
export function ausfallSatz(fehlend, summe) {
  if (fehlend === summe) return "Dann steht hier kein Straßenbaum mehr.";
  const fehlt = (zahl) => (zahl === 1 ? "fehlt" : "fehlen");
  if (summe < 100) return `${fehlend} von ${summe} Bäumen ${fehlt(fehlend)}.`;
  const vonHundert = Math.round((100 * fehlend) / summe);
  const anfang = vonHundert ? `${vonHundert} von 100 Bäumen ${fehlt(vonHundert)}` : "Nicht einmal einer von 100 Bäumen fehlt";
  return `${anfang}, insgesamt ${ganz(fehlend)}.`;
}

/** Zählt Wörter auf: „Linden, Ahorne und Eichen“ */
export function aufzaehlen(woerter) {
  if (woerter.length < 2) return woerter.join("");
  return `${woerter.slice(0, -1).join(", ")} und ${woerter.at(-1)}`;
}

// --- Größere Gebiete ------------------------------------------------------------

/**
 * Bezirke und Bezirksregionen mit den Nummern ihrer Kieze. Welcher Kiez wohin
 * gehört, steckt vorn in der Nummer des Planungsraums: 08 10 03 11.
 */
export function gebieteBilden({ bezirke, regionen, raeume }) {
  const kieze = (anfang) => raeume.flatMap((raum, nr) => (raum.id.startsWith(anfang) ? [nr] : []));
  return [
    ...bezirke.map((name, nr) => {
      const id = raeume.find((raum) => raum.bezirk === nr).id.slice(0, 2);
      return { art: "bezirk", id, name, bezirk: nr, nummern: kieze(id) };
    }),
    ...regionen.map(({ id, name, bezirk }) => ({ art: "region", id, name, bezirk, nummern: kieze(id) })),
  ];
}

// --- Karte ----------------------------------------------------------------------

/** Nächster Punkt in einer Himmelsrichtung, für die Pfeiltasten. */
export function nachbar(punkte, von, richtung) {
  const [dx, dy] = { links: [-1, 0], rechts: [1, 0], hoch: [0, -1], runter: [0, 1] }[richtung];
  const [x, y] = punkte[von];
  let bester = von;
  let kosten = Infinity;
  punkte.forEach(([px, py], i) => {
    const vor = (px - x) * dx + (py - y) * dy;
    const seitlich = Math.abs((px - x) * dy) + Math.abs((py - y) * dx);
    if (i === von || vor <= 0 || seitlich > vor * 1.5) return;
    const wert = vor + seitlich * 1.5;
    if (wert < kosten) [bester, kosten] = [i, wert];
  });
  return bester;
}

/** Klassen für die Karte „Anteil einer Gattung“, in Prozent. Bei 20 liegt die Grenze. */
export const ANTEIL_KLASSEN = [5, 10, 20, 40, 60, 100];

export function anteilKlasse(teil, summe) {
  return ANTEIL_KLASSEN.findIndex((bis) => teil * 100 <= bis * summe);
}

// --- Kennzahlen für die Texte der Seite -------------------------------------------

/**
 * Alle Zahlen, die in den festen Texten vorkommen. Die Seite setzt sie beim
 * Laden ein; ein Test vergleicht sie mit den Zahlen im HTML.
 */
export function kennzahlen({ raeume, regionen, stand, berlin }) {
  const bewertet = raeume.filter((r) => r.stufe > 0);
  const vergleichbar = raeume.filter((r) => r.alt.stufe > 0 && r.neu.stufe > 0);
  const naeher = vergleichbar.filter((r) => r.neu.faktor < r.alt.faktor).length;
  const anteil = ({ gattung, n }) => gattung[1] / n;
  const gerissen = (r) => r.art[1] * 10 > r.n && r.gattung[1] * 5 > r.n && r.familie[1] * 10 > r.n * 3;
  const anteile = (name, teil) => ({
    [`${name}_art`]: prozent(teil.art[1], teil.n, 1),
    [`${name}_gattung`]: prozent(teil.gattung[1], teil.n, 1),
    [`${name}_familie`]: prozent(teil.familie[1], teil.n, 1),
  });
  const zahlen = Object.fromEntries(
    Object.entries({
      eintraege: stand.eintraege,
      baeume: berlin.n,
      linden: berlin.gattung[1],
      kieze: raeume.length,
      bewertet: bewertet.length,
      grau: raeume.length - bewertet.length,
      gruen: bewertet.filter((r) => r.stufe === 1).length,
      alle_drei: bewertet.filter(gerissen).length,
      neue: berlin.neu.n,
      vergleichbar: vergleichbar.length,
      naeher,
      weiter: vergleichbar.length - naeher,
      naeher_gattung: vergleichbar.filter((r) => anteil(r.neu) < anteil(r.alt)).length,
      regionen: regionen.length,
      ohne_baumangabe: stand.ohne_baumangabe,
      nur_gattung: berlin.nur_gattung,
      unsicher: bewertet.filter((r) => r.stufe_hoechstens > r.stufe).length,
      ausserhalb: stand.ausserhalb,
      ohne_strassenname: stand.ohne_strassenname,
    }).map(([name, zahl]) => [name, ganz(zahl)]),
  );
  return { ...zahlen, ...anteile("alt", berlin.alt), ...anteile("neu", berlin.neu) };
}
