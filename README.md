# Letterboxd Spoiler-Free Ratings

A Chrome extension that hides Letterboxd ratings for films you **haven't watched
yet**, so you can go into a movie without being anchored by "how I'm supposed to
feel about it." Ratings reveal automatically once you've logged the film — and
there's always a one-click peek when you actually want it.

## How it works

1. **Default-hide, then reveal.** A CSS file injected at `document_start` hides
   every rating before the page paints (no spoiler flash). The content script
   then *reveals* only the ratings belonging to films you've already watched.
2. **Knowing what you've watched.** The background worker scrapes your
   `letterboxd.com/<username>/films/` grid into a local set of film slugs
   (stored in `chrome.storage.local`, refreshed every 12h and on demand). The
   fetch uses your existing Letterboxd login cookies, so private profiles work
   too.
3. **Manual override.** Hidden inline ratings get a small "reveal" chip, and hidden
   film-page histograms get a "Reveal anyway" button. Both toggle back to hidden.
4. **Hover tooltips.** Rating elements inside Letterboxd's hover tooltips are
   covered by the same default-hide CSS; any rating embedded as plain text in a
   tooltip's `data-original-title`/`title` is scrubbed for unwatched films.

## What gets hidden

- **Film pages** — the average rating + ratings histogram (`.ratings-histogram-chart`, `.average-rating`).
- **Listings & posters** — inline star ratings (`.rating.rated-*`).
- **Activity feed** — other people's ratings for films you haven't seen.
- **Reviews** — star ratings attached to written reviews.

Each category can be toggled in the popup.

## Install (unpacked / dev)

1. Open `chrome://extensions`.
2. Enable **Developer mode** (top right).
3. Click **Load unpacked** and select this folder.
4. Click the extension icon, enter your Letterboxd username, and hit
   **Save & sync watched films**.

## Known gaps / TODO

- **Selector drift.** Letterboxd can change class names. The targets live in
  `src/content.css` and the query selectors in `src/content.js` — adjust there
  if ratings stop hiding.
- **First sync on large profiles** paginates through every films page; it's
  capped at 400 pages.
- No packaged icons yet (Chrome shows a default puzzle-piece icon).

## Files

| File | Role |
| --- | --- |
| `manifest.json` | MV3 manifest |
| `src/content.css` | default-hide rules + placeholder/chip styles |
| `src/content.js` | reveal logic, manual-reveal affordances, MutationObserver |
| `src/background.js` | watched-list sync + scheduled refresh |
| `src/popup.html/js` | settings UI |
