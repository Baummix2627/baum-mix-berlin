"""Prüft die fertigen Dateien in docs/: Passen alle Summen, und stimmen die
Aussagen auf der Seite noch mit den Daten überein? Nach einem neuen Abruf des
Katasters zeigt dieser Test, welche Texte angepasst werden müssen."""

import csv
import json
import re
import unittest
from collections import Counter, defaultdict
from pathlib import Path

DOCS = Path(__file__).resolve().parent.parent / "docs"
DATEN = json.loads((DOCS / "daten" / "raeume.json").read_text(encoding="utf-8"))
STRASSEN = json.loads((DOCS / "daten" / "strassen.json").read_text(encoding="utf-8"))["strassen"]
KARTE = json.loads((DOCS / "daten" / "karte.json").read_text(encoding="utf-8"))
SEITE = (DOCS / "index.html").read_text(encoding="utf-8")
RAEUME = DATEN["raeume"]


def paare(flach):
    return list(zip(flach[::2], flach[1::2]))


def erwartete_stufe(teil):
    """Die Regel noch einmal ganz schlicht, unabhängig von baummix.py."""
    n = teil["n"]
    if n < 50:
        return 0
    prozent = lambda feld: teil[feld][1] * 100 / n
    hoechster = max(prozent("art") / 10, prozent("gattung") / 20, prozent("familie") / 30)
    return 1 if hoechster <= 1 else 2 if hoechster <= 2 else 3 if hoechster <= 3 else 4


class Summen(unittest.TestCase):
    def test_vollstaendig(self):
        self.assertEqual(len(RAEUME), 542)
        self.assertEqual(len(DATEN["regionen"]), 143)
        self.assertEqual(len(DATEN["bezirke"]), 12)
        self.assertEqual(len({raum["id"] for raum in RAEUME}), 542)

    def test_kein_baum_geht_verloren(self):
        stand, berlin = DATEN["stand"], DATEN["berlin"]
        self.assertEqual(berlin["n"] + berlin["ohne_art"], stand["eintraege"])
        in_raeumen = sum(raum["n"] + raum["ohne_art"] for raum in RAEUME)
        self.assertEqual(in_raeumen + stand["ausserhalb"], stand["eintraege"])

    def test_mix_ergibt_jeweils_die_summe(self):
        for raum in [DATEN["berlin"], *RAEUME]:
            for teil in (raum, raum["alt"], raum["neu"]):
                self.assertEqual(sum(teil["mix"][1::2]), teil["n"], raum.get("name"))
            self.assertLessEqual(raum["alt"]["n"] + raum["neu"]["n"], raum["n"])

    def test_strassen_ergeben_mit_den_namenlosen_den_bestand(self):
        # Straßen ganz ohne Baumangabe stehen nicht in der Datei.
        gezaehlt = sum(sum(strasse[4][1::2]) for strasse in STRASSEN)
        fehlend = DATEN["berlin"]["n"] - gezaehlt
        self.assertTrue(0 < fehlend <= DATEN["stand"]["ohne_strassenname"])
        self.assertEqual(len({strasse[0] for strasse in STRASSEN}), len(STRASSEN))

    def test_regionen_sind_die_summe_ihrer_raeume(self):
        for zeit in ("alt", "neu"):
            summen = defaultdict(Counter)
            for raum in RAEUME:
                summen[raum["region"]].update(dict(paare(raum[zeit]["mix"])))
            for nr, region in enumerate(DATEN["regionen"]):
                self.assertEqual(dict(paare(region[zeit]["mix"])), dict(summen[nr]))


class Bewertung(unittest.TestCase):
    def test_stufe_stimmt_bei_unabhaengiger_rechnung(self):
        for raum in [DATEN["berlin"], *RAEUME]:
            for teil in (raum, raum["alt"], raum["neu"]):
                self.assertEqual(teil["stufe"], erwartete_stufe(teil), raum.get("name"))

    def test_haeufigste_gattung_und_familie_folgen_aus_dem_mix(self):
        for raum in RAEUME:
            if not raum["n"]:
                continue
            self.assertEqual(raum["gattung"][1], max(raum["mix"][1::2]))
            familien = Counter()
            for gattung, menge in paare(raum["mix"]):
                familien[DATEN["gattungen"][gattung][3]] += menge
            self.assertEqual(raum["familie"][1], max(familien.values()))

    def test_vorsichtige_stufe_ist_nie_niedriger(self):
        for raum in RAEUME:
            self.assertGreaterEqual(raum["stufe_hoechstens"], raum["stufe"])


