// Silnik strony: stany, czas warszawski, polskie formaty, kalendarz .ics.
// Czyste funkcje (bez DOM), więc da się je testować w Node.

export const TZ = 'Europe/Warsaw';
export const SOON_MS = 24 * 3600e3;        // próg dużego odliczania
export const RECENT_DAYS = 30;             // „niedawno”
export const STUBS_PER_PAGE = 10;          // „Ostatnie emisje” na jednej stronie listy
export const STALE_MS = 24 * 3600e3;       // dane starsze niż doba = mogą być nieaktualne
const DAY = 864e5;

export const LINKS = [
  { id: 'filmweb', name: 'Filmweb', url: 'https://www.filmweb.pl/film/Znachor-1981-1175' },
  { id: 'letterboxd', name: 'Letterboxd', url: 'https://letterboxd.com/film/the-quack/' },
  { id: 'imdb', name: 'IMDb', url: 'https://www.imdb.com/title/tt0084953/' },
];

// ---------- czas ----------

const partsFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: TZ, hourCycle: 'h23', weekday: 'short',
  year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
});
const WD = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** Składowe daty w Warszawie: { y, m (1-12), d, h, mi, s, wd (0=niedziela) } */
export function wParts(ms) {
  const o = {};
  for (const p of partsFmt.formatToParts(new Date(ms))) o[p.type] = p.value;
  return { y: +o.year, m: +o.month, d: +o.day, h: +o.hour, mi: +o.minute, s: +o.second, wd: WD[o.weekday] };
}

/** Numer dnia w kalendarzu (niezależny od godziny), do porównań „dziś/jutro”. */
export function dayIndex(ms) {
  const p = wParts(ms);
  return Math.round(Date.UTC(p.y, p.m - 1, p.d) / DAY);
}

export const WEEKDAYS = ['niedziela', 'poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota'];
export const WEEKDAYS_SHORT = ['niedz.', 'pon.', 'wt.', 'śr.', 'czw.', 'pt.', 'sob.'];
/** „w niedzielę”, „we wtorek”… – do zdań typu „leciał w czwartek”. */
export const ON_WEEKDAY = ['w niedzielę', 'w poniedziałek', 'we wtorek', 'w środę', 'w czwartek', 'w piątek', 'w sobotę'];
export const MONTHS = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'];
export const MONTHS_GEN = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];

const pad = (n) => String(n).padStart(2, '0');
export const hhmm = (ms) => { const p = wParts(ms); return `${pad(p.h)}:${pad(p.mi)}`; };
export const ddmm = (ms) => { const p = wParts(ms); return `${pad(p.d)}.${pad(p.m)}`; };
export const longDate = (ms) => { const p = wParts(ms); return `${WEEKDAYS[p.wd]}, ${p.d} ${MONTHS_GEN[p.m - 1]}`; };
/** „w czwartek, 10 grudnia” */
export const onDate = (ms) => { const p = wParts(ms); return `${ON_WEEKDAY[p.wd]}, ${p.d} ${MONTHS_GEN[p.m - 1]}`; };

/** Polska odmiana: plural(5, 'dzień', 'dni', 'dni') */
export function plural(n, one, few, many) {
  const a = Math.abs(n);
  if (a === 1) return one;
  const t = a % 10, h = a % 100;
  return t >= 2 && t <= 4 && (h < 12 || h > 14) ? few : many;
}

/** „dziś”, „jutro”, „pojutrze”, „za 8 dni”, „wczoraj”, „przedwczoraj”, „3 dni temu” */
export function relDay(ms, now) {
  const diff = dayIndex(ms) - dayIndex(now);
  if (diff === 0) return 'dziś';
  if (diff === 1) return 'jutro';
  if (diff === 2) return 'pojutrze';
  if (diff === -1) return 'wczoraj';
  if (diff === -2) return 'przedwczoraj';
  return diff > 0 ? `za ${diff} ${plural(diff, 'dzień', 'dni', 'dni')}` : `${-diff} ${plural(-diff, 'dzień', 'dni', 'dni')} temu`;
}

