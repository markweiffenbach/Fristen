// Gemeinsame Bausteine der Seiten: Navigation, Listen, Status-Abzeichen, Formularfelder, Dialoge.
import { ISODate, isValidISO, todayISO } from '../core/dates';
import type { Level } from '../core/status';
import { h, icon } from './dom';
import { store } from './store';

export interface Page { id: string; title: string; render: () => HTMLElement; large?: boolean; toolbar?: () => HTMLElement[] }

let pushFn: (p: Page) => void = () => {};
let popFn: () => void = () => {};
let refreshFn: () => void = () => {};
let tabFn: (tab: string) => void = () => {};
export function setNavigator(push: (p: Page) => void, pop: () => void, refresh: () => void, tab: (t: string) => void) { pushFn = push; popFn = pop; refreshFn = refresh; tabFn = tab; }
export const navigate = (p: Page) => pushFn(p);
export const back = () => popFn();
export const refresh = () => refreshFn();
export const switchTab = (t: string) => tabFn(t);

export const today = (): ISODate => todayISO();

type Kid = Node | string | null | false | undefined;
export function section(title: string | null, ...children: Kid[]): HTMLElement {
  return h('section', { class: 'group' }, title ? h('h3', { class: 'group-title' }, title) : null, h('div', { class: 'group-body' }, ...children));
}
export function card(...children: Kid[]): HTMLElement { return h('div', { class: 'card' }, ...children); }
export function row(label: string, value: string | Node, cls = ''): HTMLElement {
  return h('div', { class: 'row ' + cls }, h('span', { class: 'row-label' }, label), typeof value === 'string' ? h('span', { class: 'row-value' }, value) : value);
}
export function navRow(content: Kid[], onclick: () => void, cls = ''): HTMLElement {
  return h('button', { class: 'nav-row ' + cls, onclick }, ...content, icon('back', 'icon chevron'));
}
export function empty(text: string, ...extra: Kid[]): HTMLElement {
  return h('div', { class: 'empty' }, h('p', null, text), ...extra);
}
export function toolButton(name: string, label: string, onclick: () => void): HTMLElement {
  return h('button', { class: 'icon-button', 'aria-label': label, title: label, onclick }, icon(name));
}

// ---------- Status ----------

type AnyLevel = Level | 'bad' | 'missing';
const BADGE: Record<AnyLevel, { cls: string; icon: string; text: string }> = {
  overdue: { cls: 'st-bad', icon: 'alert', text: 'überfällig' },
  due: { cls: 'st-warn', icon: 'bell', text: 'jetzt erledigen' },
  soon: { cls: 'st-plan', icon: 'clock', text: 'bald' },
  ok: { cls: 'st-good', icon: 'checkCircle', text: 'noch Zeit' },
  closed: { cls: 'st-neutral', icon: 'check', text: 'abgeschlossen' },
  bad: { cls: 'st-bad', icon: 'alert', text: 'zu kurz gültig' },
  missing: { cls: 'st-warn', icon: 'info', text: 'nicht erfasst' },
};
/** Abzeichen: Farbe immer zusammen mit Symbol und Text. */
export function badge(level: AnyLevel, text?: string): HTMLElement {
  const b = BADGE[level];
  return h('span', { class: `badge ${b.cls}` }, icon(b.icon, 'icon tiny'), h('span', null, text ?? b.text));
}
export function dot(level: AnyLevel): HTMLElement { return h('span', { class: `dot ${BADGE[level].cls}`, 'aria-hidden': 'true' }); }

// ---------- Formularfelder ----------

