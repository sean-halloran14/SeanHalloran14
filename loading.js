// =============================================================================
// Loading screen
// =============================================================================
// Covers the page (index.html, .loading) until everything first seen is really
// drawn: the landscape (background.js), the buildings (town.js) and the fonts.
// Then it fades away. If something never gets ready it goes anyway: after
// maxWait here, or, if the scripts themselves fail, by styles.css.
//
// Uses from background.js: swirlState, getIsPlainView. From town.js: townState.
// =============================================================================

const LOADING = {
  checkEvery: 40,          // ms between checks
  settleFrames: 3,         // frames drawn under the cover before it goes
  fontWait: 2500,          // ms after the page was opened to stop waiting for the fonts
  maxWait: 10000,          // ...and for everything
};

const loadingScreen = document.querySelector(".loading");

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
  if (getIsPlainView()) {
    return true;    // nothing to wait for
  }
  return swirlState.ready
    && getIsTownDrawn()
    && (getIsFontReady() || performance.now() > LOADING.fontWait);
}

function setLoadingChecked() {
  if (!getIsEverythingDrawn() && performance.now() < LOADING.maxWait) {
    setTimeout(setLoadingChecked, LOADING.checkEvery);
    return;
  }
  setLoadingSettled(LOADING.settleFrames);
}

function setLoadingSettled(framesLeft) {
  if (framesLeft > 0) {
    requestAnimationFrame(function () {
      setLoadingSettled(framesLeft - 1);
    });
    return;
  }
  loadingScreen.classList.add("is-done");
  setTimeout(function () {
    loadingScreen.remove();
  }, 700);   // after the fade (styles.css)
}

setLoadingChecked();
