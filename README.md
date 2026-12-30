# GOPilot

Desktop-App für Rechnungen aus konfigurierbaren Layouts. Läuft auf Windows und Linux (Electron + TypeScript + React, SQLite über `node:sqlite`).

## Starten

Voraussetzung: Node.js 24 oder neuer.

```bash
npm install
npm run dev        # App mit Hot Reload
npm test           # Unit-Tests (Berechnung, Nummernkreis, GiroCode, Katalog, Datenbank)
npm run typecheck
npm run sample     # rendert die Beispielrechnung nach samples/beispiel.html
```

Falls `npm run dev` mit „Electron uninstall“ abbricht, fehlt das Electron-Programm (npm hat das Installationsskript
übersprungen). `npm run dev` lädt es inzwischen automatisch nach; von Hand geht es mit `node scripts/ensure-electron.mjs`.

## Windows-.exe bauen

- **Portable .exe (ohne Installation), auch unter Linux baubar:** `npm run dist:win:portable` → `dist/GOPilot-Portable-0.1.0-x64.exe`.
  Die Datei auf den Windows-Rechner kopieren und per Doppelklick starten.
- **Installer (Setup.exe):** `npm run dist:win`, auf einem Windows-Rechner ausführen (unter Linux bräuchte der Installer Wine).
- **Linux:** `npm run dist:linux` → AppImage und .deb in `dist/`.
  AppImage: `chmod +x GOPilot-*.AppImage` und starten (braucht ggf. `libfuse2`). Debian/Ubuntu: `sudo apt install ./GOPilot-*.deb`.
- **Mac:** `npm run dist:mac` → .dmg für Apple Silicon und Intel. Geht nur auf einem Mac (oder über den GitHub-Workflow).
  Unsigniert: beim ersten Start Rechtsklick auf die App → „Öffnen“, oder `xattr -dr com.apple.quarantine /Applications/GOPilot.app`.

Ohne Code-Signatur zeigt Windows SmartScreen beim ersten Start eine Warnung: „Weitere Informationen“ → „Trotzdem ausführen“.
Der Workflow `.github/workflows/build.yml` baut beides automatisch, sobald das Projekt auf GitHub liegt.

## Aufbau

| Ordner | Inhalt |
| --- | --- |
| `src/core` | reine Logik ohne Electron: Typen, GOP-Berechnung, Summen, Nummernkreis, GiroCode, Katalogsuche, Layout laden, HTML rendern |
| `src/main` | Electron-Hauptprozess: Fenster, IPC, SQLite (`db.ts`), PDF-Export (`pdf.ts`) |
| `src/preload` | sichere Brücke `window.api` zwischen Oberfläche und Hauptprozess |
| `src/renderer` | React-Oberfläche: Rechnungsliste, Positionen mit GOP-Autocomplete, Live-Vorschau, Katalog |
| `layouts/modern` | Standard-Layout: `layout.json`, `template.hbs` (Handlebars), `style.css`, Schriften |

## Berechnung

Betrag einer Position = Punkte × 5,82873 Cent × Faktor, pro Position kaufmännisch gerundet, dann summiert.
Beispiel: GOP 870 (750 Punkte, Faktor 2,3) = 100,55 €, GOP 801 (250 Punkte) = 33,52 €.

## Layouts

Ein Layout ist ein Ordner mit `layout.json`, Vorlage und CSS. Mitgelieferte Layouts liegen in `layouts/`,
eigene Layouts im Benutzerordner unter `layouts/` (Windows `%APPDATA%\GOPilot\layouts`, Linux `~/.config/GOPilot/layouts`).
Ein eigenes Layout mit derselben `id` ersetzt das mitgelieferte.

In `layout.json`:
- `theme`: Farben (als CSS-Variablen verfügbar)
- `texts`: Textbausteine mit Platzhaltern `{{briefanrede}}`, `{{anrede}}`, `{{anrede_anschrift}}`, `{{titel}}`, `{{name}}`, `{{vorname}}`, `{{nummer}}`, `{{betrag}}`, `{{faellig}}`, `{{zahlungsziel}}`, `{{leistungen}}`
  (`{{anrede}}` ist die Anrede wie gespeichert, z. B. „Herr“; `{{anrede_anschrift}}` die Form fürs Anschriftfeld nach DIN 5008, z. B. „Herrn“)
