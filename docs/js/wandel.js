// Die Kurve „Anteil der Linden nach Jahrzehnt der Pflanzung“. Ein unsichtbarer
// Schieberegler liegt darüber: Ziehen, Tippen und Pfeiltasten wählen ein Jahrzehnt.

import { $, el, svg } from "./dom.js";
import { paare } from "./rechnen.js";

const OBEN = 60; // Prozent am oberen Rand

export function wandelZeigen(daten) {
  const linde = daten.gattungen.findIndex((g) => g.botanisch === "Tilia");
  const werte = daten.jahrzehnte.map(({ ab, n, mix }) => {
    const menge = paare(mix).find(([nr]) => nr === linde)?.[1] ?? 0;
    return { ab, anteil: (100 * menge) / n };
  });
  const x = (i) => (100 * (i + 0.5)) / werte.length;
  const y = (anteil) => 100 - (100 * anteil) / OBEN;

  const punkte = werte.map(({ anteil }, i) => `${x(i).toFixed(2)} ${y(anteil).toFixed(2)}`);
  const linie = `M${punkte.join("L")}`;
  const bild = $("#kurve-bild");
  const marke = el("span", { class: "kurve-marke", "aria-hidden": "true" });
  bild.prepend(
    svg("svg", { viewBox: "0 0 100 100", preserveAspectRatio: "none", "aria-hidden": "true" },
      svg("defs", {}, svg("linearGradient", { id: "verlauf", x1: 0, y1: 0, x2: 0, y2: 1 },
        svg("stop", { class: "verlauf-oben", offset: 0 }), svg("stop", { class: "verlauf-unten", offset: 1 }))),
      svg("path", { fill: "url(#verlauf)", d: `${linie}L${x(werte.length - 1)} 100L${x(0)} 100Z` }),
      svg("path", { class: "kurve-linie", d: linie })),
    marke,
  );
  bild.style.setProperty("--grenze", `${y(daten.regel.gattung)}%`);

  const zeilen = werte.map(({ ab, anteil }) =>
    el("li", {},
      el("span", { class: "zeit" }, String(ab), el("span", { class: "nur-vorlesen" }, "er: ")),
      el("span", { class: "wert" }, String(Math.round(anteil)), el("span", { class: "prozent" }, "\u00a0%"))));
  $("#jahrzehnte").replaceChildren(...zeilen);

  const regler = $("#kurve-regler");
  regler.max = werte.length - 1;
  function waehlen() {
    const i = Number(regler.value);
    const { ab, anteil } = werte[i];
    const text = `${Math.round(anteil)}\u00a0%`;
    $("#kurve-wert").textContent = text;
    $("#kurve-jahr").textContent = `der Straßenbäume aus den ${ab}er-Jahren sind Linden`;
    regler.setAttribute("aria-valuetext", `${ab}er-Jahre: ${text} Linden`);
    marke.style.setProperty("--x", `${x(i)}%`);
    marke.style.setProperty("--y", `${y(anteil)}%`);
    zeilen.forEach((zeile, nr) => zeile.classList.toggle("gewaehlt", nr === i));
  }
  // Mit der Maus reicht es, über die Kurve zu fahren.
  bild.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse" || e.buttons) return;
    const rahmen = bild.getBoundingClientRect();
    regler.value = Math.floor(((e.clientX - rahmen.left) / rahmen.width) * werte.length);
    waehlen();
  });
  regler.addEventListener("input", waehlen);
  regler.value = werte.length - 1;
  waehlen();
}
