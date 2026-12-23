// Tests für die Rechenfunktionen der Seite. Start: node --test tests/

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  anteilKlasse, anteilText, aufzaehlen, ausfallSatz, faktorText, kennzahlen, nachbar, prozent, stapelTeilen,
} from "../docs/js/rechnen.js";
import { BLATTFORMEN } from "../docs/js/blattformen.js";

const lesen = (pfad) => readFileSync(new URL(`../docs/${pfad}`, import.meta.url), "utf8");
const daten = JSON.parse(lesen("daten/raeume.json"));
const karte = JSON.parse(lesen("daten/karte.json"));

test("Zahlen im HTML sind die aus den Daten", () => {
  const seite = lesen("index.html").replaceAll("&nbsp;", "\u00a0");
  const zahlen = kennzahlen(daten);
  const stellen = [...seite.matchAll(/data-zahl="(\w+)"[^>]*>([^<]*)</g)];
  assert.ok(stellen.length > 15);
  for (const [, name, text] of stellen) assert.equal(text, zahlen[name], name);
});

test("Prozente", () => {
  assert.equal(prozent(150148, 433139, 1), "34,7\u00a0%");
  assert.equal(prozent(1, 1000), "unter 1\u00a0%");
  assert.equal(prozent(0, 1000), "0\u00a0%");
  assert.equal(prozent(0, 0), "0\u00a0%");
  assert.equal(anteilText(94, 100, 20), "94,0\u00a0%");
  assert.equal(anteilText(6, 20, 30), "30,0\u00a0%");
  // Knapp neben einer Grenze darf die Zahl nicht so aussehen, als läge sie genau darauf.
  assert.equal(anteilText(3003, 10000, 30), "30,03\u00a0%");
  assert.deepEqual([4.71, 2, 3.014, 1.999, 2.96].map(faktorText), ["4,7", "2,0", "3,01", "1,999", "2,96"]);
  for (const { stufe, faktor, name } of daten.raeume.filter((raum) => raum.stufe)) {
    const zahl = Number(faktorText(faktor).replace(",", "."));
    assert.equal(zahl <= 1 ? 1 : zahl <= 2 ? 2 : zahl <= 3 ? 3 : 4, stufe, name);
  }
});

test("Aufzählen", () => {
  assert.equal(aufzaehlen([]), "");
  assert.equal(aufzaehlen(["Linden"]), "Linden");
  assert.equal(aufzaehlen(["Linden", "Ahorne", "Eichen"]), "Linden, Ahorne und Eichen");
});

test("Im Kartenstapel geht kein Baum verloren", () => {
  for (const { mix, n, name } of [daten.berlin, ...daten.raeume]) {
    if (!n) continue;
    const { summe, eigene, rest } = stapelTeilen(mix);
    assert.equal(summe, n, name);
    assert.equal(eigene.reduce((s, [, menge]) => s + menge, 0) + rest.menge, n, name);
    assert.ok(eigene.length >= 1 && eigene.length <= 7, name);
    assert.notEqual(rest.gattungen, 1, `${name}: eine einzelne Gattung bekommt ihre eigene Karte`);
    assert.equal(rest.gattungen === 0, rest.menge === 0, name);
    // Wer unter „Alle anderen“ steckt, ist seltener als jede eigene Karte.
    if (rest.gattungen) assert.ok(mix[2 * eigene.length + 1] <= eigene.at(-1)[1], name);
  }
});

test("Was fehlt, wenn Karten ausfallen", () => {
  assert.equal(ausfallSatz(150148, 433139), "35 von 100 Bäumen fehlen, insgesamt 150.148.");
  assert.equal(ausfallSatz(2, 200), "1 von 100 Bäumen fehlt, insgesamt 2.");
  assert.equal(ausfallSatz(1, 900), "Nicht einmal einer von 100 Bäumen fehlt, insgesamt 1.");
  assert.equal(ausfallSatz(40, 63), "40 von 63 Bäumen fehlen.");
  assert.equal(ausfallSatz(1, 63), "1 von 63 Bäumen fehlt.");
  assert.equal(ausfallSatz(63, 63), "Dann steht hier kein Straßenbaum mehr.");
});

test("Jede häufige Gattung hat ein Blatt und jede Kartenfarbe ihren Eintrag", () => {
  const haeufig = daten.gattungen.slice(0, 19).map(([botanisch]) => botanisch).filter((name) => name !== "Sophora");
  for (const name of [...haeufig, "andere"]) {
    const [umriss, adern] = BLATTFORMEN[name] ?? [];
    assert.match(umriss ?? "", /^M[\d. -]+l[\d. -]+z/, name);
    assert.equal(typeof adern, "string", name);
  }
  const stil = lesen("stil.css");
  const farben = [...lesen("js/stapel.js").match(/FARBIG = new Set\(\[([^\]]+)\]/)[1].matchAll(/"(\w+)"/g)].map(([, name]) => name);
  assert.ok(farben.length >= 10);
  for (const name of [...farben, "andere"]) assert.ok(stil.includes(`.k-${name} {`), name);
});

test("Alle Symbole der Seite gibt es", () => {
  const seite = lesen("index.html");
  const vorhanden = new Set([...seite.matchAll(/<symbol id="i-(\w+)"/g)].map(([, name]) => name));
  const skripte = ["konto", "stapel", "suche", "karte", "app"].map((name) => lesen(`js/${name}.js`)).join("\n");
  const benutzt = [...seite.matchAll(/href="#i-(\w+)"/g), ...skripte.matchAll(/(?:symbol|rund|sagen)\("(\w+)"/g)].map(([, name]) => name);
  assert.ok(benutzt.length > 15);
  for (const name of benutzt) assert.ok(vorhanden.has(name), name);
});

test("Klassen der Gattungskarte", () => {
  assert.deepEqual([0, 5, 6, 20, 21, 60, 61, 100].map((x) => anteilKlasse(x, 100)), [0, 0, 1, 2, 3, 4, 5, 5]);
});

test("Mit den Pfeiltasten ist jeder Kiez erreichbar", () => {
  const punkte = karte.raeume.map(([, , x, y]) => [x, y]);
  const erreicht = new Set([0]);
  const offen = [0];
  while (offen.length) {
    const von = offen.pop();
    for (const richtung of ["links", "rechts", "hoch", "runter"]) {
      const nr = nachbar(punkte, von, richtung);
      if (!erreicht.has(nr)) offen.push(nr);
      erreicht.add(nr);
    }
  }
  assert.equal(erreicht.size, 542);
});
