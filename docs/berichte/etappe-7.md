# Baubericht Etappe 7: Eigene Inhaltstypen und Einzeleinträge in der Verwaltung

Stand: 28.11.2026 · `@3pwebquery/einsdrei-*` 1.1.0 · App `apps/lollis` · Vorlage `create-einsdrei` · Projekt `projects/beispiel`

Auftrag Alexander nach der Abnahme von Etappe 6: eigene Inhaltstypen und Einzeleinträge dynamisch und professionell anlegen, mit Anbindung an das Frontend und Live-Bearbeitung.

Seine Entscheide:
- echte Tabellen;
- nur Administratoren;
- eigene Seiten und Blöcke;
- Einsatz im Kern, auf lollis.ch und in der Vorlage.

Die Abweichung vom PRD («Struktur im Code») ist in `docs/entscheide.md` festgehalten.

## Was gebaut wurde

### Kern (`@einsdrei/cms`)

- **Definition als JSON** (`src/custom/definition.ts`):
  - Art (Inhaltstyp oder Einzeleintrag), Kennung, Bezeichnungen de/en, Entwürfe.
  - Felder mit fester ID: Text, formatierter Text, Zahl, Datum, Auswahl, Ja/Nein, Verknüpfung, Bild, Gruppe und Liste, verschachtelt bis drei Ebenen.
  - Titelfeld und Spalten für die Liste in der Verwaltung.
  - Einstellungen für die Website: Adresse, Adressfeld, Bild, Kurztext.
  - Die Definition wird in dieselbe Konfiguration umgewandelt, die Projekte im Code schreiben. Damit gelten das ganze Datenmodell, die Prüfung, die Schnittstelle, Versionen, Sprachen und Weiterleitungen unverändert.
- **Prüfung mit Meldungen pro Feld**, die Pfade laufen über die Feld-ID:
  - Kennung und Namen, reservierte Namen, Dubletten.
  - Optionen, Ziel einer Verknüpfung, Übersetzbarkeit.
  - Feste Eigenschaften nach dem Anlegen, Einstellungen der Website.
  - Alle Meldungen gibt es auch auf Englisch.
- **Struktur-Dienst** `cms.schema` (nur Administratoren):
  - `list`, `get`, `plan`, `save`, `planRemove`, `remove`, `log`.
  - Der Plan entsteht aus demselben Modellvergleich wie `migrate:generate`: eine verständliche Liste der Änderungen, das SQL, Datenverlust (ja oder nein) und Warnungen.
  - Umbenennen über die Feld-ID benennt Spalten und Tabellen um, statt sie zu löschen.
  - Ausgeführt wird unter einer Sperre in einer Transaktion.
  - Datenverlust nur mit `allowDataLoss`; ein veralteter Stand ergibt einen Konflikt.
  - Verstösse gegen vorhandene Daten (doppelte Werte, entfernte Optionen) bricht der Kern verständlich ab, ohne halbe Änderung.
  - Jede Änderung steht mit SQL, Person und Zeitpunkt im Protokoll.
- **Laufzeitstand:**
  - `cms.config` liefert Code plus eigene Typen.
  - `cms.ready()` lädt neue Strukturen, auch aus anderen Prozessen, und prüft höchstens einmal pro Sekunde.
  - `api.collection(slug)` und `api.global(slug)` greifen ohne Typen zu.
  - Fehlerhafte Definitionen werden einzeln ausgeblendet und gemeldet.
- **Systemtabellen** `einsdrei_content_types` und `einsdrei_schema_log`. Projekte erhalten sie über ihre Migrationen. Ohne diese Migration zeigt die Verwaltung einen Hinweis statt eines Fehlers.
- **REST** `/api/v1/schema` mit Liste, Plan, Anlegen, Ändern (PATCH), Löschen und Protokoll. Die Kennung `schema` ist reserviert, und die OpenAPI-Beschreibung enthält eigene Typen.
- **Auswahl in Blöcken mit `optionsFrom`:** Die Optionen kommen zur Laufzeit aus den eigenen Typen, z. B. für den Block «Einträge».
- **Code-Migrationen** lassen eigene Tabellen in Ruhe. `migrate:check` bleibt sauber.

### Verwaltung (`@einsdrei/cms-admin`)

- **Bereich «Inhaltsmodell»**, nur für Administratoren in der Kopfleiste:
  - Übersicht der eigenen Typen mit Art, Kennung, Feldern, Einträgen und Änderungsdatum.
  - Typen aus dem Code nur zum Lesen, mit Herkunft (Projekt oder Modul).
  - Hinweise bei fehlender Migration und bei ausgeblendeten Typen.
