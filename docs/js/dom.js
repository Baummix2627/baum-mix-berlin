// Kleine Helfer, um Elemente ohne HTML-Text zu bauen.

function bauen(knoten, merkmale, kinder) {
  for (const [name, wert] of Object.entries(merkmale)) {
    if (wert === null || wert === undefined || wert === false) continue;
    if (name.startsWith("--")) knoten.style.setProperty(name, wert);
    else knoten.setAttribute(name, wert === true ? "" : wert);
  }
  knoten.append(...kinder.flat().filter((kind) => kind !== null && kind !== undefined && kind !== false && kind !== ""));
  return knoten;
}

export const el = (name, merkmale = {}, ...kinder) =>
  bauen(document.createElement(name), merkmale, kinder);

export const svg = (name, merkmale = {}, ...kinder) =>
  bauen(document.createElementNS("http://www.w3.org/2000/svg", name), merkmale, kinder);

/** Ein Symbol aus der Liste am Anfang von index.html. */
export const symbol = (name) =>
  svg("svg", { class: "icon", "aria-hidden": "true" }, svg("use", { href: `#i-${name}` }));

/** Lässt lange Doppelnamen nach dem Schrägstrich umbrechen: „Blankenfelde/Niederschönhausen“. */
export const umbrechbar = (name) =>
  name.split(/(?<=\/)/).flatMap((teil, i) => (i ? [el("wbr"), teil] : [teil]));

export const $ = (auswahl) => document.querySelector(auswahl);

export const ruhig = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
