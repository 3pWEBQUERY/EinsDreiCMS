# Design lollis.ch

Leitidee: ein gehobenes Boutique-Hotel oder eine Bar bei Nacht. Sinnlich durch Wärme, Licht und Bildsprache, nicht durch grelle Farben. Sehr aufgeräumt, viel Raum, klare Führung zu **Anrufen**, **Profilen** und **Preisen**.

Bewusst vermieden: Neonrot, Pink-Verläufe, Glitzer, Herz- und Lippen-Icons, Blinken, überladene Startseite.

Alle Werte sind CSS-Variablen in `apps/lollis/app/(site)/tokens.css`. Komponenten verwenden nur die semantischen Namen (`--bg`, `--surface`, `--text`, `--accent` …), nie Hex-Werte.

## Themen

Zwei Themen mit Umschalter in der Kopfleiste (Sonne/Mond, Beschriftung für Screenreader).

Reihenfolge: gespeicherte Wahl (`localStorage["lollis-theme"]`) → `prefers-color-scheme` → Dunkel. Ein kleines Inline-Skript im `<head>` setzt `data-theme` vor dem ersten Zeichnen, damit nichts aufblitzt. Ohne JavaScript gilt die Geräteeinstellung (CSS-Medienabfrage), sonst Dunkel.

### Farben und gemessene Kontraste (WCAG 2.2 AA)

Kontrast nach WCAG-Formel (relative Leuchtdichte), gemessen gegen Hintergrund (`--bg`) und Fläche (`--surface`). Anforderung: Text 4,5 : 1, grosser Text und Bedienelement-Grenzen 3 : 1.

| Token | Dunkel | Hell | Verwendung | Kontrast dunkel (bg / surface) | Kontrast hell (bg / surface) |
|---|---|---|---|---|---|
| `--bg` | `#121013` | `#FAF6F2` | Seitenhintergrund | – | – |
| `--surface` | `#1C181D` | `#FFFFFF` | Karten, Kopfleiste, Dialog | – | – |
| `--line` | `#2E272F` | `#E8DFD8` | Trennlinien (dekorativ) | 1,3 (nur Gliederung) | 1,2 (nur Gliederung) |
| `--line-strong` | `#776B78` | `#8A7E7C` | **neu:** Konturen von Schaltflächen und Feldern | 3,75 / 3,47 ✓ | 3,65 / 3,92 ✓ |
| `--text` | `#F4EEEA` | `#1E1719` | Fliesstext, Titel | 16,5 / 15,3 ✓ | 16,4 / 17,6 ✓ |
| `--text-secondary` | `#B3A8A6` | `#6B5F60` | Nebentext | 8,2 / 7,6 ✓ | 5,7 / 6,1 ✓ |
| `--accent` | `#E0527A` | `#9E1B45` | Hauptaktion, Links, Fokus | 5,1 / 4,7 ✓ | 7,2 / 7,8 ✓ |
| `--accent-hover` | `#E86A8E` | `#851539` | Hauptaktion beim Überfahren | 6,2 ✓ | – |
| `--on-accent` | `#121013` | `#FFFFFF` | **angepasst:** Text auf Akzentfläche | 5,1 ✓ (Weiss wäre 3,7 ✗) | 7,8 ✓ |
| `--gold` | `#B8915A` | `#B8915A` | Edelton für Linien und Ornamente (nicht Text) | 6,5 | 2,7 (nur Dekor) |
| `--gold-text` | `#B8915A` | `#866535` | **angepasst:** Edelton als Text (Etiketten, Happy Hour) | 6,5 / 6,0 ✓ | 5,0 / 5,4 ✓ |

Anpassungen gegenüber dem Vorschlag im Auftrag:

- **Text auf dem Akzent im dunklen Thema** ist dunkel (`#121013`) statt weiss: Weiss auf `#E0527A` erreicht nur 3,7 : 1.
- **Edelton als Text im hellen Thema** ist dunkler (`#866535`): `#B8915A` auf `#FAF6F2` erreicht nur 2,7 : 1. Als Linie und Ornament bleibt `#B8915A`.
- **Konturen** (sekundäre Schaltfläche, Themen-Umschalter, Eingabefelder) verwenden `--line-strong`, weil Bedienelemente 3 : 1 brauchen; `--line` bleibt für rein gliedernde Linien.

### Text über Bildern

Name und Status auf Profilkarten liegen im dunklen Thema auf dem Bild, über einem Verlauf am unteren Rand: von transparent zu `rgb(18 16 19 / 85 %)`. Im ungünstigsten Fall (weisses Foto) ergibt das `#363436` unter dem Text: `--text` 10,7 : 1 ✓, `--text-secondary` 5,3 : 1 ✓.

Im hellen Thema stehen Name und Status unter dem Bild auf der Kartenfläche, damit die Fotos hell und unverdeckt bleiben.

Der Titel des Stimmungsbilds liegt auf einem Verlauf zu `rgb(18 16 19 / 72 %)` und ist gross (≥ 24 px). Gemessen: grosser Text ≥ 6 : 1 ✓.

