import * as C from './shared/core.js';
import * as S from './share.js';

const $ = (sel, root = document) => root.querySelector(sel);
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'html') n.innerHTML = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) n.append(kid);
  return n;
};
const svg = (markup) => { const t = document.createElement('template'); t.innerHTML = markup.trim(); return t.content.firstChild; };

/** Kliknięcie do licznika GoatCounter (index.html ładuje go tylko na czyleciznachor.pl). Bez licznika, np. lokalnie
 *  albo z blokerem, nic nie robi. GoatCounter liczy osoby, nie kliknięcia: kilka kliknięć jednej osoby w ciągu 8 godzin to jedno. */
const track = (path, title) => window.goatcounter?.count?.({ path, title, event: true });

const ICO_CAL = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6.5h16v13H4zM4 10h16M8.5 4v4M15.5 4v4M12 12.5v5M9.5 15h5"/></svg>';
const ICO_OUT = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8"/></svg>';
// Odręczne kółko długopisem: niedomknięta pętla, jak przy zakreślaniu w kalendarzu.
const RING = '<svg class="pen__ring" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="M58 3C30 1 6 7 3 19c-3 13 22 19 50 18 27-1 45-7 44-18C96 8 74 2 47 4 36 5 26 7 20 10"/></svg>';

let offset = C.clockOffsetFromUrl();
const nowMs = () => Date.now() + offset;
let preview = false;

/** Podgląd stanów na najbliższej emisji z danych: ?podglad=odliczanie (2 godz. 17 min przed startem)
 *  albo ?podglad=emisja (52 min po starcie). Zwraca przesunięcie zegara albo null. */
function previewOffset(d) {
  const mode = new URLSearchParams(location.search).get('podglad');
  if (mode !== 'odliczanie' && mode !== 'emisja') return null;
  const now = Date.now();
  const e = d.emisje.find((x) => x.startMs > now) || d.emisje.at(-1);
  if (!e) return null;
  return (mode === 'odliczanie' ? e.startMs - 137 * 60000 : e.startMs + 52 * 60000) - now;
}

let data = null;
let lastKey = '';
let lastDay = null;

// ---------- elementy ----------
const ui = {
  today: $('#dzis'),
  weekday: $('[data-weekday]'), doy: $('[data-doy]'), day: $('[data-day]'), month: $('[data-month]'),
  dateSr: $('[data-date-sr]'), almanac: $('[data-almanac]'),
  head: $('[data-head]'), detail: $('[data-detail]'), also: $('[data-also]'), hint: $('[data-hint]'), answer: $('[data-answer]'),
  countdown: $('[data-countdown]'), cdH: $('[data-cd-h]'), cdM: $('[data-cd-m]'), cdS: $('[data-cd-s]'), cdSr: $('[data-cd-sr]'),
  ruler: $('[data-ruler]'), rulerStart: $('[data-ruler-start]'), rulerStop: $('[data-ruler-stop]'), rulerText: $('[data-ruler-text]'),
  icsMain: $('[data-ics-main]'), stale: $('[data-stale]'),
  share: $('[data-share]'), shareLabel: $('[data-share-label]'), shareStatus: $('[data-share-status]'),
  peekNum: $('[data-peek-num]'), peekDate: $('[data-peek-date]'),
  sheet: $('[data-sheet]'), back: $('#odwrot'), flip: $('[data-flip]'), unflip: $('[data-unflip]'),
  rate: $('[data-rate]'),
  leaves: $('[data-leaves]'), leavesEmpty: $('[data-leaves-empty]'), tear: $('[data-tear]'),
  stubsTitle: $('[data-stubs-title]'), stubsList: $('[data-stubs-list]'), stubsEmpty: $('[data-stubs-empty]'), tally: $('[data-tally]'),
  pager: $('[data-pager]'), pagerNewer: $('[data-pager-newer]'), pagerOlder: $('[data-pager-older]'), pagerStatus: $('[data-pager-status]'),
  related: $('[data-related]'), relatedList: $('[data-related-list]'),
  faq: $('[data-faq]'),
  updated: $('[data-updated]'),
};

