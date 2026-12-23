// =============================================================================
// Flying the orb
// =============================================================================
// Instead of scrolling the page, the visitor moves the orb (the background's
// centre point) around the big world, and the view follows it:
//
//   Hold             - press and hold (mouse or finger) and the orb flies
//                      towards the pointer, faster the further away it is.
//   Click / tap      - a quick click on empty space dashes the orb there
//                      (pointer-effects.js does that part).
//   Keys             - arrow keys or WASD fly it.
//   Joystick         - on touch screens, a thumb stick flies it (joystick.js).
//   Wheel / trackpad - nudges it.
//   SH. mark         - flies it home to the middle of the world.
//
// The world never ends: when the orb nears the edge of the page, the whole
// world slides back under it (setWorldRecentred) and the view moves by the
// same amount, so nothing visibly moves.
// The page never scrolls. The orb roams freely round the middle of the
// screen; the camera (setViewPosition) only pans once it nears an edge or
// corner (FLIGHT.cameraEdge), easing, or at once with reduced motion. It
// slides .page with a transform rather than scrolling it, because browsers
// round scroll positions to whole px: the orb, which moves by fractions,
// then shook against the view.
// =============================================================================

const FLIGHT = {
  holdDelay: 150,         // ms a press must last before it becomes a flight
  holdMove: 6,            // ...or px it must move
  speedPerPx: 2.2,        // flight speed per px between orb and pointer, px/s
  maxSpeed: 1100,         // fastest the orb flies, px/s
  keySpeed: 520,          // flight speed with the keys, px/s
  stickSpeed: 820,        // flight speed with the joystick pushed all the way, px/s
  touchSpeed: 0.55,       // on touch screens, holding and the joystick fly this much slower
  wheelScale: 0.9,        // orb px moved per wheel px
  wheelTime: 0.25,        // roughly how long a wheel nudge takes to fly out (s): a spring, so a
                          // mouse wheel's notches run together instead of jerking
  wheelMax: 700,          // the most wheel flight that can be waiting, px
  edge: 60,               // the orb never gets closer than this to the page's edge, px
  recentreEdge: 0.3,      // when the view is within this many screens of the page's edge, the world slides back
  cameraEdge: 0.2,        // the view only moves once the orb is within this share of the screen's edge
  cameraEdgeX: 0.38,      // ...sideways: more, so the orb stays near the top of the globe and the world
                          // turns below it (background.js, BG.curve)
  cameraTime: 0.22,       // roughly how long the view takes to catch up (s); a spring, so it
                          // eases in and out rather than lurching
  cameraLead: 0.22,       // the view looks this many seconds ahead of a moving orb, so a
                          // steady flight never drags the orb into the screen's edge
  leadEase: 12,           // how quickly that look ahead follows changes of speed (per s)
  cameraMargin: 24,       // the orb's middle never gets closer than this to the screen's edge, px
  accel: 9,               // how quickly the orb gets up to speed (per s)
  brake: 5,               // how quickly it coasts to a stop once let go (per s)
  maxStep: 1 / 20,        // a very slow frame moves things at most this many seconds' worth,
                          // so a hiccup (common on phones) never makes the view jump
};

const flightMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const flightPage = document.querySelector(".page");
const flightTouch = window.matchMedia("(hover: none) and (pointer: coarse)");

