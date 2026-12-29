import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { scanXmltv, combineEpg, fetchEpgWithRetry, RETRY_PAUSES } from '../scripts/lib/epg.mjs';
import { readFile } from 'node:fs/promises';
import { parseReczne } from '../scripts/lib/reczne.mjs';
import { mergeEmisje } from '../scripts/lib/merge.mjs';
import { classify } from '../scripts/lib/match.mjs';
import { channelKey, channelDisplay } from '../scripts/lib/channels.mjs';

const prog = (o) => `<programme start="${o.start}" stop="${o.stop}" channel="${o.ch}">
  <title lang="pl">${o.title}</title>${o.desc ? `<desc lang="pl">${o.desc}</desc>` : ''}
  ${o.dir ? `<credits><director>${o.dir}</director></credits>` : ''}${o.year ? `<date>${o.year}</date>` : ''}
  ${o.cat ? `<category lang="pl">${o.cat}</category>` : ''}
</programme>`;

const XML = `<?xml version="1.0"?><tv><channel id="NOVELA TV"><display-name>Novela TV</display-name></channel>
${prog({ start: '20261130160000 +0100', stop: '20261130184000 +0100', ch: 'NOVELA TV', title: 'Znachor', dir: 'Jerzy Hoffman', year: '1981', desc: 'Profesor Rafał Wilczur (Jerzy Bińczycki)…' })}
${prog({ start: '20261202190000 +0100', stop: '20261202191500 +0100', ch: 'TVP Historia', title: 'Znachor - tajemnice filmowego planu', year: '2014', cat: 'reportaż' })}
${prog({ start: '20261203100000 +0100', stop: '20261203113000 +0100', ch: 'Kino Polska', title: 'Znachor', dir: 'Michał Waszyński', year: '1937' })}
${prog({ start: '20261204200000 +0100', stop: '20261204220000 +0100', ch: 'Polsat', title: 'Znachor', dir: 'Michał Gazda', year: '2023' })}
${prog({ start: '20261205200000 +0100', stop: '20261205220000 +0100', ch: 'TVN', title: 'Znachorka', year: '2019' })}
${prog({ start: '20261206200000 +0100', stop: '20261206220000 +0100', ch: 'TVP2', title: 'Znachor &amp; spółka?', year: '' })}
${prog({ start: '20261207200000 +0100', stop: '20261207223000 +0100', ch: 'TVP1', title: 'Znachor', year: '1982', desc: 'Antoni Kosiba…' })}
${prog({ start: '20261208200000 +0100', stop: '20261208220000 +0100', ch: 'TVP1', title: 'Kevin sam w domu', year: '1990' })}
</tv>`;

test('XMLTV: wybiera tylko Znachora z 1981 i odkłada reportaż jako powiązany', async () => {
  // Strumień w małych kawałkach, żeby sprawdzić sklejanie pozycji.
  const chunks = XML.match(/[\s\S]{1,57}/g);
  const found = await scanXmltv(Readable.from(chunks));
  const films = found.filter((f) => f.kind === 'film');
  const related = found.filter((f) => f.kind === 'powiazane');
  assert.deepEqual(films.map((f) => f.channel), ['NOVELA TV', 'TVP1']);
  assert.deepEqual(related.map((f) => f.title), ['Znachor - tajemnice filmowego planu', 'Znachor & spółka?']);
});

test('klasyfikacja: sam tytuł bez metadanych nie wystarcza', () => {
  assert.equal(classify({ title: 'Znachor', year: '', directors: [], desc: '' }), null);
  assert.equal(classify({ title: 'Znachor cz. 1', year: '1981' }), 'film');
  assert.equal(classify({ title: 'Znachorka', year: '1981' }), null);
});

test('nazwy kanałów: ten sam klucz dla wariantów zapisu', () => {
  assert.equal(channelKey('NOVELA TV'), channelKey('Novela tv'));
  assert.equal(channelKey('PL: TVP 1 HD'), channelKey('TVP1'));
  assert.equal(channelDisplay('NOVELA TV'), 'Novela TV');
  assert.equal(channelDisplay('Ale Kino+'), 'Ale Kino+');
  assert.equal(channelDisplay('FILMBOX+ One'), 'FilmBox+ One');
  assert.equal(channelKey('FilmBox+ One HD'), channelKey('FILMBOX ONE'));
  assert.equal(channelDisplay('Tele5 HD'), 'Tele 5');
});

