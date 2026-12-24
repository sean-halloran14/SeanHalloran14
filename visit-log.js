// =============================================================================
// The visit log: what "Data I've Tracked About You" shows (your-data.html)
// =============================================================================
// Counts what a visitor does on the site and keeps it in their own browser
// (localStorage). Nothing is ever sent anywhere. Every page loads this file.
//
// It's all one flat list of numbers, name -> count:
//   visits            a new one after visitGap away
//   laps              distance flown, in trips round the world (sun.js)
//   stardust, boosts  (extras.js)
//   place:<title>     times inside a building (office.js)
//   read:<title>      times a station or panel was opened (office.js, sun.js)
//   page:<name>       times a page was opened (VISIT.pages)
//   time:<name>       ms with that page on screen
//
// Counting only adds to a number in memory, so flying stays smooth. It's
// saved when something is opened and when the page is left or hidden, never
// while flying along. What's saved is added to what's already there, so two
// tabs don't overwrite each other.
// =============================================================================

const VISIT = {
  storageKey: "visit-log",
  otherKeys: [                  // everything else the site keeps in the browser: shown and cleared too
    "joystick-side",            // joystick.js
    "portfolio-planets-found",  // the site's first version (November 2026): the planets found
  ],
  visitGap: 30 * 60 * 1000,     // ms away that makes the next look a new visit
  saveDelay: 500,               // ms after something is opened that it's saved
  pages: {                      // file name -> the name it's counted under
    "": "home",
    "index.html": "home",
    "nightly-pipeline.html": "nightly",
    "pos-pipeline.html": "pos",
    "pipeline-game.html": "game",
    "your-data.html": "data",
  },
};

const visitState = {
  waiting: {},             // counts not saved yet
  page: VISIT.pages[window.location.pathname.split("/").pop()] || null,
  shownSince: null,        // when this page was last put on screen (ms), null while hidden
  isPageCounted: false,    // has this look at the page been counted?
  isStopped: false,        // the visitor cleared their data on this page
  timer: 0,
};

function getVisitLog() {
  // What's saved: { first, last, counts }, or null if nothing is (or it
  // can't be read).
  try {
    const log = JSON.parse(window.localStorage.getItem(VISIT.storageKey));
    if (!log || !Number.isFinite(log.first) || !Number.isFinite(log.last) || !log.counts) {
      return null;
    }
    const counts = {};
    for (const [name, count] of Object.entries(log.counts)) {
      if (Number.isFinite(count)) {
        counts[name] = count;
      }
    }
    return { first: log.first, last: log.last, counts: counts };
  } catch (error) {
    return null;
  }
}

function setVisitCounted(name, amount) {
  // Adds to a count, in memory only (called while flying).
  if (!visitState.isStopped) {
    visitState.waiting[name] = (visitState.waiting[name] || 0) + amount;
  }
}

function setVisitOpened(name) {
  // Counts something being opened, and saves shortly after.
  setVisitCounted(name, 1);
  clearTimeout(visitState.timer);
  visitState.timer = setTimeout(setVisitSaved, VISIT.saveDelay);
}

function setVisitSaved() {
  // Adds everything waiting to what's saved.
  clearTimeout(visitState.timer);
  if (visitState.isStopped) {
    return;
  }
  if (visitState.shownSince !== null) {
    const now = performance.now();
    if (visitState.page) {
      setVisitCounted("time:" + visitState.page, now - visitState.shownSince);
    }
    visitState.shownSince = now;
  }
  const now = Date.now();
  let log = getVisitLog();
  if (!log) {
    log = { first: now, last: now, counts: { visits: 1 } };    // the first visit (or the first since clearing)
  }
  for (const [name, amount] of Object.entries(visitState.waiting)) {
    log.counts[name] = Math.round(((log.counts[name] || 0) + amount) * 10000) / 10000;
  }
  log.last = now;
  visitState.waiting = {};
  try {
    window.localStorage.setItem(VISIT.storageKey, JSON.stringify(log));
  } catch (error) {
    // Storage is off or full: nothing is kept.
  }
}

function setVisitShown() {
  // The page came on screen: a new visit if it's been a while.
  if (visitState.shownSince !== null || document.visibilityState !== "visible") {
    return;
  }
  visitState.shownSince = performance.now();
  const log = getVisitLog();
  if (log && Date.now() - log.last > VISIT.visitGap) {
    setVisitCounted("visits", 1);
  }
  if (!visitState.isPageCounted && visitState.page) {
    visitState.isPageCounted = true;
    setVisitCounted("page:" + visitState.page, 1);
  }
  setVisitSaved();
}

function setVisitHidden() {
  if (visitState.shownSince !== null) {
    setVisitSaved();
    visitState.shownSince = null;
  }
}

function setVisitCleared() {
  // Deletes everything the site keeps in this browser (VISIT.otherKeys as
  // well as the log), and counts nothing more on this page.
  // Returns whether it's really gone.
  visitState.isStopped = true;
  visitState.waiting = {};
  try {
    window.localStorage.removeItem(VISIT.storageKey);
    for (const key of VISIT.otherKeys) {
      window.localStorage.removeItem(key);
    }
    return window.localStorage.getItem(VISIT.storageKey) === null;
  } catch (error) {
    return false;
  }
}

document.addEventListener("visibilitychange", function () {
  if (document.visibilityState === "visible") {
    setVisitShown();
  } else {
    setVisitHidden();
  }
});
window.addEventListener("pagehide", function () {
  setVisitHidden();
  visitState.isPageCounted = false;    // coming back with the Back button is another look
});
window.addEventListener("pageshow", setVisitShown);
window.addEventListener("storage", function (event) {
  // Cleared in another tab: forget what this one was about to add, too.
  if ((event.key === VISIT.storageKey || event.key === null) && event.newValue === null) {
    visitState.waiting = {};
    if (visitState.shownSince !== null) {
      visitState.shownSince = performance.now();
    }
  }
});
setVisitShown();
