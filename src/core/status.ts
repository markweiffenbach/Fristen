// Bewertung einer Frist: bis wann ist was zu tun, und wie dringend ist es?
import { ISODate, addDays, addMonths, addMonthsEOM, daysBetween, formatDE, relative } from './dates';
import type { Deadline, NoticeUnit, Person } from './model';

/**
 * overdue: Stichtag verpasst · due: jetzt handeln (Vorlauf hat begonnen) · soon: in den nächsten Wochen
 * ok: noch Zeit · closed: abgeschlossen (erledigt, gekündigt, archiviert)
 */
export type Level = 'overdue' | 'due' | 'soon' | 'ok' | 'closed';

export interface Status {
  level: Level;
  /** Bis zu diesem Tag muss gehandelt werden (Ablaufdatum, Fälligkeit oder letzter Kündigungstag). */
  actionDate: ISODate;
  /** Ab diesem Tag erinnert die App. */
  remindFrom: ISODate;
  /** „Läuft ab“, „Fällig“, „Kündigen bis“ */
  actionLabel: string;
  /** kuendigung: Ende der Laufzeit, zu der man gerade noch kündigen kann */
  periodEnd?: ISODate;
  /** Kurzer Satz für Listen, z. B. „Kündigen bis 30.11.2026 (in 18 Tagen)“ */
  text: string;
  /** Zusatz, z. B. „sonst Verlängerung bis 31.12.2027“ */
  detail?: string;
  /** Vertrag ist nach der Mindestlaufzeit kurzfristig kündbar – keine Erinnerung nötig. */
  flexible?: boolean;
}

/** Wie viele Tage vor dem Vorlauf die Frist als „bald“ gilt. */
export const SOON_DAYS = 30;

export function subtractNotice(end: ISODate, value: number, unit: NoticeUnit): ISODate {
  if (!value) return end;
  if (unit === 'monate') return addMonthsEOM(end, -value);
  return addDays(end, -(unit === 'wochen' ? value * 7 : value));
}

export function noticeText(value: number | undefined, unit: NoticeUnit | undefined): string {
  if (!value) return 'ohne Frist';
  const u = unit ?? 'monate';
  const word = u === 'monate' ? (value === 1 ? 'Monat' : 'Monate') : u === 'wochen' ? (value === 1 ? 'Woche' : 'Wochen') : (value === 1 ? 'Tag' : 'Tage');
  return `${value} ${word}`;
}

export function renewText(months: number | undefined): string {
  if (!months) return 'endet ohne Kündigung';
  if (months === 1) return 'verlängert sich monatlich';
  if (months % 12 === 0) return months === 12 ? 'verlängert sich um 1 Jahr' : `verlängert sich um ${months / 12} Jahre`;
  return `verlängert sich um ${months} Monate`;
}

export function repeatText(months: number | undefined): string {
  if (!months) return 'einmalig';
  if (months === 1) return 'monatlich';
  if (months === 3) return 'vierteljährlich';
  if (months === 6) return 'halbjährlich';
  if (months === 12) return 'jährlich';
  if (months % 12 === 0) return `alle ${months / 12} Jahre`;
  return `alle ${months} Monate`;
}

/**
 * Für Verträge: die nächste Laufzeit, zu deren Ende noch gekündigt werden kann. Verpasste Kündigungstermine
 * werden übersprungen – der Vertrag hat sich dann verlängert.
 */
export function currentPeriod(d: Deadline, today: ISODate): { end: ISODate; cancelBy: ISODate; renewed: number } {
  let end = d.due;
  let renewed = 0;
  const cancelBy = (e: ISODate) => subtractNotice(e, d.noticeValue ?? 0, d.noticeUnit ?? 'monate');
  const renew = d.renewMonths ?? 0;
  if (renew > 0) {
    while (cancelBy(end) < today && renewed < 1200) { end = addMonthsEOM(end, renew); renewed++; }
  }
  return { end, cancelBy: cancelBy(end), renewed };
}

const inDays = (date: ISODate, today: ISODate) => (date === today ? 'heute' : relative(date, today));