/** Rozbicie czasu na dni/godz/min/sek. */
export function split(ms) {
  const t = Math.max(0, Math.floor(ms / 1000));
  return { days: Math.floor(t / 86400), hours: Math.floor((t % 86400) / 3600), minutes: Math.floor((t % 3600) / 60), seconds: t % 60 };
}

/** „2 godz. 14 min” – krótko, do zdań. */
export function durationText(ms) {
  const { days, hours, minutes } = split(ms);
  const out = [];
  if (days) out.push(`${days} ${plural(days, 'dzień', 'dni', 'dni')}`);
  if (hours) out.push(`${hours} godz.`);
  if (!days && minutes) out.push(`${minutes} min`);
  return out.join(' ') || 'mniej niż minutę';
}

// ---------- stan ----------

/** Odczytuje ?now=… (do podglądu stanów), w przeciwnym razie zegar przeglądarki. */
export function clockOffsetFromUrl(search = (typeof location !== 'undefined' ? location.search : '')) {
  const v = new URLSearchParams(search).get('now');
  if (!v) return 0;
  const t = Date.parse(v);
  return Number.isFinite(t) ? t - Date.now() : 0;
}

export function normalize(data) {
  const emisje = (data?.emisje || [])
    .map((e) => ({ ...e, startMs: Date.parse(e.start), stopMs: Date.parse(e.stop) }))
    .filter((e) => Number.isFinite(e.startMs) && Number.isFinite(e.stopMs))
    .sort((a, b) => a.startMs - b.startMs);
  const powiazane = (data?.powiazane || [])
    .map((e) => ({ ...e, startMs: Date.parse(e.start), stopMs: Date.parse(e.stop) }))
    .filter((e) => Number.isFinite(e.startMs));
  return { ...data, emisje, powiazane, generatedMs: Date.parse(data?.generatedAt) };
}

/**
 * Stan strony w chwili `now`.
 * kind: 'live' (leci teraz) | 'soon' (≤24 h) | 'next' (jest w programie) | 'none' (brak w programie)
 */
export function computeState(norm, now) {
  // Dwa kanały mogą nadawać film w tym samym czasie: `live` to ten, który zaczął pierwszy, `lives` to wszystkie.
  const lives = norm.emisje.filter((e) => e.startMs <= now && now < e.stopMs);
  const live = lives[0] || null;
  const upcoming = norm.emisje.filter((e) => e.startMs > now);
  const past = norm.emisje.filter((e) => e.stopMs <= now).reverse();
  const recent = past.filter((e) => now - e.stopMs <= RECENT_DAYS * DAY);
  const next = upcoming[0] || null;
  const kind = live ? 'live' : next ? (next.startMs - now <= SOON_MS ? 'soon' : 'next') : 'none';
  const yearStart = Date.parse(`${wParts(now).y}-01-01T00:00:00+01:00`);
  return {
    kind, now, live, lives, next, upcoming, recent,
    last: past[0] || null,
    countThisYear: norm.emisje.filter((e) => e.startMs >= yearStart && e.startMs <= now).length,
    related: norm.powiazane.filter((p) => p.stopMs > now),
    progress: live ? { elapsed: now - live.startMs, total: live.stopMs - live.startMs, left: live.stopMs - now } : null,
    countdown: next ? next.startMs - now : null,
    stale: !Number.isFinite(norm.generatedMs) || now - norm.generatedMs > STALE_MS,
    generatedMs: norm.generatedMs,
  };
}

/** Pozostałe emisje (trwające albo przyszłe) z tego samego dnia co `e`, np. druga stacja wieczorem. */
export function sameDayOthers(st, e) {
  const day = dayIndex(e.startMs);
  return [...st.lives, ...st.upcoming].filter((x) => x !== e && dayIndex(x.startMs) === day);
}

/**
 * Kartki w „Kolejnych emisjach”: tylko od jutra. Dzisiejsze emisje (trwająca, późniejsza, druga stacja)
 * są już na dzisiejszej kartce, więc w liście byłyby drugi raz.
 */
export function laterLeaves(st) {
  const today = dayIndex(st.now);
  return st.upcoming.filter((e) => dayIndex(e.startMs) > today);
}

