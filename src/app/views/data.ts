// Reiter „Daten“: Personen, Kalender-Export, Austausch zwischen den iPhones, Datenschutz, Hinweise, Löschen.
import { formatDE, isValidISO, todayISO } from '../../core/dates';
import { buildIcs } from '../../core/ics';
import type { Person } from '../../core/model';
import { h, icon } from '../dom';
import { DEFAULT_BACKUP_DAYS, message, store } from '../store';
import { excelPage } from './excel';
import { VaultError, platformAuthenticatorAvailable } from '../../shared/vault';
import {
  Page, back, card, confirmDelete, dateInput, field, flash, navRow, navigate, pickFile, refresh, row, section, selectInput, shareFile, textInput, today,
} from '../ui';
import { quickStartPage } from './deadlines';
import { isPersisted, persistenceText } from '../../shared/persist';

let onWiped: () => void = () => {};
export function setOnWiped(fn: () => void) { onWiped = fn; }

export const dataPage = (): Page => ({
  id: 'data', title: 'Daten', large: true,
  render() {
    const open = store.rated().filter((r) => r.s.level !== 'closed').length;
    return h('div', { class: 'page stack' },
      section('Personen',
        ...store.persons.map((p) => navRow([icon('person', 'icon accent'), h('div', { class: 'grow' }, h('div', { class: 'row-title' }, p.name),
          h('div', { class: 'caption' }, p.birthDate ? `geb. ${formatDE(p.birthDate)}` : 'Geburtsdatum optional'))], () => navigate(personForm(p)))),
        h('button', { class: 'row link', onclick: () => navigate(personForm({})) }, icon('plus', 'icon accent'), ' Person hinzufügen')),
      section('Erinnerungen',
        navRow([icon('bell', 'icon accent'), h('div', { class: 'grow' }, h('div', { class: 'row-title' }, 'In den iPhone-Kalender übernehmen'),
          h('div', { class: 'caption' }, store.prefs.lastIcs ? `Zuletzt am ${formatDE(todayISO(new Date(store.prefs.lastIcs)))}` : 'Termine mit Erinnerung, auch wenn die App zu ist'))], () => navigate(calendarPage())),
        navRow([icon('list', 'icon accent'), h('span', { class: 'row-label' }, 'Schnellstart: wichtige Fristen eintragen')], () => navigate(quickStartPage()))),
      section('Excel',
        navRow([icon('download', 'icon accent'), h('div', { class: 'grow' }, h('div', { class: 'row-title' }, 'Excel-Datei übernehmen oder sichern'),
          h('div', { class: 'caption' }, 'z. B. „Fristen.xlsx“ in Google Drive – in beide Richtungen'))], () => navigate(excelPage()))),
      section('Zwischen den iPhones austauschen',
        navRow([icon('sync', 'icon accent'), h('div', { class: 'grow' }, h('div', { class: 'row-title' }, 'Austausch per AirDrop'),
          h('div', { class: 'caption' }, store.prefs.lastExchange ? `Zuletzt empfangen am ${formatDE(todayISO(new Date(store.prefs.lastExchange)))}` : 'Verschlüsselte Datei senden oder empfangen'))], () => navigate(exchangePage()))),
      backupSection(),
      securitySection(),
      section('Gespeichert auf diesem iPhone',
        row('Offene Fristen', String(open)),
        row('Fristen insgesamt', String(store.deadlines.length)),
        row('Reisen', String(store.trips.length))),
      section(null, navRow([icon('info', 'icon accent'), h('span', { class: 'row-label' }, 'Hinweise, Quellen & Haftung')], () => navigate(infoPage()))),
      h('button', { class: 'secondary danger', onclick: wipeAll }, icon('trash'), ' Alle Daten von diesem iPhone löschen'));
  },
});

// ---------- Personen ----------

/** Ersteinrichtung: beide Namen auf einmal. */
export function personsSetupPage(): Page {
  const names = ['', ''];
  let error = '';
  return {
    id: 'persons-setup', title: 'Personen',
    render() {
      return h('div', { class: 'page stack' },
        h('p', { class: 'caption pad' }, 'Für wen sollen Fristen erfasst werden? Fristen wie TÜV oder Steuer gelten für beide gemeinsam, Ausweise pro Person.'),
        card(h('div', { class: 'form' },
          field('Person 1', textInput(names[0], (v) => { names[0] = v; }, { placeholder: 'Vorname', autocapitalize: 'words' })),
          field('Person 2 (optional)', textInput(names[1], (v) => { names[1] = v; }, { placeholder: 'Vorname', autocapitalize: 'words' })))),
        error ? h('p', { class: 'error' }, error) : null,
        h('button', { class: 'primary', onclick: async () => {
          const list = names.map((n) => n.trim()).filter(Boolean);
          if (!list.length) { error = 'Bitte mindestens einen Namen angeben.'; refresh(); return; }
          await store.upsertMany<Person>('persons', list.map((name) => ({ name })));
          back();
          navigate(quickStartPage());
        } }, 'Weiter'),
        h('button', { class: 'secondary', onclick: () => { back(); navigate(excelPage()); } }, icon('download'), ' Stattdessen aus Excel-Datei übernehmen'));
    },
  };
}

