// Rozpoznawanie „Znachora” (1981, reż. Jerzy Hoffman) w programie TV.

const FILM_TITLE = /^znachor(?:\s*\((?:19)?8[12]\))?(?:\s*[-–,:]?\s*(?:cz(?:ęść|\.)?|odc(?:inek|\.)?)\s*\d+)?(?:\s*\(\d\/\d\))?$/i;

function norm(s = '') {
  return String(s).replace(/\s+/g, ' ').trim();
}

/**
 * Zwraca 'film' dla Znachora z 1981, 'powiazane' dla innych pozycji o Znachorze
 * (np. reportaż o kulisach), albo null.
 */
export function classify({ title, year, directors = [], desc = '', category = '' }) {
  const t = norm(title);
  if (!/^znachor\b/i.test(t)) return null;

  const dirs = directors.map((d) => d.toLowerCase()).join(' ');
  const text = `${desc} ${category}`.toLowerCase();
  const y = Number(year) || null;

  const otherVersion =
    (y && (y < 1975 || y > 1990)) ||
    /waszyński|waszynski|gazda/.test(dirs);
  if (otherVersion) return /reportaż|dokument|kulis|making/.test(text) ? 'powiazane' : null;

  if (FILM_TITLE.test(t)) {
    const looksLike1981 =
      y === 1981 || y === 1982 ||
      /hoffman/.test(dirs) ||
      /bińczyck|binczyck|wilczur|kosib/.test(text);
    if (looksLike1981) return 'film';
    // Sam tytuł bez metadanych: nie zgadujemy.
    return null;
  }
  return 'powiazane';
}