/** Strona listy „Ostatnie emisje” (od 0, od najnowszych). Numer spoza zakresu trafia na najbliższą istniejącą stronę. */
export function stubsPage(st, page = 0) {
  const pages = Math.max(1, Math.ceil(st.recent.length / STUBS_PER_PAGE));
  const current = Math.min(Math.max(0, page), pages - 1);
  return { items: st.recent.slice(current * STUBS_PER_PAGE, (current + 1) * STUBS_PER_PAGE), page: current, pages };
}

/**
 * Zdanie o pozostałych emisjach tego dnia albo null.
 * „Równolegle leci też na kanale TVP Polonia.” / „Jutro także: 20:00, Novela TV.”
 * Godzina z nazwą stacji jest spięta twardymi spacjami, żeby wiersz nie łamał się w środku („TVP / Polonia”).
 */
export function othersSentence(st, e) {
  const others = sameDayOthers(st, e);
  if (!others.length) return null;
  const nb = (s) => s.replace(/ /g, '\u00a0');
  const parallel = others.filter((x) => x.startMs <= st.now);
  const later = others.filter((x) => x.startMs > st.now);
  const out = [];
  if (parallel.length) out.push(`Równolegle leci też na ${parallel.length > 1 ? 'kanałach' : 'kanale'} ${parallel.map((x) => nb(x.channel)).join(' i ')}.`);
  if (later.length) {
    const diff = dayIndex(e.startMs) - dayIndex(st.now);
    const when = diff === 0 ? (e.startMs <= st.now ? 'Dziś jeszcze' : 'Dziś także') : diff === 1 ? 'Jutro także' : 'Tego dnia także';
    out.push(`${when}: ${later.map((x) => nb(`${hhmm(x.startMs)}, ${x.channel}`)).join('; ')}.`);
  }
  return out.join(' ');
}

/** Skąd wiemy o emisji: „wg epg.ovh”, „wg programu nadawcy, koniec szacunkowy”. */
export function sourceText(e) {
  const names = { 'epg.ovh': 'epg.ovh', reczne: 'programu nadawcy' };
  const s = (e.sources || []).map((x) => names[x] || x);
  const by = s.length > 1 ? `wg ${s.join(' i ')}` : `wg ${s[0] || 'programu TV'}`;
  return e.stopEstimated ? `${by}, koniec szacunkowy` : by;
}

/** Wiersz w stopce: „Ostatnia aktualizacja programu TV: czwartek, 3 grudnia, 14:06.” albo null bez daty. */
export function updatedSentence(norm) {
  if (!Number.isFinite(norm.generatedMs)) return null;
  const fail = Object.entries(norm.sources || {}).filter(([, s]) => !s.ok).map(([k]) => k);
  return `Ostatnia aktualizacja programu TV: ${longDate(norm.generatedMs)}, ${hhmm(norm.generatedMs)}.` +
    (fail.length ? ` Tym razem nie odpowiedziało: ${fail.join(', ')}.` : '');
}

/** Odpowiedź w jednym zdaniu (np. do <title> i komunikatów aria-live). */
export function answerSentence(st) {
  if (st.kind === 'live') return `Tak! Znachor leci teraz na kanale ${st.live.channel}, do ${hhmm(st.live.stopMs)}.`;
  if (st.kind === 'soon') return `Niedługo: ${relDay(st.next.startMs, st.now)} o ${hhmm(st.next.startMs)} na kanale ${st.next.channel}.`;
  if (st.kind === 'next') return `Nie dziś. Najbliżej: ${longDate(st.next.startMs)}, ${hhmm(st.next.startMs)}, ${st.next.channel}.`;
  return st.last
    ? `Na razie nie. Ostatnio leciał ${relDay(st.last.startMs, st.now)} na kanale ${st.last.channel}.`
    : 'Na razie nie ma go w programie.';
}

// ---------- tytuł i pytania (dla ludzi i wyszukiwarek) ----------
// Pełne daty, bez „dziś” i „jutro”: prerender wpisuje te same zdania w HTML, a ten żyje w wyszukiwarce dłużej niż dzień.

