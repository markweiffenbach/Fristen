// „Aus Excel-Datei übernehmen“: .xlsx (z. B. „Fristen.xlsx“ aus Google Drive) lesen, Änderungen anzeigen, erst nach Bestätigung speichern.
import { COLLECTIONS, Collection } from '../../core/model';
import { CollectionStats, ImportPlan, hasChanges, planImport, readTables } from '../../core/xlsximport';
import { h, icon } from '../dom';
import { message, store } from '../store';
import { Page, back, card, flash, pickFile, refresh, section } from '../ui';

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
      } catch (e) { error = message(e); }
      busy = false; refresh();
    });
  };

  const apply = async () => {
    if (!plan || busy) return;
    busy = true; refresh();
    try {
      await store.applyImport(plan);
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
      return h('div', { class: 'page stack' },
        card(h('div', { class: 'card-title' }, 'Daten aus einer Excel-Datei übernehmen'),
          h('p', { class: 'small' }, 'Die Datei (z. B. „Fristen.xlsx“ in Google Drive) mit den Blättern „Personen“, „Fristen“ und „Reisen“ auswählen: Dateiauswahl → Durchsuchen → Drive. Die App zeigt zuerst, was sich ändert – gespeichert wird erst nach „Übernehmen“.'),
          h('p', { class: 'caption' }, 'Die Datei wird nur auf diesem iPhone gelesen. Bereits übernommene Zeilen werden erkannt und nicht doppelt angelegt; in der App angelegte Einträge bleiben unverändert.')),
        h('button', { class: p ? 'secondary' : 'primary', disabled: busy, onclick: choose }, icon('download'), busy && !p ? ' Datei wird gelesen …' : ' Excel-Datei auswählen'),
        error ? h('p', { class: 'error' }, error) : null,
        done ? h('p', { class: 'note' }, icon('checkCircle', 'icon green'), ' ', done) : null,
        p ? section(`Vorschau: ${fileName}`,
          ...COLLECTIONS
            .filter((c) => c === 'persons' || p.sheets.includes(c))
            .map((c) => h('div', { class: 'row' }, h('span', { class: 'row-label' }, LABEL[c]), h('span', { class: 'row-value small' }, statLine(p.stats[c])))),
          p.personNames.length ? h('div', { class: 'row caption' }, `Personen in der Datei: ${p.personNames.join(', ')}`) : null) : null,
        p && p.warnings.length ? section(`Hinweise (${p.warnings.length})`,
          ...(showAllWarnings ? p.warnings : p.warnings.slice(0, 5)).map((w) => h('div', { class: 'row small' }, icon('alert', 'icon orange'), h('span', { class: 'grow' }, w))),
          p.warnings.length > 5 && !showAllWarnings ? h('button', { class: 'row link', onclick: () => { showAllWarnings = true; refresh(); } }, `Alle ${p.warnings.length} Hinweise zeigen`) : null) : null,
        p && Object.values(p.stats).some((s) => s.removed) ? h('p', { class: 'caption pad' }, '„Entfernt“: Diese Einträge stammen aus einer früher übernommenen Excel-Datei und fehlen in der neuen Datei.') : null,
        p ? (hasChanges(p)
          ? h('button', { class: 'primary', disabled: busy, onclick: apply }, busy ? 'Wird übernommen …' : 'Übernehmen')
          : h('p', { class: 'note' }, 'Alles ist bereits auf dem Stand der Datei.')) : null,
        p ? h('button', { class: 'secondary', onclick: () => { plan = null; refresh(); } }, 'Abbrechen') : null,
        done && store.persons.length ? h('button', { class: 'secondary', onclick: back }, 'Fertig') : null,
        h('p', { class: 'caption pad' }, 'Für das zweite iPhone: Die Datei am besten nur auf einem iPhone übernehmen und dann wie gewohnt per AirDrop-Austausch (Daten → Austausch) weitergeben.'));
    },
  };
}
