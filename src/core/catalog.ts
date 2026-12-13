// Kategorien und Vorlagen für häufige Fristen (Stand Dezember 2026).
import { ISODate, addYears, iso, parts } from './dates';
import type { Kind, NoticeUnit } from './model';

export interface Category { id: string; label: string; icon: string }

export const CATEGORIES: Category[] = [
  { id: 'dokument', label: 'Ausweise & Dokumente', icon: 'id' },
  { id: 'reise', label: 'Reise', icon: 'ship' },
  { id: 'vertrag', label: 'Verträge & Abos', icon: 'doc' },
  { id: 'versicherung', label: 'Versicherungen', icon: 'shield' },
  { id: 'fahrzeug', label: 'Fahrzeug', icon: 'car' },
  { id: 'finanzen', label: 'Steuer & Finanzen', icon: 'bank' },
  { id: 'rente', label: 'Rente & Vorsorge', icon: 'target' },
  { id: 'haus', label: 'Haus & Wohnung', icon: 'house' },
  { id: 'gesundheit', label: 'Gesundheit', icon: 'heart' },
  { id: 'sonstiges', label: 'Sonstiges', icon: 'list' },
];
export const category = (id: string) => CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[CATEGORIES.length - 1];

export interface Template {
  id: string;
  title: string;
  category: string;
  kind: Kind;
  /** Vorlauf in Tagen */
  leadDays: number;
  /** Gilt pro Person (Ausweise) statt gemeinsam. */
  perPerson?: boolean;
  /** ablauf: übliche Gültigkeit in Jahren (Vorschlag beim Erneuern) */
  validYears?: number;
  repeatMonths?: number;
  noticeValue?: number;
  noticeUnit?: NoticeUnit;
  renewMonths?: number;
  /** Vorschlag für das Datum, wenn noch keins bekannt ist */
  suggestDue?: (today: ISODate) => ISODate;
  hint: string;
}

/** Nächster Termin an einem festen Tag im Jahr (z. B. 31.07.), frühestens heute. */
const nextYearly = (month: number, day: number) => (today: ISODate): ISODate => {
  const y = parts(today).y;
  const d = iso(y, month, day);
  return d >= today ? d : iso(y + 1, month, day);
};

