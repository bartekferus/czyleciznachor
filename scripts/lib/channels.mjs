// Nazwy kanałów: klucz do porównań i ładna nazwa do wyświetlenia.

const KNOWN = {
  TVP1: 'TVP1', TVP2: 'TVP2', TVP3: 'TVP3', TVPPOLONIA: 'TVP Polonia', TVPKULTURA: 'TVP Kultura',
  TVPHISTORIA: 'TVP Historia', TVPSERIALE: 'TVP Seriale', TVPROZRYWKA: 'TVP Rozrywka', TVPDOKUMENT: 'TVP Dokument',
  TVPWORLD: 'TVP World', TVPINFO: 'TVP Info', TVPABC: 'TVP ABC',
  POLSAT: 'Polsat', POLSAT2: 'Polsat 2', POLSATFILM: 'Polsat Film', POLSATCAFE: 'Polsat Café', POLSATPLAY: 'Polsat Play',
  POLSATRODZINA: 'Polsat Rodzina', POLSATSERIALE: 'Polsat Seriale',
  TVN: 'TVN', TVN7: 'TVN7', TVNFABULA: 'TVN Fabuła', TV4: 'TV4', TV6: 'TV6', TVPULS: 'TV Puls', PULS2: 'Puls 2',
  ZOOMTV: 'Zoom TV', NOVELATV: 'Novela TV', STOPKLATKA: 'Stopklatka', STOPKLATKATV: 'Stopklatka',
  KINOPOLSKA: 'Kino Polska', ALEKINO: 'Ale Kino+', METROTV: 'Metro', WP: 'WP', WPTV: 'WP', TTV: 'TTV',
  NOWATV: 'Nowa TV', FOKUSTV: 'Fokus TV', SUPERPOLSAT: 'Super Polsat', TVREPUBLIKA: 'TV Republika', REPUBLIKA: 'TV Republika',
  FILMBOX: 'FilmBox', FILMBOXPREMIUM: 'FilmBox Premium', FILMBOXPLUSONE: 'FilmBox+ One', FILMBOXONE: 'FilmBox+ One',
  CANAL: 'Canal+', CANALPLUS: 'Canal+', TELE5: 'Tele 5', ANTENA: 'Antena HD',
  // Skrócone zapisy, które ktoś może wpisać w emisje-reczne.txt.
  NOVELA: 'Novela TV', ZOOM: 'Zoom TV', FOKUS: 'Fokus TV', PULS: 'TV Puls', METRO: 'Metro', REPUBLIKA: 'TV Republika',
};

/** Surowy klucz: wielkie litery bez polskich znaków, spacji i interpunkcji, bez „HD” i „PL”. */
function rawKey(name = '') {
  let k = String(name).replace(/^\s*PL\s*[:|]\s*/i, '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[łŁ]/g, 'L')
    .toUpperCase()
    .replace(/\+/g, 'PLUS')
    .replace(/[^A-Z0-9]/g, '')
    .replace(/(FHD|UHD|HD|SD)$/, '')
    .replace(/PL$/, '');
  if (k.endsWith('PLUS') && k !== 'CANALPLUS') k = k.slice(0, -4) || k;
  return k;
}

/** Klucz porównawczy kanału. Znane kanały mają jeden klucz dla wszystkich zapisów
 *  („Stopklatka TV” i „Stopklatka”, „Novela” i „NOVELA TV HD”). */
export function channelKey(name = '') {
  const k = rawKey(name);
  return KNOWN[k] ? rawKey(KNOWN[k]) : k;
}

export function channelDisplay(name = '') {
  const key = channelKey(name);
  if (KNOWN[key]) return KNOWN[key];
  // Domyślnie: krótkie skróty wielkimi literami, reszta z wielkiej litery.
  return String(name).trim().split(/\s+/).map((w) =>
    (w.length <= 3 || /\d/.test(w)) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1).toLowerCase()
  ).join(' ');
}
