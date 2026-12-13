// Reiter „Fristen“: alle Fristen nach Bereich, filterbar nach Person.
import { CATEGORIES } from '../../core/catalog';
import { h, icon } from '../dom';
import { store } from '../store';
import { Page, empty, navigate, section, toolButton } from '../ui';
import { deadlineRow, quickStartPage, templatePicker } from './deadlines';

export const listPage = (): Page => ({
  id: 'list', title: 'Alle Fristen', large: true,
  toolbar: () => [toolButton('plus', 'Neue Frist', () => navigate(templatePicker(filterPerson())))],
  render() {
    const persons = store.persons;
    const filter = store.prefs.filter ?? 'alle';
    const showClosed = !!store.prefs.showClosed;
    let rated = store.rated();
    if (filter === 'gemeinsam') rated = rated.filter((r) => !r.d.personId);
    else if (filter !== 'alle') rated = rated.filter((r) => r.d.personId === filter);
    const open = rated.filter((r) => r.s.level !== 'closed');
    const closed = rated.filter((r) => r.s.level === 'closed');
    const seg = h('div', { class: 'segmented' }, ...[{ id: 'alle', label: 'Alle' }, ...persons.map((p) => ({ id: p.id, label: p.name })), { id: 'gemeinsam', label: 'Gemeinsam' }]
      .map((o) => h('button', { class: o.id === filter ? 'active' : '', onclick: () => store.setPref('filter', o.id) }, o.label)));
    const groups = CATEGORIES.map((c) => ({ c, list: open.filter((r) => r.d.category === c.id) })).filter((g) => g.list.length);
    const known = new Set(CATEGORIES.map((c) => c.id));
    const other = open.filter((r) => !known.has(r.d.category));
    return h('div', { class: 'page stack' },
      persons.length > 1 ? seg : null,
      !store.deadlines.length ? empty('Noch keine Fristen erfasst.', h('button', { class: 'primary', onclick: () => navigate(quickStartPage()) }, icon('plus'), ' Schnellstart'))
        : !open.length ? empty('Keine offenen Fristen in dieser Auswahl.') : null,
      ...groups.map((g) => section(g.c.label, ...g.list.map((r) => deadlineRow(r, filter === 'alle')))),
      other.length ? section('Weitere', ...other.map((r) => deadlineRow(r, filter === 'alle'))) : null,
      closed.length ? h('button', { class: 'text-button', onclick: () => store.setPref('showClosed', !showClosed) }, showClosed ? 'Abgeschlossene ausblenden' : `Abgeschlossene zeigen (${closed.length})`) : null,
      showClosed && closed.length ? section('Abgeschlossen', ...closed.map((r) => deadlineRow(r, filter === 'alle'))) : null);
  },
});

function filterPerson(): string | undefined {
  const f = store.prefs.filter;
  return f && f !== 'alle' && f !== 'gemeinsam' ? f : undefined;
}
