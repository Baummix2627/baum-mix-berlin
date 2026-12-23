# Baum-Mix Berlin

**Berlin setzt zu viel auf eine Karte: Jeder dritte Straßenbaum ist eine Linde.** Diese Web-App zeigt für alle 542
Berliner Planungsräume, wie gut die Straßenbäume gemischt sind, wie sich alter Bestand und neue Pflanzungen
unterscheiden und was fehlt, wenn eine Gattung ausfällt.

![Baum-Mix Berlin: Jede häufige Baumgattung ist eine Karte im Stapel, ihre sichtbare Höhe ist ihr Anteil](baum-mix-berlin.png)

![Ein Kiez im Detail: links die Ampelkarte, rechts der Stand für den Reuterplatz mit 94 Prozent Linden](baum-mix-berlin-kiez.png)

Beitrag zum Open-Data-Ideenwettbewerb Berlin 2026/27. Kein Angebot des Landes Berlin.

## Die wichtigsten Ergebnisse

Stand des Baumkatasters: 9. April 2026, abgerufen am 22. Dezember 2026.

- Von 535 auswertbaren Kiezen hält **kein einziger** die 10-20-30-Faustregel ganz ein. In 461 sind alle drei Grenzen
  überschritten.
- 34,7 % aller Straßenbäume sind Linden. Empfohlen sind höchstens 20 % einer Gattung.
- Neue Pflanzungen sind stadtweit deutlich bunter: Bei den seit 2015 gepflanzten Bäumen stellt die häufigste Gattung
  20,2 % statt 35,9 % im älteren Bestand.
- Im einzelnen Kiez gilt das nicht immer. Von 239 vergleichbaren Kiezen kommen die neuen Bäume in 137 der Regel näher
  als die alten, in 102 nicht. Gemessen ist das wie bei der Ampel am höchsten der drei Werte. Nur nach der häufigsten
  Gattung wären die neuen in 174 Kiezen besser.
- In Spandau und Neukölln sind rund drei von vier Kiezen rot, in Marzahn-Hellersdorf nur etwa jeder zehnte.

| | vor 2015 gepflanzt | seit 2015 gepflanzt | Grenze |
|---|---:|---:|---:|
| häufigste Art (Winter-Linde) | 17,2 % | 11,8 % | 10 % |
| häufigste Gattung (Linden) | 35,9 % | 20,2 % | 20 % |
| häufigste Familie (Malvengewächse) | 35,9 % | 20,2 % | 30 % |

## Ansehen

Die App ist eine statische Seite in `docs/`. Sie braucht keinen eigenen Server, keine Datenbank und keine fremden
Dienste. Zum Ausprobieren auf dem eigenen Rechner:

```bash
python3 -m http.server 8000 --bind 127.0.0.1 --directory docs
```

Dann <http://127.0.0.1:8000> öffnen. Ein Doppelklick auf `index.html` reicht nicht, weil Browser dann die Daten nicht
laden.

## Neu rechnen

