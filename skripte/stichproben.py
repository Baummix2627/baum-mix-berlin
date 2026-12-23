"""Schritt 5: Ergebnisse der App gegen den amtlichen Dienst prüfen.

Die Zahlen der App (docs/daten/) werden mit dem WFS-Dienst des Geoportals
verglichen. Bei Kiezen sucht der Dienst selbst alle Bäume in den genauen Grenzen
des Planungsraums heraus, bei Straßen alle Bäume mit der amtlichen
Straßennummer. In dieser rohen Liste wird schlicht nachgezählt. Die Zuordnung
und Zählung aus auswerten.py ist daran nicht beteiligt.

Schreibt stichproben/Stichproben.md (zum Lesen und Abhaken) und
stichproben/proben.js (für die Prüfseite stichproben/pruefen.html).

Aufruf:  python skripte/stichproben.py           24 Stichproben
         python skripte/stichproben.py --alle    dazu alle 542 Räume
"""

from __future__ import annotations

import csv
import io
import json
import re
import statistics
import sys
import urllib.parse
import urllib.request
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor

import shapely

from auswerten import ZIEL, baumseiten, flaeche, planungsraeume, punkt, tabelle
from laden import BAUM_EBENE, DIENST, KENNUNG, WURZEL

ORDNER = WURZEL / "stichproben"

# Aus jedem Bezirk ein Kiez, dabei alle vorkommenden Stufen.
KIEZE = [
    "01200629", "02200211", "03300412", "04300415", "05100207", "06200419",
    "07501031", "08100311", "09401431", "10200421", "11300616", "12400721",
]
# Bekannte Straßen und sechs kleine, die sich auf der Karte abzählen lassen.
STRASSEN = [
    "03681", "02330", "43378", "16253", "02642", "41506",
    "02416", "42758", "03301", "42103", "08839", "04930",
]
STUFEN = ["Grau", "Grün", "Gelb", "Orange", "Rot"]


def dienst(ort: str, **angaben: str) -> str:
    """Fragt den Dienst nach den Straßenbäumen an einem Ort. Umrisse sind zu
    lang für eine Adresse, deshalb geht die Anfrage als Formular hinaus."""
    daten = urllib.parse.urlencode(
        {
            "SERVICE": "WFS", "VERSION": "2.0.0", "REQUEST": "GetFeature",
            "TYPENAMES": BAUM_EBENE, "CQL_FILTER": ort, **angaben,
        }
    ).encode()
    anfrage = urllib.request.Request(DIENST + "baumbestand", daten, {"User-Agent": KENNUNG})
    # Die Adresse ist die feste Konstante DIENST, nichts davon kommt von außen.
    with urllib.request.urlopen(anfrage, timeout=60) as antwort:  # nosemgrep
        return antwort.read().decode("utf-8")


def eintraege(ort: str) -> int:
    treffer = re.search(r'numberMatched="(\d+)"', dienst(ort, RESULTTYPE="hits"))
    if not treffer:
        raise RuntimeError("Der Dienst hat keine Anzahl geliefert.")
    return int(treffer.group(1))


def nachzaehlen(probe: dict, abrufjahr: int) -> list[int]:
    """Zählt in der rohen Liste des Dienstes: alle, Gattung, Art, seit 2015."""
    text = dienst(probe["ort"], OUTPUTFORMAT="csv", PROPERTYNAME="gattung,art_bot,pflanzjahr")
    baeume = [b for b in csv.DictReader(io.StringIO(text)) if b["gattung"] not in ("", "Unbekannt")]
    schreibweisen = tuple(probe["schreibweisen"])

    def ist_art(name: str) -> bool:
        name = name.lower()
        return name in schreibweisen or name.startswith(tuple(f"{s} " for s in schreibweisen))

    return [
        len(baeume),
        sum(b["gattung"] == probe["gattung_botanisch"] for b in baeume),
        sum(ist_art(b["art_bot"]) for b in baeume),
        sum(b["pflanzjahr"] in {str(j) for j in range(2015, abrufjahr + 1)} for b in baeume),
    ]


