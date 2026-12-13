// Datenmodell. Jeder Datensatz hat eine ID und einen Änderungszeitpunkt, damit zwei iPhones ihre Stände
// zusammenführen können (neuere Änderung gewinnt). Gelöschte Einträge bleiben als „deleted“ markiert erhalten,
// damit das Löschen auch auf dem anderen iPhone ankommt.
import type { ISODate } from './dates';

export interface Rec { id: string; updatedAt: number; deleted?: boolean }

export interface Person extends Rec {
  name: string;
  birthDate?: ISODate;
}

/**
 * Art der Frist:
 * - ablauf:      etwas läuft an einem Datum ab und muss vorher erneuert werden (Ausweis, Reisepass, Kreditkarte, ESTA)
 * - termin:      etwas ist an einem Datum fällig, ggf. regelmäßig (TÜV, Steuererklärung, Heizungswartung)
 * - kuendigung:  ein Vertrag verlängert sich, wenn er nicht rechtzeitig gekündigt wird (Versicherung, Handy, Strom)
 */
export type Kind = 'ablauf' | 'termin' | 'kuendigung';
export type NoticeUnit = 'tage' | 'wochen' | 'monate';

export interface HistoryItem { date: ISODate; text: string }

export interface Deadline extends Rec {
  title: string;
  category: string;
  /** Leer = gemeinsam (betrifft beide). */
  personId?: string;
  kind: Kind;
  /** ablauf: gültig bis · termin: fällig am · kuendigung: Ende der aktuellen Laufzeit */
  due: ISODate;
  /** So viele Tage vor dem Stichtag soll die App erinnern. */
  leadDays: number;
  /** termin: wiederholt sich alle n Monate (0/leer = einmalig). */
  repeatMonths?: number;
  /** kuendigung: Kündigungsfrist */
  noticeValue?: number;
  noticeUnit?: NoticeUnit;
  /** kuendigung: verlängert sich ohne Kündigung um n Monate (0 = endet von selbst). */
  renewMonths?: number;
  /** Abgeschlossen am (einmalig erledigt, gekündigt oder nicht mehr nötig). */
  closed?: ISODate;
  closedReason?: 'erledigt' | 'gekuendigt' | 'archiviert';
  history?: HistoryItem[];
  /** Vorlage, aus der die Frist angelegt wurde (z. B. „reisepass“) – für die Reiseprüfung. */
  templateId?: string;
  /** Gehört zu einer Reise (z. B. Restzahlung, Stornofrist). */
  tripId?: string;
  /** z. B. Ausweis-, Vertrags- oder Kundennummer */
  reference?: string;
  note?: string;
}

/** Region einer Reise – bestimmt, welche Dokumente geprüft werden. */
export type Region = 'eu' | 'welt';

export interface Trip extends Rec {
  title: string;
  start: ISODate;
  end: ISODate;
  personIds: string[];
  region: Region;
  /** Reisepass muss so viele Monate über das Reiseende hinaus gültig sein (außerhalb der EU). */
  minMonths: number;
  /** Zusätzliche Einreisegenehmigungen: Vorlagen-IDs wie „esta“, „uk-eta“, „ca-eta“. */
  permits: string[];
  note?: string;
}

export interface FristenData {
  format: 'fristen';
  version: 1;
  persons: Person[];
  deadlines: Deadline[];
  trips: Trip[];
}

export type Collection = 'persons' | 'deadlines' | 'trips';
export const COLLECTIONS: Collection[] = ['persons', 'deadlines', 'trips'];

export const emptyData = (): FristenData => ({ format: 'fristen', version: 1, persons: [], deadlines: [], trips: [] });

export function uid(): string {
  const b = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

export const alive = <T extends Rec>(list: T[]) => list.filter((r) => !r.deleted);

/** Prüft eingelesene Daten grob auf die erwartete Form. */
export function isFristenData(v: unknown): v is FristenData {
  const d = v as FristenData;
  return !!d && d.format === 'fristen' && COLLECTIONS.every((c) => Array.isArray(d[c]));
}