/** „10 grudnia 2026”: rok, gdy inny niż `year`. */
const dayMonth = (ms, year) => { const p = wParts(ms); return `${p.d} ${MONTHS_GEN[p.m - 1]}${p.y !== year ? ` ${p.y}` : ''}`; };
/** „piątek, 18 grudnia, 16:00, Novela TV” */
const listItem = (e, year) => `${WEEKDAYS[wParts(e.startMs).wd]}, ${dayMonth(e.startMs, year)}, ${hhmm(e.startMs)}, ${e.channel}`;

/** Strzałka przy zwiniętym pytaniu (obraca się po rozwinięciu). */
export const ICO_FAQ = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9.5l6 6 6-6"/></svg>';

/** Twarde spacje: liczba ani jednoliterowe „o”, „w”, „z”, „i” nie zostają same na końcu wiersza. */
export const tie = (s) => s.replace(/(?<=^|[\s(])([aiouwzAIOUWZ]) /g, '$1\u00a0').replace(/(\d) /g, '$1\u00a0');

/** Tytuł strony (karta przeglądarki i wynik wyszukiwania) poza chwilami, gdy film leci albo zaraz się zacznie. */
export function pageTitle(st) {
  const first = st.lives[0] || st.next;
  return first
    ? `Kiedy leci Znachor w TV? Najbliżej ${dayMonth(first.startMs, wParts(st.now).y)}, ${first.channel}`
    : 'Kiedy leci Znachor w TV? Kalendarz emisji „Znachora” (1981)';
}

/**
 * Święto, przed którym ludzie szukają „Znachora” w programie, jeśli `now` wypada do 40 dni przed nim albo w jego trakcie.
 * { q: pytanie, label: „24–26 grudnia 2026”, from, to: numery dni jak w dayIndex() } albo null.
 */
export function occasion(now) {
  const y = wParts(now).y;
  const idx = (utc) => Math.round(utc / DAY);
  const e = idx(easter(y));
  const all = [
    { q: `Kiedy „Znachor” w Wielkanoc ${y}?`, from: e - 2, to: e + 1 },                       // Wielki Piątek – Poniedziałek Wielkanocny
    { q: `Kiedy „Znachor” we Wszystkich Świętych ${y}?`, from: idx(Date.UTC(y, 10, 1)), to: idx(Date.UTC(y, 10, 1)) },
    { q: `Kiedy „Znachor” w święta Bożego Narodzenia ${y}?`, from: idx(Date.UTC(y, 11, 24)), to: idx(Date.UTC(y, 11, 26)) },
  ];
  const today = dayIndex(now);
  const o = all.find((x) => today >= x.from - 40 && today <= x.to);
  if (!o) return null;
  const a = new Date(o.from * DAY), b = new Date(o.to * DAY);
  const [da, ma, db, mb] = [a.getUTCDate(), MONTHS_GEN[a.getUTCMonth()], b.getUTCDate(), MONTHS_GEN[b.getUTCMonth()]];
  const label = o.from === o.to ? `${da} ${ma} ${y}` : ma === mb ? `${da}–${db} ${ma} ${y}` : `${da} ${ma} – ${db} ${mb} ${y}`;
  return { ...o, label };
}

/**
 * Pytania z odpowiedziami pod listami emisji: [{ id, q, a }], zwykły tekst. `id` jest stałe (licznik kliknięć,
 * otwarte pytanie zostaje otwarte po odświeżeniu treści), a treść pytania o święta zmienia się co rok.
 * live: true tylko w przeglądarce, gdzie zegar jest aktualny („Leci teraz…”).
 */
export function faq(st, norm, { live = false } = {}) {
  const year = wParts(st.now).y;
  const out = [];

  // 1. Kiedy leci?
  const items = [...st.lives, ...st.upcoming];
  let a;
  if (items.length) {
    const nowLive = live && st.lives.length;
    const first = nowLive ? st.lives[0] : items[0];
    const rest = items.filter((e) => e !== first);
    a = nowLive
      ? `Leci teraz na kanale ${first.channel}, do ${hhmm(first.stopMs)}.`
      : `Najbliżej ${onDate(first.startMs)} ${wParts(first.startMs).y}, o ${hhmm(first.startMs)} na kanale ${first.channel}.`;
    if (rest.length) {
      const more = rest.length - 6;
      a += ` Potem: ${rest.slice(0, 6).map((e) => listItem(e, year)).join('; ')}` +
        (more > 0 ? ` i jeszcze ${more} ${plural(more, 'emisja', 'emisje', 'emisji')} (lista wyżej).` : '.');
    }
  } else {
    a = 'Na razie nie ma go w programie TV.' +
      (st.last ? ` Ostatnio leciał ${onDate(st.last.startMs)} ${wParts(st.last.startMs).y}, na kanale ${st.last.channel}.` : '') +
      ' Program znamy na kilka dni naprzód, więc nowa emisja pojawi się tu, gdy tylko trafi do programu.';
  }
  out.push({ id: 'kiedy', q: 'Kiedy leci „Znachor” w telewizji?', a });

  // 2. Przed świętami: Wielkanoc, Wszystkich Świętych, Boże Narodzenie.
  const o = occasion(st.now);
  if (o) {
    const during = norm.emisje.filter((e) => dayIndex(e.startMs) >= o.from && dayIndex(e.startMs) <= o.to);
    const later = ' Nowe emisje pojawiają się tu, gdy tylko trafią do programu TV.';
    out.push({
      id: 'swieta',
      q: o.q,
      a: during.length
        ? `Emisje ${o.from === o.to ? '' : 'w dniach '}${o.label}: ${during.map((e) => listItem(e, year)).join('; ')}.` +
          (dayIndex(st.now) < o.from ? ` Lista może się jeszcze wydłużyć.${later}` : '')
        : `Na razie żadna stacja nie ma go w programie na ${o.label}.${later}`,
    });
  }

  // 3. Który „Znachor”? Część szukających ma na myśli wersję z 2023 roku.
  const remake = st.related.find((r) => /^znachor\b/i.test(r.title) && String(r.year) === '2023');
  out.push({
    id: 'ktory',
    q: 'Który to „Znachor”?',
    a: 'Film Jerzego Hoffmana z 1981 roku według powieści Tadeusza Dołęgi-Mostowicza, z Jerzym Bińczyckim w roli profesora Wilczura ' +
      'i Anną Dymną jako Marysią. Nowsza ekranizacja z 2023 roku (reż. Michał Gazda) to osobny film i strona nie liczy jej emisji.' +
      (remake ? ` Też bywa w telewizji: najbliżej ${listItem(remake, year)}.` : ''),
  });
  return out;
}

// ---------- kalendarz Polski: święta, wschód i zachód słońca, faza księżyca ----------

function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return Date.UTC(y, month - 1, day);
}