Gebraucht wird Python ab 3.11, dazu eine einzige Bibliothek (Shapely). Der ganze Ablauf dauert etwa eine Minute und
kommt mit wenig Arbeitsspeicher aus, weil die Bäume seitenweise verarbeitet werden.

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python skripte/laden.py         # 1. Bäume und Planungsräume holen
.venv/bin/python skripte/familien.py      # 2. neue Gattungen bei GBIF nachschlagen
.venv/bin/python skripte/auswerten.py     # 3. zuordnen, zählen, Faustregel prüfen
.venv/bin/python skripte/karte.py         # 4. Grenzen für die Karte vereinfachen
.venv/bin/python skripte/stichproben.py   # 5. gegen das Geoportal prüfen
```

Danach die Tests. Sie melden auch, wenn ein Satz auf der Seite nicht mehr zu den neuen Daten passt:

```bash
.venv/bin/python -m unittest discover tests
node --test tests/
```

Der amtliche Stand steht nicht im Datensatz selbst, sondern in den Metadaten des Geoportals. Bei einem neuen Abruf
bitte `AMTLICHER_STAND` in `skripte/auswerten.py` und das Datum in `docs/index.html` anpassen.

## Methode

**Zuordnung.** Jeder Baum zählt in dem Planungsraum, in dessen genauen Grenzen er steht. 73 Einträge liegen außerhalb
aller Planungsräume und zählen nur für ganz Berlin.

**Arten.** Sorten zählen zu ihrer Art (`Tilia cordata 'Greenspire'` ist `Tilia cordata`), ebenso Unterarten. Vierzehn
Namen, die laut GBIF dieselbe Art meinen oder nur anders geschrieben sind, werden zusammengezählt
([daten/synonyme.csv](daten/synonyme.csv)). Kreuzungen ohne Artnamen, vor allem Resista-Ulmen, zählen je Gattung als
eine Art. Bäume, bei denen nur die Gattung bekannt ist (`Tilia spec.`), zählen in der Gesamtzahl, der Gattung und der
Familie mit, bilden aber keine eigene Art.

**Familien.** Die Familie jeder Gattung stammt aus der GBIF Backbone Taxonomy
([daten/familien.csv](daten/familien.csv), mit GBIF-Nummer).

**Faustregel.** Santamour (1990) empfiehlt für den Baumbestand einer Stadt höchstens 10 % einer Art, 20 % einer Gattung
und 30 % einer Familie. Geprüft wird für jeden Kiez die jeweils häufigste. Liegen zwei gleichauf, steht in den
Ergebnissen die, deren botanischer Name im Alphabet zuerst kommt.

**Ampel.** Anteil geteilt durch Grenze ergibt drei Faktoren. Der höchste entscheidet: bis 1 grün, bis 2 gelb, bis 3
orange, darüber rot. Unter 50 auswertbaren Bäumen bleibt ein Kiez grau.

**Alt und neu.** Neu heißt: seit 2015 gepflanzt. Anteile werden nur verglichen, wo mindestens 50 alte und 50 neue Bäume
stehen. Sonst zeigt die App den Vergleich für die ganze Bezirksregion (eine Ebene über dem Planungsraum),
sofern dort genug Bäume stehen. Näher an der Regel ist, wer den kleineren Faktor hat.

**Umgang mit Lücken.**

| Was fehlt | Einträge | Umgang |
|---|---:|---|
| Baumart und Gattung | 1.626 | zählen nicht mit, auch nicht im Nenner |
| genaue Art, nur Gattung bekannt | 15.277 | zählen im Nenner; die App sagt, wo dadurch eine höhere Stufe möglich wäre (24 Kieze) |
| glaubhaftes Pflanzjahr (1700 bis heute) | 161 mit Baumart | nur im Vergleich alt und neu außen vor |
| Straßenname | 9.428 | zählen im Kiez, sind über die Straßensuche aber nicht zu finden |

**Grenzen der Aussage.** Die Regel ist ein Richtwert für ganze Städte, für einzelne Kieze ist sie streng. Fachleute
diskutieren sie ([Kendal u. a. 2014](https://doi.org/10.1016/j.ufug.2014.04.004)). Minneapolis begrenzt Gattungen
trotzdem bewusst auch je Viertel ([Potyondy 2026](https://doi.org/10.48044/jauf.2025.033)). Einzelne Straßen bekommen
keine Ampel: Santamour schreibt selbst, dass 20 bis 50 gleiche Bäume entlang einiger Häuserblocks keine gefährliche
Monokultur sind. Die Ampel sagt nichts über Gesundheit oder Pflege der Bäume.

## Geprüft

- **24 Stichproben** (12 Kieze, aus jedem Bezirk einer, und 12 Straßen) mit 96 Zahlen gegen den WFS-Dienst des
  Geoportals: keine Abweichung. Liste: [stichproben/Stichproben.md](stichproben/Stichproben.md), zum Selbstprüfen
  [stichproben/pruefen.html](stichproben/pruefen.html) mit Doppelklick öffnen.
- **Alle 542 Planungsräume** vom Dienst nachgezählt (`stichproben.py --alle`): keine Abweichung.
- **59 automatische Tests** für Namen, Grenzfälle der Ampel, Summen, Kartenstapel, Suche, Pfeiltasten und die Aussagen
  im Text. Die Suche muss jede der 7.298 Straßen finden.
- **Im Browser** mit Safari (WebKit), Firefox und Chromium, von 320 bis 1.440 Pixel Breite, mit Tastatur und mit dem
  Prüfwerkzeug axe-core für Barrierefreiheit. Nicht geprüft: echte Handys und echte Screenreader.

## Aufbau

```
docs/            die fertige App (HTML, CSS, JavaScript ohne Bibliotheken)
docs/daten/      Ergebnisse als JSON für die App und als CSV zum Weiterverwenden
skripte/         Datenaufbereitung und Prüfung in Python, dazu blaetter.py für die Blattzeichnungen
daten/           Nachschlagelisten: Familien, Synonyme, deutsche Namen
stichproben/     Stichproben mit Prüfseite
tests/           Tests für Python und JavaScript
```

Links auf einzelne Orte gehen so: `#kiez=08100311` (Nummer des Planungsraums), `#region=081003` (Bezirksregion),
`#bezirk=08` oder `#strasse=03681` (Straßennummer aus dem Kataster).