export const TEMPLATES: Template[] = [
  // Ausweise & Dokumente
  { id: 'personalausweis', title: 'Personalausweis', category: 'dokument', kind: 'ablauf', leadDays: 60, perPerson: true, validYears: 10,
    hint: 'Gültig 10 Jahre (bei Ausstellung unter 24 Jahren: 6 Jahre). Antrag beim Bürgerbüro, Herstellung dauert meist 3–4 Wochen. Ein abgelaufener Ausweis kann ein Bußgeld kosten.' },
  { id: 'reisepass', title: 'Reisepass', category: 'dokument', kind: 'ablauf', leadDays: 120, perPerson: true, validYears: 10,
    hint: 'Gültig 10 Jahre (bei Ausstellung unter 24 Jahren: 6 Jahre). Viele Länder und Reedereien verlangen 6 Monate Restgültigkeit nach der Rückreise – deshalb früh erneuern. Herstellung 4–6 Wochen, Express-Pass gegen Aufpreis in wenigen Tagen. Achtung: ESTA, ETA und eTA sind an den Pass gebunden und müssen mit dem neuen Pass neu beantragt werden.' },
  { id: 'fuehrerschein', title: 'Führerschein umtauschen', category: 'dokument', kind: 'ablauf', leadDays: 120, perPerson: true, validYears: 15,
    hint: 'Alle Führerscheine, die vor dem 19.01.2013 ausgestellt wurden, müssen nach einem Stufenplan in den neuen EU-Kartenführerschein umgetauscht werden. Neue Karten gelten 15 Jahre (die Fahrerlaubnis selbst bleibt unbefristet). Die App rechnet die Umtauschfrist aus dem Ausstellungsdatum aus.' },
  { id: 'kreditkarte', title: 'Kreditkarte', category: 'dokument', kind: 'ablauf', leadDays: 30, perPerson: true, validYears: 4,
    hint: 'Die Bank schickt die neue Karte meist automatisch. Danach die Kartendaten bei Abbuchungen (Streaming, Bahn, Reederei) aktualisieren.' },
  { id: 'egk', title: 'Gesundheitskarte (eGK)', category: 'dokument', kind: 'ablauf', leadDays: 30, perPerson: true, validYears: 5,
    hint: 'Die Krankenkasse schickt die neue Karte meist von selbst. Wenn nicht: rechtzeitig anfordern.' },
  { id: 'schwerbehindertenausweis', title: 'Schwerbehindertenausweis', category: 'dokument', kind: 'ablauf', leadDays: 90, perPerson: true, validYears: 5,
    hint: 'Verlängerung beim Versorgungsamt beantragen.' },
  // Reise
  { id: 'esta', title: 'ESTA (USA)', category: 'reise', kind: 'ablauf', leadDays: 30, perPerson: true, validYears: 2,
    hint: 'Gilt 2 Jahre, endet aber mit dem Ablauf des Reisepasses. Nur über die offizielle Seite esta.cbp.dhs.gov beantragen – Vermittlungsseiten verlangen ein Vielfaches der Gebühr. Spätestens 72 Stunden vor Abreise.' },
  { id: 'uk-eta', title: 'ETA (Großbritannien)', category: 'reise', kind: 'ablauf', leadDays: 30, perPerson: true, validYears: 2,
    hint: 'Seit April 2025 für EU-Bürger nötig, in der Regel auch für Landgänge bei Kreuzfahrten (Reederei fragen). Gilt 2 Jahre bzw. bis zum Ablauf des Reisepasses. Einreise nach Großbritannien nur mit Reisepass.' },
  { id: 'ca-eta', title: 'eTA (Kanada)', category: 'reise', kind: 'ablauf', leadDays: 30, perPerson: true, validYears: 5,
    hint: 'Für die Einreise per Flugzeug nötig. Gilt bis zu 5 Jahre bzw. bis zum Ablauf des Reisepasses.' },
  { id: 'reise-anzahlung', title: 'Restzahlung Reise', category: 'reise', kind: 'termin', leadDays: 14,
    hint: 'Restzahlung bei Kreuzfahrten meist 30–60 Tage vor Abfahrt. Danach steigen auch die Stornogebühren.' },
  { id: 'reise-storno', title: 'Kostenlos stornieren bis', category: 'reise', kind: 'termin', leadDays: 14,
    hint: 'Letzter Tag für eine kostenlose oder günstige Stornierung.' },
  // Verträge
  { id: 'mobilfunk', title: 'Handyvertrag', category: 'vertrag', kind: 'kuendigung', leadDays: 30, noticeValue: 1, noticeUnit: 'monate', renewMonths: 1,
    hint: 'Nach der Mindestlaufzeit sind Verträge, die seit dem 01.03.2022 geschlossen wurden, mit einer Frist von einem Monat kündbar (Gesetz für faire Verbraucherverträge). Bei älteren Verträgen gilt, was im Vertrag steht.' },
  { id: 'internet', title: 'Internet / Festnetz', category: 'vertrag', kind: 'kuendigung', leadDays: 30, noticeValue: 1, noticeUnit: 'monate', renewMonths: 1,
    hint: 'Nach der Mindestlaufzeit monatlich kündbar. Vor dem Kündigen das neue Angebot sichern.' },
  { id: 'strom', title: 'Strom', category: 'vertrag', kind: 'kuendigung', leadDays: 30, noticeValue: 1, noticeUnit: 'monate', renewMonths: 1,
    hint: 'Nach Ende der Preisgarantie bzw. Erstlaufzeit vergleichen. Bei Preiserhöhungen besteht ein Sonderkündigungsrecht.' },
  { id: 'gas', title: 'Gas', category: 'vertrag', kind: 'kuendigung', leadDays: 30, noticeValue: 1, noticeUnit: 'monate', renewMonths: 1,
    hint: 'Nach Ende der Preisgarantie bzw. Erstlaufzeit vergleichen. Bei Preiserhöhungen besteht ein Sonderkündigungsrecht.' },
  { id: 'abo', title: 'Abo / Mitgliedschaft', category: 'vertrag', kind: 'kuendigung', leadDays: 21, noticeValue: 1, noticeUnit: 'monate', renewMonths: 12,
    hint: 'Zeitschriften, Streaming, Verein, Fitnessstudio, ADAC, BahnCard (die BahnCard verlängert sich automatisch, wenn sie nicht 6 Wochen vor Ablauf gekündigt wird).' },
  { id: 'bahncard', title: 'BahnCard', category: 'vertrag', kind: 'kuendigung', leadDays: 21, noticeValue: 6, noticeUnit: 'wochen', renewMonths: 12, perPerson: true,
    hint: 'Verlängert sich automatisch um ein Jahr, wenn sie nicht spätestens 6 Wochen vor Ablauf gekündigt wird.' },
  // Versicherungen
  { id: 'kfz-versicherung', title: 'Kfz-Versicherung', category: 'versicherung', kind: 'kuendigung', leadDays: 30, noticeValue: 1, noticeUnit: 'monate', renewMonths: 12,
    suggestDue: nextYearly(12, 31),
    hint: 'Meist läuft der Vertrag bis 31.12. – Kündigung muss bis 30.11. beim Versicherer sein. Nach einer Beitragserhöhung gilt ein Sonderkündigungsrecht von einem Monat ab Zugang der Rechnung.' },
  { id: 'versicherung', title: 'Versicherung', category: 'versicherung', kind: 'kuendigung', leadDays: 45, noticeValue: 3, noticeUnit: 'monate', renewMonths: 12,
    hint: 'Viele Versicherungen sind mit 3 Monaten Frist zum Ende des Versicherungsjahres kündbar. Hausrat- und Wohngebäudeversicherungen jährlich mit Neuabschlüssen vergleichen.' },
  // Fahrzeug
  { id: 'hu', title: 'Hauptuntersuchung (TÜV)', category: 'fahrzeug', kind: 'termin', leadDays: 30, repeatMonths: 24,
    hint: 'Alle 2 Jahre (Neuwagen: erstmals nach 3 Jahren). Den Monat zeigt die Plakette am Kennzeichen. Ab 2 Monaten Überziehung wird es teurer.' },
  { id: 'inspektion', title: 'Inspektion / Service', category: 'fahrzeug', kind: 'termin', leadDays: 30, repeatMonths: 12,
    hint: 'Laut Serviceheft – wichtig für Garantie und Kulanz.' },
  { id: 'reifen', title: 'Reifenwechsel', category: 'fahrzeug', kind: 'termin', leadDays: 14, repeatMonths: 6,
    hint: 'Faustregel „von O bis O“: Oktober bis Ostern Winterreifen.' },
  // Steuer & Finanzen
  { id: 'steuererklaerung', title: 'Steuererklärung', category: 'finanzen', kind: 'termin', leadDays: 60, repeatMonths: 12,
    suggestDue: nextYearly(7, 31),
    hint: 'Ohne Steuerberater regulär bis 31.07. des Folgejahres (fällt der Tag auf ein Wochenende: nächster Werktag). Mit Steuerberater deutlich später. Auch Rentnerinnen und Rentner müssen abgeben, wenn das zu versteuernde Einkommen über dem Grundfreibetrag liegt.' },
  { id: 'freistellungsauftrag', title: 'Freistellungsaufträge prüfen', category: 'finanzen', kind: 'termin', leadDays: 14, repeatMonths: 12,
    suggestDue: nextYearly(1, 15),
    hint: 'Sparer-Pauschbetrag: 1.000 € pro Person, 2.000 € für Ehepaare. Auf Depot, Tagesgeld und Festgeld so verteilen, wie die Erträge anfallen.' },
  { id: 'festgeld', title: 'Festgeld wird fällig', category: 'finanzen', kind: 'ablauf', leadDays: 14,
    hint: 'Rechtzeitig entscheiden, ob verlängert oder umgeschichtet werden soll – sonst landet das Geld oft automatisch auf einem schlecht verzinsten Konto.' },
  { id: 'zinsbindung', title: 'Ende Zinsbindung (Kredit)', category: 'finanzen', kind: 'ablauf', leadDays: 365,
    hint: 'Ein Forward-Darlehen kann bis zu 5 Jahre vorher abgeschlossen werden. Spätestens 6–12 Monate vorher Angebote vergleichen.' },
  // Rente & Vorsorge
  { id: 'rentenantrag', title: 'Rentenantrag stellen', category: 'rente', kind: 'termin', leadDays: 90, perPerson: true,
    hint: 'Die Rente kommt nur auf Antrag. Die Deutsche Rentenversicherung empfiehlt, ihn etwa 3 Monate vor dem gewünschten Rentenbeginn zu stellen. Als Datum hier den Tag eintragen, bis zu dem der Antrag gestellt sein soll.' },
  { id: 'renteninfo', title: 'Renteninformation prüfen', category: 'rente', kind: 'termin', leadDays: 14, repeatMonths: 12, perPerson: true,
    hint: 'Die jährliche Renteninformation mit der Rentenplanung abgleichen. Lücken im Versicherungsverlauf früh klären (Kontenklärung).' },
  { id: 'vorsorgedokumente', title: 'Vorsorgevollmacht & Patientenverfügung prüfen', category: 'rente', kind: 'termin', leadDays: 14, repeatMonths: 24, perPerson: true,
    hint: 'Alle 1–2 Jahre lesen, ob alles noch passt, und die Patientenverfügung mit Datum neu unterschreiben. Passt zum Notfallordner.' },
  { id: 'notfallordner', title: 'Notfallordner aktualisieren', category: 'rente', kind: 'termin', leadDays: 14, repeatMonths: 12,
    hint: 'Einmal im Jahr Konten, Verträge, Kontakte und den digitalen Nachlass durchgehen.' },
  // Haus
  { id: 'heizung', title: 'Heizungswartung', category: 'haus', kind: 'termin', leadDays: 30, repeatMonths: 12,
    hint: 'Am besten im Sommer, dann haben Fachbetriebe eher Termine frei.' },
  { id: 'schornsteinfeger', title: 'Schornsteinfeger', category: 'haus', kind: 'termin', leadDays: 14, repeatMonths: 12,
    hint: 'Termine laut Feuerstättenbescheid.' },
  { id: 'rauchmelder', title: 'Rauchmelder prüfen', category: 'haus', kind: 'termin', leadDays: 7, repeatMonths: 12,
    hint: 'Einmal jährlich Funktion testen. Rauchmelder nach etwa 10 Jahren austauschen.' },
  { id: 'nebenkosten', title: 'Nebenkostenabrechnung prüfen', category: 'haus', kind: 'termin', leadDays: 14, repeatMonths: 12,
    hint: 'Einwände gegen eine Abrechnung des Vermieters innerhalb von 12 Monaten nach Zugang.' },
  // Gesundheit
  { id: 'zahnarzt', title: 'Zahnarzt (Bonusheft)', category: 'gesundheit', kind: 'termin', leadDays: 30, repeatMonths: 12, perPerson: true,
    hint: 'Eine Untersuchung pro Kalenderjahr sichert den Bonus für Zahnersatz (nach 5 Jahren lückenlos 70 %, nach 10 Jahren 75 % Festzuschuss).' },
  { id: 'rezept', title: 'Rezept / Medikamente nachbestellen', category: 'gesundheit', kind: 'termin', leadDays: 7, repeatMonths: 3, perPerson: true,
    hint: 'Vor längeren Reisen genug Vorrat mitnehmen.' },
  // Frei
  { id: 'frei-ablauf', title: 'Etwas läuft ab', category: 'sonstiges', kind: 'ablauf', leadDays: 30, hint: 'Eigene Frist: ein Datum, bis zu dem etwas erneuert werden muss.' },
  { id: 'frei-termin', title: 'Termin / Erledigung', category: 'sonstiges', kind: 'termin', leadDays: 14, hint: 'Eigene Frist: etwas, das bis zu einem Datum erledigt sein muss – einmalig oder regelmäßig.' },
  { id: 'frei-vertrag', title: 'Vertrag mit Kündigungsfrist', category: 'vertrag', kind: 'kuendigung', leadDays: 30, noticeValue: 3, noticeUnit: 'monate', renewMonths: 12,
    hint: 'Eigener Vertrag, der sich ohne Kündigung verlängert.' },
];
export const template = (id: string | undefined) => TEMPLATES.find((t) => t.id === id);

