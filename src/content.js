/*
 * Spoiler-Free Ratings — content script (runs at document_start).
 *
 * Strategy:
 *   1. content.css has already hidden every rating element by default.
 *   2. We figure out which films the user has watched (synced into storage by
 *      the background worker) and REVEAL only those ratings by adding .lbph-show.
 *   3. Ratings that stay hidden get a small "reveal" affordance for the times
 *      you deliberately want to peek.
 *
 * Because the histogram and much of the activity feed load asynchronously, we
 * re-run on a debounced MutationObserver.
 */
(function () {
  "use strict";

  const root = document.documentElement;
  // Set synchronously so the default-hide CSS is active before first paint.
  root.classList.add("lbph-on");

  const DEFAULTS = {
    enabled: true,
    username: "",
    coverage: { film: true, listings: true, activity: true, reviews: true },
  };

  let settings = DEFAULTS;
  let watched = new Set();
  let started = false;

  chrome.storage.local.get(["settings", "watched"], (res) => {
    settings = Object.assign({}, DEFAULTS, res.settings || {});
    settings.coverage = Object.assign({}, DEFAULTS.coverage, settings.coverage);
    watched = new Set(res.watched || []);
    if (!settings.enabled) {
      root.classList.remove("lbph-on");
      return;
    }
    start();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.watched) watched = new Set(changes.watched.newValue || []);
    if (changes.settings) {
      settings = Object.assign({}, DEFAULTS, changes.settings.newValue || {});
      settings.coverage = Object.assign({}, DEFAULTS.coverage, settings.coverage);
      if (!settings.enabled) {
        root.classList.remove("lbph-on");
        return;
      }
    }
    root.classList.add("lbph-on");
    apply();
  });

  // ---- slug helpers -------------------------------------------------------

  function slugFromHref(href) {
    if (!href) return null;
    const m = href.match(/\/film\/([^\/]+)\//);
    return m ? m[1] : null;
  }

  function currentFilmSlug() {
    const og = document.querySelector('meta[property="og:url"]');
    const fromOg = og && slugFromHref(og.getAttribute("content"));
    if (fromOg) return fromOg;
    const poster = document.querySelector(".film-poster[data-film-slug]");
    return poster ? poster.getAttribute("data-film-slug") : null;
  }

  // Walk up from a rating element to the film it describes.
  function slugForRating(el) {
    let node = el;
    for (let i = 0; node && i < 8; i++, node = node.parentElement) {
      if (node.dataset && node.dataset.filmSlug) return node.dataset.filmSlug;
      const poster = node.querySelector && node.querySelector("[data-film-slug]");
      if (poster) return poster.getAttribute("data-film-slug");
      const link =
        node.querySelector &&
        node.querySelector('[data-target-link^="/film/"], a[href*="/film/"]');
      if (link) {
        const s = slugFromHref(
          link.getAttribute("data-target-link") || link.getAttribute("href")
        );
        if (s) return s;
      }
    }
    // On a film page everything ultimately refers to that one film.
    if (document.body && document.body.classList.contains("film")) {
      return currentFilmSlug();
    }
    return null;
  }

  function bucketForRating(el) {
    if (el.closest(".activity-row, .activity-table, section.activity")) return "activity";
    if (document.body && document.body.classList.contains("film")) return "reviews";
    return "listings";
  }

  // A rating should be shown if: the film is watched, OR its coverage bucket is
  // turned off, OR the user manually revealed it. Otherwise it stays hidden.
  function shouldReveal(slug, bucket) {
    if (bucket && settings.coverage[bucket] === false) return true;
    if (slug && watched.has(slug)) return true;
    return false;
  }

  // ---- applying -----------------------------------------------------------

  function reveal(el) {
    el.classList.add("lbph-show");
    const chip = el.lbphChip;
    if (chip && chip.parentNode) chip.remove();
    el.lbphChip = null;
  }

  function setChipState(el) {
    const chip = el.lbphChip;
    if (!chip) return;
    const shown = el.classList.contains("lbph-show");
    chip.textContent = shown ? "hide" : "reveal";
    chip.title = shown ? "Hide this rating again" : "Reveal this rating";
  }

  function addChip(el) {
    if (el.lbphChip && el.lbphChip.isConnected) {
      setChipState(el);
      return;
    }
    const chip = document.createElement("span");
    chip.className = "lbph-chip";
    chip.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      el.classList.toggle("lbph-show");
      setChipState(el);
    });
    el.lbphChip = chip;
    if (el.parentNode) el.parentNode.insertBefore(chip, el.nextSibling);
    setChipState(el);
  }

  function applyAggregate() {
    if (!(document.body && document.body.classList.contains("film"))) return;
    const els = document.querySelectorAll(
      ".ratings-histogram-chart, .average-rating, .display-rating"
    );
    if (!els.length) return;
    const slug = currentFilmSlug();
    const show = shouldReveal(slug, "film");

    if (show) {
      els.forEach((el) => el.classList.add("lbph-show"));
      removePlaceholder();
      return;
    }
    // Hidden: drop a single placeholder with a manual reveal button.
    ensurePlaceholder(els);
  }

  function setAggregateShown(shown) {
    document
      .querySelectorAll(
        ".ratings-histogram-chart, .average-rating, .display-rating"
      )
      .forEach((el) => el.classList.toggle("lbph-show", shown));
  }

  function ensurePlaceholder(els) {
    if (document.querySelector(".lbph-placeholder")) return;
    const anchor =
      document.querySelector(".ratings-histogram-chart") || els[0];
    if (!anchor || !anchor.parentNode) return;

    const ph = document.createElement("div");
    ph.className = "lbph-placeholder";
    const label = document.createElement("span");
    const btn = document.createElement("button");
    btn.type = "button";
    let shown = false;

    function render() {
      ph.classList.toggle("lbph-revealed", shown);
      label.textContent = shown ? "" : "Rating hidden until you log this film";
      btn.textContent = shown ? "Hide again" : "Reveal anyway";
    }
    btn.addEventListener("click", () => {
      shown = !shown;
      setAggregateShown(shown);
      render();
    });
    render();
    ph.appendChild(label);
    ph.appendChild(btn);
    anchor.parentNode.insertBefore(ph, anchor);
  }

  function removePlaceholder() {
    document.querySelectorAll(".lbph-placeholder").forEach((n) => n.remove());
  }

  function applyInline() {
    const els = document.querySelectorAll(".rating");
    els.forEach((el) => {
      if (el.lbphSeen && el.classList.contains("lbph-show")) return;
      // Skip the interactive "rate this film" widget (never a spoiler).
      if (el.closest(".rateit, .rate-actions, .rate, form, .ratethis")) {
        el.classList.add("lbph-show");
        return;
      }
      el.lbphSeen = true;
      const slug = slugForRating(el);
      const bucket = bucketForRating(el);
      if (shouldReveal(slug, bucket)) {
        reveal(el);
      } else if (!el.classList.contains("lbph-show")) {
        addChip(el);
      }
    });
  }

  // ---- hover tooltips -----------------------------------------------------
  // Letterboxd builds hover tooltips from `data-original-title` / `title` on the
  // trigger element. Rating *elements* that appear inside a tooltip are already
  // hidden by content.css (it targets `.rating`/`.average-rating` everywhere);
  // this scrubs any rating embedded as plain TEXT in those attributes, so an
  // average can't surface on hover for a film you haven't watched.
  const RATING_TEXT_RE =
    /[★½]+|\b\d(?:\.\d)?\s*(?:\/\s*5|out of 5|stars?)\b/gi;

  function scrubTooltips() {
    const triggers = document.querySelectorAll(
      "[data-original-title], [data-js-tooltip], [title]"
    );
    triggers.forEach((el) => {
      if (el.lbphTipDone) return;
      el.lbphTipDone = true;
      const slug = slugForRating(el);
      if (slug && watched.has(slug)) return; // watched → leave it intact
      ["data-original-title", "data-js-tooltip", "title"].forEach((attr) => {
        const v = el.getAttribute(attr);
        if (!v) return;
        RATING_TEXT_RE.lastIndex = 0;
        if (!RATING_TEXT_RE.test(v)) return;
        const cleaned = v
          .replace(RATING_TEXT_RE, "")
          .replace(/\s{2,}/g, " ")
          .trim();
        if (cleaned !== v) el.setAttribute(attr, cleaned);
      });
    });
  }

  function apply() {
    if (!root.classList.contains("lbph-on")) return;
    applyAggregate();
    applyInline();
    scrubTooltips();
  }

  // ---- lifecycle ----------------------------------------------------------

  let scheduled = false;
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      apply();
    });
  }

  function start() {
    if (started) return;
    started = true;
    apply();
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", apply);
    }
    const obs = new MutationObserver(schedule);
    obs.observe(document.documentElement, { childList: true, subtree: true });
  }
})();
