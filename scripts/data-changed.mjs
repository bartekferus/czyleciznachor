#!/usr/bin/env node
// Czy site/data/emisje.json zmienił się merytorycznie względem ostatniego commita?
// Pomija znaczniki czasu (generatedAt, checkedAt, lastSeen), żeby co 3 h nie powstawał pusty commit.
// Kod wyjścia: 0 = są zmiany do zapisania, 1 = bez zmian.

import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

const FILE = 'site/data/emisje.json';

const essence = (d) => JSON.stringify({
  emisje: (d.emisje || []).map(({ lastSeen, ...rest }) => rest),
  powiazane: d.powiazane || [],
});

let before = null;
try {
  before = JSON.parse(execFileSync('git', ['show', `HEAD:${FILE}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
} catch {
  process.exit(0); // pliku nie było w repozytorium
}
const after = JSON.parse(await readFile(FILE, 'utf8'));
process.exit(essence(before) === essence(after) ? 1 : 0);
