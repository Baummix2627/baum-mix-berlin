"""Schritt 1: Straßenbäume und Planungsräume aus dem Geoportal Berlin laden.

Quelle sind zwei offene WFS-Dienste (Schnittstellen für Geodaten):
  - Baumbestand Berlin, Straßenbäume      (Datenlizenz Deutschland Zero 2.0)
  - Lebensweltlich orientierte Räume 2021 (CC BY 3.0 DE,
    Namensnennung: Amt für Statistik Berlin-Brandenburg)

Die Bäume kommen in Seiten zu 10.000 Stück, nach dem technischen Schlüssel
sortiert. Jede Seite wird sofort gepackt auf die Platte geschrieben, damit nie
der ganze Bestand im Arbeitsspeicher liegt. Am Ende wird geprüft, ob genau so
viele Bäume angekommen sind, wie der Dienst meldet.

Aufruf:  python skripte/laden.py
"""

from __future__ import annotations

import csv
import gzip
import io
import json
import re
import shutil
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path

WURZEL = Path(__file__).resolve().parent.parent
ROH = WURZEL / "daten" / "roh"

DIENST = "https://gdi.berlin.de/services/wfs/"
KENNUNG = "baum-mix-berlin/1.0"
BAUM_EBENE = "baumbestand:strassenbaeume"
RAUM_EBENE = "lor_2021:a_lor_plr_2021"

SEITE = 10_000
GLEICHZEITIG = 5  # genug für Tempo, wenig genug, um den Dienst nicht zu belasten
VERSUCHE = 4

BAUM_FELDER = [
    "gisid", "standortnr", "strnr", "strname", "hausnr",
    "art_dtsch", "art_bot", "gattung_deutsch", "gattung", "art_gruppe",
    "pflanzjahr", "standalter", "bezirk", "geom",
]


def adresse(dienst: str, **angaben: object) -> str:
    fest = {"SERVICE": "WFS", "VERSION": "2.0.0", "REQUEST": "GetFeature"}
    return DIENST + dienst + "?" + urllib.parse.urlencode({**fest, **angaben})


def abrufen(url: str) -> bytes:
    """Lädt eine Adresse gepackt und versucht es bei Aussetzern erneut."""
    if not url.startswith("https://"):
        raise ValueError(f"Nur https-Adressen sind erlaubt: {url}")
    anfrage = urllib.request.Request(
        url, headers={"User-Agent": KENNUNG, "Accept-Encoding": "gzip"}
    )
    for versuch in range(1, VERSUCHE + 1):
        try:
            # Die Adressen stehen fest im Code (Geoportal, GBIF) und sind oben geprüft.
            with urllib.request.urlopen(anfrage, timeout=60) as antwort:  # nosemgrep
                inhalt = antwort.read()
                if antwort.headers.get("Content-Encoding") == "gzip":
                    inhalt = gzip.decompress(inhalt)
                return inhalt
        except (urllib.error.URLError, TimeoutError, OSError, EOFError) as fehler:
            if versuch == VERSUCHE:
                raise RuntimeError(f"Abruf gescheitert: {url}") from fehler
            time.sleep(2 * versuch)
    raise AssertionError("nicht erreichbar")


def anzahl(dienst: str, ebene: str, cql: str | None = None) -> int:
    """Fragt den Dienst, wie viele Objekte es gibt (ohne sie zu laden)."""
    angaben = {"TYPENAMES": ebene, "RESULTTYPE": "hits"}
    if cql:
        angaben["CQL_FILTER"] = cql
    text = abrufen(adresse(dienst, **angaben)).decode("utf-8")
    treffer = re.search(r'numberMatched="(\d+)"', text)
    if not treffer:
        raise RuntimeError("Der Dienst hat keine Anzahl geliefert: " + text[:300])
    return int(treffer.group(1))


def baumseite(nummer: int, ziel: Path) -> int:
    url = adresse(
        "baumbestand",
        TYPENAMES=BAUM_EBENE,
        OUTPUTFORMAT="csv",
        SRSNAME="EPSG:25833",
        SORTBY="gisid",
        COUNT=SEITE,
        STARTINDEX=nummer * SEITE,
        PROPERTYNAME=",".join(BAUM_FELDER),
    )
    inhalt = abrufen(url)
    zeilen = sum(1 for _ in csv.reader(io.StringIO(inhalt.decode("utf-8")))) - 1
    (ziel / f"baeume_{nummer:03d}.csv.gz").write_bytes(gzip.compress(inhalt, 6))
    return zeilen


def raumseite(nummer: int) -> list[dict]:
    url = adresse(
        "lor_2021",
        TYPENAMES=RAUM_EBENE,
        OUTPUTFORMAT="application/json",
        SRSNAME="EPSG:25833",
        SORTBY="plr_id",
        COUNT=100,
        STARTINDEX=nummer * 100,
    )
    return json.loads(abrufen(url))["features"]


def main() -> int:
    beginn = time.time()
    neu = ROH.with_name("roh_neu")
    if neu.exists():
        shutil.rmtree(neu)
    neu.mkdir(parents=True)

    soll_baeume = anzahl("baumbestand", BAUM_EBENE)
    soll_raeume = anzahl("lor_2021", RAUM_EBENE)
    print(f"Der Dienst meldet {soll_baeume} Straßenbäume und {soll_raeume} Planungsräume.")

    with ThreadPoolExecutor(GLEICHZEITIG) as helfer:
        raum_auftraege = [
            helfer.submit(raumseite, n) for n in range((soll_raeume - 1) // 100 + 1)
        ]
        baum_auftraege = [
            helfer.submit(baumseite, n, neu) for n in range((soll_baeume - 1) // SEITE + 1)
        ]
        raeume = [raum for auftrag in raum_auftraege for raum in auftrag.result()]
        ist_baeume = sum(auftrag.result() for auftrag in baum_auftraege)

    ist_raeume = len({raum["properties"]["plr_id"] for raum in raeume})
    if ist_baeume != soll_baeume or ist_raeume != soll_raeume:
        print(
            f"FEHLER: {ist_baeume} von {soll_baeume} Bäumen und "
            f"{ist_raeume} von {soll_raeume} Räumen angekommen.",
            file=sys.stderr,
        )
        return 1

    with gzip.open(neu / "planungsraeume.geojson.gz", "wt", encoding="utf-8") as datei:
        json.dump({"type": "FeatureCollection", "features": raeume}, datei, ensure_ascii=False)
    stand = {
        "abgerufen": datetime.now().astimezone().isoformat(timespec="seconds"),
        "strassenbaeume": ist_baeume,
        "planungsraeume": ist_raeume,
    }
    (neu / "stand.json").write_text(json.dumps(stand, indent=2) + "\n", encoding="utf-8")

    if ROH.exists():
        shutil.rmtree(ROH)
    neu.rename(ROH)
    print(f"Vollständig geladen nach {time.time() - beginn:.0f} Sekunden: {ROH}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
