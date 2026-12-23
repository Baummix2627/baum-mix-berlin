"""Schritt 3: Bäume den Planungsräumen zuordnen, zählen, Faustregel prüfen.

Liest daten/roh/ (siehe laden.py) seitenweise und schreibt nach docs/daten/:
  raeume.json          alles für die App: Berlin, 542 Räume, 143 Regionen
  strassen.json        Baum-Mix je Straße für die Suche
  planungsraeume.csv   die Ergebnisse als Tabelle
  baum-mix.csv         Bäume je Planungsraum und Gattung, alt und neu

Aufruf:  python skripte/auswerten.py
"""

from __future__ import annotations

import csv
import gzip
import json
import re
from collections import Counter, defaultdict
from collections.abc import Iterator
from pathlib import Path

import shapely
from shapely import STRtree

import baummix as bm
from baummix import Befund, Mix, Taxon
from laden import ROH, WURZEL

DATEN = WURZEL / "daten"
ZIEL = WURZEL / "docs" / "daten"

# Letzte amtliche Überarbeitung laut Metadaten des Geoportals (Datensatz
# 3368004a-d596-336a-8fdf-c4391f3313dd). Bei neuem Abruf dort nachsehen.
AMTLICHER_STAND = "2026-04-09"

ARTEN_JE_RAUM = 8
ERSTES_JAHRZEHNT = 1900  # davor stehen heute nur noch wenige Bäume


# --- Einlesen -------------------------------------------------------------------

def tabelle(name: str) -> list[dict[str, str]]:
    with (DATEN / name).open(encoding="utf-8", newline="") as datei:
        return list(csv.DictReader(datei))


def baumseiten() -> Iterator[list[dict[str, str]]]:
    """Gibt die Bäume seitenweise aus, damit der Speicher klein bleibt."""
    for pfad in sorted(ROH.glob("baeume_*.csv.gz")):
        with gzip.open(pfad, "rt", encoding="utf-8", newline="") as datei:
            yield list(csv.DictReader(datei))


def planungsraeume() -> list[dict]:
    with gzip.open(ROH / "planungsraeume.geojson.gz", "rt", encoding="utf-8") as datei:
        raeume = json.load(datei)["features"]
    return sorted(raeume, key=lambda raum: raum["properties"]["plr_id"])


def sauber(name: str) -> str:
    """Überzählige Leerzeichen weg, im Kataster hängen teils welche an."""
    return " ".join(name.split())


def flaeche(raum: dict) -> shapely.Geometry:
    return shapely.from_geojson(json.dumps(raum["geometry"]))


def punkt(baum: dict[str, str]) -> tuple[float, float]:
    x, y = baum["geom"].removeprefix("POINT (").removesuffix(")").split()
    return float(x), float(y)


def raum_je_baum(baeume: list[dict[str, str]], suchbaum: STRtree) -> list[int | None]:
    """Nummer des Planungsraums je Baum. Liegt ein Baum genau auf einer
    Grenze, gewinnt der Raum mit der kleineren Nummer."""
    punkte = shapely.points([punkt(baum) for baum in baeume])
    treffer: list[int | None] = [None] * len(baeume)
    for baum, raum in zip(*suchbaum.query(punkte, predicate="intersects").tolist()):
        if treffer[baum] is None or raum < treffer[baum]:
            treffer[baum] = raum
    return treffer


# --- Deutsche Namen -------------------------------------------------------------

def artname(roh: str) -> str:
    """„Berg-Ahorn, Weiss-Ahorn“ wird „Berg-Ahorn“, Sortennamen fallen weg."""
    name = re.split(r"[,'´(]", roh, maxsplit=1)[0].strip()
    return name.replace("Weiss", "Weiß").replace("Süss", "Süß").replace("weiss", "weiß")


# --- Ergebnis zusammenstellen ---------------------------------------------------

class Register:
    """Vergibt laufende Nummern für Arten, damit Namen nur einmal in der
    Ausgabe stehen."""

    def __init__(self, gattung_nr: dict[str, int], namen: dict[str, str]) -> None:
        self.gattung_nr = gattung_nr
        self.namen = namen
        self.nummer: dict[Taxon, int] = {}

    def __call__(self, art: Taxon) -> int:
        return self.nummer.setdefault(art, len(self.nummer))

    def ausgabe(self) -> list[list]:
        return [
            [art.name, self.namen.get(art.name, art.name), self.gattung_nr[art.gattung]]
            for art in self.nummer
        ]


def befund_ausgabe(mix: Mix, art_nr: Register, familie_nr: dict[str, int]) -> dict:
    befund: Befund = bm.pruefen(mix)
    ausgabe = {"n": befund.baeume, "stufe": befund.stufe}
    if befund.baeume:
        ausgabe |= {
            "faktor": round(float(befund.faktor), 3),
            "gattung": [art_nr.gattung_nr[befund.gattung], befund.gattung_menge],
            "familie": [familie_nr[befund.familie], befund.familie_menge],
        }
        if befund.art:
            ausgabe["art"] = [art_nr(befund.art), befund.art_menge]
    return ausgabe


