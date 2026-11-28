# Baubericht Etappe 8: Einstellungen der Website

Stand: 28.11.2026 · `@3pwebquery/einsdrei-*` 1.2.0 · App `apps/lollis` · Vorlage `create-einsdrei` · Projekt `projects/beispiel`

Auftrag Alexander nach der Abnahme von Etappe 7: eine Seite «Einstellungen», auf der man die Angaben der Website anpasst, mit Logo-Upload usw.; die Änderungen wirken direkt auf die Website.

Seine Entscheide:
- Inhalt: Marke, Suchmaschinen, Kontakt und Social, Farben;
- im Kern für alle Projekte (Version 1.2.0);
- nur Administratoren;
- dazu die offenen Punkte aus Etappe 7: Beschriftungen fr/it, Sortierung der Einträge, Administrator im Beispielprojekt.

Die Entscheide stehen in `docs/entscheide.md` (Abschnitt Etappe 8).

## Was gebaut wurde

### Kern (`@einsdrei/cms`)

- **Einzeleintrag «Einstellungen»** (`src/settings/define.ts`, Kennung `site-settings`):
  - `defineConfig` fügt ihn jedem Projekt hinzu; `settings: false` schaltet ihn ab.
  - **Marke:** Name der Website, Logo für helles und dunkles Design, Favicon und App-Symbol.
  - **Suchmaschinen und Teilen:** Zusatz im Titel, Standard-Beschreibung (übersetzbar, wenn das Projekt Sprachen hat), Vorschaubild beim Teilen, Sperre für Suchmaschinen.
  - **Social-Media-Links:** Liste mit Netzwerk (Instagram, Facebook, TikTok, X, YouTube, LinkedIn, WhatsApp, Telegram, Andere), Adresse und Linktext.
  - **Farben:** Akzentfarbe für helles und dunkles Design, nur wenn das Projekt seine Hintergründe angibt (`settings.colors`).
  - Es gilt alles, was ein Einzeleintrag kann: Entwurf und Veröffentlichen, Versionen, REST.
- **Prüfung im Kern:**
  - Neuer Hook `validate` für Einzeleinträge, läuft nach der Zod-Prüfung; Meldungen am Feld, auch auf Englisch.
  - Farben als Hex-Wert und mit WCAG-Kontrast von mindestens 4.5:1 gegen jeden Hintergrund und gegen die Schrift auf dem Akzent. Die Meldung nennt den gemessenen Wert.
  - Social-Links nur mit `https://`.
- **Rechte:** Lesen öffentlich (veröffentlichter Stand), Ändern und Veröffentlichen nur Administratoren, auch über REST.
- **Helfer** `siteSettings(api, { locale })`: liefert die Einstellungen fertig aufbereitet. Fehlt die Tabelle noch (Projekt ohne Migration), gelten leere Standardwerte statt eines Fehlers.
- **Eigene Inhaltstypen:**
  - Bezeichnungen von Typen, Feldern und Optionen in allen Sprachen der Website (z. B. fr, it); fehlt eine, gilt Deutsch.
  - Reihenfolge auf der Website: nach Titel, neueste zuerst, älteste zuerst, manuell (legt das Zahlenfeld «Reihenfolge» an) oder nach einem einfachen Feld mit Richtung.

### Verwaltung (`@einsdrei/cms-admin`)

- **Bereich «Einstellungen»** in der Kopfleiste, nur für Administratoren, unter `/admin/einstellungen`:
  - Einleitung und das gewohnte Formular: Bilder aus der Mediathek oder hochladen, Fehler am Feld plus Zusammenfassung mit Links, «(optional)», ungespeicherte Änderungen sichtbar.
  - Nicht unter «Einzeleinträge» doppelt aufgeführt; die alte Adresse leitet weiter.
  - Für die Redaktion nicht sichtbar; die Adresse ergibt 404.
- **Typ-Editor im Inhaltsmodell:**
  - Bezeichnungen zusätzlich in den weiteren Sprachen der Website.
  - Abschnitt «Reihenfolge auf der Website».
- **Schmale Bildschirme:** Die Kopfleiste passt bei 375 px ohne seitliches Scrollen (Projektname kürzt sich mit «…»).

### lollis.ch

- **Sofort auf der Website wirksam** (Zwischenspeicher mit Änderungsstand, wie alle Inhalte):
  - Name und Logo in Kopf- und Fusszeile, Logo je nach hellem oder dunklem Design. Der Link im Kopf heisst «<Name> – Startseite»; in der Fusszeile trägt das Logo den Namen als Alternativtext. Ohne Logo steht der Name als Text.
  - Titel jeder Seite mit dem Zusatz, Standard-Beschreibung, Favicon, Vorschaubild und `og:site_name`.
  - Sperre für Suchmaschinen: `noindex` auf allen Seiten und `Disallow: /` in `robots.txt`.
  - Social-Links in der Fusszeile.
  - Akzentfarben als CSS-Variablen `--accent` und `--accent-hover`, getrennt für hell und dunkel.
- **Hintergründe für die Kontrastprüfung** in `einsdrei.config.ts` (`settings.colors`), passend zu `docs/design-lollis.md`.
- **Eigene Inhaltstypen:** Beschriftungen in der Sprache der Seite und die gewählte Reihenfolge.
- **Migration** `0008_einstellungen`.