/** Nazwa święta państwowego w Polsce albo null. */
export function holiday(ms) {
  const p = wParts(ms);
  const fixed = {
    '1-1': 'Nowy Rok', '1-6': 'Trzech Króli', '5-1': 'Święto Pracy', '5-3': 'Święto Konstytucji 3 Maja',
    '8-15': 'Wniebowzięcie NMP', '11-1': 'Wszystkich Świętych', '11-11': 'Narodowe Święto Niepodległości',
    '12-25': 'Boże Narodzenie', '12-26': 'Drugi dzień świąt',
  };
  if (p.y >= 2025) fixed['12-24'] = 'Wigilia';
  const key = `${p.m}-${p.d}`;
  if (fixed[key]) return fixed[key];
  const e = easter(p.y), today = Date.UTC(p.y, p.m - 1, p.d);
  const off = Math.round((today - e) / DAY);
  return { 0: 'Wielkanoc', 1: 'Poniedziałek Wielkanocny', 49: 'Zesłanie Ducha Świętego', 60: 'Boże Ciało' }[off] || null;
}

export function dayOfYear(ms) {
  const p = wParts(ms);
  const doy = Math.round((Date.UTC(p.y, p.m - 1, p.d) - Date.UTC(p.y, 0, 1)) / DAY) + 1;
  const len = (p.y % 4 === 0 && p.y % 100 !== 0) || p.y % 400 === 0 ? 366 : 365;
  return { doy, left: len - doy };
}

