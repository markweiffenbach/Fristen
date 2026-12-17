// Zentrale App-Daten: alle Datensätze (entschlüsselt nur im Speicher, solange die App entsperrt ist).
import { todayISO } from '../core/dates';
import { decryptExchange, encryptExchange } from '../core/exchange';
import { mergeData, MergeStats } from '../core/merge';
import { COLLECTIONS, Collection, Deadline, FristenData, Person, Rec, Trip, alive, emptyData, isFristenData, uid } from '../core/model';
import { Rated, rate, urgentCount } from '../core/status';
import type { ImportPlan } from '../core/xlsximport';
import { Vault } from '../shared/vault';

type Listener = () => void;
/** Einstellungen nur dieses iPhones (werden nicht ausgetauscht). */
interface Prefs {
  filter?: string; exchangePassword?: string; lastExchange?: number; showClosed?: boolean; icsDetails?: boolean; lastIcs?: number;
  /** Zeitpunkt der letzten Sicherung (gesendete oder gespeicherte Austauschdatei) */
  lastBackup?: number;
  /** Erinnerung an die Sicherung nach so vielen Tagen (0 = aus) */
  backupDays?: number;
  /** Zuletzt mit der Excel-Datei abgeglichen (übernommen oder als Excel gesichert) */
  lastExcelSync?: number;
}
export const DEFAULT_BACKUP_DAYS = 30;

export class FristenStore {
  readonly vault = new Vault();
  data: FristenData | null = null;
  prefs: Prefs = {};
  private listeners = new Set<Listener>();
  private saving: Promise<void> = Promise.resolve();

  subscribe(fn: Listener) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { this.updateBadge(); for (const l of this.listeners) l(); }

  async load() {
    const d = await this.vault.getJSON<FristenData>('db');
    this.data = d && isFristenData(d) ? d : emptyData();
    this.prefs = (await this.vault.getJSON<Prefs>('prefs')) ?? {};
    this.emit();
  }

  unload() { this.data = null; this.prefs = {}; }

  private persist() {
    const snapshot = this.data;
    const prefs = this.prefs;
    this.saving = this.saving.then(async () => {
      if (!snapshot || !this.vault.isUnlocked) return;
      await this.vault.putJSON('db', snapshot);
      await this.vault.putJSON('prefs', prefs);
    }).catch((e) => { console.error(e); alert('Speichern fehlgeschlagen: ' + (e instanceof Error ? e.message : e)); });
    return this.saving;
  }

  // ---------- Sicherung ----------

  get backupDays() { return this.prefs.backupDays ?? DEFAULT_BACKUP_DAYS; }

  /** Tage seit der letzten Sicherung (null = noch nie). */
  daysSinceBackup(now = Date.now()): number | null {
    return this.prefs.lastBackup ? Math.floor((now - this.prefs.lastBackup) / 86_400_000) : null;
  }

  /** Sicherung fällig? Nur wenn überhaupt Daten vorhanden sind und die Erinnerung eingeschaltet ist. */
  backupDue(now = Date.now()): boolean {
    if (!this.backupDays || !this.data) return false;
    const hasData = COLLECTIONS.some((c) => c !== 'persons' && alive(this.data![c] as Rec[]).length > 0);
    if (!hasData) return false;
    const d = this.daysSinceBackup(now);
    return d === null || d >= this.backupDays;
  }

  async markBackedUp() { this.prefs.lastBackup = Date.now(); await this.persist(); this.emit(); }

  async setPref<K extends keyof Prefs>(k: K, v: Prefs[K]) { this.prefs[k] = v; await this.persist(); this.emit(); }

  get persons(): Person[] { return this.data ? alive(this.data.persons).sort((a, b) => a.name.localeCompare(b.name, 'de')) : []; }
  person(id: string | undefined) { return this.persons.find((p) => p.id === id); }
  get deadlines(): Deadline[] { return this.data ? alive(this.data.deadlines) : []; }
  get trips(): Trip[] { return this.data ? alive(this.data.trips) : []; }
  deadline(id: string) { return this.deadlines.find((d) => d.id === id); }
  trip(id: string) { return this.trips.find((t) => t.id === id); }

  rated(): Rated[] { return rate(this.deadlines, todayISO()); }