// ---------- dzisiejsza kartka (data, almanach) ----------
function renderDate(now) {
  const p = C.wParts(now);
  const hol = C.holiday(now);
  const { doy, left } = C.dayOfYear(now);
  ui.weekday.textContent = C.WEEKDAYS[p.wd];
  ui.doy.textContent = `${doy}. dzień roku · zostało ${left}`;
  ui.day.textContent = p.d;
  ui.month.textContent = C.MONTHS_GEN[p.m - 1];   // „2 grudnia”, tak jak daty niżej
  ui.dateSr.textContent = `Dziś: ${C.longDate(now)} ${p.y}.`;
  ui.today.classList.toggle('is-red', p.wd === 0 || Boolean(hol));

  const sun = C.sunTimes(now);
  const moon = C.moonPhase(now);
  ui.almanac.replaceChildren(
    ...(hol ? [el('span', { class: 'holiday' }, hol)] : []),
    el('span', {}, `Wschód słońca ${C.hhmm(sun.rise)}, zachód ${C.hhmm(sun.set)}`),
    el('span', { class: 'moon-wrap' }, moonIcon(moon.phase), el('span', { class: 'moon-name' }, ` księżyc: ${moon.name}`)),
  );
}

function moonIcon(phase) {
  // Ciemna tarcza, a na niej oświetlona część (papier) ograniczona terminatorem.
  const c = Math.cos(phase * 2 * Math.PI);
  const crescent = c > 0;
  const waxing = phase < 0.5;
  const rx = (Math.abs(c) * 9).toFixed(2);
  const limb = waxing ? 'A9 9 0 0 1 12 21' : 'A9 9 0 0 0 12 21';
  const sweep = waxing ? (crescent ? 0 : 1) : (crescent ? 1 : 0);
  const lit = phase < 0.02 || phase > 0.98 ? '' : `<path d="M12 3 ${limb} A${rx} 9 0 0 ${sweep} 12 3z" fill="#f4f0e2"/>`;
  return svg(`<svg class="moon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="#141414"/>${lit}<circle cx="12" cy="12" r="9" fill="none" stroke="#141414" stroke-width="1.4"/></svg>`);
}

// ---------- odpowiedź ----------
function penSpan(text, note) {
  const s = el('span', { class: 'pen' }, text);
  s.append(svg(RING));
  if (note) s.append(el('span', { class: 'pen__note', 'aria-hidden': 'true' }, note));
  return s;
}

