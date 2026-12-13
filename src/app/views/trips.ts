// Reiter „Reisen“: Reisen erfassen und prüfen, ob Ausweis, Reisepass und Einreisegenehmigungen reichen.
import { PERMITS, template } from '../../core/catalog';
import { addDays, formatDE, isValidISO, relative } from '../../core/dates';
import type { Deadline, Region, Trip } from '../../core/model';
import { checkTrip, pastTrips, tripLevel, upcomingTrips } from '../../core/trips';
import { h, icon } from '../dom';
import { store } from '../store';
import {
  Page, back, badge, card, confirmDelete, dateInput, empty, field, flash, navRow, navigate, refresh, section, selectInput, textArea, textInput, today, toolButton,
} from '../ui';
import { deadlineForm, deadlinePage, fromTemplate } from './deadlines';

export const tripsPage = (): Page => ({
  id: 'trips', title: 'Reisen', large: true,
  toolbar: () => [toolButton('plus', 'Neue Reise', () => navigate(tripForm({})))],
  render() {
    const t = today();
    const upcoming = upcomingTrips(store.trips, t);
    const past = pastTrips(store.trips, t);
    return h('div', { class: 'page stack' },
      !upcoming.length ? empty('Keine geplanten Reisen. Tragt eine Reise ein – die App prüft dann, ob Ausweis, Reisepass und z. B. ESTA lange genug gültig sind.',
        h('button', { class: 'primary', onclick: () => navigate(tripForm({})) }, icon('plus'), ' Reise eintragen')) : null,
      upcoming.length ? section('Geplant', ...upcoming.map((trip) => tripRow(trip))) : null,
      past.length ? h('details', { class: 'disclosure-group' }, h('summary', null, `Vergangene Reisen (${past.length})`), h('div', { class: 'group-body' }, ...past.map((trip) => tripRow(trip)))) : null);
  },
});

function tripRow(trip: Trip): HTMLElement {
  const t = today();
  const lvl = tripLevel(checkTrip(trip, store.persons, store.deadlines));
  const past = trip.end < t;
  return navRow([icon('ship', 'icon accent'), h('div', { class: 'grow' }, h('div', { class: 'row-title' }, trip.title),
    h('div', { class: 'caption' }, `${formatDE(trip.start)} – ${formatDE(trip.end)}${past ? '' : ` · ${relative(trip.start, t)}`}`)),
    past ? null : lvl === 'ok' ? badge('ok', 'Dokumente ok') : badge(lvl)], () => navigate(tripPage(trip.id)));
}

