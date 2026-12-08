// Wpisuje odpowiedź, listy emisji, pytania i dane strukturalne do HTML strony (szczegóły: lib/prerender.mjs).
// Z drugim argumentem zapisuje też mapę strony z datą ostatniej zmiany treści.
//
// Uruchamia to publikacja w GitHub Actions, na kopii strony, która idzie na serwer:
//   node scripts/prerender.mjs site/index.html site/sitemap.xml
// Lokalnie zapisuj wynik obok, żeby nie zmienić plików w repozytorium:
//   node scripts/prerender.mjs /tmp/podglad.html /tmp/sitemap.xml

import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prerender, sitemap } from './lib/prerender.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const [out, mapOut] = process.argv.slice(2);
if (!out) {
  console.error('Podaj plik wynikowy, np.: node scripts/prerender.mjs site/index.html site/sitemap.xml');
  process.exit(2);
}

const html = await readFile(resolve(ROOT, 'site/index.html'), 'utf8');
const data = JSON.parse(await readFile(resolve(ROOT, 'site/data/emisje.json'), 'utf8'));
await writeFile(resolve(out), prerender(html, data));
console.log(`Odpowiedź wpisana w ${out}.`);
if (mapOut) {
  await writeFile(resolve(mapOut), sitemap(data));
  console.log(`Mapa strony zapisana w ${mapOut}.`);
}