const flightState = {
  pointerId: null,        // the pointer being held, if any
  downAt: 0,              // when it was pressed (ms)
  downX: 0,               // where it was pressed (client px)
  downY: 0,
  pointerX: 0,            // where it is now (client px)
  pointerY: 0,
  isFlying: false,        // has the press turned into a flight?
  swallowClick: false,    // ignore the click that ends a flight
  keys: new Set(),        // direction keys held down
  stickX: 0,              // the touch joystick (joystick.js), each -1..1
  stickY: 0,
  lastFrame: null,        // time of the previous frame (ms)
  cameraSnap: true,       // jump the view to the orb next frame
  lastWheel: -1000,       // when the wheel last nudged the orb (ms)
  vx: 0,                  // the orb's flight speed (page px/s): eases towards what the
  vy: 0,                  // controls ask for, so it speeds up and coasts to a stop
  camX: 0,                // where the view is: the page px at the screen's top left
  camY: 0,                // (fractions and all)
  camVX: 0,               // how fast the view is moving (px/s)
  camVY: 0,
  movedX: 0,              // how far the orb has been moved since the last frame (page px), by
  movedY: 0,              // flying, a boost or a current
  leadVX: 0,              // its speed from that, smoothed: how far ahead the view looks (px/s)
  leadVY: 0,
  wheelX: 0,              // wheel flight still to fly (page px)
  wheelY: 0,
  wheelVX: 0,             // how fast it's being flown (px/s)
  wheelVY: 0,
};

const FLIGHT_KEYS = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  a: { x: -1, y: 0 },
  d: { x: 1, y: 0 },
  w: { x: 0, y: -1 },
  s: { x: 0, y: 1 },
};

// ---------- Moving the orb ----------

function getSteerY() {
  // Past the globe's middle the world is upside-down (background.js): up on the
  // screen is down in the world.
  return typeof getIsWorldFlipped === "function" && getIsWorldFlipped() ? -1 : 1;
}

function getIsSteering() {
  // Used by extras.js: is the visitor moving the orb themselves right now
  // (holding to fly, holding a key, or using the wheel)?
  if (flightState.isFlying || flightState.keys.size > 0 || flightState.stickX !== 0 || flightState.stickY !== 0) {
    return true;
  }
  if (Math.hypot(flightState.vx, flightState.vy) > 30 || Math.hypot(flightState.wheelX, flightState.wheelY) > 2) {
    return true;    // still coasting
  }
  return performance.now() - flightState.lastWheel < 400;
}

function getSpeedFactor() {
  // Faster in a river or while boosting (extras.js).
  if (typeof getFlightSpeedFactor === "function") {
    return getFlightSpeedFactor();
  }
  return 1;
}

function getTouchFactor() {
  // Phone screens are small, so full speed whips the orb past things.
  return flightTouch.matches ? FLIGHT.touchSpeed : 1;
}

function getOrbPagePoint() {
  return getCentrePagePoint();
}

function setOrbMovedBy(dx, dy) {
  // Moves the orb by (dx, dy) page px, keeping it inside the world.
  if (dx === 0 && dy === 0) {
    return;
  }
  const orb = getOrbPagePoint();
  const pageBox = flightPage.getBoundingClientRect();
  const x = Math.min(pageBox.width - FLIGHT.edge, Math.max(FLIGHT.edge, orb.x + dx));
  const y = Math.min(pageBox.height - FLIGHT.edge, Math.max(FLIGHT.edge, orb.y + dy));
  flightState.movedX += x - orb.x;
  flightState.movedY += y - orb.y;
  setCentrePagePosition(x, y);
  if (flightMotion.matches && typeof setSunFrame === "function") {
    // No animation loop with reduced motion, so redraw the orb here.
    setSunFrame(0);
  }
}

function setOrbHome() {
  // Sends the orb back to where it started (the SH. mark).
  setOrbFlownTo(0, BG.startHeight * BG.zoom);
}