class Karte(unittest.TestCase):
    def test_gleiche_reihenfolge_wie_die_daten(self):
        self.assertEqual([form[0] for form in KARTE["raeume"]], [raum["id"] for raum in RAEUME])
        self.assertEqual([bezirk[0] for bezirk in KARTE["bezirke"]], DATEN["bezirke"])

    def test_pfade_sind_geschlossen(self):
        for form in KARTE["raeume"]:
            self.assertRegex(form[1], r"^(M\d+,\d+l[-\d, ]+z)+$")


class Tabellen(unittest.TestCase):
    def test_csv_und_json_sagen_dasselbe(self):
        with (DOCS / "daten" / "planungsraeume.csv").open(encoding="utf-8", newline="") as datei:
            zeilen = list(csv.DictReader(datei))
        farben = ["zu wenige Bäume", "grün", "gelb", "orange", "rot"]
        for zeile, raum in zip(zeilen, RAEUME, strict=True):
            self.assertEqual(zeile["planungsraum_id"], raum["id"])
            self.assertEqual(int(zeile["baeume"]), raum["n"])
            self.assertEqual(zeile["stufe"], farben[raum["stufe"]])
            self.assertEqual(int(zeile["baeume_ab_2015"]), raum["neu"]["n"])

    def test_mix_tabelle_enthaelt_alle_baeume(self):
        summe = Counter()
        with (DOCS / "daten" / "baum-mix.csv").open(encoding="utf-8", newline="") as datei:
            for zeile in csv.DictReader(datei):
                summe[zeile["planungsraum_id"]] += int(zeile["baeume"])
        self.assertEqual(dict(summe), {raum["id"]: raum["n"] for raum in RAEUME if raum["n"]})


class AussagenAufDerSeite(unittest.TestCase):
    """Sätze im HTML, die nicht als Zahl aus den Daten kommen."""

    def satz(self, text):
        self.assertIn(text, re.sub(r"\s+", " ", re.sub(r"<[^>]+>|&nbsp;", " ", SEITE)).replace("  ", " "))

    def linden(self, jahrzehnt):
        eintrag = next(j for j in DATEN["jahrzehnte"] if j["ab"] == jahrzehnt)
        return dict(paare(eintrag["mix"]))[0] / eintrag["n"]

    def test_jeder_dritte_strassenbaum_ist_eine_linde(self):
        self.satz("Jeder dritte Straßenbaum ist eine Linde. Fällt sie aus, fehlt jeder dritte.")
        self.assertEqual(DATEN["gattungen"][DATEN["berlin"]["gattung"][0]][0], "Tilia")
        self.assertAlmostEqual(DATEN["berlin"]["gattung"][1] / DATEN["berlin"]["n"], 1 / 3, delta=0.02)

    def test_berlin_setzt_zu_viel_auf_eine_karte(self):
        self.satz("Berlin setzt zu viel auf eine Karte")
        linden = 100 * DATEN["berlin"]["gattung"][1] / DATEN["berlin"]["n"]
        self.assertGreater(linden, 1.5 * DATEN["regel"]["gattung"], "deutlich über der Faustregel")

    def test_die_drei_grenzen(self):
        for feld, text in (("art", "von einer Art"), ("gattung", "von einer Gattung"), ("familie", "von einer Familie")):
            self.satz(f"höchstens {DATEN['regel'][feld]} % {text}")

    def test_kein_kiez_haelt_die_regel_ein(self):
        self.satz("Kein einziger hält die Regel ganz ein")
        self.assertEqual([raum["name"] for raum in RAEUME if raum["stufe"] == 1], [])
        self.satz("Berlin insgesamt auch nicht")
        self.assertGreater(DATEN["berlin"]["gattung"][1] / DATEN["berlin"]["n"], DATEN["regel"]["gattung"] / 100)

    def test_linden_nach_jahrzehnten(self):
        self.satz("mehr als jeder zweite eine Linde")
        self.satz("etwa jeder sechste")
        self.assertGreater(self.linden(1940), 0.5)
        self.assertAlmostEqual(self.linden(2020), 1 / 6, delta=0.015)

    def test_zum_ersten_mal_seit_1900_unter_20_prozent(self):
        self.satz("zum ersten Mal seit 1900 unter der Grenze")
        hoechster = {j["ab"]: max(j["mix"][1::2]) / j["n"] for j in DATEN["jahrzehnte"]}
        self.assertLess(hoechster.pop(2020), 0.2)
        self.assertTrue(all(anteil > 0.2 for anteil in hoechster.values()))
        self.assertEqual({j["mix"][0] for j in DATEN["jahrzehnte"]}, {0}, "immer ist es die Linde")

    def test_bezirke_im_vergleich(self):
        self.satz("In Spandau und Neukölln sind rund drei von vier Kiezen rot, in Marzahn-Hellersdorf nur etwa jeder zehnte")
        rot = {}
        for nr, name in enumerate(DATEN["bezirke"]):
            stufen = [raum["stufe"] for raum in RAEUME if raum["bezirk"] == nr and raum["stufe"]]
            rot[name] = stufen.count(4) / len(stufen)
        rang = sorted(rot, key=rot.get)
        self.assertEqual((rang[0], set(rang[-2:])), ("Marzahn-Hellersdorf", {"Spandau", "Neukölln"}))
        self.assertAlmostEqual(rot["Spandau"], 0.75, delta=0.05)
        self.assertAlmostEqual(rot["Neukölln"], 0.75, delta=0.05)
        self.assertAlmostEqual(rot["Marzahn-Hellersdorf"], 0.1, delta=0.03)

    def test_stand_im_text(self):
        monate = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August",
                  "September", "Oktober", "November", "Dezember"]
        for feld in ("amtlich", "abgerufen"):
            jahr, monat, tag = map(int, DATEN["stand"][feld].split("-"))
            self.satz(f"{tag}. {monate[monat - 1]} {jahr}")


