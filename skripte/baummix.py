"""Kern der Auswertung: Namen vereinheitlichen, zählen, Faustregel prüfen.

Hier stehen nur Funktionen ohne Netz und ohne Dateien. Sie lassen sich deshalb
einzeln testen (siehe tests/).
"""

from __future__ import annotations

import re
from collections import Counter
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from fractions import Fraction

# --- Festlegungen der Methode -------------------------------------------------

# Faustregel nach Santamour (1990), in Prozent: höchstens 10 % einer Art,
# 20 % einer Gattung und 30 % einer Familie.
GRENZE_ART = 10
GRENZE_GATTUNG = 20
GRENZE_FAMILIE = 30

# Unter dieser Zahl auswertbarer Bäume sagt ein Anteil wenig aus: Raum bleibt grau.
MINDESTZAHL = 50

# Ampel. Entscheidend ist die Grenze, die am weitesten überschritten wird:
# bis zum Einfachen grün, bis zum Doppelten gelb, bis zum Dreifachen orange,
# darüber rot.
GRAU, GRUEN, GELB, ORANGE, ROT = range(5)
STUFEN_BIS = ((1, GRUEN), (2, GELB), (3, ORANGE))

# „Neu“ heißt: ab diesem Jahr gepflanzt.
NEU_AB = 2015

# Pflanzjahre davor gelten als Eingabefehler (im Kataster stehen auch 8 oder 1295).
FRUEHESTES_JAHR = 1700


# --- Namen --------------------------------------------------------------------

ART_UNBEKANNT = "spec."
HYBRIDE = "Hybriden"

_ANFUEHRUNG = re.compile(r"['´`‘’\"]")
_KLAMMER = re.compile(r"\([^)]*\)")
_MALZEICHEN = {"x", "×"}


@dataclass(frozen=True)
class Taxon:
    """Eine Baumart, so wie sie gezählt wird.

    `art` ist das kleingeschriebene Art-Wort ("cordata"), ART_UNBEKANNT oder
    HYBRIDE. Sorten sind bereits zur Art zusammengefasst.
    """

    gattung: str
    art: str

    @property
    def name(self) -> str:
        if self.art == HYBRIDE:
            return f"{self.gattung}-Hybriden"
        return f"{self.gattung} {self.art}"

    @property
    def art_bekannt(self) -> bool:
        return self.art != ART_UNBEKANNT


def taxon(art_bot: str, synonyme: Mapping[str, str] | None = None) -> Taxon | None:
    """Macht aus dem Katasternamen Gattung und Art, ohne Sorte.

    >>> taxon("Tilia cordata 'Greenspire'").name
    'Tilia cordata'

    Ohne verwertbare Angabe (leer oder „Unbekannt“) ist das Ergebnis None.
    `synonyme` ordnet doppelt vergebene Namen dem gemeinsamen Namen zu.
    """
    ohne_klammer = _KLAMMER.sub(" ", art_bot or "")
    ohne_sorte = _ANFUEHRUNG.split(ohne_klammer, maxsplit=1)[0]
    woerter = [w for w in ohne_sorte.split() if w.lower() not in _MALZEICHEN]
    if not woerter or woerter[0].lower() == "unbekannt":
        return None

    gattung = woerter[0].capitalize()
    zusatz = woerter[1].lower() if len(woerter) > 1 else ""
    if zusatz.rstrip(".") in {"spec", "sp"}:
        return Taxon(gattung, ART_UNBEKANNT)
    # Nur Gattung und Sorte ("Malus 'Evereste'"), "Hybride" oder die
    # Markenreihe "Resista": eine Kreuzung ohne eigenen Artnamen.
    if zusatz in {"", "hybride", "hybriden", "resista"}:
        return Taxon(gattung, HYBRIDE)

    name = f"{gattung} {zusatz}"
    if synonyme and name in synonyme:
        gattung, zusatz = synonyme[name].split(" ", 1)
    return Taxon(gattung, zusatz)


def pflanzjahr(angabe: str, abrufjahr: int) -> int | None:
    """Liest das Pflanzjahr; unmögliche Werte zählen als „ohne Jahr“."""
    text = (angabe or "").strip()
    if not text.isdigit():
        return None
    jahr = int(text)
    return jahr if FRUEHESTES_JAHR <= jahr <= abrufjahr else None


# --- Zählen und bewerten --------------------------------------------------------

