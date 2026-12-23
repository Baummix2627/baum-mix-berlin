// Die Suche ohne Oberfläche: Was passt zu dem, was jemand eintippt?
// Getestet in tests/finden.test.mjs.

/**
 * Vereinfacht einen Namen für den Vergleich, damit „karl marx str“ auch
 * „Karl-Marx-Straße“ findet.
 */
export function vereinfachen(text) {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/str(?:\.|(?=[\s\d-]|$))/g, "strasse")
    .replace(/[^a-z0-9]/g, "");
}

/** Dasselbe für Eingaben ohne Umlaute: „Mullerstr“ findet „Müllerstraße“. */
const ohneUmlaute = (text) =>
  vereinfachen(text.normalize("NFD").replace(/[\u0300-\u036f]/g, ""));

const TRENNER = /[\s/,()-]+/;
const woerterVon = (text) => text.split(TRENNER).map(vereinfachen).filter(Boolean);

/** Der Text ab jedem seiner Wörter: „Karl-Marx-Allee“ → karlmarxallee, marxallee, allee */
const abJedemWort = (woerter) => woerter.map((_, i) => woerter.slice(i).join(""));

/** Namen, die in Berlin alle benutzen, die aber so nicht in den Daten stehen. */
const RUFNAMEN = {
  Alexanderplatz: ["Alex"],
  Buchholz: ["Französisch Buchholz"],
  Kurfürstendamm: ["Ku'damm"],
  "MV Nord": ["Märkisches Viertel Nord"],
  "MV Süd": ["Märkisches Viertel Süd"],
};

/**
 * Bereitet einen Eintrag für die Suche vor.
 * `ort` steht in der Liste neben dem Namen, `umfeld` darf man dazutippen.
 */
export function sucheintrag(eintrag) {
  const namen = [eintrag.name, ...(eintrag.auch ?? []), ...(RUFNAMEN[eintrag.name] ?? [])];
  const woerter = woerterVon(eintrag.name);
  return {
    ...eintrag,
    formen: [...new Set(namen.flatMap((name) => [vereinfachen(name), ohneUmlaute(name)]))],
    woerter,
    teile: abJedemWort(woerter),
  };
}

/** Bezirke, Bezirksregionen und Kieze. */
export function ortseintraege({ bezirke, regionen, raeume, gebiete }) {
  return [
    ...gebiete.map((gebiet) =>
      gebiet.art === "bezirk"
        ? sucheintrag({
            art: "bezirk", gebiet, name: gebiet.name, auch: gebiet.name.split("-"), gewicht: gebiet.nummern.length,
            ort: `Bezirk mit ${gebiet.nummern.length} Kiezen`, umfeld: "",
          })
        : sucheintrag({
            art: "region", gebiet, name: gebiet.name, gewicht: gebiet.nummern.length,
            ort: bezirke[gebiet.bezirk], umfeld: bezirke[gebiet.bezirk],
          })),
    ...raeume.map((raum, nr) => {
      const ort = `${regionen[raum.region].name}, ${bezirke[raum.bezirk]}`;
      return sucheintrag({ art: "kiez", nr, name: raum.name, gewicht: raum.n, ort, umfeld: ort });
    }),
  ];
}

/** Straßen. Der Ort hilft, gleichnamige zu unterscheiden, wenn nötig mit Kiez und Zahl der Bäume. */
export function strasseneintraege({ bezirke, regionen, raeume }, strassen) {
  const eintraege = strassen.map((strasse) => {
    const kieze = strasse.raeume.filter((_, i) => i % 2 === 0).map((nr) => raeume[nr]);
    const liegtIn = strasse.bezirke.map((nr) => bezirke[nr]);
    const regionsnamen = kieze.map((raum) => regionen[raum.region].name);
    return sucheintrag({
      art: "strasse", strasse, name: strasse.name, gewicht: strasse.n,
      ort: [...regionsnamen.slice(0, 1), ...liegtIn].join(", "),
      umfeld: [...liegtIn, ...regionsnamen, ...kieze.map((raum) => raum.name)].join(" "),
    });
  });
  for (const zusatz of [
    ({ strasse }) => raeume[strasse.raeume[0]]?.name,
    ({ gewicht }) => `${gewicht} ${gewicht === 1 ? "Baum" : "Bäume"}`,
  ]) {
    const anzahl = new Map();
    const schluessel = ({ name, ort }) => `${name}|${ort}`;
    for (const eintrag of eintraege) anzahl.set(schluessel(eintrag), (anzahl.get(schluessel(eintrag)) ?? 0) + 1);
    const doppelte = eintraege.filter((eintrag) => anzahl.get(schluessel(eintrag)) > 1);
    for (const eintrag of doppelte) eintrag.ort = [zusatz(eintrag), eintrag.ort].filter(Boolean).join(", ");
  }
  return eintraege;
}

