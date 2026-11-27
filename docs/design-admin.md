# Design: Verwaltungsbereich und Live-Editor

Gilt für `@einsdrei/cms-admin` und `@einsdrei/cms-editor`. Die öffentliche Seite eines Projekts (z. B. lollis.ch) hat ein eigenes Design.

Grundlage sind die zwei Referenzbilder. Von ihnen werden **Stil und Aufbau** übernommen, nicht Logo, Namen, Icons, Texte oder Funktionen. Funktionen, die nicht im PRD stehen (Abstands-Editor, visueller Seitenbaukasten, Plugins), werden nicht nachgebaut.

## Grundstimmung

- **Dunkel, ruhig und fast einfarbig.** Die Oberfläche tritt zurück, damit der Inhalt im Vordergrund steht.
- **Eine Ebene, zwei Helligkeiten:**
  - Kopfleiste, Icon-Leiste und Seitenpanel sind schwarz.
  - Die Arbeitsfläche rechts ist ein dunkles Grau mit gerundeter Ecke oben links.
- **Keine Schatten.** Tiefe entsteht nur über Helligkeitsstufen.
- **Farbe nur für Zustände:**
  - Grün für gespeichert und Erfolg
  - Blau für Auswahl, Information und Fokus
  - Rot für Fehler
  - Gelb für Warnungen
- In der ersten Version gibt es nur ein dunkles Thema.

## Messung

Gemessen wurde mit Pillow an den Referenzbildern (1400 × 718 und 1400 × 720 px). Für jede Fläche zählt die häufigste Farbe des Bereichs; Textfarben sind die hellsten häufigen Pixel einer Beschriftung. Durch die Kompression (WebP) und die Kantenglättung sind Textfarben auf etwa ±8 Stufen genau.

| Element | Schätzung im Auftrag | Gemessen | Endgültig (Token) |
| --- | --- | --- | --- |
| Kopfleiste, Icon-Leiste, Panel | `#0A0A0B` | `#000000` | `--ed-color-chrome: #000000` |
| Arbeitsfläche (Liste, Raster) | – | `#282828` | `--ed-color-canvas: #282828` |
| Fläche des Live-Editors um die Seite | – | `#050505` | `--ed-color-stage: #050505` |
| Karte im Panel | `#141416` | `#1D1D1D` | `--ed-color-card: #1D1D1D` |
| Aktiver Eintrag im Panel | `#1E1E21` | `#1A1A1A` | `--ed-color-active: #1A1A1A` |
| Überfahren, aktives Werkzeug | – | `#303030`–`#333333` | `--ed-color-hover: #303030` |
| Eingabefeld auf Arbeitsfläche | – | `#292929` | `--ed-color-field: #1F1F1F` (siehe Abweichungen) |
| Sekundärer Knopf | – | `#4C4C4C` | `--ed-color-button: #3A3A3A` |
| Trennlinie | `#2A2A2E` | `#2E2E2E`–`#3A3A3A` | `--ed-color-line: #2E2E2E` |
| Text primär | `#F2F2F2` | `#E3E3E3`–`#F2F2F2` | `--ed-color-text: #F2F2F2` |
| Text sekundär | `#9A9A9A` | `#8C8C8C`–`#959595` | `--ed-color-text-secondary: #B4B4B4` |
| Abschnittstitel, Zähler, Grössen | – | `#3D3D3D`–`#5A5A5A` | `--ed-color-text-muted: #9A9A9A` |
| Text deaktiviert | `#5E5E64` | – | `--ed-color-text-disabled: #5E5E5E` |
| Grün | `#6EDC8C` | `#78DC88` | `--ed-color-success: #78DC88` |
| Blau | `#5AB4F0` | `#64BCF0` | `--ed-color-info: #64BCF0` |
| Rot | – | – | `--ed-color-danger: #FF7A7A` |
| Gelb | – | – | `--ed-color-warning: #F2C75C` |
| Primäraktion | weisse Fläche, dunkler Text | grau `#4C4C4C` | `--ed-color-primary: #F2F2F2` mit `--ed-color-on-primary: #0A0A0A` |

## Abweichungen von den Bildern, und warum

1. **Sekundärer und gedämpfter Text sind heller.** In den Bildern liegen Abschnittstitel, Zähler und Dateigrössen bei 1,4:1 bis 3:1 Kontrast. WCAG 2.2 AA verlangt 4,5:1, auch für 11-px-Text. `#B4B4B4` und `#9A9A9A` erreichen das auf allen Flächen (Tabelle unten). Die Rangfolge entsteht zusätzlich über Grösse, Grossschreibung und Sperrung.
2. **Eingabefelder haben eine sichtbare Kontur `#747474`.** Ein Feld `#292929` auf `#282828` ist praktisch unsichtbar. WCAG 2.2 AA (1.4.11) verlangt für die Grenze eines Bedienelements 3:1. Die Felder bekommen deshalb eine dunklere Füllung `#1F1F1F` und eine Kontur `--ed-color-line-field: #747474`. Trennlinien zwischen Bereichen bleiben dezent (`#2E2E2E`), weil sie nur gliedern.
3. **Primäraktion weiss statt grau**, wie im Auftrag festgelegt. Weisse Fläche mit dunklem Text (17,7:1). Pro Ansicht gibt es höchstens eine Primäraktion.
4. **Schwarz statt fast Schwarz für den Rahmen.** Die Messung ergibt reines `#000000`. Mit Schwarz wirkt die hellere Arbeitsfläche am ruhigsten abgesetzt.

