// Strumieniowe czytanie XMLTV (epg.ovh) i wybór pozycji o „Znachorze”.

import { parseXmltvTime } from './time.mjs';
import { classify } from './match.mjs';
import { channelKey } from './channels.mjs';

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

export function decodeXml(s = '') {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

const tag = (chunk, name) => {
  const m = new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, 'i').exec(chunk);
  return m ? decodeXml(m[1]).trim() : '';
};
const tags = (chunk, name) =>
  [...chunk.matchAll(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, 'gi'))].map((m) => decodeXml(m[1]).trim());
const attr = (open, name) => {
  const m = new RegExp(`\\b${name}="([^"]*)"`).exec(open);
  return m ? decodeXml(m[1]) : '';
};

/** Jedna pozycja <programme>…</programme> → obiekt albo null, gdy to nie Znachor. */
export function parseProgramme(chunk) {
  const open = /<programme\b[^>]*>/i.exec(chunk);
  if (!open) return null;
  const title = tag(chunk, 'title');
  if (!/^\s*znachor/i.test(title)) return null;
  const item = {
    title,
    channel: attr(open[0], 'channel'),
    start: parseXmltvTime(attr(open[0], 'start')),
    stop: parseXmltvTime(attr(open[0], 'stop')),
    desc: tag(chunk, 'desc'),
    year: tag(chunk, 'date').slice(0, 4),
    category: tags(chunk, 'category').join(', '),
    directors: tags(chunk, 'director'),
  };
  if (!Number.isFinite(item.start)) return null;
  item.kind = classify(item);
  return item.kind ? item : null;
}

/** Przechodzi strumieniowo przez cały plik XMLTV; zwraca znalezione pozycje. */
export async function scanXmltv(readable) {
  const found = [];
  let buf = '';
  const decoder = new TextDecoder('utf-8');
  for await (const part of readable) {
    buf += typeof part === 'string' ? part : decoder.decode(part, { stream: true });
    let end;
    while ((end = buf.indexOf('</programme>')) !== -1) {
      const startIdx = buf.lastIndexOf('<programme', end);
      const chunk = buf.slice(startIdx === -1 ? 0 : startIdx, end + 12);
      buf = buf.slice(end + 12);
      // Szybki filtr: większość pozycji nie dotyczy Znachora.
      if (/<title[^>]*>\s*znachor/i.test(chunk)) {
        const item = parseProgramme(chunk);
        if (item) found.push(item);
      }
    }
    if (buf.length > 4_000_000) buf = buf.slice(-200_000);
  }
  return found;
}

export async function fetchEpg(url, { timeoutMs = 240_000 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { 'user-agent': 'czyleciznachor (+https://github.com)' } });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    return await scanXmltv(res.body);
  } finally {
    clearTimeout(timer);
  }
}

/** Przerwy przed kolejnymi próbami: razem 4 próby w ok. 2,5 minuty. */
export const RETRY_PAUSES = [15_000, 45_000, 90_000];
const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });

/**
 * Pobranie z ponawianiem. epg.ovh czasem przez chwilę nie odpowiada serwerom GitHuba, a GitHub pomija część
 * zaplanowanych uruchomień, więc na następną aktualizację czeka się nieraz kilka godzin.
 * Po ostatniej nieudanej próbie rzuca jej błąd.
 */
export async function fetchEpgWithRetry(url, { pauses = RETRY_PAUSES, fetchOnce = fetchEpg, sleep = wait, log = console.warn } = {}) {
  for (let i = 0; ; i++) {
    try {
      return await fetchOnce(url);
    } catch (err) {
      // „fetch failed” nic nie mówi; powód (np. ETIMEDOUT, ENOTFOUND) siedzi w err.cause.
      const why = [err?.message || String(err), err?.cause?.code].filter(Boolean).join(', ');
      const last = i >= pauses.length;
      log(`epg.ovh: ${url}, próba ${i + 1} z ${pauses.length + 1} nieudana (${why})${last ? '' : `, następna za ${pauses[i] / 1000} s`}`);
      if (last) throw new Error(why, { cause: err });
      await sleep(pauses[i]);
    }
  }
}

/**
 * Wyniki z kilku plików epg.ovh w jeden. Pliki różnią się zasięgiem (plar.xml: kilka dni wstecz,
 * pl.xml: dzień dalej naprzód), więc czytamy oba; pozycja, która jest w obu, zostaje raz.
 * ok: pobrał się choć jeden plik. complete: pobrały się wszystkie; dopiero wtedy brak emisji
 * w wynikach znaczy, że stacja ją odwołała.
 * @param {{url:string, ok:boolean, items?:object[], error?:string}[]} files
 */
export function combineEpg(files) {
  const okFiles = files.filter((f) => f.ok);
  const items = [];
  for (const f of okFiles) {
    for (const it of f.items || []) {
      const twin = items.some((x) => x.kind === it.kind && x.start === it.start && channelKey(x.channel) === channelKey(it.channel));
      if (!twin) items.push(it);
    }
  }
  return {
    ok: okFiles.length > 0,
    complete: okFiles.length === files.length,
    items,
    errors: files.filter((f) => !f.ok).map((f) => `${f.url}: ${f.error}`),
  };
}