function setOrbTeleported(worldX, worldY) {
  // Fast travel (map.js): puts the orb at a world point (the copy round the
  // loop nearest it) straight away, the view centred on it. The world
  // slides under the page so the point lands where the orb already is,
  // then the orb steps the last few px (shifts come in whole steps).
  if (typeof setWorldUpright === "function") {
    setWorldUpright();
  }
  const origin = getWorldOrigin();
  const orb = getOrbPagePoint();
  if (typeof getNearestLoopX === "function") {
    worldX = getNearestLoopX(worldX, origin.x + orb.x);
  }
  const awayX = worldX - origin.x - orb.x;
  const awayY = worldY - origin.y - orb.y;
  const step = getShiftStep();
  const jumpX = Math.round(awayX / step) * step;
  const jumpY = Math.round(awayY / step) * step;
  if (jumpX !== 0 || jumpY !== 0) {
    setWorldShift(jumpX, jumpY);
    if (typeof setSunShift === "function") {
      setSunShift(-jumpX, -jumpY);
    }
  }
  setCentrePagePosition(orb.x + awayX - jumpX, orb.y + awayY - jumpY);
  if (typeof sunState !== "undefined") {
    sunState.hasPosition = false;   // the drawn orb jumps there too, no glide...
    sunState.motionX = null;        // ...and doesn't take the jump for a burst of speed
  }
  flightState.cameraSnap = true;
  setCameraFrame(0);
  if (typeof setSunFrame === "function") {
    setSunFrame(typeof getSunSeconds === "function" ? getSunSeconds() : 0);
  }
}

function setOrbFlownTo(worldX, worldY) {
  // Sends the orb to a world point (the copy round the loop nearest it):
  // the SH. mark's home, or a place (places.js). If that's far away, the
  // world slides first so the point is just off screen, then the orb
  // glides the last stretch.
  if (typeof setWorldUpright === "function") {
    setWorldUpright();
  }
  const origin = getWorldOrigin();
  let pageBox = flightPage.getBoundingClientRect();
  const orb = getOrbPagePoint();
  if (typeof getNearestLoopX === "function") {
    worldX = getNearestLoopX(worldX, origin.x + orb.x);
  }
  const homeX = worldX - origin.x;
  const homeY = worldY - origin.y;
  const awayX = homeX - orb.x;
  const awayY = homeY - orb.y;
  const away = Math.hypot(awayX, awayY);
  const glideReach = Math.min(window.innerWidth, window.innerHeight) * 0.6;
  if (away > glideReach) {
    // Jump to a spot glideReach short of home, keeping the view on the orb.
    const step = getShiftStep();
    const jumpX = Math.round(awayX * (1 - glideReach / away) / step) * step;
    const jumpY = Math.round(awayY * (1 - glideReach / away) / step) * step;
    setWorldShift(jumpX, jumpY);
    setCentrePagePosition(orb.x, orb.y);
    if (typeof setSunShift === "function") {
      setSunShift(-jumpX, -jumpY);
    }
    flightState.cameraSnap = true;
    setCameraFrame(0);
    pageBox = flightPage.getBoundingClientRect();
  }
  const newOrigin = getWorldOrigin();
  setCentrePoint(pageBox.left + worldX - newOrigin.x, pageBox.top + worldY - newOrigin.y);
  if (flightMotion.matches && typeof setSunFrame === "function") {
    setSunFrame(0);
  }
}

// ---------- The endless world ----------

function setWorldShift(dx, dy) {
  // Slides the world (dx, dy) page px under the page, and everything on the
  // page back by the same, then moves the view to match.
  if (typeof setBackgroundShift === "function") {
    setBackgroundShift(dx, dy);
  }
  if (typeof setSunShift === "function") {
    setSunShift(dx, dy);
  }
  if (typeof setTownShift === "function") {
    setTownShift(dx, dy);
  }
  if (typeof setPointerShift === "function") {
    setPointerShift(dx, dy);
  }
  setViewPosition(flightState.camX - dx, flightState.camY - dy);
}