## Kontraste (WCAG 2.2 AA)

Text braucht 4,5:1, Konturen von Bedienelementen und der Fokusring brauchen 3:1. Gerechnet nach WCAG-Formel.

| Vordergrund | auf `#000000` | auf `#282828` | auf `#1D1D1D` | auf `#1A1A1A` | auf `#303030` | auf `#1F1F1F` |
| --- | --- | --- | --- | --- | --- | --- |
| Text `#F2F2F2` | 18,76 | 13,17 | 15,06 | 15,55 | 11,79 | 14,72 |
| Text sekundär `#B4B4B4` | 10,13 | 7,11 | 8,13 | 8,39 | 6,37 | 7,95 |
| Text gedämpft `#9A9A9A` | 7,46 | 5,24 | 5,99 | 6,19 | 4,69 | 5,86 |
| Grün `#78DC88` | 12,39 | 8,70 | 9,95 | 10,27 | 7,79 | 9,73 |
| Blau / Fokus `#64BCF0` | 9,99 | 7,02 | 8,02 | 8,28 | 6,28 | 7,84 |
| Rot `#FF7A7A` | 8,32 | 5,84 | 6,68 | 6,89 | 5,23 | 6,53 |
| Gelb `#F2C75C` | 13,10 | 9,20 | 10,52 | 10,86 | 8,23 | 10,28 |
| Feldkontur `#747474` | 4,49 | 3,15 | 3,61 | 3,72 | – | 3,53 |

Primärknopf: Text `#0A0A0A` auf `#F2F2F2` ergibt 17,68. Deaktivierte Elemente sind nach WCAG ausgenommen; sie sind zusätzlich nicht bedienbar und für Screenreader als deaktiviert markiert.

## Schrift

- **Inter** für alles, selbst ausgeliefert (kein Laden von Google).
- Grundgrösse 13 px (`--ed-font-size-base`) bei Zeilenhöhe 1,45. Beschriftungen in Formularen 13 px, Fliesstext in Feldern 14 px.
- **Abschnittstitel in Panels:** 11 px, Grossbuchstaben, Sperrung 0,08 em, Gewicht 500, gedämpfte Farbe.
- **Seitentitel** in der Arbeitsfläche: 20 px, Gewicht 600.
- **Zahlen** in Listen rechtsbündig und mit `font-variant-numeric: tabular-nums`.

| Token | Wert |
| --- | --- |
| `--ed-font-family` | `"Inter Variable", Inter, system-ui, sans-serif` |
| `--ed-font-family-mono` | `ui-monospace, "SF Mono", Menlo, Consolas, monospace` (SQL im Inhaltsmodell) |
| `--ed-font-size-xs` | 11px |
| `--ed-font-size-sm` | 12px |
| `--ed-font-size-base` | 13px |
| `--ed-font-size-md` | 14px |
| `--ed-font-size-lg` | 16px |
| `--ed-font-size-xl` | 20px |
| `--ed-font-weight-regular` / `-medium` / `-semibold` | 400 / 500 / 600 |
| `--ed-line-height` | 1.45 |
| `--ed-letter-spacing-caps` | 0.08em |

## Formen, Abstände, Masse

- 4-px-Raster: `--ed-space-1` 4 px, `-2` 8 px, `-3` 12 px, `-4` 16 px, `-5` 20 px, `-6` 24 px, `-8` 32 px, `-10` 40 px
- Radien: `--ed-radius-pill` 999 px (Eingabefelder, Suchfeld, Auswahlfelder, Knöpfe), `--ed-radius-card` 10 px, `--ed-radius-panel` 12 px (auch die Ecke der Arbeitsfläche), `--ed-radius-sm` 6 px (Zeilen)
- Zeilenhöhe in Listen: `--ed-row-height` 30 px; Höhe von Feldern und Knöpfen: `--ed-control-height` 30 px
- Kopfleiste `--ed-header-height` 40 px (gemessen 34 px; 40 px, damit Ziele mindestens 24 × 24 px gross sind, WCAG 2.5.8)
- Icon-Leiste `--ed-rail-width` 48 px, Seitenpanel `--ed-panel-width` 280 px
- Linien 1 px; keine Schatten

## Fokus und Bedienung

