# Czy leci Znachor?

Strona, która odpowiada, czy, kiedy i na jakim kanale leci w telewizji „Znachor” (1981) Jerzego Hoffmana.
https://czyleciznachor.pl

## Uruchomienie

Wystarczy Node.js 20 lub nowszy, bez instalowania pakietów.

```bash
npm run serve
```

Strona działa pod http://localhost:4173. Stany da się podejrzeć parametrami `?podglad=odliczanie`, `?podglad=emisja` albo `?now=2026-12-24T19:00:00%2B01:00`.

## Dane

```bash
npm run update
```

Pobiera program z epg.ovh i zapisuje emisje do `site/data/emisje.json`. epg.ovh zna program tylko ok. 5 dni naprzód, więc wcześniej zapowiedzianą emisję dopisuje się w `emisje-reczne.txt`, jeden wiersz na emisję:

```text
2026-12-24 20:00 | TVP1
24.12.2026 20:00 | TVP1 | 22:30
```

```bash
npm test
```

Testy sprawdzają też `emisje-reczne.txt`: błąd w pliku zatrzymuje publikację.

## Publikacja

GitHub Actions (`.github/workflows/aktualizacja.yml`) co 3 godziny pobiera program i publikuje folder `site/` na GitHub Pages. Przed wysłaniem `scripts/prerender.mjs` wpisuje do HTML tytuł i odpowiedź z najbliższą emisją, pytania i dane strukturalne (dla wyszukiwarek i podglądów linków) oraz datę zmiany w `sitemap.xml`. Gdy emisje się zmienią, publikacja powiadamia Binga przez IndexNow.
