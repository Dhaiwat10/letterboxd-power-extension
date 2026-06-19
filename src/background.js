/*
 * Spoiler-Free Ratings — background service worker.
 *
 * Responsible for building the set of films the user has watched, by scraping
 * their public/own "films" grid (letterboxd.com/<username>/films/). The fetch
 * runs with credentials so it also works for private accounts as long as the
 * user is logged in to Letterboxd in this browser.
 *
 * Service workers have no DOM, so we extract film slugs with regexes.
 */

const ORIGIN = "https://letterboxd.com";
const MAX_PAGES = 400; // hard stop so a parsing glitch can't loop forever

const SLUG_RE = /data-film-slug="([^"]+)"/g;
const TARGET_RE = /data-target-link="\/film\/([^\/"]+)\//g;

async function syncWatched(usernameArg) {
  const stored = await chrome.storage.local.get("settings");
  const username = (usernameArg || stored.settings?.username || "")
    .trim()
    .replace(/^\/+|\/+$/g, "")
    .replace(/^@/, "");
  if (!username) throw new Error("Set your Letterboxd username first.");

  const slugs = new Set();
  let page = 1;

  for (; page <= MAX_PAGES; page++) {
    const url = `${ORIGIN}/${encodeURIComponent(username)}/films/page/${page}/`;
    const res = await fetch(url, { credentials: "include" });
    if (!res.ok) {
      if (page === 1) throw new Error(`Couldn't load ${username}/films (HTTP ${res.status}).`);
      break;
    }
    const html = await res.text();
    const before = slugs.size;
    let m;
    while ((m = SLUG_RE.exec(html))) slugs.add(m[1]);
    while ((m = TARGET_RE.exec(html))) slugs.add(m[1]);
    SLUG_RE.lastIndex = 0;
    TARGET_RE.lastIndex = 0;

    const added = slugs.size - before;
    const hasNext = html.includes(`/films/page/${page + 1}/`);
    if (added === 0 || !hasNext) break;
  }

  await chrome.storage.local.set({
    watched: [...slugs],
    lastSync: Date.now(),
    lastSyncCount: slugs.size,
    lastSyncError: "",
  });
  return slugs.size;
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === "sync") {
    syncWatched(msg.username)
      .then((count) => sendResponse({ ok: true, count }))
      .catch((err) => {
        chrome.storage.local.set({ lastSyncError: String(err.message || err) });
        sendResponse({ ok: false, error: String(err.message || err) });
      });
    return true; // keep the message channel open for the async response
  }
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create("refresh", { periodInMinutes: 720 }); // every 12h
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== "refresh") return;
  chrome.storage.local.get("settings", ({ settings }) => {
    if (settings?.username) syncWatched(settings.username).catch(() => {});
  });
});