- **Typ-Editor:**
  - Bezeichnungen de/en. Die Kennung wird aus der Bezeichnung vorgeschlagen und ist nach dem Anlegen fest.
  - Feld-Baukasten:
    - Feldtyp aus einem Dialog mit Beschreibung pro Typ wählen.
    - Feldnamen werden aus der Beschriftung vorgeschlagen.
    - Felder per Knopf und Tastatur ordnen.
    - Einstellungen pro Feld aufklappen.
    - Optionen als Tabelle mit vorgeschlagenem Wert.
    - Unterfelder für Gruppen und Listen.
  - Feste Einstellungen sind gesperrt, mit Hinweis.
  - Einstellungen für Liste und Website. Mit «Eigene Seiten» wird das Adressfeld gleich mit angelegt.
- **Vorschau vor jedem Speichern:**
  - Verständliche Änderungen, z. B. «Feld «Telefon» heisst neu «mobile»; die Werte bleiben».
  - Warnungen und das SQL unter «Technische Details».
  - Datenverlust nur mit Häkchen; fehlt es, erscheint die Meldung am Kästchen.
- **Löschen** mit Anzahl der Einträge und Bestätigung.
- **Protokoll:** gesamt und pro Typ.
- **Formulare** wie überall: Fehler am Feld plus Zusammenfassung mit Links (Felder mit Fehlern klappen auf), «(optional)», ungespeicherte Änderungen sichtbar und Nachfrage beim Verlassen. Die Knöpfe bleiben aktiv.
- **Einträge eigener Typen** erscheinen sofort unter «Inhalte» und haben das gewohnte Formular: Entwurf und Veröffentlichen, Versionen, Papierkorb, Sprachen.
- **Live-Editor** lädt eigene Typen ins Schema.

### lollis.ch

- **Eigene Seiten pro Inhaltstyp:**
  - Übersicht unter `/<adresse>`, seitenweise mit `?seite=2`, im Kartenstil des Blogs.
  - Seite pro Eintrag unter `/<adresse>/<eintrag>`: Titel, Kurztext und Bild oben, danach alle Felder in der Reihenfolge der Definition.
    - Einfache Werte als Liste, Texte, Bilder, Gruppen und Listen als Abschnitte.
    - Verknüpfungen erscheinen als Links auf die Seiten der verknüpften Einträge.
  - Eine Seite aus dem CMS mit gleicher Adresse hat Vorrang vor der Übersicht. So lässt sich die Übersicht mit dem Block «Einträge» selbst gestalten.
- **Blöcke** «Einträge» (Typ wählen, Anzahl) und «Einzeleintrag». Bearbeitende sehen einen Hinweis, wenn nichts gewählt oder veröffentlicht ist.
- **Live-Bearbeitung:**
  - Titel, Texte und Bilder ändern sie direkt auf der Seite, alles andere in der Seitenleiste.
  - Gespeichert wird als Entwurf; veröffentlicht wird über die Leiste.
  - Besucher erhalten keine Markierungen.
- **Sprachen, SEO und Zwischenspeicher:**
  - Alle vier Sprachen; die festen Texte sind übersetzt.
  - Kanonische Adresse und hreflang nach vorhandener Übersetzung, Metadaten, Sitemap.
  - Zwischenspeicher für Besucher mit dem Strukturstand im Schlüssel.
- **Migration** `0007_eigene_inhaltstypen` (Systemtabellen).

### Vorlage für neue Projekte (`create-einsdrei`) und Beispiel

- **Die Vorlage** enthält die Blöcke «Einträge» und «Einzeleintrag», die Darstellung aller Felder, Übersicht und Seite pro Eintrag, Live-Bearbeitung und Sitemap; dazu eine README.
  - Lokal geprüft mit den gepackten Paketen: Projekt erzeugt, installiert, migriert, typgeprüft und gebaut.
  - Gestartet antworteten `/angebote/massage` (Titel und Preis) und die Sitemap mit dem Eintrag.
- **`projects/beispiel`** wechselt auf `^1.1.0`, dazu die erzeugte Migration `0002_kern_1_1_0` (nur die zwei Systemtabellen).

## Starten und prüfen

```bash
docker compose up -d
pnpm install
pnpm check                      # Build, Typen, Lint; Tests: Kern 154 (neu: custom-types.test.ts), Formulare 5, Blog 3, Generator 2
pnpm --filter lollis e2e        # 58 Browser-Tests (neu: e2e/inhaltsmodell.spec.ts, 8)
```