export function personForm(initial: Partial<Person>): Page {
  const d: Partial<Person> = { ...initial };
  const isNew = !initial.id;
  let error = '';
  return {
    id: 'person-form', title: isNew ? 'Neue Person' : d.name ?? 'Person',
    render() {
      return h('div', { class: 'page stack' },
        card(h('div', { class: 'form' },
          field('Name', textInput(d.name, (v) => { d.name = v; }, { autocapitalize: 'words', placeholder: 'Vorname' })),
          field('Geburtsdatum (optional)', dateInput(d.birthDate, (v) => { d.birthDate = v; }), 'Für die Umtauschfrist alter Papierführerscheine (richtet sich nach dem Geburtsjahr).'))),
        error ? h('p', { class: 'error' }, error) : null,
        h('button', { class: 'primary', onclick: save }, isNew ? 'Person anlegen' : 'Speichern'),
        !isNew ? h('button', { class: 'secondary danger', onclick: remove }, icon('trash'), ` ${d.name} mit allen eigenen Fristen löschen`) : null);
    },
  };
  async function save() {
    if (!d.name?.trim()) { error = 'Bitte einen Namen angeben.'; refresh(); return; }
    if (d.birthDate && (!isValidISO(d.birthDate) || d.birthDate > todayISO())) { error = 'Bitte das Geburtsdatum prüfen.'; refresh(); return; }
    await store.upsert<Person>('persons', { id: d.id, name: d.name.trim(), birthDate: d.birthDate });
    flash(isNew ? `${d.name.trim()} angelegt` : 'Gespeichert');
    back();
  }
  async function remove() {
    if (!d.id || !confirmDelete(`${d.name} mit allen eigenen Fristen`)) return;
    await store.remove('persons', d.id);
    back();
  }
}

// ---------- Kalender ----------

export function calendarPage(): Page {
  let info = '', error = '';
  return {
    id: 'calendar', title: 'Kalender',
    render() {
      const details = !!store.prefs.icsDetails;
      const count = store.rated().filter((r) => r.s.level !== 'closed').length;
      return h('div', { class: 'page stack' },
        card(h('div', { class: 'card-title' }, 'Warum über den Kalender?'),
          h('p', { class: 'sub' }, 'Eine Web-App kann ohne Server keine Mitteilungen schicken, solange sie geschlossen ist. Der iPhone-Kalender kann das: Jede offene Frist wird ein ganztägiger Termin am Stichtag – mit Erinnerung zum eingestellten Vorlauf und am Vortag um 9 Uhr. Regelmäßige Termine wiederholen sich im Kalender von selbst.')),
        card(h('div', { class: 'card-title' }, 'So geht’s'),
          h('ol', { class: 'small' },
            h('li', null, 'Beim ersten Mal in der Kalender-App einen eigenen Kalender „Fristen“ anlegen (Kalender → Kalender hinzufügen).'),
            h('li', null, '„Kalenderdatei erstellen“ tippen und „In Dateien sichern“ wählen.'),
            h('li', null, 'In der Dateien-App die Datei „fristen.ics“ antippen → „Alle hinzufügen“ → Kalender „Fristen“ wählen.'),
            h('li', null, 'Später aktualisieren: den Kalender „Fristen“ löschen, neu anlegen und die neue Datei hinzufügen – so gibt es keine doppelten Einträge.'))),
        h('label', { class: 'row toggle-row card-row' }, h('div', { class: 'grow' }, h('div', { class: 'row-title' }, 'Nummern und Notizen mitnehmen'),
          h('div', { class: 'caption' }, 'Aus: nur Bezeichnung und Datum. Kalender werden oft über iCloud abgeglichen – Ausweis- und Vertragsnummern bleiben dann in der App.')),
          h('input', { type: 'checkbox', class: 'toggle', checked: details, onchange: (e: Event) => store.setPref('icsDetails', (e.target as HTMLInputElement).checked) })),
        error ? h('p', { class: 'error' }, error) : null,
        info ? h('div', { class: 'banner ok' }, icon('checkCircle', 'icon big'), h('p', { class: 'sub' }, info)) : null,
        h('button', { class: 'primary', disabled: !count, onclick: async () => {
          error = ''; info = '';
          try {
            const text = buildIcs(store.deadlines, store.persons, today(), { details });
            const result = await shareFile(new File([text], 'fristen.ics', { type: 'text/calendar' }), 'Fristen');
            if (result !== 'cancelled') {
              await store.setPref('lastIcs', Date.now());
              info = `${count} ${count === 1 ? 'Frist' : 'Fristen'} exportiert. Jetzt die Datei in der Dateien-App öffnen und „Alle hinzufügen“ wählen.`;
            }
          } catch (e) { error = message(e); }
          refresh();
        } }, icon('calendar'), ` Kalenderdatei erstellen (${count})`));
    },
  };
}

