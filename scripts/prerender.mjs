// Wpisuje odpowiedź, listy emisji i dane strukturalne do HTML strony (szczegóły: lib/prerender.mjs).
//
// Uruchamia to publikacja w GitHub Actions, na kopii strony, która idzie na serwer:
//   node scripts/prerender.mjs site/index.html
// Lokalnie zapisuj wynik obok, żeby nie zmienić pliku w repozytorium:
//   node scripts/prerender.mjs /tmp/podglad.html

import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prerender } from './lib/prerender.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = process.argv[2];
if (!out) {
  console.error('Podaj plik wynikowy, np.: node scripts/prerender.mjs site/index.html');
  process.exit(2);
}

const html = await readFile(resolve(ROOT, 'site/index.html'), 'utf8');
const data = JSON.parse(await readFile(resolve(ROOT, 'site/data/emisje.json'), 'utf8'));
await writeFile(resolve(out), prerender(html, data));
console.log(`Odpowiedź wpisana w ${out}.`);