const GENAU = 5;

function guete({ formen, woerter, teile }, frage) {
  if (formen.includes(frage)) return GENAU;
  // Ganze Wörter zählen mehr: „wedding“ meint eher „Wedding Zentrum“ als „Weddingstraße“.
  let anfang = "";
  if (woerter.some((wort) => (anfang += wort) === frage)) return 4;
  if (formen.some((form) => form.startsWith(frage))) return 3;
  if (teile.some((teil) => teil.startsWith(frage))) return 2;
  if (frage.length > 2 && formen.some((form) => form.includes(frage))) return 1;
  return 0;
}

function liegtBei(eintrag, ort) {
  eintrag.orte ??= abJedemWort(woerterVon(eintrag.umfeld ?? ""));
  return eintrag.orte.some((teil) => teil.startsWith(ort));
}

/** „Reuterstr. 12a, 12047 Berlin“ → „Reuterstr.“ */
const ohneHausnummer = (text) =>
  text
    .replace(/[\s,]+\d{5}\b.*$/, "")
    .replace(/[\s,]+Berlin\s*$/i, "")
    .replace(/[\s,]+\d+\s*[a-z]?(\s*[-–]\s*\d+\s*[a-z]?)?\s*$/i, "");

const RANG = { bezirk: 0, kiez: 1, strasse: 2, region: 3 };

/**
 * Beste Treffer zuerst; bei gleicher Güte nach RANG, dann nach Zahl der Bäume.
 * Versteht auch „Waldstraße Pankow“ und ganze Adressen.
 */
export function suchen(eintraege, eingabe, hoechstens = 8) {
  const finden = (name, ort = "") => {
    const frage = vereinfachen(name);
    if (!frage) return [];
    const gefunden = eintraege
      .map((eintrag) => ({ eintrag, wert: guete(eintrag, frage) }))
      .filter(({ eintrag, wert }) => wert && (!ort || liegtBei(eintrag, ort)))
      .sort(
        (a, b) =>
          b.wert - a.wert ||
          RANG[a.eintrag.art] - RANG[b.eintrag.art] ||
          b.eintrag.gewicht - a.eintrag.gewicht,
      );
    // Gleichnamige stehen immer alle da. „Waldstraße“ gibt es elfmal.
    const genaue = gefunden.filter(({ wert }) => wert === GENAU).length;
    return gefunden.slice(0, Math.max(hoechstens, genaue)).map(({ eintrag }) => eintrag);
  };

  const mitOrt = (text) => {
    const woerter = text.split(/[\s,()]+/).filter((wort) => wort && wort.toLowerCase() !== "in");
    for (let i = woerter.length - 1; i > 0; i--) {
      const name = woerter.slice(0, i).join(" ");
      const ort = vereinfachen(woerter.slice(i).join(" "));
      if (!ort) continue;
      for (const versuch of new Set([name, ohneHausnummer(name)])) {
        const gefunden = finden(versuch, ort);
        if (gefunden.length) return gefunden;
      }
    }
    return [];
  };

  // Die Hausnummer fällt erst weg, wenn sonst nichts passt: „Straße 339“ gibt es wirklich.
  for (const text of new Set([eingabe, ohneHausnummer(eingabe)])) {
    const gefunden = finden(text);
    if (gefunden.length) return gefunden;
    const beiOrt = mitOrt(text);
    if (beiOrt.length) return beiOrt;
  }
  return [];
}
