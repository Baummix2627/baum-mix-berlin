// Lädt die Ergebnisse der Auswertung und gibt ihnen sprechende Namen.

import { gebieteBilden } from "./rechnen.js";

async function json(pfad) {
  const antwort = await fetch(pfad);
  if (!antwort.ok) throw new Error(`${pfad}: ${antwort.status}`);
  return antwort.json();
}

/** Die Ampel. Die Stufe selbst berechnet die Auswertung (skripte/baummix.py). */
export const STUFEN = [
  { farbe: "Grau", wort: "zu wenige Bäume", legende: "weniger als 50 Bäume, kein Urteil" },
  { farbe: "Grün", wort: "vielfältig", legende: "hält alle drei Grenzen ein" },
  { farbe: "Gelb", wort: "etwas einseitig", legende: "bis doppelt so viel wie empfohlen" },
  { farbe: "Orange", wort: "einseitig", legende: "bis dreimal so viel wie empfohlen" },
  { farbe: "Rot", wort: "sehr einseitig", legende: "mehr als dreimal so viel wie empfohlen" },
];

// Beide Dateien schon beim Einlesen dieses Moduls anfordern, nicht erst, wenn alles andere da ist.
const unterwegs = Promise.all([json("daten/raeume.json"), json("daten/karte.json")]);
unterwegs.catch(() => {}); // einen Fehler meldet erst laden()

export async function laden() {
  const [roh, karte] = await unterwegs;
  const daten = {
    ...roh,
    karte,
    gattungen: roh.gattungen.map(([botanisch, einzahl, mehrzahl, familie]) => ({
      botanisch, einzahl, mehrzahl, familie,
    })),
    arten: roh.arten.map(([botanisch, deutsch, gattung]) => ({ botanisch, deutsch, gattung })),
    familien: roh.familien.map(([botanisch, deutsch]) => ({ botanisch, deutsch })),
  };
  daten.raumNr = new Map(daten.raeume.map((raum, nr) => [raum.id, nr]));
  daten.gebiete = gebieteBilden(daten);
  return daten;
}

/** Eine Zeile aus strassen.json mit Feldnamen und der Zahl ihrer Bäume. */
export const strasseLesen = ([kennung, name, bezirke, neu, mix, arten, raeume]) => ({
  kennung, name, bezirke, neu, mix, arten, raeume,
  n: mix.reduce((summe, wert, i) => summe + (i % 2 ? wert : 0), 0),
});

let geholt;

/** Die Straßen (rund 200 KB) kommen erst, wenn jemand sucht. */
export function strassen() {
  geholt ??= json("daten/strassen.json")
    .then(({ strassen }) => strassen.map(strasseLesen))
    .catch((fehler) => {
      geholt = undefined; // beim nächsten Versuch neu laden
      throw fehler;
    });
  return geholt;
}
