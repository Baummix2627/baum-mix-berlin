// Die Bezirke im Vergleich: Wie viele Kieze sind rot, orange, gelb?

import { $, el } from "./dom.js";
import { STUFEN } from "./daten.js";

const REIHENFOLGE = [4, 3, 2, 1, 0]; // Rot steht links, so lassen sich die Balken gut vergleichen

/** Ein Balken aus [Stufe, Anzahl]-Paaren; kleine Stücke bleiben ohne Zahl. */
export const verteilung = (jeStufe) =>
  el("span", { class: "verteilung", "aria-hidden": "true" },
    jeStufe.filter(([, anzahl]) => anzahl).map(([stufe, anzahl]) =>
      el("span", { class: `s${stufe}`, "--n": anzahl }, anzahl > 2 ? String(anzahl) : "")));

export function bezirkeZeigen(daten, beiWahl) {
  const zeilen = daten.bezirke.map((name, nr) => {
    const anzahl = STUFEN.map((_, stufe) =>
      daten.raeume.filter((raum) => raum.bezirk === nr && raum.stufe === stufe).length);
    const bewertet = anzahl.slice(1).reduce((a, b) => a + b, 0);
    return { name, nr, anzahl, bewertet };
  });
  zeilen.sort((a, b) => b.anzahl[4] / b.bewertet - a.anzahl[4] / a.bewertet);

  $("#bezirke-liste").replaceChildren(...zeilen.map(({ name, nr, anzahl, bewertet }) => {
    const knopf = el("button", { type: "button", class: "verweis" }, name);
    knopf.addEventListener("click", () => beiWahl(nr));
    const rest = [3, 2, 1].filter((stufe) => anzahl[stufe])
      .map((stufe) => `${anzahl[stufe]} ${STUFEN[stufe].farbe.toLowerCase()}`).join(", ");
    return el("li", {},
      knopf,
      el("span", { class: "text" }, `${anzahl[4]} von ${bewertet} rot`,
        el("span", { class: "nur-vorlesen" }, `, ${rest}`)),
      verteilung(REIHENFOLGE.map((stufe) => [stufe, anzahl[stufe]])));
  }));
}