export function field(label: string, control: HTMLElement, hint?: string): HTMLElement {
  return h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), control, hint ? h('span', { class: 'caption' }, hint) : null);
}
export function textInput(value: string | undefined, oninput: (v: string) => void, attrs: Record<string, unknown> = {}): HTMLInputElement {
  return h('input', { type: 'text', class: 'text', value: value ?? '', oninput: (e: Event) => oninput((e.target as HTMLInputElement).value), ...attrs }) as HTMLInputElement;
}
export function textArea(value: string | undefined, oninput: (v: string) => void, attrs: Record<string, unknown> = {}): HTMLTextAreaElement {
  return h('textarea', { class: 'text', rows: 3, oninput: (e: Event) => oninput((e.target as HTMLTextAreaElement).value), ...attrs }, value ?? '') as HTMLTextAreaElement;
}
export function dateInput(value: ISODate | undefined, onchange: (v: ISODate | undefined) => void): HTMLInputElement {
  return h('input', { type: 'date', class: 'date', value: value ?? '', min: '1950-01-01', max: '2100-12-31',
    onchange: (e: Event) => { const v = (e.target as HTMLInputElement).value; onchange(isValidISO(v) ? v : undefined); } }) as HTMLInputElement;
}
export function selectInput(options: { value: string; label: string }[], value: string | undefined, onchange: (v: string) => void): HTMLSelectElement {
  const s = h('select', { class: 'select', onchange: (e: Event) => onchange((e.target as HTMLSelectElement).value) },
    ...options.map((o) => h('option', { value: o.value }, o.label))) as HTMLSelectElement;
  s.value = value ?? '';
  return s;
}
export function numberInput(value: number | undefined, onchange: (v: number | undefined) => void, attrs: Record<string, unknown> = {}): HTMLInputElement {
  return h('input', { type: 'text', inputmode: 'numeric', class: 'text short', value: value === undefined ? '' : String(value),
    oninput: (e: Event) => { const t = (e.target as HTMLInputElement).value.trim(); const n = Number(t); onchange(t === '' || !Number.isFinite(n) ? undefined : Math.round(n)); }, ...attrs }) as HTMLInputElement;
}
/** Auswahl „für wen“: Personen und „Gemeinsam“. */
export function personSelect(value: string | undefined, onchange: (id: string | undefined) => void): HTMLSelectElement {
  return selectInput([{ value: '', label: 'Gemeinsam' }, ...store.persons.map((p) => ({ value: p.id, label: p.name }))], value ?? '', (v) => onchange(v || undefined));
}

export function confirmDelete(what: string): boolean {
  return confirm(`${what} löschen?\n\nDas Löschen wird beim nächsten Austausch auch auf das andere iPhone übertragen.`);
}

// ---------- Auswahlmenü ----------

export function actionSheet(title: string, actions: { label: string; icon: string; run: () => void; danger?: boolean }[]) {
  const close = () => overlay.remove();
  const overlay = h('div', { class: 'modal-backdrop sheet', onclick: (e: Event) => { if (e.target === overlay) close(); } },
    h('div', { class: 'action-sheet' },
      h('div', { class: 'group-body' }, h('div', { class: 'sheet-title caption center' }, title),
        ...actions.map((a) => h('button', { class: `row link ${a.danger ? 'danger' : ''}`, onclick: () => { close(); a.run(); } }, icon(a.icon, 'icon accent'), h('span', { class: 'row-label' }, a.label)))),
      h('button', { class: 'secondary strong', onclick: close }, 'Abbrechen')));
  document.body.append(overlay);
}

/** Kleiner Dialog mit einem Datumsfeld. */
export function askDate(title: string, text: string, initial: ISODate, okLabel: string): Promise<ISODate | null> {
  return new Promise((resolve) => {
    let value: ISODate | undefined = initial;
    const done = (v: ISODate | null) => { overlay.remove(); resolve(v); };
    const overlay = h('div', { class: 'modal-backdrop' },
      h('div', { class: 'modal' },
        h('div', { class: 'card-title' }, title),
        text ? h('p', { class: 'sub' }, text) : null,
        dateInput(initial, (v) => { value = v; }),
        h('div', { class: 'modal-buttons' },
          h('button', { class: 'text-button', onclick: () => done(null) }, 'Abbrechen'),
          h('button', { class: 'text-button strong', onclick: () => done(value ?? null) }, okLabel))));
    document.body.append(overlay);
  });
}

// ---------- Externe Dialoge (Dateiauswahl, Teilen) ----------
// Während die Dateiauswahl oder das Teilen-Menü offen ist, soll die App nicht sperren.
export const externalUI = { since: 0 };
export const isExternalUIOpen = () => externalUI.since > 0 && Date.now() - externalUI.since < 180_000;

export function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', accept, hidden: true }) as HTMLInputElement;
    const done = (f: File | null) => { externalUI.since = 0; input.remove(); resolve(f); };
    input.addEventListener('change', () => done(input.files?.[0] ?? null));
    input.addEventListener('cancel', () => done(null));
    document.body.append(input);
    externalUI.since = Date.now();
    input.click();
  });
}

/** Datei über das Teilen-Menü weitergeben (AirDrop, „In Dateien sichern“, Kalender); sonst herunterladen. */
export async function shareFile(file: File, title: string): Promise<'shared' | 'saved' | 'cancelled'> {
  if (navigator.canShare?.({ files: [file] })) {
    externalUI.since = Date.now();
    try { await navigator.share({ files: [file], title }); return 'shared'; }
    catch (e) { if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled'; throw e; }
    finally { externalUI.since = 0; }
  }
  const url = URL.createObjectURL(file);
  const a = h('a', { href: url, download: file.name }) as HTMLAnchorElement;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'saved';
}

export function flash(text: string) {
  document.querySelectorAll('.toast').forEach((e) => e.remove());
  const el = h('div', { class: 'toast', role: 'status' }, icon('check', 'icon'), text);
  document.body.append(el);
  setTimeout(() => el.remove(), 2200);
}
