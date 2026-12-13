// Fristen: Listenzeile, Detailseite, Formular, Vorlagenauswahl und Schnellstart.
import { CATEGORIES, TEMPLATES, Template, category, licenseDeadline, template } from '../../core/catalog';
import { ISODate, formatDE, isValidISO, parts } from '../../core/dates';
import type { Deadline, Kind, NoticeUnit } from '../../core/model';
import { Rated, currentPeriod, nextRepeat, noticeText, renewText, renewalSuggestion, repeatText, statusOf, whose } from '../../core/status';
import { h, icon } from '../dom';
import { store } from '../store';
import {
  Page, askDate, back, badge, card, confirmDelete, dateInput, field, flash, navRow, navigate, numberInput, personSelect, refresh, row, section,
  selectInput, textArea, textInput, today, toolButton,
} from '../ui';

// ---------- Listenzeile ----------

export function deadlineRow({ d, s }: Rated, showWho = true): HTMLElement {
  const who = whose(d, store.persons);
  return navRow([
    icon(category(d.category).icon, 'icon accent'),
    h('div', { class: 'grow' },
      h('div', { class: 'row-title' }, d.title, showWho && who !== 'Gemeinsam' ? h('span', { class: 'caption' }, ` · ${who}`) : null),
      h('div', { class: 'caption' }, s.text)),
    badge(s.level),
  ], () => navigate(deadlinePage(d.id)));
}

// ---------- Detailseite ----------

export function deadlinePage(id: string): Page {
  return {
    id: 'deadline:' + id,
    get title() { return store.deadline(id)?.title ?? 'Frist'; },
    toolbar: () => [toolButton('edit', 'Bearbeiten', () => { const d = store.deadline(id); if (d) navigate(deadlineForm(d)); })],
    render() {
      const d = store.deadline(id);
      if (!d) return h('div', { class: 'page' }, h('p', { class: 'caption' }, 'Diese Frist gibt es nicht mehr.'));
      const t = today();
      const s = statusOf(d, t);
      const tpl = template(d.templateId);
      const facts: HTMLElement[] = [row('Für', whose(d, store.persons)), row('Bereich', category(d.category).label)];
      if (d.kind === 'ablauf') facts.push(row('Gültig bis', formatDE(d.due)));
      if (d.kind === 'termin') facts.push(row('Fällig am', formatDE(d.due)), row('Wiederholung', repeatText(d.repeatMonths)));
      if (d.kind === 'kuendigung') {
        const p = currentPeriod(d, t);
        facts.push(row('Laufzeit bis', formatDE(d.closed ? d.due : p.end)), row('Kündigungsfrist', noticeText(d.noticeValue, d.noticeUnit)), row('Ohne Kündigung', renewText(d.renewMonths)));
      }
      facts.push(row('Erinnern', `${d.leadDays} Tage vorher (ab ${formatDE(s.remindFrom)})`));
      if (d.reference) facts.push(row('Nummer', d.reference));
      return h('div', { class: 'page stack' },
        card(h('div', { class: 'hero-value' }, badge(s.level)),
          h('div', { class: 'headline' }, s.text),
          s.detail ? h('p', { class: 'sub' }, s.detail) : null),
        actions(d),
        section('Angaben', ...facts),
        d.note ? section('Notiz', h('p', { class: 'pad-box sub prose-text' }, d.note)) : null,
        tpl ? card(h('div', { class: 'card-title' }, icon('info', 'icon tiny'), ' Gut zu wissen'), h('p', { class: 'sub' }, tpl.hint)) : null,
        d.history?.length ? section('Verlauf', ...[...d.history].reverse().map((x) => row(formatDE(x.date), x.text, 'small'))) : null);
    },
  };
}

