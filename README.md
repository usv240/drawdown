# Drawdown site

A one-page static site for Drawdown. Plain HTML, CSS and JavaScript, no build step. Built on 18 Dec 2026; published at https://usv240.github.io/drawdown/ from the `gh-pages` branch.

- `index.html`, `styles.css`, `js/site.js`: the page.
- `js/dates.js`: the app's own date maths (`app/src/lib/dates.js`), copied with `export` removed, so "When is your deadline?" uses the same rules as the app.
- `img/`: screenshots from the development site (`evidence/screenshots/`).

Two parts call nothing but USAC Open Data from the visitor's browser (`opendata.usac.org`, which allows browser calls): the "Try your own book" preview. Fonts load from Google Fonts.

The footer links to the testing guide, the skill and the source in the public repository, and to the privacy section on the page.

To view it locally: `python -m http.server 8765` in this folder, then open http://127.0.0.1:8765/.
