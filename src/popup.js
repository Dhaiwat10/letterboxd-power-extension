/* Spoiler-Free Ratings — popup / settings logic. */

const DEFAULTS = {
  enabled: true,
  username: "",
  coverage: { film: true, listings: true, activity: true, reviews: true },
};

const $ = (id) => document.getElementById(id);
const COV = ["film", "listings", "activity", "reviews"];

function readForm() {
  return {
    enabled: $("enabled").checked,
    username: $("username").value.trim(),
    coverage: COV.reduce((acc, k) => ((acc[k] = $("cov-" + k).checked), acc), {}),
  };
}

function writeForm(s) {
  $("enabled").checked = s.enabled;
  $("username").value = s.username || "";
  COV.forEach((k) => ($("cov-" + k).checked = s.coverage[k] !== false));
}

function save() {
  return chrome.storage.local.set({ settings: readForm() });
}

function fmtStatus(data) {
  const status = $("status");
  status.classList.remove("err");
  if (data.lastSyncError) {
    status.classList.add("err");
    status.textContent = "⚠ " + data.lastSyncError;
    return;
  }
  if (data.lastSync) {
    const when = new Date(data.lastSync).toLocaleString();
    status.textContent = `${data.lastSyncCount ?? (data.watched || []).length} films synced · ${when}`;
  } else {
    status.textContent = "Not synced yet.";
  }
}

// ---- init ----
chrome.storage.local.get(
  ["settings", "lastSync", "lastSyncCount", "lastSyncError", "watched"],
  (res) => {
    const s = Object.assign({}, DEFAULTS, res.settings || {});
    s.coverage = Object.assign({}, DEFAULTS.coverage, s.coverage);
    writeForm(s);
    fmtStatus(res);
  }
);

// Persist changes to checkboxes immediately.
["enabled", ...COV.map((k) => "cov-" + k)].forEach((id) =>
  $(id).addEventListener("change", save)
);
$("username").addEventListener("input", save);

$("sync").addEventListener("click", async () => {
  await save();
  const btn = $("sync");
  const status = $("status");
  status.classList.remove("err");
  btn.disabled = true;
  status.textContent = "Syncing…";
  chrome.runtime.sendMessage({ type: "sync", username: $("username").value.trim() }, (res) => {
    btn.disabled = false;
    if (chrome.runtime.lastError) {
      status.classList.add("err");
      status.textContent = "⚠ " + chrome.runtime.lastError.message;
      return;
    }
    if (res && res.ok) {
      status.classList.remove("err");
      status.textContent = `✓ Synced ${res.count} watched films.`;
    } else {
      status.classList.add("err");
      status.textContent = "⚠ " + ((res && res.error) || "Sync failed.");
    }
  });
});
