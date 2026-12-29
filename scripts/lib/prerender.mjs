// Odpowiedź wpisana w sam HTML, zanim zadziała JavaScript.
//
// Strona liczy wszystko w przeglądarce, więc bez JavaScriptu (część wyszukiwarek, podglądy linków
// w komunikatorach) widać tylko „Sprawdzam program…”. Przy każdej publikacji wpisujemy do HTML:
// tytuł i opis z najbliższą emisją, odpowiedź, listy emisji, pytania z odpowiedziami, datę aktualizacji
// programu i dane strukturalne (schema.org). Obok powstaje mapa strony z datą ostatniej zmiany. Daty są pełne, bez „dziś” i „jutro”: starsza kopia w wyszukiwarce nie wprowadzi w błąd.
// Po wczytaniu strony app.js i tak rysuje wszystko od nowa.

import * as C from '../../site/shared/core.js';

export const SITE_URL = 'https://czyleciznachor.pl/';

const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
const fullDate = (ms) => `${C.longDate(ms)} ${C.wParts(ms).y}`;           // „czwartek, 10 grudnia 2026”
const onFullDate = (ms) => `${C.onDate(ms)} ${C.wParts(ms).y}`;           // „w czwartek, 10 grudnia 2026”
// Liczba nie zostaje sama na końcu wiersza (jak w app.js).
const nb = (s) => s.replace(/(\d) /g, '$1 ');

// ---------- podmiany w HTML ----------
// Każda podmiana musi trafić dokładnie raz: zmiana w index.html bez zmiany tutaj kończy się błędem w testach,
// a nie po cichu niepełną stroną.

