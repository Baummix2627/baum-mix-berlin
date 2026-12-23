// Die Karte: 542 Planungsräume als SVG, mit Zoom, Tippen und Pfeiltasten.

import { $, el, ruhig, svg } from "./dom.js";
import { ANTEIL_KLASSEN, anteilKlasse, ganz, nachbar, paare, prozent } from "./rechnen.js";
import { STUFEN } from "./daten.js";

const GROESSTER_ZOOM = 14;
const mitMaus = matchMedia("(hover: hover) and (pointer: fine)");

export function karteBauen(daten, beiWahl) {
  const { breite, hoehe, raeume: formen, bezirke } = daten.karte;
  const ziel = $("#karte");
  const zettel = $("#karte-zettel");
  const ansage = $("#karte-ansage");
  const mitten = formen.map(([, , x, y]) => [x, y]);

  const flaechen = formen.map(([, pfad], nr) => svg("path", { d: pfad, "data-nr": nr }));
  const umrissRand = svg("path", { class: "umriss-rand" });
  const umriss = svg("path", { class: "umriss-gewaehlt" });
  const zeiger = svg("path", { class: "umriss-zeiger" });
  const bezirksnamen = svg("g", { class: "bezirksnamen" });
  const kieznamen = svg("g", { class: "kieznamen" });
  const ebene = svg(
    "g",
    {},
    svg("g", { class: "flaechen" }, flaechen),
    svg("g", { class: "bezirksgrenzen" }, bezirke.map(([, pfad]) => svg("path", { d: pfad }))),
    zeiger,
    umrissRand,
    umriss,
    bezirksnamen,
    kieznamen,
  );
  const bild = svg("svg", { viewBox: `0 0 ${breite} ${hoehe}`, "aria-hidden": "true" }, ebene);
  ziel.replaceChildren(bild);

  for (const [name, , x, y] of bezirke) {
    const zeilen = name.includes("-") ? name.split(/(?<=-)/) : [name];
    bezirksnamen.append(
      svg("text", {}, zeilen.map((zeile, i) =>
        svg("tspan", { x, y, dy: `${(i - (zeilen.length - 1) / 2) * 1.05 + 0.35}em` }, zeile))),
    );
  }

  // --- Ausschnitt ---------------------------------------------------------------

  const GANZ = { k: 1, x: 0, y: 0 };
  const blick = { ...GANZ };
  let lauf;
  let fahrt = null; // Ziel der laufenden Fahrt, damit schnelle Eingaben von dort weiterrechnen
  const jeEinheit = () => bild.clientWidth / breite || 1; // Bildpunkte je Karteneinheit

  /** Hält einen Ausschnitt innerhalb der Karte. */
  function begrenzt(wunsch) {
    const k = Math.min(GROESSTER_ZOOM, Math.max(1, wunsch.k));
    return {
      k,
      x: Math.min(0, Math.max(breite * (1 - k), wunsch.x)),
      y: Math.min(0, Math.max(hoehe * (1 - k), wunsch.y)),
    };
  }

  function anwenden() {
    Object.assign(blick, begrenzt(blick));
    ebene.setAttribute("transform", `translate(${blick.x} ${blick.y}) scale(${blick.k})`);
    // Schrift bleibt beim Zoomen gleich groß.
    bild.style.setProperty("--punkt", 1 / (jeEinheit() * blick.k));
    ziel.classList.toggle("vergroessert", blick.k > 1.01);
    $("#karte-kleiner").disabled = blick.k <= 1.01;
    $("#karte-ganz").disabled = blick.k <= 1.01;
    $("#karte-groesser").disabled = blick.k >= GROESSTER_ZOOM;
  }

  /** Namen der Kieze, soweit sie in ihre Fläche passen. */
  function namenZeigen() {
    kieznamen.replaceChildren();
    const nah = blick.k > 3;
    bezirksnamen.classList.toggle("weg", nah);
    if (!nah) return;
    const masstab = jeEinheit() * blick.k;
    formen.forEach(([, , x, y, radius], nr) => {
      const [sx, sy] = [x * blick.k + blick.x, y * blick.k + blick.y];
      if (sx < 0 || sy < 0 || sx > breite || sy > hoehe) return;
      const { name } = daten.raeume[nr];
      if (name.length * 5.6 > radius * 2.5 * masstab) return;
      kieznamen.append(svg("text", { x, y, dy: "0.35em" }, name));
    });
  }

  function anhalten() {
    cancelAnimationFrame(lauf);
    fahrt = null;
  }

  function fahren(wunsch) {
    anhalten();
    const zielBlick = begrenzt(wunsch);
    fahrt = zielBlick;
    const von = { ...blick };
    const beginn = performance.now();
    const dauer = ruhig() || document.hidden ? 0 : 380;
    const schritt = (jetzt) => {
      const t = dauer ? Math.min(1, (jetzt - beginn) / dauer) : 1;
      const weich = 1 - (1 - t) ** 3;
      for (const wert of ["k", "x", "y"]) blick[wert] = von[wert] + (zielBlick[wert] - von[wert]) * weich;
      anwenden();
      if (t < 1) lauf = requestAnimationFrame(schritt);
      else {
        fahrt = null;
        namenZeigen();
      }
    };
    if (dauer) lauf = requestAnimationFrame(schritt);
    else schritt(beginn);
  }

  /** Zoomt um einen Punkt der Karte (in Karteneinheiten des sichtbaren Bildes). */
  function zoomen(faktor, px = breite / 2, py = hoehe / 2, sofort = false) {
    if (sofort) anhalten();
    const von = fahrt ?? blick;
    const k = Math.min(GROESSTER_ZOOM, Math.max(1, von.k * faktor));
    const f = k / von.k;
    const neu = { k, x: px - (px - von.x) * f, y: py - (py - von.y) * f };
    if (!sofort) return fahren(neu);
    Object.assign(blick, neu);
    anwenden();
  }

  /** Rückt einen Kiez oder mehrere zusammen ins Bild. */
  function insBild(nummern, naeher = false) {
    const kaesten = nummern.map((nr) => flaechen[nr].getBBox());
    const [links, oben] = [Math.min(...kaesten.map((r) => r.x)), Math.min(...kaesten.map((r) => r.y))];
    const rechts = Math.max(...kaesten.map((r) => r.x + r.width));
    const unten = Math.max(...kaesten.map((r) => r.y + r.height));
    const mehrere = nummern.length > 1;
    const von = fahrt ?? blick;
    const randvoll = Math.min(breite / (rechts - links), hoehe / (unten - oben));
    const wunsch = Math.max(mehrere ? 1 : von.k, randvoll * (mehrere ? 0.7 : 0.3));
    const k = naeher ? Math.max(1, Math.min(7, randvoll * 0.9, wunsch)) : von.k;
    const [mx, my] = [(links + rechts) / 2, (oben + unten) / 2];
    // Beim Heranfahren soll alles zu sehen sein, beim Wandern mit den Pfeiltasten reicht die Mitte.
    const [l, r, o, u] = naeher ? [links, rechts, oben, unten] : [mx, mx, my, my];
    const rand = naeher ? 0 : 0.08;
    const sichtbar = l * von.k + von.x >= breite * rand && r * von.k + von.x <= breite * (1 - rand)
      && o * von.k + von.y >= hoehe * rand && u * von.k + von.y <= hoehe * (1 - rand);
    if (sichtbar && k === von.k) return;
    fahren({ k, x: breite / 2 - mx * k, y: hoehe / 2 - my * k });
  }

  // --- Farben ---------------------------------------------------------------------

  let gattung = null; // null: Ampel, sonst Nummer der Gattung
  const anteilVon = (raum) => paare(raum.mix).find(([nr]) => nr === gattung)?.[1] ?? 0;

  function faerben() {
    daten.raeume.forEach((raum, nr) => {
      const klasse =
        raum.stufe === 0 ? "s0" : gattung === null ? `s${raum.stufe}` : `a${anteilKlasse(anteilVon(raum), raum.n)}`;
      flaechen[nr].setAttribute("class", klasse);
    });
    legende();
  }

  function legende() {
    const zaehlen = (pruefung) => daten.raeume.filter(pruefung).length;
    const eintrag = (klasse, text, anzahl) =>
      el("li", {}, el("span", { class: `feld ${klasse}`, "aria-hidden": "true" }), el("span", {}, text),
        el("span", { class: "anzahl" }, `${ganz(anzahl)} ${anzahl === 1 ? "Kiez" : "Kieze"}`));
    const grau = eintrag("s0", STUFEN[0].legende, zaehlen((r) => r.stufe === 0));
    const zeilen =
      gattung === null
        ? [1, 2, 3, 4].map((stufe) =>
            eintrag(`s${stufe}`, `${STUFEN[stufe].farbe}: ${STUFEN[stufe].legende}`, zaehlen((r) => r.stufe === stufe)))
        : ANTEIL_KLASSEN.map((bis, i) =>
            eintrag(
              `a${i}`,
              bis === 100 ? "über 60\u00a0%" : `${i ? "bis" : "höchstens"} ${bis}\u00a0%${bis === daten.regel.gattung ? " (Grenze)" : ""}`,
              zaehlen((r) => r.stufe > 0 && anteilKlasse(anteilVon(r), r.n) === i),
            ));
    $("#legende").replaceChildren(...zeilen, grau);
    $("#legende-titel").textContent =
      gattung === null
        ? "So weit liegt der Kiez über der Faustregel"
        : `Anteil der ${daten.gattungen[gattung].mehrzahl} an den Straßenbäumen`;
  }

  /** Ein Satz zu einem Raum, passend zur gewählten Karte. */
  function satz(nr) {
    const raum = daten.raeume[nr];
    if (!raum.stufe) return `${raum.name}: ${raum.n ? "zu wenige Bäume für ein Urteil" : "keine Straßenbäume"}`;
    if (gattung !== null)
      return `${raum.name}: ${prozent(anteilVon(raum), raum.n)} ${daten.gattungen[gattung].mehrzahl}`;
    const [haupt, menge] = raum.gattung;
    return `${raum.name}: ${STUFEN[raum.stufe].farbe.toLowerCase()}, ${prozent(menge, raum.n)} ${daten.gattungen[haupt].mehrzahl}`;
  }

  // --- Bedienung ------------------------------------------------------------------

  const punkt = (ereignis) => {
    const rahmen = bild.getBoundingClientRect();
    return [
      ((ereignis.clientX - rahmen.left) / rahmen.width) * breite,
      ((ereignis.clientY - rahmen.top) / rahmen.height) * hoehe,
    ];
  };
  const nrVon = (ereignis) => {
    const nr = ereignis.target.dataset?.nr;
    return nr === undefined ? null : Number(nr);
  };

  const finger = new Map();
  let gezogen = false;
  let startpunkt = null;

  ziel.addEventListener("pointerdown", (e) => {
    if (e.button) return;
    finger.set(e.pointerId, punkt(e));
    if (finger.size === 1) [gezogen, startpunkt] = [false, [e.clientX, e.clientY]];
    anhalten();
  });

  ziel.addEventListener("pointermove", (e) => {
    // Maustaste wurde außerhalb der Karte losgelassen
    if (e.pointerType === "mouse" && !e.buttons) finger.delete(e.pointerId);
    if (!finger.has(e.pointerId)) {
      if (e.pointerType === "mouse" && mitMaus.matches) zettelZeigen(e);
      return;
    }
    const vorher = finger.get(e.pointerId);
    const jetzt = punkt(e);
    if (finger.size === 1) {
      if (!gezogen && Math.hypot(e.clientX - startpunkt[0], e.clientY - startpunkt[1]) < 6) return;
      if (!gezogen) ziel.setPointerCapture(e.pointerId);
      gezogen = true;
      zettel.hidden = true;
      if (blick.k > 1) {
        blick.x += jetzt[0] - vorher[0];
        blick.y += jetzt[1] - vorher[1];
        anwenden();
      }
    } else {
      gezogen = true;
      const [anderer] = [...finger].filter(([id]) => id !== e.pointerId).map(([, p]) => p);
      const abstand = (p) => Math.hypot(p[0] - anderer[0], p[1] - anderer[1]) || 1;
      zoomen(abstand(jetzt) / abstand(vorher), (jetzt[0] + anderer[0]) / 2, (jetzt[1] + anderer[1]) / 2, true);
    }
    finger.set(e.pointerId, jetzt);
  });

  const loslassen = (e) => {
    if (finger.delete(e.pointerId) && !finger.size) namenZeigen();
  };
  ziel.addEventListener("pointerup", loslassen);
  ziel.addEventListener("pointercancel", loslassen);
  ziel.addEventListener("pointerleave", () => {
    zettel.hidden = true;
    zeiger.removeAttribute("d");
  });

  ziel.addEventListener("click", (e) => {
    const nr = nrVon(e);
    if (gezogen || nr === null) return;
    beiWahl(nr, { quelle: "karte", finger: e.pointerType === "touch" });
  });

  let rollen;
  ziel.addEventListener("wheel", (e) => {
    // Nur mit Strg, Cmd oder Zwei-Finger-Zoom, sonst scrollt die Seite normal.
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    zoomen(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.004)), ...punkt(e), true);
    clearTimeout(rollen);
    rollen = setTimeout(namenZeigen, 150);
  }, { passive: false });

  function zettelZeigen(e) {
    const nr = nrVon(e);
    zettel.hidden = nr === null;
    if (nr === null) return zeiger.removeAttribute("d");
    zeiger.setAttribute("d", formen[nr][1]);
    zettel.textContent = satz(nr);
    const rahmen = ziel.getBoundingClientRect();
    const x = Math.min(rahmen.width - zettel.offsetWidth - 8, Math.max(8, e.clientX - rahmen.left + 14));
    const y = e.clientY - rahmen.top - zettel.offsetHeight - 12;
    zettel.style.transform = `translate(${x}px, ${y < 4 ? y + zettel.offsetHeight + 36 : y}px)`;
  }

  // Tastatur: Pfeile wandern von Kiez zu Kiez, Eingabe wählt aus.
  const TASTEN = { ArrowLeft: "links", ArrowRight: "rechts", ArrowUp: "hoch", ArrowDown: "runter" };
  let tastenNr = null;
  let gewaehlt = null;

  ziel.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (TASTEN[e.key]) {
      tastenNr = tastenNr === null ? (gewaehlt ?? 0) : nachbar(mitten, tastenNr, TASTEN[e.key]);
      zeiger.setAttribute("d", formen[tastenNr][1]);
      insBild([tastenNr]);
      ansage.textContent = `${satz(tastenNr)}, ${daten.bezirke[daten.raeume[tastenNr].bezirk]}`;
    } else if ((e.key === "Enter" || e.key === " ") && tastenNr !== null) {
      beiWahl(tastenNr, { quelle: "tastatur" });
      ansage.textContent = `Details zu ${daten.raeume[tastenNr].name} geöffnet. Sie folgen hinter der Karte.`;
    } else if (e.key === "+") zoomen(1.6);
    else if (e.key === "-") zoomen(1 / 1.6);
    else if (e.key === "0" || e.key === "Escape") fahren(GANZ);
    else return;
    e.preventDefault();
  });
  ziel.addEventListener("blur", () => zeiger.removeAttribute("d"));

  $("#karte-groesser").addEventListener("click", () => zoomen(1.8));
  $("#karte-kleiner").addEventListener("click", () => zoomen(1 / 1.8));
  $("#karte-ganz").addEventListener("click", () => fahren(GANZ));

  // Auswahl „Karte zeigt“
  const wahl = $("#karte-ansicht");
  const haeufige = daten.gattungen
    .map((g, nr) => ({ ...g, nr }))
    .slice(0, 24)
    .sort((a, b) => a.mehrzahl.localeCompare(b.mehrzahl, "de"));
  wahl.append(
    el("optgroup", { label: "Anteil einer Gattung" }, haeufige.map((g) => el("option", { value: g.nr }, g.mehrzahl))),
  );
  wahl.addEventListener("change", () => {
    gattung = wahl.value === "ampel" ? null : Number(wahl.value);
    faerben();
  });

  new ResizeObserver(() => {
    anwenden();
    namenZeigen();
  }).observe(ziel);
  faerben();
  anwenden();

  return {
    /** Hebt Kieze hervor: einen, alle an einer Straße oder einen ganzen Bezirk. Ohne Kieze: ganz Berlin. */
    hervorheben(nummern, { naeher = false, bezirk = null } = {}) {
      gewaehlt = nummern[0] ?? null;
      tastenNr = nummern.length === 1 ? gewaehlt : null; // sonst öffnet die Eingabetaste ungefragt den ersten
      const linie = bezirk === null ? nummern.map((nr) => formen[nr][1]).join("") : bezirke[bezirk][1];
      for (const pfad of [umrissRand, umriss]) pfad.setAttribute("d", linie);
      if (nummern.length) insBild(nummern, naeher);
      else if ((fahrt ?? blick).k > 1) fahren(GANZ);
    },
    satz,
  };
}
