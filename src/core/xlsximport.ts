// Excel-Import (wie bei der Renten- und Gesundheits-App): Eine .xlsx-Datei – z. B. „Fristen.xlsx“ aus Google Drive –
// mit den Blättern „Personen“, „Fristen“ und „Reisen“ wird gelesen und mit den Daten in der App abgeglichen.
//
// Regeln:
// • Jede Zeile bekommt eine feste ID aus Person und Bezeichnung (Reisen: Name und Beginn). Wird dieselbe Datei erneut
//   übernommen, entstehen keine Doppelungen; geänderte Zeilen werden aktualisiert.
// • Was in der App erledigt wurde (Verlauf, neues Fälligkeitsdatum nach „Erledigt“), bleibt beim erneuten Übernehmen
//   erhalten, solange in der Datei kein späteres Datum steht.
// • Fehlt eine früher übernommene Zeile in der Datei, wird sie auch in der App entfernt – aber nur für Blätter, die in
//   der Datei vorhanden sind. Direkt in der App angelegte Fristen bleiben immer unangetastet.
// • Weitergabe aus einer anderen App (Blatt „Weitergabe“, src/shared/handoff.ts): Nur Fristen dieser Herkunft werden
//   angelegt, geändert oder entfernt. Gibt es eine Frist mit derselben Vertragsnummer schon, wird sie aktualisiert
//   statt doppelt angelegt.
import { CATEGORIES, PERMITS, TEMPLATES, Template } from './catalog';
import type { ISODate } from './dates';
import { COLLECTIONS } from './model';
import { HandoffSource, handoffPrefix, isHandoffSheet, readHandoff } from '../shared/handoff';
import type { Collection, Deadline, FristenData, Kind, NoticeUnit, Person, Rec, Region, Trip } from './model';
import {
  CellValue, CollectionStats, Table, cellDate, cellNumber, content, emptyStats, findHeader, isImported, norm, rawText, readTables as readSheets,
  stableHash, text,
} from './xlsxtable';

export type { CollectionStats, Table } from './xlsxtable';

type Sheet = Collection;
function sheetKind(name: string): Sheet | null {
  const n = norm(name);
  if (/^personen?\b/.test(n)) return 'persons';
  if (/^(fristen|termine|ablauf|vertraege|dokumente)\b/.test(n)) return 'deadlines';
  if (/^(reisen?|urlaube?|kreuzfahrten)\b/.test(n)) return 'trips';
  return null;
}

export const readTables = (bytes: Uint8Array) =>
  readSheets(bytes, (n) => sheetKind(n) !== null || isHandoffSheet(n), 'In der Datei wurde keines der Blätter „Personen“, „Fristen“ oder „Reisen“ gefunden.');

export interface ImportPlan {
  upserts: Record<Collection, Rec[]>;
  removals: Record<Collection, string[]>;
  stats: Record<Collection, CollectionStats>;
  sheets: Sheet[];
  warnings: string[];
  personNames: string[];
  /** Weitergabe aus einer anderen App (dann bleibt alles andere unangetastet) */
  source: HandoffSource | null;
}

type Draft<T> = Omit<T, 'updatedAt'> & { updatedAt?: number };

/** Vertragsnummern vergleichen ohne Leer- und Satzzeichen („HP 100-2“ = „HP1002“). */
const numKey = (s: string) => norm(s).replace(/ /g, '');

// ---------- Deutung einzelner Zellen ----------