test('scalanie: emisja z epg.ovh i z pliku ręcznego to jedna pozycja z końcem z epg.ovh', () => {
  const t = Date.parse('2026-12-10T16:00:00+01:00');
  const now = Date.parse('2026-12-02T19:00:00+01:00');
  const merged = mergeEmisje([], [
    { source: 'epg.ovh', ok: true, items: [{ channel: 'NOVELA TV', start: t + 5 * 60e3, stop: t + 160 * 60e3 }] },
    { source: 'reczne', ok: true, items: [{ channel: 'Novela tv', start: t }] },
  ], now);
  assert.equal(merged.length, 1);
  assert.deepEqual(merged[0].sources, ['epg.ovh', 'reczne']);
  assert.equal(merged[0].stopEstimated, false);
  assert.equal(merged[0].channel, 'Novela TV');
});

test('scalanie: przeszłość zostaje w archiwum, odwołana przyszła emisja znika', () => {
  const now = Date.parse('2026-12-05T12:00:00+01:00');
  const archive = [
    { id: 'old', channel: 'Novela TV', start: '2026-11-30T16:00:00+01:00', stop: '2026-11-30T18:40:00+01:00', sources: ['epg.ovh'], firstSeen: 'x' },
    { id: 'gone', channel: 'TVP1', start: '2026-12-08T20:00:00+01:00', stop: '2026-12-08T22:30:00+01:00', sources: ['reczne'], firstSeen: 'x' },
    { id: 'kept', channel: 'TVP2', start: '2026-12-09T20:00:00+01:00', stop: '2026-12-09T22:30:00+01:00', sources: ['epg.ovh'], firstSeen: 'x' },
  ];
  const merged = mergeEmisje(archive, [
    { source: 'epg.ovh', ok: false, items: [] },
    { source: 'reczne', ok: true, items: [] },
  ], now);
  assert.deepEqual(merged.map((m) => m.id), ['old', 'kept']);
});

test('scalanie: przy błędzie w pliku ręcznym jego wcześniejsze emisje zostają', () => {
  const now = Date.parse('2026-12-05T12:00:00+01:00');
  const archive = [
    { id: 'reczna', channel: 'TVP1', start: '2026-12-24T20:00:00+01:00', stop: '2026-12-24T22:30:00+01:00', sources: ['reczne'], firstSeen: 'x' },
  ];
  const merged = mergeEmisje(archive, [
    { source: 'epg.ovh', ok: true, items: [] },
    { source: 'reczne', ok: false, items: [] },
  ], now);
  assert.deepEqual(merged.map((m) => m.id), ['reczna']);
});

test('nazwy kanałów: skróty i stare nazwy znanych stacji dają ten sam klucz', () => {
  assert.equal(channelKey('Stopklatka TV'), channelKey('Stopklatka'));
  assert.equal(channelKey('Novela'), channelKey('NOVELA TV HD'));
  assert.equal(channelKey('Polsat Cafe'), channelKey('Polsat Café'));
  assert.equal(channelKey('TVN Fabula'), channelKey('TVN Fabuła'));
  assert.equal(channelKey('WP TV'), channelKey('WP'));
  assert.notEqual(channelKey('TVP1'), channelKey('TVP Polonia'));
  assert.notEqual(channelKey('Polsat'), channelKey('Polsat 2'));
  assert.equal(channelDisplay('Novela'), 'Novela TV');
  assert.equal(channelDisplay('Stopklatka TV'), 'Stopklatka');
  assert.equal(channelKey('Antena'), channelKey('Antena HD'));
  assert.equal(channelDisplay('Antena'), 'Antena HD');
});

test('scalanie: ten sam wiersz dwa razy w pliku ręcznym daje jedną emisję', () => {
  const now = Date.parse('2026-12-03T12:00:00+01:00');
  const { items, errors } = parseReczne('2026-12-10 16:00 | Novela TV\n10.12.2026 16:00 | NOVELA TV\n2026-12-10 16:00 | Novela', now);
  assert.deepEqual(errors, []);
  assert.equal(items.length, 3);
  const merged = mergeEmisje([], [{ source: 'epg.ovh', ok: true, items: [] }, { source: 'reczne', ok: true, items }], now);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].channel, 'Novela TV');
});

test('scalanie: ręczna godzina różna od epg.ovh to wciąż jedna emisja, z godziną z epg.ovh', () => {
  const now = Date.parse('2026-12-03T12:00:00+01:00');
  const t = Date.parse('2026-12-10T16:00:00+01:00');
  const merged = mergeEmisje([], [
    { source: 'epg.ovh', ok: true, items: [{ channel: 'Novela TV', start: t + 60 * 60e3, stop: t + 215 * 60e3 }] },
    { source: 'reczne', ok: true, items: [{ channel: 'Novela TV', start: t }] },
  ], now);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].start, '2026-12-10T17:00:00+01:00');
  assert.deepEqual(merged[0].sources, ['epg.ovh', 'reczne']);
});