function setWorldRecentred() {
  // When the view nears the edge of the page, the world slides back so the
  // view is in the middle of the page again. (The orb always stays on
  // screen, so it stays well inside the page too.)
  if (typeof setBackgroundShift !== "function") {
    return;
  }
  const pageBox = flightPage.getBoundingClientRect();
  const viewX = -pageBox.left;
  const viewY = -pageBox.top;
  const maxX = pageBox.width - window.innerWidth;
  const maxY = pageBox.height - window.innerHeight;
  const roomX = window.innerWidth * FLIGHT.recentreEdge;
  const roomY = window.innerHeight * FLIGHT.recentreEdge;
  const nearEdge = viewX < roomX || viewX > maxX - roomX || viewY < roomY || viewY > maxY - roomY;
  if (!nearEdge) {
    return;
  }
  // Whole steps, so the landscape can be copied across pixel for pixel.
  const step = getShiftStep();
  const dx = Math.round((viewX - maxX / 2) / step) * step;
  const dy = Math.round((viewY - maxY / 2) / step) * step;
  if (dx !== 0 || dy !== 0) {
    setWorldShift(dx, dy);
  }
}

function setFlightMirrored() {
  // The orb went through the middle of the globe (background.js): the orb,
  // the view and how they're moving become their own mirror image, and the
  // world is shown upside-down, so it all carries on just as it looked.
  const middle = setCoreCrossed();
  if (typeof setSunMirrored === "function") {
    setSunMirrored(middle);
  }
  if (typeof setExtrasMirrored === "function") {
    setExtrasMirrored();
  }
  for (const name of ["vy", "camVY", "movedY", "leadVY", "wheelY", "wheelVY"]) {
    flightState[name] = -flightState[name];
  }
  flightState.camY = 2 * middle - flightState.camY - window.innerHeight;
  // That may be off the page: slide the world so the view is well inside it.
  const maxY = Math.max(0, flightPage.offsetHeight - window.innerHeight);
  const room = window.innerHeight * FLIGHT.recentreEdge;
  let dy = 0;
  if (flightState.camY < room || flightState.camY > maxY - room) {
    const step = getShiftStep();
    dy = Math.round((flightState.camY - maxY / 2) / step) * step;
  }
  setWorldShift(0, dy);
  setCorePlaced();
}

// ---------- Holding to fly ----------

function getIsFlightBlocked(event) {
  // Presses on links, buttons, the panel or label, or on a planet, and any
  // press while a panel is open, do their own thing.
  if (event.button !== 0 || getIsPlainView()) {
    return true;
  }
  if (event.target && event.target.closest && event.target.closest("a, button, input, .planet-panel, .planet-label, .meters, .contents, .joystick")) {
    return true;
  }
  if (typeof getIsOverPlanet === "function" && getIsOverPlanet(event.clientX, event.clientY)) {
    return true;
  }
  if (typeof getIsPanelOpen === "function" && getIsPanelOpen()) {
    return true;
  }
  return false;
}

function setFlightStart(event) {
  flightState.swallowClick = false;
  if (getIsFlightBlocked(event)) {
    return;
  }
  flightState.pointerId = event.pointerId;
  flightState.downAt = performance.now();
  flightState.downX = event.clientX;
  flightState.downY = event.clientY;
  flightState.pointerX = event.clientX;
  flightState.pointerY = event.clientY;
  flightState.isFlying = false;
}

function setFlightPointer(event) {
  if (event.pointerId !== flightState.pointerId) {
    return;
  }
  flightState.pointerX = event.clientX;
  flightState.pointerY = event.clientY;
}

function setFlightEnd(event) {
  if (event.pointerId !== flightState.pointerId) {
    return;
  }
  if (flightState.isFlying) {
    flightState.swallowClick = true;
  }
  flightState.pointerId = null;
  flightState.isFlying = false;
  document.body.classList.remove("is-flying");
}

function setFlightClickIgnored(event) {
  // The click that ends a hold-to-fly isn't a dash.
  if (!flightState.swallowClick) {
    return;
  }
  flightState.swallowClick = false;
  event.stopImmediatePropagation();
  event.preventDefault();
}