// ---------- Austausch ----------

export function exchangePage(): Page {
  let pw = store.prefs.exchangePassword ?? '';
  let remember = !!store.prefs.exchangePassword;
  let busy = false, info = '', error = '';
  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    error = ''; info = '';
    if (pw.length < 8) { error = 'Das Austausch-Passwort braucht mindestens 8 Zeichen.'; refresh(); return; }
    busy = true; refresh();
    try {
      await store.rememberExchangePassword(remember ? pw : undefined);
      await fn();
    } catch (e) { error = message(e); }
    busy = false; refresh();
  };

  // Teilen geht in Safari nur direkt nach einem Tipp. Dauert das Verschlüsseln zu lange, ist die Datei danach fertig
  // und ein zweiter Tipp teilt sie sofort.
  let ready: File | undefined;
  const share = async (file: File) => {
    try {
      const result = await shareFile(file, 'Fristen – Austausch');
      ready = undefined;
      if (result !== 'cancelled') await store.markBackedUp();
      if (result === 'shared') info = 'Datei gesendet. Auf dem anderen iPhone in der Fristen-App unter „Daten → Austausch“ empfangen.';
      if (result === 'saved') info = 'Datei wurde gespeichert.';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'NotAllowedError') { ready = file; info = 'Die Datei ist fertig verschlüsselt. Bitte noch einmal auf „Datei senden“ tippen.'; }
      else throw e;
    }
  };
  const send = () => {
    if (ready && !busy) { const f = ready; error = ''; void share(f).then(refresh, (e) => { error = message(e); refresh(); }); return; }
    return run(async () => {
      const text = await store.exportExchange(pw);
      await share(new File([text], `fristen-${todayISO()}.json`, { type: 'application/json' }));
    });
  };

  // Die Dateiauswahl muss sofort im Tipp geöffnet werden: Nach einem „await“ (hier: Passwort merken) ignoriert Safari
  // das Öffnen. Deshalb erst auswählen, danach Passwort merken und einlesen.
  const receive = () => {
    if (busy) return;
    error = ''; info = '';
    if (pw.length < 8) { error = 'Das Austausch-Passwort braucht mindestens 8 Zeichen.'; refresh(); return; }
    // Ohne Typ-Filter: iOS graut per AirDrop empfangene .json-Dateien in „Dateien“ sonst je nach Herkunft aus
    void pickFile('').then((file) => {
      if (!file) return;
      return run(async () => {
        const text = await file.text();
        if (!/^\s*\{/.test(text)) throw new Error(`„${file.name}“ ist keine Austauschdatei der Fristen-App. Bitte die per AirDrop empfangene Datei „fristen-….json“ wählen.`);
        const stats = await store.importExchange(text, pw);
        const parts = [stats.added ? `${stats.added} neu` : '', stats.updated ? `${stats.updated} aktualisiert` : '', stats.deleted ? `${stats.deleted} gelöscht` : ''].filter(Boolean);
        info = parts.length ? `Übernommen: ${parts.join(', ')}.` : 'Alles war schon auf dem neuesten Stand.';
        info += ' Die Datei kann jetzt in der Dateien-App gelöscht werden.';
      });
    });
  };

  return {
    id: 'exchange', title: 'Austausch',
    render() {
      const pwInput = h('input', { type: 'password', class: 'text', value: pw, placeholder: 'Austausch-Passwort (mind. 8 Zeichen)', autocomplete: 'off',
        oninput: (e: Event) => { pw = (e.target as HTMLInputElement).value; ready = undefined; } });
      return h('div', { class: 'page stack' },
        card(h('div', { class: 'card-title' }, 'So bleiben beide iPhones auf demselben Stand'),
          h('ol', { class: 'small' },
            h('li', null, 'Einmal gemeinsam ein Austausch-Passwort festlegen und auf beiden iPhones gleich eintragen.'),
            h('li', null, 'Wer etwas eingetragen hat: „Datei senden“ → AirDrop → anderes iPhone.'),
            h('li', null, 'Auf dem anderen iPhone die Datei sichern („In Dateien sichern“), dann hier „Datei empfangen“.')),
          h('p', { class: 'caption' }, 'Beide Stände werden zusammengeführt – nichts wird überschrieben, nur Neueres übernommen. Auch Löschungen werden übertragen.')),
        card(h('div', { class: 'form' }, field('Austausch-Passwort', pwInput),
          h('label', { class: 'row plain toggle-row' }, h('span', { class: 'grow' }, 'Auf diesem iPhone merken (verschlüsselt)'),
            h('input', { type: 'checkbox', class: 'toggle', checked: remember, onchange: (e: Event) => { remember = (e.target as HTMLInputElement).checked; } })))),
        error ? h('p', { class: 'error' }, error) : null,
        info ? h('div', { class: 'banner ok' }, icon('checkCircle', 'icon big'), h('p', { class: 'sub' }, info)) : null,
        h('button', { class: 'primary', disabled: busy || !store.persons.length, onclick: send }, icon('share'), busy ? ' Bitte warten …' : ' Datei senden'),
        h('button', { class: 'secondary', disabled: busy, onclick: receive }, icon('download'), ' Datei empfangen'),
        card(h('div', { class: 'card-title' }, 'Datenschutz beim Austausch'),
          h('ul', { class: 'small' },
            h('li', null, 'Die Datei ist mit AES-256 verschlüsselt; ohne das Austausch-Passwort ist sie nicht lesbar.'),
            h('li', null, 'AirDrop überträgt direkt von iPhone zu iPhone, ohne Server.'),
            h('li', null, 'Bitte nicht per E-Mail oder Cloud verschicken und die Datei nach dem Empfang löschen.'),
            h('li', null, 'Die Datei eignet sich auch als Sicherung (z. B. auf einem USB-Stick) – sie ist nur mit dem Passwort lesbar.'))));
    },
  };
}