def portal(x: float, y: float, zoom: int) -> str:
    """Link ins Geoportal: Straßenbäume und Planungsräume an dieser Stelle."""
    return (
        "https://gdi.berlin.de/viewer/main/?LAYERIDS=hintergrund_default_grau,"
        "lor_2021:a_lor_plr_2021,baumbestand:strassenbaeume"
        "&VISIBILITY=true,true,true&TRANSPARENCY=0,0,0"
        f"&CENTER={x:.0f},{y:.0f}&ZOOMLEVEL={zoom}"
    )


def schreibweisen(name: str, synonyme: dict[str, str]) -> list[str]:
    """Alle Namen, unter denen eine Art im Kataster stehen kann, klein geschrieben."""
    namen = [name, *(alt for alt, neu in synonyme.items() if neu == name)]
    formen = []
    for eintrag in namen:
        gattung, art = eintrag.lower().split(" ")
        formen += [f"{gattung} {art}", f"{gattung} x {art}", f"{gattung} × {art}"]
    return formen


def main() -> int:
    daten = json.loads((ZIEL / "raeume.json").read_text(encoding="utf-8"))
    strassen = json.loads((ZIEL / "strassen.json").read_text(encoding="utf-8"))["strassen"]
    synonyme = {z["name_im_kataster"]: z["gezaehlt_als"] for z in tabelle("synonyme.csv")}
    abrufjahr = int(daten["stand"]["abgerufen"][:4])
    raeume = {raum["id"]: raum for raum in daten["raeume"]}
    flaechen = {raum["properties"]["plr_id"]: flaeche(raum) for raum in planungsraeume()}

    def in_flaeche(kennung: str) -> str:
        # Volle Genauigkeit: Manche Bäume stehen nur Millimeter neben der Grenze.
        return f"INTERSECTS(geom, {flaechen[kennung].wkt})"

    orte = defaultdict(list)
    for seite in baumseiten():
        for baum in seite:
            if baum["strnr"] in STRASSEN:
                orte[baum["strnr"]].append(punkt(baum))

    proben = []
    for kennung in KIEZE:
        raum = raeume[kennung]
        mitte = shapely.point_on_surface(flaechen[kennung])
        proben.append({
            "sorte": "Kiez", "name": raum["name"], "bezirk": daten["bezirke"][raum["bezirk"]],
            "stufe": STUFEN[raum["stufe"]], "link": f"#kiez={kennung}",
            "ort": in_flaeche(kennung),
            "n": raum["n"], "neu": raum["neu"]["n"],
            "gattung": raum["gattung"], "art": raum["art"],
            "karte": portal(mitte.x, mitte.y, 6),
        })
    je_nummer = {strasse[0]: strasse for strasse in strassen}
    for kennung in STRASSEN:
        _, name, bezirke, neu, mix, arten, _ = je_nummer[kennung]
        xs, ys = zip(*orte[kennung])
        klein = sum(mix[1::2]) < 20
        proben.append({
            "sorte": "Straße", "name": name, "bezirk": ", ".join(daten["bezirke"][b] for b in bezirke),
            "stufe": "", "link": f"#strasse={kennung}", "ort": f"strnr = '{kennung}'",
            "n": sum(mix[1::2]), "neu": neu, "gattung": mix[:2], "art": arten[:2], "klein": klein,
            "karte": portal(statistics.median(xs), statistics.median(ys), 8 if klein else 6),
        })

    for probe in proben:
        gattung_nr, gattung_n = probe.pop("gattung")
        art_nr, art_n = probe.pop("art")
        probe["gattung_botanisch"], _, gattung_name, _ = daten["gattungen"][gattung_nr]
        art, art_name, _ = daten["arten"][art_nr]
        probe["schreibweisen"] = schreibweisen(art, synonyme)
        probe["zahlen"] = [
            {"was": "Bäume", "app": probe.pop("n")},
            {"was": f"davon {gattung_name}", "app": gattung_n},
            {"was": f"davon {art_name}", "app": art_n},
            {"was": "seit 2015 gepflanzt", "app": probe.pop("neu")},
        ]

    with ThreadPoolExecutor(5) as helfer:
        for probe, amt in zip(proben, helfer.map(lambda p: nachzaehlen(p, abrufjahr), proben)):
            for zahl, wert in zip(probe["zahlen"], amt):
                zahl["amt"] = wert
    zahlen = [(probe["name"], zahl) for probe in proben for zahl in probe["zahlen"]]
    falsch = [(name, zahl) for name, zahl in zahlen if zahl["app"] != zahl["amt"]]
    print(f"{len(proben)} Stichproben mit {len(zahlen)} Zahlen geprüft, {len(falsch)} Abweichungen.")
    for name, zahl in falsch:
        print("  ", name, zahl)

    if "--alle" in sys.argv:
        nummern = list(raeume)
        with ThreadPoolExecutor(6) as helfer:
            amt = list(helfer.map(lambda k: eintraege(in_flaeche(k)), nummern))
        daneben = [(k, raeume[k]["n"] + raeume[k]["ohne_art"], z)
                   for k, z in zip(nummern, amt) if raeume[k]["n"] + raeume[k]["ohne_art"] != z]
        print(f"Alle {len(nummern)} Planungsräume nachgezählt: {len(daneben)} Abweichungen, "
              f"zusammen {sum(amt)} Einträge. {daneben[:10]}")
        falsch += daneben

    ORDNER.mkdir(exist_ok=True)
    schreiben(proben, daten)
    return 1 if falsch else 0


