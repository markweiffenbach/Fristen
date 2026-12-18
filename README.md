# Fristen (PWA)

Web-App für das iPhone, gebaut wie die Renten-Web-App ([RetirementApp](https://github.com/markweiffenbach/RetirementApp)) und die
[Gesundheits-App](https://github.com/markweiffenbach/Gesundheit): alles im Blick, was rechtzeitig erledigt werden muss.

**Adresse:** https://markweiffenbach.github.io/Fristen/ – in Safari öffnen → Teilen → **Zum Home-Bildschirm**.

| Reiter | Inhalt |
| --- | --- |
| **Übersicht** | Überfällig, jetzt erledigen, nächste 90 Tage; nächste Reise mit Dokumentenprüfung; Hinweis, wenn der Kalender aktualisiert werden sollte |
| **Fristen** | alle Fristen nach Bereich, filterbar nach Person; Detailseite mit „Erneuert“, „Erledigt“, „Gekündigt“, „Nicht mehr nötig“ und Verlauf |
| **Reisen** | Reisen erfassen; prüft, ob Personalausweis bzw. Reisepass lange genug gültig sind (z. B. 6 Monate über die Rückreise hinaus) und ob ESTA, ETA oder eTA vorliegen; Restzahlung und Stornofrist als Reisefristen |
| **Daten** | Personen, Kalender-Export, Schnellstart, Austausch, Datenschutz, Hinweise |

**Drei Arten von Fristen** (`src/core/status.ts`):

* **Läuft ab** – Ausweis, Reisepass, Kreditkarte, ESTA, Festgeld: Erinnerung zum Vorlauf, „Erneuert“ schlägt das neue Ablaufdatum vor.
* **Termin** – TÜV, Steuererklärung, Heizungswartung, Zahnarzt: einmalig oder regelmäßig; „Erledigt“ setzt den nächsten Termin.
* **Vertrag mit Kündigungsfrist** – Versicherungen, Handy, Strom, Abos, BahnCard: letzter Kündigungstag wird vom Laufzeitende
  zurückgerechnet (Monatsletzte bleiben Monatsletzte); verpasste Termine verlängern den Vertrag automatisch. Nach der Mindestlaufzeit
  monatlich kündbare Verträge (Gesetz für faire Verbraucherverträge) melden sich nicht jeden Monat.

**Vorlagen** (`src/core/catalog.ts`): rund 40 häufige Fristen mit passendem Vorlauf, Kündigungsfrist und Wiederholung sowie Hinweisen.
Für den Führerschein rechnet die App die Umtauschfrist nach Fahrerlaubnis-Verordnung, Anlage 8e aus.

**Excel-Import (wie bei der Renten- und der Gesundheits-App):** *Daten → Aus Excel-Datei übernehmen* liest eine .xlsx-Datei,
z. B. `Fristen.xlsx` aus Google Drive (Dateiauswahl → Durchsuchen → Drive). Erkannt werden die Blätter **Personen** (Name,
Geburtsdatum), **Fristen** (Person – leer oder „beide“ = gemeinsam, mehrere Namen = je Person eine Frist –, Bezeichnung, Kategorie,
Art Ablauf/Termin/Kündigung, Datum, Erinnern in Tagen, Wiederholen in Monaten, Kündigungsfrist wie „3 Monate“, Verlängerung,
Nummer, Reise, Erledigt am, Hinweis) und **Reisen** (Reise, von, bis, Personen, Region EU/Welt, Pass-Restgültigkeit in Monaten,
Einreisegenehmigungen wie „ESTA“). Spaltenreihenfolge und Überschriftenzeile sind frei; Bezeichnungen wie „Reisepass“ oder „ESTA“
werden den Vorlagen zugeordnet. Die App zeigt vorher, was neu, geändert oder entfernt wird. Jede Zeile bekommt eine feste ID –
erneutes Übernehmen erzeugt keine Doppelungen, in der App Erledigtes bleibt erhalten, in der Datei gelöschte Zeilen verschwinden
auch in der App, direkt in der App angelegte Fristen bleiben unberührt (`src/core/xlsximport.ts`). Die Datei wird nur auf dem
iPhone gelesen.

**Excel-Export (Excel als Datenbank):** *Daten → Excel-Datei übernehmen oder sichern → Als Excel-Datei sichern* schreibt
Personen, Fristen und Reisen als `Fristen.xlsx` im selben Aufbau wie der Import (`src/core/xlsxexport.ts`, `src/core/xlsxwrite.ts`) –
auch in der App angelegte, erledigte oder geänderte Fristen. Die Spalte „ID (nicht ändern)“ verbindet jede Zeile mit der Frist bzw.
Reise in der App; bei einer solchen Datei gilt das Blatt als vollständig, in Excel gelöschte Zeilen werden beim Übernehmen auch in
der App entfernt. Vor dem Übernehmen warnt die App, wenn seit dem letzten Abgleich in der App bearbeitete Fristen überschrieben oder
entfernt würden.

**Weitergabe aus anderen Apps:** Dateien mit dem Blatt „Weitergabe“ (aus der Versicherungs- oder Gesundheits-App) ändern nur
Einträge, die aus dieser App stammen (ID `von-<app>:…`); eigene und aus der eigenen Excel-Datei übernommene Einträge bleiben
unangetastet. Ein vorhandener Eintrag mit derselben Vertragsnummer wird ergänzt statt doppelt angelegt. Der Abgleich mit der eigenen
Excel-Datei bleibt davon unberührt.

**Erinnerungen:** Eine Web-App kann ohne Server keine Mitteilungen schicken. Deshalb erzeugt die App eine Kalenderdatei (`.ics`) mit
Alarmen zum Vorlauf und am Vortag um 9 Uhr (`src/core/ics.ts`) – standardmäßig ohne Nummern und Notizen.

**Datenschutz** – wie bei der Renten- und der Gesundheits-App:

> Dieses Repository enthält **keine** persönlichen Daten, nur Programmcode. Die Testdaten sind frei erfunden.

* Kein Server, keine Cloud, kein Tracking; Content-Security-Policy `connect-src 'none'`.
* Gespeichert in IndexedDB, verschlüsselt mit AES-256-GCM; entsperrt mit **Face ID** (Passkey/PRF, ab iOS 18) oder Passwort.
  Beim Verlassen sofort gesperrt, Sichtschutz im App-Umschalter.
* Austausch zwischen zwei iPhones über eine verschlüsselte Datei (AirDrop), Stände werden zusammengeführt.

## Entwicklung

```bash
npm ci
npm test            # Tests mit erfundenen Daten
npm run typecheck
npm run build       # baut nach dist/
```

**Veröffentlichen:** `.github/workflows/pages.yml` baut bei jedem Push auf `main` und veröffentlicht über GitHub Pages
(Einstellungen → Pages → Source: *GitHub Actions*).

## Gemeinsame Bausteine

`src/shared/` ist in allen fünf Apps (Renten, Gesundheit, Notfall, Fristen, Versicherungen) identisch:
verschlüsselte Ablage (`vault.ts`), Austauschdatei (`sealed.ts`), Zusammenführen (`merge.ts`),
Excel-Schreiber (`xlsxwrite.ts`) und dauerhafter Speicher (`persist.ts`). Was jede App über sich angibt
(Name der Datenbank, Passkey-Kennung, Format der Austauschdatei), steht in `src/app/config.ts` und darf
sich nie ändern.

`npm test` prüft zuerst, dass `src/shared/` zur Prüfsummen-Liste passt. Bei einer gewollten Änderung:
`node tools/shared.mjs stamp`, dann `node tools/shared.mjs sync ../notfall ../fristen …` in die anderen Apps
kopieren und dort jeweils testen.