function getHoldVelocity() {
  // The speed (page px/s) holding asks for: towards the held pointer, faster
  // the further away it is. Null when nothing is held. Also says how far
  // the pointer is, so the orb never flies past it.
  if (flightState.pointerId === null) {
    return null;
  }
  if (!flightState.isFlying) {
    const held = performance.now() - flightState.downAt;
    const moved = Math.hypot(flightState.pointerX - flightState.downX, flightState.pointerY - flightState.downY);
    if (held < FLIGHT.holdDelay && moved < FLIGHT.holdMove) {
      return null;
    }
    flightState.isFlying = true;
    document.body.classList.add("is-flying");
  }
  const pageBox = flightPage.getBoundingClientRect();
  const orb = getOrbPagePoint();
  const dx = flightState.pointerX - pageBox.left - orb.x;
  const pointerY = typeof getShownY === "function" ? getShownY(flightState.pointerY) : flightState.pointerY;
  const dy = pointerY - pageBox.top - orb.y;
  const distance = Math.hypot(dx, dy);
  if (distance < 1) {
    return { x: 0, y: 0, distance: distance };
  }
  const speed = Math.min(FLIGHT.maxSpeed, distance * FLIGHT.speedPerPx) * getSpeedFactor() * getTouchFactor();
  return { x: dx / distance * speed, y: dy / distance * speed, distance: distance };
}

// ---------- Keys and wheel ----------

function getFlightKey(event) {
  // The direction for a key, or null. Letters ignore Shift / Caps Lock.
  let key = event.key;
  if (key.length === 1) {
    key = key.toLowerCase();
  }
  if (FLIGHT_KEYS[key]) {
    return key;
  }
  return null;
}

function getIsTyping(target) {
  // Keys inside the panel (scrolling it) or a text field aren't for flying.
  if (!target || !target.closest) {
    return false;
  }
  return target.closest("input, textarea, .planet-panel, .contents") !== null;
}

function setKeyDown(event) {
  const key = getFlightKey(event);
  if (key === null || getIsPlainView() || event.ctrlKey || event.metaKey || event.altKey || getIsTyping(event.target)) {
    return;
  }
  event.preventDefault();
  flightState.keys.add(key);
}

function setKeyUp(event) {
  const key = getFlightKey(event);
  if (key !== null) {
    flightState.keys.delete(key);
  }
}

function getKeyVelocity() {
  let x = 0;
  let y = 0;
  for (const key of flightState.keys) {
    x = x + FLIGHT_KEYS[key].x;
    y = y + FLIGHT_KEYS[key].y;
  }
  const length = Math.hypot(x, y);
  if (length === 0) {
    return null;
  }
  const speed = FLIGHT.keySpeed * getSpeedFactor();
  return { x: x / length * speed, y: y / length * speed * getSteerY() };
}

function setFlightStick(x, y) {
  // Used by joystick.js: how far the stick is pushed, each axis -1..1.
  flightState.stickX = x;
  flightState.stickY = y;
}

function getStickVelocity() {
  // A gentle curve, so small pushes give fine control near planets.
  const push = Math.min(1, Math.hypot(flightState.stickX, flightState.stickY));
  if (push === 0) {
    return null;
  }
  const length = Math.hypot(flightState.stickX, flightState.stickY);
  const speed = FLIGHT.stickSpeed * Math.pow(push, 1.5) * getSpeedFactor() * getTouchFactor();
  return { x: flightState.stickX / length * speed, y: flightState.stickY / length * speed * getSteerY() };
}