/** Vorlage aus einer eigenen Spalte oder aus der Bezeichnung („Reisepass“, „ESTA“, „TÜV“ …). */
export function matchTemplate(name: string): Template | undefined {
  const n = norm(name);
  if (!n) return undefined;
  const byId = TEMPLATES.find((t) => t.id === n.replace(/ /g, '-'));
  if (byId) return byId;
  const exact = TEMPLATES.find((t) => norm(t.title) === n);
  if (exact) return exact;
  const rules: [RegExp, string][] = [
    [/^(personalausweis|ausweis|perso)\b/, 'personalausweis'], [/^reisepass|^pass\b/, 'reisepass'], [/fuehrerschein/, 'fuehrerschein'],
    [/^esta\b/, 'esta'], [/^(uk )?eta\b.*(uk|gross|grossbritannien)|^eta uk|^uk eta/, 'uk-eta'], [/^eta\b.*kanada|^eta kanada|^ca eta|^eta ca/, 'ca-eta'],
    [/gesundheitskarte|\begk\b/, 'egk'], [/^kreditkarte/, 'kreditkarte'],
    [/^(tuev|hu\b|hauptuntersuchung)/, 'hu'], [/^steuererklaerung/, 'steuererklaerung'], [/^rentenantrag/, 'rentenantrag'],
    [/^renteninfo/, 'renteninfo'], [/^heizung/, 'heizung'], [/^schornstein/, 'schornsteinfeger'], [/^rauchmelder/, 'rauchmelder'],
    [/^zahnarzt/, 'zahnarzt'], [/^notfallordner/, 'notfallordner'], [/^freistellungsauftr/, 'freistellungsauftrag'],
  ];
  for (const [re, id] of rules) if (re.test(n)) return TEMPLATES.find((t) => t.id === id);
  return undefined;
}

export function parseKind(v: string): Kind | undefined {
  const n = norm(v);
  if (!n) return undefined;
  if (/kuendig|verlaenger|vertrag/.test(n)) return 'kuendigung';
  if (/ablauf|gueltig|laeuft ab|erneuer/.test(n)) return 'ablauf';
  if (/termin|faellig|erledig|wiederkehr/.test(n)) return 'termin';
  return undefined;
}

export function parseCategory(v: string): string | undefined {
  const n = norm(v);
  if (!n) return undefined;
  const byLabel = CATEGORIES.find((c) => c.id === n || norm(c.label) === n);
  if (byLabel) return byLabel.id;
  const rules: [RegExp, string][] = [
    [/ausweis|dokument|pass/, 'dokument'], [/reise|urlaub|kreuzfahrt/, 'reise'], [/versicher/, 'versicherung'], [/vertrag|vertraege|abo|mitglied/, 'vertrag'],
    [/fahrzeug|auto|kfz|tuev/, 'fahrzeug'], [/steuer|finanz|bank|geld/, 'finanzen'], [/rente|vorsorge|pension/, 'rente'], [/haus|wohnung|immobilie/, 'haus'],
    [/gesund|arzt|impf/, 'gesundheit'],
  ];
  for (const [re, id] of rules) if (re.test(n)) return id;
  return 'sonstiges';
}

/** „3 Monate“, „6 Wochen“, „14 Tage“, „3“ (= Monate). */
export function parseNotice(v: CellValue | undefined): { value: number; unit: NoticeUnit } | undefined {
  const t = norm(text(v));
  if (!t) return undefined;
  const m = /^(\d+)\s*(tag|tage|woche|wochen|monat|monate|jahr|jahre)?/.exec(t);
  if (!m) return undefined;
  const n = Number(m[1]);
  const u = m[2] ?? 'monate';
  if (u.startsWith('tag')) return { value: n, unit: 'tage' };
  if (u.startsWith('woche')) return { value: n, unit: 'wochen' };
  if (u.startsWith('jahr')) return { value: n * 12, unit: 'monate' };
  return { value: n, unit: 'monate' };
}

/** Monate: „12“, „1 Jahr“, „jährlich“, „alle 2 Jahre“, „monatlich“, „einmalig“ (= 0). */
export function parseMonths(v: CellValue | undefined): number | undefined {
  const n = cellNumber(v);
  if (n !== undefined) return Math.max(0, Math.round(n));
  const t = norm(text(v));
  if (!t) return undefined;
  if (/^(einmalig|nein|keine?|endet|0)\b/.test(t)) return 0;
  if (/^monatlich/.test(t)) return 1;
  if (/^(viertel|quartal)/.test(t)) return 3;
  if (/^halbjaehr/.test(t)) return 6;
  if (/^jaehrlich/.test(t)) return 12;
  const m = /(\d+)\s*(monat|monate|jahr|jahre)/.exec(t);
  if (m) return m[2].startsWith('jahr') ? Number(m[1]) * 12 : Number(m[1]);
  return undefined;
}

const SHARED = /^(beide|gemeinsam|alle|haushalt|wir|-)$/;

