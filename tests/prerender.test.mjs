import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { prerender } from '../scripts/lib/prerender.mjs';
import { sourceText, updatedSentence, normalize } from '../site/shared/core.js';

// Prawdziwy index.html: gdy ktoś zmieni w nim znacznik, z którego korzysta prerender, test to wyłapie.
const html = await readFile(new URL('../site/index.html', import.meta.url), 'utf8');
const at = (s) => Date.parse(s);
const raw = {
  generatedAt: '2026-12-03T14:06:00+01:00',
  sources: { 'epg.ovh': { ok: true } },
  emisje: [
    { id: 'a', channel: 'Novela TV', start: '2026-11-30T16:00:00+01:00', stop: '2026-11-30T18:40:00+01:00', sources: ['epg.ovh'] },
    { id: 'b', channel: 'Novela TV', start: '2026-12-10T16:00:00+01:00', stop: '2026-12-10T18:40:00+01:00', sources: ['reczne'] },
    { id: 'c', channel: 'TVP1', start: '2026-12-24T20:00:00+01:00', stop: '2026-12-24T22:30:00+01:00', sources: ['epg.ovh'], stopEstimated: true },
    { id: 'd', channel: 'TVP Polonia', start: '2026-12-24T21:00:00+01:00', stop: '2026-12-24T23:30:00+01:00', sources: ['epg.ovh'] },
  ],
  powiazane: [],
};
const meta = (out, key) => new RegExp(`<meta ${key} content="([^"]*)">`).exec(out)?.[1];
const inner = (out, attr) => new RegExp(`<([a-z0-9]+)\\b[^>]*\\s${attr}(?=[\\s=>])[^>]*>([\\s\\S]*?)</\\1>`).exec(out)?.[2];
const tagOf = (out, attr) => new RegExp(`<[a-z0-9]+\\b[^>]*\\s${attr}(?=[\\s=>])[^>]*>`).exec(out)?.[0];
const ldOf = (out) => JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(out)[1]);

test('najbliższa emisja: opis, odpowiedź i listy w HTML, pełne daty bez „dziś”', () => {
  const out = prerender(html, raw, at('2026-12-03T14:10:00+01:00'));
  const desc = meta(out, 'name="description"');
  assert.match(desc, /najbliższa emisja czwartek, 10 grudnia 2026, 16:00, Novela TV/);
  assert.equal(meta(out, 'property="og:description"'), desc);
  assert.equal(meta(out, 'name="twitter:description"'), desc);
  // \p{L} zamiast \b: \b nie uznaje „ś” za literę.
  assert.doesNotMatch(out.replace(/<script[\s\S]*?<\/script>/g, ''), /(?<!\p{L})(dziś|jutro|za \d+ dni)(?!\p{L})/iu);
  assert.match(html, /(?<!\p{L})dziś(?!\p{L})/u, 'kontrola: wzorzec łapie „dziś” w opisie przed podmianą');

  assert.equal(inner(out, 'data-head'), 'Najbliższa emisja');
  assert.match(inner(out, 'data-detail'), /10 grudnia 2026<br><strong>16:00, Novela TV<\/strong>/);
  assert.match(tagOf(out, 'data-hint'), /\shidden>/);

  const leaves = inner(out, 'data-leaves');
  assert.equal(leaves.match(/<li /g).length, 3);
  assert.match(leaves, /czwartek, 24 grudnia 2026, 21:00, TVP Polonia/);
  assert.match(leaves, /class="leaf is-red leaf--same-day"/, 'druga emisja w Wigilię dokleja się do pierwszej');
  assert.match(leaves, /wg epg\.ovh, koniec szacunkowy/);
  assert.match(tagOf(out, 'data-leaves-empty'), /\shidden>/);

  assert.match(inner(out, 'data-stubs-list'), /30 listopada<\/span><span class="stub__rest">poniedziałek, 16:00, Novela TV/);
  assert.equal(inner(out, 'data-updated'), 'Ostatnia aktualizacja programu TV: czwartek, 3 grudnia, 14:06.');
});