### Vorlage für neue Projekte (`create-einsdrei`) und Beispiel

- **Die Vorlage** wendet die Einstellungen genauso an: Metadaten, Logo hell und dunkel, Favicon, Social-Links in der Fusszeile, Akzentfarbe, `robots.txt`. Neu ist ein README-Abschnitt «Einstellungen der Website».
  - Lokal geprüft mit den gepackten Paketen: Projekt erzeugt, installiert, migriert und gebaut.
  - Gestartet zeigte es Titel «Blog – Probe», Beschreibung, `--accent`, Logo und Instagram-Link. Eine zu blasse Farbe wurde abgelehnt (1.6:1).
- **`projects/beispiel`** wechselt auf `^1.2.0`, dazu die erzeugte Migration `0003_einstellungen`.
  - Die Darstellung der Einstellungen hat es nicht: Es wurde vor dieser Vorlage erzeugt, und Projektcode bleibt beim Update unverändert.
  - In der Verwaltung sind die Einstellungen trotzdem vorhanden.

## Starten und prüfen

```bash
docker compose up -d
pnpm install
pnpm check                      # Build, Typen, Lint; Tests: Kern 159 (neu: settings.test.ts, 4), Formulare 5, Blog 3, Generator 2
pnpm --filter lollis e2e        # 63 Browser-Tests (neu: e2e/einstellungen.spec.ts, 4; inhaltsmodell.spec.ts, 1)
```

**Release:** GitHub Actions «Release» Lauf 4 (Commit `530d85d`) erfolgreich: Pakete 1.2.0 veröffentlicht, Probe-Projekt gebaut.

**Railway lollis.ch:** https://lollis-production.up.railway.app (Migration `0008_einstellungen` ausgeführt)
1. Als Administratorin anmelden und in der Kopfleiste «Einstellungen» öffnen.
2. Logo für helles und dunkles Design hochladen, Name, Zusatz im Titel und Beschreibung eintragen, Social-Links hinzufügen.
3. Speichern. Die Website zeigt die Änderungen beim nächsten Laden.
4. Eine zu blasse Akzentfarbe wird mit dem gemessenen Kontrast am Feld gemeldet.

**Railway Beispiel:** https://beispiel-production.up.railway.app (Migration `0003_einstellungen`; erster Administrator eingeladen)

## Abnahme (Auftrag Etappe 8)

| Anforderung | Beleg |
| --- | --- |
| Seite «Einstellungen» in der Verwaltung, Logo-Upload | `e2e/einstellungen.spec.ts` «Administrator ändert Name, Titel, Beschreibung, Social-Links und Farbe; zu schwacher Kontrast wird am Feld gemeldet» (axe); «Logo für helles und dunkles Design in Kopf- und Fusszeile, Favicon und Sperre für Suchmaschinen» |
| Wirkt direkt auf die Website | `e2e` «Die Website übernimmt die Einstellungen sofort: Titel, Beschreibung, Social-Links, Akzentfarbe (axe)»; «Logo für helles und dunkles Design in Kopf- und Fusszeile, Favicon und Sperre für Suchmaschinen» (hell und dunkel, `robots.txt`) |
| Farben barrierefrei | `settings.test.ts` «prüft Farben auf Hex-Wert und WCAG-Kontrast (4.5:1) gegen Hintergründe und Schrift; Links nur mit https» |
| Im Kern für alle Projekte | `settings.test.ts` «bringt jeder Konfiguration den Einzeleintrag «Einstellungen» mit; abschaltbar», «eigene Inhaltstypen können die Kennung der Einstellungen nicht verwenden»; Release-Probe und Vorlage |
| Nur Administratoren | `settings.test.ts` «nur Administratoren ändern die Einstellungen; Besucher lesen sie; leer liefert der Helfer Standardwerte»; `e2e` «Redaktion sieht die Einstellungen nicht und kann sie auch über die Schnittstelle nicht ändern» |
| Beschriftungen fr/it, Sortierung | `custom-types.test.ts` «Beschriftungen in weiteren Sprachen der Website und Sortierung der Einträge»; `e2e/inhaltsmodell.spec.ts` «Beschriftungen in der Sprache der Seite (fr) und Reihenfolge der Einträge (neueste zuerst)» |
| Administrator im Beispielprojekt | Einladung beim Deploy erzeugt (`einsdrei user:invite`), Link an Alexander übergeben |

## Offen

- **Kontaktdaten:** Vom Punkt «Kontakt und Social» sind nur die Social-Links in den Einstellungen. Telefon, E-Mail und Adresse stehen bei lollis.ch weiterhin auf der Seite Kontakt. Ob sie zusätzlich in die Einstellungen sollen, entscheidet Alexander.
- **Farben:** Einstellbar ist nur die Akzentfarbe. Hintergründe und Schriften bleiben Design-Tokens im Code, weil sie die ganze Gestaltung tragen.
- **Beispielprojekt:** Die Einstellungen sind in der Verwaltung vorhanden, wirken aber nicht auf seine Website, weil sein Code aus der älteren Vorlage stammt. Neue Projekte erhalten die Darstellung.
- **README der Vorlage:** Der neue Abschnitt erscheint in neuen Projekten erst mit der nächsten Version des Generators.