export function tripPage(id: string): Page {
  return {
    id: 'trip:' + id,
    get title() { return store.trip(id)?.title ?? 'Reise'; },
    toolbar: () => [toolButton('edit', 'Bearbeiten', () => { const trip = store.trip(id); if (trip) navigate(tripForm(trip)); })],
    render() {
      const trip = store.trip(id);
      if (!trip) return h('div', { class: 'page' }, h('p', { class: 'caption' }, 'Diese Reise gibt es nicht mehr.'));
      const t = today();
      const checks = checkTrip(trip, store.persons, store.deadlines);
      const lvl = tripLevel(checks);
      const related = store.deadlines.filter((d) => d.tripId === trip.id);
      return h('div', { class: 'page stack' },
        card(h('div', { class: 'headline' }, `${formatDE(trip.start)} – ${formatDE(trip.end)}`),
          h('p', { class: 'sub' }, `${trip.region === 'eu' ? 'Nur EU/Schengen' : 'Auch außerhalb der EU'} · ${relative(trip.start, t)}`),
          trip.note ? h('p', { class: 'sub prose-text' }, trip.note) : null),
        !checks.length ? h('p', { class: 'caption pad' }, 'Für diese Reise ist keine Person ausgewählt.') :
          h('div', { class: `banner ${lvl === 'ok' ? 'ok' : lvl === 'bad' ? 'bad' : 'warn'}` }, icon(lvl === 'ok' ? 'checkCircle' : 'alert', 'icon big'),
            h('div', null, h('div', { class: 'strong' }, lvl === 'ok' ? 'Alle Dokumente sind lange genug gültig' : lvl === 'bad' ? 'Mindestens ein Dokument ist zu kurz gültig' : 'Es fehlen Angaben'),
              h('p', { class: 'sub' }, lvl === 'bad' ? 'Rechtzeitig erneuern – ein Reisepass braucht meist 4–6 Wochen.' : lvl === 'missing' ? 'Tragt die Dokumente ein, damit die App sie prüfen kann.' : 'Geprüft nach den Angaben in der App.'))),
        ...checks.map((c) => section(c.person.name, ...c.items.map((it) => {
          const content = [icon(it.level === 'ok' ? 'checkCircle' : 'alert', `icon ${it.level === 'ok' ? 'green' : it.level === 'bad' ? 'red' : 'orange'}`),
            h('div', { class: 'grow' }, h('div', { class: 'row-title' }, it.label), h('div', { class: 'caption' }, it.text))];
          if (it.deadlineId) return navRow(content, () => navigate(deadlinePage(it.deadlineId!)));
          const tpl = template(it.templateId);
          return navRow([...content, h('span', { class: 'caption accent' }, 'Eintragen')], () => tpl && navigate(deadlineForm(fromTemplate(tpl, c.person.id))));
        }))),
        section('Reisefristen',
          ...related.map((d) => navRow([icon('calendar', 'icon accent'), h('div', { class: 'grow' }, h('div', { class: 'row-title' }, d.title), h('div', { class: 'caption' }, `${formatDE(d.due)}`))], () => navigate(deadlinePage(d.id)))),
          h('button', { class: 'row link', onclick: () => addTripDeadline(trip, 'reise-anzahlung', 45) }, icon('plus', 'icon accent'), ' Restzahlung'),
          h('button', { class: 'row link', onclick: () => addTripDeadline(trip, 'reise-storno', 60) }, icon('plus', 'icon accent'), ' Kostenlos stornieren bis')),
        card(h('div', { class: 'card-title' }, icon('info', 'icon tiny'), ' Gut zu wissen'),
          h('ul', { class: 'small' },
            h('li', null, 'Maßgeblich sind die Einreisebestimmungen jedes angelaufenen Landes und die Vorgaben der Reederei bzw. des Veranstalters – manche verlangen einen Reisepass, auch wenn ein Ausweis genügen würde.'),
            h('li', null, 'Aktuelle Einreisebestimmungen: Auswärtiges Amt, „Reise- und Sicherheitshinweise“ des jeweiligen Landes.'),
            h('li', null, 'ESTA, ETA und eTA sind an den Reisepass gebunden: Nach einem neuen Pass neu beantragen.'),
            h('li', null, 'Fotos von Pass und Ausweis getrennt vom Original aufbewahren (z. B. in der Dateien-App).'))));
    },
  };
}

function addTripDeadline(trip: Trip, templateId: string, daysBefore: number) {
  const t = template(templateId)!;
  navigate(deadlineForm({ ...fromTemplate(t), title: `${t.title}: ${trip.title}`, due: addDays(trip.start, -daysBefore), tripId: trip.id } as Partial<Deadline>));
}

// ---------- Formular ----------