test('scalanie: jednego dnia kilka emisji zostaje osobno (inne kanały i nocna powtórka)', () => {
  const now = Date.parse('2026-12-03T12:00:00+01:00');
  const { items } = parseReczne([
    '2026-12-24 12:00 | TVP1',
    '2026-12-24 20:00 | TVP Polonia',
    '2026-12-24 20:00 | Novela TV',
    '2026-12-24 23:30 | Novela TV',
  ].join('\n'), now);
  const merged = mergeEmisje([], [{ source: 'epg.ovh', ok: true, items: [] }, { source: 'reczne', ok: true, items }], now);
  assert.deepEqual(merged.map((m) => `${m.start.slice(11, 16)} ${m.channel}`),
    ['12:00 TVP1', '20:00 TVP Polonia', '20:00 Novela TV', '23:30 Novela TV']);
  assert.equal(new Set(merged.map((m) => m.id)).size, 4);
});

test('scalanie: podwójna pozycja w archiwum zostaje jedna', () => {
  const now = Date.parse('2026-12-05T12:00:00+01:00');
  const archive = [
    { id: 'a', channel: 'Novela TV', start: '2026-11-30T16:00:00+01:00', stop: '2026-11-30T18:40:00+01:00', sources: ['epg.ovh'], firstSeen: 'x' },
    { id: 'b', channel: 'Novela', start: '2026-11-30T16:05:00+01:00', stop: '2026-11-30T18:35:00+01:00', sources: ['reczne'], firstSeen: 'x' },
  ];
  const merged = mergeEmisje(archive, [{ source: 'epg.ovh', ok: false, items: [] }, { source: 'reczne', ok: true, items: [] }], now);
  assert.deepEqual(merged.map((m) => m.id), ['a']);
});

const NOW = Date.parse('2026-12-03T12:00:00+01:00');
const iso = (ms) => new Date(ms).toISOString();

test('plik ręczny: oba zapisy daty, koniec opcjonalny, komentarze pomijane', () => {
  const { items, errors } = parseReczne(`# komentarz

2026-12-24 20:00 | TVP1
  24.12.2026 20.00|Novela TV|22:30
2026-03-29 20:00 | TVP2
`, NOW);
  assert.deepEqual(errors, []);
  assert.equal(items.length, 3);
  assert.equal(iso(items[0].start), '2026-12-24T19:00:00.000Z');
  assert.equal(items[0].stop, undefined);
  assert.equal(items[1].channel, 'Novela TV');
  assert.equal(iso(items[1].stop), '2026-12-24T21:30:00.000Z');
  assert.equal(iso(items[2].start), '2026-03-29T18:00:00.000Z', 'czas letni od 29 marca');
});

test('plik ręczny: koniec po północy to następny dzień', () => {
  const { items, errors } = parseReczne('2026-12-31 23:00 | Polsat | 01:30', NOW);
  assert.deepEqual(errors, []);
  assert.equal(iso(items[0].stop), '2027-01-01T00:30:00.000Z');
});

test('plik ręczny: błędy podają numer wiersza i nie przepuszczają złych dat', () => {
  const { items, errors } = parseReczne(`2026-12-24 20:00 | TVP1
2026-02-30 20:00 | TVP1
24/12/2026 20:00 | TVP1
2026-12-24 20:00
2026-12-24 20:00 |
2062-12-24 20:00 | TVP1
2026-12-24 20:00 | TVP1 | 20:30
2026-12-24 20:00 | TVP1 | 22`, NOW);
  assert.equal(items.length, 1);
  assert.equal(errors.length, 7);
  assert.match(errors[0], /^wiersz 2: /);
  assert.match(errors[4], /^wiersz 6: .*literówka/);
});

test('plik emisje-reczne.txt w repozytorium nie ma błędów', async () => {
  const text = await readFile(new URL('../emisje-reczne.txt', import.meta.url), 'utf8');
  const { errors } = parseReczne(text);
  assert.deepEqual(errors, [], `Popraw emisje-reczne.txt:\n${errors.join('\n')}`);
});

