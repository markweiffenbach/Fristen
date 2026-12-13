// Tests des Rechenkerns – ausschließlich mit erfundenen Daten.
import assert from 'node:assert/strict';
import { licenseDeadline, TEMPLATES } from '../src/core/catalog';
import { addMonthsEOM } from '../src/core/dates';
import { decryptExchange, encryptExchange } from '../src/core/exchange';
import { buildIcs } from '../src/core/ics';
import { mergeData } from '../src/core/merge';
import { Deadline, FristenData, Person, Trip, emptyData } from '../src/core/model';
import { currentPeriod, nextRepeat, rate, renewalSuggestion, statusOf, subtractNotice } from '../src/core/status';
import { checkTrip, tripLevel } from '../src/core/trips';

const tests: [string, () => void | Promise<void>][] = [];
const test = (name: string, fn: () => void | Promise<void>) => tests.push([name, fn]);

const TODAY = '2026-12-13';
let n = 0;
const dl = (o: Partial<Deadline>): Deadline => ({ id: 'd' + ++n, updatedAt: 1, title: 'Test', category: 'sonstiges', kind: 'termin', due: '2027-01-01', leadDays: 30, ...o });
const anna: Person = { id: 'p1', updatedAt: 1, name: 'Anna', birthDate: '1963-04-02' };
const ben: Person = { id: 'p2', updatedAt: 1, name: 'Ben' };

test('Monatsletzter bleibt Monatsletzter', () => {
  assert.equal(addMonthsEOM('2026-03-31', -1), '2026-02-28');
  assert.equal(addMonthsEOM('2028-03-31', -1), '2028-02-29');
  assert.equal(addMonthsEOM('2026-02-28', 1), '2026-03-31');
  assert.equal(addMonthsEOM('2026-12-31', 12), '2027-12-31');
  assert.equal(addMonthsEOM('2026-06-15', 1), '2026-07-15');
});

test('Kündigungsfrist zurückrechnen', () => {
  assert.equal(subtractNotice('2026-12-31', 3, 'monate'), '2026-09-30');
  assert.equal(subtractNotice('2026-12-31', 1, 'monate'), '2026-11-30');
  assert.equal(subtractNotice('2027-06-30', 3, 'monate'), '2027-03-31');
  assert.equal(subtractNotice('2027-03-10', 6, 'wochen'), '2027-01-27');
  assert.equal(subtractNotice('2027-03-10', 14, 'tage'), '2027-02-24');
});

test('Kfz-Versicherung: Kündigen bis 30.11., Erinnerung ab Vorlauf', () => {
  const kfz = dl({ kind: 'kuendigung', due: '2026-12-31', noticeValue: 1, noticeUnit: 'monate', renewMonths: 12, leadDays: 30 });
  const s = statusOf(kfz, '2026-11-05');
  assert.equal(s.actionDate, '2026-11-30');
  assert.equal(s.level, 'due');
  assert.equal(s.periodEnd, '2026-12-31');
  assert.match(s.detail!, /Verlängerung bis 31\.12\.2027/);
  assert.equal(statusOf(kfz, '2026-10-15').level, 'soon');
  assert.equal(statusOf(kfz, '2026-06-01').level, 'ok');
});

test('Verpasste Kündigung: Vertrag verlängert sich', () => {
  const v = dl({ kind: 'kuendigung', due: '2026-12-31', noticeValue: 3, noticeUnit: 'monate', renewMonths: 12 });
  const p = currentPeriod(v, TODAY);
  assert.equal(p.end, '2027-12-31');
  assert.equal(p.cancelBy, '2027-09-30');
  assert.equal(p.renewed, 1);
  // Monatlich kündbar: nächster Termin
  const handy = dl({ kind: 'kuendigung', due: '2025-03-31', noticeValue: 1, noticeUnit: 'monate', renewMonths: 1 });
  const ph = currentPeriod(handy, TODAY);
  assert.equal(ph.cancelBy >= TODAY, true);
  assert.equal(ph.end, '2027-01-31');
  assert.equal(ph.cancelBy, '2026-12-31');
  // … und meldet sich nach der Mindestlaufzeit nicht jeden Monat
  const sh = statusOf(handy, TODAY);
  assert.equal(sh.level, 'ok');
  assert.equal(sh.flexible, true);
  assert.match(sh.text, /Monatlich kündbar/);
  // Vor Ende der Mindestlaufzeit dagegen schon
  assert.equal(statusOf(dl({ kind: 'kuendigung', due: '2027-01-31', noticeValue: 1, noticeUnit: 'monate', renewMonths: 1 }), TODAY).level, 'due');
});

test('Vertrag ohne Verlängerung endet von selbst', () => {
  const v = dl({ kind: 'kuendigung', due: '2027-01-31', noticeValue: 3, noticeUnit: 'monate', renewMonths: 0 });
  const s = statusOf(v, TODAY);
  assert.equal(s.level, 'ok');
  assert.match(s.text, /Endet am 31\.01\.2027/);
});