function setFlightMotion(elapsed) {
  // Holding, the keys and the joystick each ask for a speed; the orb's
  // actual speed eases towards their sum, so it picks up speed and coasts
  // to a stop instead of starting and stopping dead. Uneven touch events
  // are smoothed out along the way.
  if (typeof getIsPanelOpen === "function" && getIsPanelOpen()) {
    flightState.vx = 0;
    flightState.vy = 0;
    flightState.wheelX = 0;
    flightState.wheelY = 0;
    flightState.wheelVX = 0;
    flightState.wheelVY = 0;
    return;
  }
  const wheel = getWheelStep(elapsed);
  const hold = getHoldVelocity();
  let targetX = 0;
  let targetY = 0;
  let isActive = false;
  for (const ask of [hold, getKeyVelocity(), getStickVelocity()]) {
    if (ask !== null) {
      targetX += ask.x;
      targetY += ask.y;
      isActive = true;
    }
  }
  if (flightMotion.matches) {
    flightState.vx = targetX;
    flightState.vy = targetY;
  } else {
    const rate = isActive ? FLIGHT.accel : FLIGHT.brake;
    const ease = 1 - Math.exp(-rate * elapsed);
    flightState.vx += (targetX - flightState.vx) * ease;
    flightState.vy += (targetY - flightState.vy) * ease;
    if (!isActive && Math.hypot(flightState.vx, flightState.vy) < 4) {
      flightState.vx = 0;
      flightState.vy = 0;
    }
  }
  let stepX = flightState.vx * elapsed;
  let stepY = flightState.vy * elapsed;
  const step = Math.hypot(stepX, stepY);
  if (hold !== null && step > hold.distance) {
    // Arrive at the pointer, never overshoot it.
    const scale = step > 0 ? hold.distance / step : 0;
    stepX *= scale;
    stepY *= scale;
    flightState.vx *= scale;
    flightState.vy *= scale;
  }
  setOrbMovedBy(stepX + wheel.x, stepY + wheel.y);
}

function getWheelStep(elapsed) {
  // This frame's share of the wheel flight still waiting: it picks up speed
  // and eases to a stop.
  let x = flightState.wheelX;
  let y = flightState.wheelY;
  if (!flightMotion.matches) {
    const springX = getSpringStep(0, x, flightState.wheelVX, FLIGHT.wheelTime, elapsed);
    const springY = getSpringStep(0, y, flightState.wheelVY, FLIGHT.wheelTime, elapsed);
    x = springX.position;
    y = springY.position;
    flightState.wheelVX = springX.velocity;
    flightState.wheelVY = springY.velocity;
  }
  flightState.wheelX -= x;
  flightState.wheelY -= y;
  if (Math.hypot(flightState.wheelX, flightState.wheelY) < 0.5 && Math.hypot(flightState.wheelVX, flightState.wheelVY) < 5) {
    flightState.wheelX = 0;
    flightState.wheelY = 0;
    flightState.wheelVX = 0;
    flightState.wheelVY = 0;
  }
  return { x: x, y: y };
}

function setWheelFlight(event) {
  // The wheel or trackpad nudges the orb (the panel still scrolls normally,
  // and Ctrl + wheel still zooms).
  if (event.ctrlKey || getIsTyping(event.target) || getIsPlainView()) {
    return;
  }
  event.preventDefault();
  flightState.lastWheel = performance.now();
  let scale = FLIGHT.wheelScale;
  if (event.deltaMode === 1) {
    scale = scale * 16;    // lines, not px
  }
  // Flown out over the next few frames (setFlightMotion).
  let x = flightState.wheelX + event.deltaX * scale;
  let y = flightState.wheelY + event.deltaY * scale * getSteerY();
  const waiting = Math.hypot(x, y);
  if (waiting > FLIGHT.wheelMax) {
    x = x / waiting * FLIGHT.wheelMax;
    y = y / waiting * FLIGHT.wheelMax;
  }
  flightState.wheelX = x;
  flightState.wheelY = y;
}

// ---------- The camera ----------

function setViewPosition(x, y) {
  // Puts page point (x, y) at the screen's top left, kept inside the page.
  const maxX = Math.max(0, flightPage.offsetWidth - window.innerWidth);
  const maxY = Math.max(0, flightPage.offsetHeight - window.innerHeight);
  flightState.camX = Math.min(maxX, Math.max(0, x));
  flightState.camY = Math.min(maxY, Math.max(0, y));
  if (getIsPlainView()) {
    return;    // an ordinary scrolling page then
  }
  flightPage.style.transform = "translate3d(" + -flightState.camX + "px, " + -flightState.camY + "px, 0)";
}