// ---------- Datenschutz ----------

function securitySection(): HTMLElement {
  const body = h('div', { class: 'group-body' },
    h('div', { class: 'row plain' }, icon('phone', 'icon accent'), 'Daten nur auf diesem iPhone, verschlüsselt (AES-256)'),
    h('div', { class: 'row plain' }, icon('wifioff', 'icon accent'), 'Kein Netzwerkzugriff, keine Cloud, kein Tracking'));
  void store.vault.methods().then(async (m) => {
    body.append(h('div', { class: 'row plain' }, icon('face', 'icon accent'), `Sperre bei jedem Öffnen: ${[m.passkey ? 'Face ID' : '', m.password ? 'Passwort' : ''].filter(Boolean).join(' oder ')}`));
    body.append(h('div', { class: 'row caption' }, persistenceText(await isPersisted())));
    if (!m.password) body.append(h('button', { class: 'row link', onclick: addPassword }, icon('key', 'icon accent'), ' Zusätzlich ein Passwort festlegen (falls Face ID nicht geht)'));
    if (!m.passkey && await platformAuthenticatorAvailable()) {
      body.append(h('button', { class: 'row link', onclick: async () => {
        try { await store.vault.setUpWithPasskey(); alert('Face ID ist eingerichtet.'); refresh(); }
        catch (e) { alert(e instanceof VaultError && e.reason === 'prf-unsupported' ? 'Dieses Gerät kann Face ID nicht zum Verschlüsseln nutzen (ab iOS 18 möglich).' : 'Face ID konnte nicht eingerichtet werden.'); }
      } }, icon('face', 'icon accent'), ' Face ID einrichten'));
    }
  });
  return h('section', { class: 'group' }, h('h2', { class: 'group-title' }, 'Datenschutz'), body);
}

async function addPassword() {
  const pw = prompt('Neues Passwort (mind. 8 Zeichen):');
  if (!pw) return;
  if (pw.length < 8) { alert('Das Passwort muss mindestens 8 Zeichen haben.'); return; }
  if (prompt('Passwort wiederholen:') !== pw) { alert('Die Passwörter stimmen nicht überein.'); return; }
  await store.vault.setUpWithPassword(pw);
  alert('Passwort ist eingerichtet.');
  refresh();
}