class Mix:
    """Zählt Bäume einer Gruppe (Raum, Straße, ganze Stadt) nach Art,
    Gattung und Familie."""

    __slots__ = ("arten", "gattungen", "familien", "ohne_art")

    def __init__(self) -> None:
        self.arten: Counter[Taxon] = Counter()
        self.gattungen: Counter[str] = Counter()
        self.familien: Counter[str] = Counter()
        self.ohne_art = 0  # Bäume, bei denen nicht einmal die Gattung bekannt ist

    def dazu(self, baum: Taxon | None, familie_von: Mapping[str, str], menge: int = 1) -> None:
        if baum is None:
            self.ohne_art += menge
            return
        self.arten[baum] += menge
        self.gattungen[baum.gattung] += menge
        self.familien[familie_von[baum.gattung]] += menge

    @property
    def auswertbar(self) -> int:
        return sum(self.gattungen.values())

    @property
    def gesamt(self) -> int:
        return self.auswertbar + self.ohne_art


def spitze(zaehler: Mapping, erlaubt=lambda _: True) -> tuple[object, int]:
    """Häufigster Eintrag. Bei Gleichstand entscheidet das Alphabet, damit
    jeder Lauf dasselbe Ergebnis liefert."""
    auswahl = [(menge, schluessel) for schluessel, menge in zaehler.items() if erlaubt(schluessel)]
    if not auswahl:
        return None, 0
    menge, schluessel = min(auswahl, key=lambda e: (-e[0], getattr(e[1], "name", e[1])))
    return schluessel, menge


@dataclass(frozen=True)
class Befund:
    """Ergebnis der 10-20-30-Prüfung für eine Gruppe von Bäumen."""

    baeume: int
    art: Taxon | None
    art_menge: int
    gattung: str | None
    gattung_menge: int
    familie: str | None
    familie_menge: int

    @property
    def ueberschreitungen(self) -> tuple[Fraction, Fraction, Fraction]:
        """Anteil geteilt durch Grenze, als exakter Bruch. 1 heißt: genau an
        der Grenze, 2 heißt: doppelt so viel wie empfohlen."""
        n = self.baeume or 1
        return (
            Fraction(self.art_menge * 100, n * GRENZE_ART),
            Fraction(self.gattung_menge * 100, n * GRENZE_GATTUNG),
            Fraction(self.familie_menge * 100, n * GRENZE_FAMILIE),
        )

    @property
    def eingehalten(self) -> tuple[bool, bool, bool]:
        art, gattung, familie = self.ueberschreitungen
        return art <= 1, gattung <= 1, familie <= 1

    @property
    def faktor(self) -> Fraction:
        return max(self.ueberschreitungen)

    @property
    def stufe(self) -> int:
        if self.baeume < MINDESTZAHL:
            return GRAU
        for bis, stufe in STUFEN_BIS:
            if self.faktor <= bis:
                return stufe
        return ROT


def pruefen(mix: Mix) -> Befund:
    """Prüft die Faustregel. Bäume ohne Gattung bleiben außen vor. Bäume mit
    Gattung, aber ohne Art zählen im Nenner mit, bilden aber keine eigene Art."""
    art, art_menge = spitze(mix.arten, lambda t: t.art_bekannt)
    gattung, gattung_menge = spitze(mix.gattungen)
    familie, familie_menge = spitze(mix.familien)
    return Befund(mix.auswertbar, art, art_menge, gattung, gattung_menge, familie, familie_menge)


def pruefen_vorsichtig(mix: Mix) -> Befund:
    """Wie `pruefen`, aber mit der ungünstigsten Annahme: Alle Bäume, bei denen
    nur die Gattung bekannt ist, gehören zur häufigsten Art dieser Gattung.
    So lässt sich sagen, ob fehlende Angaben die Stufe verändern könnten."""
    angenommen = Mix()
    angenommen.arten.update(mix.arten)
    angenommen.gattungen.update(mix.gattungen)
    angenommen.familien.update(mix.familien)
    for art, menge in mix.arten.items():
        if art.art_bekannt:
            continue
        haeufigste, _ = spitze(mix.arten, lambda t: t.gattung == art.gattung and t.art_bekannt)
        angenommen.arten[haeufigste or Taxon(art.gattung, "")] += menge
    return pruefen(angenommen)


def rangliste(zaehler: Mapping, anzahl: int) -> list[tuple[object, int]]:
    """Die häufigsten Einträge, bei Gleichstand alphabetisch."""
    sortiert = sorted(zaehler.items(), key=lambda e: (-e[1], getattr(e[0], "name", e[0])))
    return sortiert[:anzahl]


def zusammen(gruppen: Iterable[Mix]) -> Mix:
    summe = Mix()
    for gruppe in gruppen:
        summe.arten.update(gruppe.arten)
        summe.gattungen.update(gruppe.gattungen)
        summe.familien.update(gruppe.familien)
        summe.ohne_art += gruppe.ohne_art
    return summe