function setCameraOnOrb(smooth) {
  // Used by sun.js (setViewOnOrb): the camera already keeps the orb on
  // screen, so only a jump (not smooth) needs anything: it centres the orb.
  if (!smooth) {
    flightState.cameraSnap = true;
  }
}

function getCameraAxisTarget(scroll, onScreen, screenSize, centre, edge) {
  // Where the view should scroll to along one axis. The orb roams freely in
  // the middle of the screen; the view only moves to keep it out of the
  // border (edge, a share of the screen), or centres it when asked to (centre).
  if (centre) {
    return scroll + onScreen - screenSize / 2;
  }
  const border = screenSize * edge;
  if (onScreen < border) {
    return scroll - (border - onScreen);
  }
  if (onScreen > screenSize - border) {
    return scroll + (onScreen - (screenSize - border));
  }
  return scroll;
}

function getSpringStep(current, target, velocity, time, elapsed) {
  // A critically damped spring (the "smooth damp" of game engines): moves
  // current towards target, starting and stopping gently. Returns the new
  // position and velocity.
  const omega = 2 / time;
  const x = omega * elapsed;
  const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = current - target;
  const temp = (velocity + omega * change) * elapsed;
  return {
    position: target + (change + temp) * decay,
    velocity: (velocity - omega * temp) * decay,
  };
}

function setCameraFrame(elapsed) {
  // Moves the view only when the orb nears an edge or corner of the screen
  // (or centres it on the orb when cameraSnap is set, e.g. on load).
  let point = getOrbPagePoint();
  if (typeof sunState !== "undefined" && sunState.hasPosition && !flightMotion.matches) {
    point = { x: sunState.x, y: sunState.y };   // where the orb is drawn (it glides)
  }
  // The orb in page px, and a little ahead of it when it's flying.
  const orbX = point.x;
  const orbY = point.y;
  const centre = flightState.cameraSnap;
  let leadX = 0;
  let leadY = 0;
  if (centre || flightMotion.matches) {
    flightState.leadVX = 0;
    flightState.leadVY = 0;
  } else if (elapsed > 0) {
    const ease = 1 - Math.exp(-FLIGHT.leadEase * elapsed);
    flightState.leadVX += (flightState.movedX / elapsed - flightState.leadVX) * ease;
    flightState.leadVY += (flightState.movedY / elapsed - flightState.leadVY) * ease;
    leadX = flightState.leadVX * FLIGHT.cameraLead;
    leadY = flightState.leadVY * FLIGHT.cameraLead;
  }
  flightState.movedX = 0;
  flightState.movedY = 0;
  const camX = flightState.camX;
  const camY = flightState.camY;
  const targetX = getCameraAxisTarget(camX, orbX + leadX - camX, window.innerWidth, centre, FLIGHT.cameraEdgeX);
  const targetY = getCameraAxisTarget(camY, orbY + leadY - camY, window.innerHeight, centre, FLIGHT.cameraEdge);
  if (flightState.cameraSnap || flightMotion.matches || elapsed <= 0) {
    flightState.cameraSnap = false;
    flightState.camX = targetX;
    flightState.camY = targetY;
    flightState.camVX = 0;
    flightState.camVY = 0;
  } else {
    const springX = getSpringStep(camX, targetX, flightState.camVX, FLIGHT.cameraTime, elapsed);
    const springY = getSpringStep(camY, targetY, flightState.camVY, FLIGHT.cameraTime, elapsed);
    flightState.camX = springX.position;
    flightState.camY = springY.position;
    flightState.camVX = springX.velocity;
    flightState.camVY = springY.velocity;
    // Safety net: never let the orb itself leave the screen. If it's held at
    // the edge the view takes on its speed, so the two don't tug.
    const margin = FLIGHT.cameraMargin;
    const keptX = Math.min(orbX - margin, Math.max(orbX + margin - window.innerWidth, flightState.camX));
    const keptY = Math.min(orbY - margin, Math.max(orbY + margin - window.innerHeight, flightState.camY));
    if (keptX !== flightState.camX) {
      flightState.camVX = (keptX - camX) / elapsed;
    }
    if (keptY !== flightState.camY) {
      flightState.camVY = (keptY - camY) / elapsed;
    }
    flightState.camX = keptX;
    flightState.camY = keptY;
  }
  setViewPosition(flightState.camX, flightState.camY);
}

