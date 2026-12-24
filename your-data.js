// =============================================================================
// "Data I've Tracked About You" (your-data.html)
// =============================================================================
// Shows the visit log kept in this browser, what the browser tells any site,
// and clears the log. Every figure is read when the page is shown; anything
// the browser doesn't say is shown as "not shared".
//
// Uses from visit-log.js: VISIT, getVisitLog, setVisitSaved, setVisitCleared.
// =============================================================================

const PAGE_TITLES = {
  home: "The world (home page)",
  nightly: "Nightly pipeline write-up",
  pos: "Point-of-sale pipeline write-up",
  game: "Run the night (the game)",
  data: "This page",
};

// ---------- Words for numbers ----------

function getNumberText(number) {
  return number.toLocaleString();
}

function getTimesText(count) {
  if (count === 1) {
    return "once";
  }
  return count === 2 ? "twice" : getNumberText(count) + " times";
}

function getDurationText(ms) {
  const seconds = Math.round(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  if (minutes === 0) {
    return seconds + " s";
  }
  if (minutes < 60) {
    return minutes + " min " + (seconds % 60) + " s";
  }
  return Math.floor(minutes / 60) + " h " + (minutes % 60) + " min";
}

function getLapsText(laps) {
  if (laps > 0 && laps < 0.01) {
    return "under 0.01";
  }
  return laps.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

function getDateText(ms) {
  return new Date(ms).toLocaleString(undefined, { dateStyle: "long", timeStyle: "short" });
}

// ---------- What's been counted ----------

function getNamed(counts, group) {
  // The counts in a group ("place", "read", "time"), biggest first.
  const found = [];
  for (const [name, count] of Object.entries(counts)) {
    if (name.startsWith(group + ":")) {
      found.push({ name: name.slice(group.length + 1), count: count });
    }
  }
  return found.sort(function (a, b) {
    return b.count - a.count;
  });
}

function getRow(name, value) {
  const row = document.createElement("tr");
  const head = document.createElement("th");
  head.scope = "row";
  head.textContent = name;
  const cell = document.createElement("td");
  cell.textContent = value;
  row.append(head, cell);
  return row;
}

function setStats(counts) {
  let time = 0;
  for (const page of getNamed(counts, "time")) {
    time += page.count;
  }
  const visits = counts.visits || 0;
  const boosts = counts.boosts || 0;
  const stats = [
    [getNumberText(visits), visits === 1 ? "visit" : "visits"],
    [getDurationText(time), "on the site"],
    [getLapsText(counts.laps || 0), "trips round the world flown"],
    [getNumberText(counts.stardust || 0), "stardust collected"],
    [getNumberText(boosts), boosts === 1 ? "boost used" : "boosts used"],
  ];
  const box = document.querySelector(".stats");
  box.textContent = "";
  for (const [figure, words] of stats) {
    const card = document.createElement("div");
    card.className = "stat";
    const strong = document.createElement("strong");
    strong.textContent = figure;
    const label = document.createElement("span");
    label.textContent = words;
    card.append(strong, label);
    box.append(card);
  }
}

function setPageTimes(counts) {
  // Each page with its time, how often it was opened, and a bar.
  const body = document.querySelector(".pages");
  body.textContent = "";
  const pages = getNamed(counts, "time");
  for (const page of pages) {
    const opened = counts["page:" + page.name] || 0;
    const row = getRow(PAGE_TITLES[page.name] || page.name, getDurationText(page.count) + ", opened " + getTimesText(opened));
    row.lastChild.className = "count";
    const bar = document.createElement("span");
    bar.className = "bar";
    bar.style.width = (pages[0].count > 0 ? page.count / pages[0].count * 100 : 0) + "%";
    row.firstChild.append(bar);
    body.append(row);
  }
}

function setOpened(counts, group, listClass) {
  const items = getNamed(counts, group);
  const body = document.querySelector("." + listClass);
  body.textContent = "";
  for (const item of items) {
    const row = getRow(item.name, getTimesText(item.count));
    row.lastChild.className = "count";
    body.append(row);
  }
  document.querySelector("." + listClass + "-none").hidden = items.length > 0;
}

function setKeptShown() {
  const log = getVisitLog();
  const none = document.querySelector(".kept-none");
  none.hidden = log !== null;
  none.textContent = visitState.isStopped
    ? "Nothing. You cleared it."
    : "Nothing. Your browser isn't letting this site keep anything, so there's nothing to count with.";
  document.querySelector(".kept").hidden = log === null;
  const stored = { [VISIT.storageKey]: log };
  try {
    for (const key of VISIT.otherKeys) {
      stored[key] = window.localStorage.getItem(key);
    }
  } catch (error) {
    // Storage is off.
  }
  document.querySelector(".raw pre").textContent = JSON.stringify(stored, null, 2);
  if (log === null) {
    return;
  }
  document.querySelector(".kept-since").textContent = "Counted since " + getDateText(log.first) + ", up to when you opened this page.";
  setStats(log.counts);
  setPageTimes(log.counts);
  setOpened(log.counts, "place", "places");
  setOpened(log.counts, "read", "reads");
}

// ---------- What the browser gives away ----------

function getGraphicsCard() {
  const context = document.createElement("canvas").getContext("webgl");
  if (!context) {
    return null;
  }
  const info = context.getExtension("WEBGL_debug_renderer_info");
  const name = context.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : context.RENDERER);
  const loser = context.getExtension("WEBGL_lose_context");
  if (loser) {
    loser.loseContext();    // give the card back
  }
  return name;
}

function getIsMatched(query) {
  return window.matchMedia(query).matches;
}

function getBrowserFacts() {
  const connection = navigator.connection;
  return [
    ["Your time zone", Intl.DateTimeFormat().resolvedOptions().timeZone],
    ["Your clock", new Date().toLocaleString()],
    ["Your languages", (navigator.languages || []).join(", ")],
    ["Your screen", screen.width + " × " + screen.height + ", " + window.devicePixelRatio.toLocaleString(undefined, { maximumFractionDigits: 2 }) + " pixels per point"],
    ["This window", window.innerWidth + " × " + window.innerHeight],
    ["Touch screen", navigator.maxTouchPoints > 0 ? "Yes, up to " + navigator.maxTouchPoints + " fingers at once" : "No"],
    ["Processor", navigator.hardwareConcurrency ? navigator.hardwareConcurrency + " threads" : null],
    ["Memory", navigator.deviceMemory ? "About " + navigator.deviceMemory + " GB (browsers round this)" : null],
    ["Graphics card", getGraphicsCard()],
    ["Connection", connection && connection.effectiveType ? "Feels like " + connection.effectiveType.toUpperCase() : null],
    ["Colors you prefer", getIsMatched("(prefers-color-scheme: dark)") ? "Dark" : "Light"],
    ["Reduced motion", getIsMatched("(prefers-reduced-motion: reduce)") ? "On" : "Off"],
    ["Asks sites not to share your data", navigator.globalPrivacyControl === undefined ? null : navigator.globalPrivacyControl ? "Yes" : "No"],
    ["The page that sent you here", document.referrer || "None given"],
    ["How your browser introduces itself", navigator.userAgent],
  ];
}

function setBrowserShown() {
  const body = document.querySelector(".browser");
  body.textContent = "";
  for (const [name, value] of getBrowserFacts()) {
    body.append(getRow(name, value || "Not shared"));
  }
}

// ---------- Clearing ----------

function setDataCleared() {
  const isGone = setVisitCleared();
  document.querySelector(".clear-result").textContent = isGone
    ? "Done. Nothing about you is kept here now."
    : "Your browser wouldn't let this page delete it. You can clear this site's data in your browser's settings instead.";
  setKeptShown();
}

document.querySelector(".clear-button").addEventListener("click", setDataCleared);
window.addEventListener("pageshow", function (event) {
  if (event.persisted) {
    setKeptShown();    // back with the Back button: show the latest
  }
});
window.addEventListener("storage", setKeptShown);
setKeptShown();
setBrowserShown();
