// Czas w strefie Europe/Warsaw, bez zależności.

const TZ = 'Europe/Warsaw';

/** Przesunięcie strefy Warszawy (w minutach) w danym momencie UTC. */
export function warsawOffsetMinutes(utcMs) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TZ, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(utcMs));
  const get = (t) => Number(parts.find((p) => p.type === t).value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return Math.round((asUtc - utcMs) / 60000);
}

/** Lokalny czas warszawski (Y, M 1-12, D, h, m) → znacznik czasu UTC w ms. */
export function warsawLocalToUtcMs(y, mo, d, h, mi) {
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  let off = warsawOffsetMinutes(guess - 60 * 60000);
  let ms = guess - off * 60000;
  // Druga iteracja na wypadek zmiany czasu w pobliżu.
  off = warsawOffsetMinutes(ms);
  ms = guess - off * 60000;
  return ms;
}

/** Format ISO z przesunięciem warszawskim, np. 2026-12-10T16:00:00+01:00 */
export function toWarsawIso(utcMs) {
  const off = warsawOffsetMinutes(utcMs);
  const local = new Date(utcMs + off * 60000);
  const pad = (n) => String(n).padStart(2, '0');
  const sign = off >= 0 ? '+' : '-';
  const a = Math.abs(off);
  return `${local.getUTCFullYear()}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}` +
    `T${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}:00${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}

/** XMLTV "20261130160000 +0100" → ms UTC */
export function parseXmltvTime(value) {
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?\s*([+-])(\d{2})(\d{2})$/.exec(String(value).trim());
  if (!m) return NaN;
  const [, y, mo, d, h, mi, s = '00', sign, oh, om] = m;
  const off = (Number(oh) * 60 + Number(om)) * (sign === '+' ? 1 : -1);
  return Date.UTC(+y, +mo - 1, +d, +h, +mi, +s) - off * 60000;
}
