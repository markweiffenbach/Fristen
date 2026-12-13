// Gemeinsame Hilfen für den Excel-Import (wie bei der Renten- und Gesundheits-App): Blätter einer .xlsx-Datei als
// Tabellen lesen, Überschriftenzeile finden, Zellen als Text, Datum, Zahl oder ja/nein deuten, feste IDs bilden.
// Alles läuft lokal auf dem iPhone.
import { ISODate, iso, isValidISO } from './dates';
import { XLSXError, XLSXPackage, parseSheet } from './xlsx';

export type CellValue = string | number | boolean | null;
export interface Table { name: string; rows: CellValue[][] }

/** Liest alle Blätter, die `wanted` erkennt (die Anleitung u. Ä. werden übersprungen). */
export async function readTables(bytes: Uint8Array, wanted: (sheetName: string) => boolean, missing: string): Promise<Table[]> {
  const pkg = await XLSXPackage.open(bytes);
  const tables: Table[] = [];
  for (const name of pkg.sheetNames) {
    if (!wanted(name)) continue;
    const { cells } = parseSheet(await pkg.sheetData(name));
    const rows: CellValue[][] = [];
    for (const c of cells) {
      let v: CellValue = null;
      if (c.type === 's') v = pkg.sharedStrings[Number(c.value)] ?? null;
      else if (c.type === 'inlineStr') v = c.inlineText;
      else if (c.type === 'str') v = c.value;
      else if (c.type === 'b') v = c.value === '1';
      else if (c.type === 'e') v = null;
      else if (c.value !== null && c.value !== '') v = Number(c.value);
      if (v === null || (typeof v === 'string' && !v.trim())) continue;
      (rows[c.row - 1] ??= [])[c.column - 1] = v;
    }
    tables.push({ name, rows: Array.from(rows, (r) => r ?? []) });
  }
  if (!tables.length) throw new XLSXError(missing);
  return tables;
}

/** Vereinheitlicht Überschriften und Namen: klein, ohne Umlaute und Satzzeichen. */
export const norm = (s: string) => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
  .replace(/[^a-z0-9+]+/g, ' ').trim();

export const text = (v: CellValue | undefined): string => (v === null || v === undefined ? '' : typeof v === 'number' ? String(v).replace('.', ',') : String(v).trim());

/** Text, der als Zahl gespeichert sein kann (z. B. Versicherungsnummern) – ohne Komma-Umwandlung. */
export const rawText = (v: CellValue | undefined): string => (v === null || v === undefined ? '' : String(v).trim());

/** Excel-Datum (Seriennummer) oder Text „11.12.2026“, „2026-12-11“, „09/2013“. */
export function cellDate(v: CellValue | undefined): ISODate | null {
  if (typeof v === 'number' && isFinite(v) && v > 0 && v < 200000) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86_400_000);
    return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }
  if (typeof v !== 'string') return null;
  const t = v.trim().replace(/^(ca\.?|etwa|ungefähr)\s*/i, '');
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
  if (m) return valid(iso(+m[1], +m[2], +m[3]));
  m = /^(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})$/.exec(t);
  if (m) return valid(iso(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]));
  m = /^(\d{1,2})[./](\d{4})$/.exec(t);
  if (m) return valid(iso(+m[2], +m[1], 1));
  return null;
}
const valid = (d: ISODate) => (isValidISO(d) ? d : null);

export function cellNumber(v: CellValue | undefined): number | undefined {
  if (typeof v === 'number') return isFinite(v) ? v : undefined;
  if (typeof v !== 'string') return undefined;
  const m = /^\s*(-?\d+(?:[.,]\d+)?)\s*$/.exec(v);
  return m ? Number(m[1].replace(',', '.')) : undefined;
}

export function yesNo(v: CellValue | undefined): boolean | null {
  if (v === true) return true;
  if (v === false) return false;
  const n = norm(text(v));
  if (!n) return null;
  if (/^(ja|j|yes|x|1|true|wahr)$/.test(n)) return true;
  if (/^(nein|n|no|0|false|falsch)$/.test(n)) return false;
  return null;
}

/** Kleine, stabile Prüfsumme (zweimal FNV-1a) für feste IDs. */
export function stableHash(s: string): string {
  let a = 0x811c9dc5, b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x5bd1e995) >>> 0;
    b ^= b >>> 13;
  }
  return a.toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}

export interface Header { [field: string]: number }

/** Sucht in den ersten Zeilen die Überschriftenzeile und ordnet Spalten den Feldern zu. */
export function findHeader(rows: CellValue[][], classify: (h: string) => string | null, required: string[]): { header: Header; start: number } | null {
  for (let r = 0; r < Math.min(rows.length, 8); r++) {
    const header: Header = {};
    (rows[r] ?? []).forEach((cell, c) => {
      const f = classify(norm(text(cell)));
      if (f && header[f] === undefined) header[f] = c;
    });
    if (required.every((f) => header[f] !== undefined)) return { header, start: r + 1 };
  }
  return null;
}

/** Inhalt ohne Verwaltungsfelder – zum Erkennen, ob sich etwas geändert hat. */
export function content(r: object): string {
  const o: Record<string, unknown> = {};
  for (const k of Object.keys(r).sort()) {
    if (k === 'updatedAt' || k === 'deleted') continue;
    const v = (r as Record<string, unknown>)[k];
    if (v === undefined || v === '' || (Array.isArray(v) && !v.length)) continue;
    o[k] = v && typeof v === 'object' && !Array.isArray(v) ? JSON.parse(content(v as object)) : v;
  }
  return JSON.stringify(o);
}

export interface CollectionStats { added: number; updated: number; removed: number; unchanged: number }
export const emptyStats = (): CollectionStats => ({ added: 0, updated: 0, removed: 0, unchanged: 0 });
/** Aus einer Excel-Datei übernommene Datensätze erkennt die App an diesem Präfix. */
export const isImported = (id: string) => id.startsWith('xl-');