function renderAnswer(st) {
  const { kind } = st;
  ui.countdown.hidden = kind !== 'soon';
  ui.ruler.hidden = kind !== 'live';
  ui.answer.classList.remove('draw');

  if (kind === 'live') {
    const e = st.live;
    ui.head.textContent = 'Leci teraz!';
    ui.detail.replaceChildren(`Od ${C.hhmm(e.startMs)} do ${C.hhmm(e.stopMs)}${e.stopEstimated ? ' (mniej więcej)' : ''} na kanale`, el('br'), penSpan(e.channel, 'włączaj!'));
    ui.rulerStart.textContent = C.hhmm(e.startMs);
    ui.rulerStop.textContent = C.hhmm(e.stopMs);
  } else if (kind === 'soon') {
    const e = st.next;
    ui.head.textContent = 'Już niedługo!';
    ui.detail.replaceChildren(`${cap(C.relDay(e.startMs, st.now))}! Szykuj chusteczki na`, el('br'), penSpan(`${C.hhmm(e.startMs)}, ${e.channel}`, 'Znachor!'));
  } else if (kind === 'next') {
    const e = st.next;
    ui.head.textContent = C.dayIndex(e.startMs) === C.dayIndex(st.now) + 1 ? 'Dziś nie, ale jutro tak.' : 'Dziś nie leci.';
    ui.detail.replaceChildren(nb(`Następna emisja: ${C.longDate(e.startMs)}`), el('br'), penSpan(`${C.hhmm(e.startMs)}, ${e.channel}`, nb(C.relDay(e.startMs, st.now))));
  } else {
    ui.head.textContent = 'Na razie nie leci.';
    ui.detail.textContent = st.last
      ? nb(`Ostatnio leciał ${C.onDate(st.last.startMs)}, na kanale ${unbroken(st.last.channel)} (${C.relDay(st.last.startMs, st.now)}).`)
      : 'W programie na najbliższe dni go nie ma.';
  }
  // Dopisek pod odpowiedzią, osobnym wierszem i mniejszym pismem: odpowiedź nie robi się ścianą tekstu.
  ui.hint.hidden = kind !== 'none';
  // Druga emisja tego samego dnia (inna stacja, powtórka wieczorem) albo równoległa na innym kanale.
  const main = st.live || st.next;
  const also = main ? C.othersSentence(st, main) : null;
  ui.also.hidden = !also;
  ui.also.textContent = also || '';

  // Długopis rysuje kółko raz, przy zmianie stanu.
  requestAnimationFrame(() => ui.answer.classList.add('draw'));

  const icsTarget = st.next;
  ui.icsMain.hidden = !icsTarget;
  ui.icsMain.onclick = icsTarget ? () => { track('kalendarz-glowny', 'Dodaj do kalendarza: główny przycisk'); C.downloadIcs(icsTarget); } : null;
  if (icsTarget) ui.icsMain.setAttribute('aria-label', `Dodaj do kalendarza: ${C.longDate(icsTarget.startMs)}, ${C.hhmm(icsTarget.startMs)}, ${icsTarget.channel}`);

  // „Daj znać znajomym!” tylko w dniu emisji. Grafika rysuje się od razu w tle: menu udostępniania
  // na telefonie otwiera się tylko zaraz po dotknięciu, więc plik musi być gotowy wcześniej.
  const story = S.storyTarget(st);
  ui.share.hidden = !story;
  if (story) {
    ui.share.setAttribute('aria-label', `Daj znać znajomym: obrazek z emisją ${C.hhmm(story.startMs)}, ${story.channel}`);
    const warm = () => S.prepareStory(st)?.catch((err) => console.warn('Grafika do udostępnienia:', err));
    (window.requestIdleCallback || setTimeout)(warm);
  }

  if (st.stale && !preview && Number.isFinite(st.generatedMs)) {
    ui.stale.hidden = false;
    ui.stale.textContent = nb(`Uwaga: program ostatnio udało się sprawdzić ${C.longDate(st.generatedMs)} o ${C.hhmm(st.generatedMs)}. Godziny mogły się zmienić.`);
  } else ui.stale.hidden = true;

  // Gdy film leci albo zaraz się zacznie, tytuł karty mówi to wprost. Na co dzień ten sam tytuł, który prerender
  // wpisuje w HTML dla wyszukiwarek, tylko liczony od nowa: po emisji nie zostaje w nim stara data.
  document.title = st.kind === 'live' || st.kind === 'soon' ? `${titleFor(st)} · Czy leci Znachor?` : C.pageTitle(st);
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// Liczba nie zostaje sama na końcu wiersza: „10 dni temu”, „1 godz. 37 min”.
const nb = (s) => s.replace(/(\d) /g, '$1\u00a0');
// Nazwa stacji nie łamie się w środku („TVP / Polonia”, „Novela / TV”).
const unbroken = (name) => name.replace(/ /g, '\u00a0');
function titleFor(st) {
  if (st.kind === 'live') return `Leci teraz na kanale ${st.live.channel}!`;
  return `${cap(C.relDay(st.next.startMs, st.now))} o ${C.hhmm(st.next.startMs)}`;
}

function renderTicking(st) {
  if (st.kind === 'soon') {
    const t = C.split(st.countdown);
    const h = t.days * 24 + t.hours;
    ui.cdH.textContent = String(h).padStart(2, '0');
    ui.cdM.textContent = String(t.minutes).padStart(2, '0');
    ui.cdS.textContent = String(t.seconds).padStart(2, '0');
    const sr = `Do emisji zostało ${C.durationText(st.countdown)}.`;
    if (ui.cdSr.textContent !== sr) ui.cdSr.textContent = sr;
  }
  if (st.kind === 'live') {
    const { elapsed, total, left } = st.progress;
    ui.ruler.style.setProperty('--postep', `${Math.min(100, (elapsed / total) * 100).toFixed(2)}%`);
    const txt = nb(`Minęło ${C.durationText(elapsed)}, zostało ${C.durationText(left)}.`);
    if (ui.rulerText.textContent !== txt) ui.rulerText.textContent = txt;
  }
}

// ---------- kolejne emisje ----------
function renderLeaves(st) {
  const items = C.laterLeaves(st);
  ui.leaves.replaceChildren(...items.map((e, i) => {
    const p = C.wParts(e.startMs);
    const red = p.wd === 0 || Boolean(C.holiday(e.startMs));
    // Kolejna emisja tego samego dnia dokleja się do poprzedniej, bez powtórzonej daty.
    const sameDay = i > 0 && C.dayIndex(items[i - 1].startMs) === C.dayIndex(e.startMs);
    const label = `${C.longDate(e.startMs)}, ${C.hhmm(e.startMs)}, ${e.channel}`;
    return el('li', { class: `leaf${red ? ' is-red' : ''}${sameDay ? ' leaf--same-day' : ''}` },
      el('span', { class: 'leaf__num', 'aria-hidden': 'true' }, String(p.d)),
      el('span', { class: 'leaf__body' },
        el('span', { class: 'leaf__date' }, `${C.MONTHS_GEN[p.m - 1]} · ${C.WEEKDAYS_SHORT[p.wd]}`),
        el('span', { class: 'leaf__what' }, el('b', {}, C.hhmm(e.startMs)), ' ', el('span', { class: 'leaf__channel' }, e.channel)),
        el('span', { class: 'leaf__src' }, C.sourceText(e)),
        el('span', { class: 'sr-only' }, label),
      ),
      el('span', { class: 'leaf__side' },
        el('span', { class: 'leaf__rel' }, nb(C.relDay(e.startMs, st.now))),
        el('button', { type: 'button', class: 'leaf__ics', 'aria-label': `Dodaj do kalendarza: ${label}`, html: ICO_CAL,
          onclick: () => { track('kalendarz-lista', 'Dodaj do kalendarza: lista kolejnych emisji'); C.downloadIcs(e); } }),
      ),
    );
  }));
  ui.leavesEmpty.hidden = items.length > 0;
  const canTear = st.next && C.dayIndex(st.next.startMs) > C.dayIndex(st.now) && !st.live;
  ui.tear.hidden = !canTear || Boolean($('.tear-layer'));   // w trakcie zdzierania krawędź znika
  if (canTear) {
    const p = C.wParts(st.next.startMs);
    ui.peekNum.textContent = String(p.d);
    ui.tear.classList.toggle('is-red', p.wd === 0 || Boolean(C.holiday(st.next.startMs)));
    ui.peekDate.textContent = `${C.MONTHS_GEN[p.m - 1]} · ${C.hhmm(st.next.startMs)} · ${st.next.channel}`;
    ui.tear.setAttribute('aria-label', `Przejdź do następnej emisji: ${p.d} ${C.MONTHS_GEN[p.m - 1]}, ${C.hhmm(st.next.startMs)}, ${st.next.channel}`);
  }
}

// ---------- ostatnie emisje ----------
let stubsAt = 0;   // strona listy; zostaje między odświeżeniami co minutę
function renderStubs(st, norm) {
  const { items, page, pages } = C.stubsPage(st, stubsAt);
  stubsAt = page;
  ui.pager.hidden = pages < 2;
  ui.pagerNewer.disabled = page === 0;
  ui.pagerOlder.disabled = page === pages - 1;
  const status = `Strona ${page + 1} z ${pages}`;
  if (ui.pagerStatus.textContent !== status) ui.pagerStatus.textContent = status;
  ui.stubsList.replaceChildren(...items.map((e, i) => {
    const p = C.wParts(e.startMs);
    const age = Math.min(1, (st.now - e.stopMs) / (C.RECENT_DAYS * 864e5));
    return el('li', { class: 'stub', style: `--age:${age.toFixed(2)};--tilt:${(i % 2 ? .6 : -.5)}deg` },
      el('span', { class: 'stub__num' }, `${p.d} ${C.MONTHS_GEN[p.m - 1]}`),
      el('span', { class: 'stub__rest' }, `${C.WEEKDAYS[p.wd]}, ${C.hhmm(e.startMs)}, ${e.channel}`),
      el('span', { class: 'stub__rel' }, C.relDay(e.startMs, st.now)),
    );
  }));
  ui.stubsEmpty.hidden = st.recent.length > 0;
  if (!st.recent.length && st.last) ui.stubsEmpty.textContent = nb(`W ostatnich 30 dniach nie leciał. Ostatnio: ${C.longDate(st.last.startMs)}, ${st.last.channel}.`);

  const first = norm.emisje[0];
  const count = norm.emisje.filter((e) => e.startMs <= st.now).length;
  ui.tally.textContent = first
    ? `Ta strona notuje emisje od ${C.wParts(first.startMs).d} ${C.MONTHS_GEN[C.wParts(first.startMs).m - 1]} ${C.wParts(first.startMs).y}. Do dziś naliczyła ${count} ${C.plural(count, 'emisję', 'emisje', 'emisji')}.`
    : '';
}

function setupPager() {
  const go = (step) => {
    if (!data) return;
    track(step > 0 ? 'ostatnie-starsze' : 'ostatnie-nowsze', step > 0 ? 'Ostatnie emisje: starsze' : 'Ostatnie emisje: nowsze');
    stubsAt += step;
    renderStubs(C.computeState(data, nowMs()), data);
    // Przyciski są pod listą, a nową stronę czyta się od góry. Bez płynnego przewijania: strony mają różną wysokość
    // i przeglądarka, poprawiając pozycję w trakcie, zatrzymywała się obok nagłówka.
    ui.stubsTitle.focus({ preventScroll: true });
    ui.stubsTitle.scrollIntoView({ block: 'start' });
  };
  ui.pagerNewer.addEventListener('click', () => go(-1));
  ui.pagerOlder.addEventListener('click', () => go(1));
}

function renderRelated(st) {
  ui.related.hidden = !st.related.length;
  // Jak w odpowiedzi na górze: data, obok drobniej „pojutrze”, niżej godzina, kanał i tytuł.
  ui.relatedList.replaceChildren(...st.related.map((r) =>
    el('li', {},
      el('span', { class: 'related__when' }, el('b', {}, cap(C.longDate(r.startMs))), ' ',
        el('span', { class: 'related__rel' }, r.startMs <= st.now ? 'teraz' : nb(C.relDay(r.startMs, st.now)))),
      el('b', {}, `${C.hhmm(r.startMs)}, ${r.channel}: `), `${r.title}${r.category ? ` (${r.category}${r.year ? `, ${r.year}` : ''})` : ''}`)));
}

// Odpowiedzi zwinięte; HTML z prerendera ma te same <details>, więc działają też bez JavaScriptu.
// Treść przebudowuje się tylko po zmianie, a otwarte pytanie zostaje otwarte.
let faqKey = '';
function renderFaq(st, norm) {
  const items = C.faq(st, norm, { live: true });
  const key = JSON.stringify(items);
  if (key === faqKey) return;
  faqKey = key;
  const open = new Set([...ui.faq.querySelectorAll('details[open]')].map((d) => d.dataset.id));
  ui.faq.replaceChildren(...items.map(({ id, q, a }) => {
    const item = el('details', { class: 'faq__item', 'data-id': id, open: open.has(id) },
      el('summary', { onclick: () => { if (!item.open) track(`pytanie-${id}`, `Pytanie: ${q}`); } }, el('h3', {}, q), svg(C.ICO_FAQ)),
      el('p', {}, C.tie(a)));
    return item;
  }));
}

function renderUpdated(norm) {
  const text = C.updatedSentence(norm);
  if (text) ui.updated.textContent = text;
}

// ---------- odwrocie ----------
function setupBack() {
  ui.rate.replaceChildren(...C.LINKS.map((l) =>
    el('li', {}, el('a', { href: l.url, rel: 'noopener', target: '_blank', onclick: () => track(`ocena-${l.id}`, `Oceń film: ${l.name}`) }, l.name, el('span', { class: 'sr-only' }, '(otwiera się w nowej karcie)'), svg(ICO_OUT)))));
  const flip = (on) => {
    track(on ? 'odwroc' : 'wroc-z-odwrotu', on ? 'Odwróć i oceń film' : 'Wróć na dzisiejszą kartkę');
    ui.sheet.classList.toggle('is-flipped', on);
    ui.flip.setAttribute('aria-expanded', String(on));
    ui.today.inert = on;
    ui.back.inert = !on;
    (on ? ui.back.querySelector('h2') : ui.flip).focus?.({ preventScroll: true });
  };
  ui.back.querySelector('h2').tabIndex = -1;
  ui.flip.addEventListener('click', () => flip(true));
  ui.unflip.addEventListener('click', () => flip(false));
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && ui.sheet.classList.contains('is-flipped')) flip(false); });
}