test('dane strukturalne: serwis, strona i film z emisjami', () => {
  const out = prerender(html, raw, at('2026-12-03T14:10:00+01:00'));
  const graph = ldOf(out)['@graph'];
  const types = graph.map((n) => n['@type']);
  assert.deepEqual(types, ['WebSite', ['WebPage', 'FAQPage'], 'Movie']);
  assert.equal(graph[0].name, 'Czy leci Znachor?');
  assert.equal(graph[1].name, /<title>([^<]*)<\/title>/.exec(out)[1]);
  const film = graph[2];
  assert.equal(film.director.name, 'Jerzy Hoffman');
  assert.deepEqual(film.publication.map((p) => [p.startDate, p.publishedOn.name]), [
    ['2026-12-10T16:00:00+01:00', 'Novela TV'],
    ['2026-12-24T20:00:00+01:00', 'TVP1'],
    ['2026-12-24T21:00:00+01:00', 'TVP Polonia'],
  ]);
});

test('bez emisji w programie: „Na razie nie leci”, ostatnia emisja i wskazówka', () => {
  const out = prerender(html, raw, at('2026-12-26T12:00:00+01:00'));
  assert.match(meta(out, 'name="description"'), /na razie nie ma w programie TV\. Ostatnio leciał w czwartek, 24 grudnia 2026, na kanale TVP Polonia\./);
  assert.equal(inner(out, 'data-head'), 'Na razie nie leci.');
  assert.doesNotMatch(tagOf(out, 'data-hint'), /\shidden/);
  assert.equal(inner(out, 'data-leaves'), '');
  assert.doesNotMatch(tagOf(out, 'data-leaves-empty'), /\shidden/);
  assert.equal(ldOf(out)['@graph'][2].publication, undefined);
});

test('znaki specjalne w nazwie kanału nie psują HTML ani JSON', () => {
  const evil = { ...raw, emisje: [{ id: 'x', channel: 'A&B "TV" </script>', start: '2026-12-10T16:00:00+01:00', stop: '2026-12-10T18:00:00+01:00' }] };
  const out = prerender(html, evil, at('2026-12-03T14:10:00+01:00'));
  assert.match(meta(out, 'name="description"'), /A&amp;B &quot;TV&quot; &lt;\/script&gt;/);
  assert.equal(out.match(/<\/script>/g).length, html.match(/<\/script>/g).length + 1);
  assert.equal(ldOf(out)['@graph'][2].publication[0].publishedOn.name, 'A&B "TV" </script>');
});

test('drugie przejście podmienia dane strukturalne, zamiast dopisywać kolejne', () => {
  const once = prerender(html, raw, at('2026-12-03T14:10:00+01:00'));
  const twice = prerender(once, raw, at('2026-12-03T14:10:00+01:00'));
  assert.equal(twice, once);
});

test('wspólne zdania z core.js', () => {
  assert.equal(sourceText({ sources: ['epg.ovh', 'reczne'] }), 'wg epg.ovh i programu nadawcy');
  assert.equal(sourceText({}), 'wg programu TV');
  assert.equal(updatedSentence(normalize({})), null);
  assert.match(updatedSentence(normalize({ generatedAt: '2026-12-03T14:06:00+01:00', sources: { 'epg.ovh': { ok: false } } })), /Tym razem nie odpowiedziało: epg\.ovh\./);
});

test('ostatnie emisje w HTML: pierwsza strona, a przyciski czekają na skrypt', () => {
  const now = at('2026-12-29T12:00:00+01:00');
  const emisje = Array.from({ length: 12 }, (_, i) => {
    const start = now - (i + 1) * 24 * 3600e3;
    return { id: `e${i}`, channel: `Kanał ${i + 1}`, start: new Date(start).toISOString(), stop: new Date(start + 150 * 60e3).toISOString(), sources: ['reczne'] };
  });
  const out = prerender(html, { ...raw, emisje }, now);
  const stubs = inner(out, 'data-stubs-list');
  assert.equal(stubs.match(/<li /g).length, 10);
  assert.match(stubs, /Kanał 1<[\s\S]*Kanał 10</);
  assert.match(tagOf(out, 'data-pager'), /\shidden>/);
});
