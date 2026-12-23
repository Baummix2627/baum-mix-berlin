// Alle Kieze als Tabelle: sortieren, nach Bezirk filtern, Kiez öffnen.

import { $, el } from "./dom.js";
import { ganz, prozent } from "./rechnen.js";
import { STUFEN } from "./daten.js";

const ANFANG = 20;

export function tabelleBauen(daten, beiWahl) {
  const { arten, gattungen, familien, bezirke } = daten;
  // null heißt: kein Urteil. Solche Kieze stehen beim Sortieren immer am Ende.
  const anteil = (teil, r) => (teil && r.stufe ? teil[1] / r.n : null);
  const mitAnteil = (name, teil, n) => (teil ? [el("b", {}, prozent(teil[1], n)), ` ${name}`] : "–");

  const spalten = [
    { titel: "Kiez", wert: (r) => r.name },
    { titel: "Ampel", zahl: true, wert: (r) => (r.stufe ? r.faktor : null),
      zelle: (r) => [el("span", { class: `punkt s${r.stufe}`, "aria-hidden": "true" }), r.stufe ? STUFEN[r.stufe].farbe : "ohne"] },
    { titel: "Häufigste Art", zahl: true, wert: (r) => anteil(r.art, r), zelle: (r) => mitAnteil(r.art && arten[r.art[0]].deutsch, r.art, r.n) },
    { titel: "Häufigste Gattung", zahl: true, wert: (r) => anteil(r.gattung, r), zelle: (r) => mitAnteil(r.gattung && gattungen[r.gattung[0]].mehrzahl, r.gattung, r.n) },
    { titel: "Häufigste Familie", zahl: true, wert: (r) => anteil(r.familie, r), zelle: (r) => mitAnteil(r.familie && familien[r.familie[0]].deutsch, r.familie, r.n) },
    { titel: "Bäume", zahl: true, rechts: true, wert: (r) => r.n, zelle: (r) => ganz(r.n) },
    { titel: `Neu seit ${daten.regel.neu_ab}`, zahl: true, rechts: true, wert: (r) => r.neu.n, zelle: (r) => ganz(r.neu.n) },
  ];

  let sortiert = 1;
  let absteigend = true;
  let alles = false;

  const zeilen = daten.raeume.map((raum, nr) => {
    const knopf = el("button", { type: "button", class: "verweis" }, raum.name);
    knopf.addEventListener("click", () => beiWahl(nr));
    return {
      raum,
      tr: el("tr", {}, spalten.map((spalte, i) =>
        i === 0 ? el("th", { scope: "row" }, knopf, el("small", {}, bezirke[raum.bezirk])) : el("td", { class: spalte.rechts && "rechts" }, spalte.zelle(raum)))),
    };
  });

  const koepfe = spalten.map((spalte, i) => {
    const knopf = el("button", { type: "button" }, spalte.titel);
    knopf.addEventListener("click", () => {
      absteigend = sortiert === i ? !absteigend : Boolean(spalte.zahl);
      sortiert = i;
      zeigen();
    });
    return el("th", { scope: "col", class: spalte.rechts && "rechts" }, knopf);
  });
  $("#tabelle thead").replaceChildren(el("tr", {}, koepfe));

  const wahl = $("#tabelle-bezirk");
  wahl.append(...bezirke.map((name, nr) => el("option", { value: nr }, name)));
  const mehr = $("#tabelle-mehr");
  const text = new Intl.Collator("de", { numeric: true });

  function zeigen() {
    const spalte = spalten[sortiert];
    koepfe.forEach((kopf, i) => {
      if (i === sortiert) kopf.setAttribute("aria-sort", absteigend ? "descending" : "ascending");
      else kopf.removeAttribute("aria-sort");
    });
    const passend = zeilen
      .filter(({ raum }) => wahl.value === "" || raum.bezirk === Number(wahl.value))
      .sort((a, b) => {
        const [x, y] = [spalte.wert(a.raum), spalte.wert(b.raum)];
        const richtung = spalte.zahl ? x - y : text.compare(x, y);
        return (x === null) - (y === null) || (absteigend ? -richtung : richtung) || text.compare(a.raum.name, b.raum.name);
      });
    const sichtbar = alles ? passend : passend.slice(0, ANFANG);
    $("#tabelle tbody").replaceChildren(...sichtbar.map(({ tr }) => tr));
    mehr.hidden = passend.length <= ANFANG;
    mehr.textContent = alles ? `Nur die ersten ${ANFANG} zeigen` : `Alle ${ganz(passend.length)} Kieze zeigen`;
    $("#tabelle-anzahl").textContent = `${ganz(sichtbar.length)} von ${ganz(passend.length)} Kiezen, sortiert nach ${spalte.titel}`;
  }

  wahl.addEventListener("change", zeigen);
  mehr.addEventListener("click", () => {
    alles = !alles;
    zeigen();
  });
  zeigen();

  return {
    /** Zeigt alle Kieze eines Bezirks. */
    bezirk(nr) {
      wahl.value = String(nr);
      alles = true;
      zeigen();
      $("#alle").scrollIntoView({ behavior: "instant", block: "start" });
      wahl.focus({ preventScroll: true });
    },
  };
}
