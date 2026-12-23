"""Schritt 2: Zu jeder Gattung im Baumkataster die Pflanzenfamilie nachschlagen.

Quelle: GBIF Backbone Taxonomy, https://doi.org/10.15468/39omei (CC BY 4.0).
Das Ergebnis liegt in daten/familien.csv im Projekt. Abgefragt werden nur
Gattungen, die dort noch fehlen; mit --neu werden alle neu geholt.

Aufruf:  python skripte/familien.py [--neu]
"""

from __future__ import annotations

import csv
import json
import sys
import urllib.parse
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date

from auswerten import baumseiten
from baummix import HYBRIDE, taxon
from laden import WURZEL, abrufen

ZIEL = WURZEL / "daten" / "familien.csv"
SPALTEN = ["gattung", "familie", "gbif_name", "gbif_id", "gbif_status", "abgerufen"]


def anfragen(name: str, rang: str) -> dict:
    url = "https://api.gbif.org/v1/species/match?" + urllib.parse.urlencode(
        {"name": name, "rank": rang, "kingdom": "Plantae", "strict": "true"}
    )
    return json.loads(abrufen(url))


def nachschlagen(gattung: str, arten: list[str]) -> dict[str, str]:
    """Fragt GBIF nach der Gattung. Manche Gattungsnamen wurden mehrfach
    vergeben (etwa Cedrus) und bleiben dort ohne eindeutigen Treffer. Dann
    entscheidet die häufigste Art dieser Gattung im Kataster."""
    for name, rang in [(gattung, "GENUS"), *((art, "SPECIES") for art in arten)]:
        treffer = anfragen(name, rang)
        if treffer.get("matchType") == "EXACT" and treffer.get("family"):
            return {
                "gattung": gattung,
                "familie": treffer["family"],
                "gbif_name": treffer["scientificName"],
                "gbif_id": str(treffer["usageKey"]),
                "gbif_status": treffer["status"],
                "abgerufen": date.today().isoformat(),
            }
    raise SystemExit(f"Keine eindeutige Familie für {gattung}, auch nicht über {arten}")


def main() -> int:
    arten: dict[str, Counter[str]] = defaultdict(Counter)
    for seite in baumseiten():
        for baum in seite:
            art = taxon(baum["art_bot"])
            if art:
                arten[art.gattung][art.name] += art.art_bekannt and art.art != HYBRIDE

    bekannt: dict[str, dict[str, str]] = {}
    if ZIEL.exists() and "--neu" not in sys.argv:
        with ZIEL.open(encoding="utf-8", newline="") as datei:
            bekannt = {zeile["gattung"]: zeile for zeile in csv.DictReader(datei)}

    fehlt = sorted(arten.keys() - bekannt.keys())
    haeufigste = [[name for name, menge in arten[g].most_common(3) if menge] for g in fehlt]
    with ThreadPoolExecutor(6) as helfer:
        for zeile in helfer.map(nachschlagen, fehlt, haeufigste):
            bekannt[zeile["gattung"]] = zeile

    with ZIEL.open("w", encoding="utf-8", newline="") as datei:
        schreiber = csv.DictWriter(datei, SPALTEN, lineterminator="\n")
        schreiber.writeheader()
        schreiber.writerows(bekannt[g] for g in sorted(bekannt))
    print(f"{len(arten)} Gattungen im Kataster, {len(fehlt)} neu nachgeschlagen: {ZIEL}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