test('epg.ovh: dwa pliki dają jedną listę, wspólna pozycja liczy się raz', () => {
  const t = Date.parse('2026-12-24T10:15:00+01:00');
  const plar = { url: 'plar.xml', ok: true, items: [{ kind: 'film', channel: 'TVP Kultura', start: t, stop: t + 140 * 60e3 }] };
  const pl = { url: 'pl.xml', ok: true, items: [
    { kind: 'film', channel: 'TVP Kultura', start: t, stop: t + 140 * 60e3 },
    { kind: 'film', channel: 'TVP Kultura 2', start: t, stop: t + 130 * 60e3 },
    { kind: 'powiazane', channel: 'Polsat 2', start: t + 36e5 * 36, stop: t + 36e5 * 39 },
  ] };
  const epg = combineEpg([plar, pl]);
  assert.equal(epg.ok, true);
  assert.equal(epg.complete, true);
  assert.deepEqual(epg.items.map((i) => i.channel), ['TVP Kultura', 'TVP Kultura 2', 'Polsat 2']);
});

test('epg.ovh: gdy odpowie tylko jeden plik, jego emisje wchodzą, a nic nie znika z archiwum', () => {
  const now = Date.parse('2026-12-21T12:00:00+01:00');
  const t = Date.parse('2026-12-25T13:55:00+01:00');
  const epg = combineEpg([
    { url: 'plar.xml', ok: true, items: [{ kind: 'film', channel: 'TVN', start: t, stop: t + 165 * 60e3 }] },
    { url: 'pl.xml', ok: false, error: 'fetch failed' },
  ]);
  assert.equal(epg.ok, true);
  assert.equal(epg.complete, false);
  assert.deepEqual(epg.errors, ['pl.xml: fetch failed']);
  const archive = [
    { id: 'tylko-w-pl', channel: 'TVP Seriale', start: '2026-12-25T21:30:00+01:00', stop: '2026-12-25T23:50:00+01:00', sources: ['epg.ovh'], firstSeen: 'x' },
  ];
  const merged = mergeEmisje(archive, [{ source: 'epg.ovh', ok: epg.ok, complete: epg.complete, items: epg.items }], now);
  assert.deepEqual(merged.map((m) => m.channel), ['TVN', 'TVP Seriale']);
});

test('epg.ovh: oba pliki odpowiedziały, a emisji już nie ma — znika z archiwum', () => {
  const now = Date.parse('2026-12-21T12:00:00+01:00');
  const archive = [
    { id: 'odwolana', channel: 'TVP Seriale', start: '2026-12-25T21:30:00+01:00', stop: '2026-12-25T23:50:00+01:00', sources: ['epg.ovh'], firstSeen: 'x' },
  ];
  const epg = combineEpg([{ url: 'plar.xml', ok: true, items: [] }, { url: 'pl.xml', ok: true, items: [] }]);
  assert.deepEqual(mergeEmisje(archive, [{ source: 'epg.ovh', ok: epg.ok, complete: epg.complete, items: epg.items }], now), []);
});

test('epg.ovh: gdy nie odpowie, plik ręczny nie cofa godzin, które wcześniej potwierdził', () => {
  const now = Date.parse('2026-12-25T12:19:00+01:00');
  const at = (iso) => Date.parse(iso);
  const both = ['epg.ovh', 'reczne'];
  const archive = [
    { id: 'a', channel: 'TVC', start: '2026-12-25T20:50:00+01:00', stop: '2026-12-25T23:15:00+01:00', stopEstimated: false, sources: both, firstSeen: 'x' },
    { id: 'b', channel: 'TVP Kultura', start: '2026-12-26T14:25:00+01:00', stop: '2026-12-26T16:40:00+01:00', stopEstimated: false, sources: both, firstSeen: 'x' },
    { id: 'c', channel: 'Zoom TV', start: '2026-12-31T17:45:00+01:00', stop: '2026-12-31T20:15:00+01:00', stopEstimated: true, sources: ['reczne'], firstSeen: 'x' },
  ];
  const reczne = { source: 'reczne', ok: true, items: [
    { channel: 'TVC', start: at('2026-12-25T20:45:00+01:00'), stop: at('2026-12-25T23:20:00+01:00') },
    { channel: 'TVP Kultura', start: at('2026-12-26T14:20:00+01:00') },
    { channel: 'Zoom TV', start: at('2026-12-31T17:55:00+01:00') },
  ] };
  const hours = (list) => list.map((m) => [m.channel, m.start.slice(11, 16), m.stop.slice(11, 16), m.stopEstimated]);
  // Zoom TV zna tylko plik ręczny, więc jego poprawka wchodzi także w czasie awarii.
  const expected = [['TVC', '20:50', '23:15', false], ['TVP Kultura', '14:25', '16:40', false], ['Zoom TV', '17:55', '20:25', true]];
  assert.deepEqual(hours(mergeEmisje(archive, [{ source: 'epg.ovh', ok: false, complete: false, items: [] }, reczne], now)), expected);
  assert.deepEqual(hours(mergeEmisje(archive, [{ source: 'epg.ovh', ok: true, complete: false, items: [] }, reczne], now)), expected);
  // Gdy źródło odpowie, liczy się jego nowa godzina, a nie archiwum.
  const moved = { source: 'epg.ovh', ok: true, complete: true, items: [{ channel: 'TVC', start: at('2026-12-25T21:00:00+01:00'), stop: at('2026-12-25T23:25:00+01:00') }] };
  assert.deepEqual(hours(mergeEmisje(archive, [moved, reczne], now))[0], ['TVC', '21:00', '23:25', false]);
});