export function statusOf(d: Deadline, today: ISODate): Status {
  const lead = Math.max(0, d.leadDays || 0);
  if (d.kind === 'kuendigung') {
    if (d.closed) {
      const reason = d.closedReason === 'gekuendigt' ? 'Gekündigt' : 'Abgeschlossen';
      const ended = d.due < today;
      return { level: 'closed', actionDate: d.due, remindFrom: d.due, actionLabel: ended ? 'Beendet' : 'Endet am',
        text: d.closedReason === 'gekuendigt' ? (ended ? `Beendet am ${formatDE(d.due)}` : `${reason} – endet am ${formatDE(d.due)}`) : `${reason} am ${formatDE(d.closed)}` };
    }
    const p = currentPeriod(d, today);
    const remindFrom = addDays(p.cancelBy, -lead);
    if (!(d.renewMonths ?? 0) && p.cancelBy < today) {
      // Vertrag endet von selbst
      return { level: p.end < today ? 'closed' : 'ok', actionDate: p.end, remindFrom: p.end, actionLabel: 'Endet am', periodEnd: p.end,
        text: p.end < today ? `Beendet am ${formatDE(p.end)}` : `Endet am ${formatDE(p.end)} (${inDays(p.end, today)})` };
    }
    // Nach der Mindestlaufzeit kurzfristig kündbar (z. B. monatlich): kein Dauer-Alarm, nur Hinweis
    if ((d.renewMonths ?? 0) > 0 && d.renewMonths! < 12 && p.renewed > 0) {
      return { level: 'ok', actionDate: p.cancelBy, remindFrom: p.cancelBy, actionLabel: 'Kündigen bis', periodEnd: p.end, flexible: true,
        text: `${d.renewMonths === 1 ? 'Monatlich' : `Alle ${d.renewMonths} Monate`} kündbar (Frist ${noticeText(d.noticeValue, d.noticeUnit)})`,
        detail: `Nächster Termin: kündigen bis ${formatDE(p.cancelBy)} zum ${formatDE(p.end)}` };
    }
    const level: Level = today >= remindFrom ? 'due' : today >= addDays(remindFrom, -SOON_DAYS) ? 'soon' : 'ok';
    const next = (d.renewMonths ?? 0) > 0 ? addMonthsEOM(p.end, d.renewMonths!) : null;
    return { level, actionDate: p.cancelBy, remindFrom, actionLabel: 'Kündigen bis', periodEnd: p.end,
      text: `Kündigen bis ${formatDE(p.cancelBy)} (${inDays(p.cancelBy, today)})`,
      detail: next ? `Zum ${formatDE(p.end)} – sonst Verlängerung bis ${formatDE(next)}` : `Zum ${formatDE(p.end)}` };
  }

  const label = d.kind === 'ablauf' ? 'Läuft ab' : 'Fällig';
  const remindFrom = addDays(d.due, -lead);
  if (d.closed) {
    return { level: 'closed', actionDate: d.due, remindFrom, actionLabel: label,
      text: `${d.closedReason === 'archiviert' ? 'Nicht mehr nötig' : 'Erledigt'} (${formatDE(d.closed)})` };
  }
  const days = daysBetween(today, d.due);
  let level: Level;
  if (days < 0) level = 'overdue';
  else if (today >= remindFrom) level = 'due';
  else if (today >= addDays(remindFrom, -SOON_DAYS)) level = 'soon';
  else level = 'ok';
  let text: string;
  if (d.kind === 'ablauf') text = days < 0 ? `Abgelaufen seit ${formatDE(d.due)} (${relative(d.due, today).replace('seit ', '')})` : `Gültig bis ${formatDE(d.due)} (${inDays(d.due, today)})`;
  else text = days < 0 ? `Überfällig seit ${formatDE(d.due)}` : `Fällig am ${formatDE(d.due)} (${inDays(d.due, today)})`;
  return { level, actionDate: d.due, remindFrom, actionLabel: label, text };
}

const RANK: Record<Level, number> = { overdue: 0, due: 1, soon: 2, ok: 3, closed: 4 };

export interface Rated { d: Deadline; s: Status }
export function rate(list: Deadline[], today: ISODate): Rated[] {
  return list.map((d) => ({ d, s: statusOf(d, today) }))
    .sort((a, b) => RANK[a.s.level] - RANK[b.s.level] || a.s.actionDate.localeCompare(b.s.actionDate) || a.d.title.localeCompare(b.d.title, 'de'));
}

/** Nächster Fälligkeitstermin nach „Erledigt“ bei wiederkehrenden Terminen: ab dem alten Termin, mindestens nach dem Erledigungstag. */
export function nextRepeat(d: Deadline, doneOn: ISODate): ISODate | null {
  const m = d.repeatMonths ?? 0;
  if (d.kind !== 'termin' || m <= 0) return null;
  let next = addMonths(d.due, m);
  let guard = 0;
  while (next <= doneOn && guard++ < 600) next = addMonths(next, m);
  return next;
}

/** Vorschlag für das neue Ablaufdatum beim Erneuern eines Dokuments. */
export function renewalSuggestion(validYears: number | undefined, renewedOn: ISODate, birthDate?: ISODate): ISODate | null {
  if (!validYears) return null;
  // Ausweise für unter 24-Jährige gelten nur 6 Jahre – hier nicht relevant, aber korrekt behandelt
  if (validYears === 10 && birthDate && daysBetween(birthDate, renewedOn) < 24 * 365.25) return addMonths(renewedOn, 72);
  return addMonths(renewedOn, validYears * 12);
}

/** Anzeigename „für wen“. */
export function whose(d: { personId?: string }, persons: Person[]): string {
  if (!d.personId) return 'Gemeinsam';
  return persons.find((p) => p.id === d.personId)?.name ?? 'Gemeinsam';
}

/** Zahl für das App-Symbol: überfällig + jetzt zu erledigen. */
export const urgentCount = (rated: Rated[]) => rated.filter((r) => r.s.level === 'overdue' || r.s.level === 'due').length;