// ---------- udostępnianie ----------
// Po pobraniu obrazka: pole z zaznaczeniem zamiast strzałki z pudełka.
const ICO_DONE = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 4.5h15v15h-15zM8.3 12.4l2.7 2.7 4.8-5.6"/></svg>';

const SHARE_EVENTS = {
  shared: ['daj-znac-udostepnione', 'Daj znać znajomym: udostępnione'],
  downloaded: ['daj-znac-pobrane', 'Daj znać znajomym: obrazek pobrany'],
  cancelled: ['daj-znac-anulowane', 'Daj znać znajomym: anulowane'],
};

function setupShare() {
  const LABEL = ui.shareLabel.textContent;
  const icon = ui.share.querySelector('.ico');
  const done = svg(ICO_DONE);
  let busy = false, timer;
  const say = (text, ok = false) => {
    ui.shareLabel.textContent = text;
    ui.shareStatus.textContent = text;
    (ok ? icon : done).replaceWith(ok ? done : icon);
    clearTimeout(timer);
    timer = setTimeout(() => {
      ui.shareLabel.textContent = LABEL;
      ui.shareStatus.textContent = '';
      done.replaceWith(icon);
    }, 3500);
  };
  ui.share.addEventListener('click', async () => {
    if (busy || !data) return;
    busy = true;
    ui.share.setAttribute('aria-busy', 'true');
    try {
      const result = await S.shareStory(C.computeState(data, nowMs()));
      const [path, title] = SHARE_EVENTS[result] ?? [];
      if (path) track(path, title);
      if (result === 'downloaded') say('Obrazek pobrany', true);
    } catch (err) {
      track('daj-znac-blad', 'Daj znać znajomym: błąd');
      console.error(err);
      say('Nie wyszło, spróbuj jeszcze raz');
    } finally {
      busy = false;
      ui.share.removeAttribute('aria-busy');
    }
  });
}

