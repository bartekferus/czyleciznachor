// „Daj znać znajomym!”: grafika 1080×1920 (format Instastory) z dzisiejszą kartką kalendarza.
// Rysuje ją przeglądarka, bez serwera i zewnętrznych usług. Na telefonie obrazek trafia do systemowego
// menu udostępniania (Instagram, Messenger, WhatsApp, „Zapisz obraz”); gdzie menu nie przyjmie pliku
// (zwykle na komputerze), obrazek się pobiera.

import * as C from './shared/core.js';

/** Adres drukowany na grafice: docelowa domena strony. */
export const SITE_ADDRESS = 'czyleciznachor.pl';

const W = 1080, H = 1920;     // format Stories
const BW = 920;               // szerokość bloczka
const BOARD_H = 372, CLIP_H = 46, FOOT_H = 110;
const FONTS = ['600 40px Archivo', '800 40px Archivo', '900 40px Archivo', '400 40px "PT Serif"', '700 40px "PT Serif"', '700 40px Caveat'];
// Ta sama odręczna pętla długopisu co na stronie (app.js), w polu 100 × 40.
const RING = 'M58 3C30 1 6 7 3 19c-3 13 22 19 50 18 27-1 45-7 44-18C96 8 74 2 47 4 36 5 26 7 20 10';

/** Emisja, którą pokazuje grafika: trwająca albo dzisiejsza. Inaczej null (przycisk się chowa). */
export function storyTarget(st) {
  if (st.live) return st.live;
  return st.next && C.dayIndex(st.next.startMs) === C.dayIndex(st.now) ? st.next : null;
}

// ---------- pomocnicze ----------

function tokens() {
  const cs = getComputedStyle(document.documentElement);
  const v = (n) => cs.getPropertyValue(`--${n}`).trim();
  return {
    wall: v('wall'), paper: v('paper'), paperDeep: v('paper-deep'), ink: v('ink'), inkSoft: v('ink-soft'), red: v('red'),
    board: v('board'), boardDeep: v('board-deep'), steel: v('steel'), steelDark: v('steel-dark'), wallpaper: v('wallpaper'),
  };
}