// ---------- Every frame ----------

function setFlightFrame(now) {
  let elapsed = 0;
  if (flightState.lastFrame !== null) {
    elapsed = Math.min(FLIGHT.maxStep, (now - flightState.lastFrame) / 1000);
  }
  flightState.lastFrame = now;
  if (!getIsPlainView()) {
    setFlightMotion(elapsed);
    if (!flightState.cameraSnap) {
      setWorldRecentred();   // (not before the view has been put on the orb)
    }
    if (typeof setSunFollow === "function") {
      // Put the orb where it is now, this frame, before the view follows it.
      setSunFollow();
    }
    setCameraFrame(elapsed);
    if (typeof setCoreFrame === "function" && setCoreFrame(elapsed)) {
      setFlightMirrored();
    }
    if (typeof setSunPlaced === "function") {
      setSunPlaced();   // (upside-down, where the orb shows depends on the view)
    }
    if (typeof setLayerShown === "function") {
      setLayerShown();
    }
    if (typeof setBackgroundViewFrame === "function") {
      setBackgroundViewFrame();
    }
    // The label and the invitation sit over the page: keep them on their
    // buildings now the view has moved.
    if (typeof setLabelPosition === "function") {
      setLabelPosition();
    }
    if (typeof setTownPromptPosition === "function") {
      setTownPromptPosition();
    }
  }
  requestAnimationFrame(setFlightFrame);
}

function setFlightStop() {
  // Lets go of everything (the window lost focus, say).
  flightState.keys.clear();
  flightState.stickX = 0;
  flightState.stickY = 0;
  flightState.vx = 0;
  flightState.vy = 0;
  flightState.wheelX = 0;
  flightState.wheelY = 0;
  flightState.wheelVX = 0;
  flightState.wheelVY = 0;
  flightState.pointerId = null;
  flightState.isFlying = false;
  document.body.classList.remove("is-flying");
}

window.addEventListener("pointerdown", setFlightStart);
window.addEventListener("pointermove", setFlightPointer, { passive: true });
window.addEventListener("pointerup", setFlightEnd);
window.addEventListener("pointercancel", setFlightEnd);
window.addEventListener("click", setFlightClickIgnored, true);
window.addEventListener("keydown", setKeyDown);
window.addEventListener("keyup", setKeyUp);
window.addEventListener("wheel", setWheelFlight, { passive: false });
window.addEventListener("blur", setFlightStop);
requestAnimationFrame(setFlightFrame);

// ---------- Frame-rate readout (add ?fps=1 to the address) ----------
// Shows frames per second and the slowest frame of the last second, to
// check smoothness on a phone.
if (new URLSearchParams(window.location.search).get("fps") === "1") {
  const readout = document.createElement("div");
  readout.style.cssText = "position:fixed;left:8px;top:50%;z-index:99;padding:4px 8px;border-radius:6px;" +
    "background:rgba(0,0,0,0.7);color:#fff;font:12px monospace;pointer-events:none";
  document.body.appendChild(readout);
  let frames = 0;
  let slowest = 0;
  let last = performance.now();
  let since = last;
  const setReadoutFrame = function (now) {
    frames += 1;
    slowest = Math.max(slowest, now - last);
    last = now;
    if (now - since >= 1000) {
      readout.textContent = Math.round(frames * 1000 / (now - since)) + " fps · slowest " + Math.round(slowest) + " ms";
      frames = 0;
      slowest = 0;
      since = now;
    }
    requestAnimationFrame(setReadoutFrame);
  };
  requestAnimationFrame(setReadoutFrame);
}