/** Dokumente, die für Reisen relevant sind. */
export const TRAVEL_IDS = ['personalausweis', 'reisepass'];
export const PERMITS: { id: string; label: string; detail: string }[] = [
  { id: 'esta', label: 'USA (ESTA)', detail: 'Auch für Transit und Hafen-Stopps in den USA (z. B. Karibik-Kreuzfahrt ab Florida)' },
  { id: 'uk-eta', label: 'Großbritannien (ETA)', detail: 'Auch für Landgänge in britischen Häfen' },
  { id: 'ca-eta', label: 'Kanada (eTA)', detail: 'Bei Einreise mit dem Flugzeug' },
];

// ---------- Führerschein-Umtausch (Fahrerlaubnis-Verordnung, Anlage 8e) ----------

/**
 * Umtauschfrist für Führerscheine, die vor dem 19.01.2013 ausgestellt wurden.
 * - Papierführerscheine (ausgestellt bis 31.12.1998): nach Geburtsjahr der Inhaberin / des Inhabers.
 * - Kartenführerscheine (ab 01.01.1999): nach Ausstellungsjahr.
 * - Ab 19.01.2013 ausgestellte Karten: 15 Jahre gültig.
 */
export function licenseDeadline(issued: ISODate, birthYear?: number): { due: ISODate; text: string } | null {
  const y = parts(issued).y;
  if (issued >= '2013-01-19') return { due: addYears(issued, 15), text: 'Kartenführerschein ab 19.01.2013: 15 Jahre gültig' };
  if (y >= 1999) {
    const by = y <= 2001 ? 2026 : y <= 2004 ? 2027 : y <= 2007 ? 2028 : y === 2008 ? 2029 : y === 2009 ? 2030 : y === 2010 ? 2031 : y === 2011 ? 2032 : 2033;
    return { due: iso(by, 1, 19), text: `Kartenführerschein, ausgestellt ${y}: Umtausch bis 19.01.${by}` };
  }
  if (!birthYear) return null;
  const by = birthYear < 1953 ? 2033 : birthYear <= 1958 ? 2022 : birthYear <= 1964 ? 2023 : birthYear <= 1970 ? 2024 : 2025;
  return { due: iso(by, 1, 19), text: `Papierführerschein, Geburtsjahr ${birthYear}: Umtausch bis 19.01.${by}` };
}
