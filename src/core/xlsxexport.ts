// Excel-Export: Personen, Fristen und Reisen als .xlsx im selben Aufbau wie der Import („Fristen.xlsx“). So kann die
// Excel-Datei in Google Drive die Datenbank bleiben: in der App pflegen → als Excel sichern → in Drive ersetzen.
// Die Spalte „ID (nicht ändern)“ verbindet jede Zeile mit dem Eintrag in der App – auch mit direkt in der App
// angelegten Fristen –, damit ein erneuter Import nichts doppelt anlegt.
import { CATEGORIES, PERMITS } from './catalog';
import type { Deadline, FristenData, Trip } from './model';
import { alive } from './model';
import { XCell, XSheet, buildXlsx } from '../shared/xlsxwrite';

export const ID_HEADER = 'ID (nicht ändern)';

const KIND_TEXT: Record<Deadline['kind'], string> = { ablauf: 'Ablauf', termin: 'Termin', kuendigung: 'Kündigung' };
const UNIT_TEXT = { tage: 'Tage', wochen: 'Wochen', monate: 'Monate' } as const;
const REASON_TEXT = { erledigt: 'erledigt', gekuendigt: 'gekündigt', archiviert: 'archiviert' } as const;

const width = (label: string) => Math.min(40, Math.max(12, label.length + 4));
const date = (d?: string): XCell => (d ? { date: d } : undefined);

export function exportSheets(data: FristenData, today: string): XSheet[] {
  const persons = alive(data.persons).sort((a, b) => a.name.localeCompare(b.name, 'de'));
  const nameOf = (id?: string) => (id ? data.persons.find((p) => p.id === id && !p.deleted)?.name : undefined);
  const trips = alive(data.trips).sort((a, b) => a.start.localeCompare(b.start) || a.title.localeCompare(b.title, 'de'));
  const tripTitle = (id?: string) => (id ? trips.find((t) => t.id === id)?.title : undefined);

  const pHeader = ['Name', 'Geburtsdatum'];
  const tHeader = ['Reise', 'Von', 'Bis', 'Personen', 'Region', 'Pass gültig noch (Monate)', 'Einreisegenehmigungen', 'Hinweis', ID_HEADER];
  const dHeader = ['Bezeichnung', 'Person', 'Kategorie', 'Art', 'Vorlage', 'Datum', 'Erinnerung (Tage vorher)', 'Wiederholung (Monate)',
    'Kündigungsfrist', 'Verlängerung (Monate)', 'Nummer', 'Erledigt am', 'Abschluss', 'Reise', 'Hinweis', ID_HEADER];

  const deadlines = alive(data.deadlines).sort((a, b) => a.due.localeCompare(b.due) || a.title.localeCompare(b.title, 'de'));
  return [
    { name: 'Personen', rows: [pHeader, ...persons.map((p) => [p.name, date(p.birthDate)])], widths: [20, 16] },
    {
      name: 'Fristen',
      rows: [dHeader, ...deadlines.map((d: Deadline): XCell[] => [
        d.title, nameOf(d.personId) ?? 'gemeinsam', CATEGORIES.find((c) => c.id === d.category)?.label ?? d.category, KIND_TEXT[d.kind],
        d.templateId ?? 'keine', date(d.due), d.leadDays,
        d.kind === 'termin' ? d.repeatMonths ?? 0 : undefined,
        d.kind === 'kuendigung' && d.noticeValue !== undefined ? `${d.noticeValue} ${UNIT_TEXT[d.noticeUnit ?? 'monate']}` : undefined,
        d.kind === 'kuendigung' ? d.renewMonths ?? 0 : undefined,
        d.reference, date(d.closed), d.closed && d.closedReason ? REASON_TEXT[d.closedReason] : undefined, tripTitle(d.tripId), d.note, d.id,
      ])],
      widths: dHeader.map((l, i) => (i === 0 ? 28 : i === dHeader.length - 1 ? 22 : width(l))),
    },
    {
      name: 'Reisen',
      rows: [tHeader, ...trips.map((t: Trip): XCell[] => [
        t.title, date(t.start), date(t.end), t.personIds.map(nameOf).filter(Boolean).join(', '), t.region === 'eu' ? 'EU' : 'außerhalb der EU',
        t.minMonths, t.permits.map((id) => PERMITS.find((p) => p.id === id)?.label ?? id).join(', ') || undefined, t.note, t.id,
      ])],
      widths: tHeader.map((l, i) => (i === 0 ? 28 : i === tHeader.length - 1 ? 22 : width(l))),
    },
    {
      name: 'Anleitung',
      rows: [['Fristen – Excel-Datei'],
        [`Aus der App gesichert am ${today.split('-').reverse().join('.')}.`],
        ['Diese Datei hat denselben Aufbau wie beim Import: Ihr könnt sie in Excel oder Google Tabellen weiterpflegen und in der App wieder übernehmen (Daten → Excel).'],
        ['Die Spalte „ID (nicht ändern)“ verbindet jede Zeile mit der Frist bzw. Reise in der App. Für neue Zeilen leer lassen; beim Kopieren einer Zeile die ID löschen.'],
        ['Eine gelöschte Zeile wird beim nächsten Übernehmen auch in der App entfernt (die App zeigt das vorher an). Der Verlauf erledigter Fristen bleibt in der App.'],
        ['Vorlage „keine“: Die Frist wurde ohne Vorlage angelegt. Personen werden über den Namen erkannt; „gemeinsam“ = betrifft beide.']],
      widths: [110],
    },
  ];
}

export function exportXlsx(data: FristenData, today: string): Uint8Array {
  return buildXlsx(exportSheets(data, today));
}
