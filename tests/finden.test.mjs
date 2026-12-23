// Tests für die Suche, mit denselben Einträgen wie auf der Seite. Start: node --test tests/

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { strasseLesen } from "../docs/js/daten.js";
import { ortseintraege, strasseneintraege, suchen, vereinfachen } from "../docs/js/finden.js";
import { gebieteBilden } from "../docs/js/rechnen.js";

const lesen = (pfad) => JSON.parse(readFileSync(new URL(`../docs/daten/${pfad}`, import.meta.url), "utf8"));
const daten = lesen("raeume.json");
daten.gebiete = gebieteBilden(daten);
const strassen = lesen("strassen.json").strassen.map(strasseLesen);
const eintraege = [...ortseintraege(daten), ...strasseneintraege(daten, strassen)];

const finde = (eingabe) => suchen(eintraege, eingabe);
const erster = (eingabe) => finde(eingabe)[0]?.name;
const kennungen = (eingabe) => finde(eingabe).map((t) => t.strasse?.kennung);

test("Namen vereinfachen", () => {
  assert.equal(vereinfachen("Karl-Marx-Straße"), "karlmarxstrasse");
  assert.equal(vereinfachen("karl marx str."), "karlmarxstrasse");
  assert.equal(vereinfachen("Müllerstr"), "muellerstrasse");
  assert.equal(vereinfachen("Straußberger Platz"), "straussbergerplatz");
});

test("Suche findet, was Leute tippen", () => {
  assert.equal(erster("karl marx str"), "Karl-Marx-Straße");
  assert.equal(erster("mullerstr"), "Müllerstraße");
  assert.equal(erster("MUELLERSTRASSE"), "Müllerstraße");
  assert.equal(erster("Kudamm"), "Kurfürstendamm");
  assert.equal(erster("Ku’damm 21"), "Kurfürstendamm");
  assert.equal(erster("kudamm quatsch"), undefined);
  assert.equal(erster("   "), undefined);
  assert.equal(finde("Alex")[0].name, "Alexanderplatz");
});

test("Hausnummer und Postleitzahl stören nicht", () => {
  assert.equal(erster("Karl-Marx-Str. 12a"), "Karl-Marx-Straße");
  assert.equal(erster("unter den linden 5-7"), "Unter den Linden");
  assert.equal(erster("Reuterstraße 12, 12047 Berlin"), "Reuterstraße");
  assert.equal(erster("Reuterstraße, Berlin"), "Reuterstraße");
  assert.equal(erster("Straße des 17. Juni 135"), "Straße des 17. Juni");
  assert.equal(erster("Straße 339"), "Straße 339");
});

test("Bezirke und Ortsteile führen zu ihren Kiezen", () => {
  for (const [eingabe, art, name] of [
    ["Kreuzberg", "bezirk", "Friedrichshain-Kreuzberg"], ["Neukölln", "bezirk", "Neukölln"],
    ["schoneberg", "bezirk", "Tempelhof-Schöneberg"], ["Köpenick", "bezirk", "Treptow-Köpenick"],
    ["Moabit", "region", "Moabit West"], ["Wedding", "region", "Wedding Zentrum"],
    ["Friedenau", "region", "Friedenau West"], ["Märkisches Viertel", "region", "MV Süd"],
  ]) {
    const passend = finde(eingabe).filter((t) => t.art === art).map((t) => t.name);
    assert.ok(passend.includes(name), `${eingabe}: ${passend}`);
    assert.equal(finde(eingabe)[0].art, art, eingabe);
  }
});

test("Name und Ort zusammen", () => {
  const erste = (eingabe) => `${finde(eingabe)[0]?.name}: ${finde(eingabe)[0]?.ort}`;
  assert.equal(erste("Waldstraße Pankow"), "Waldstraße: Blankenfelde/Niederschönhausen, Pankow");
  assert.equal(erste("Waldstr. 5, Pankow"), erste("Waldstraße Pankow"));
  assert.equal(erste("waldstraße in grünau"), "Waldstraße: Grünau, Treptow-Köpenick");
  assert.equal(erste("Hauptstraße (Schöneberg)"), "Hauptstraße: Schöneberg Südost, Tempelhof-Schöneberg");
  const koepenick = finde("Waldstraße Treptow-Köpenick").filter((t) => t.name === "Waldstraße");
  assert.equal(koepenick.length, strassen.filter((s) => s.name === "Waldstraße" && s.bezirke.includes(daten.bezirke.indexOf("Treptow-Köpenick"))).length);
  assert.deepEqual(finde("Waldstraße Hamburg"), []);
});

test("Gleichnamige Straßen lassen sich in der Liste unterscheiden", () => {
  const zeilen = eintraege.filter((t) => t.art === "strasse").map((t) => `${t.name}, ${t.ort}`);
  assert.equal(new Set(zeilen).size, strassen.length);
});

test("Gleiche Güte: Kiez vor Straße, Straße vor Bezirksregion", () => {
  assert.equal(finde("Reuterplatz")[0].art, "kiez");
  const arten = finde("Schloßstraße").map((t) => t.art);
  assert.ok(arten.indexOf("strasse") < arten.indexOf("region"), arten.join());
});

test("Jede Straße steht unter den Vorschlägen, auch wenn es den Namen elfmal gibt", () => {
  const jeName = Map.groupBy(strassen, (s) => s.name);
  assert.equal(jeName.get("Waldstraße").length, 11);
  for (const [name, gleiche] of jeName) {
    const gefunden = new Set(kennungen(name));
    for (const { kennung } of gleiche) assert.ok(gefunden.has(kennung), `${name} (${kennung})`);
  }
});

test("Jeder Kiez und jede Bezirksregion steht unter den Vorschlägen", () => {
  daten.raeume.forEach(({ name }, nr) => assert.ok(finde(name).some((t) => t.art === "kiez" && t.nr === nr), name));
  for (const gebiet of daten.gebiete) assert.ok(finde(gebiet.name).some((t) => t.gebiet === gebiet), gebiet.name);
});

test("Bezirke und Bezirksregionen enthalten jeden Kiez genau einmal", () => {
  for (const art of ["bezirk", "region"]) {
    const nummern = daten.gebiete.filter((g) => g.art === art).flatMap((g) => g.nummern);
    assert.equal(nummern.length, 542);
    assert.equal(new Set(nummern).size, 542);
  }
  daten.regionen.forEach((region, i) => {
    const { nummern } = daten.gebiete.find((g) => g.art === "region" && g.id === region.id);
    assert.ok(nummern.every((nr) => daten.raeume[nr].region === i), region.name);
    assert.equal(nummern.reduce((summe, nr) => summe + daten.raeume[nr].n, 0), region.n, region.name);
  });
});
