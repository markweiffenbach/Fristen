// Kalenderdatei (.ics) mit allen offenen Fristen – mit Erinnerungen, zum Import in den iPhone-Kalender.
// So erinnert das iPhone auch dann, wenn die App geschlossen ist (eine Web-App kann ohne Server keine
// Mitteilungen senden).
import { ISODate, addDays } from './dates';
import type { Deadline, Person } from './model';
import { statusOf, whose } from './status';

export interface IcsOptions {
  /** Notizen und Nummern mit in den Kalender schreiben (sonst nur Titel). */
  details: boolean;
  /** Zeitstempel für DTSTAMP (für Tests) */
  now?: Date;
}

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const day = (d: ISODate) => d.replaceAll('-', '');

/** Zeilen nach RFC 5545 auf 75 Bytes falten. */
function fold(line: string): string {
  const bytes = new TextEncoder();
  if (bytes.encode(line).length <= 75) return line;
  const out: string[] = [];
  let cur = '';
  for (const ch of line) {
    if (bytes.encode(cur + ch).length > (out.length ? 74 : 75)) { out.push(cur); cur = ''; }
    cur += ch;
  }
  out.push(cur);
  return out.join('\r\n ');
}

function stamp(now: Date): string {
  return now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

const isLastOfMonth = (d: ISODate) => addDays(d, 1).endsWith('-01');

export function buildIcs(deadlines: Deadline[], persons: Person[], today: ISODate, opts: IcsOptions): string {
  const now = stamp(opts.now ?? new Date());
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Fristen-App//DE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Fristen'];
  for (const d of deadlines) {
    if (d.deleted) continue;
    const s = statusOf(d, today);
    if (s.level === 'closed' || s.flexible) continue;
    const who = whose(d, persons);
    const prefix = d.kind === 'kuendigung' ? 'Kündigen bis' : d.kind === 'ablauf' ? 'Läuft ab' : 'Fällig';
    const summary = `${prefix}: ${d.title}${who !== 'Gemeinsam' ? ` (${who})` : ''}`;
    const desc: string[] = [s.text];
    if (s.detail) desc.push(s.detail);
    if (opts.details && d.reference) desc.push(`Nummer: ${d.reference}`);
    if (opts.details && d.note) desc.push(d.note);
    desc.push('Erstellt mit der Fristen-App');
    const start = s.actionDate;
    lines.push('BEGIN:VEVENT', `UID:${d.id}@fristen`, `DTSTAMP:${now}`, `DTSTART;VALUE=DATE:${day(start)}`, `DTEND;VALUE=DATE:${day(addDays(start, 1))}`,
      `SUMMARY:${esc(summary)}`, `DESCRIPTION:${esc(desc.join('\n'))}`, 'TRANSP:TRANSPARENT');
    // Wiederholung: regelmäßige Termine und Verträge mit jährlicher Verlängerung
    const every = d.kind === 'termin' ? d.repeatMonths ?? 0 : d.kind === 'kuendigung' && (d.renewMonths ?? 0) >= 12 ? d.renewMonths! : 0;
    if (every > 0) {
      const eom = isLastOfMonth(start) ? ';BYMONTHDAY=-1' : '';
      lines.push(every % 12 === 0 && !eom ? `RRULE:FREQ=YEARLY;INTERVAL=${every / 12}` : `RRULE:FREQ=MONTHLY;INTERVAL=${every}${eom}`);
    }
    // Erinnerung zum Vorlauf (9 Uhr) und am Vortag (9 Uhr)
    const lead = Math.max(1, d.leadDays || 0);
    const alarms = new Set([lead, 1]);
    for (const n of alarms) {
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(summary)}`, `TRIGGER:-P${n - 1 > 0 ? `${n - 1}D` : ''}T15H`, 'END:VALARM');
    }
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
