// Startpunkt: lädt die Daten und verbindet Kartenstapel, Karte, Suche, Konto und Tabelle.

import { $, el, ruhig } from "./dom.js";
import { bezirkeZeigen } from "./bezirke.js";
import { karteBauen } from "./karte.js";
import { kennzahlen, paare } from "./rechnen.js";
import { kontoBauen } from "./konto.js";
import { laden, strassen } from "./daten.js";
import { leisteBeobachten } from "./leiste.js";
import { stapelBauen, stapelBild } from "./stapel.js";
import { sucheBauen } from "./suche.js";
import { tabelleBauen } from "./tabelle.js";
import { wandelZeigen } from "./wandel.js";

const TITEL = document.title;

/** Entschlüsselt einen Teil der Adresse; ein kaputter Link bleibt einfach ohne Treffer. */
function lesbar(text) {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** Liegt die Seite bei GitHub oder Codeberg, ergibt sich die Adresse des Quellcodes von selbst. */
function quellcodeVerlinken() {
  const [name, ...rest] = location.hostname.split(".");
  const plattform = { "github.io": "https://github.com", "codeberg.page": "https://codeberg.org" }[rest.join(".")];
  if (!plattform) return;
  // Der erste Ordner ist das Projekt. Ohne Ordner ist es die eigene Hauptseite, die bei beiden anders heißt.
  const [projekt = plattform.endsWith("github.com") ? location.hostname : "pages"] = location.pathname.split("/").slice(1, -1);
  $("#quellcode").replaceChildren(el("a", { href: `${plattform}/${name}/${projekt}` }, "Quellcode und Skripte"));
}

async function start() {
  const daten = await laden();

  for (const [name, wert] of Object.entries(kennzahlen(daten)))
    for (const stelle of document.querySelectorAll(`[data-zahl="${name}"]`)) stelle.textContent = wert;

  $("#stapel-berlin").replaceChildren(...stapelBauen({
    mix: daten.berlin.mix,
    gattungen: daten.gattungen,
    stellen: 1,
    // Das große Wort im Hintergrund nennt den Baum, um den es gerade geht.
    beiAusfall: (nr) => {
      const wort = daten.gattungen[nr ?? daten.berlin.gattung[0]].einzahl;
      $("#riesenwort").textContent = wort;
      $("#riesenwort").style.setProperty("--zeichen", wort.length);
    },
  }));

  /** Kurze Wege rollen weich, weite springen: Safari bricht lange Rollwege ab, wenn sich die Seite dabei ändert. */
  function rollen(ziel, block = "start") {
    const weit = Math.abs($(ziel).getBoundingClientRect().top) > innerHeight;
    $(ziel).scrollIntoView({ behavior: weit || ruhig() ? "instant" : "smooth", block });
  }
  const konto = kontoBauen(daten, {
    kiez: (nr) => kiezWaehlen(nr, "konto"),
    gebiet: (gebiet) => gebietWaehlen(gebiet, "konto"),
    tabelle: (bezirk) => tabelle.bezirk(bezirk),
    // Nicht location.href: Ein Klick in der Leiste ersetzt dort den Kiez durch den Abschnitt.
    link: () => location.origin + location.pathname + auswahl,
    karte: () => {
      rollen(".karten-rahmen", "center");
      $("#karte").focus({ preventScroll: true });
    },
  });
  // Auf schmalen Bildschirmen sind die Flächen klein, dort zoomt Antippen heran.
  const schmal = matchMedia("(max-width: 61.99rem)");
  const karte = karteBauen(daten, (nr, { quelle, finger }) => kiezWaehlen(nr, quelle, finger || schmal.matches));
  const kurz = $("#karte-auswahl");

  let auswahl = "";
  let kiezNr = null;
  const anker = ({ kiez = null, strasse = null, gebiet = null }) =>
    strasse ? `#strasse=${encodeURIComponent(strasse.kennung)}`
      : gebiet ? `#${gebiet.art}=${gebiet.id}`
        : kiez !== null ? `#kiez=${daten.raeume[kiez].id}` : "";

  function zeigen(was, { quelle = "adresse", naeher = false } = {}) {
    const { kiez = null, strasse = null, gebiet = null } = was;
    auswahl = anker(was);
    kiezNr = strasse || gebiet ? null : kiez;
    if (strasse) {
      konto.strasse(strasse);
      karte.hervorheben(paare(strasse.raeume).map(([nr]) => nr), { naeher });
      kurz.textContent = strasse.name;
    } else if (gebiet) {
      konto.gebiet(gebiet);
      karte.hervorheben(gebiet.nummern, { naeher, bezirk: gebiet.art === "bezirk" ? gebiet.bezirk : null });
      kurz.textContent = gebiet.name;
    } else if (kiez !== null) {
      konto.kiez(kiez);
      karte.hervorheben([kiez], { naeher });
      kurz.textContent = karte.satz(kiez);
    } else {
      konto.berlin();
      karte.hervorheben([]);
      kurz.textContent = "";
    }
    $("#karte-kurz").hidden = !kurz.textContent;
    const name = (strasse ?? gebiet ?? daten.raeume[kiez])?.name;
    for (const suche of suchfelder) suche.setzen(quelle === "suche" ? name : "");
    document.title = name ? `${name} | Baum-Mix Berlin` : TITEL;
    if (quelle === "suche" || quelle === "tabelle" || quelle === "konto") {
      rollen(antwort(quelle));
      konto.titelAnsteuern();
    }
  }

  // Auf schmalen Bildschirmen liegt die Karte über dem Konto. Dort geht es direkt zur Antwort.
  const antwort = (quelle) => (quelle === "konto" || schmal.matches ? "#konto" : "#kiez");

  /** Eine neue Auswahl anzeigen und in die Adresse schreiben. */
  function waehlen(was, wie) {
    const neu = anker(was);
    if (location.hash !== neu) history.pushState(null, "", neu || location.pathname);
    zeigen(was, wie);
  }

  const kiezWaehlen = (kiez, quelle, finger = false) =>
    waehlen({ kiez }, { quelle, naeher: quelle !== "tastatur" && (quelle !== "karte" || finger) });
  const gebietWaehlen = (gebiet, quelle) => waehlen({ gebiet }, { quelle, naeher: true });

  function ausSuche({ art, nr, strasse, gebiet }) {
    if (art === "kiez") kiezWaehlen(nr, "suche");
    else if (gebiet) gebietWaehlen(gebiet, "suche");
    else waehlen({ strasse }, { quelle: "suche", naeher: true });
  }

  // Der Satz unter der Karte nennt, was die Karte gerade zeigt: Ampel oder Anteil einer Gattung.
  $("#karte-ansicht").addEventListener("change", () => {
    if (kiezNr !== null) kurz.textContent = karte.satz(kiezNr);
  });

  /** Zustand aus der Adresse lesen, damit Links und „Zurück“ funktionieren. */
  async function ausAdresse() {
    const adresse = location.hash;
    if (adresse && !adresse.includes("=")) return; // nur ein Sprung auf der Seite
    const [art, wert] = adresse.slice(1).split("=");
    if (art === "kiez" && daten.raumNr.has(wert)) return zeigen({ kiez: daten.raumNr.get(wert) }, { naeher: true });
    const gebiet = daten.gebiete.find((g) => g.art === art && g.id === wert);
    if (gebiet) return zeigen({ gebiet }, { naeher: true });
    if (art === "strasse") {
      const ueberholt = () => location.hash !== adresse; // inzwischen wurde etwas anderes gewählt
      const alle = await strassen().catch((fehler) => {
        if (!ueberholt()) throw fehler;
      });
      if (ueberholt()) return;
      const strasse = alle.find((s) => s.kennung === lesbar(wert));
      if (strasse) return zeigen({ strasse }, { naeher: true });
    }
    zeigen({});
  }

  const suchfelder = ["#suche-start", "#suche-karte"].map((id) => sucheBauen(daten, $(id), ausSuche));
  const tabelle = tabelleBauen(daten, (nr) => kiezWaehlen(nr, "tabelle"));
  bezirkeZeigen(daten, tabelle.bezirk);
  wandelZeigen(daten);
  for (const zeit of ["alt", "neu"]) $(`#stapel-${zeit}`).replaceChildren(stapelBild(daten.berlin[zeit].mix, daten.gattungen));
  leisteBeobachten();
  quellcodeVerlinken();
  $("#karte-details").addEventListener("click", () => {
    rollen("#konto");
    konto.titelAnsteuern();
  });
  // Lädt eine Straße nicht, zeigen Karte, Titel und Suche wieder ganz Berlin und nicht die Auswahl von vorher.
  const adresseZeigen = () => ausAdresse().catch((fehler) => {
    zeigen({});
    fehlerZeigen(fehler);
  });
  addEventListener("popstate", adresseZeigen);

  zeigen({});
  if (location.hash.includes("=")) {
    $(antwort()).scrollIntoView({ behavior: "instant", block: "start" });
    await adresseZeigen();
  }
  document.documentElement.classList.add("bereit");
}

function fehlerZeigen(fehler) {
  console.error(fehler);
  const hinweis = () => {
    const neu = el("button", { type: "button", class: "pille" }, "Seite neu laden");
    neu.addEventListener("click", () => location.reload());
    return el("section", { class: "fach" },
      el("p", {}, "Die Baumdaten ließen sich nicht laden. Prüfen Sie bitte die Internetverbindung und laden Sie die Seite neu."), neu);
  };
  $("#konto").replaceChildren(hinweis());
  if (!$("#stapel-berlin").children.length) $("#stapel-berlin").replaceChildren(hinweis());
}

start().catch(fehlerZeigen);