// ---------- zdzieranie kartek do najbliższego Znachora ----------
function setupTear() {
  ui.tear.addEventListener('click', () => {
    const st = C.computeState(data, nowMs());
    if (!st.next || $('.tear-layer')) return;
    track('nastepna-emisja', 'Przejdź do następnej emisji');
    const from = C.dayIndex(st.now), to = C.dayIndex(st.next.startMs);
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const layer = el('div', { class: 'tear-layer' });
    const target = buildTargetPage(st.next, st);
    layer.append(target);
    const pages = [];
    if (!reduce) {
      for (let d = Math.min(to - 1, from + 30); d >= from; d--) {
        const ms = st.now + (d - from) * 864e5;
        const p = C.wParts(ms);
        const page = el('div', { class: `tear-page${p.wd === 0 || C.holiday(ms) ? ' is-red' : ''}`, 'aria-hidden': 'true' },
          el('b', {}, String(p.d)), el('span', {}, C.MONTHS_GEN[p.m - 1]));
        layer.append(page);
        pages.push(page);
      }
    }
    ui.sheet.append(layer);
    ui.tear.hidden = true;
    ui.sheet.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    const step = Math.max(70, Math.min(220, 1400 / Math.max(1, pages.length)));
    pages.reverse().forEach((pg, i) => setTimeout(() => pg.classList.add('is-off'), 300 + i * step));
    setTimeout(() => { pages.forEach((p) => p.remove()); target.querySelector('h2').focus({ preventScroll: true }); }, 300 + pages.length * step + 560);
    if (reduce) target.querySelector('h2').focus({ preventScroll: true });
    ui.today.inert = true;
  });
}

