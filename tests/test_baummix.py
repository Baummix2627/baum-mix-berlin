"""Tests für den Kern der Auswertung. Start: python -m unittest discover tests"""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "skripte"))

import shapely
from shapely import STRtree

import baummix as bm
from auswerten import artname, raum_je_baum
from baummix import Mix, Taxon

FAMILIEN = {"Tilia": "Malvaceae", "Acer": "Sapindaceae", "Aesculus": "Sapindaceae",
            "Quercus": "Fagaceae", "Ulmus": "Ulmaceae", "Betula": "Betulaceae",
            "Pinus": "Pinaceae", "Ginkgo": "Ginkgoaceae"}


def mix(**bestand: int) -> Mix:
    """mix(Tilia_cordata=10, Acer_platanoides=5) baut einen kleinen Bestand."""
    ergebnis = Mix()
    for name, menge in bestand.items():
        gattung, art = name.split("_")
        ergebnis.dazu(Taxon(gattung, art), FAMILIEN, menge)
    return ergebnis


class Namen(unittest.TestCase):
    def pruefe(self, erwartet: dict[str, str | None]) -> None:
        for roh, soll in erwartet.items():
            with self.subTest(roh):
                art = bm.taxon(roh)
                self.assertEqual(art.name if art else None, soll)

    def test_sorten_zaehlen_zur_art(self):
        self.pruefe({
            "Tilia cordata": "Tilia cordata",
            "Tilia cordata 'Greenspire'": "Tilia cordata",
            "Acer platanoides 'Faassen's Black'": "Acer platanoides",
            "Acer campestre ''Huibers Elegant'": "Acer campestre",
            "Fraxinus excelsior 'Westhof´s Glorie'": "Fraxinus excelsior",
            "Acer platanoides 'Eurostar' (R)": "Acer platanoides",
        })

    def test_kreuzungszeichen_und_grossschreibung(self):
        self.pruefe({
            "Tilia x europaea 'Konnings'": "Tilia europaea",
            "Robinia × margaretta 'Casque Rouge'": "Robinia margaretta",
            "Populus x canadensis Hybride": "Populus canadensis",
            "Prunus Spinosa": "Prunus spinosa",
            "Acer Rubrum 'Somerset'": "Acer rubrum",
        })

    def test_unterarten_zaehlen_zur_art(self):
        self.pruefe({
            "Pinus nigra ssp. Nigra": "Pinus nigra",
            "Gleditsia triacanthos f. Inermis": "Gleditsia triacanthos",
            "Betula utilis var. jacquemontii 'Doorenbos'": "Betula utilis",
            "Malus toringo (M. Sieboldii)": "Malus toringo",
        })

    def test_kreuzungen_ohne_artnamen(self):
        self.pruefe({
            "Ulmus Resista (R) 'New Horizon'": "Ulmus-Hybriden",
            "Ulmus Hybride 'Lobel'": "Ulmus-Hybriden",
            "Malus 'Evereste'": "Malus-Hybriden",
            "Malus Hybriden in Sorten": "Malus-Hybriden",
        })

    def test_unbekannte_art_und_fehlende_angaben(self):
        self.pruefe({"Tilia spec.": "Tilia spec.", "": None, "  ": None, "Unbekannt": None})
        self.assertFalse(bm.taxon("Tilia spec.").art_bekannt)
        self.assertTrue(bm.taxon("Malus 'Evereste'").art_bekannt)

    def test_doppelte_namen(self):
        synonyme = {"Platanus hispanica": "Platanus acerifolia"}
        self.assertEqual(
            bm.taxon("Platanus x hispanica 'Tremonia'", synonyme),
            bm.taxon("Platanus acerifolia", synonyme),
        )

    def test_deutsche_namen(self):
        self.assertEqual(artname("Berg-Ahorn, Weiss-Ahorn"), "Berg-Ahorn")
        self.assertEqual(artname("Süss-Kirsche,Vogel-Kirsche"), "Süß-Kirsche")
        self.assertEqual(artname("Winter-Linde 'Greenspire'"), "Winter-Linde")


class Pflanzjahr(unittest.TestCase):
    def test_gueltige_jahre(self):
        self.assertEqual(bm.pflanzjahr("1975", 2026), 1975)
        self.assertEqual(bm.pflanzjahr(" 2015 ", 2026), 2015)
        self.assertEqual(bm.pflanzjahr("2026", 2026), 2026)

    def test_unmoegliche_jahre_aus_dem_kataster(self):
        for angabe in ["", "8", "32", "1295", "19911", "19853333314434713336", "2027", "um 1900"]:
            with self.subTest(angabe):
                self.assertIsNone(bm.pflanzjahr(angabe, 2026))