**CSV-Dateien.** `planungsraeume.csv` hat eine Zeile je Kiez mit Stufe, häufigster Art, Gattung und Familie sowie altem
und neuem Bestand. `baum-mix.csv` hat eine Zeile je Kiez und Gattung. Beide: UTF-8, Komma als Trenner, Punkt als
Dezimalzeichen.

## Quellen und Lizenzen

| Was | Quelle | Lizenz |
|---|---|---|
| Straßenbäume | [Baumbestand Berlin](https://daten.berlin.de/datensaetze/baumbestand-berlin-wfs-48ad3a23), Geoportal Berlin | [Datenlizenz Deutschland Zero 2.0](https://www.govdata.de/dl-de/zero-2-0) |
| Planungsräume, zugleich Kartengrundlage | Amt für Statistik Berlin-Brandenburg / [Lebensweltlich orientierte Räume (LOR) (01.01.2021)](https://daten.berlin.de/datensaetze/lebensweltlich-orientierte-raume-lor-01-01-2021-wfs-34c86848) | [CC BY 3.0 DE](https://creativecommons.org/licenses/by/3.0/de/), Grenzen vereinfacht |
| Pflanzenfamilien | GBIF Secretariat (2023), [GBIF Backbone Taxonomy](https://doi.org/10.15468/39omei), abgerufen am 22.12.2026 | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.de) |
| Schrift | [Mona Sans](https://github.com/github/mona-sans), GitHub; auf die nötigen Zeichen verkleinert und deshalb umbenannt | [SIL OFL 1.1](docs/schrift/OFL.txt) |
| Blätter und Symbole | eigene Zeichnungen, die Blätter erzeugt von `skripte/blaetter.py` | CC BY 4.0 |
| Python-Bibliotheken | [Shapely](https://shapely.readthedocs.io) mit GEOS, [NumPy](https://numpy.org) | BSD-3-Clause, GEOS: LGPL-2.1 |
| Faustregel | Santamour, F. S. Jr. (1990): [Trees for Urban Planting: Diversity, Uniformity, and Common Sense](https://agroforestry.org/the-overstory/144-overstory-126-trees-for-urban-planting-diversity-uniformity-and-common-sense). METRIA 7, S. 57–65 | nur zitiert |

**Code:** [MIT](LICENSE). **Inhalte und Ergebnisse:** [CC BY 4.0](LICENSE-INHALTE.md), Nennung „Justin Kahle, Baum-Mix
Berlin“.

## Einsatz von KI

Claude Code (Anthropic) hat den gesamten Programmcode geschrieben, dazu die Gestaltung, die Blattzeichnungen (per
Skript) und Entwürfe der Texte erstellt. Verantwortlich für Fragestellung, Methode, Prüfung und Inhalt ist Justin Kahle.

## Veröffentlichen

**GitHub Pages:** Repository anlegen, alles hochladen, dann unter *Settings → Pages* als Quelle den Branch `main` und den
Ordner `/docs` wählen.

**Codeberg Pages:** Den Inhalt von `docs/` in einen Branch namens `pages` legen.

Den Link zum Quellcode setzt die Seite bei beiden Anbietern selbst ein. Den eingereichten Stand als Release markieren.
