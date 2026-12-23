"""Zeichnet die Baumblätter der App und schreibt sie nach js/blattformen.js.

Jede Form entsteht aus wenigen Stützpunkten, nichts ist abgepaust. Ein Blatt
besteht aus dem Umriss und den Adern. Es steht aufrecht in einem Kasten von
200 mal 200 Einheiten, der Stielansatz zeigt nach unten.

Aufruf:  .venv/bin/python skripte/blaetter.py
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import numpy as np
import shapely
from shapely import affinity
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union

ORDNER = Path(__file__).resolve().parent.parent
KASTEN = 200
RAND = 4


# --- Werkzeug -------------------------------------------------------------------


def kurve(punkte, je_stueck=14, spannung=0.5):
    """Weiche Linie durch alle Punkte (Catmull-Rom)."""
    p = np.array(punkte, float)
    p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    teile = []
    for a, b, c, d in zip(p, p[1:], p[2:], p[3:]):
        t = np.linspace(0, 1, je_stueck, endpoint=False)[:, None]
        m1, m2 = spannung * (c - a), spannung * (d - b)
        teile.append(
            (2 * t**3 - 3 * t**2 + 1) * b + (t**3 - 2 * t**2 + t) * m1
            + (-2 * t**3 + 3 * t**2) * c + (t**3 - t**2) * m2
        )
    teile.append(p[-2][None, :])
    return np.vstack(teile)


def gleichmaessig(linie, anzahl):
    """Verteilt `anzahl` Punkte in gleichem Abstand auf der Linie."""
    weg = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(linie, axis=0).T))])
    ziel = np.linspace(0, weg[-1], anzahl)
    return np.column_stack([np.interp(ziel, weg, linie[:, i]) for i in (0, 1)])


def zaehne(linie, anzahl, tiefe, doppelt=0.0):
    """Sägt Zähne in den Rand, die zur Blattspitze zeigen."""
    je_zahn = 12 if doppelt else 8
    p = gleichmaessig(linie, anzahl * je_zahn + 1)
    richtung = np.gradient(p, axis=0)
    richtung /= np.hypot(*richtung.T)[:, None]
    quer = np.column_stack([richtung[:, 1], -richtung[:, 0]])
    lage = np.arange(len(p)) / je_zahn
    t = lage % 1
    form = np.where(t < 0.72, (t / 0.72) ** 1.4, 1 - (t - 0.72) / 0.28)
    if doppelt:
        t2 = (t * 3) % 1
        form = form * (1 - doppelt) + doppelt * np.where(t2 < 0.7, t2 / 0.7, 1 - (t2 - 0.7) / 0.3)
    rand = np.clip(np.minimum(lage, anzahl - lage) / 1.5, 0, 1)  # an Stiel und Spitze sanft auslaufen
    return p + quer * (form * tiefe * rand)[:, None]


def spiegeln(rechts, links_faktor=1.0, links_tiefer=0.0):
    """Macht aus der rechten Hälfte (Stiel bis Spitze) das ganze Blatt."""
    links = rechts[::-1].copy()
    links[:, 0] *= -links_faktor
    if links_tiefer:
        unten = np.clip((0.1 - links[:, 1]) / 1.1, 0, 1)
        links[:, 1] -= links_tiefer * unten
    return Polygon(np.vstack([rechts, links[1:-1]])).buffer(0)


def mit_stiel(umriss, y, laenge=0.34, bogen=0.07):
    """Setzt einen leicht gebogenen Stiel an."""
    linie = LineString(kurve([(0, y + 0.12), (0, y), (bogen * 0.35, y - laenge * 0.55), (bogen, y - laenge)], 8))
    return unary_union([umriss, linie.buffer(0.021)])


def seitenadern(umriss, unten, oben, paare, winkel, bogen=0.12, luft=0.88):
    """Mittelrippe und Seitenadern, die kurz vor dem Rand enden."""
    fuss = umriss.intersection(LineString([(0, -2), (0, 2)])).bounds[1]
    adern = [LineString([(0, fuss + 0.02), (0, oben + (umriss.bounds[3] - oben) * 0.62)])]
    for i in range(paare):
        y = unten + (oben - unten) * i / max(1, paare - 1)
        w = math.radians(winkel + 9 * (i / max(1, paare - 1)))
        for seite in (-1, 1):
            strahl = LineString([(0, y), (seite * 3 * math.sin(w), y + 3 * math.cos(w))])
            schnitt = strahl.intersection(umriss)
            if schnitt.is_empty:
                continue
            stueck = max(getattr(schnitt, "geoms", [schnitt]), key=lambda g: g.length)
            laenge = stueck.length * luft
            ende = np.array([seite * laenge * math.sin(w), y + laenge * math.cos(w)])
            mitte = np.array([seite * laenge * 0.55 * math.sin(w), y + laenge * 0.55 * math.cos(w) - laenge * bogen])
            adern.append(LineString(kurve([(0, y), mitte, ende], 6)))
    return adern


# --- Blattarten -----------------------------------------------------------------


def einfach(punkte, zahl=0, tiefe=0.0, doppelt=0.0, adern=(-0.6, 0.6, 5, 48), links=1.0, tiefer=0.0, bogen=0.12, stiel=0.32):
    """Ein ungeteiltes Blatt aus den Punkten seiner rechten Hälfte."""
    halb = kurve(punkte)
    if zahl:
        halb = zaehne(halb, zahl, tiefe, doppelt)
        halb[0], halb[-1] = punkte[0], punkte[-1]
    umriss = spiegeln(halb, links, tiefer)
    return mit_stiel(umriss, punkte[0][1], stiel), seitenadern(umriss, *adern, bogen=bogen)


def gelappt(ecken, einzug=0.94, hauptadern=(), rund=0.035, stiel=0.42):
    """Handförmig gelappt: Ecken als (Winkel ab oben, Abstand, rund?)."""
    punkte = []
    xy = [(r * math.sin(math.radians(w)), r * math.cos(math.radians(w)), rund) for w, r, rund in ecken]
    for (x1, y1, _), (x2, y2, _) in zip(xy, xy[1:]):
        kx, ky = (x1 + x2) / 2 * einzug, (y1 + y2) / 2 * einzug
        for t in np.linspace(0, 1, 9, endpoint=False):
            punkte.append(((1 - t) ** 2 * x1 + 2 * t * (1 - t) * kx + t**2 * x2,
                           (1 - t) ** 2 * y1 + 2 * t * (1 - t) * ky + t**2 * y2))
    punkte.append(xy[-1][:2])
    rechts = np.array(punkte)[::-1]
    umriss = spiegeln(rechts)
    # Buchten ausrunden, die Spitzen bleiben scharf
    umriss = umriss.buffer(rund).buffer(-rund)
    fuss = (0, xy[-1][1])
    adern = []
    for w, r in hauptadern:
        for seite in ((1,) if w == 0 else (-1, 1)):
            ende = np.array([seite * r * math.sin(math.radians(w)), r * math.cos(math.radians(w))])
            adern.append(LineString([fuss, ende]))
            for anteil, l in ((0.5, 0.2), (0.68, 0.13)):
                an = np.array(fuss) + (ende - np.array(fuss)) * anteil
                lauf = math.atan2(*(ende - np.array(fuss)))
                for s2 in (-1, 1):
                    w2 = lauf + s2 * math.radians(38)
                    adern.append(LineString([an, an + l * r * np.array([math.sin(w2), math.cos(w2)])]))
    return mit_stiel(umriss, fuss[1], stiel), adern


def eiche():
    """Gebuchtet mit runden Lappen: aus Ellipsen zusammengesetzt und geglättet."""
    teile = [Polygon(kurve([(0.03, -1), (0.1, -0.5), (0.17, 0), (0.2, 0.5), (0.1, 0.85), (0, 0.95),
                            (-0.1, 0.85), (-0.2, 0.5), (-0.17, 0), (-0.1, -0.5), (-0.03, -1)]))]
    for y, weite, hoehe, winkel in ((-0.62, 0.25, 0.1, 30), (-0.28, 0.42, 0.135, 32), (0.1, 0.57, 0.16, 34), (0.47, 0.53, 0.155, 40), (0.75, 0.34, 0.13, 52)):
        for seite in (-1, 1):
            lappen = affinity.scale(Point(0, 0).buffer(1, 40), weite / 2 + 0.03, hoehe)
            lappen = affinity.translate(lappen, weite / 2, 0)
            lappen = affinity.rotate(lappen, winkel, origin=(0, 0))
            teile.append(affinity.translate(affinity.scale(lappen, seite, 1, origin=(0, 0)), 0, y - 0.1))
    teile.append(affinity.translate(affinity.scale(Point(0, 0).buffer(1, 40), 0.2, 0.17), 0, 0.92))
    teile += [affinity.translate(Point(0, 0).buffer(0.055), s * 0.06, -0.97) for s in (-1, 1)]
    umriss = unary_union(teile).buffer(0.05).buffer(-0.085).buffer(0.035)
    adern = [LineString([(0, -1), (0, 0.86)])]
    for y, l, w in ((-0.68, 0.2, 58), (-0.36, 0.36, 56), (0.02, 0.48, 54), (0.38, 0.44, 48), (0.64, 0.28, 40)):
        for s in (-1, 1):
            adern.append(LineString([(0, y), (s * l * math.sin(math.radians(w)), y + l * math.cos(math.radians(w)))]))
    return umriss, adern


def fiederblatt(laenge, breite, winkel, drehen=0.0, zahl=0):
    """Ein einzelnes Fiederblättchen, am Stiel (0, 0) angesetzt."""
    l, b = laenge, breite / 2
    halb = kurve([(0, 0), (b * 0.62, l * 0.22), (b, l * 0.55), (b * 0.7, l * 0.84), (0, l)], 10)
    if zahl:
        halb = zaehne(halb, zahl, 0.012)
        halb[0], halb[-1] = (0, 0), (0, l)
    blatt = spiegeln(halb)
    return affinity.rotate(blatt, -winkel, origin=(0, 0)), LineString([(0, l * 0.06), (0, l * 0.8)]), -winkel


def gefiedert(paare, laenge, breite, winkel=62, spitz=1.0, zahl=0, spindel=1.9):
    """Gefiedertes Blatt: Blättchen paarweise an einer Spindel."""
    teile, adern = [], [LineString([(0, -1), (0, -1 + spindel)])]
    for i in range(paare):
        t = i / (paare - 1)
        y = -0.72 + (spindel - 0.42) * t
        groesse = 0.72 + 0.28 * math.sin(math.pi * (0.18 + 0.72 * t))
        for seite in (-1, 1):
            blatt, ader, dreh = fiederblatt(laenge * groesse, breite * groesse, seite * (winkel - 14 * t), zahl=zahl)
            teile.append(affinity.translate(blatt, 0, y))
            adern.append(affinity.translate(affinity.rotate(ader, dreh, origin=(0, 0)), 0, y))
    ende, ader, _ = fiederblatt(laenge * spitz, breite * 1.05, 0, zahl=zahl)
    teile.append(affinity.translate(ende, 0, -1 + spindel - 0.06))
    adern.append(affinity.translate(ader, 0, -1 + spindel - 0.06))
    stiel = LineString([(0, -1), (0, -1 + spindel)]).buffer(0.022)
    return unary_union([*teile, stiel]), adern[1:]


def kastanie():
    """Sieben Finger, zur Spitze hin breiter."""
    teile, adern = [], []
    for winkel, l in ((0, 1.18), (33, 1.1), (-33, 1.1), (69, 0.9), (-69, 0.9), (108, 0.58), (-108, 0.58)):
        b = 0.2 * l
        halb = kurve([(0.012, 0.03), (b * 0.42, l * 0.3), (b * 0.98, l * 0.66), (b * 0.82, l * 0.85), (b * 0.22, l * 0.96), (0, l * 1.04)], 10)
        halb = zaehne(halb, 13, 0.016)
        blatt = affinity.rotate(spiegeln(halb), -winkel, origin=(0, 0))
        teile.append(blatt)
        mitte = LineString([(0, l * 0.1), (0, l * 0.9)])
        adern.append(affinity.rotate(mitte, -winkel, origin=(0, 0)))
        for i in range(5):
            y = l * (0.34 + 0.11 * i)
            weite = np.interp(y / l, [0.3, 0.66, 0.85], [b * 0.42, b * 0.92, b * 0.7]) * 0.72
            for s in (-1, 1):
                adern.append(affinity.rotate(LineString([(0, y), (s * weite, y + weite * 0.75)]), -winkel, origin=(0, 0)))
    # Die Finger liegen nebeneinander, ein schmaler Spalt trennt sie.
    frei = []
    for i, blatt in enumerate(teile):
        for anderes in teile[:i]:
            blatt = blatt.difference(anderes.buffer(0.018))
        frei.append(max(getattr(blatt, "geoms", [blatt]), key=lambda g: g.area))
    stiel = Polygon([(-0.022, 0.05), (0.022, 0.05), (0.03, -0.62), (-0.03, -0.62)])
    return unary_union([*frei, stiel]), adern


def ginkgo():
    """Fächer mit einer Kerbe in der Mitte."""
    rand = [(0, -0.05)]
    for w in np.linspace(4, 74, 40):
        r = 1.0 + 0.035 * math.sin(w * 0.42) - 0.1 * (w / 74) ** 3
        rand.append((r * math.sin(math.radians(w)), r * math.cos(math.radians(w)) - 0.1))
    rand[0] = (0.0, 0.48)
    rand[1:3] = [(0.05, 0.8), (0.12, 0.92)]
    seite = kurve([rand[-1], (0.5, -0.02), (0.18, -0.3), (0.035, -0.5)], 10)
    rechts = np.vstack([seite[::-1], np.array(rand[1:])[::-1], [rand[0]]])
    umriss = spiegeln(rechts).union(Polygon([(-0.035, -0.45), (0.035, -0.45), (0.03, -1.05), (-0.03, -1.05)])).buffer(0.02).buffer(-0.02)
    adern = [LineString([(0, -0.44), (0.86 * math.sin(math.radians(w)), 0.86 * math.cos(math.radians(w)) - 0.1)])
             for w in (-62, -48, -35, -23, -11, 11, 23, 35, 48, 62)]
    return umriss, adern


def nadeln():
    """Kiefer: ein kleiner Zweig mit Nadelpaaren."""
    teile = [LineString([(0, -1), (0, 0.62)]).buffer(0.035)]
    for i in range(9):
        y = -0.72 + i * 0.165
        l = 0.74 - 0.035 * i
        for s in (-1, 1):
            for w in (44, 57):
                w2 = math.radians(w - 2.6 * i)
                teile.append(LineString([(0, y), (s * l * math.sin(w2), y + l * math.cos(w2))]).buffer(0.02))
    for w in (-11, 0, 11):
        teile.append(LineString([(0, 0.55), (0.5 * math.sin(math.radians(w)), 0.55 + 0.5 * math.cos(math.radians(w)))]).buffer(0.02))
    return unary_union(teile), []


R, S = True, False  # runde Bucht, scharfe Spitze

FORMEN = {
    "Tilia": lambda: einfach(
        [(0, -0.66), (0.2, -0.84), (0.5, -0.82), (0.77, -0.6), (0.88, -0.24), (0.8, 0.12), (0.57, 0.46), (0.28, 0.72), (0.1, 0.92), (0, 1.12)],
        zahl=24, tiefe=0.034, adern=(-0.6, 0.5, 5, 50), links=1.04, tiefer=0.07),
    "Acer": lambda: gelappt(
        [(0, 1.12, S), (8, 0.84, R), (17, 0.88, S), (26, 0.42, R), (36, 0.8, S), (42, 0.76, R), (50, 1.06, S), (58, 0.74, R), (67, 0.82, S),
         (81, 0.44, R), (90, 0.62, S), (95, 0.58, R), (104, 0.82, S), (116, 0.5, R), (128, 0.5, S), (152, 0.36, R), (180, 0.26, R)],
        einzug=0.95, hauptadern=((0, 0.94), (50, 0.88), (104, 0.64))),
    "Quercus": eiche,
    "Platanus": lambda: gelappt(
        [(0, 1.1, S), (11, 0.8, R), (21, 0.86, S), (31, 0.6, R), (40, 0.83, S), (46, 0.8, R), (54, 1.1, S), (63, 0.8, R), (74, 0.9, S),
         (87, 0.62, R), (97, 0.76, S), (102, 0.72, R), (109, 0.94, S), (119, 0.64, R), (131, 0.66, S), (150, 0.44, R), (180, 0.3, R)],
        einzug=0.96, hauptadern=((0, 0.9), (54, 0.9), (109, 0.72))),
    "Aesculus": kastanie,
    "Fraxinus": lambda: gefiedert(5, 0.66, 0.24, winkel=58, zahl=8),
    "Betula": lambda: einfach(
        [(0, -0.72), (0.24, -0.66), (0.54, -0.44), (0.64, -0.2), (0.52, 0.12), (0.3, 0.5), (0.12, 0.8), (0, 1.06)],
        zahl=11, tiefe=0.075, doppelt=0.34, adern=(-0.52, 0.5, 6, 46)),
    "Robinia": lambda: gefiedert(6, 0.5, 0.27, winkel=76, spitz=0.95),
    "Corylus": lambda: einfach(
        [(0, -0.66), (0.16, -0.78), (0.44, -0.74), (0.7, -0.46), (0.82, -0.06), (0.78, 0.32), (0.54, 0.62), (0.22, 0.78), (0.07, 0.9), (0, 1.04)],
        zahl=13, tiefe=0.075, doppelt=0.36, adern=(-0.56, 0.42, 6, 47)),
    "Carpinus": lambda: einfach(
        [(0, -0.9), (0.2, -0.86), (0.4, -0.62), (0.5, -0.24), (0.49, 0.16), (0.36, 0.56), (0.16, 0.88), (0, 1.12)],
        zahl=17, tiefe=0.05, doppelt=0.36, adern=(-0.78, 0.72, 11, 40), bogen=0.02),
    "Ulmus": lambda: einfach(
        [(0, -0.8), (0.24, -0.78), (0.5, -0.52), (0.62, -0.1), (0.6, 0.28), (0.42, 0.62), (0.16, 0.86), (0, 1.1)],
        zahl=13, tiefe=0.08, doppelt=0.36, adern=(-0.68, 0.56, 8, 45), links=0.96, tiefer=0.17, bogen=0.04),
    "Prunus": lambda: einfach(
        [(0, -0.86), (0.22, -0.72), (0.44, -0.34), (0.5, 0.08), (0.4, 0.48), (0.2, 0.8), (0.07, 0.98), (0, 1.16)],
        zahl=20, tiefe=0.032, adern=(-0.66, 0.6, 7, 52)),
    "Populus": lambda: einfach(
        [(0, -0.62), (0.3, -0.68), (0.62, -0.58), (0.76, -0.36), (0.6, -0.04), (0.34, 0.36), (0.13, 0.7), (0, 1.0)],
        zahl=16, tiefe=0.04, adern=(-0.54, 0.4, 5, 50)),
    "Crataegus": lambda: gelappt(
        [(0, 0.98, S), (7, 0.86, R), (15, 0.86, S), (23, 0.68, R), (30, 0.42, R), (36, 0.66, R), (43, 0.92, S), (49, 0.8, R), (57, 0.8, S),
         (66, 0.56, R), (78, 0.3, R), (90, 0.5, R), (99, 0.72, S), (112, 0.5, R), (138, 0.36, R), (180, 0.42, R)],
        einzug=1.0, rund=0.05, stiel=0.36, hauptadern=((0, 0.8), (43, 0.74), (96, 0.5))),
    "Sorbus": lambda: gefiedert(6, 0.54, 0.2, winkel=70, zahl=9),
    "Pinus": nadeln,
    "Gleditsia": lambda: gefiedert(9, 0.42, 0.15, winkel=74, spitz=0.9),
    "Pyrus": lambda: einfach(
        [(0, -0.7), (0.32, -0.66), (0.6, -0.4), (0.7, -0.02), (0.58, 0.36), (0.3, 0.68), (0.1, 0.84), (0, 1.0)],
        zahl=26, tiefe=0.02, adern=(-0.56, 0.44, 6, 52)),
    "Liquidambar": lambda: gelappt(
        [(0, 1.14, S), (9, 0.76, R), (22, 0.4, R), (42, 0.76, R), (54, 1.1, S), (66, 0.74, R), (82, 0.4, R), (100, 0.66, R), (112, 0.92, S),
         (125, 0.56, R), (150, 0.36, R), (180, 0.27, R)],
        einzug=1.02, rund=0.05, hauptadern=((0, 0.92), (54, 0.88), (112, 0.7))),
    "Ginkgo": ginkgo,
    # für alle übrigen Gattungen
    "andere": lambda: einfach(
        [(0, -0.9), (0.26, -0.74), (0.5, -0.36), (0.56, 0.06), (0.42, 0.48), (0.19, 0.82), (0, 1.08)],
        adern=(-0.66, 0.6, 6, 48)),
}


# --- Ausgabe --------------------------------------------------------------------


def einpassen(umriss, adern):
    """Rückt die Form in den Kasten; oben ist im Bild unten bei y = 0."""
    links, unten, rechts, oben = umriss.bounds
    mass = (KASTEN - 2 * RAND) / max(rechts - links, oben - unten)

    def lege(xy):
        x, y = xy.T
        return np.column_stack([(x - (links + rechts) / 2) * mass + KASTEN / 2, KASTEN / 2 - (y - (unten + oben) / 2) * mass])

    return shapely.transform(umriss, lege), [shapely.transform(ader, lege) for ader in adern]


def zahl(wert):
    text = f"{wert / 10:.1f}".rstrip("0").rstrip(".").replace("0.", ".") if abs(wert) < 10 else f"{wert / 10:.1f}".rstrip("0").rstrip(".")
    return text or "0"


def weg(punkte, zu):
    """Pfad in Zehnteln gerundet, mit kurzen relativen Schritten."""
    zehntel = [(round(x * 10), round(y * 10)) for x, y in punkte]
    text = f"M{zahl(zehntel[0][0])} {zahl(zehntel[0][1])}l"
    schritte = []
    for (x1, y1), (x2, y2) in zip(zehntel, zehntel[1:]):
        if (x1, y1) != (x2, y2):
            schritte += [zahl(x2 - x1), zahl(y2 - y1)]
    for i, s in enumerate(schritte):
        text += s if i == 0 or s.startswith("-") else " " + s
    return text + ("z" if zu else "")


def pfade(umriss, adern):
    umriss = umriss.simplify(0.22)
    flaechen = getattr(umriss, "geoms", [umriss])
    aussen = "".join(weg(list(ring.coords)[:-1], True) for f in flaechen for ring in (f.exterior, *f.interiors))
    innen = "".join(weg(ader.simplify(0.25).coords, False) for ader in adern)
    return aussen, innen


def main():
    ziel = Path(sys.argv[1]) if len(sys.argv) > 1 else ORDNER / "docs" / "js" / "blattformen.js"
    zeilen = []
    for name, bauen in FORMEN.items():
        umriss, adern = einpassen(*bauen())
        if not umriss.is_valid or umriss.is_empty:
            raise SystemExit(f"{name}: Die Form ist ungültig.")
        aussen, innen = pfade(umriss, adern)
        zeilen.append(f"  {name}: [{json.dumps(aussen)}, {json.dumps(innen)}],")
        print(f"{name:12} {len(aussen):6} {len(innen):5} Zeichen")
    text = (
        "// Umrisse und Adern der Baumblätter, je Gattung. Erzeugt von skripte/blaetter.py, nicht von Hand ändern.\n"
        "// Kasten: 200 mal 200, der Stiel zeigt nach unten.\n\n"
        "export const BLATTFORMEN = {\n" + "\n".join(zeilen) + "\n};\n"
    )
    ziel.write_text(text, encoding="utf-8")
    print(f"{ziel.name}: {len(text) / 1024:.0f} KB, {len(FORMEN)} Formen")


if __name__ == "__main__":
    main()
