// Emisje dopisane ręcznie w pliku emisje-reczne.txt (katalog główny repozytorium).
// Jeden wiersz to jedna emisja, czas warszawski:
//   2026-12-24 20:00 | TVP1            koniec nieznany: strona przyjmie ok. 2,5 godziny
//   24.12.2026 20:00 | TVP1 | 22:30    z godziną końca (po północy: następny dzień)
// Puste wiersze i wiersze zaczynające się od # są pomijane.

import { readFile } from 'node:fs/promises';
import { warsawLocalToUtcMs } from './time.mjs';

const WHEN = /^(?:(\d{4})-(\d{1,2})-(\d{1,2})|(\d{1,2})\.(\d{1,2})\.(\d{4}))\s+(\d{1,2})[:.](\d{2})$/;
const TIME = /^(\d{1,2})[:.](\d{2})$/;
const MAX_AHEAD_DAYS = 180;          // dalej naprzód to raczej literówka w roku niż zapowiedź
const MIN_LENGTH = 60 * 60_000;      // film trwa 128 min, z reklamami do ok. 3 godz.
const MAX_LENGTH = 5 * 60 * 60_000;

const realDate = (y, mo, d) => {
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
};

/**
 * Tekst pliku → { items: [{ channel, start, stop? }] (ms UTC), errors: ['wiersz 7: …'] }
 * @param {string} text
 * @param {number} now
 */
export function parseReczne(text, now = Date.now()) {
  const items = [];
  const errors = [];
  String(text).split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    const fail = (msg) => { errors.push(`wiersz ${i + 1}: ${msg} („${line}”)`); };

    const parts = line.split('|').map((p) => p.trim());
    if (parts.length < 2 || parts.length > 3) return fail('wpisz „data godzina | kanał” albo „data godzina | kanał | koniec”');
    const [when, channel, end] = parts;

    const m = WHEN.exec(when.replace(/\s+/g, ' '));
    if (!m) return fail('nie rozpoznaję daty i godziny, wpisz np. 2026-12-24 20:00');
    const y = Number(m[1] ?? m[6]);
    const mo = Number(m[2] ?? m[5]);
    const d = Number(m[3] ?? m[4]);
    const h = Number(m[7]);
    const mi = Number(m[8]);
    if (!realDate(y, mo, d) || h > 23 || mi > 59) return fail('taki dzień albo taka godzina nie istnieje');
    if (!channel) return fail('brak nazwy kanału');

    const start = warsawLocalToUtcMs(y, mo, d, h, mi);
    if (start - now > MAX_AHEAD_DAYS * 864e5) return fail(`to więcej niż ${MAX_AHEAD_DAYS} dni naprzód, może literówka w roku?`);

    const item = { channel, start };
    if (end) {
      const t = TIME.exec(end);
      if (!t || Number(t[1]) > 23 || Number(t[2]) > 59) return fail('godzinę końca wpisz jak 22:30');
      let stop = warsawLocalToUtcMs(y, mo, d, Number(t[1]), Number(t[2]));
      if (stop <= start) {
        const next = new Date(Date.UTC(y, mo - 1, d + 1));
        stop = warsawLocalToUtcMs(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate(), Number(t[1]), Number(t[2]));
      }
      if (stop - start < MIN_LENGTH || stop - start > MAX_LENGTH) return fail('emisja trwałaby krócej niż godzinę albo dłużej niż 5 godzin, sprawdź godzinę końca');
      item.stop = stop;
    }
    items.push(item);
  });
  return { items, errors };
}

/** Czyta plik; brak pliku to po prostu brak ręcznych emisji. */
export async function readReczne(path, now = Date.now()) {
  let text;
  try {
    text = await readFile(path, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return { items: [], errors: [] };
    throw err;
  }
  return parseReczne(text, now);
}
