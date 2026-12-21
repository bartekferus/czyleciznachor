#!/usr/bin/env node
// Pobiera program TV, wybiera emisje „Znachora” (1981) i aktualizuje site/data/emisje.json.
// Uruchamiane co ~3 h przez GitHub Actions (patrz .github/workflows/aktualizacja.yml).
//
// Źródła:
//   1. epg.ovh            – otwarte pliki XMLTV z rokiem i reżyserem przy filmie; czytamy oba, bo różnią się zasięgiem:
//                           plar.xml ma kilka dni wstecz, pl.xml sięga dzień dalej naprzód
//   2. emisje-reczne.txt  – emisje dopisane ręcznie z programu nadawcy, zanim pojawią się w epg.ovh
// Filmweb odpadł 3.12.2026: jego regulamin (art. 6 ust. 8 lit. d) zabrania botów odpytujących serwis.

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchEpg, combineEpg } from './lib/epg.mjs';
import { readReczne } from './lib/reczne.mjs';
import { mergeEmisje } from './lib/merge.mjs';
import { channelDisplay } from './lib/channels.mjs';
import { toWarsawIso } from './lib/time.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(ROOT, 'site/data/emisje.json');
const MANUAL = resolve(ROOT, 'emisje-reczne.txt');
const EPG_URLS = ['https://epg.ovh/plar.xml', 'https://epg.ovh/pl.xml'];
const RELATED_DAYS = 14;

async function readArchive() {
  try {
    return JSON.parse(await readFile(OUT, 'utf8'));
  } catch {
    return { emisje: [] };
  }
}

async function fromEpg() {
  const files = await Promise.all(EPG_URLS.map(async (url) => {
    try {
      return { url, ok: true, items: await fetchEpg(url) };
    } catch (err) {
      console.warn(`epg.ovh: ${url} nie odpowiada (${err.message})`);
      return { url, ok: false, error: String(err?.message || err), items: [] };
    }
  }));
  return { source: 'epg.ovh', ...combineEpg(files) };
}

async function fromReczne(now) {
  const { items, errors } = await readReczne(MANUAL, now);
  for (const e of errors) console.error(`emisje-reczne.txt, ${e}`);
  // Przy błędzie w pliku nie bierzemy z niego nic: ręczne emisje zapisane wcześniej zostają w archiwum.
  return { source: 'reczne', ok: errors.length === 0, items, errors };
}

const now = Date.now();
const archive = await readArchive();
const [epg, manual] = await Promise.all([fromEpg(), fromReczne(now)]);

const filmResults = [
  { source: 'epg.ovh', ok: epg.ok, complete: epg.complete, items: epg.items.filter((i) => i.kind === 'film') },
  { source: 'reczne', ok: manual.ok, items: manual.items },
];
const emisje = mergeEmisje(archive.emisje || [], filmResults, now);

const stillOn = (archive.powiazane || []).filter((p) => Date.parse(p.stop) > now);
const freshRelated = epg.items
  .filter((i) => i.kind === 'powiazane' && i.stop > now && i.start < now + RELATED_DAYS * 864e5)
  .map((i) => ({
    title: i.title, channel: channelDisplay(i.channel), start: toWarsawIso(i.start), stop: toWarsawIso(i.stop),
    category: i.category || null, year: i.year || null,
  }));
// Gdy odpowiedział tylko jeden plik epg.ovh, wcześniej znalezione powiązane emisje zostają.
const powiazane = !epg.ok ? stillOn
  : epg.complete ? freshRelated
  : [...freshRelated, ...stillOn.filter((p) => !freshRelated.some((f) => f.channel === p.channel && f.start === p.start))]
      .sort((x, y) => Date.parse(x.start) - Date.parse(y.start));

const data = {
  version: 1,
  // Gdy program się nie pobrał, zostawiamy starą datę: strona pokaże, że dane mogą być nieaktualne.
  generatedAt: epg.ok ? toWarsawIso(now) : (archive.generatedAt || null),
  sources: {
    'epg.ovh': { ok: epg.ok, checkedAt: toWarsawIso(now), url: 'https://epg.ovh/', found: epg.items.filter((i) => i.kind === 'film').length, ...(epg.complete ? {} : { error: epg.errors.join('; ') }) },
  },
  emisje,
  powiazane,
};

await mkdir(dirname(OUT), { recursive: true });
await writeFile(OUT, JSON.stringify(data, null, 2) + '\n');

const future = emisje.filter((e) => Date.parse(e.stop) > now);
console.log(`Zapisano ${OUT}`);
console.log(`epg.ovh: ${epg.complete ? 'OK' : epg.ok ? 'tylko część plików' : 'BŁĄD'} · ręczne: ${manual.ok ? `${manual.items.length} w pliku` : `BŁĘDY (${manual.errors.length}), plik pominięty`}`);
console.log(`Emisje w archiwum: ${emisje.length}, nadchodzące: ${future.length}, powiązane: ${powiazane.length}`);
for (const e of future) console.log(`  → ${e.start}  ${e.channel}  [${e.sources.join(', ')}]`);
if (!epg.complete || !manual.ok) process.exitCode = 1;