// ---------- Plan ----------

export function planImport(tables: Table[], current: FristenData): ImportPlan {
  const warnings: string[] = [];
  const per = <T>(f: () => T) => Object.fromEntries(COLLECTIONS.map((c) => [c, f()])) as Record<Collection, T>;
  const upserts = per<Rec[]>(() => []);
  const removals = per<string[]>(() => []);
  const stats = per(emptyStats);
  const sheets: Sheet[] = [];
  const byKind = (k: Sheet) => tables.filter((t) => sheetKind(t.name) === k);

  // Personen: vorhandene nach Namen zuordnen, sonst neu anlegen (feste ID, damit beide iPhones dieselbe bekommen)
  const persons = new Map<string, Person>();
  for (const p of current.persons) if (!p.deleted) persons.set(norm(p.name), p);
  const touched = new Map<string, Person>();
  const personByName = (name: string): Person => {
    const key = norm(name);
    let p = touched.get(key) ?? persons.get(key);
    if (!p) { p = { id: 'xl-p-' + stableHash(key), name: name.trim(), updatedAt: 0 }; touched.set(key, p); }
    return p;
  };
  /** Leer oder „beide“ = gemeinsam; mehrere Namen = je Person eine Zeile. */
  const personsIn = (raw: CellValue | undefined): (Person | undefined)[] => {
    const t = text(raw);
    if (!t || SHARED.test(norm(t))) return [undefined];
    return t.split(/\s*(?:,|;|\/|\bund\b|&|\+)\s*/).filter(Boolean).map(personByName);
  };

  for (const t of byKind('persons')) {
    sheets.push('persons');
    const found = findHeader(t.rows, (h) => (/^(name|person|vorname)/.test(h) ? 'name' : /geburt/.test(h) ? 'birth' : null), ['name']);
    if (!found) { warnings.push(`Blatt „${t.name}“: Spalte „Name“ nicht gefunden.`); continue; }
    const { header: H, start } = found;
    for (let r = start; r < t.rows.length; r++) {
      const row = t.rows[r] ?? [];
      const name = text(row[H.name]);
      if (!name) continue;
      const p: Person = { ...personByName(name) };
      if (H.birth !== undefined && row[H.birth] !== undefined) {
        const d = cellDate(row[H.birth]);
        if (d) p.birthDate = d; else warnings.push(`Personen, Zeile ${r + 1} (${p.name}): Geburtsdatum „${text(row[H.birth])}“ nicht erkannt.`);
      }
      touched.set(norm(p.name), p);
    }
  }

  const keyCount = new Map<string, number>();
  const idFor = (prefix: string, key: string) => {
    const n = (keyCount.get(prefix + key) ?? 0) + 1;
    keyCount.set(prefix + key, n);
    return `xl-${prefix}-` + stableHash(n > 1 ? `${key}#${n}` : key);
  };
  const fresh = per<Draft<Rec>[]>(() => []);
  // Aus der App gesicherte Datei (mit ID-Spalte): Das Blatt ist vollständig – fehlende Zeilen wurden in Excel gelöscht
  const complete = new Set<Collection>();
  const usedIds = new Set<string>();
  const source = readHandoff(tables);
  const handoff = source ? handoffPrefix(source) : null;
  let adopted = 0;
  /** ID aus der Datei, sonst die abgeleitete (eine kopierte Zeile mit doppelter ID wird neu angelegt). */
  const givenId = (row: CellValue[], H: Record<string, number>, derived: string) => {
    let given = H.id !== undefined ? rawText(row[H.id]) : '';
    if (handoff) given = given ? (given.startsWith(handoff) ? given : handoff + given) : handoff + derived;
    const id = given && !usedIds.has(given) ? given : derived;
    usedIds.add(id);
    return id;
  };

  // ---- Reisen (zuerst, damit Fristen auf eine Reise verweisen können) ----
  const tripIds = new Map<string, string>();
  for (const t of byKind('trips')) {
    sheets.push('trips');
    const found = findHeader(t.rows, (h) => {
      if (/^id\b/.test(h)) return 'id';
      if (/^(reise|name|bezeichnung|ziel|titel)/.test(h)) return 'title';
      if (/^(von|beginn|start|abreise|ab$)/.test(h)) return 'start';
      if (/^(bis|ende|rueckreise|rueckkehr)/.test(h)) return 'end';
      if (/^(personen|mitreisende|wer|reisende|person)/.test(h)) return 'persons';
      if (/^region|^gebiet|^ziel ?region|\beu\b/.test(h)) return 'region';
      if (/pass|monate|restgueltig/.test(h)) return 'minMonths';
      if (/einreise|genehmigung|esta|visum|visa/.test(h)) return 'permits';
      if (/hinweis|notiz|bemerkung/.test(h)) return 'note';
      return null;
    }, ['title', 'start']);
    if (!found) { warnings.push(`Blatt „${t.name}“: Spalten „Reise“ und „Von“ nicht gefunden.`); continue; }
    const { header: H, start } = found;
    if (H.id !== undefined && !handoff) complete.add('trips');
    for (let r = start; r < t.rows.length; r++) {
      const row = t.rows[r] ?? [];
      const title = text(row[H.title]);
      if (!title) continue;
      const where = `Reisen, Zeile ${r + 1} (${title})`;
      const from = cellDate(row[H.start]);
      if (!from) { warnings.push(`${where}: Beginn „${text(row[H.start])}“ nicht erkannt – Zeile übersprungen.`); continue; }
      let to = H.end !== undefined ? cellDate(row[H.end]) : null;
      if (!to) to = from;
      if (to < from) { warnings.push(`${where}: Ende liegt vor dem Beginn – Ende = Beginn gesetzt.`); to = from; }
      const regionText = norm(text(row[H.region]));
      const region: Region = /^(eu|europa|schengen|inland|deutschland)\b/.test(regionText) && !/ausserhalb|nicht/.test(regionText) ? 'eu' : 'welt';
      const who = personsIn(row[H.persons]).filter((p): p is Person => !!p);
      const personIds = who.length ? who.map((p) => p.id) : [...new Set([...persons.values(), ...touched.values()].map((p) => p.id))];
      const minRaw = cellNumber(row[H.minMonths]);
      const permitsText = norm(text(row[H.permits]));
      const permits = PERMITS.filter((p) => {
        if (p.id === 'esta') return /esta|usa/.test(permitsText);
        if (p.id === 'uk-eta') return /uk|gross|england|britann/.test(permitsText);
        return /kanada|canada|ca eta/.test(permitsText);
      }).map((p) => p.id);
      const id = givenId(row, H, idFor('t', `${norm(title)}|${from}`));
      tripIds.set(norm(title), id);
      fresh.trips.push({
        id, title, start: from, end: to, personIds, region,
        minMonths: minRaw !== undefined ? Math.max(0, Math.round(minRaw)) : region === 'eu' ? 0 : 6,
        permits, note: text(row[H.note]) || undefined,
      } as Draft<Trip>);
    }
  }

  // ---- Fristen ----
  const undated: string[] = [];
  for (const t of byKind('deadlines')) {
    sheets.push('deadlines');
    const found = findHeader(t.rows, (h) => {
      if (/^id\b/.test(h)) return 'id';
      if (/^(abschluss|grund)/.test(h)) return 'reason';
      if (/^(bezeichnung|frist|was|titel|name des|dokument$)/.test(h)) return 'title';
      if (/^(person|wer|fuer wen|inhaber)/.test(h)) return 'person';
      if (/^kategorie|^bereich/.test(h)) return 'category';
      if (/^art\b|^typ/.test(h)) return 'kind';
      if (/^vorlage/.test(h)) return 'template';
      if (/^(datum|gueltig bis|faellig|stichtag|ablauf|laufzeitende|ende)/.test(h)) return 'due';
      if (/erinner|vorlauf|vorher/.test(h)) return 'lead';
      if (/wiederhol|intervall|alle/.test(h)) return 'repeat';
      if (/kuendigungsfrist|^frist$/.test(h)) return 'notice';
      if (/verlaenger/.test(h)) return 'renew';
      if (/nummer|^nr|kennzeichen|referenz/.test(h)) return 'reference';
      if (/^erledigt|^abgeschlossen|^gekuendigt/.test(h)) return 'closed';
      if (/^reise/.test(h)) return 'trip';
      if (/hinweis|notiz|bemerkung/.test(h)) return 'note';
      return null;
    }, ['title', 'due']);
    if (!found) { warnings.push(`Blatt „${t.name}“: Spalten „Bezeichnung“ und „Datum“ nicht gefunden.`); continue; }
    const { header: H, start } = found;
    if (H.id !== undefined && !handoff) complete.add('deadlines');
    for (let r = start; r < t.rows.length; r++) {
      const row = t.rows[r] ?? [];
      const title = text(row[H.title]);
      if (!title) continue;
      const where = `Fristen, Zeile ${r + 1} (${title})`;
      if (!text(row[H.due])) { const who = text(row[H.person]); undated.push(who ? `${title} (${who})` : title); continue; }
      const due = cellDate(row[H.due]);
      if (!due) { warnings.push(`${where}: Datum „${text(row[H.due])}“ nicht erkannt – Zeile übersprungen.`); continue; }
      // „keine“ in der Spalte Vorlage: bewusst ohne Vorlage (aus der App gesichert)
      const tplText = text(row[H.template]);
      const noTemplate = !!tplText && /^(keine?|ohne)?$/.test(norm(tplText));
      const tpl = noTemplate ? undefined : matchTemplate(tplText) ?? matchTemplate(title);
      const kind = parseKind(text(row[H.kind])) ?? tpl?.kind ?? 'termin';
      const category = parseCategory(text(row[H.category])) ?? tpl?.category ?? 'sonstiges';
      const lead = cellNumber(row[H.lead]);
      const notice = parseNotice(row[H.notice]);
      const renew = parseMonths(row[H.renew]);
      const repeat = parseMonths(row[H.repeat]);
      const closed = H.closed !== undefined ? cellDate(row[H.closed]) : null;
      const tripId = H.trip !== undefined && text(row[H.trip]) ? tripIds.get(norm(text(row[H.trip]))) : undefined;
      if (H.trip !== undefined && text(row[H.trip]) && !tripId) warnings.push(`${where}: Reise „${text(row[H.trip])}“ steht nicht im Blatt „Reisen“.`);
      const reasonText = norm(text(row[H.reason]));
      for (const p of personsIn(row[H.person])) {
        const d: Draft<Deadline> = {
          id: givenId(row, H, idFor('f', `${p ? norm(p.name) : '*'}|${norm(title)}`)),
          title, category, kind, due, personId: p?.id,
          leadDays: lead !== undefined ? Math.max(0, Math.round(lead)) : tpl?.leadDays ?? 30,
          templateId: tpl?.id, reference: rawText(row[H.reference]) || undefined, note: text(row[H.note]) || undefined, tripId,
        };
        if (kind === 'termin') { const m = repeat ?? tpl?.repeatMonths; if (m) d.repeatMonths = m; }
        if (kind === 'kuendigung') {
          d.noticeValue = notice?.value ?? tpl?.noticeValue ?? 3;
          d.noticeUnit = notice?.unit ?? tpl?.noticeUnit ?? 'monate';
          d.renewMonths = renew ?? tpl?.renewMonths ?? 12;
        }
        if (closed) {
          d.closed = closed;
          d.closedReason = /archiv|nicht mehr/.test(reasonText) ? 'archiviert' : /kuendig/.test(reasonText) ? 'gekuendigt' : /erledig/.test(reasonText) ? 'erledigt'
            : kind === 'kuendigung' ? 'gekuendigt' : 'erledigt';
        }
        // Weitergabe: vorhandene Frist mit derselben Vertragsnummer aktualisieren statt doppelt anlegen
        const twin = handoff && d.reference ? current.deadlines.find((x) => !x.deleted && !x.id.startsWith(handoff) && x.kind === d.kind
          && x.reference && numKey(x.reference) === numKey(d.reference!) && !usedIds.has(x.id)) : undefined;
        if (twin) {
          usedIds.add(twin.id);
          adopted++;
          fresh.deadlines.push(<Draft<Deadline>>{ ...d, id: twin.id, title: twin.title, personId: twin.personId, category: twin.category,
            leadDays: twin.leadDays, templateId: twin.templateId, note: twin.note ?? d.note });
          continue;
        }
        fresh.deadlines.push(d);
      }
    }
  }

  if (undated.length) warnings.push(`Noch ohne Datum, daher nicht übernommen (in der Datei ergänzen): ${undated.join(', ')}.`);
  if (adopted) warnings.push(`${adopted} ${adopted === 1 ? 'Frist gab' : 'Fristen gab'} es schon mit derselben Vertragsnummer – ${adopted === 1 ? 'sie wird' : 'sie werden'} aktualisiert statt doppelt angelegt.`);

  // ---- Mit vorhandenen Daten vergleichen ----
  for (const p of touched.values()) {
    const existing = current.persons.find((x) => x.id === p.id && !x.deleted);
    if (!existing) { upserts.persons.push(p); stats.persons.added++; }
    else if (content(existing) !== content(p)) { upserts.persons.push(p); stats.persons.updated++; }
    else stats.persons.unchanged++;
  }
  for (const c of COLLECTIONS.filter((x) => x !== 'persons')) {
    if (!sheets.includes(c)) continue;
    const existing = new Map((current[c] as Rec[]).map((r) => [r.id, r]));
    const seen = new Set<string>();
    for (const draft of fresh[c]) {
      seen.add(draft.id);
      const old = existing.get(draft.id);
      let rec = draft as Rec;
      if (c === 'deadlines' && old && !old.deleted) rec = keepProgress(old as Deadline, draft as Deadline);
      if (!old || old.deleted) { upserts[c].push(rec); stats[c].added++; }
      else if (content(old) !== content(rec)) { upserts[c].push(rec); stats[c].updated++; }
      else stats[c].unchanged++;
    }
    for (const r of current[c] as Rec[]) {
      const mine = handoff ? r.id.startsWith(handoff) : isImported(r.id) || complete.has(c);
      if (!r.deleted && mine && !seen.has(r.id)) { removals[c].push(r.id); stats[c].removed++; }
    }
  }
  return { upserts, removals, stats, sheets: [...new Set(sheets)], warnings, personNames: [...new Set([...touched.values()].map((p) => p.name))], source };
}