- **Fokusring:** `outline: 2px solid var(--ed-color-focus)` mit `outline-offset: 2px`, nur bei Tastaturbedienung (`:focus-visible`). Er wird nie entfernt.
- Ein **Link «Zum Inhalt springen»** ist der erste fokussierbare Punkt.
- Jede Aktion geht per Tastatur, alle Ziele sind mindestens 24 × 24 px gross.
- Icons haben eine sichtbare Beschriftung. Steht ein Icon allein, bekommt es `aria-label` und einen Tooltip.
- Status wie «Entwurf gespeichert» wird über `aria-live="polite"` angesagt.
- `prefers-reduced-motion` wird respektiert: Übergänge höchstens 150 ms, bei «reduzieren» keine.

## Aufbau

```
┌────────────────────────────────────────────────────────────────────────────────┐
│ Projekt  ▣ Dashboard ▣ Seite ▣ Inhalte ▣ Medien ▣ Module ▣ Benutzer   Status ⚙ ◯ │  Kopfleiste (schwarz)
├────┬─────────────────────┬─────────────────────────────────────────────────────┤
│ ▣  │ ABSCHNITT           │╭───────────────────────────────────────────────────╮│
│ ▣  │ ▸ Eintrag       12  ││  Arbeitsfläche (#282828): Liste, Raster, Seite     ││
│    │   Eintrag        4  ││                                                    ││
│    │                     ││                                                    ││
└────┴─────────────────────┴╰───────────────────────────────────────────────────╯┘
 Icon-  Seitenpanel (einklappbar)
 Leiste
```

- **Kopfleiste über die ganze Breite.** Links steht der Projektname, daneben die Hauptbereiche mit Icon und Text. Rechts stehen Status, Veröffentlichen, Einstellungen und Profil. Es erscheinen nur Bereiche, die gebaut sind. In Etappe 2 sind das Inhalte und Benutzer.
- **Icon-Leiste links:** schmal, wechselt zwischen den Panels eines Bereichs.
- **Seitenpanel:** einklappbar, mit Abschnittstiteln und Einträgen. Der aktive Eintrag bekommt eine hellere Fläche über die ganze Zeilenbreite und rechts einen Zähler.
- **Arbeitsfläche:** gerundete Ecke oben links. Sie enthält Liste, Raster oder die Seite selbst.

## Komponenten (Etappe 2)

- **Knopf:** Pillenform, Höhe 30 px. Varianten:
  - `primary`: weiss mit dunklem Text
  - `secondary`: `#3A3A3A` mit hellem Text
  - `ghost`: transparent, beim Überfahren `#303030`
  - `danger`: rote Kontur
- **Eingabefeld, Suchfeld, Auswahlfeld:** Pillenform mit Füllung `#1F1F1F` und Kontur `#747474`. Beim Fokus kommt der blaue Fokusring dazu. Fehler stehen als roter Text unter dem Feld und sind mit `aria-describedby` verbunden.
- **Textreiter** (Filter wie «Alle», «Entwürfe», «Veröffentlicht», «Papierkorb»):
  - aktiv: primäre Textfarbe, Gewicht 600
  - inaktiv: sekundäre Textfarbe
  - Umsetzung als Links mit `aria-current="page"`, damit der Filter in der Adresse steht und ohne JavaScript funktioniert
- **Liste:**
  - Zeilen 30 px hoch, Kopfzeile in gedämpfter Farbe
  - Zahlen und Daten rechtsbündig mit Tabellenziffern
  - beim Überfahren `#303030`
  - sortierbare Spalten als Knöpfe mit `aria-sort`
- **Statusmarke:** kleiner Punkt plus Text. Grün für «Veröffentlicht», gedämpft für «Entwurf». Die Farbe ist nie der einzige Träger.
- **Leerer Zustand und Fehlerzustand:** Text, der sagt, was los ist und was man tun kann. Keine Illustrationen.

## Medienbibliothek (Etappe 3)

Die Medienbibliothek wird gebaut, sobald es Medien gibt (Etappe 3), und folgt Bild 1:

- Suchfeld über die ganze Breite, daneben «Hochladen»
- Filter als Textreiter: Alle, Bilder, SVG, Videos, Andere
- rechts Sortierung und Umschalter Liste/Raster
- Raster aus quadratischen Vorschaubildern mit gekürztem Dateinamen und Grösse darunter
- im Panel: intelligente Filter (ohne Alternativtext, ohne Titel, grosse Dateien, kürzlich ersetzt), Ordner und Papierkorb

## Live-Editor (Etappe 4)

Folgt Bild 2:

- die Seite als Fläche in der Mitte auf `--ed-color-stage`
- darüber eine schwebende, pillenförmige Werkzeugleiste: Auswählen, Vorschau, Rückgängig/Wiederholen, Gerätebreite
- Zoom und Speicherstatus in der Kopfleiste
- links das Feld-Panel mit denselben Formularelementen wie im Verwaltungsbereich

## Umsetzung

- Alle Werte liegen als CSS-Variablen in `packages/cms-admin/src/styles/tokens.css`. Komponenten verwenden nur Variablen, keine festen Werte.
- Klassen tragen das Präfix `ed-`, damit sie nie mit dem Design eines Projekts kollidieren.
- Icons stammen aus [Lucide](https://lucide.dev) (ISC-Lizenz), nicht aus den Referenzbildern.