function actions(d: Deadline): HTMLElement {
  const t = today();
  const buttons: HTMLElement[] = [];
  const log = (text: string) => [...(d.history ?? []), { date: t, text }];
  if (d.closed) {
    buttons.push(h('button', { class: 'secondary', onclick: async () => {
      await store.upsert<Deadline>('deadlines', { ...d, closed: undefined, closedReason: undefined, history: log('Wieder aktiviert') });
      flash('Wieder aktiv');
    } }, icon('undo'), ' Wieder aktivieren'));
    return h('div', { class: 'stack' }, ...buttons);
  }
  if (d.kind === 'ablauf') {
    buttons.push(h('button', { class: 'primary', onclick: async () => {
      const tpl = template(d.templateId);
      const person = store.person(d.personId);
      const suggestion = renewalSuggestion(tpl?.validYears, t, person?.birthDate) ?? d.due;
      const next = await askDate('Erneuert', 'Neues Ablaufdatum („gültig bis“) eintragen:', suggestion, 'Speichern');
      if (!next) return;
      await store.upsert<Deadline>('deadlines', { ...d, due: next, history: log(`Erneuert, gültig bis ${formatDE(next)} (vorher ${formatDE(d.due)})`) });
      flash(`Gültig bis ${formatDE(next)}`);
      if (d.templateId === 'reisepass') alert('Neuer Reisepass: ESTA (USA), ETA (Großbritannien) und eTA (Kanada) gelten nur für den alten Pass und müssen neu beantragt werden.');
    } }, icon('sync'), ' Erneuert – neues Datum eintragen'));
  }
  if (d.kind === 'termin') {
    buttons.push(h('button', { class: 'primary', onclick: async () => {
      const doneOn = await askDate('Erledigt', 'Wann wurde es erledigt?', t, 'Weiter');
      if (!doneOn) return;
      const suggestion = nextRepeat(d, doneOn);
      if (suggestion) {
        const next = await askDate('Nächster Termin', `Wiederholung ${repeatText(d.repeatMonths)}. Nächster Termin:`, suggestion, 'Speichern');
        if (!next) return;
        await store.upsert<Deadline>('deadlines', { ...d, due: next, history: log(`Erledigt am ${formatDE(doneOn)}, nächster Termin ${formatDE(next)}`) });
        flash(`Nächster Termin ${formatDE(next)}`);
      } else {
        await store.upsert<Deadline>('deadlines', { ...d, closed: doneOn, closedReason: 'erledigt', history: log(`Erledigt am ${formatDE(doneOn)}`) });
        flash('Erledigt');
      }
    } }, icon('check'), ' Erledigt'));
  }
  if (d.kind === 'kuendigung') {
    const p = currentPeriod(d, t);
    buttons.push(h('button', { class: 'primary', onclick: async () => {
      const on = await askDate('Gekündigt', `Wann wurde gekündigt? Der Vertrag endet dann am ${formatDE(p.end)}.`, t, 'Speichern');
      if (!on) return;
      if (on > p.cancelBy && !confirm(`Die Kündigung ist nach dem ${formatDE(p.cancelBy)} beim Anbieter eingegangen und wirkt dann vermutlich erst zum nächsten Termin. Trotzdem als gekündigt zum ${formatDE(p.end)} speichern?`)) return;
      await store.upsert<Deadline>('deadlines', { ...d, due: p.end, closed: on, closedReason: 'gekuendigt', history: log(`Gekündigt am ${formatDE(on)} zum ${formatDE(p.end)}`) });
      flash(`Gekündigt zum ${formatDE(p.end)}`);
    } }, icon('mail'), ' Gekündigt'));
    if (p.renewed > 0 && p.end !== d.due) {
      buttons.push(h('p', { class: 'caption pad' }, `Der Vertrag hat sich seit dem eingetragenen Laufzeitende (${formatDE(d.due)}) ${p.renewed === 1 ? 'einmal' : `${p.renewed}-mal`} verlängert.`));
    }
  }
  buttons.push(h('button', { class: 'secondary', onclick: async () => {
    if (!confirm('Als „nicht mehr nötig“ ablegen? Die Frist bleibt unter „Abgeschlossene“ erhalten.')) return;
    await store.upsert<Deadline>('deadlines', { ...d, closed: t, closedReason: 'archiviert', history: log('Nicht mehr nötig') });
    flash('Abgelegt');
  } }, icon('archive'), ' Nicht mehr nötig'));
  return h('div', { class: 'stack' }, ...buttons);
}

