// =============================================================================
// Loading screen
// =============================================================================
// Covers the page (index.html, .loading, which also has its styles) until the
// landscape is running smoothly:
//   1. everything is drawn: the whole landscape (background.js), also the part
//      off screen, the buildings (town.js) and the fonts;
//   2. the last few frames all came on time. If they keep coming too slowly,
//      the background goes lite here, out of sight, rather than later on.
// Then it fades away. After maxWait it goes anyway; if the scripts themselves
// fail, the styles take it away.
//
// Uses from background.js: swirlState, BG, getIsPlainView, setLiteMode.
// From town.js: townState.
// =============================================================================

const LOADING = {
  fontWait: 2500,          // ms after the scripts started to stop waiting for the fonts
  smoothFrames: 15,        // this many frames in a row must be on time...
  smoothGap: 40,           // ...each at most this long after the last (ms)
  smoothWait: 1500,        // ms to wait for that once everything is drawn
  liteWait: 1500,          // ...and again after going lite
  maxWait: 12000,          // ms to wait for everything
  fade: 350,               // ms (index.html, .loading.is-done)
};

const loadingScreen = document.querySelector(".loading");
const loadingState = {
  waited: 0,               // ms so far, not counting time in a background tab
  lastFrame: 0,
  gaps: [],                // ms between frames since everything was drawn
  drawnFor: 0,             // ms since everything was drawn
  hasGoneLite: false,
};

function getIsFontReady() {
  // (The fonts' stylesheet loads beside the page: its media changes to "all"
  // once it's here. Then the fonts themselves load.)
  const sheet = document.querySelector('link[rel="stylesheet"][href*="fonts.googleapis.com"]');
  return !sheet || (sheet.media === "all" && document.fonts.status === "loaded");
}

function getIsTownDrawn() {
  // The buildings on screen (the others are hidden) have been drawn.
  return townState.lastFrame > 0 && townState.places.every(function (place) {
    return place.canvas.hidden || place.lastDrawn > 0;
  });
}

function getIsEverythingDrawn() {
  return swirlState.ready
    && swirlState.unpaintedTiles.length === 0
    && getIsTownDrawn()
    && (getIsFontReady() || loadingState.waited > LOADING.fontWait);
}

function getIsSmooth() {
  const last = loadingState.gaps.slice(-LOADING.smoothFrames);
  return last.length === LOADING.smoothFrames && Math.max(...last) <= LOADING.smoothGap;
}

function getIsTooSlow() {
  // Slow all the time (not just a hiccup), by the same measure as
  // setLiteModeCheck in background.js.
  const sorted = loadingState.gaps.slice().sort(function (a, b) { return a - b; });
  return sorted.length > 0 && sorted[Math.floor(sorted.length / 2)] > 1000 / BG.fps * BG.liteSlowness;
}

function getIsLoadingOver(gap) {
  // Called each frame, gap ms after the last one.
  if (getIsPlainView() || loadingState.waited > LOADING.maxWait) {
    return true;
  }
  if (!getIsEverythingDrawn()) {
    loadingState.gaps = [];
    loadingState.drawnFor = 0;
    return false;
  }
  loadingState.gaps.push(gap);
  loadingState.drawnFor += gap;
  if (getIsSmooth()) {
    return true;
  }
  if (loadingState.hasGoneLite) {
    return loadingState.drawnFor > LOADING.liteWait;
  }
  if (loadingState.drawnFor < LOADING.smoothWait) {
    return false;
  }
  if (!swirlState.gl || swirlState.lite || !getIsTooSlow()) {
    return true;    // as good as it gets
  }
  loadingState.hasGoneLite = true;
  setLiteMode();    // starts the landscape afresh
  return false;
}

function setLoadingFrame(now) {
  // (Frames stop in a background tab, so the wait does too.)
  const gap = loadingState.lastFrame === 0 ? 0 : now - loadingState.lastFrame;
  loadingState.lastFrame = now;
  loadingState.waited += Math.min(gap, 1000);
  if (!getIsLoadingOver(gap)) {
    requestAnimationFrame(setLoadingFrame);
    return;
  }
  setLoadingDone();
}

function setLoadingDone() {
  swirlState.isCovered = false;
  swirlState.liteChecked = true;    // settled above
  loadingScreen.style.animation = "";
  loadingScreen.classList.add("is-done");
  setTimeout(function () {
    loadingScreen.remove();
  }, LOADING.fade + 50);
}

swirlState.isCovered = true;
loadingScreen.style.animation = "none";    // the scripts are here: no need to give up by itself
requestAnimationFrame(setLoadingFrame);