- `blocks`: Blöcke mit `visible: false` ausblenden (z. B. `diagnosis`, `girocode`, `taxNote`)

In `template.hbs` steht für das Anschriftfeld `{{addressSalutation}}` bereit („Herrn“ statt „Herr“, sonst die Anrede unverändert).
`{{customer.salutation}}` bleibt die gespeicherte Anrede. Eigene Layouts, die im Anschriftfeld noch `{{customer.salutation}}` verwenden,
sollten auf `{{addressSalutation}}` umstellen.

Die Fußzeile im PDF kommt aus den `@page`-Randboxen (siehe `pageFooterCss` in `src/core/render.ts`) und wiederholt sich auf jeder Seite mit „Seite x von y“.

## Leistungskatalog

Tab „Katalog“: Ziffern anlegen, ändern, löschen oder per CSV importieren (`docs/katalog-beispiel.csv`).

Mitgeliefert ist ein Standardkatalog mit 57 Einträgen für Psychologische Psychotherapeut:innen
(`src/core/gop-catalog.ts`, als CSV in `docs/gop-katalog.csv`). Die GOP erlaubt die Abschnitte B und G der GOÄ
(§ 1 Abs. 2 GOP). Enthalten sind Beratung, Berichte und Gutachten, Zuschläge A bis D, Schreibgebühren (95, 96),
801 bis 817, Hypnose und übende Verfahren, Testverfahren (855 bis 857, Faktor 1,8), biographische Anamnese (860)
sowie TP, AP und VT einzeln und in Gruppen. Die Punktzahlen sind gegen veröffentlichte Beträge geprüft (Tests in
`src/core/core.test.ts`). Fehlende Ziffern werden in bestehenden Datenbanken einmalig ergänzt, eigene Texte bleiben erhalten.
Die Texte sind gekürzt. Maßgeblich ist die amtliche Leistungslegende der GOÄ.

Dazu kommen 16 Analogziffern (A801, A804, A807, A812, A817, A855, A860, A870, A85) nach der gemeinsamen
Abrechnungsempfehlung von Bundesärztekammer, Bundespsychotherapeutenkammer, PKV-Verband und Beihilfe (gültig ab
01.07.2024): u. a. Sprechstunde, Akutbehandlung und Kurzzeittherapie je 25 Min. analog Nr. 812. Dieselbe Ziffer
darf mit verschiedenen Texten vorkommen. Die normale Nr. 812 (Notfallbehandlung) ist nicht mehr im Standardkatalog;
war sie unverändert, wird sie beim Update entfernt.
In den Positionen schlägt das Feld „Ziffer“ beim Tippen passende Einträge vor (Ziffer oder Text, Pfeiltasten + Enter)
und übernimmt Text, Punkte und Standardfaktor.

## Ablauf einer Rechnung

1. **Entwurf:** frei bearbeitbar, Nummer ist schon vergeben. „PDF“ speichert eine Vorschau.
2. **Abschließen:** prüft Empfänger und Positionen, friert den Inhalt ein (spätere Stammdaten-Änderungen wirken nicht mehr)
   und legt das PDF im Archiv ab: `Dokumente/GOPilot-Archiv/<Jahr>/<Nummer>_<Name>.pdf`. Danach schreibgeschützt.
3. **Bezahlt:** Zahlungseingang vermerken (im Hinweis oben wieder zurücknehmbar).
4. **Stornieren:** erzeugt eine abgeschlossene Stornorechnung mit neuer Nummer und negativen Beträgen; das Original wird „storniert“.
5. **Kopieren:** neuer Entwurf mit gleichem Empfänger und Positionen, z. B. für die nächste Abrechnung.

## Daten

Die Datenbank `gopilot.sqlite` liegt im Benutzerordner der App. Beim ersten Start wird sie mit Beispiel-Stammdaten,
dem GOP-Standardkatalog und einer Beispielrechnung (2-2026) gefüllt. Alle Daten bleiben lokal.

### Verschlüsselung (ab 0.2.0)

- Namen, Titel, Anschriften und Diagnosen sowie abgeschlossene Rechnungen (Snapshot) werden feldweise mit
  AES-256-GCM verschlüsselt (`enc:v1:…`). Beträge, Daten, Ziffern und Nummern bleiben Klartext.