// ---------- Vorlagen ----------

export function templatePicker(personId?: string): Page {
  return {
    id: 'templates', title: 'Neue Frist',
    render() {
      return h('div', { class: 'page stack' },
        h('p', { class: 'caption pad' }, 'Vorlage wählen – Vorlauf, Kündigungsfrist und Wiederholung sind schon passend eingestellt und lassen sich ändern.'),
        ...CATEGORIES.map((c) => {
          const list = TEMPLATES.filter((t) => t.category === c.id);
          if (!list.length) return null;
          return section(c.label, ...list.map((t) => navRow([icon(c.icon, 'icon accent'), h('div', { class: 'grow' }, h('div', { class: 'row-title' }, t.title), h('div', { class: 'caption clamp' }, kindLine(t)))],
            () => navigate(deadlineForm(fromTemplate(t, personId), 2)))));
        }));
    },
  };
}

function kindLine(t: Template): string {
  if (t.kind === 'ablauf') return t.validYears ? `läuft ab · meist ${t.validYears} Jahre gültig` : 'läuft ab';
  if (t.kind === 'termin') return `Termin · ${repeatText(t.repeatMonths)}`;
  return `Vertrag · ${noticeText(t.noticeValue, t.noticeUnit)} Kündigungsfrist · ${renewText(t.renewMonths)}`;
}

export function fromTemplate(t: Template, personId?: string): Partial<Deadline> {
  const free = t.id.startsWith('frei-');
  return {
    title: free ? '' : t.title, category: t.category, kind: t.kind, leadDays: t.leadDays, repeatMonths: t.repeatMonths,
    noticeValue: t.noticeValue, noticeUnit: t.noticeUnit, renewMonths: t.renewMonths, templateId: free ? undefined : t.id,
    personId: t.perPerson ? personId ?? store.persons[0]?.id : personId,
    due: t.suggestDue?.(today()),
  };
}

// ---------- Formular ----------

const LEAD_OPTIONS = [3, 7, 14, 21, 30, 45, 60, 90, 120, 180, 365];
const REPEAT_OPTIONS = [0, 1, 3, 6, 12, 24, 36, 60];
const RENEW_OPTIONS = [0, 1, 3, 6, 12, 24, 36];