function once(html, re, replace, what) {
  const hits = html.match(new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`));
  if (!hits || hits.length !== 1) throw new Error(`prerender: ${what} — ${hits ? hits.length : 0} trafień zamiast 1`);
  return html.replace(re, replace);
}

const openTag = (attr) => `<([a-z][a-z0-9]*)\\b[^>]*?\\s${attr}(?=[\\s=>])[^>]*>`;

/** Zawartość elementu z atrybutem `attr` (np. data-head). */
function setInner(html, attr, inner) {
  return once(html, new RegExp(`(${openTag(attr)})[\\s\\S]*?(</\\2>)`), (_, open, _tag, close) => `${open}${inner}${close}`, attr);
}

/** Atrybut `hidden` na elemencie z atrybutem `attr`. */
function setHidden(html, attr, hidden) {
  return once(html, new RegExp(openTag(attr)), (tag) => {
    const bare = tag.replace(/\shidden(?=[\s>])/, '');
    return hidden ? bare.replace(/>$/, ' hidden>') : bare;
  }, `${attr} (hidden)`);
}

/** content="…" w <meta>, np. meta('name="description"'). */
function setMeta(html, key, content) {
  return once(html, new RegExp(`(<meta ${key} content=")[^"]*(">)`), (_, a, b) => `${a}${esc(content)}${b}`, key);
}

// ---------- treść ----------

/** Opis do wyników wyszukiwania i podglądu linku. */
export function describe(st) {
  const first = st.lives[0] || st.next;
  if (first) {
    return `„Znachor” (1981) w TV: najbliższa emisja ${fullDate(first.startMs)}, ${C.hhmm(first.startMs)}, ${first.channel}. ` +
      'Kalendarz emisji z odliczaniem i przypomnieniem w kalendarzu.';
  }
  const last = st.last ? ` Ostatnio leciał ${onFullDate(st.last.startMs)}, na kanale ${st.last.channel}.` : '';
  return `„Znachora” (1981) na razie nie ma w programie TV.${last} Kalendarz emisji w polskiej telewizji.`;
}

function leafHtml(e, prev) {
  const p = C.wParts(e.startMs);
  const red = p.wd === 0 || Boolean(C.holiday(e.startMs));
  const sameDay = prev && C.dayIndex(prev.startMs) === C.dayIndex(e.startMs);
  const cls = `leaf${red ? ' is-red' : ''}${sameDay ? ' leaf--same-day' : ''}`;
  return `<li class="${cls}"><span class="leaf__num" aria-hidden="true">${p.d}</span>` +
    '<span class="leaf__body">' +
      `<span class="leaf__date">${C.MONTHS_GEN[p.m - 1]} · ${C.WEEKDAYS_SHORT[p.wd]}</span>` +
      `<span class="leaf__what"><b>${C.hhmm(e.startMs)}</b> <span class="leaf__channel">${esc(e.channel)}</span></span>` +
      `<span class="leaf__src">${esc(C.sourceText(e))}</span>` +
      `<span class="sr-only">${esc(`${fullDate(e.startMs)}, ${C.hhmm(e.startMs)}, ${e.channel}`)}</span>` +
    '</span><span class="leaf__side"></span></li>';
}

function stubHtml(e, i, now) {
  const p = C.wParts(e.startMs);
  const age = Math.min(1, (now - e.stopMs) / (C.RECENT_DAYS * 864e5));
  return `<li class="stub" style="--age:${age.toFixed(2)};--tilt:${i % 2 ? .6 : -.5}deg">` +
    `<span class="stub__num">${p.d} ${C.MONTHS_GEN[p.m - 1]}</span>` +
    `<span class="stub__rest">${C.WEEKDAYS[p.wd]}, ${C.hhmm(e.startMs)}, ${esc(e.channel)}</span>` +
    '<span class="stub__rel"></span></li>';
}

/** Dane strukturalne: serwis, strona z pytaniami i film z najbliższymi emisjami. */
export function structuredData(st, norm, { title, description, questions = [] }) {
  const items = [...st.lives, ...st.upcoming];
  const film = {
    '@type': 'Movie',
    '@id': `${SITE_URL}#film`,
    name: 'Znachor',
    dateCreated: '1981',
    datePublished: '1982-04-12',
    inLanguage: 'pl',
    countryOfOrigin: { '@type': 'Country', name: 'Polska' },
    director: { '@type': 'Person', name: 'Jerzy Hoffman' },
    productionCompany: { '@type': 'Organization', name: 'Zespół Filmowy „Zodiak”' },
    isBasedOn: { '@type': 'Book', name: 'Znachor', author: { '@type': 'Person', name: 'Tadeusz Dołęga-Mostowicz' } },
    sameAs: C.LINKS.map((l) => l.url),
  };
  if (items.length) {
    film.publication = items.map((e) => ({
      '@type': 'BroadcastEvent',
      startDate: e.start,
      endDate: e.stop,
      publishedOn: { '@type': 'BroadcastService', name: e.channel },
    }));
  }
  return {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebSite', '@id': `${SITE_URL}#serwis`, url: SITE_URL, name: 'Czy leci Znachor?', alternateName: 'czyleciznachor.pl', inLanguage: 'pl-PL' },
      {
        '@type': questions.length ? ['WebPage', 'FAQPage'] : 'WebPage',
        '@id': `${SITE_URL}#strona`, url: SITE_URL, name: title, description, inLanguage: 'pl-PL',
        isPartOf: { '@id': `${SITE_URL}#serwis` }, about: { '@id': `${SITE_URL}#film` },
        ...(questions.length ? {
          mainEntity: questions.map(({ q, a }) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
        } : {}),
        primaryImageOfPage: { '@type': 'ImageObject', url: `${SITE_URL}img/og.jpg`, width: 1200, height: 630 },
        ...(Number.isFinite(norm.generatedMs) ? { dateModified: norm.generatedAt } : {}),
      },
      film,
    ],
  };
}

/** index.html z wpisaną odpowiedzią dla chwili `now`. */
export function prerender(html, rawData, now = Date.now()) {
  const norm = C.normalize(rawData);
  const st = C.computeState(norm, now);
  const items = [...st.lives, ...st.upcoming];
  const first = items[0];
  const description = describe(st);
  const title = C.pageTitle(st);
  const questions = C.faq(st, norm);

  let out = once(html, /<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`, '<title>');
  for (const key of ['name="description"', 'property="og:description"', 'name="twitter:description"']) out = setMeta(out, key, description);

  if (first) {
    out = setInner(out, 'data-head', 'Najbliższa emisja');
    out = setInner(out, 'data-detail', `${esc(nb(fullDate(first.startMs)))}<br><strong>${esc(`${C.hhmm(first.startMs)}, ${first.channel}`)}</strong>`);
    out = setHidden(out, 'data-hint', true);
  } else {
    out = setInner(out, 'data-head', 'Na razie nie leci.');
    out = setInner(out, 'data-detail', st.last
      ? esc(nb(`Ostatnio leciał ${onFullDate(st.last.startMs)}, na kanale ${st.last.channel}.`))
      : 'W programie na najbliższe dni go nie ma.');
    out = setHidden(out, 'data-hint', false);
  }

  out = setInner(out, 'data-leaves', items.map((e, i) => leafHtml(e, items[i - 1])).join(''));
  out = setHidden(out, 'data-leaves-empty', items.length > 0);

  // Pierwsza strona listy, jak po wczytaniu skryptu: treść niżej nie przeskakuje.
  out = setInner(out, 'data-stubs-list', C.stubsPage(st).items.map((e, i) => stubHtml(e, i, now)).join(''));
  out = setHidden(out, 'data-stubs-empty', st.recent.length > 0);
  if (!st.recent.length && st.last) {
    out = setInner(out, 'data-stubs-empty', esc(nb(`W ostatnich 30 dniach nie leciał. Ostatnio: ${fullDate(st.last.startMs)}, ${st.last.channel}.`)));
  }

  out = setInner(out, 'data-faq', questions.map(({ id, q, a }) =>
    `<details class="faq__item" data-id="${id}"><summary><h3>${esc(q)}</h3>${C.ICO_FAQ}</summary><p>${esc(C.tie(a))}</p></details>`).join(''));

  const updated = C.updatedSentence(norm);
  if (updated) out = setInner(out, 'data-updated', esc(updated));

  // „<” zamienione na <: tekst w JSON nie zamknie znacznika <script>.
  const json = JSON.stringify(structuredData(st, norm, { title, description, questions })).replace(/</g, '\\u003c');
  const ld = `<script type="application/ld+json">${json}</script>`;
  out = /<script type="application\/ld\+json">[\s\S]*?<\/script>/.test(out)
    ? out.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, ld)
    : once(out, /<\/head>/, `  ${ld}\n</head>`, '</head>');
  return out;
}

/**
 * Kiedy treść strony ostatnio się zmieniła: pojawiła się nowa emisja albo któraś się skończyła i przeszła do ostatnich.
 * Do <lastmod> w mapie strony; Google bierze tę datę pod uwagę tylko, gdy nie zmienia się bez powodu.
 */
export function lastChanged(rawData, now = Date.now()) {
  const norm = C.normalize(rawData);
  const times = norm.emisje.flatMap((e) => [Date.parse(e.firstSeen), e.stopMs]).filter((t) => Number.isFinite(t) && t <= now);
  return times.length ? new Date(Math.max(...times)).toISOString().replace(/\.\d{3}Z$/, 'Z') : null;
}

/** sitemap.xml z datą ostatniej zmiany. */
export function sitemap(rawData, now = Date.now()) {
  const mod = lastChanged(rawData, now);
  return '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    `  <url>\n    <loc>${SITE_URL}</loc>\n${mod ? `    <lastmod>${mod}</lastmod>\n` : ''}  </url>\n` +
    '</urlset>\n';
}
