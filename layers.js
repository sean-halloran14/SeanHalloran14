// =============================================================================
// The names of the globe's layers
// =============================================================================
// Diving through the lake takes you through the inside of the globe
// (background.js, getDeep). Each time the orb enters another layer, a card
// says which one it is and one thing about it, then fades.
//
// Uses from background.js: BG, getOrbDepth. Called by flight.js every frame.
// =============================================================================

const LAYERS = {
  time: 4.5,               // seconds a name stays up
  // From the top down. 'from' is how far down it starts (share of the way to
  // the middle).
  list: [
    { name: "Crust", fact: "Solid rock, up to about 45 miles thick.", colour: "#94665c", from: BG.layers.lake },
    { name: "Upper mantle", fact: "Hot rock that flows very slowly, down to about 410 miles.", colour: "#b8334d", from: BG.layers.crust },
    { name: "Lower mantle", fact: "Hotter, denser rock, down to about 1,800 miles.", colour: "#d9472b", from: BG.layers.upperMantle },
    { name: "Outer core", fact: "Liquid iron and nickel. It makes the magnetic field.", colour: "#ffa333", from: BG.layers.lowerMantle },
    { name: "Inner core", fact: "Solid metal, about as hot as the sun's surface.", colour: "#ffebad", from: 1 - BG.coreRadius },
  ],
};

const layerState = {
  index: -1,               // the layer the orb is in (-1 = above them all)
  until: 0,                // ms; when its name goes away
};

const layerCard = document.createElement("div");
layerCard.className = "layer-name";
const layerTitle = document.createElement("strong");
const layerFact = document.createElement("span");
layerCard.append(layerTitle, layerFact);
document.body.append(layerCard);

function getLayerIndex(depth) {
  let index = -1;
  for (let i = 0; i < LAYERS.list.length; i++) {
    // A little further to leave a layer than to enter it, so hovering on an
    // edge doesn't swap names back and forth.
    const slack = i <= layerState.index ? 0.01 : 0;
    if (depth > LAYERS.list[i].from - slack) {
      index = i;
    }
  }
  return index;
}

function setLayerShown() {
  const index = getLayerIndex(getOrbDepth());
  const now = performance.now();
  if (index !== layerState.index) {
    layerState.index = index;
    layerState.until = index < 0 ? 0 : now + LAYERS.time * 1000;
    if (index >= 0) {
      const layer = LAYERS.list[index];
      layerTitle.textContent = layer.name;
      layerFact.textContent = layer.fact;
      layerCard.style.setProperty("--layer-colour", layer.colour);
    }
  }
  layerCard.classList.toggle("is-shown", now < layerState.until);
}