- Der zufällige Datenschlüssel liegt in `gopilot.key` und ist mit `safeStorage` geschützt
  (Windows DPAPI, macOS-Schlüsselbund, Linux libsecret/kwallet). Linux ohne Schlüsselbund: Warnung, App-Passwort empfohlen.
- Optionales App-Passwort (Rubrik „Sicherheit“): Schlüssel nur noch per scrypt + AES-GCM aus dem Passwort, Sperrbildschirm beim Start.
- Archiv-PDFs werden verschlüsselt als `<Nummer>.gopilot-pdf` abgelegt (ohne Patientennamen im Dateinamen);
  „PDF öffnen“ entschlüsselt in einen temporären Ordner, der beim Beenden geleert wird.
- Sicherung/Wiederherstellung mit eigenem Wiederherstellungs-Passwort (`.gopilot-backup`), z. B. für den Umzug.
- Bestehende Klartext-Daten werden beim ersten Start umgestellt, vorher gesichert und nach erfolgreicher Prüfung
  wird die Klartext-Sicherung wieder gelöscht.
- Zusätzlich empfohlen: Festplattenverschlüsselung (BitLocker, FileVault, LUKS).

## Stand Meilenstein 1

Fertig: Gerüst, Datenmodell, Berechnung mit Tests, modernes Layout, Live-Vorschau, PDF-Export, Positionen bearbeiten,
GOP-Katalog mit Autocomplete und CSV-Import, neue Rechnung mit fortlaufender Nummer.

Als Nächstes (M2): Stammdaten- und Kundenverwaltung in der Oberfläche, Rechnung abschließen (Status „fertig“, eingefrorener Snapshot), Storno.

## Gestaltung

Eigene Rubrik „Gestaltung“ in der Seitenleiste, alle Änderungen gelten sofort (mit Vorschau):
Primärfarbe, Schrift (Modern = Source Sans 3, Klassisch = Source Serif 4, Neutral = Inter, alle OFL und eingebettet)
und Schriftgröße, eigenes Logo, Briefkopf links/zentriert/rechts und Linie an/aus, Spalten GOP-Ziffer/Punkte/Faktor,
Inhalte der Fußzeile, GiroCode an/aus, Textbausteine mit Platzhaltern sowie Format der Rechnungsnummer und
Standard-Zahlungsziel. Bestehende Rechnungsnummern bleiben unverändert. Gespeichert wird in der Tabelle `settings`.

## Release erstellen

Version hochzählen und Tag pushen, den Rest erledigt GitHub Actions:

```bash
npm version 0.2.0      # ändert package.json, legt Commit und Tag v0.2.0 an
git push --follow-tags
```

Der Workflow baut dann Windows (Setup und portable .exe), Linux (AppImage, .deb) und macOS (.dmg)
und hängt alles an das Release unter https://github.com/frcarlo/GOPilot/releases. Bei normalen Pushes
laufen nur Typecheck und Tests.

## App-Icon

Quelle ist `build/icon.svg`. Nach einer Änderung alle Größen neu erzeugen (braucht Playwright):

```bash
node scripts/make-icons.cjs
```

Das erzeugt `build/icon.png`, `build/icons/*.png` (Linux), `build/icon.ico` (Windows), `build/icon.icns` (Mac) und `resources/icon.png` (Fenster-Icon).

## GOPilot auf dem Mac öffnen

Die Mac-App ist ad-hoc signiert, aber nicht von Apple notarisiert (dafür bräuchte es ein
kostenpflichtiges Apple-Developer-Konto). Beim ersten Start blockiert macOS sie deshalb:

1. `.dmg` öffnen und GOPilot in den Ordner **Programme** ziehen.
2. GOPilot einmal per Doppelklick starten, die Meldung mit **Fertig** schließen.
3. **Systemeinstellungen › Datenschutz & Sicherheit**, unten bei „GOPilot wurde blockiert“
   auf **Trotzdem öffnen** klicken und bestätigen. Danach startet die App normal.

Meldet macOS „GOPilot ist beschädigt und kann nicht geöffnet werden“, im Terminal die
Download-Markierung entfernen und GOPilot neu starten:

```bash
xattr -cr /Applications/GOPilot.app
```
