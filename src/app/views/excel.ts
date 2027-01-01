// „Aus Excel-Datei übernehmen“: .xlsx (z. B. „Fristen.xlsx“ aus Google Drive) lesen, Änderungen anzeigen, erst nach Bestätigung speichern.
import { COLLECTIONS, Collection } from '../../core/model';
import { formatDE, todayISO } from '../../core/dates';
import { exportXlsx } from '../../core/xlsxexport';
import { CollectionStats, ImportPlan, hasChanges, overwrittenSince, planImport, readTables } from '../../core/xlsximport';
import { XLSX_MIME } from '../../shared/xlsxwrite';
import { HANDOFF_LABEL } from '../../shared/handoff';
import { h, icon } from '../dom';
import { message, store } from '../store';
import { Page, back, card, flash, pickFile, refresh, section, shareFile } from '../ui';
import { device } from '../../shared/device';

const LABEL: Record<Collection, string> = { persons: 'Personen', deadlines: 'Fristen', trips: 'Reisen' };

function statLine(s: CollectionStats): string {
  const parts = [s.added ? `${s.added} neu` : '', s.updated ? `${s.updated} geändert` : '', s.removed ? `${s.removed} entfernt` : '',
    s.unchanged ? `${s.unchanged} unverändert` : ''].filter(Boolean);
  return parts.length ? parts.join(' · ') : '–';
}