## Schrift

- **Überschriften:** Fraunces (variabel, mit optischer Grösse), Gewicht 400, enger Zeilenabstand 1,05–1,15, leicht negative Laufweite bei grossen Graden.
- **Fliesstext und Bedienelemente:** Inter (variabel), 16 px Grundgrösse auf dem Handy, 17 px ab 1280 px.
- **Etiketten** («Diese Woche», «Ab 2. Dezember», «Happy Hour»): 12 px, Grossbuchstaben, Laufweite 0,14 em.
- Beide Schriften werden selbst ausgeliefert (`@fontsource-variable/*`, gebündelt nach `/_next/static`), nichts wird von Google geladen.

| Token | Wert | Verwendung |
|---|---|---|
| `--font-display` | Fraunces Variable | Überschriften, Logo |
| `--font-text` | Inter Variable | alles andere |
| `--text-xs` | 12px | Etiketten |
| `--text-sm` | 14px | Nebentext, Fusszeile |
| `--text-base` | 16px → 17px | Fliesstext |
| `--text-lg` | 20px | Einleitungen |
| `--display-sm` | clamp(26px, 3vw + 14px, 36px) | Abschnittstitel |
| `--display-md` | clamp(32px, 4vw + 16px, 52px) | Seitentitel |
| `--display-lg` | clamp(40px, 6vw + 16px, 84px) | Stimmungsbild |

## Abstände, Formen, Raster

- 4-px-Raster: `--space-1` 4 px bis `--space-24` 96 px. Abschnitte haben viel Luft: `--section-gap` = clamp(64 px … 128 px).
- Inhaltsbreite `--content` 1200 px, Lesebreite `--measure` 62 Zeichen.
- **Eckenradius 4 bis 8 px**: `--radius-sm` 4 px (Schaltflächen, Felder), `--radius` 6 px (Karten), `--radius-lg` 8 px (Dialog).
- Schaltflächen: primär gefüllt im Akzent, sekundär als feine Kontur (`--line-strong`). Mindesthöhe 44 px (Ziele WCAG 2.5.8 deutlich übertroffen).
- Fokus: 2 px Ring im Akzent mit 3 px Abstand, auf jedem bedienbaren Element sichtbar.

## Bildsprache

- Profilbilder überall im Hochformat **3:4**, mit Fokuspunkt aus der Mediathek (`object-position`).
- Ambiente-Bilder gross und randlos, mit viel Luft dazwischen.
- Ausgeliefert als AVIF und WebP in 320–2560 px Breite mit passenden `sizes`; das Stimmungsbild lädt sofort (`fetchpriority="high"`), alle anderen verzögert.

## Bewegung

- Sanftes Einblenden beim Scrollen (Deckkraft und 12 px Versatz), leichter Zoom (1,03) beim Überfahren von Profilkarten, höchstens 300 ms (`--duration` 240 ms).
- `prefers-reduced-motion: reduce`: keine Bewegung, alles sofort sichtbar.

## Aufbau

- **Kopfleiste:** Logo (Wortmarke in Fraunces oder Logo aus den Einstellungen) links, Navigation, Sprachwahl (Knopf mit Kürzel, darunter die Liste der Sprachen), Themen-Umschalter, rechts «Anrufen». Auf dem Handy: Menü-Schaltfläche und eine feste Leiste «Anrufen» am unteren Rand.
- **Startseite:** Stimmungsbild mit kurzer Überschrift und zwei Aktionen (Girls diese Woche, Preise) → Profile der aktuellen Woche → Happy-Hour-Hinweis → Willkommenstext → Zimmer (Bild und Text) → Ambiente → Kundenstimmen → Öffnungszeiten und Anfahrt.
- **Fusszeile:** Öffnungszeiten, Adresse, Kontakt, Datenschutz, FAQ.
- Alle Abschnitte der Startseite sind Blöcke aus dem CMS (Inhaltstyp «Seiten», Adresse `start`) und dort umzustellen.

## Altershinweis

- Beim ersten Besuch liegt der Dialog «Zutritt ab 18 Jahren» über der Seite; der Inhalt dahinter ist unscharf und `inert` (nicht bedienbar, für Screenreader verborgen).
- Der Dialog wird vom Server mitgeliefert: Kein Inhalt blitzt auf. Er funktioniert auch ohne JavaScript (Formular, das ein Cookie setzt).
- Fokus liegt auf «Ich bin 18 oder älter»; Escape schliesst nicht. Titel und Text sind mit dem Dialog verknüpft (`aria-labelledby`, `aria-describedby`).
- Die Bestätigung gilt 30 Tage (einstellbar im Einzeleintrag «Altershinweis»), als Cookie ohne Kennung und ohne Tracking.
- Suchmaschinen und Link-Vorschauen erhalten Titel und Beschreibung im `<head>` unverändert.

## Messpunkte

Jede Seite wird bei 375, 768 und 1280 px in beiden Themen geprüft (Playwright mit axe-core, keine Verstösse).
