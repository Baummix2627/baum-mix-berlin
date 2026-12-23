// Das Konto neben der Karte: ganz Berlin, ein Bezirk, eine Region, ein Kiez oder eine Straße.
// Oben steht der Stand, darunter liegen Fächer mit den Einzelheiten.

import { $, el, symbol, umbrechbar } from "./dom.js";
import { anteilText, aufzaehlen, faktorText, ganz, paare, prozent } from "./rechnen.js";
import { scheibe, stapelBauen } from "./stapel.js";
import { verteilung } from "./bezirke.js";
import { STUFEN } from "./daten.js";

const ZEILEN = 6;
const FAKTOR = "Faktor 1 heißt: genau an der Grenze. Faktor 2 heißt: doppelt so viel wie empfohlen.";

/** `oeffnen` hat je eine Funktion für kiez, gebiet, tabelle und karte, `link` nennt die Adresse der Auswahl. */
export function kontoBauen(daten, oeffnen) {
  const { gattungen, arten, familien, regel, raeume, regionen, bezirke, gebiete } = daten;
  const mehrzahl = (nr) => gattungen[nr].mehrzahl;

  const absatz = (...text) => el("p", {}, ...text);
  const zusammen = (text) => el("span", { class: "zusammen" }, text); // bricht nicht um
  const punkt = (stufe) => el("span", { class: `punkt s${stufe}`, "aria-hidden": "true" });
  const fach = (titel, ...inhalt) =>
    el("section", { class: "fach" }, titel && el("h4", {}, titel), ...inhalt.flat().filter(Boolean));

  // --- Kopf des Kontos --------------------------------------------------------------

  const rund = (bild, text, tun) => {
    const knopf = el("button", { type: "button", class: "rund" }, el("span", { class: "rund-bild" }, symbol(bild)), el("span", { class: "rund-text" }, text));
    knopf.addEventListener("click", () => tun(knopf));
    return knopf;
  };

  /** Am Handy öffnet sich das Teilen-Menü, sonst landet der Link in der Zwischenablage. */
  async function teilen(knopf) {
    const text = knopf.querySelector(".rund-text");
    const sagen = (bild, wort) => {
      text.textContent = wort;
      knopf.querySelector(".rund-bild").replaceChildren(symbol(bild));
    };
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) {
        await navigator.share({ title: document.title, url: oeffnen.link() });
        return;
      }
      await navigator.clipboard.writeText(oeffnen.link());
      $("#karte-ansage").textContent = "Der Link ist kopiert.";
      sagen("haken", "Kopiert");
    } catch (fehler) {
      if (fehler.name === "AbortError") return; // Menü wieder geschlossen
      sagen("teilen", "Geht hier nicht");
    }
    setTimeout(() => sagen("teilen", "Teilen"), 2500);
  }
  const teilenKnopf = () => rund("teilen", "Teilen", teilen);
  const berlinKnopf = () => rund("berlin", "Ganz Berlin", () => oeffnen.kiez(null));
  const bezirkKnopf = (nr) => rund("bezirk", "Bezirk", () => oeffnen.gebiet(gebiete.find((g) => g.art === "bezirk" && g.bezirk === nr)));
  const zufallKnopf = () => rund("zufall", "Zufallskiez", () => {
    const bewertet = raeume.flatMap((raum, nr) => (raum.stufe ? [nr] : []));
    oeffnen.kiez(bewertet[Math.floor(Math.random() * bewertet.length)]);
  });

  /** Name, große Zahl, Urteil und runde Knöpfe. */
  function kopf({ name, ort, stand, einheit, dazu, urteil, knoepfe }) {
    return el("section", { class: "fach stand" },
      el("p", { class: "stand-ort" }, ort),
      el("h3", { id: "konto-titel", tabindex: "-1" }, umbrechbar(name)),
      el("p", { class: "stand-zahl" }, el("b", {}, stand), " ", el("span", {}, einheit)),
      dazu && el("p", { class: "stand-dazu" }, dazu),
      ...(urteil ?? []),
      el("div", { class: "knoepfe" }, knoepfe, el("span", { class: "nur-untereinander" }, rund("karte", "Karte", oeffnen.karte))));
  }

  // --- Grenzen ------------------------------------------------------------------------

  function dreiGrenzen(teil) {
    return [
      { was: "Art", wer: teil.art ? arten[teil.art[0]].deutsch : "nicht erfasst", menge: teil.art?.[1] ?? 0, grenze: regel.art },
      { was: "Gattung", wer: mehrzahl(teil.gattung[0]), menge: teil.gattung[1], grenze: regel.gattung },
      { was: "Familie", wer: familien[teil.familie[0]].deutsch, menge: teil.familie[1], grenze: regel.familie },
    ].map((g) => ({ ...g, faktor: (100 * g.menge) / (teil.n * g.grenze) }));
  }

  /** Die Grenze, die am weitesten überschritten ist. Sie entscheidet über die Ampel. */
  const hoechste = (teil) => dreiGrenzen(teil).reduce((a, b) => (b.faktor > a.faktor ? b : a));

  const grenzen = (teil) => fach("Drei Grenzen",
    el("ul", { class: "grenzen" }, dreiGrenzen(teil).map(({ was, wer, menge, grenze, faktor }) =>
      el("li", {},
        el("span", { class: "wer" }, wer),
        el("span", { class: "wert" }, anteilText(menge, teil.n, grenze)),
        el("span", { class: "was" }, `Häufigste ${was}`),
        el("span", { class: "grenze" }, `${faktor > 1 ? "über" : "unter"} der Grenze von ${grenze}\u00a0%`),
        el("span", {
          class: "balken", "aria-hidden": "true",
          "--anteil": `${(100 * menge) / teil.n}%`, "--grenze": `${grenze}%`,
        })))));

  function urteil(teil) {
    const { farbe, wort } = STUFEN[teil.stufe];
    const schild = (text) => el("p", { class: `urteil s${teil.stufe}` }, text);
    if (!teil.stufe) {
      return [schild(`${farbe}: ${wort}`),
        el("p", { class: "urteil-grund" }, teil.n ? `Unter ${regel.mindestzahl} Bäumen sagen Anteile wenig aus.` : "Im Kataster stehen hier keine Straßenbäume.")];
    }
    const { was, wer, faktor } = hoechste(teil);
    return [schild(`${farbe}: ${wort}`),
      el("p", { class: "urteil-grund" }, ...(teil.stufe === 1
        ? ["Alle drei Grenzen der Faustregel sind eingehalten."]
        : [`Die häufigste ${was} (${wer}) kommt `, zusammen(`${faktorText(faktor)}-mal`), " so oft vor wie empfohlen."]))];
  }

  // --- Zeilen ---------------------------------------------------------------------------

  const zeile = (botanisch, name, lateinisch, menge, n) =>
    el("li", { class: "zeile" },
      scheibe(botanisch),
      el("span", { class: "zeile-text" }, el("b", {}, name), " ", el("i", { lang: "la" }, lateinisch)),
      el("span", { class: "zeile-wert" }, el("b", {}, prozent(menge, n)), " ", el("small", {}, `${ganz(menge)} ${menge === 1 ? "Baum" : "Bäume"}`)));

  function mix(mixListe, n, artenListe) {
    const alle = paare(mixListe);
    const zeilen = (liste) => el("ul", { class: "zeilen" }, liste.map(([nr, menge]) =>
      zeile(gattungen[nr].botanisch, mehrzahl(nr), gattungen[nr].botanisch, menge, n)));
    const rest = alle.slice(ZEILEN);
    const auf = (text, inhalt) => el("details", {}, el("summary", {}, el("span", {}, text), symbol("auf")), inhalt);
    return [
      zeilen(alle.slice(0, ZEILEN)),
      rest.length > 0 && auf(`${rest.length} weitere ${rest.length === 1 ? "Gattung" : "Gattungen"} mit zusammen ${prozent(rest.reduce((s, [, m]) => s + m, 0), n)}`, zeilen(rest)),
      artenListe.length > 0 && auf("Die häufigsten Arten", el("ul", { class: "zeilen" }, paare(artenListe).map(([nr, menge]) =>
        zeile(gattungen[arten[nr].gattung]?.botanisch, arten[nr].deutsch, arten[nr].botanisch.replace("-Hybriden", " (Hybriden)"), menge, n)))),
    ];
  }

  const kiezListe = (eintraege) => el("ul", { class: "kiezliste" }, eintraege.map(({ nr, zusatz }) => {
    const knopf = el("button", { type: "button", class: "kiez-knopf" },
      punkt(raeume[nr].stufe),
      el("span", { class: "name" }, umbrechbar(raeume[nr].name)),
      el("span", { class: "zusatz" }, zusatz),
      symbol("auf"));
    knopf.addEventListener("click", () => oeffnen.kiez(nr));
    return el("li", {}, knopf);
  }));

  // --- Alt gegen neu ------------------------------------------------------------------------

  const genug = (teil) => teil.n >= regel.mindestzahl;

  function vergleichTabelle(alt, neu) {
    const [a, b] = [new Map(paare(alt.mix)), new Map(paare(neu.mix))];
    const anteil = (karte, teil, nr) => (100 * (karte.get(nr) ?? 0)) / teil.n;
    const wichtig = [...new Set([...a.keys()].slice(0, 4).concat([...b.keys()].slice(0, 4)))]
      .sort((x, y) => Math.max(anteil(a, alt, y), anteil(b, neu, y)) - Math.max(anteil(a, alt, x), anteil(b, neu, x)));
    const zelle = (karte, teil, nr, klasse) =>
      el("td", { class: `mit-balken ${klasse}`, "--anteil": `${anteil(karte, teil, nr)}%` },
        karte.has(nr) ? prozent(karte.get(nr), teil.n) : "0\u00a0%");
    return el("table", { class: "vergleich" },
      el("caption", { class: "nur-vorlesen" }, `Anteile vor ${regel.neu_ab} und seit ${regel.neu_ab} gepflanzter Bäume`),
      el("thead", {}, el("tr", {},
        el("th", { scope: "col" }, "Gattung"),
        el("th", { scope: "col" }, `vor ${regel.neu_ab}`, el("small", {}, `${ganz(alt.n)} Bäume`)),
        el("th", { scope: "col" }, `seit ${regel.neu_ab}`, el("small", {}, `${ganz(neu.n)} Bäume`)))),
      el("tbody", {}, wichtig.map((nr) => el("tr", {},
        el("th", { scope: "row" }, mehrzahl(nr)), zelle(a, alt, nr, "alt"), zelle(b, neu, nr, "neu")))));
  }

  /** Sagt auch, woran es liegt: Neue Bäume können weniger Linden haben und trotzdem zu viele einer Art. */
  function vergleichSatz(alt, neu) {
    const etwas = Math.abs(neu.faktor - alt.faktor) < alt.faktor / 10 ? "etwas " : "";
    const lage = neu.faktor < alt.faktor ? `kommen der Faustregel ${etwas}näher als`
      : neu.faktor > alt.faktor ? `liegen ${etwas}weiter von der Faustregel weg als`
        : "liegen gleich weit von der Faustregel weg wie";
    const [a, n] = [hoechste(alt), hoechste(neu)];
    const mit = ({ wer, menge }, teil) => `${wer} mit ${prozent(menge, teil.n, 1)}`;
    const grund = (wo, hoechster, teil) => hoechster.faktor > 1
      ? `${wo} liegt die häufigste ${hoechster.was} am weitesten über der Grenze: ${mit(hoechster, teil)} statt höchstens ${hoechster.grenze}\u00a0%.`
      : `${wo} sind alle drei Grenzen eingehalten.`;
    const gruende = a.was === n.was && Math.min(a.faktor, n.faktor) > 1
      ? `Am weitesten über der Grenze liegt beide Male die häufigste ${n.was}: ${mit(n, neu)}, vorher ${mit(a, alt)}. Empfohlen sind höchstens ${n.grenze}\u00a0%.`
      : `${grund("Bei den neuen", n, neu)} ${grund("Im alten Bestand", a, alt)}`;
    return `Die neuen Bäume ${lage} der alte Bestand. ${gruende}`;
  }

  function altGegenNeu(raum) {
    const { alt, neu } = raum;
    if (genug(alt) && genug(neu)) return [absatz(vergleichSatz(alt, neu)), vergleichTabelle(alt, neu)];
    const teile = [];
    if (!neu.n) teile.push(absatz(`Seit ${regel.neu_ab} wurde hier laut Kataster kein Straßenbaum gepflanzt, der heute noch steht.`));
    else {
      const top = paare(neu.mix).slice(0, 3).map(([nr, menge]) => `${ganz(menge)} ${menge === 1 ? gattungen[nr].einzahl : mehrzahl(nr)}`);
      const satz = neu.n === 1
        ? `Seit ${regel.neu_ab} kam hier nur ein Straßenbaum dazu: ${top[0]}.`
        : `Seit ${regel.neu_ab} kamen hier ${ganz(neu.n)} Straßenbäume dazu, ${paare(neu.mix).length > 3 ? "vor allem" : "nämlich"} ${aufzaehlen(top)}.`;
      teile.push(absatz(satz, genug(neu) ? "" : " Für einen Vergleich in Prozent ist das zu wenig."));
    }
    const region = regionen[raum.region];
    if (genug(region.alt) && genug(region.neu)) {
      teile.push(absatz(`In der ganzen Bezirksregion ${region.name} sieht es so aus: `, vergleichSatz(region.alt, region.neu)),
        vergleichTabelle(region.alt, region.neu));
    }
    return teile;
  }

  function hinweise(raum) {
    const texte = [];
    const drueber = paare(raum.mix).filter(([, menge]) => menge * 100 > regel.gattung * raum.n);
    if (raum.stufe > 1 && drueber.length) {
      texte.push(`Über der Grenze von ${regel.gattung}\u00a0Prozent liegen hier: ` +
        `${aufzaehlen(drueber.map(([nr, m]) => `${mehrzahl(nr)} (${prozent(m, raum.n, 1)})`))}. ` +
        "Wer mehr Vielfalt will, pflanzt hier andere Gattungen nach.");
    }
    if (raum.stufe && raum.stufe_hoechstens > raum.stufe) {
      texte.push(`Bei ${prozent(raum.nur_gattung, raum.n)} der Bäume nennt das Kataster nur die Gattung, nicht die Art. ` +
        `Mit vollständigen Angaben könnte die Stufe bis ${STUFEN[raum.stufe_hoechstens].farbe} reichen.`);
    }
    if (raum.ohne_art) {
      texte.push(raum.ohne_art === 1
        ? "Ein Eintrag im Kataster hat keine Angabe zur Baumart und zählt nicht mit."
        : `${ganz(raum.ohne_art)} Einträge im Kataster haben keine Angabe zur Baumart und zählen nicht mit.`);
    }
    return texte.map((text) => absatz(text));
  }

  const ausfall = (mixListe) => fach("Was fehlt, wenn eine Gattung ausfällt?", stapelBauen({ mix: mixListe, gattungen }));

  // --- Die vier Konten --------------------------------------------------------------------

  /** Die große Zahl: Anteil der häufigsten Gattung. */
  const hauptanteil = (teil, was = "Straßenbäumen") => {
    const [nr, menge] = paare(teil.mix)[0];
    return { stand: prozent(menge, teil.n), einheit: mehrzahl(nr), dazu: `${ganz(menge)} von ${ganz(teil.n)} ${was}` };
  };

  function berlin() {
    const b = daten.berlin;
    const sortiert = raeume.map((raum, nr) => ({ raum, nr })).filter(({ raum }) => raum.stufe)
      .sort((x, y) => x.raum.faktor - y.raum.faktor);
    const liste = (auswahl) => kiezListe(auswahl.map(({ raum, nr }) => ({ nr, zusatz: `${bezirke[raum.bezirk]}, Faktor ${faktorText(raum.faktor)}` })));
    return [
      kopf({
        name: "Berlin", ort: `${ganz(raeume.length)} Kieze in zwölf Bezirken`, ...hauptanteil(b), urteil: urteil(b),
        knoepfe: [zufallKnopf(), teilenKnopf()],
      }),
      grenzen(b),
      fach("Am nächsten an der Faustregel", el("p", { class: "klein" }, FAKTOR), liste(sortiert.slice(0, 5))),
      fach("Am weitesten davon entfernt", liste(sortiert.slice(-5).reverse()),
        absatz("Über die ganze Stadt gleicht sich vieles aus. Im einzelnen Kiez ist die Mischung meist schlechter.")),
    ];
  }

  function kiez(nr) {
    const raum = raeume[nr];
    const ort = `Kiez in ${bezirke[raum.bezirk]}, Bezirksregion ${regionen[raum.region].name}`;
    const knoepfe = [teilenKnopf(), bezirkKnopf(raum.bezirk), berlinKnopf()];
    if (!raum.stufe) {
      return [
        kopf({ name: raum.name, ort, stand: ganz(raum.n), einheit: raum.n === 1 ? "Straßenbaum" : "Straßenbäume", urteil: urteil(raum), knoepfe }),
        raum.n > 0 && ausfall(raum.mix),
        raum.n > 0 && fach("Der Baum-Mix", mix(raum.mix, raum.n, raum.arten)),
        hinweise(raum).length > 0 && fach(null, hinweise(raum)),
        raum.n > 0 && fach("Alt gegen neu", altGegenNeu(raum)),
      ];
    }
    return [
      kopf({ name: raum.name, ort, ...hauptanteil(raum), urteil: urteil(raum), knoepfe }),
      grenzen(raum),
      ausfall(raum.mix),
      fach("Der Baum-Mix", hinweise(raum), mix(raum.mix, raum.n, raum.arten)),
      fach("Alt gegen neu", altGegenNeu(raum)),
    ];
  }

  function gebiet({ art, name, bezirk, nummern }) {
    const kieze = nummern.map((nr) => ({ nr, raum: raeume[nr] }))
      .sort((a, b) => a.raum.name.localeCompare(b.raum.name, "de", { numeric: true }));
    const baeume = kieze.reduce((summe, { raum }) => summe + raum.n, 0);
    const jeStufe = [4, 3, 2, 1, 0].map((stufe) => [stufe, kieze.filter(({ raum }) => raum.stufe === stufe).length]);
    const bewertet = kieze.length - jeStufe.at(-1)[1];
    return [
      kopf({
        name,
        ort: art === "bezirk" ? "Bezirk" : `Bezirksregion in ${bezirke[bezirk]}`,
        stand: `${jeStufe[0][1]} von ${bewertet}`,
        einheit: `${bewertet === 1 ? "Kiez" : "Kiezen"} rot`,
        dazu: `${ganz(baeume)} Straßenbäume in ${kieze.length === 1 ? "einem Kiez" : `${kieze.length} Kiezen`}`,
        urteil: [verteilung(jeStufe), el("p", { class: "urteil-grund" }, "Ampel: ", aufzaehlen(jeStufe.filter(([, anzahl]) => anzahl)
          .map(([stufe, anzahl]) => `${anzahl}-mal ${stufe ? STUFEN[stufe].farbe : "ohne Urteil"}`)), ".")],
        knoepfe: [teilenKnopf(), art === "bezirk" ? rund("liste", "Tabelle", () => oeffnen.tabelle(bezirk)) : bezirkKnopf(bezirk), berlinKnopf()],
      }),
      fach("Welcher Kiez soll es sein?",
        el("p", { class: "klein" }, `${FAKTOR} Sie können auch auf der Karte wählen.`),
        kiezListe(kieze.map(({ nr, raum }) =>
          ({ nr, zusatz: raum.stufe ? `${STUFEN[raum.stufe].farbe}, Faktor ${faktorText(raum.faktor)}` : STUFEN[0].wort })))),
    ];
  }

  function strasse(s) {
    const orte = aufzaehlen(s.bezirke.map((nr) => bezirke[nr]));
    const n = `${ganz(s.n)} ${s.n === 1 ? "Straßenbaum" : "Straßenbäume"}`;
    const stand = s.n < 10
      ? { stand: ganz(s.n), einheit: s.n === 1 ? "Straßenbaum" : "Straßenbäume", dazu: s.neu ? `davon ${ganz(s.neu)} seit ${regel.neu_ab} gepflanzt` : null }
      : { ...hauptanteil(s), dazu: `${n}${s.neu ? `, davon ${ganz(s.neu)} seit ${regel.neu_ab} gepflanzt` : ""}` };
    return [
      kopf({
        name: s.name, ort: orte ? `Straße in ${orte}` : "Straße", ...stand,
        urteil: [el("p", { class: "urteil-grund" }, "Für einzelne Straßen gibt es keine Ampel: Eine Reihe gleicher Bäume ist für sich noch keine gefährliche Monokultur. Es kommt auf die Mischung im ganzen Kiez an.")],
        knoepfe: [teilenKnopf(), berlinKnopf()],
      }),
      s.raeume.length > 0 && fach(s.raeume.length > 2 ? "Diese Straße liegt in mehreren Kiezen" : "Diese Straße liegt im Kiez",
        kiezListe(paare(s.raeume).map(([nr, menge]) => ({ nr, zusatz: `${ganz(menge)} ${menge === 1 ? "Baum" : "Bäume"} dieser Straße` })))),
      ausfall(s.mix),
      fach("Der Baum-Mix", mix(s.mix, s.n, s.arten)),
    ];
  }

  const ziel = $("#konto");
  const zeigen = (inhalt) => ziel.replaceChildren(...inhalt.filter(Boolean));

  return {
    berlin: () => zeigen(berlin()),
    kiez: (nr) => zeigen(kiez(nr)),
    gebiet: (g) => zeigen(gebiet(g)),
    strasse: (s) => zeigen(strasse(s)),
    titelAnsteuern: () => $("#konto-titel").focus({ preventScroll: true }),
  };
}
