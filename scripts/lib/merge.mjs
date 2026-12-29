// Łączenie świeżych wyników ze źródeł z archiwum emisji.

import { channelKey, channelDisplay } from './channels.mjs';
import { toWarsawIso } from './time.mjs';

const MIN = 60_000;
// Ta sama emisja w dwóch źródłach (albo dwa razy w pliku ręcznym) może różnić się godziną: nadawca przesunął
// program, ktoś wpisał starą godzinę. Okno jest krótsze niż sam film (128 min), więc dwie prawdziwe emisje
// na jednym kanale, np. popołudniowa i nocna powtórka, nigdy się w nim nie spotkają.
const SAME_AIRING_TOLERANCE = 90 * MIN;
const ESTIMATED_LENGTH = 150 * MIN;          // 128 min filmu + reklamy, gdy źródło nie podaje końca
const KEEP_PAST_DAYS = 400;

const idFor = (channel, startMs) =>
  `${channelKey(channel).toLowerCase()}-${toWarsawIso(startMs).slice(0, 16).replace(/[-:]/g, '')}`;

/**
 * @param {object[]} archive  dotychczasowe emisje (z pliku JSON)
 * @param {{source:string, ok:boolean, complete?:boolean, items:{channel:string,start:number,stop?:number}[]}[]} results
 *   complete: false, gdy źródło odpowiedziało tylko częściowo (np. jeden z dwóch plików epg.ovh): jego pozycje
 *   wchodzą, ale brak emisji w nich nie kasuje jej z archiwum.
 * @param {number} now
 */
export function mergeEmisje(archive, results, now) {
  const okSources = new Set(results.filter((r) => r.ok && r.complete !== false).map((r) => r.source));

  // 1. Świeże pozycje, scalone między źródłami.
  const fresh = [];
  for (const r of results.filter((x) => x.ok)) {
    for (const it of r.items) {
      const key = channelKey(it.channel);
      const twin = fresh.find((f) => f.key === key && Math.abs(f.start - it.start) <= SAME_AIRING_TOLERANCE);
      if (twin) {
        twin.sources.add(r.source);
        if (it.stop && twin.stopEstimated) { twin.start = it.start; twin.stop = it.stop; twin.stopEstimated = false; }
        if (r.source === 'epg.ovh') twin.channelName = it.channel;
      } else {
        fresh.push({
          key, channelName: it.channel, start: it.start,
          stop: it.stop && it.stop > it.start ? it.stop : it.start + ESTIMATED_LENGTH,
          stopEstimated: !(it.stop && it.stop > it.start),
          sources: new Set([r.source]),
        });
      }
    }
  }

  // 2. Archiwum: przeszłość zostaje; przyszłość tylko wtedy, gdy źródło, które ją podało, jej nie wycofało.
  const kept = [];
  for (const a of archive) {
    const start = Date.parse(a.start);
    const stop = Date.parse(a.stop);
    if (!Number.isFinite(start)) continue;
    const key = channelKey(a.channel);
    const twin = fresh.find((f) => f.key === key && Math.abs(f.start - start) <= SAME_AIRING_TOLERANCE);
    if (twin) {
      // Godziny potwierdzone wcześniej przez epg.ovh zostają, gdy emisja już się skończyła (dla minionych dni źródło
      // oddaje starszą wersję programu, a potem żadnej) albo gdy epg.ovh nie odpowiada, a zna je tylko plik ręczny.
      const confirmed = (a.sources || []).includes('epg.ovh') && !a.stopEstimated && Number.isFinite(stop);
      if (confirmed && (stop <= now || (!okSources.has('epg.ovh') && !twin.sources.has('epg.ovh')))) {
        twin.start = start; twin.stop = stop; twin.stopEstimated = false;
      }
      twin.firstSeen = a.firstSeen;
      twin.sources = new Set([...twin.sources, ...(a.sources || [])]);
      continue;
    }
    if (stop <= now) {
      if (now - stop <= KEEP_PAST_DAYS * 24 * 60 * MIN) kept.push(a);
      continue;
    }
    const reportedByWorkingSource = (a.sources || []).some((s) => okSources.has(s));
    if (!reportedByWorkingSource) kept.push(a); // źródło dziś nie działa: nie kasujemy na ślepo
  }

  // 3. Archiwum mogło już mieć dwie pozycje tej samej emisji: zostaje pierwsza.
  const unique = [];
  for (const a of kept) {
    const key = channelKey(a.channel);
    const start = Date.parse(a.start);
    if (unique.some((u) => u.key === key && Math.abs(u.start - start) <= SAME_AIRING_TOLERANCE)) continue;
    unique.push({ key, start, a });
  }

  const nowIso = toWarsawIso(now);
  const merged = [
    ...unique.map((u) => u.a),
    ...fresh.map((f) => ({
      id: idFor(f.channelName, f.start),
      channel: channelDisplay(f.channelName),
      start: toWarsawIso(f.start),
      stop: toWarsawIso(f.stop),
      stopEstimated: f.stopEstimated,
      sources: [...f.sources].sort(),
      firstSeen: f.firstSeen || nowIso,
      lastSeen: nowIso,
    })),
  ];
  merged.sort((x, y) => Date.parse(x.start) - Date.parse(y.start));
  return merged;
}