test('Gekündigter Vertrag ist abgeschlossen', () => {
  const v = dl({ kind: 'kuendigung', due: '2027-03-31', closed: '2026-12-01', closedReason: 'gekuendigt', noticeValue: 1, renewMonths: 12 });
  const s = statusOf(v, TODAY);
  assert.equal(s.level, 'closed');
  assert.match(s.text, /Gekündigt – endet am 31\.03\.2027/);
});

test('Ablauf: Reisepass', () => {
  const pass = dl({ kind: 'ablauf', due: '2027-03-01', leadDays: 120 });
  assert.equal(statusOf(pass, TODAY).level, 'due');
  assert.equal(statusOf(pass, '2026-09-01').level, 'ok');
  assert.equal(statusOf(pass, '2026-10-15').level, 'soon');
  const old = dl({ kind: 'ablauf', due: '2026-12-01', leadDays: 60 });
  assert.equal(statusOf(old, TODAY).level, 'overdue');
  assert.match(statusOf(old, TODAY).text, /Abgelaufen seit 01\.12\.2026/);
});

test('Wiederkehrender Termin: nächster Termin nach Erledigung', () => {
  const hu = dl({ kind: 'termin', due: '2026-11-01', repeatMonths: 24 });
  assert.equal(nextRepeat(hu, '2026-12-10'), '2028-11-01');
  const steuer = dl({ kind: 'termin', due: '2026-07-31', repeatMonths: 12 });
  assert.equal(nextRepeat(steuer, '2026-05-20'), '2027-07-31');
  // Lange überzogen: springt bis nach dem Erledigungstag
  const wartung = dl({ kind: 'termin', due: '2024-05-01', repeatMonths: 12 });
  assert.equal(nextRepeat(wartung, '2026-06-02'), '2027-05-01');
  assert.equal(nextRepeat(dl({ kind: 'termin', repeatMonths: undefined }), TODAY), null);
});

test('Erneuerungsvorschlag', () => {
  assert.equal(renewalSuggestion(10, '2026-12-13', '1963-04-02'), '2036-12-13');
  assert.equal(renewalSuggestion(10, '2026-12-13', '2005-01-01'), '2032-12-13');
  assert.equal(renewalSuggestion(undefined, '2026-12-13'), null);
});

test('Sortierung: Dringendes zuerst', () => {
  const list = [
    dl({ title: 'ok', kind: 'termin', due: '2027-12-01' }),
    dl({ title: 'überfällig', kind: 'termin', due: '2026-11-01' }),
    dl({ title: 'jetzt', kind: 'termin', due: '2026-12-20' }),
    dl({ title: 'fertig', kind: 'termin', due: '2026-12-20', closed: '2026-12-01', closedReason: 'erledigt' }),
  ];
  assert.deepEqual(rate(list, TODAY).map((r) => r.d.title), ['überfällig', 'jetzt', 'ok', 'fertig']);
});

test('Führerschein-Umtausch', () => {
  assert.equal(licenseDeadline('2000-05-02')!.due, '2026-01-19');
  assert.equal(licenseDeadline('2003-05-02')!.due, '2027-01-19');
  assert.equal(licenseDeadline('2006-05-02')!.due, '2028-01-19');
  assert.equal(licenseDeadline('2008-05-02')!.due, '2029-01-19');
  assert.equal(licenseDeadline('2012-05-02')!.due, '2033-01-19');
  assert.equal(licenseDeadline('2013-01-10')!.due, '2033-01-19');
  assert.equal(licenseDeadline('2015-03-01')!.due, '2030-03-01');
  assert.equal(licenseDeadline('1985-06-01', 1963)!.due, '2023-01-19');
  assert.equal(licenseDeadline('1985-06-01', 1950)!.due, '2033-01-19');
  assert.equal(licenseDeadline('1990-06-01', 1972)!.due, '2025-01-19');
  assert.equal(licenseDeadline('1985-06-01'), null);
});

test('Vorlagen sind vollständig', () => {
  const ids = new Set<string>();
  for (const t of TEMPLATES) {
    assert.ok(!ids.has(t.id), 'doppelte ID ' + t.id);
    ids.add(t.id);
    assert.ok(t.hint.length > 10, t.id);
    if (t.kind === 'kuendigung') assert.ok(t.noticeValue !== undefined && t.renewMonths !== undefined, t.id);
  }
});

const trip = (o: Partial<Trip>): Trip => ({ id: 't1', updatedAt: 1, title: 'Kreuzfahrt', start: '2027-02-01', end: '2027-02-15', personIds: ['p1', 'p2'], region: 'welt', minMonths: 6, permits: [], ...o });

