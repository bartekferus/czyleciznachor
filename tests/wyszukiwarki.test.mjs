import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { prerender, sitemap } from '../scripts/lib/prerender.mjs';
import { normalize, computeState, faq, occasion, pageTitle } from '../site/shared/core.js';

// To, co czytają wyszukiwarki: tytuł z najbliższą emisją, pytania z odpowiedziami, mapa strony, klucz IndexNow.
const html = await readFile(new URL('../site/index.html', import.meta.url), 'utf8');
const at = (s) => Date.parse(s);
const raw = {
  generatedAt: '2026-12-03T14:06:00+01:00',
  sources: { 'epg.ovh': { ok: true } },
  emisje: [
    { id: 'a', channel: 'Novela TV', start: '2026-11-30T16:00:00+01:00', stop: '2026-11-30T18:40:00+01:00', firstSeen: '2026-11-28T10:00:00+01:00' },
    { id: 'b', channel: 'Novela TV', start: '2026-12-10T16:00:00+01:00', stop: '2026-12-10T18:40:00+01:00', firstSeen: '2026-12-03T14:06:00+01:00' },
    { id: 'c', channel: 'TVP1', start: '2026-12-24T20:00:00+01:00', stop: '2026-12-24T22:30:00+01:00', firstSeen: '2026-12-05T08:00:00+01:00' },
    { id: 'd', channel: 'TVP Polonia', start: '2026-12-24T21:00:00+01:00', stop: '2026-12-24T23:30:00+01:00' },
  ],
  powiazane: [],
};
const plain = (s) => s.replace(/ /g, ' ').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const titleOf = (out) => /<title>([^<]*)<\/title>/.exec(out)[1];
const faqOf = (out) => [...out.matchAll(/<summary><h3>([^<]*)<\/h3>[\s\S]*?<\/summary><p>([^<]*)<\/p>/g)].map((m) => ({ q: plain(m[1]), a: plain(m[2]) }));
const ldOf = (out) => JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(out)[1]);

test('tytuł: „Kiedy leci Znachor w TV?” z najbliższą emisją albo bez niej', () => {
  assert.equal(titleOf(prerender(html, raw, at('2026-12-03T14:10:00+01:00'))), 'Kiedy leci Znachor w TV? Najbliżej 10 grudnia, Novela TV');
  assert.equal(titleOf(prerender(html, raw, at('2026-12-26T12:00:00+01:00'))), 'Kiedy leci Znachor w TV? Kalendarz emisji „Znachora” (1981)');
  // Emisja w kolejnym roku dostaje rok.
  const st = computeState(normalize(raw), at('2025-12-20T12:00:00+01:00'));
  assert.equal(pageTitle(st), 'Kiedy leci Znachor w TV? Najbliżej 30 listopada 2026, Novela TV');
});

test('pytania przed świętami: kiedy leci i co wiadomo o Bożym Narodzeniu', () => {
  const out = prerender(html, raw, at('2026-12-03T14:10:00+01:00'));
  assert.deepEqual(faqOf(out).map((x) => x.q), [
    'Kiedy leci „Znachor” w telewizji?',
    'Kiedy „Znachor” w święta Bożego Narodzenia 2026?',
    'Który to „Znachor”?',
  ]);
  const [when, xmas, which] = faqOf(out);
  assert.equal(when.a, 'Najbliżej w czwartek, 10 grudnia 2026, o 16:00 na kanale Novela TV. ' +
    'Potem: czwartek, 24 grudnia, 20:00, TVP1; czwartek, 24 grudnia, 21:00, TVP Polonia.');
  assert.equal(xmas.a, 'Emisje w dniach 24–26 grudnia 2026: czwartek, 24 grudnia, 20:00, TVP1; czwartek, 24 grudnia, 21:00, TVP Polonia. ' +
    'Lista może się jeszcze wydłużyć. Nowe emisje pojawiają się tu, gdy tylko trafią do programu TV.');
  // Odpowiedzi zwinięte, ale w HTML: wyszukiwarka je czyta.
  assert.deepEqual([...out.matchAll(/<details class="faq__item" data-id="([a-z]+)">/g)].map((m) => m[1]), ['kiedy', 'swieta', 'ktory']);
  assert.match(out, /Najbliżej w\u00a0czwartek, 10\u00a0grudnia 2026, o\u00a016:00/, 'jednoliterowe słowa i liczby nie zostają same na końcu wiersza');
  assert.match(which.a, /^Film Jerzego Hoffmana z 1981 roku/);
  assert.doesNotMatch(which.a, /Też bywa/);

  // Te same pytania w danych strukturalnych, słowo w słowo.
  const page = ldOf(out)['@graph'][1];
  assert.deepEqual(page.mainEntity.map((x) => ({ q: x.name, a: x.acceptedAnswer.text })), faqOf(out));
});

