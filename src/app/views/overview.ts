// Reiter „Übersicht“: was jetzt zu tun ist, was demnächst ansteht, nächste Reise.
import { addDays, formatDE, relative } from '../../core/dates';
import { checkTrip, tripLevel, upcomingTrips } from '../../core/trips';
import { h, icon } from '../dom';
import { store } from '../store';
import { Page, badge, card, navRow, navigate, section, switchTab, today, toolButton } from '../ui';
import { calendarPage, exchangePage, personsSetupPage } from './data';
import { excelPage } from './excel';
import { deadlineRow, quickStartPage, templatePicker } from './deadlines';
import { tripPage } from './trips';
import { device } from '../../shared/device';

export const overviewPage = (): Page => ({
  id: 'overview', title: 'Fristen', large: true,
  toolbar: () => (store.persons.length ? [toolButton('plus', 'Neue Frist', () => navigate(templatePicker()))] : []),
  render() {
    if (!store.persons.length) return welcome();
    const t = today();
    const rated = store.rated();
    const now = rated.filter((r) => r.s.level === 'overdue' || r.s.level === 'due');
    const horizon = addDays(t, 90);
    const next = rated.filter((r) => (r.s.level === 'soon' || r.s.level === 'ok') && r.s.actionDate <= horizon);
    const overdue = rated.filter((r) => r.s.level === 'overdue').length;
    const trip = upcomingTrips(store.trips, t)[0];
    const children: (HTMLElement | null)[] = [backupBanner()];

    children.push(h('div', { class: 'tiles three' },
      tile('Überfällig', overdue, overdue ? 'sofort kümmern' : 'nichts verpasst', overdue ? 'bad' : 'ok'),
      tile('Jetzt erledigen', now.length - overdue, 'Erinnerung läuft', now.length - overdue ? 'warn' : 'ok'),
      tile('Nächste 90 Tage', next.length, 'kommen bald', 'ok')));

    if (!store.deadlines.length) {
      children.push(card(h('div', { class: 'card-title' }, 'Los geht’s'),
        h('p', { class: 'sub' }, 'Tragt zuerst die wichtigsten Fristen ein: Ausweise, Reisepässe, Führerschein, TÜV, Kfz-Versicherung und Steuererklärung.'),
        h('button', { class: 'primary', onclick: () => navigate(quickStartPage()) }, icon('plus'), ' Schnellstart'),
        h('button', { class: 'secondary', onclick: () => navigate(exchangePage()) }, icon('sync'), ' Vom anderen iPhone übernehmen')));
    }

    if (now.length) children.push(section('Jetzt erledigen', ...now.map((r) => deadlineRow(r))));
    else if (store.deadlines.length) children.push(h('div', { class: 'banner ok' }, icon('checkCircle', 'icon big'), h('div', null, h('div', { class: 'strong' }, 'Gerade ist nichts zu erledigen'), h('p', { class: 'sub' }, 'Die App meldet sich rechtzeitig vor jeder Frist.'))));

    if (trip) {
      const checks = checkTrip(trip, store.persons, store.deadlines);
      const lvl = tripLevel(checks);
      children.push(section('Nächste Reise', navRow([icon('ship', 'icon accent'),
        h('div', { class: 'grow' }, h('div', { class: 'row-title' }, trip.title), h('div', { class: 'caption' }, `${formatDE(trip.start)} – ${formatDE(trip.end)} · ${relative(trip.start, t)}`)),
        lvl === 'ok' ? badge('ok', 'Dokumente ok') : badge(lvl)], () => navigate(tripPage(trip.id)))));
    }

    if (next.length) children.push(section('Demnächst', ...next.slice(0, 10).map((r) => deadlineRow(r)),
      next.length > 10 ? h('button', { class: 'row link', onclick: () => switchTab('list') }, `Alle ${next.length} anzeigen`) : null));

    if (store.deadlines.length) {
      const changed = Math.max(0, ...store.deadlines.map((d) => d.updatedAt));
      if (!store.prefs.lastIcs || store.prefs.lastIcs < changed) {
        children.push(h('button', { class: 'banner info link-banner', onclick: () => navigate(calendarPage()) }, icon('bell', 'icon big'),
          h('div', { class: 'grow' }, h('div', { class: 'strong' }, store.prefs.lastIcs ? 'Kalender aktualisieren' : 'Erinnerungen aufs iPhone holen'),
            h('p', { class: 'sub' }, store.prefs.lastIcs ? 'Seit dem letzten Kalender-Export hat sich etwas geändert.' : 'Fristen als Termine mit Erinnerung in den iPhone-Kalender übernehmen – dann meldet sich das iPhone auch, wenn die App zu ist.')),
          icon('back', 'icon chevron')));
      }
    }
    children.push(h('button', { class: 'secondary', onclick: () => navigate(templatePicker()) }, icon('plus'), ' Frist hinzufügen'));
    return h('div', { class: 'page stack' }, ...children);
  },
});

function tile(label: string, value: number, detail: string, level: 'ok' | 'warn' | 'bad'): HTMLElement {
  return h('button', { class: 'tile', onclick: () => switchTab('list') },
    h('div', { class: 'tile-label' }, label),
    h('div', { class: `tile-value ${level === 'bad' ? 'bad-text' : level === 'warn' ? 'warn-text' : ''}` }, String(value)),
    h('div', { class: 'tile-detail' }, detail));
}

function welcome(): HTMLElement {
  return h('div', { class: 'page stack' },
    card(h('div', { class: 'lock-hero' }, icon('bell', 'icon hero')),
      h('h2', { class: 'center' }, 'Willkommen'),
      h('p', { class: 'sub center' }, 'Hier behaltet ihr alles im Blick, was rechtzeitig erledigt werden muss: Ausweise und Reisepässe, Kündigungsfristen, TÜV, Steuer, Wartungen – und ob die Dokumente für die nächste Reise reichen.')),
    h('button', { class: 'primary', onclick: () => navigate(personsSetupPage()) }, icon('people'), ' Personen anlegen'),
    h('button', { class: 'secondary', onclick: () => navigate(excelPage()) }, icon('download'), ' Aus Excel-Datei übernehmen'),
    h('button', { class: 'secondary', onclick: () => navigate(exchangePage()) }, icon('sync'), ' Daten vom anderen iPhone übernehmen'),
    h('p', { class: 'caption pad' }, 'Sind auf dem anderen iPhone schon Fristen erfasst: dort unter „Daten → Austausch“ die Datei per AirDrop senden und hier übernehmen.'));
}

/** Erinnerung an die Sicherung: Ohne Sicherung wären die Daten beim Löschen der App oder Verlust des iPhones weg. */
function backupBanner(): HTMLElement | null {
  if (!store.backupDue()) return null;
  const days = store.daysSinceBackup();
  return h('button', { class: 'banner warn backup-banner', onclick: () => navigate(exchangePage()) }, icon('archive', 'icon big'),
    h('div', { class: 'grow' }, h('div', { class: 'strong' }, days === null ? 'Noch keine Sicherung' : `Letzte Sicherung vor ${days} Tagen`),
      h('p', { class: 'sub' }, `Die Daten liegen nur auf ${device.diesem}. Jetzt eine verschlüsselte Sicherung per AirDrop ans andere iPhone senden oder in „Dateien“ sichern.`)),
    icon('back', 'icon chevron'));
}
