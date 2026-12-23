// Der Kartenstapel: Jede Gattung ist eine Karte, und so hoch, wie man sie sieht,
// ist ihr Anteil. Antippen zieht die Karte heraus, die Gattung fällt aus.

import { aufzaehlen, ausfallSatz, ganz, prozent, stapelTeilen } from "./rechnen.js";
import { BLATTFORMEN } from "./blattformen.js";
import { el, svg, symbol } from "./dom.js";

/** Gattungen mit eigener Kartenfarbe; alle anderen sind sandfarben. */
const FARBIG = new Set(["Tilia", "Acer", "Quercus", "Platanus", "Aesculus", "Fraxinus", "Betula", "Robinia",
  "Corylus", "Carpinus", "Ulmus", "Prunus"]);

export const farbe = (botanisch) => (FARBIG.has(botanisch) ? `k-${botanisch}` : "k-andere");

/** Das Blatt einer Gattung. Wer keine eigene Zeichnung hat, bekommt ein schlichtes Blatt. */
export function laub(botanisch) {
  const [umriss, adern] = BLATTFORMEN[botanisch] ?? BLATTFORMEN.andere;
  return svg("svg", { class: "laub", viewBox: "0 0 200 200", "aria-hidden": "true" },
    svg("path", { class: "laub-umriss", d: umriss }),
    adern && svg("path", { class: "laub-adern", d: adern }));
}

/** Rundes Schildchen mit Blatt, für die Zeilen einer Liste. */
export const scheibe = (botanisch) => el("span", { class: `scheibe ${farbe(botanisch)}` }, laub(botanisch));

const baeume = (menge) => `${ganz(menge)} ${menge === 1 ? "Baum" : "Bäume"}`;

/** Macht aus einem Baum-Mix die Karten: häufige Gattungen einzeln, der Rest zusammen. */
function kartenBilden(mix, gattungen, wahl) {
  const { summe, eigene, rest } = stapelTeilen(mix, wahl);
  const karten = eigene.map(([nr, menge]) =>
    ({ nr, menge, name: gattungen[nr].mehrzahl, botanisch: gattungen[nr].botanisch, dazu: baeume(menge) }));
  if (rest.menge) {
    karten.push({ nr: null, menge: rest.menge, name: "Alle anderen", botanisch: "andere", dazu: `${baeume(rest.menge)} aus ${rest.gattungen} Gattungen` });
  }
  return { summe, karten };
}

/** Die Vorderseite einer Karte. */
const vorderseite = ({ name, botanisch, menge, dazu }, summe, stellen) =>
  el("span", { class: "karte-bild" },
    laub(botanisch),
    el("span", { class: "karte-text" },
      el("span", { class: "karte-name" }, name), " ",
      el("span", { class: "karte-wert" }, prozent(menge, summe, stellen)), " ",
      el("span", { class: "karte-menge" }, dazu)));

/** Ein kleiner Stapel nur zum Ansehen. */
export function stapelBild(mix, gattungen) {
  const { summe, karten } = kartenBilden(mix, gattungen, { abProzent: 7.5 });
  return el("ul", { class: "stapel klein", "--letzte": (100 * karten.at(-1).menge) / summe }, karten.map((karte) =>
    el("li", { class: `karte ${farbe(karte.botanisch)}`, "--anteil": (100 * karte.menge) / summe },
      vorderseite(karte.nr === null ? { ...karte, name: "Andere" } : karte, summe, 0))));
}

/**
 * Baut Stapel und Meldung. `beiAusfall` bekommt die Nummer der Gattung, die
 * zuletzt ausgefallen ist, oder null.
 */
export function stapelBauen({ mix, gattungen, stellen = 0, beiAusfall = () => {} }) {
  const { summe, karten } = kartenBilden(mix, gattungen);
  const weg = new Set();
  const titel = el("strong");
  const satz = el("span");
  const zurueck = el("button", { type: "button", class: "meldung-zurueck", "aria-label": "Alle Karten zurücklegen", disabled: true }, symbol("zurueck"));
  const bild = el("span", { class: "meldung-bild" }, laub(karten[0].botanisch));

  function melden() {
    const fehlend = karten.filter((karte) => weg.has(karte));
    const namen = fehlend.map((karte, i) => (karte.nr === null && i ? "alle anderen" : karte.name));
    titel.textContent = !fehlend.length ? "Was wäre, wenn?"
      : fehlend.length < 3 ? `${aufzaehlen(namen)} fallen aus`
        : `${fehlend.length} von ${karten.length} Karten fallen aus`;
    satz.textContent = fehlend.length
      ? ausfallSatz(fehlend.reduce((s, karte) => s + karte.menge, 0), summe)
      : "Karte antippen, dann fällt die Gattung aus.";
    bild.replaceChildren(laub((fehlend.at(-1) ?? karten[0]).botanisch));
    zurueck.disabled = !fehlend.length;
  }

  const knoepfe = karten.map((karte) => {
    const knopf = el("button", { type: "button", class: `karte ${farbe(karte.botanisch)}`, "aria-pressed": "false", "--anteil": (100 * karte.menge) / summe },
      el("span", { class: "karte-luecke", "aria-hidden": "true" }, el("span", {}, `${karte.name} zurücklegen`)),
      vorderseite(karte, summe, stellen));
    knopf.addEventListener("click", () => {
      const faellt = !weg.delete(karte);
      if (faellt) weg.add(karte);
      knopf.setAttribute("aria-pressed", String(faellt));
      melden();
      beiAusfall([...weg].at(-1)?.nr ?? null);
    });
    return knopf;
  });

  zurueck.addEventListener("click", () => {
    weg.clear();
    for (const knopf of knoepfe) knopf.setAttribute("aria-pressed", "false");
    melden();
    beiAusfall(null);
    knoepfe[0].focus({ preventScroll: true });
  });

  melden();
  return [
    el("div", { class: "meldung" }, bild, el("p", { "aria-live": "polite" }, titel, " ", satz), zurueck),
    el("div", { class: "stapel", role: "group", "aria-label": "Gattung ausfallen lassen", "--letzte": (100 * karten.at(-1).menge) / summe }, knoepfe),
  ];
}
