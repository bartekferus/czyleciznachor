import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Skala z style.css: pełne piksele, pismo 12 · 14 · 16 · 18 · 20 · 24 i dalej co 8, interlinia na siatce 4 px,
// odstępy na siatce 8 px (4 i 12 w ciasnych miejscach). Wartości siedzą w zmiennych w :root, reguły tylko z nich korzystają.
const css = (await readFile(new URL('../site/style.css', import.meta.url), 'utf8'))
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/url\("data:[^"]*"\)/g, 'url()');

const px = (v) => {
  const m = /^(-?\d*\.?\d+)(rem|px)$/.exec(v.trim());
  if (!m) return NaN;
  return m[2] === 'rem' ? Number(m[1]) * 16 : Number(m[1]);
};
const defs = (prefix) => [...css.matchAll(new RegExp(`(--${prefix}[a-z0-9-]*):\\s*([^;]+);`, 'g'))].map((m) => [m[1], m[2].trim()]);
const decls = (props) => [...css.matchAll(new RegExp(`(?<![\\w-])(${props})\\s*:\\s*([^;}]+)`, 'g'))].map((m) => [m[1], m[2].trim()]);
const typeScale = (n) => [12, 14, 16, 18, 20].includes(n) || (n >= 24 && n % 8 === 0);

test('rozmiary pisma: tylko ze skali, w pełnych pikselach', () => {
  const tokens = defs('fs-');
  assert.ok(tokens.length > 10);
  for (const [name, v] of tokens) assert.ok(typeScale(px(v)), `${name}: ${v} = ${px(v)} px poza skalą`);
  for (const [prop, v] of decls('font-size')) assert.match(v, /^var\(--fs-[a-z0-9-]+\)$/, `${prop}: ${v} spoza zmiennych`);
  for (const [, v] of decls('font')) if (v !== 'inherit') assert.match(v, /var\(--fs-[a-z0-9-]+\)\/var\(--lh-\d+\)/, `font: ${v}`);
});

test('interlinia: siatka 4 px albo 1 przy pojedynczych wierszach dużych napisów', () => {
  for (const [name, v] of defs('lh-')) assert.equal(px(v) % 4, 0, `${name}: ${v} = ${px(v)} px poza siatką 4 px`);
  for (const [, v] of decls('line-height')) {
    if (/^var\(--lh-[a-z0-9-]+\)$/.test(v)) continue;
    assert.equal(v, '1', `line-height: ${v} — tylko zmienna albo 1 (pojedynczy wiersz dużego napisu)`);
  }
});

test('odstępy: zmienne z siatki 8 px, poza tym tylko 0, auto i linie 1–3 px', () => {
  for (const [name, v] of defs('s-')) {
    const n = px(v);
    assert.equal(name, `--s-${n}`, `${name} ma ${n} px`);
    assert.ok(n % 8 === 0 || n === 4 || n === 12, `${name}: ${n} px poza siatką`);
  }
  for (const [prop, v] of decls('margin(?:-[a-z]+)?|padding(?:-[a-z]+)?|gap|row-gap|column-gap')) {
    for (const part of v.split(/\s+(?![^(]*\))/)) {
      assert.ok(/^(0|auto|var\(--s-\d+\)|-?[123]px)$/.test(part), `${prop}: ${v} — „${part}” spoza siatki`);
    }
  }
});