  async upsert<T extends Rec>(c: Collection, rec: Omit<T, 'id' | 'updatedAt'> & Partial<Pick<T, 'id'>>): Promise<T> {
    if (!this.data) throw new Error('gesperrt');
    const full = { ...rec, id: rec.id ?? uid(), updatedAt: Date.now() } as unknown as T;
    const list = this.data[c] as unknown as T[];
    const i = list.findIndex((r) => r.id === full.id);
    if (i >= 0) list[i] = full; else list.push(full);
    await this.persist();
    this.emit();
    return full;
  }

  async upsertMany<T extends Rec>(c: Collection, recs: (Omit<T, 'id' | 'updatedAt'> & Partial<Pick<T, 'id'>>)[]) {
    if (!this.data) throw new Error('gesperrt');
    const now = Date.now();
    const list = this.data[c] as unknown as T[];
    for (const rec of recs) {
      const full = { ...rec, id: rec.id ?? uid(), updatedAt: now } as unknown as T;
      const i = list.findIndex((r) => r.id === full.id);
      if (i >= 0) list[i] = full; else list.push(full);
    }
    await this.persist();
    this.emit();
  }

  private markDeleted(c: Collection, id: string, now: number) {
    const list = this.data![c] as Rec[];
    const i = list.findIndex((r) => r.id === id);
    // Nur ID und Löschvermerk behalten – die Inhalte werden entfernt
    if (i >= 0) list[i] = { id, updatedAt: now, deleted: true };
  }

  /** Übernimmt die Änderungen aus einer Excel-Datei (siehe core/xlsximport.ts). */
  async applyImport(plan: ImportPlan) {
    if (!this.data) throw new Error('gesperrt');
    const now = Date.now();
    for (const c of COLLECTIONS) {
      const list = this.data[c] as Rec[];
      for (const rec of plan.upserts[c]) {
        const full = { ...rec, updatedAt: now };
        const i = list.findIndex((r) => r.id === full.id);
        if (i >= 0) list[i] = full; else list.push(full);
      }
      for (const id of plan.removals[c]) this.markDeleted(c, id, now);
    }
    await this.persist();
    this.emit();
  }

  async remove(c: Collection, id: string) {
    if (!this.data) return;
    const now = Date.now();
    this.markDeleted(c, id, now);
    if (c === 'persons') {
      // Fristen der Person mitlöschen, Reisen behalten (nur die Person austragen)
      for (const d of this.data.deadlines) if (!d.deleted && d.personId === id) this.markDeleted('deadlines', d.id, now);
      this.data.trips = this.data.trips.map((t) => (!t.deleted && t.personIds?.includes(id) ? { ...t, personIds: t.personIds.filter((p) => p !== id), updatedAt: now } : t));
    }
    if (c === 'trips') {
      // Reisefristen (Restzahlung, Storno) mitlöschen
      for (const d of this.data.deadlines) if (!d.deleted && d.tripId === id) this.markDeleted('deadlines', d.id, now);
    }
    await this.persist();
    this.emit();
  }

  // ---------- App-Symbol ----------

  private updateBadge() {
    const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    if (!this.data || !nav.setAppBadge) return;
    const n = urgentCount(this.rated());
    (n ? nav.setAppBadge(n) : nav.clearAppBadge?.() ?? Promise.resolve()).catch(() => { /* ohne Berechtigung kein Zähler */ });
  }

  // ---------- Austausch ----------

  async exportExchange(password: string): Promise<string> {
    if (!this.data) throw new Error('gesperrt');
    return encryptExchange(this.data, password);
  }

  async importExchange(text: string, password: string): Promise<MergeStats> {
    if (!this.data) throw new Error('gesperrt');
    const incoming = await decryptExchange(text, password);
    const { data, stats } = mergeData(this.data, incoming);
    this.data = data;
    this.prefs.lastExchange = Date.now();
    await this.persist();
    this.emit();
    return stats;
  }

  async rememberExchangePassword(pw: string | undefined) { this.prefs.exchangePassword = pw; await this.persist(); }

  async wipe() {
    this.unload();
    await this.vault.wipe();
    this.emit();
  }
}

export const store = new FristenStore();
export const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