function buildTargetPage(e, st) {
  const now = st.now;
  const also = C.othersSentence(st, e);
  const p = C.wParts(e.startMs);
  const red = p.wd === 0 || Boolean(C.holiday(e.startMs));
  const back = el('button', { type: 'button', class: 'btn btn--primary' }, svg('<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>'), el('span', {}, 'Wróć do dzisiejszej kartki'));
  const page = el('section', { class: `page page--today tear-target${red ? ' is-red' : ''}`, 'aria-labelledby': 'h-cel' },
    el('p', { class: 'page__meta' }, C.relDay(e.startMs, now)),
    el('p', { class: 'page__weekday', 'aria-hidden': 'true' }, C.WEEKDAYS[p.wd]),
    el('p', { class: 'page__day', 'aria-hidden': 'true' }, String(p.d)),
    el('p', { class: 'page__month', 'aria-hidden': 'true' }, C.MONTHS_GEN[p.m - 1]),
    el('div', { class: 'answer draw' },
      el('h2', { id: 'h-cel', class: 'answer__head', tabindex: '-1' }, 'Tego dnia leci!'),
      el('p', { class: 'answer__detail' }, nb(cap(C.longDate(e.startMs))), el('br'), penSpan(`${C.hhmm(e.startMs)}, ${e.channel}`, 'Znachor!')),
      also ? el('p', { class: 'answer__also' }, also.replace(/^(Dziś|Jutro) także/, 'Tego dnia także')) : null),
    el('div', { class: 'actions' },
      el('button', { type: 'button', class: 'btn', onclick: () => { track('kalendarz-kartka', 'Dodaj do kalendarza: kartka następnej emisji'); C.downloadIcs(e); } },
        svg(ICO_CAL), el('span', {}, 'Dodaj do kalendarza')),
      back),
  );
  back.addEventListener('click', () => {
    track('wroc-z-kartki', 'Wróć do dzisiejszej kartki');
    page.closest('.tear-layer')?.remove();
    ui.today.inert = false;
    ui.tear.hidden = false;
    ui.tear.focus({ preventScroll: true });
  });
  return page;
}