export function tripForm(initial: Partial<Trip>): Page {
  const d: Partial<Trip> = { region: 'eu', minMonths: 6, permits: [], personIds: store.persons.map((p) => p.id), ...initial };
  d.permits = [...(d.permits ?? [])];
  d.personIds = [...(d.personIds ?? [])];
  const isNew = !initial.id;
  let error = '';
  return {
    id: 'trip-form', title: isNew ? 'Neue Reise' : 'Reise bearbeiten',
    render() {
      return h('div', { class: 'page stack' },
        card(h('div', { class: 'form' },
          field('Reise', textInput(d.title, (v) => { d.title = v; }, { placeholder: 'z. B. Kreuzfahrt Karibik', autocapitalize: 'sentences' })),
          field('Beginn', dateInput(d.start, (v) => { d.start = v; if (v && (!d.end || d.end < v)) d.end = v; refresh(); })),
          field('Ende (Rückkehr)', dateInput(d.end, (v) => { d.end = v; })))),
        section('Wer reist mit?', ...store.persons.map((p) => h('label', { class: 'row toggle-row' }, h('span', { class: 'grow' }, p.name),
          h('input', { type: 'checkbox', class: 'toggle', checked: d.personIds!.includes(p.id), onchange: (e: Event) => {
            d.personIds = (e.target as HTMLInputElement).checked ? [...d.personIds!, p.id] : d.personIds!.filter((x) => x !== p.id);
          } })))),
        card(h('div', { class: 'form' },
          field('Wohin?', selectInput([{ value: 'eu', label: 'Nur EU / Schengen' }, { value: 'welt', label: 'Auch außerhalb der EU' }], d.region, (v) => { d.region = v as Region; refresh(); }),
            d.region === 'eu' ? 'Personalausweis oder Reisepass, gültig bis zum Reiseende.' : 'Reisepass nötig. Viele Länder und Reedereien verlangen eine Restgültigkeit über das Reiseende hinaus.'),
          d.region === 'welt' ? field('Reisepass gültig mindestens', selectInput([0, 3, 6].map((m) => ({ value: String(m), label: m ? `${m} Monate nach Rückkehr` : 'bis zur Rückkehr' })), String(d.minMonths ?? 6), (v) => { d.minMonths = Number(v); })) : null)),
        d.region === 'welt' ? section('Einreisegenehmigung nötig?', ...PERMITS.map((p) => h('label', { class: 'row toggle-row' },
          h('div', { class: 'grow' }, h('div', { class: 'row-title' }, p.label), h('div', { class: 'caption' }, p.detail)),
          h('input', { type: 'checkbox', class: 'toggle', checked: d.permits!.includes(p.id), onchange: (e: Event) => {
            d.permits = (e.target as HTMLInputElement).checked ? [...d.permits!, p.id] : d.permits!.filter((x) => x !== p.id);
          } })))) : null,
        card(field('Notiz (optional)', textArea(d.note, (v) => { d.note = v; }, { placeholder: 'z. B. Häfen, Schiff, Buchungsnummer' }))),
        error ? h('p', { class: 'error' }, error) : null,
        h('button', { class: 'primary', onclick: save }, isNew ? 'Reise speichern' : 'Änderungen speichern'),
        !isNew ? h('button', { class: 'secondary danger', onclick: remove }, icon('trash'), ' Reise löschen') : null);
    },
  };
  async function save() {
    if (!d.title?.trim()) { error = 'Bitte einen Namen für die Reise angeben.'; refresh(); return; }
    if (!d.start || !isValidISO(d.start) || !d.end || !isValidISO(d.end)) { error = 'Bitte Beginn und Ende angeben.'; refresh(); return; }
    if (d.end < d.start) { error = 'Das Ende liegt vor dem Beginn.'; refresh(); return; }
    const saved = await store.upsert<Trip>('trips', { id: d.id, title: d.title.trim(), start: d.start, end: d.end, personIds: d.personIds ?? [], region: d.region ?? 'eu',
      minMonths: d.region === 'welt' ? d.minMonths ?? 6 : 0, permits: d.region === 'welt' ? d.permits ?? [] : [], note: d.note?.trim() || undefined });
    flash('Gespeichert');
    back();
    if (isNew) navigate(tripPage(saved.id));
  }
  async function remove() {
    if (!d.id || !confirmDelete(`Die Reise „${d.title}“`)) return;
    await store.remove('trips', d.id);
    back(); back();
  }
}