class Faustregel(unittest.TestCase):
    def grenzfall(self, linden: int) -> Mix:
        """100 Bäume: einige Winter-Linden, der Rest so bunt, dass nur die
        Linde eine Grenze reißen kann."""
        bestand = mix(Tilia_cordata=linden)
        for i in range(100 - linden):
            gattung = f"Gattung{i}"
            bestand.dazu(Taxon(gattung, "art"), {gattung: f"Familie{i}"})
        return bestand

    def test_genau_an_der_grenze_ist_eingehalten(self):
        befund = bm.pruefen(self.grenzfall(10))
        self.assertEqual(befund.eingehalten, (True, True, True))
        self.assertEqual(befund.faktor, 1)
        self.assertEqual(befund.stufe, bm.GRUEN)

    def test_stufen_wechseln_genau_bei_ein_zwei_und_dreifach(self):
        erwartet = {10: bm.GRUEN, 11: bm.GELB, 20: bm.GELB, 21: bm.ORANGE, 30: bm.ORANGE, 31: bm.ROT}
        for linden, stufe in erwartet.items():
            with self.subTest(linden=linden):
                self.assertEqual(bm.pruefen(self.grenzfall(linden)).stufe, stufe)

    def test_die_schlimmste_grenze_entscheidet(self):
        # Vier Arten zu je 10 %, aber alle aus einer Gattung: Art gut, Gattung doppelt.
        bestand = mix(Acer_a=10, Acer_b=10, Acer_c=10, Acer_d=10, Quercus_a=10, Quercus_b=10,
                      Betula_a=10, Pinus_a=10, Ginkgo_a=10, Tilia_a=10)
        befund = bm.pruefen(bestand)
        self.assertEqual(befund.eingehalten, (True, False, False))
        self.assertEqual(befund.faktor, 2)
        self.assertEqual(befund.stufe, bm.GELB)

    def test_familie_zaehlt_ueber_gattungen_hinweg(self):
        befund = bm.pruefen(mix(Acer_a=20, Aesculus_a=20, Tilia_a=30, Quercus_a=30))
        self.assertEqual((befund.familie, befund.familie_menge), ("Sapindaceae", 40))

    def test_unter_fuenfzig_baeumen_kein_urteil(self):
        self.assertEqual(bm.pruefen(mix(Tilia_cordata=49)).stufe, bm.GRAU)
        self.assertEqual(bm.pruefen(mix(Tilia_cordata=50)).stufe, bm.ROT)
        self.assertEqual(bm.pruefen(Mix()).stufe, bm.GRAU)

    def test_unbekannte_art_zaehlt_im_nenner_aber_nicht_als_art(self):
        bestand = mix(Tilia_cordata=20, Acer_platanoides=20)
        bestand.dazu(Taxon("Tilia", bm.ART_UNBEKANNT), FAMILIEN, 60)
        befund = bm.pruefen(bestand)
        self.assertEqual(befund.baeume, 100)
        self.assertEqual((befund.art.name, befund.art_menge), ("Acer platanoides", 20))
        self.assertEqual((befund.gattung, befund.gattung_menge), ("Tilia", 80))

    def test_baeume_ohne_gattung_bleiben_aussen_vor(self):
        bestand = mix(Tilia_cordata=10, Acer_platanoides=90)
        bestand.dazu(None, FAMILIEN, 900)
        self.assertEqual(bestand.gesamt, 1000)
        self.assertEqual(bm.pruefen(bestand).baeume, 100)

    def test_vorsichtige_rechnung_kann_nur_strenger_sein(self):
        bestand = mix(Tilia_cordata=20, Acer_platanoides=25, Quercus_robur=55)
        bestand.dazu(Taxon("Tilia", bm.ART_UNBEKANNT), FAMILIEN, 100)
        self.assertEqual(bm.pruefen(bestand).art_menge, 55)
        vorsichtig = bm.pruefen_vorsichtig(bestand)
        self.assertEqual((vorsichtig.art.name, vorsichtig.art_menge), ("Tilia cordata", 120))
        self.assertGreaterEqual(vorsichtig.faktor, bm.pruefen(bestand).faktor)

    def test_gleichstand_entscheidet_das_alphabet(self):
        self.assertEqual(bm.pruefen(mix(Tilia_cordata=30, Acer_campestre=30)).gattung, "Acer")
        self.assertEqual(bm.pruefen(mix(Acer_campestre=30, Tilia_cordata=30)).gattung, "Acer")


class Zuordnung(unittest.TestCase):
    def test_punkte_in_flaechen(self):
        links, rechts = shapely.box(0, 0, 10, 10), shapely.box(10, 0, 20, 10)
        baeume = [{"geom": f"POINT ({x} {y})"} for x, y in [(5, 5), (15, 5), (10, 5), (25, 5)]]
        self.assertEqual(raum_je_baum(baeume, STRtree([links, rechts])), [0, 1, 0, None])


if __name__ == "__main__":
    unittest.main()