export function deadlineForm(initial: Partial<Deadline>, pops = 1): Page {
  const d: Partial<Deadline> = { leadDays: 30, kind: 'termin', category: 'sonstiges', ...initial };
  const isNew = !initial.id;
  const tpl = template(d.templateId);
  let issued: ISODate | undefined;
  let error = '';
  return {
    id: 'deadline-form', title: isNew ? (d.title || 'Neue Frist') : 'Bearbeiten',
    render() {
      const t = today();
      const kindFields: HTMLElement[] = [];
      if (d.kind === 'ablauf') {
        if (d.templateId === 'fuehrerschein') {
          const birthYear = (() => { const b = store.person(d.personId)?.birthDate; return b ? parts(b).y : undefined; })();
          const calc = issued ? licenseDeadline(issued, birthYear) : null;
          kindFields.push(field('Ausgestellt am (Feld 4a im Führerschein)', dateInput(issued, (v) => {
            issued = v;
            const r = v ? licenseDeadline(v, birthYear) : null;
            if (r) d.due = r.due;
            refresh();
          }), calc ? calc.text : issued && !birthYear ? 'Für Papierführerscheine bitte bei der Person das Geburtsdatum eintragen.' : 'Die App rechnet daraus die Umtauschfrist aus.'));
        }
        kindFields.push(field('Gültig bis', dateInput(d.due, (v) => { d.due = v; refresh(); })));
      }
      if (d.kind === 'termin') {
        kindFields.push(field('Fällig am', dateInput(d.due, (v) => { d.due = v; refresh(); })),
          field('Wiederholung', selectInput(withCurrent(REPEAT_OPTIONS, d.repeatMonths ?? 0).map((m) => ({ value: String(m), label: repeatText(m) })), String(d.repeatMonths ?? 0), (v) => { d.repeatMonths = Number(v) || undefined; refresh(); })));
      }
      if (d.kind === 'kuendigung') {
        kindFields.push(field('Laufzeit endet am', dateInput(d.due, (v) => { d.due = v; refresh(); }), 'Ende der aktuellen (oder einer früheren) Vertragslaufzeit, z. B. aus der letzten Rechnung. Verlängerungen rechnet die App selbst weiter.'),
          h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Kündigungsfrist'),
            h('div', { class: 'input-pair' },
              numberInput(d.noticeValue, (v) => { d.noticeValue = v; }, { onchange: () => refresh() }),
              selectInput([{ value: 'tage', label: 'Tage' }, { value: 'wochen', label: 'Wochen' }, { value: 'monate', label: 'Monate' }], d.noticeUnit ?? 'monate', (v) => { d.noticeUnit = v as NoticeUnit; refresh(); }))),
          field('Ohne Kündigung', selectInput(withCurrent(RENEW_OPTIONS, d.renewMonths ?? 0).map((m) => ({ value: String(m), label: renewText(m) })), String(d.renewMonths ?? 0), (v) => { d.renewMonths = Number(v); refresh(); }),
            'Verträge, die seit dem 01.03.2022 geschlossen wurden, sind nach der Mindestlaufzeit monatlich kündbar (Frist 1 Monat).'));
      }
      let preview: HTMLElement | null = null;
      if (d.due && isValidISO(d.due) && d.kind) {
        const s = statusOf({ id: 'x', updatedAt: 0, title: '', category: '', kind: d.kind, due: d.due, leadDays: d.leadDays ?? 0, repeatMonths: d.repeatMonths, noticeValue: d.noticeValue, noticeUnit: d.noticeUnit, renewMonths: d.renewMonths }, t);
        preview = h('div', { class: 'banner info' }, icon('calendar', 'icon big'), h('div', null, h('div', { class: 'strong' }, s.text), s.detail ? h('p', { class: 'sub' }, s.detail) : null, h('p', { class: 'caption' }, `Erinnerung ab ${formatDE(s.remindFrom)}`)));
      }
      return h('div', { class: 'page stack' },
        tpl ? h('p', { class: 'caption pad' }, tpl.hint) : null,
        card(h('div', { class: 'form' },
          field('Bezeichnung', textInput(d.title, (v) => { d.title = v; }, { placeholder: 'z. B. Hausratversicherung', autocapitalize: 'sentences' })),
          store.persons.length ? field('Für', personSelect(d.personId, (v) => { d.personId = v; refresh(); })) : null,
          field('Bereich', selectInput(CATEGORIES.map((c) => ({ value: c.id, label: c.label })), d.category, (v) => { d.category = v; })),
          !tpl ? field('Art', selectInput([
            { value: 'ablauf', label: 'Läuft ab (z. B. Ausweis, Karte)' },
            { value: 'termin', label: 'Termin / Erledigung' },
            { value: 'kuendigung', label: 'Vertrag mit Kündigungsfrist' },
          ], d.kind, (v) => { d.kind = v as Kind; if (d.kind === 'kuendigung' && d.noticeValue === undefined) { d.noticeValue = 3; d.noticeUnit = 'monate'; d.renewMonths = 12; } refresh(); })) : null)),
        card(h('div', { class: 'form' }, ...kindFields,
          field('Erinnern', selectInput(withCurrent(LEAD_OPTIONS, d.leadDays ?? 30).map((n) => ({ value: String(n), label: leadText(n) })), String(d.leadDays ?? 30), (v) => { d.leadDays = Number(v); refresh(); }),
            d.kind === 'kuendigung' ? 'So viele Tage vor dem letzten Kündigungstag.' : 'So viele Tage vor dem Stichtag – genug Zeit für Termin, Antrag oder Vergleich.'))),
        preview,
        card(h('div', { class: 'form' },
          field('Nummer (optional)', textInput(d.reference, (v) => { d.reference = v; }, { placeholder: 'Ausweis-, Vertrags- oder Kundennummer' })),
          field('Notiz (optional)', textArea(d.note, (v) => { d.note = v; }, { placeholder: 'z. B. Kündigung per Einschreiben, Ansprechpartner …' })))),
        error ? h('p', { class: 'error' }, error) : null,
        h('button', { class: 'primary', onclick: save }, isNew ? 'Frist speichern' : 'Änderungen speichern'),
        !isNew ? h('button', { class: 'secondary danger', onclick: remove }, icon('trash'), ' Frist löschen') : null);
    },
  };
  async function save() {
    if (!d.title?.trim()) { error = 'Bitte eine Bezeichnung angeben.'; refresh(); return; }
    if (!d.due || !isValidISO(d.due)) { error = 'Bitte ein Datum angeben.'; refresh(); return; }
    if (d.kind === 'kuendigung' && (d.noticeValue ?? 0) < 0) { error = 'Bitte die Kündigungsfrist prüfen.'; refresh(); return; }
    const saved = await store.upsert<Deadline>('deadlines', {
      id: d.id, title: d.title.trim(), category: d.category ?? 'sonstiges', personId: d.personId, kind: d.kind ?? 'termin', due: d.due, leadDays: d.leadDays ?? 30,
      repeatMonths: d.kind === 'termin' ? d.repeatMonths || undefined : undefined,
      noticeValue: d.kind === 'kuendigung' ? d.noticeValue ?? 0 : undefined, noticeUnit: d.kind === 'kuendigung' ? d.noticeUnit ?? 'monate' : undefined,
      renewMonths: d.kind === 'kuendigung' ? d.renewMonths ?? 0 : undefined,
      closed: d.closed, closedReason: d.closedReason, history: isNew ? [{ date: today(), text: 'Angelegt' }] : d.history,
      templateId: d.templateId, tripId: d.tripId, reference: d.reference?.trim() || undefined, note: d.note?.trim() || undefined,
    });
    flash('Gespeichert');
    // Formular (und ggf. die Vorlagenauswahl) schließen
    for (let i = 0; i < pops; i++) back();
    if (isNew) {
      // Gleiche Frist auch für die andere Person anlegen?
      const t = template(saved.templateId);
      const other = t?.perPerson ? store.persons.find((p) => p.id !== saved.personId && !store.deadlines.some((x) => x.templateId === t.id && x.personId === p.id)) : undefined;
      if (t && other && confirm(`Auch für ${other.name} „${t.title}“ eintragen?`)) navigate(deadlineForm(fromTemplate(t, other.id)));
    }
  }
  async function remove() {
    if (!d.id || !confirmDelete(`„${d.title}“`)) return;
    await store.remove('deadlines', d.id);
    back(); back();
  }
}

