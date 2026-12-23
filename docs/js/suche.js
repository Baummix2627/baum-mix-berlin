// Suchfeld mit Vorschlägen (Combobox nach dem ARIA-Muster des W3C).

import { el, umbrechbar } from "./dom.js";
import { ortseintraege, strasseneintraege, suchen } from "./finden.js";
import { strassen } from "./daten.js";

const SORTEN = { bezirk: "Bezirk", region: "Region", kiez: "Kiez", strasse: "Straße" };

/** Belebt ein Suchfeld. `beiWahl` bekommt den gewählten Eintrag. */
export function sucheBauen(daten, wurzel, beiWahl) {
  const feld = wurzel.querySelector("input");
  const liste = wurzel.querySelector("[role=listbox]");
  const ansage = wurzel.querySelector("[role=status]");
  const los = wurzel.querySelector("button");

  let eintraege = ortseintraege(daten);
  let zustand = "offen"; // offen, laedt, fertig, fehler
  let treffer = [];
  let aktiv = -1;

  function strassenHolen() {
    if (zustand === "laedt" || zustand === "fertig") return;
    zustand = "laedt";
    strassen().then(
      (alle) => {
        zustand = "fertig";
        eintraege = eintraege.concat(strasseneintraege(daten, alle));
        nachtragen();
      },
      () => {
        zustand = "fehler"; // der nächste Tastendruck versucht es noch einmal
        nachtragen();
      },
    );
  }

  /** Die Liste auffrischen, aber nur, wenn gerade jemand sucht. */
  function nachtragen() {
    if (feld.value && document.activeElement === feld) zeigen();
  }

  function schliessen() {
    liste.hidden = true;
    aktiv = -1;
    feld.setAttribute("aria-expanded", "false");
    feld.removeAttribute("aria-activedescendant");
  }

  function zeigen() {
    const text = feld.value.trim().slice(0, 100); // der längste Name hat 59 Zeichen
    if (!text) {
      ansage.textContent = "";
      return schliessen();
    }
    treffer = suchen(eintraege, text);
    aktiv = -1;
    liste.replaceChildren(...treffer.map((t, i) =>
      el("li", { role: "option", id: `${liste.id}-${i}`, "aria-selected": "false", "data-i": i },
        el("span", { class: "sorte" }, SORTEN[t.art]),
        el("span", { class: "name" }, umbrechbar(t.name)),
        el("span", { class: "ort" }, umbrechbar(t.ort)))));
    feld.removeAttribute("aria-activedescendant");
    let hinweis = "";
    if (!treffer.length) {
      if (zustand === "laedt") hinweis = "Straßen werden geladen …";
      else if (zustand === "fehler") hinweis = "Die Straßen ließen sich nicht laden. Bitte prüfen Sie die Verbindung und tippen Sie weiter.";
      else hinweis = "Nichts gefunden. Vielleicht stehen dort keine Straßenbäume, oder im Kataster fehlt der Straßenname. Sie können Ihren Kiez auch auf der Karte antippen.";
      liste.replaceChildren(el("li", { class: "leer" }, hinweis));
    }
    liste.hidden = false;
    feld.setAttribute("aria-expanded", String(treffer.length > 0));
    ansage.textContent = hinweis || `${treffer.length} ${treffer.length === 1 ? "Vorschlag" : "Vorschläge"}`;
  }

  function waehlen(i) {
    const t = treffer[i];
    if (!t) return;
    feld.value = t.name;
    schliessen();
    ansage.textContent = "";
    beiWahl(t);
  }

  function markieren(i) {
    liste.children[aktiv]?.setAttribute("aria-selected", "false");
    aktiv = (i + treffer.length) % treffer.length;
    const zeile = liste.children[aktiv];
    zeile.setAttribute("aria-selected", "true");
    zeile.scrollIntoView({ block: "nearest" });
    feld.setAttribute("aria-activedescendant", zeile.id);
  }

  /** Den markierten oder ersten Vorschlag nehmen; ohne Liste erst einmal suchen. */
  function losgehen() {
    if (!liste.hidden) waehlen(Math.max(aktiv, 0));
    else zeigen();
  }

  feld.addEventListener("focus", strassenHolen);
  feld.addEventListener("input", () => {
    strassenHolen();
    zeigen();
  });
  feld.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (liste.hidden) feld.value = "";
      return schliessen();
    }
    if (e.key === "Enter") {
      e.preventDefault();
      return losgehen();
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    if (liste.hidden) zeigen();
    if (treffer.length) markieren(e.key === "ArrowDown" ? aktiv + 1 : aktiv < 0 ? -1 : aktiv - 1);
  });
  feld.addEventListener("blur", schliessen);
  los.addEventListener("click", () => {
    if (!feld.value.trim()) return feld.focus();
    losgehen();
  });
  // mousedown statt click, sonst schließt blur die Liste vorher
  for (const teil of [liste, los]) teil.addEventListener("mousedown", (e) => e.preventDefault());
  liste.addEventListener("click", (e) => {
    const zeile = e.target.closest("[data-i]");
    if (zeile) waehlen(Number(zeile.dataset.i));
  });

  return {
    /** Zeigt den Namen der Auswahl oder leert das Feld. */
    setzen(text) {
      feld.value = text;
    },
  };
}