test('pytania po emisjach: brak w programie, święta bez „może się wydłużyć”', () => {
  const [when, xmas] = faqOf(prerender(html, raw, at('2026-12-26T12:00:00+01:00')));
  assert.equal(when.a, 'Na razie nie ma go w programie TV. Ostatnio leciał w czwartek, 24 grudnia 2026, na kanale TVP Polonia. ' +
    'Program znamy na kilka dni naprzód, więc nowa emisja pojawi się tu, gdy tylko trafi do programu.');
  assert.equal(xmas.a, 'Emisje w dniach 24–26 grudnia 2026: czwartek, 24 grudnia, 20:00, TVP1; czwartek, 24 grudnia, 21:00, TVP Polonia.');
  assert.equal(faqOf(prerender(html, raw, at('2026-12-27T12:00:00+01:00'))).length, 2, 'po świętach pytanie o nie znika');
});

test('w przeglądarce: „Leci teraz”, a wersja z 2023 roku z najbliższą emisją', () => {
  const norm = normalize({ ...raw, powiazane: [{ title: 'Znachor', channel: 'Polsat Film', start: '2026-12-10T23:00:00+01:00', stop: '2026-12-11T01:55:00+01:00', year: '2023' }] });
  const st = computeState(norm, at('2026-12-10T17:00:00+01:00'));
  const [when, , which] = faq(st, norm, { live: true });
  assert.equal(when.a, 'Leci teraz na kanale Novela TV, do 18:40. Potem: czwartek, 24 grudnia, 20:00, TVP1; czwartek, 24 grudnia, 21:00, TVP Polonia.');
  assert.match(which.a, /Też bywa w telewizji: najbliżej czwartek, 10 grudnia, 23:00, Polsat Film\.$/);
  // Prerender (bez live) nie pisze „teraz”: kopia w wyszukiwarce żyje dłużej niż emisja.
  assert.match(faq(st, norm)[0].a, /^Najbliżej w czwartek, 10 grudnia 2026, o 16:00 na kanale Novela TV\./);
});

test('święta: 40 dni przed i w trakcie, z zakresem dni', () => {
  const q = (s) => occasion(at(s));
  assert.equal(q('2027-01-10T12:00:00+01:00'), null);
  assert.deepEqual([q('2027-03-01T12:00:00+01:00').q, q('2027-03-01T12:00:00+01:00').label], ['Kiedy „Znachor” w Wielkanoc 2027?', '26–29 marca 2027']);
  assert.equal(q('2029-03-20T12:00:00+01:00').label, '30 marca – 2 kwietnia 2029');
  assert.deepEqual([q('2027-10-15T12:00:00+02:00').q, q('2027-10-15T12:00:00+02:00').label], ['Kiedy „Znachor” we Wszystkich Świętych 2027?', '1 listopada 2027']);
  assert.equal(q('2027-11-02T12:00:00+01:00'), null);
  assert.equal(q('2027-11-13T12:00:00+01:00'), null);
  assert.equal(q('2027-11-14T12:00:00+01:00').label, '24–26 grudnia 2027');
  assert.equal(q('2027-12-26T23:30:00+01:00').label, '24–26 grudnia 2027');
});

test('mapa strony: data ostatniej zmiany treści, bez przyszłych dat', () => {
  // Najpóźniej: emisja b pojawiła się 3.12 o 14:06; emisje grudniowe jeszcze się nie skończyły.
  assert.match(sitemap(raw, at('2026-12-03T14:10:00+01:00')), /<loc>https:\/\/czyleciznachor\.pl\/<\/loc>\n {4}<lastmod>2026-12-03T13:06:00Z<\/lastmod>/);
  assert.match(sitemap(raw, at('2026-12-11T12:00:00+01:00')), /<lastmod>2026-12-10T17:40:00Z<\/lastmod>/, 'koniec emisji 10.12 zmienia stronę');
  assert.doesNotMatch(sitemap({ emisje: [] }), /lastmod/);
});

test('IndexNow: plik z kluczem w site/ zgadza się z kluczem w workflow', async () => {
  const yml = await readFile(new URL('../.github/workflows/aktualizacja.yml', import.meta.url), 'utf8');
  const key = /KLUCZ: ([0-9a-f]{32})/.exec(yml)?.[1];
  assert.ok(key, 'brak klucza w workflow');
  assert.equal(await readFile(new URL(`../site/${key}.txt`, import.meta.url), 'utf8'), key);
});