test('po emisji jej potwierdzone godziny już się nie zmieniają', () => {
  const at = (iso) => Date.parse(iso);
  const both = ['epg.ovh', 'reczne'];
  const archive = [
    { id: 'a', channel: 'TVC', start: '2026-12-25T20:50:00+01:00', stop: '2026-12-25T23:15:00+01:00', stopEstimated: false, sources: both, firstSeen: 'x' },
    { id: 'b', channel: 'TVP Kultura 2', start: '2026-12-26T14:25:00+01:00', stop: '2026-12-26T16:35:00+01:00', stopEstimated: false, sources: both, firstSeen: 'x' },
    { id: 'c', channel: 'Novela TV', start: '2026-12-28T16:00:00+01:00', stop: '2026-12-28T18:30:00+01:00', stopEstimated: true, sources: ['reczne'], firstSeen: 'x' },
  ];
  // epg.ovh działa, ale TVC podaje w starszej wersji, a TVP Kultury 2 już wcale.
  const results = [
    { source: 'epg.ovh', ok: true, complete: true, items: [
      { channel: 'TVC', start: at('2026-12-25T20:45:00+01:00'), stop: at('2026-12-25T23:20:00+01:00') },
      { channel: 'NOVELA TV', start: at('2026-12-28T16:00:00+01:00'), stop: at('2026-12-28T18:35:00+01:00') },
    ] },
    { source: 'reczne', ok: true, items: [
      { channel: 'TVC', start: at('2026-12-25T20:45:00+01:00'), stop: at('2026-12-25T23:20:00+01:00') },
      { channel: 'TVP Kultura 2', start: at('2026-12-26T14:20:00+01:00') },
      { channel: 'Novela TV', start: at('2026-12-28T16:00:00+01:00') },
    ] },
  ];
  const hours = mergeEmisje(archive, results, at('2026-12-29T09:00:00+01:00')).map((m) => [m.channel, m.start.slice(11, 16), m.stop.slice(11, 16), m.stopEstimated]);
  assert.deepEqual(hours, [['TVC', '20:50', '23:15', false], ['TVP Kultura 2', '14:25', '16:35', false],
    ['Novela TV', '16:00', '18:35', false]], 'szacunkowy koniec można jeszcze uzupełnić');
});

test('epg.ovh: po nieudanej próbie skrypt czeka i próbuje dalej', async () => {
  const slept = [], logs = [];
  let calls = 0;
  const items = await fetchEpgWithRetry('pl.xml', {
    fetchOnce: async () => {
      calls += 1;
      if (calls < 3) throw new TypeError('fetch failed', { cause: { code: 'ETIMEDOUT' } });
      return ['emisja'];
    },
    sleep: async (ms) => { slept.push(ms); },
    log: (line) => logs.push(line),
  });
  assert.deepEqual(items, ['emisja']);
  assert.deepEqual(slept, RETRY_PAUSES.slice(0, 2));
  assert.equal(logs.length, 2);
  assert.match(logs[0], /próba 1 z 4 nieudana \(fetch failed, ETIMEDOUT\), następna za 15 s/);
});

test('epg.ovh: udana pierwsza próba nie czeka, a po ostatniej nieudanej jest błąd z powodem', async () => {
  const slept = [];
  const opts = { sleep: async (ms) => { slept.push(ms); }, log: () => {} };
  assert.deepEqual(await fetchEpgWithRetry('pl.xml', { ...opts, fetchOnce: async () => [] }), []);
  assert.deepEqual(slept, []);

  let calls = 0;
  await assert.rejects(
    fetchEpgWithRetry('pl.xml', { ...opts, fetchOnce: async () => { calls += 1; throw new Error('HTTP 503'); } }),
    /HTTP 503/,
  );
  assert.equal(calls, RETRY_PAUSES.length + 1);
  assert.deepEqual(slept, RETRY_PAUSES);
});