test('Reiseprüfung außerhalb der EU', () => {
  const docs = [
    dl({ personId: 'p1', templateId: 'reisepass', kind: 'ablauf', due: '2027-09-01' }),
    dl({ personId: 'p2', templateId: 'reisepass', kind: 'ablauf', due: '2027-06-01' }),
    dl({ personId: 'p1', templateId: 'esta', kind: 'ablauf', due: '2028-01-01' }),
  ];
  const checks = checkTrip(trip({ permits: ['esta'] }), [anna, ben], docs);
  const a = checks.find((c) => c.person.id === 'p1')!;
  const b = checks.find((c) => c.person.id === 'p2')!;
  assert.equal(a.items[0].level, 'ok');
  // ESTA endet mit dem Reisepass (01.09.2027) – reicht trotzdem für die Reise
  assert.equal(a.items[1].level, 'ok');
  assert.match(a.items[1].text, /endet mit dem Reisepass/);
  assert.equal(b.items[0].level, 'bad');
  assert.equal(b.items[1].level, 'missing');
  assert.equal(tripLevel(checks), 'bad');
});

test('Reiseprüfung in der EU: Ausweis genügt', () => {
  const docs = [dl({ personId: 'p1', templateId: 'personalausweis', kind: 'ablauf', due: '2027-03-01' })];
  const checks = checkTrip(trip({ region: 'eu', personIds: ['p1'] }), [anna], docs);
  assert.equal(checks[0].level, 'ok');
  const tooShort = checkTrip(trip({ region: 'eu', personIds: ['p1'], end: '2027-03-05' }), [anna], docs);
  assert.equal(tooShort[0].level, 'bad');
});

test('Kalenderdatei', () => {
  const list = [
    dl({ id: 'a', title: 'Kfz-Versicherung, Allianz', kind: 'kuendigung', due: '2026-12-31', noticeValue: 1, noticeUnit: 'monate', renewMonths: 12, personId: 'p1', reference: 'AB-123' }),
    dl({ id: 'b', title: 'HU', kind: 'termin', due: '2027-05-01', repeatMonths: 24, leadDays: 14 }),
    dl({ id: 'c', title: 'Alt', kind: 'termin', due: '2026-01-01', closed: '2026-01-01', closedReason: 'erledigt' }),
  ];
  const ics = buildIcs(list, [anna], TODAY, { details: false, now: new Date('2026-12-13T10:00:00Z') });
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(ics.includes('UID:a@fristen'));
  assert.ok(ics.includes('SUMMARY:Kündigen bis: Kfz-Versicherung\\, Allianz (Anna)'));
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20271130'), 'verpasster Termin → nächstes Jahr');
  assert.ok(ics.includes('RRULE:FREQ=MONTHLY;INTERVAL=12;BYMONTHDAY=-1'));
  assert.ok(ics.includes('RRULE:FREQ=YEARLY;INTERVAL=2'));
  assert.ok(ics.includes('TRIGGER:-P13DT15H'));
  assert.ok(ics.includes('TRIGGER:-PT15H'));
  assert.ok(!ics.includes('AB-123'), 'ohne Details keine Nummern');
  assert.ok(!ics.includes('UID:c@fristen'), 'abgeschlossene nicht');
  assert.ok(buildIcs(list, [anna], TODAY, { details: true }).includes('AB-123'));
  for (const line of ics.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, 'Zeile zu lang: ' + line);
});

test('Zusammenführen: neuere Änderung gewinnt, Löschungen kommen an', () => {
  const a: FristenData = { ...emptyData(), deadlines: [dl({ id: 'x', title: 'alt', updatedAt: 1 }), dl({ id: 'y', title: 'bleibt', updatedAt: 5 })] };
  const b: FristenData = { ...emptyData(), deadlines: [dl({ id: 'x', title: 'neu', updatedAt: 2 }), { id: 'y', updatedAt: 6, deleted: true } as Deadline, dl({ id: 'z', updatedAt: 1 })] };
  const { data, stats } = mergeData(a, b);
  assert.equal(data.deadlines.find((d) => d.id === 'x')!.title, 'neu');
  assert.equal(data.deadlines.find((d) => d.id === 'y')!.deleted, true);
  assert.deepEqual(stats, { added: 1, updated: 1, deleted: 1, unchanged: 0 });
});

test('Austauschdatei: verschlüsselt und nur mit Passwort lesbar', async () => {
  const data: FristenData = { ...emptyData(), persons: [anna], deadlines: [dl({ title: 'Reisepass Anna' })] };
  const text = await encryptExchange(data, 'geheim123', 100_000);
  assert.ok(!text.includes('Reisepass'));
  assert.deepEqual(await decryptExchange(text, 'geheim123'), data);
  await assert.rejects(decryptExchange(text, 'falsch123'), /Falsches/);
  await assert.rejects(decryptExchange('{"format":"gesundheit-austausch"}', 'x'), /keine Austauschdatei/);
});

let failed = 0;
for (const [name, fn] of tests) {
  try { await fn(); console.log('✓', name); }
  catch (e) { failed++; console.error('✗', name); console.error(e); }
}
console.log(failed ? `${failed} Test(s) fehlgeschlagen` : `Alle ${tests.length} Tests bestanden`);
if (failed) process.exit(1);