def schreiben(proben: list[dict], daten: dict) -> None:
    inhalt = json.dumps({"stand": daten["stand"], "proben": proben}, ensure_ascii=False)
    (ORDNER / "proben.js").write_text(
        "// Erzeugt von skripte/stichproben.py, nicht von Hand ändern.\nwindow.STICHPROBEN = " + inhalt + ";\n",
        encoding="utf-8",
    )
    zeilen = [
        "# Stichproben",
        "",
        f"Stand der Baumdaten: {daten['stand']['amtlich']}, abgerufen am {daten['stand']['abgerufen']}. "
        "„App“ ist die Zahl in Baum-Mix Berlin, „Amt“ die Zählung des Geoportals selbst.",
        "",
        "Selbst nachprüfen geht auf zwei Wegen:",
        "",
        "1. [pruefen.html](pruefen.html) mit Doppelklick öffnen und bei jeder Stichprobe auf „Beim Amt nachzählen“ klicken.",
        "2. Bei den kleinen Straßen (mit ★) den Link „Karte“ öffnen und die grünen Punkte entlang der Straße zählen. "
        "Ein Klick auf einen Punkt zeigt Baumart und Pflanzjahr.",
        "",
        "In der letzten Spalte abhaken, was Sie selbst geprüft haben.",
        "",
    ]
    for sorte, titel in (("Kiez", "Kieze"), ("Straße", "Straßen")):
        zeilen += [f"## {titel}", "",
                   "| Name | Bezirk | " + ("Ampel | " if sorte == "Kiez" else "") +
                   "Zahl | App | Amt | Karte | selbst geprüft |",
                   "|---|---|" + ("---|" if sorte == "Kiez" else "") + "---|---:|---:|---|:---:|"]
        for probe in (p for p in proben if p["sorte"] == sorte):
            for i, zahl in enumerate(probe["zahlen"]):
                erste = i == 0
                name = probe["name"] + (" ★" if probe.get("klein") else "")
                spalten = [name if erste else "", probe["bezirk"] if erste else ""]
                if sorte == "Kiez":
                    spalten.append(probe["stufe"] if erste else "")
                spalten += [zahl["was"], str(zahl["app"]), str(zahl["amt"]),
                            f"[Karte]({probe['karte']})" if erste else "", "☐" if erste else ""]
                zeilen.append("| " + " | ".join(spalten) + " |")
        zeilen.append("")
    (ORDNER / "Stichproben.md").write_text("\n".join(zeilen), encoding="utf-8")


if __name__ == "__main__":
    raise SystemExit(main())
