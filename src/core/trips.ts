// Reiseprüfung: Sind Ausweis, Reisepass und Einreisegenehmigungen für eine Reise lange genug gültig?
import { ISODate, addMonths, daysBetween, formatDE } from './dates';
import { PERMITS, template } from './catalog';
import type { Deadline, Person, Trip } from './model';

export type CheckLevel = 'ok' | 'bad' | 'missing';
export interface CheckItem { label: string; level: CheckLevel; text: string; deadlineId?: string; templateId: string }
export interface PersonCheck { person: Person; items: CheckItem[]; level: CheckLevel }

/** Das aktuelle Dokument einer Art für eine Person (das mit dem spätesten Ablaufdatum). */
export function documentOf(deadlines: Deadline[], personId: string, templateId: string): Deadline | undefined {
  return deadlines.filter((d) => !d.deleted && d.closedReason !== 'archiviert' && d.personId === personId && d.templateId === templateId)
    .sort((a, b) => b.due.localeCompare(a.due))[0];
}

function check(label: string, templateId: string, doc: Deadline | undefined, needed: ISODate, why: string, capBy?: Deadline): CheckItem {
  if (!doc) return { label, level: 'missing', text: `Nicht erfasst – ${why}`, templateId };
  let valid = doc.due;
  let capped = false;
  if (capBy && capBy.due < valid) { valid = capBy.due; capped = true; }
  if (valid >= needed) return { label, level: 'ok', text: `Gültig bis ${formatDE(valid)}${capped ? ' (endet mit dem Reisepass)' : ''}`, deadlineId: doc.id, templateId };
  const short = daysBetween(valid, needed);
  return { label, level: 'bad', text: `Gültig nur bis ${formatDE(valid)}${capped ? ' (endet mit dem Reisepass)' : ''} – ${short} ${short === 1 ? 'Tag' : 'Tage'} zu kurz; ${why}`, deadlineId: doc.id, templateId };
}

export function checkTrip(trip: Trip, persons: Person[], deadlines: Deadline[]): PersonCheck[] {
  const out: PersonCheck[] = [];
  for (const pid of trip.personIds) {
    const person = persons.find((p) => p.id === pid);
    if (!person) continue;
    const items: CheckItem[] = [];
    const pass = documentOf(deadlines, pid, 'reisepass');
    const id = documentOf(deadlines, pid, 'personalausweis');
    if (trip.region === 'eu') {
      // Innerhalb der EU genügt ein gültiger Personalausweis oder Reisepass für die Dauer der Reise.
      const best = [id, pass].filter(Boolean).sort((a, b) => b!.due.localeCompare(a!.due))[0];
      const label = best?.templateId === 'reisepass' ? 'Reisepass' : 'Personalausweis oder Reisepass';
      items.push(check(label, best?.templateId ?? 'personalausweis', best, trip.end, `muss bis zum Reiseende (${formatDE(trip.end)}) gültig sein`));
    } else {
      const needed = addMonths(trip.end, trip.minMonths || 0);
      items.push(check('Reisepass', 'reisepass', pass, needed, trip.minMonths
        ? `muss mindestens ${trip.minMonths} Monate über das Reiseende hinaus gültig sein (bis ${formatDE(needed)})`
        : `muss bis zum Reiseende (${formatDE(trip.end)}) gültig sein`));
    }
    for (const permitId of trip.permits) {
      const meta = PERMITS.find((p) => p.id === permitId);
      const t = template(permitId);
      if (!meta || !t) continue;
      items.push(check(t.title, permitId, documentOf(deadlines, pid, permitId), trip.end, `muss für die ganze Reise gültig sein (bis ${formatDE(trip.end)})`, pass));
    }
    const level: CheckLevel = items.some((i) => i.level === 'bad') ? 'bad' : items.some((i) => i.level === 'missing') ? 'missing' : 'ok';
    out.push({ person, items, level });
  }
  return out;
}

export function tripLevel(checks: PersonCheck[]): CheckLevel {
  return checks.some((c) => c.level === 'bad') ? 'bad' : checks.some((c) => c.level === 'missing') ? 'missing' : 'ok';
}

export const upcomingTrips = (trips: Trip[], today: ISODate) => trips.filter((t) => !t.deleted && t.end >= today).sort((a, b) => a.start.localeCompare(b.start));
export const pastTrips = (trips: Trip[], today: ISODate) => trips.filter((t) => !t.deleted && t.end < today).sort((a, b) => b.start.localeCompare(a.start));