export function excelPage(): Page {
  let plan: ImportPlan | null = null;
  let fileName = '';
  let busy = false, error = '', done = '';
  let showAllWarnings = false;
  let overwritten: string[] = [];

  // Als Excel sichern: Die Datei entsteht sofort (ohne „await“), damit Safari das Teilen-Menü im Tipp öffnet.
  const exportNow = () => {
    if (busy || !store.data) return;
    error = ''; done = '';
    try {
      const file = new File([exportXlsx(store.data, todayISO()) as BlobPart], 'Fristen.xlsx', { type: XLSX_MIME });
      void shareFile(file, 'Fristen').then(async (r) => {
        if (r === 'cancelled') return;
        await store.setPref('lastExcelSync', Date.now());
        done = 'Excel-Datei erstellt. In Google Drive die alte Datei durch diese ersetzen.';
        refresh();
      }, (e) => { error = message(e); refresh(); });
    } catch (e) { error = message(e); refresh(); }
  };

  // Die Dateiauswahl öffnet sofort im Tipp (Safari erlaubt sie nur dort), ohne Typ-Filter: Dateien aus Google Drive
  // haben je nach Weg keinen passenden Typ und wären sonst ausgegraut.
  const choose = () => {
    if (busy) return;
    error = ''; done = '';
    void pickFile('').then(async (file) => {
      if (!file) return;
      busy = true; plan = null; refresh();
      try {
        fileName = file.name;
        const tables = await readTables(new Uint8Array(await file.arrayBuffer()));
        plan = planImport(tables, store.data!);
        overwritten = overwrittenSince(plan, store.data!, store.prefs.lastExcelSync ?? 0);
      } catch (e) { error = message(e); }
      busy = false; refresh();
    });
  };

  const apply = async () => {
    if (!plan || busy) return;
    busy = true; refresh();
    try {
      await store.applyImport(plan);
      // Eine Weitergabe aus einer anderen App ist kein Abgleich mit der eigenen Excel-Datei
      if (!plan.source) await store.setPref('lastExcelSync', Date.now());
      const n = COLLECTIONS.reduce((a, c) => a + plan!.stats[c].added + plan!.stats[c].updated, 0);
      done = `Übernommen. ${n} ${n === 1 ? 'Eintrag' : 'Einträge'} neu oder aktualisiert.`;
      flash('Excel-Datei übernommen');
      plan = null;
    } catch (e) { error = message(e); }
    busy = false; refresh();
  };

  return {
    id: 'excel', title: 'Excel-Datei',
    render() {
      const p = plan;
      const synced = store.prefs.lastExcelSync;
      return h('div', { class: 'page stack' },
        card(h('div', { class: 'card-title' }, 'Als Excel-Datei sichern'),
          h('p', { class: 'small' }, 'Alle Personen, Fristen und Reisen – auch die in der App angelegten, erledigten oder geänderten – als „Fristen.xlsx“ im selben Aufbau wie beim Übernehmen. Im Teilen-Menü „In Dateien sichern“ → Google Drive wählen und die alte Datei ersetzen. So bleibt die Excel-Datei auf dem neuesten Stand.'),
          h('p', { class: 'caption' }, synced ? `Zuletzt abgeglichen am ${formatDE(todayISO(new Date(synced)))}.` : 'Noch nie mit einer Excel-Datei abgeglichen.')),
        h('button', { class: 'secondary', disabled: busy || !store.persons.length, onclick: exportNow }, icon('share'), ' Als Excel-Datei sichern'),
        card(h('div', { class: 'card-title' }, 'Daten aus einer Excel-Datei übernehmen'),
          h('p', { class: 'small' }, 'Die Datei (z. B. „Fristen.xlsx“ in Google Drive) mit den Blättern „Personen“, „Fristen“ und „Reisen“ auswählen: Dateiauswahl → Durchsuchen → Drive. Die App zeigt zuerst, was sich ändert – gespeichert wird erst nach „Übernehmen“.'),
          h('p', { class: 'caption' }, `Die Datei wird nur auf ${device.diesem} gelesen. Bereits übernommene Zeilen werden erkannt und nicht doppelt angelegt. Bei einer aus der App gesicherten Datei gilt die Datei: In Excel gelöschte Zeilen werden auch in der App entfernt.`)),
        h('button', { class: p ? 'secondary' : 'primary', disabled: busy, onclick: choose }, icon('download'), busy && !p ? ' Datei wird gelesen …' : ' Excel-Datei auswählen'),
        error ? h('p', { class: 'error' }, error) : null,
        done ? h('p', { class: 'note' }, icon('checkCircle', 'icon green'), ' ', done) : null,
        p?.source ? h('div', { class: 'banner info' }, icon('info', 'icon big'),
          h('div', { class: 'grow' }, h('div', { class: 'strong' }, `Weitergabe aus der ${HANDOFF_LABEL[p.source]}`),
            h('p', { class: 'sub' }, `Nur Fristen aus der ${HANDOFF_LABEL[p.source]} werden angelegt, aktualisiert oder entfernt. Alle anderen Fristen bleiben unverändert; was hier schon erledigt oder gekündigt ist, bleibt es.`))) : null,
        p ? section(`Vorschau: ${fileName}`,
          ...COLLECTIONS
            .filter((c) => c === 'persons' || p.sheets.includes(c))
            .map((c) => h('div', { class: 'row' }, h('span', { class: 'row-label' }, LABEL[c]), h('span', { class: 'row-value small' }, statLine(p.stats[c])))),
          p.personNames.length ? h('div', { class: 'row caption' }, `Personen in der Datei: ${p.personNames.join(', ')}`) : null) : null,
        p && p.warnings.length ? section(`Hinweise (${p.warnings.length})`,
          ...(showAllWarnings ? p.warnings : p.warnings.slice(0, 5)).map((w) => h('div', { class: 'row small' }, icon('alert', 'icon orange'), h('span', { class: 'grow' }, w))),
          p.warnings.length > 5 && !showAllWarnings ? h('button', { class: 'row link', onclick: () => { showAllWarnings = true; refresh(); } }, `Alle ${p.warnings.length} Hinweise zeigen`) : null) : null,
        p && Object.values(p.stats).some((s) => s.removed) ? h('p', { class: 'caption pad' }, p.source
          ? `„Entfernt“: Diese Fristen kamen früher aus der ${HANDOFF_LABEL[p.source]} und gibt es dort nicht mehr.`
          : '„Entfernt“: Diese Einträge stammen aus einer früher übernommenen Excel-Datei und fehlen in der neuen Datei.') : null,
        p && overwritten.length ? h('div', { class: 'banner warn' }, icon('alert', 'icon big'),
          h('div', { class: 'grow' }, h('div', { class: 'strong' }, `${overwritten.length} Änderung${overwritten.length === 1 ? '' : 'en'} aus der App ${overwritten.length === 1 ? 'ginge' : 'gingen'} verloren`),
            h('p', { class: 'sub' }, 'Diese Einträge wurden seit dem letzten Abgleich in der App bearbeitet und würden durch die Datei überschrieben oder entfernt:'),
            h('ul', { class: 'sub' }, ...overwritten.slice(0, 8).map((w) => h('li', null, w)), overwritten.length > 8 ? h('li', null, `… und ${overwritten.length - 8} weitere`) : null),
            h('p', { class: 'sub' }, 'Wenn die App den neueren Stand hat: abbrechen und zuerst „Als Excel-Datei sichern“.'))) : null,
        p ? (hasChanges(p)
          ? h('button', { class: overwritten.length ? 'secondary danger' : 'primary', disabled: busy, onclick: apply }, busy ? 'Wird übernommen …' : overwritten.length ? 'Trotzdem übernehmen' : 'Übernehmen')
          : h('p', { class: 'note' }, 'Alles ist bereits auf dem Stand der Datei.')) : null,
        p ? h('button', { class: 'secondary', onclick: () => { plan = null; refresh(); } }, 'Abbrechen') : null,
        done && store.persons.length ? h('button', { class: 'secondary', onclick: back }, 'Fertig') : null,
        h('p', { class: 'caption pad' }, 'Für das zweite iPhone: Die Datei am besten nur auf einem iPhone übernehmen und dann wie gewohnt per AirDrop-Austausch (Daten → Austausch) weitergeben.'));
    },
  };
}
