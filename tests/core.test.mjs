import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalize, computeState, plural, relDay, holiday, sunTimes, hhmm, answerSentence, icsFor, dayOfYear, split,
  othersSentence, laterLeaves, stubsPage,
} from '../site/shared/core.js';

const data = normalize({
  generatedAt: '2026-12-02T19:00:00+01:00',
  emisje: [
    { id: 'a', channel: 'Novela TV', start: '2026-11-30T16:00:00+01:00', stop: '2026-11-30T18:40:00+01:00' },
    { id: 'b', channel: 'Novela TV', start: '2026-12-10T16:00:00+01:00', stop: '2026-12-10T18:30:00+01:00' },
    { id: 'c', channel: 'TVP1', start: '2026-12-24T20:00:00+01:00', stop: '2026-12-24T22:30:00+01:00' },
  ],
  powiazane: [],
});
const at = (s) => Date.parse(s);

test('stan „next”: dziś nie leci, najbliżej 10.12', () => {
  const st = computeState(data, at('2026-12-02T19:30:00+01:00'));
  assert.equal(st.kind, 'next');
  assert.equal(st.next.id, 'b');
  assert.equal(st.last.id, 'a');
  assert.equal(st.recent.length, 1);
  assert.equal(st.stale, false);
});

test('stan „soon”: mniej niż 24 h do emisji', () => {
  const st = computeState(data, at('2026-12-09T18:00:00+01:00'));
  assert.equal(st.kind, 'soon');
  assert.equal(st.countdown, 22 * 3600e3);
  assert.match(answerSentence(st), /jutro o 16:00 na kanale Novela TV/);
});

test('stan „live”: postęp emisji', () => {
  const st = computeState(data, at('2026-12-10T17:00:00+01:00'));
  assert.equal(st.kind, 'live');
  assert.equal(st.live.id, 'b');
  assert.equal(st.progress.elapsed, 3600e3);
  assert.equal(st.next.id, 'c');
});

test('stan „none”: po ostatniej emisji', () => {
  const st = computeState(data, at('2026-12-25T10:00:00+01:00'));
  assert.equal(st.kind, 'none');
  assert.equal(st.last.id, 'c');
  assert.match(answerSentence(st), /wczoraj na kanale TVP1/);
});

test('dane starsze niż doba są oznaczone jako nieaktualne', () => {
  assert.equal(computeState(data, at('2026-12-04T10:00:00+01:00')).stale, true);
});

test('polska odmiana', () => {
  assert.deepEqual([1, 2, 5, 12, 22, 25, 112].map((n) => plural(n, 'dzień', 'dni', 'dni')), ['dzień', 'dni', 'dni', 'dni', 'dni', 'dni', 'dni']);
  assert.deepEqual([1, 2, 5, 12, 22, 25].map((n) => plural(n, 'minuta', 'minuty', 'minut')), ['minuta', 'minuty', 'minut', 'minut', 'minuty', 'minut']);
});

test('dni względne liczą się po kalendarzu warszawskim, nie po 24 h', () => {
  const now = at('2026-12-09T23:30:00+01:00');
  assert.equal(relDay(at('2026-12-10T00:15:00+01:00'), now), 'jutro');
  assert.equal(relDay(at('2026-12-18T16:00:00+01:00'), now), 'za 9 dni');
  assert.equal(relDay(at('2026-11-30T16:00:00+01:00'), now), '9 dni temu');
});

test('godzina zawsze w strefie Warszawy', () => {
  assert.equal(hhmm(Date.parse('2026-07-01T14:00:00Z')), '16:00');
  assert.equal(hhmm(Date.parse('2026-12-01T15:00:00Z')), '16:00');
});

test('święta państwowe, także ruchome i Wigilia od 2025', () => {
  assert.equal(holiday(at('2026-12-24T12:00:00+01:00')), 'Wigilia');
  assert.equal(holiday(at('2026-04-05T12:00:00+02:00')), 'Wielkanoc');
  assert.equal(holiday(at('2026-06-04T12:00:00+02:00')), 'Boże Ciało');
  assert.equal(holiday(at('2026-12-02T12:00:00+01:00')), null);
});

test('wschód i zachód słońca w Warszawie są sensowne', () => {
  const { rise, set } = sunTimes(at('2026-12-02T12:00:00+01:00'));
  const r = hhmm(rise), s = hhmm(set);
  assert.ok(r >= '07:20' && r <= '07:40', r);
  assert.ok(s >= '15:20' && s <= '15:35', s);
});

test('dzień roku', () => {
  assert.deepEqual(dayOfYear(at('2026-12-02T12:00:00+01:00')), { doy: 336, left: 29 });
});

test('rozbicie czasu', () => {
  assert.deepEqual(split(90061e3), { days: 1, hours: 1, minutes: 1, seconds: 1 });
});