// ---------- pętla ----------
function frame(now) {
  if (!data) return;
  const st = C.computeState(data, now);
  const day = C.dayIndex(now);
  const key = [st.kind, st.live?.id, st.next?.id, day, st.stale, Math.floor(now / 60000)].join('|');
  if (day !== lastDay) { renderDate(now); lastDay = day; }
  if (key !== lastKey) {
    const stateChanged = lastKey.split('|').slice(0, 3).join('|') !== key.split('|').slice(0, 3).join('|');
    if (stateChanged) renderAnswer(st);
    renderLeaves(st);
    renderStubs(st, data);
    renderRelated(st);
    renderFaq(st, data);
    lastKey = key;
  }
  renderTicking(st);
}

async function main() {
  setupBack();
  setupTear();
  setupShare();
  setupPager();
  renderDate(nowMs());
  lastDay = C.dayIndex(nowMs());
  try {
    data = await C.loadData('data/emisje.json');
    const shift = previewOffset(data);
    if (shift !== null) {
      offset = shift;
      preview = true;
      renderDate(nowMs());
      lastDay = C.dayIndex(nowMs());
    }
    renderUpdated(data);
    C.tick(frame, offset);
  } catch (err) {
    ui.head.textContent = 'Nie wiem.';
    ui.detail.textContent = 'Nie udało się wczytać programu TV. Odśwież stronę za chwilę.';
    console.error(err);
  }
}

main();