class ZahlenInDerReadme(unittest.TestCase):
    def test_readme_passt_zu_den_daten(self):
        readme = re.sub(r"\s+", " ", (DOCS.parent / "README.md").read_text(encoding="utf-8").replace("**", ""))
        tausend = lambda zahl: f"{zahl:,}".replace(",", ".")
        anteil = lambda teil, feld: f"{100 * teil[feld][1] / teil['n']:.1f} %".replace(".", ",")
        berlin, stand = DATEN["berlin"], DATEN["stand"]
        bewertet = [raum for raum in RAEUME if raum["stufe"]]
        alle_drei = sum(
            raum["art"][1] * 10 > raum["n"] and raum["gattung"][1] * 5 > raum["n"]
            and raum["familie"][1] * 10 > 3 * raum["n"] for raum in bewertet)
        vergleichbar = [raum for raum in RAEUME if raum["alt"]["stufe"] and raum["neu"]["stufe"]]
        naeher = sum(raum["neu"]["faktor"] < raum["alt"]["faktor"] for raum in vergleichbar)
        spitze = lambda teil: teil["gattung"][1] / teil["n"]
        nach_gattung = sum(spitze(raum["neu"]) < spitze(raum["alt"]) for raum in vergleichbar)
        for satz in [
            f"Von {len(bewertet)} auswertbaren Kiezen hält kein einziger",
            f"In {alle_drei} sind alle drei Grenzen überschritten",
            f"{anteil(berlin, 'gattung')} aller Straßenbäume sind Linden",
            f"Von {len(vergleichbar)} vergleichbaren Kiezen kommen die neuen Bäume in {naeher} der Regel",
            f"in {len(vergleichbar) - naeher} nicht",
            f"Gattung wären die neuen in {nach_gattung} Kiezen besser",
            f"jede der {tausend(len(STRASSEN))} Straßen finden",
            f"| {anteil(berlin['alt'], 'art')} | {anteil(berlin['neu'], 'art')} | 10 % |",
            f"| {anteil(berlin['alt'], 'gattung')} | {anteil(berlin['neu'], 'gattung')} | 20 % |",
            f"| {anteil(berlin['alt'], 'familie')} | {anteil(berlin['neu'], 'familie')} | 30 % |",
            f"{stand['ausserhalb']} Einträge liegen außerhalb",
            f"| Baumart und Gattung | {tausend(stand['ohne_baumangabe'])} |",
            f"nur Gattung bekannt | {tausend(berlin['nur_gattung'])} |",
            f"| Straßenname | {tausend(stand['ohne_strassenname'])} |",
            f"| {stand['ohne_jahr']} mit Baumart |",
            f"({sum(raum['stufe_hoechstens'] > raum['stufe'] for raum in bewertet)} Kieze)",
        ]:
            with self.subTest(satz):
                self.assertIn(satz, readme)


if __name__ == "__main__":
    unittest.main()