/** Was in der App erledigt wurde, bleibt erhalten: Verlauf immer, Datum und Abschluss, wenn die Datei nichts Neueres sagt. */
function keepProgress(old: Deadline, fromFile: Deadline): Deadline {
  const d: Deadline = { ...fromFile };
  if (old.history?.length) d.history = old.history;
  if (old.due > d.due && old.history?.length) d.due = old.due;
  if (!d.closed && old.closed) { d.closed = old.closed; d.closedReason = old.closedReason; }
  return d;
}

export const hasChanges = (plan: ImportPlan) =>
  Object.values(plan.upserts).some((l) => l.length) || Object.values(plan.removals).some((l) => l.length);

/** Datensätze, die seit `since` in der App geändert, angelegt oder gelöscht wurden und die der Import überschreiben oder entfernen würde. */
export function overwrittenSince(plan: ImportPlan, current: FristenData, since: number): string[] {
  const out: string[] = [];
  const label = (c: Collection, r: Rec): string => {
    if (c === 'persons') return `Person ${(r as Person).name}`;
    if (c === 'trips') return `Reise ${(r as Trip).title}`;
    const d = r as Deadline;
    const who = d.personId ? current.persons.find((p) => p.id === d.personId)?.name : undefined;
    return who ? `${d.title} (${who})` : d.title;
  };
  for (const c of COLLECTIONS) {
    const list = current[c] as Rec[];
    for (const rec of plan.upserts[c]) {
      const old = list.find((r) => r.id === rec.id);
      if (old && old.updatedAt > since) out.push(old.deleted ? `${label(c, rec)} – in der App gelöscht, käme zurück` : `${label(c, old)} – in der App geändert`);
    }
    for (const id of plan.removals[c]) {
      const old = list.find((r) => r.id === id);
      if (old && old.updatedAt > since) out.push(`${label(c, old)} – in der App angelegt oder geändert, würde entfernt`);
    }
  }
  return out;
}

export type { ISODate };