**Railway lollis.ch:** https://lollis-production.up.railway.app
1. Als Administratorin anmelden und in der Kopfleiste «Inhaltsmodell» öffnen.
2. «Inhaltstyp anlegen», z. B. «Person» / «Team».
3. Felder hinzufügen und «Eigene Seiten auf der Website» einschalten.
4. «Prüfen und anlegen»; die Vorschau zeigt die Änderungen und das SQL.
5. Unter «Inhalte» → «Team» Einträge erfassen und veröffentlichen. Sie erscheinen unter `/team` und `/team/<adresse>`.
6. Auf einer Seite den Block «Einträge» einfügen und «Team» wählen.

## Abnahme (Auftrag Etappe 7)

| Anforderung | Beleg |
| --- | --- |
| Inhaltstypen in der Verwaltung anlegen, mit Feldern, Prüfung und Vorschau | `e2e/inhaltsmodell.spec.ts` «Administrator legt einen Inhaltstyp mit Feldern und eigenen Seiten an – mit Prüfung und Vorschau» (axe in Übersicht, Editor und Vorschau); `custom-types.test.ts` «legt einen Inhaltstyp mit echten Tabellen an; Einträge lesen und schreiben wie bei Typen aus dem Code», «prüft die Definition mit Meldungen pro Feld» |
| Einzeleinträge anlegen | `custom-types.test.ts` «Einzeleinträge und Blöcke: Auswahl der eigenen Typen in Blöcken zur Laufzeit»; `e2e` «Blöcke «Einträge» und «Einzeleintrag» auf einer Seite …» |
| Echte Tabellen, Änderungen sicher | `custom-types.test.ts`: «benennt ein Feld um, ohne Werte zu verlieren; fügt Felder hinzu», «Löschen eines Felds braucht eine ausdrückliche Bestätigung; veralteter Stand ergibt einen Konflikt», «macht ein Feld übersetzbar: Werte werden zur Standardsprache», «eindeutig machen scheitert verständlich …», «löscht einen Typ samt Einträgen nur mit Bestätigung; verknüpfte Typen verhindern das Löschen», «Code-Migrationen lassen eigene Tabellen in Ruhe»; `e2e` «Feld umbenennen behält die Werte; Feld löschen braucht eine ausdrückliche Bestätigung», «Inhaltstyp löschen: Bestätigung nötig …» |
| Nur Administratoren | `custom-types.test.ts` «Rechte: nur Administratoren ändern die Struktur – auch über die Schnittstelle …»; `e2e` «Rechte: Redaktion sieht das Inhaltsmodell nicht und kann es auch über die Schnittstelle nicht ändern» |
| Anbindung an das Frontend | `e2e` «Einträge erfassen und veröffentlichen; Website zeigt Übersicht und Seite pro Eintrag (axe, Sitemap)», «Blöcke «Einträge» und «Einzeleintrag» …» |
| Live-Bearbeitung | `e2e` «Live-Bearbeitung auf der Seite eines Eintrags: Titel an Ort und Stelle ändern, als Entwurf, dann veröffentlichen» (Besucher ohne Markierungen) |
| Mehrere Prozesse | `custom-types.test.ts` «ein zweiter Prozess sieht die neue Struktur, sobald er ready() aufruft» |
| Tastatur und Barrierefreiheit | `e2e` «Tastatur: Feldtyp-Dialog mit Escape, Reihenfolge und Einstellungen ohne Maus …» |

## Offen

- **Feldbeschriftungen** gibt es auf Deutsch und Englisch. Auf /fr und /it erscheinen sie deutsch; die Inhalte übersetzbarer Felder gibt es in allen Sprachen.
- **Nach dem Anlegen fest:** Feldtyp, Mehrfachwerte, Ziel einer Verknüpfung, Datumsgenauigkeit und «ganze Zahl». Stattdessen ein neues Feld anlegen.
- **Blockbereiche** gibt es in eigenen Typen nicht; dafür sind Seiten mit Blöcken da.
- **Reihenfolge der Einträge** auf der Website: nach Titel. Eine frei wählbare Sortierung wäre eine Erweiterung.
- **Andere Prozesse** übernehmen eine neue Struktur nach höchstens einer Sekunde, der eigene Prozess sofort.
- **Beispielprojekt:** Es hat noch keinen Administrator und keine Darstellung eigener Typen. Es wurde vor dieser Vorlage erzeugt, und Projektcode bleibt beim Update unverändert. Neue Projekte erhalten die Darstellung.