test('plik .ics ma czas w UTC i przypomnienie', () => {
  const ics = icsFor(data.emisje[1], at('2026-12-02T19:00:00+01:00'));
  assert.match(ics, /DTSTART:20261210T150000Z/);
  assert.match(ics, /TRIGGER:-PT30M/);
  assert.match(ics, /SUMMARY:Znachor \(1981\) w Novela TV/);
});

const busy = normalize({
  generatedAt: '2026-12-23T19:00:00+01:00',
  emisje: [
    { id: 'p', channel: 'TVP1', start: '2026-12-24T12:00:00+01:00', stop: '2026-12-24T14:30:00+01:00' },
    { id: 'q', channel: 'TVP Polonia', start: '2026-12-24T12:30:00+01:00', stop: '2026-12-24T15:00:00+01:00' },
    { id: 'r', channel: 'Novela TV', start: '2026-12-24T20:00:00+01:00', stop: '2026-12-24T22:30:00+01:00' },
  ],
  powiazane: [],
});

test('kilka emisji jednego dnia: zapowiedź wymienia pozostałe', () => {
  const st = computeState(busy, at('2026-12-23T20:00:00+01:00'));
  assert.equal(st.kind, 'soon');
  assert.equal(st.next.id, 'p');
  assert.equal(othersSentence(st, st.next).replace(/\u00a0/g, ' '), 'Jutro także: 12:30, TVP Polonia; 20:00, Novela TV.');
});

test('dwie emisje naraz: obie trwają, druga stacja w zdaniu „równolegle”', () => {
  const st = computeState(busy, at('2026-12-24T13:00:00+01:00'));
  assert.equal(st.kind, 'live');
  assert.deepEqual(st.lives.map((e) => e.id), ['p', 'q']);
  assert.equal(st.live.id, 'p');
  assert.equal(othersSentence(st, st.live).replace(/\u00a0/g, ' '), 'Równolegle leci też na kanale TVP Polonia. Dziś jeszcze: 20:00, Novela TV.');
});

test('kilka emisji jednego dnia: godzina i stacja nie rozdzielają się przy łamaniu wiersza', () => {
  const st = computeState(busy, at('2026-12-23T20:00:00+01:00'));
  assert.match(othersSentence(st, st.next), /12:30,\u00a0TVP\u00a0Polonia; 20:00,\u00a0Novela\u00a0TV\./);
});

test('jedna emisja danego dnia: brak dodatkowego zdania', () => {
  const st = computeState(data, at('2026-12-02T19:30:00+01:00'));
  assert.equal(othersSentence(st, st.next), null);
});

test('„Kolejne emisje” zaczynają się od jutra: dzisiejsze są na dzisiejszej kartce', () => {
  const ids = (st) => laterLeaves(st).map((e) => e.id);
  assert.deepEqual(ids(computeState(data, at('2026-12-02T19:30:00+01:00'))), ['b', 'c'], 'zwykły dzień: wszystkie przyszłe');
  assert.deepEqual(ids(computeState(data, at('2026-12-09T18:00:00+01:00'))), ['b', 'c'], 'emisja jutro zostaje w liście');
  assert.deepEqual(ids(computeState(data, at('2026-12-10T07:35:00+01:00'))), ['c'], 'rano w dniu emisji');
  assert.deepEqual(ids(computeState(data, at('2026-12-10T17:00:00+01:00'))), ['c'], 'w trakcie emisji');
  assert.deepEqual(ids(computeState(busy, at('2026-12-24T13:00:00+01:00'))), [], 'dwie trwające i jedna wieczorem: wszystkie dziś');
});

test('„Ostatnie emisje”: po 10 na stronę, od najnowszych, bez wychodzenia poza zakres', () => {
  const now = at('2026-12-29T12:00:00+01:00');
  const past = (n) => computeState(normalize({
    emisje: Array.from({ length: n }, (_, i) => {
      const start = now - (i + 1) * 24 * 3600e3;
      return { id: `e${i + 1}`, channel: 'TVN', start: new Date(start).toISOString(), stop: new Date(start + 150 * 60e3).toISOString() };
    }),
    powiazane: [],
  }), now);
  const ids = (st, page) => stubsPage(st, page).items.map((e) => e.id);

  const st = past(26);
  assert.deepEqual([0, 1, 2].map((p) => stubsPage(st, p).items.length), [10, 10, 6]);
  assert.deepEqual([ids(st, 0)[0], ids(st, 0).at(-1), ids(st, 1)[0], ids(st, 2).at(-1)], ['e1', 'e10', 'e11', 'e26']);
  assert.equal(stubsPage(st).pages, 3);
  assert.equal(stubsPage(st, 9).page, 2, 'gdy lista się skróci, zostaje ostatnia istniejąca strona');
  assert.equal(stubsPage(st, -1).page, 0);
  assert.equal(stubsPage(past(10)).pages, 1, 'równo 10 mieści się na jednej stronie');
  assert.equal(stubsPage(past(11)).pages, 2);
  assert.deepEqual(stubsPage(past(0)), { items: [], page: 0, pages: 1 });
});