const hexRgb = (h) => h.replace('#', '').match(/../g).map((x) => parseInt(x, 16));
/** Mieszanie dwóch kolorów #rrggbb (canvas nie zna color-mix). */
function mix(a, b, t) {
  const [x, y] = [hexRgb(a), hexRgb(b)];
  return `rgb(${x.map((v, i) => Math.round(v * (1 - t) + y[i] * t)).join(', ')})`;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Nie wczytał się obrazek ${src.slice(0, 60)}`));
    img.src = src;
  });
}

const cssUrl = (value) => (/url\(["']?(.*?)["']?\)\s*$/.exec(value) || [])[1];
const upper = (s) => s.toLocaleUpperCase('pl');

/** Powtarzalny szum (ziarno papieru): ten sam przy każdym rysowaniu. */
function grain(color) {
  const size = 180;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const [r, g, b] = hexRgb(color);
  let seed = 1981;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
  for (let i = 0; i < img.data.length; i += 4) {
    img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b;
    img.data[i + 3] = Math.round(rand() ** 2 * 34);
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** Tekst z rozstrzeleniem (dodatnim albo ujemnym), z zachowaniem kerningu. Zwraca szerokość. */
function spaced(ctx, str, x, y, spacing = 0, align = 'left') {
  const chars = [...str];
  const width = ctx.measureText(str).width + spacing * (chars.length - 1);
  if (!spacing) {
    ctx.textAlign = align;
    ctx.fillText(str, x, y);
    ctx.textAlign = 'left';
    return width;
  }
  const x0 = align === 'center' ? x - width / 2 : align === 'right' ? x - width : x;
  ctx.textAlign = 'left';
  let prefix = '';
  chars.forEach((ch, i) => {
    ctx.fillText(ch, x0 + ctx.measureText(prefix).width + spacing * i, y);
    prefix += ch;
  });
  return width;
}

const spacedWidth = (ctx, str, spacing) => ctx.measureText(str).width + spacing * ([...str].length - 1);

/** Łamanie na wiersze; twarde spacje (nazwy stacji) zostają w jednym wierszu. */
function wrap(ctx, str, maxWidth) {
  const lines = [];
  let line = '';
  for (const word of str.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > maxWidth) { lines.push(line); line = word; } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

function roundedRect(ctx, x, y, w, h, [tl, tr, br, bl]) {
  ctx.beginPath();
  ctx.moveTo(x + tl, y);
  ctx.lineTo(x + w - tr, y); ctx.arcTo(x + w, y, x + w, y + tr, tr);
  ctx.lineTo(x + w, y + h - br); ctx.arcTo(x + w, y + h, x + w - br, y + h, br);
  ctx.lineTo(x + bl, y + h); ctx.arcTo(x, y + h, x, y + h - bl, bl);
  ctx.lineTo(x, y + tl); ctx.arcTo(x, y, x + tl, y, tl);
  ctx.closePath();
}

// ---------- rysowanie ----------

/** Treść kartki dla stanu strony. */
function copyFor(st, e) {
  const others = C.othersSentence(st, e);
  if (st.live && e === st.live) {
    return {
      head: 'Leci teraz!',
      line: `Od ${C.hhmm(e.startMs)} do ${C.hhmm(e.stopMs)} na kanale`,
      pen: e.channel, note: 'włączaj!',
      also: others,
    };
  }
  return {
    head: 'Dziś leci!',
    line: 'Szykuj chusteczki na',
    pen: `${C.hhmm(e.startMs)}, ${e.channel}`, note: 'Znachor!',
    also: others,
  };
}

function drawBoard(ctx, t, print) {
  ctx.save();
  roundedRect(ctx, 0, 0, BW, BOARD_H, [8, 8, 0, 0]);
  ctx.clip();
  const g = ctx.createLinearGradient(0, 0, 0, BOARD_H);
  g.addColorStop(0, t.board);
  g.addColorStop(1, mix(t.board, t.boardDeep, 0.3));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, BW, BOARD_H);
  // Druk Kosiby jak na szerokiej główce strony (style.css, od 480 px): włosy ok. 14 px pod krawędzią,
  // dół postaci pod spinką, tył głowy przy prawej krawędzi.
  const ph = (BOARD_H - 14) * 1.2968;
  const pw = ph * 915 / 804;
  ctx.drawImage(print, BW - pw * (1 - 0.1585), BOARD_H - ph * (1 - 0.2289), pw, ph);
  ctx.restore();

  // Tytuł mieści się na lewo od druku.
  ctx.fillStyle = t.ink;
  ctx.font = '900 100px Archivo';
  const fs = Math.min(100, Math.floor(100 * 420 / spacedWidth(ctx, 'Znachor?', -3.5)));
  ctx.font = `900 ${fs}px Archivo`;
  const top = 58;
  spaced(ctx, 'Czy leci', 44, top + fs * 0.74, -0.035 * fs);
  spaced(ctx, 'Znachor?', 44, top + fs * 0.74 + fs * 0.9, -0.035 * fs);
  ctx.fillStyle = '#3b2f12';   // ten sam brąz co podtytuł główki w style.css
  ctx.font = '600 24px Archivo';
  const subTop = top + fs * 1.64 + 50;
  ['Kalendarz emisji', '„Znachor”, 1981', 'reż. Jerzy Hoffman'].forEach((s, i) => spaced(ctx, upper(s), 46, subTop + i * 38, 3.8));

  // Gwóźdź.
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, .35)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 2;
  ctx.fillStyle = t.steelDark;
  ctx.beginPath(); ctx.arc(BW / 2, 20, 11, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawClip(ctx, t, y) {
  // Resztki zdartych kartek pod spinką.
  let seed = 7;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
  ctx.fillStyle = t.paperDeep;
  ctx.beginPath();
  ctx.moveTo(0, y);
  for (let x = 0; x <= BW; x += 9 + rand() * 10) ctx.lineTo(x, y + 5 + rand() * 11);
  ctx.lineTo(BW, y + 6);
  ctx.lineTo(BW, y);
  ctx.closePath();
  ctx.fill();

  const top = y - CLIP_H;
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, .22)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 6;
  ctx.fillStyle = t.steel;
  ctx.fillRect(0, top, BW, CLIP_H);
  ctx.restore();
  ctx.fillStyle = '#c4c8cc';
  ctx.fillRect(0, top, BW, 2);
  ctx.fillStyle = t.steelDark;
  ctx.fillRect(0, y - 4, BW, 4);
  for (const x of [32, BW - 32]) { ctx.beginPath(); ctx.arc(x, top + 23, 10, 0, Math.PI * 2); ctx.fill(); }
}

function drawPen(ctx, t, text, note, cx, baseline) {
  const fs = 50;
  ctx.font = `700 ${fs}px "PT Serif"`;
  const tw = ctx.measureText(text).width;
  const pad = 0.15 * fs;
  const sw = tw + 2 * pad, sh = 1.4 * fs;
  const noteFs = 64;
  ctx.font = `700 ${noteFs}px Caveat`;
  const nw = ctx.measureText(note).width;
  // Pętla na środku; jeśli dopisek nie mieści się z prawej, cała grupa przesuwa się w lewo.
  let sx = cx - sw / 2;
  const overflow = sx + sw + 0.45 * noteFs + nw - (BW - 34);
  if (overflow > 0) sx -= overflow;
  const sTop = baseline - 1.08 * fs;

  ctx.fillStyle = t.ink;
  ctx.font = `700 ${fs}px "PT Serif"`;
  ctx.fillText(text, sx + pad, baseline);

  const rx = sx - 0.12 * sw, ry = sTop - 0.12 * sh, rw = 1.24 * sw, rh = 1.28 * sh;
  const ring = new Path2D();
  ring.addPath(new Path2D(RING), new DOMMatrix().translate(rx, ry).scale(rw / 100, rh / 40));
  ctx.strokeStyle = t.red; ctx.lineWidth = 4.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.stroke(ring);

  ctx.save();
  ctx.fillStyle = t.red;
  ctx.font = `700 ${noteFs}px Caveat`;
  ctx.translate(sx + sw + 0.45 * noteFs + nw / 2, sTop - 0.55 * noteFs + noteFs / 2);
  ctx.rotate(-8 * Math.PI / 180);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(note, 0, 0);
  ctx.restore();
  ctx.textBaseline = 'alphabetic';
}

function drawBlock(st, e, t, print) {
  const c = document.createElement('canvas');
  c.width = BW; c.height = 1800;
  const ctx = c.getContext('2d');
  ctx.textBaseline = 'alphabetic';
  const cx = BW / 2;
  const p = C.wParts(st.now);
  const hol = C.holiday(st.now);
  const red = p.wd === 0 || Boolean(hol);
  const { doy, left } = C.dayOfYear(st.now);
  const copy = copyFor(st, e);

  // Układ kartki (linie bazowe), zanim cokolwiek się narysuje: wysokość zależy od treści.
  ctx.font = '400 36px "PT Serif"';
  const alsoLines = copy.also ? wrap(ctx, copy.also, 760) : [];
  const y0 = BOARD_H + CLIP_H;
  let y = y0;
  const at = {};
  at.meta = (y += 78);
  at.weekday = (y += 72);
  at.day = (y += 300);
  at.month = (y += 88);
  if (hol) at.holiday = (y += 58);
  at.rule = (y += 44);
  at.head = (y += 4 + 126);
  at.line = (y += 84);
  at.pen = (y += 86);
  at.also = alsoLines.map((_, i) => (y += i ? 50 : 94));
  const pageBottom = y + 60;
  const height = pageBottom + FOOT_H;

  // Kartka: papier z ziarnem i perforacją.
  ctx.fillStyle = t.paper;
  ctx.fillRect(0, y0, BW, pageBottom - y0);
  ctx.save();
  const noise = ctx.createPattern(grain(t.inkSoft), 'repeat');
  noise.setTransform(new DOMMatrix().scale(2));
  ctx.fillStyle = noise;
  ctx.fillRect(0, y0, BW, pageBottom - y0);
  ctx.restore();
  ctx.fillStyle = t.paperDeep;
  for (let x = 30; x <= BW - 30; x += 14) { ctx.beginPath(); ctx.arc(x, y0 + 30, 2.3, 0, Math.PI * 2); ctx.fill(); }

  ctx.fillStyle = t.inkSoft;
  ctx.font = '600 24px Archivo';
  spaced(ctx, upper(`${doy}. dzień roku · zostało ${left}`), cx, at.meta, 4.8, 'center');

  ctx.fillStyle = red ? t.red : t.ink;
  ctx.font = '800 40px Archivo';
  spaced(ctx, upper(C.WEEKDAYS[p.wd]), cx + 6, at.weekday, 12, 'center');
  ctx.font = '900 396px Archivo';
  spaced(ctx, String(p.d), cx, at.day, -0.04 * 396, 'center');

  ctx.fillStyle = t.red;
  ctx.font = '800 56px Archivo';
  spaced(ctx, upper(C.MONTHS_GEN[p.m - 1]), cx + 7, at.month, 13.4, 'center');
  if (hol) {
    ctx.font = '800 34px Archivo';
    spaced(ctx, hol, cx, at.holiday, 1.4, 'center');
  }

  ctx.fillStyle = t.ink;
  ctx.fillRect(50, at.rule, BW - 100, 4);

  ctx.fillStyle = t.red;
  ctx.font = '900 128px Archivo';
  spaced(ctx, copy.head, cx, at.head, -0.03 * 128, 'center');

  ctx.fillStyle = t.ink;
  ctx.font = '400 50px "PT Serif"';
  spaced(ctx, copy.line, cx, at.line, 0, 'center');
  drawPen(ctx, t, copy.pen, copy.note, cx, at.pen);

  ctx.fillStyle = t.inkSoft;
  ctx.font = '400 36px "PT Serif"';
  alsoLines.forEach((line, i) => spaced(ctx, line, cx, at.also[i], 0, 'center'));

  // Tył tektury z adresem strony.
  const g = ctx.createLinearGradient(0, pageBottom, 0, height);
  g.addColorStop(0, t.boardDeep);
  g.addColorStop(1, '#a97f2c');   // ten sam dół tektury co w stopce strony
  ctx.fillStyle = g;
  roundedRect(ctx, 0, pageBottom, BW, FOOT_H, [0, 0, 8, 8]);
  ctx.fill();
  ctx.fillStyle = '#22190a';
  ctx.font = '800 34px Archivo';
  spaced(ctx, SITE_ADDRESS, cx, pageBottom + FOOT_H / 2 + 12, 0.7, 'center');

  drawBoard(ctx, t, print);
  drawClip(ctx, t, y0);
  return { canvas: c, height };
}

/** Rysuje grafikę 1080×1920 dla bieżącego stanu. */
export async function renderStory(st) {
  const e = storyTarget(st);
  if (!e) throw new Error('Dziś nie ma emisji do pokazania.');
  await Promise.all(FONTS.map((f) => document.fonts.load(f)));
  const t = tokens();
  const [print, tile] = await Promise.all([
    loadImage(new URL('img/kosiba-druk-800.webp', document.baseURI).href),   // ten sam druk co w główce strony
    loadImage(cssUrl(t.wallpaper)),
  ]);
  const block = drawBlock(st, e, t, print);

  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = t.wall;
  ctx.fillRect(0, 0, W, H);
  const tile2 = document.createElement('canvas');
  tile2.width = tile2.height = 72;
  tile2.getContext('2d').drawImage(tile, 0, 0, 72, 72);
  ctx.fillStyle = ctx.createPattern(tile2, 'repeat');
  ctx.fillRect(0, 0, W, H);

  // Bloczek między paskami Instagrama (u góry nazwa konta, u dołu pole odpowiedzi): pas od 220 do 1700 px.
  // Dłuższa treść (święto, kilka emisji) zmniejsza cały bloczek, zamiast wchodzić pod pasek.
  const SAFE_TOP = 220, SAFE_H = 1480;
  const s = Math.min(1, SAFE_H / block.height);
  const dw = BW * s, dh = block.height * s;
  const x = (W - dw) / 2;
  const y = Math.round(SAFE_TOP + (SAFE_H - dh) / 2);
  ctx.save();
  ctx.shadowColor = 'rgba(8, 28, 48, .45)'; ctx.shadowBlur = 60; ctx.shadowOffsetY = 36;
  ctx.fillStyle = t.paper;
  ctx.fillRect(x + 8, y + 12, dw - 16, dh - 16);
  ctx.restore();
  ctx.drawImage(block.canvas, 0, 0, BW, block.height, x, y, dw, dh);
  return c;
}

// ---------- udostępnianie ----------

let cache = { key: '', promise: null };

const keyFor = (st) => {
  const e = storyTarget(st);
  return e ? [C.dayIndex(st.now), e.id, st.live ? 'live' : 'dzis', C.sameDayOthers(st, e).map((x) => x.id).join(',')].join('|') : '';
};

/** Przygotowuje plik zawczasu: menu udostępniania musi otworzyć się zaraz po dotknięciu przycisku. */
export function prepareStory(st) {
  const key = keyFor(st);
  if (!key) return null;
  if (cache.key !== key) {
    const e = storyTarget(st);
    const p = C.wParts(e.startMs);
    const name = `znachor-${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}.png`;
    const promise = renderStory(st)
      .then((canvas) => new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Pusty obrazek'))), 'image/png')))
      .then((blob) => new File([blob], name, { type: 'image/png' }));
    promise.catch(() => { if (cache.promise === promise) cache = { key: '', promise: null }; });
    cache = { key, promise };
  }
  return cache.promise;
}

function download(file) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url; a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** 'shared' | 'cancelled' | 'downloaded'; błąd przygotowania obrazka leci wyżej. */
export async function shareStory(st) {
  const file = await prepareStory(st);
  if (!file) throw new Error('Dziś nie ma emisji do pokazania.');
  if (navigator.canShare?.({ files: [file] })) {
    try {
      // Sam plik, bez tekstu i linku: z tekstem część aplikacji (m.in. Instagram) znika z menu. Adres jest na grafice.
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (err) {
      if (err.name === 'AbortError') return 'cancelled';
      // NotAllowedError i inne: przeglądarka nie otworzyła menu, więc obrazek się pobiera.
    }
  }
  download(file);
  return 'downloaded';
}