const withCurrent = (list: number[], v: number) => (list.includes(v) ? list : [...list, v].sort((a, b) => a - b));
const leadText = (n: number) => (n === 365 ? '1 Jahr vorher' : n % 30 === 0 && n >= 60 ? `${n / 30} Monate vorher` : n === 7 ? '1 Woche vorher' : n === 14 ? '2 Wochen vorher' : n === 21 ? '3 Wochen vorher' : `${n} Tage vorher`);

// ---------- Schnellstart ----------

interface QuickRow { key: string; templateId: string; personId?: string; label: string; due?: ISODate; on: boolean; issued?: boolean }

export function quickStartPage(): Page {
  const rows: QuickRow[] = [];
  for (const p of store.persons) {
    for (const id of ['personalausweis', 'reisepass', 'fuehrerschein']) {
      if (store.deadlines.some((d) => d.templateId === id && d.personId === p.id)) continue;
      rows.push({ key: `${id}:${p.id}`, templateId: id, personId: p.id, label: `${template(id)!.title} ${p.name}`, on: false, issued: id === 'fuehrerschein' });
    }
  }
  for (const id of ['hu', 'kfz-versicherung', 'steuererklaerung', 'freistellungsauftrag', 'heizung']) {
    if (store.deadlines.some((d) => d.templateId === id)) continue;
    const t = template(id)!;
    rows.push({ key: id, templateId: id, label: t.title, due: t.suggestDue?.(today()), on: false });
  }
  let error = '';
  return {
    id: 'quickstart', title: 'Schnellstart',
    render() {
      const groups = new Map<string, QuickRow[]>();
      for (const r of rows) {
        const k = r.personId ? store.person(r.personId)!.name : 'Gemeinsam';
        groups.set(k, [...(groups.get(k) ?? []), r]);
      }
      return h('div', { class: 'page stack' },
        h('p', { class: 'caption pad' }, 'Die wichtigsten Fristen auf einmal eintragen. Nur angehakte Zeilen werden übernommen; alles lässt sich später ändern. Weitere Vorlagen (Versicherungen, Verträge, Haus …) gibt es unter „Fristen → +“.'),
        ...[...groups].map(([name, list]) => section(name, ...list.map((r) => {
          const t = template(r.templateId)!;
          const hint = r.issued ? 'Ausstellungsdatum (Feld 4a)' : t.kind === 'ablauf' ? 'gültig bis' : t.kind === 'kuendigung' ? 'Vertragsende' : 'fällig am';
          return h('div', { class: 'quick-row' },
            h('input', { type: 'checkbox', class: 'toggle', checked: r.on, onchange: (e: Event) => { r.on = (e.target as HTMLInputElement).checked; } }),
            h('div', { class: 'grow' }, h('div', { class: 'row-title' }, t.title), h('div', { class: 'caption' }, hint)),
            dateInput(r.due, (v) => { r.due = v; r.on = !!v; refresh(); }));
        }))),
        rows.length ? null : h('p', { class: 'caption pad' }, 'Alles aus dem Schnellstart ist schon eingetragen.'),
        error ? h('p', { class: 'error' }, error) : null,
        h('button', { class: 'primary', onclick: save }, 'Übernehmen'));
    },
  };
  async function save() {
    const chosen = rows.filter((r) => r.on && r.due);
    if (!chosen.length) { error = 'Bitte mindestens eine Zeile mit Datum anhaken.'; refresh(); return; }
    const recs: Omit<Deadline, 'id' | 'updatedAt'>[] = [];
    for (const r of chosen) {
      const t = template(r.templateId)!;
      let due = r.due!;
      if (r.issued) {
        const b = store.person(r.personId)?.birthDate;
        const calc = licenseDeadline(due, b ? parts(b).y : undefined);
        if (!calc) { error = `${r.label}: Für Papierführerscheine bitte bei der Person das Geburtsdatum eintragen.`; refresh(); return; }
        due = calc.due;
      }
      const base = fromTemplate(t, r.personId);
      recs.push({ ...base, title: t.title, category: t.category, kind: t.kind, leadDays: t.leadDays, due, personId: r.personId, history: [{ date: today(), text: 'Angelegt' }] } as Omit<Deadline, 'id' | 'updatedAt'>);
    }
    await store.upsertMany<Deadline>('deadlines', recs);
    flash(`${recs.length} ${recs.length === 1 ? 'Frist' : 'Fristen'} angelegt`);
    back();
  }
}