async function wipeAll() {
  if (!confirm('Alle Daten von diesem iPhone löschen?\n\nPersonen, Fristen, Reisen und die Schlüssel werden entfernt. Das andere iPhone ist davon nicht betroffen.')) return;
  if (!confirm('Wirklich alles löschen? Das lässt sich nicht rückgängig machen.')) return;
  await store.wipe();
  onWiped();
}

// ---------- Hinweise ----------

const infoPage = (): Page => ({
  id: 'info', title: 'Hinweise',
  render() {
    const p = (t: string) => h('p', { class: 'sub' }, t);
    return h('div', { class: 'page stack prose' },
      card(h('h4', null, 'Keine Rechtsberatung'), p('Die App rechnet Fristen nach euren Angaben und allgemeinen Regeln aus. Maßgeblich sind immer der Vertrag, der Bescheid bzw. das Dokument selbst. Kündigungen am besten so verschicken, dass der Zugang nachweisbar ist (z. B. Einschreiben, Kündigungsbutton mit Bestätigung).')),
      card(h('h4', null, 'Wie die App rechnet'),
        p('Kündigungsfristen werden vom Ende der Laufzeit zurückgerechnet: Endet ein Vertrag am 31.12. und gilt eine Frist von 3 Monaten, muss die Kündigung bis 30.09. beim Anbieter sein. Endet die Laufzeit an einem Monatsletzten, ist auch der letzte Kündigungstag ein Monatsletzter.'),
        p('Wird ein Kündigungstermin verpasst, verlängert die App den Vertrag automatisch um die eingestellte Verlängerung und zeigt den nächsten Termin.')),
      card(h('h4', null, 'Quellen (Stand Dezember 2026)'),
        p('Führerschein-Umtausch: Fahrerlaubnis-Verordnung, Anlage 8e. Personalausweis und Reisepass: Personalausweisgesetz und Passgesetz (10 Jahre, unter 24 Jahren 6 Jahre). Verbraucherverträge: Gesetz für faire Verbraucherverträge (seit 01.03.2022). Steuererklärung: Abgabefrist nach § 149 Abgabenordnung. Einreise: Auswärtiges Amt und die Behörden der Zielländer.')),
      card(h('h4', null, 'Datenschutz'), p('Alle Daten liegen verschlüsselt (AES-256-GCM) nur auf diesem iPhone. Die App hat keinerlei Netzwerkzugriff (per Content-Security-Policy gesperrt), keine Analyse-Tools und keinen Server. Entsperrt wird mit Face ID (Passkey) oder Passwort. Beim Verlassen der App wird sofort gesperrt.'),
        p('Wird das App-Symbol vom Home-Bildschirm gelöscht, sind die Daten weg. Deshalb regelmäßig mit dem anderen iPhone austauschen – dann hat jedes iPhone eine vollständige Kopie.')));
  },
});

// ---------- Sicherung ----------

/** Wann zuletzt gesichert wurde und wann die App wieder daran erinnert. */
function backupSection(): HTMLElement {
  const days = store.daysSinceBackup();
  return section('Sicherung',
    navRow([icon('archive', 'icon accent'), h('div', { class: 'grow' }, h('div', { class: 'row-title' }, 'Jetzt sichern'),
      h('div', { class: `caption ${store.backupDue() ? 'warn-text' : ''}` }, days === null ? 'Noch keine Sicherung erstellt' : `Letzte Sicherung ${days === 0 ? 'heute' : `vor ${days} ${days === 1 ? 'Tag' : 'Tagen'}`} (${formatDE(todayISO(new Date(store.prefs.lastBackup!)))})`))], () => navigate(exchangePage())),
    h('label', { class: 'field inline' }, h('span', { class: 'field-label grow' }, 'Erinnern nach'),
      selectInput([{ value: '14', label: '2 Wochen' }, { value: '30', label: '4 Wochen' }, { value: '60', label: '2 Monaten' }, { value: '90', label: '3 Monaten' }, { value: '0', label: 'nie' }],
        String(store.prefs.backupDays ?? DEFAULT_BACKUP_DAYS), (v) => { void store.setPref('backupDays', Number(v)); })),
    h('div', { class: 'row caption' }, 'Eine Sicherung ist die verschlüsselte Austauschdatei: per AirDrop ans andere iPhone senden (dann hat es eine vollständige Kopie) oder über „In Dateien sichern“ ablegen.'));
}
