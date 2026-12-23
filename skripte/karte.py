"""Schritt 4: Die Planungsräume für die Karte im Browser verkleinern.

Die amtlichen Grenzen haben rund 200.000 Stützpunkte. Für die Karte werden sie
gemeinsam vereinfacht: Nachbarn behalten dieselbe Grenzlinie, es entstehen
weder Lücken noch Überlappungen. Für die Zuordnung der Bäume zählen immer die
genauen Grenzen (siehe auswerten.py).

Ergebnis ist docs/daten/karte.json mit fertigen SVG-Pfaden.

Aufruf:  python skripte/karte.py
"""

from __future__ import annotations

import json
from collections import defaultdict

import numpy as np
import shapely

from auswerten import ZIEL, flaeche, json_schreiben, planungsraeume

METER_JE_EINHEIT = 10  # eine Einheit in der Karte sind zehn Meter
GENAUIGKEIT = 28       # Meter; kleinere Ausbuchtungen fallen weg


def pfad(form: shapely.Geometry, links: float, oben: float) -> str:
    """Fläche als SVG-Pfad mit relativen, ganzzahligen Schritten."""
    teile = []
    for polygon in shapely.get_parts(form):
        for ring in [polygon.exterior, *polygon.interiors]:
            punkte = np.asarray(ring.coords)
            x = np.rint((punkte[:, 0] - links) / METER_JE_EINHEIT).astype(int)
            y = np.rint((oben - punkte[:, 1]) / METER_JE_EINHEIT).astype(int)
            eckig = [(int(x[0]), int(y[0]))]
            for ecke in zip(x[1:].tolist(), y[1:].tolist()):
                if ecke != eckig[-1]:
                    eckig.append(ecke)
            if eckig[0] == eckig[-1]:
                eckig.pop()
            if len(eckig) < 3:
                continue
            schritte = [
                f"{b[0] - a[0]},{b[1] - a[1]}" for a, b in zip(eckig, eckig[1:])
            ]
            teile.append(f"M{eckig[0][0]},{eckig[0][1]}l" + " ".join(schritte) + "z")
    return "".join(teile).replace(",-", "-").replace(" -", "-")


def main() -> int:
    raeume = planungsraeume()
    genau = np.array([flaeche(raum) for raum in raeume])
    einfach = shapely.coverage_simplify(genau, GENAUIGKEIT, simplify_boundary=True)
    if not shapely.coverage_is_valid(einfach):
        raise SystemExit("Beim Vereinfachen sind Lücken oder Überlappungen entstanden.")
    abweichung = np.abs(shapely.area(einfach) / shapely.area(genau) - 1)

    links, unten, rechts, oben = shapely.total_bounds(einfach)
    breite = int(np.ceil((rechts - links) / METER_JE_EINHEIT))
    hoehe = int(np.ceil((oben - unten) / METER_JE_EINHEIT))

    je_bezirk: dict[str, list[int]] = defaultdict(list)
    for nummer, raum in enumerate(raeume):
        je_bezirk[raum["properties"]["bez"][5:]].append(nummer)

    def mitte(form: shapely.Geometry) -> list[int]:
        """Punkt tief im Inneren der Fläche und sein Abstand zum Rand, für
        Beschriftung und Tastatur."""
        groesste = max(shapely.get_parts(form), key=shapely.area)
        kreis = shapely.maximum_inscribed_circle(groesste, tolerance=30)
        x, y = kreis.coords[0]
        return [
            round((x - links) / METER_JE_EINHEIT),
            round((oben - y) / METER_JE_EINHEIT),
            round(kreis.length / METER_JE_EINHEIT),
        ]

    bezirke = []
    for name in sorted(je_bezirk):
        umriss = shapely.coverage_union_all(einfach[je_bezirk[name]])
        bezirke.append([name, pfad(umriss, links, oben), *mitte(umriss)])

    # Zeilen in derselben Reihenfolge wie "raeume" in raeume.json
    ausgabe = {
        "breite": breite,
        "hoehe": hoehe,
        "meter_je_einheit": METER_JE_EINHEIT,
        "raeume": [
            [raum["properties"]["plr_id"], pfad(form, links, oben), *mitte(form)]
            for raum, form in zip(raeume, einfach)
        ],
        "bezirke": bezirke,
    }
    json_schreiben(ZIEL / "karte.json", ausgabe)
    print(
        f"{shapely.get_num_coordinates(genau).sum()} Stützpunkte auf "
        f"{shapely.get_num_coordinates(einfach).sum()} verkleinert. "
        f"Flächen weichen im Mittel {abweichung.mean():.2%} ab, höchstens {abweichung.max():.2%}."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