/** Wschód i zachód słońca w Warszawie (algorytm NOAA), jako ms UTC. */
export function sunTimes(ms, lat = 52.2297, lon = 21.0122) {
  const p = wParts(ms);
  const rad = Math.PI / 180;
  const N = dayOfYear(ms).doy;
  const calc = (rising) => {
    const lngHour = lon / 15;
    const t = N + ((rising ? 6 : 18) - lngHour) / 24;
    const M = 0.9856 * t - 3.289;
    let L = M + 1.916 * Math.sin(M * rad) + 0.02 * Math.sin(2 * M * rad) + 282.634;
    L = (L + 360) % 360;
    let RA = Math.atan(0.91764 * Math.tan(L * rad)) / rad;
    RA = (RA + 360) % 360;
    RA = (RA + Math.floor(L / 90) * 90 - Math.floor(RA / 90) * 90) / 15;
    const sinDec = 0.39782 * Math.sin(L * rad), cosDec = Math.cos(Math.asin(sinDec));
    const cosH = (Math.cos(90.833 * rad) - sinDec * Math.sin(lat * rad)) / (cosDec * Math.cos(lat * rad));
    if (cosH > 1 || cosH < -1) return null;
    const H = (rising ? 360 - Math.acos(cosH) / rad : Math.acos(cosH) / rad) / 15;
    const T = H + RA - 0.06571 * t - 6.622;
    const UT = ((T - lngHour) % 24 + 24) % 24;
    return Date.UTC(p.y, p.m - 1, p.d) + UT * 3600e3;
  };
  return { rise: calc(true), set: calc(false) };
}

/** Faza księżyca: 0 = nów, 0.5 = pełnia. */
export function moonPhase(ms) {
  const synodic = 29.530588853;
  const days = (ms - Date.UTC(2000, 0, 6, 18, 14)) / DAY;
  const phase = ((days % synodic) + synodic) % synodic / synodic;
  const names = ['nów', 'przybywa', 'pierwsza kwadra', 'przybywa', 'pełnia', 'ubywa', 'ostatnia kwadra', 'ubywa'];
  return { phase, name: names[Math.round(phase * 8) % 8] };
}

// ---------- .ics ----------

const icsTime = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const icsText = (s) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');

export function icsFor(e, now = Date.now()) {
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Czy leci Znachor//PL', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${e.id}@czyleciznachor`,
    `DTSTAMP:${icsTime(now)}`,
    `DTSTART:${icsTime(e.startMs)}`,
    `DTEND:${icsTime(e.stopMs)}`,
    `SUMMARY:${icsText(`Znachor (1981) w ${e.channel}`)}`,
    `DESCRIPTION:${icsText('Emisja filmu „Znachor” w reżyserii Jerzego Hoffmana. Godzina według programu TV: nadawca może ją zmienić.')}`,
    `LOCATION:${icsText(e.channel)}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT30M', `DESCRIPTION:${icsText(`Za 30 minut Znachor w ${e.channel}`)}`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ];
  return lines.join('\r\n') + '\r\n';
}

export function icsFileName(e) {
  const p = wParts(e.startMs);
  return `znachor-${p.y}-${pad(p.m)}-${pad(p.d)}-${pad(p.h)}${pad(p.mi)}.ics`;
}

// ---------- przeglądarka ----------

export async function loadData(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Nie udało się wczytać danych (${res.status})`);
  return normalize(await res.json());
}

/** Wywołuje cb(now) teraz i na początku każdej kolejnej sekundy. Zwraca funkcję zatrzymującą. */
export function tick(cb, offset = 0) {
  let timer;
  const run = () => {
    const now = Date.now() + offset;
    cb(now);
    timer = setTimeout(run, 1000 - (now % 1000) + 5);
  };
  run();
  return () => clearTimeout(timer);
}

export function downloadIcs(e) {
  const blob = new Blob([icsFor(e)], { type: 'text/calendar;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = icsFileName(e);
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
