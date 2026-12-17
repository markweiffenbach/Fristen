// Kennungen dieser App für die gemeinsamen Bausteine (src/shared/). Nie ändern: Daten, Schlüssel
// und ältere Austauschdateien hängen daran.
import type { AppConfig } from '../shared/app';

export const APP: AppConfig = {
  db: 'fristen',
  name: 'Fristen',
  passkeyInfo: 'fristen-passkey',
  exchange: { format: 'fristen-austausch', label: 'der Fristen-App' },
};