def mix_ausgabe(mix: Mix, gattung_nr: dict[str, int]) -> list[int]:
    """Flache Liste: Gattung, Anzahl, Gattung, Anzahl … nach Häufigkeit."""
    return [
        wert
        for gattung, menge in bm.rangliste(mix.gattungen, len(mix.gattungen))
        for wert in (gattung_nr[gattung], menge)
    ]


def json_schreiben(pfad: Path, inhalt: object) -> None:
    text = json.dumps(inhalt, ensure_ascii=False, separators=(",", ":"))
    pfad.write_text(text + "\n", encoding="utf-8")


def prozent(menge: int, gesamt: int) -> str:
    return f"{100 * menge / gesamt:.1f}" if gesamt else ""


def main() -> int:
    stand = json.loads((ROH / "stand.json").read_text(encoding="utf-8"))
    abrufjahr = int(stand["abgerufen"][:4])
    synonyme = {z["name_im_kataster"]: z["gezaehlt_als"] for z in tabelle("synonyme.csv")}
    familie_von = {z["gattung"]: z["familie"] for z in tabelle("familien.csv")}
    gattung_deutsch = {z["gattung"]: z for z in tabelle("gattungen_deutsch.csv")}
    familie_deutsch = {z["familie"]: z["deutsch"] for z in tabelle("familien_deutsch.csv")}

    raeume = planungsraeume()
    suchbaum = STRtree([flaeche(raum) for raum in raeume])
    eigenschaften = [raum["properties"] for raum in raeume]

    gesamt = [Mix() for _ in raeume]
    alt = [Mix() for _ in raeume]
    neu = [Mix() for _ in raeume]
    draussen, draussen_alt, draussen_neu = Mix(), Mix(), Mix()
    strassen: dict[tuple[str, str], dict] = {}
    ohne_strassenname = 0
    namen_roh: dict[str, Counter[tuple[bool, str]]] = defaultdict(Counter)
    jahrzehnte: dict[int, Mix] = defaultdict(Mix)
    ohne_jahr = 0
    leer = 0

    for seite in baumseiten():
        for baum, raum in zip(seite, raum_je_baum(seite, suchbaum)):
            art = bm.taxon(baum["art_bot"], synonyme)
            jahr = bm.pflanzjahr(baum["pflanzjahr"], abrufjahr)
            if not baum["art_bot"]:
                leer += 1
            if jahr is None and art:
                ohne_jahr += 1
            if art:
                ohne_sorte = "'" not in baum["art_dtsch"]
                namen_roh[art.name][ohne_sorte, artname(baum["art_dtsch"])] += 1

            (draussen if raum is None else gesamt[raum]).dazu(art, familie_von)
            if jahr is not None:
                jahrzehnte[jahr // 10 * 10].dazu(art, familie_von)
                if jahr >= bm.NEU_AB:
                    (draussen_neu if raum is None else neu[raum]).dazu(art, familie_von)
                else:
                    (draussen_alt if raum is None else alt[raum]).dazu(art, familie_von)

            name = sauber(baum["strname"])
            if not name:
                ohne_strassenname += 1
                continue
            schluessel = (baum["strnr"] or "ohne-" + baum["bezirk"], name)
            strasse = strassen.setdefault(
                schluessel,
                {"mix": Mix(), "neu": 0, "raeume": Counter(), "bezirke": Counter()},
            )
            strasse["mix"].dazu(art, familie_von)
            strasse["neu"] += jahr is not None and jahr >= bm.NEU_AB and art is not None
            if art:  # wie im Baum-Mix, sonst passt die Kiezliste nicht zur Gesamtzahl der Straße
                strasse["bezirke"][baum["bezirk"] if raum is None else eigenschaften[raum]["bez"][5:]] += 1
                if raum is not None:
                    strasse["raeume"][raum] += 1

    berlin = bm.zusammen([*gesamt, draussen])
    berlin_alt = bm.zusammen([*alt, draussen_alt])
    berlin_neu = bm.zusammen([*neu, draussen_neu])
    if berlin.gesamt != stand["strassenbaeume"]:
        raise SystemExit("Es sind nicht alle Bäume gezählt worden.")

    # Nummern: häufige Gattungen und Familien zuerst.
    gattungen = [g for g, _ in bm.rangliste(berlin.gattungen, len(berlin.gattungen))]
    familien = [f for f, _ in bm.rangliste(berlin.familien, len(berlin.familien))]
    gattung_nr = {g: i for i, g in enumerate(gattungen)}
    familie_nr = {f: i for i, f in enumerate(familien)}

    # Artname: der häufigste Name ohne Sortenzusatz, sonst der häufigste überhaupt.
    namen = {
        art: max(zaehler.items(), key=lambda e: (e[0][0], e[1], e[0][1]))[0][1]
        for art, zaehler in namen_roh.items()
    }
    namen |= {z["art"]: z["deutsch"] for z in tabelle("arten_deutsch.csv")}
    art_nr = Register(gattung_nr, namen)

    def eintrag(gesamt: Mix, alt: Mix, neu: Mix) -> dict:
        def teil(mix: Mix) -> dict:
            return befund_ausgabe(mix, art_nr, familie_nr) | {
                "mix": mix_ausgabe(mix, gattung_nr)
            }

        bekannte = Counter({a: m for a, m in gesamt.arten.items() if a.art_bekannt})
        return teil(gesamt) | {
            "ohne_art": gesamt.ohne_art,
            "nur_gattung": sum(m for a, m in gesamt.arten.items() if not a.art_bekannt),
            "stufe_hoechstens": bm.pruefen_vorsichtig(gesamt).stufe,
            "arten": [w for a, m in bm.rangliste(bekannte, ARTEN_JE_RAUM) for w in (art_nr(a), m)],
            "alt": teil(alt),
            "neu": teil(neu),
        }

    bezirke = sorted({e["bez"][5:] for e in eigenschaften})
    region_raeume: dict[str, list[int]] = defaultdict(list)
    for nummer, e in enumerate(eigenschaften):
        region_raeume[e["bzr_id"]].append(nummer)
    region_nr = {region: i for i, region in enumerate(sorted(region_raeume))}

    ausgabe = {
        "stand": {
            "amtlich": AMTLICHER_STAND,
            "abgerufen": stand["abgerufen"][:10],
            "eintraege": stand["strassenbaeume"],
            "ohne_baumangabe": berlin.ohne_art,
            "davon_leer": leer,
            "ohne_jahr": ohne_jahr,
            "ausserhalb": draussen.gesamt,
        },
        "regel": {
            "art": bm.GRENZE_ART,
            "gattung": bm.GRENZE_GATTUNG,
            "familie": bm.GRENZE_FAMILIE,
            "mindestzahl": bm.MINDESTZAHL,
            "neu_ab": bm.NEU_AB,
        },
        "gattungen": [
            [g, gattung_deutsch[g]["einzahl"], gattung_deutsch[g]["mehrzahl"], familie_nr[familie_von[g]]]
            for g in gattungen
        ],
        "familien": [[f, familie_deutsch[f]] for f in familien],
        "bezirke": bezirke,
        "berlin": eintrag(berlin, berlin_alt, berlin_neu),
        # Heutiger Bestand nach Pflanzjahrzehnt, damit sich zeigen lässt, wie
        # sich die Mischung der Pflanzungen verändert hat.
        "jahrzehnte": [
            {"ab": ab, "n": jahrzehnte[ab].auswertbar, "mix": mix_ausgabe(jahrzehnte[ab], gattung_nr)}
            for ab in sorted(jahrzehnte)
            if ab >= ERSTES_JAHRZEHNT
        ],
        "raeume": [
            {
                "id": e["plr_id"],
                "name": sauber(e["plr_name"]),
                "bezirk": bezirke.index(e["bez"][5:]),
                "region": region_nr[e["bzr_id"]],
            }
            | eintrag(gesamt[i], alt[i], neu[i])
            for i, e in enumerate(eigenschaften)
        ],
        "regionen": [],
    }
    for region in sorted(region_raeume):
        nummern = region_raeume[region]
        summen = (bm.zusammen(teil[i] for i in nummern) for teil in (gesamt, alt, neu))
        voll = eintrag(*summen)
        ausgabe["regionen"].append(
            {
                "id": region,
                "name": sauber(eigenschaften[nummern[0]]["bzr_name"]),
                "bezirk": bezirke.index(eigenschaften[nummern[0]]["bez"][5:]),
                "n": voll["n"],
                "alt": voll["alt"],
                "neu": voll["neu"],
            }
        )

    # Straßen, nach Namen sortiert. Kennung ist die amtliche Straßennummer.
    vergeben: Counter[str] = Counter()
    liste = []
    for (nummer, name), strasse in sorted(strassen.items(), key=lambda e: (e[0][1], e[0][0])):
        vergeben[nummer] += 1
        kennung = nummer if vergeben[nummer] == 1 else f"{nummer}-{vergeben[nummer]}"
        mix: Mix = strasse["mix"]
        if not mix.auswertbar:
            continue
        bekannte = Counter({a: m for a, m in mix.arten.items() if a.art_bekannt})
        liste.append(
            [
                kennung,
                name,
                [bezirke.index(b) for b, _ in bm.rangliste(strasse["bezirke"], 12) if b],
                strasse["neu"],
                mix_ausgabe(mix, gattung_nr),
                [w for a, m in bm.rangliste(bekannte, 3) for w in (art_nr(a), m)],
                [w for r, m in bm.rangliste(strasse["raeume"], 99) for w in (r, m)],
            ]
        )
    ausgabe["stand"]["ohne_strassenname"] = ohne_strassenname
    ausgabe["arten"] = art_nr.ausgabe()

    ZIEL.mkdir(parents=True, exist_ok=True)
    json_schreiben(ZIEL / "raeume.json", ausgabe)
    json_schreiben(
        ZIEL / "strassen.json",
        {
            "felder": ["kennung", "name", "bezirke", "neu", "mix", "arten", "raeume"],
            "strassen": liste,
        },
    )
    csv_raeume(ZIEL / "planungsraeume.csv", eigenschaften, gesamt, alt, neu, namen, gattung_deutsch, familie_deutsch)
    csv_mix(ZIEL / "baum-mix.csv", eigenschaften, gesamt, alt, neu, gattung_deutsch, familie_von)

    stufen = Counter(raum["stufe"] for raum in ausgabe["raeume"])
    print(f"{berlin.gesamt} Einträge, davon {berlin.auswertbar} mit Baumangabe.")
    print("Räume je Stufe:", {n: stufen[i] for i, n in enumerate(["grau", "grün", "gelb", "orange", "rot"])})
    print(f"{len(liste)} Straßen, {ohne_strassenname} Bäume ohne Straßennamen.")
    return 0


# --- Tabellen zum Weiterverwenden -----------------------------------------------

def csv_raeume(pfad, eigenschaften, gesamt, alt, neu, namen, gattung_deutsch, familie_deutsch) -> None:
    stufen = ["zu wenige Bäume", "grün", "gelb", "orange", "rot"]
    with pfad.open("w", encoding="utf-8", newline="") as datei:
        schreiber = csv.writer(datei, lineterminator="\n")
        schreiber.writerow(
            [
                "planungsraum_id", "planungsraum", "bezirk", "bezirksregion",
                "baeume", "eintraege_ohne_baumangabe", "stufe", "faktor_zur_faustregel",
                "haeufigste_art", "haeufigste_art_botanisch", "anteil_art_prozent",
                "haeufigste_gattung", "haeufigste_gattung_botanisch", "anteil_gattung_prozent",
                "haeufigste_familie", "haeufigste_familie_botanisch", "anteil_familie_prozent",
                "baeume_vor_2015", "haeufigste_gattung_vor_2015", "anteil_vor_2015_prozent",
                "baeume_ab_2015", "haeufigste_gattung_ab_2015", "anteil_ab_2015_prozent",
            ]
        )
        for e, g, a, n in zip(eigenschaften, gesamt, alt, neu):
            b, ba, bn = bm.pruefen(g), bm.pruefen(a), bm.pruefen(n)
            deutsch = lambda gattung: gattung_deutsch[gattung]["einzahl"] if gattung else ""
            schreiber.writerow(
                [
                    e["plr_id"], sauber(e["plr_name"]), e["bez"][5:], sauber(e["bzr_name"]),
                    b.baeume, g.ohne_art, stufen[b.stufe], f"{float(b.faktor):.2f}" if b.baeume else "",
                    namen.get(b.art.name, "") if b.art else "", b.art.name if b.art else "", prozent(b.art_menge, b.baeume),
                    deutsch(b.gattung), b.gattung or "", prozent(b.gattung_menge, b.baeume),
                    familie_deutsch.get(b.familie, ""), b.familie or "", prozent(b.familie_menge, b.baeume),
                    ba.baeume, deutsch(ba.gattung), prozent(ba.gattung_menge, ba.baeume),
                    bn.baeume, deutsch(bn.gattung), prozent(bn.gattung_menge, bn.baeume),
                ]
            )


def csv_mix(pfad, eigenschaften, gesamt, alt, neu, gattung_deutsch, familie_von) -> None:
    with pfad.open("w", encoding="utf-8", newline="") as datei:
        schreiber = csv.writer(datei, lineterminator="\n")
        schreiber.writerow(
            ["planungsraum_id", "gattung", "gattung_deutsch", "familie",
             "baeume", "baeume_vor_2015", "baeume_ab_2015"]
        )
        for e, g, a, n in zip(eigenschaften, gesamt, alt, neu):
            for gattung, menge in bm.rangliste(g.gattungen, len(g.gattungen)):
                schreiber.writerow(
                    [e["plr_id"], gattung, gattung_deutsch[gattung]["einzahl"], familie_von[gattung],
                     menge, a.gattungen[gattung], n.gattungen[gattung]]
                )


if __name__ == "__main__":
    raise SystemExit(main())
