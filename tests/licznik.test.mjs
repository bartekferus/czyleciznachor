import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { prerender } from '../scripts/lib/prerender.mjs';

// Licznik GoatCounter w index.html: jeden, w przypiętej wersji z sumą kontrolną i tylko na właściwej domenie.
const html = await readFile(new URL('../site/index.html', import.meta.url), 'utf8');
const app = await readFile(new URL('../site/app.js', import.meta.url), 'utf8');

test('licznik ładuje się raz, z przypiętej wersji z sumą kontrolną, tylko na czyleciznachor.pl', () => {
  assert.equal(html.match(/gc\.zgo\.at/g)?.length, 1, 'skrypt GoatCounter ma być dokładnie raz');
  assert.match(html, /s\.src = 'https:\/\/gc\.zgo\.at\/count\.v5\.js';/);
  assert.match(html, /s\.integrity = 'sha384-atnOLvQb9t\+jTSipvd75X2yginT4PjVbqDdlJAmxMm\+wYElFmeR6EmLP5bYeoRVQ';/);
  assert.match(html, /s\.crossOrigin = 'anonymous';/);
  assert.match(html, /if \(location\.hostname === 'czyleciznachor\.pl'\)/);
  assert.match(html, /s\.dataset\.goatcounter = 'https:\/\/czyleciznachor\.goatcounter\.com\/count';/);
});

test('stopka mówi, kto liczy odwiedziny', () => {
  assert.doesNotMatch(html, /bez analityki/i);
  assert.match(html, /Bez ciasteczek\. Odwiedziny liczy anonimowo <a [^>]*>GoatCounter<\/a>, bez zapisywania adresów IP\./);
});

test('kliknięcia: każda funkcja strony ma swoje zdarzenie', () => {
  const inApp = ['kalendarz-glowny', 'kalendarz-lista', 'kalendarz-kartka', 'daj-znac-udostepnione', 'daj-znac-pobrane',
    'daj-znac-anulowane', 'daj-znac-blad', 'odwroc', 'wroc-z-odwrotu', 'nastepna-emisja', 'wroc-z-kartki',
    'ostatnie-starsze', 'ostatnie-nowsze'];
  for (const n of inApp) assert.ok(app.includes(`'${n}'`), `brak zdarzenia ${n} w app.js`);
  assert.ok(app.includes('track(`ocena-${l.id}`'), 'brak zdarzeń ocena-* przy linkach do ocen');
  assert.ok(app.includes('track(`pytanie-${id}`'), 'brak zdarzeń pytanie-* przy rozwijaniu pytań');
  for (const n of ['stopka-epg', 'stopka-goatcounter']) assert.ok(html.includes(`data-goatcounter-click="${n}"`), `brak ${n} w stopce`);
});

test('publikacja z odpowiedzią w HTML zostawia licznik bez zmian', () => {
  const raw = { generatedAt: '2026-12-08T12:00:00+01:00', sources: {}, emisje: [], powiazane: [] };
  const out = prerender(html, raw, Date.parse('2026-12-08T12:00:00+01:00'));
  const loader = /<!-- Licznik odwiedzin GoatCounter[\s\S]*?<\/script>/.exec(html)[0];
  assert.ok(out.includes(loader));
});
