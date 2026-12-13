const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const rand = (min, max) => min + Math.random() * (max - min);

export const TRAITS = ["speed", "bodySize", "efficiency", "vision", "intelligence", "memory", "communication", "defense", "reproduction", "tolerance", "hue", "diet", "acceleration", "turning", "stamina", "mobility", "climbing"];
const BASE_DNA = { speed: .5, bodySize: .5, efficiency: .5, vision: .55, intelligence: .45, memory: .5, communication: .4, defense: .35, reproduction: .5, tolerance: .6, hue: .5, diet: .5, acceleration: .48, turning: .52, stamina: .55, mobility: .52, climbing: .42 };
const WORDS = { food: "NUU", explore: "SHAA", friend: "MIRA", rest: "LUMA", danger: "KETH", divide: "ORU", water: "SHEM" };
const SYLLABLES = ["ka", "mi", "lo", "sha", "nu", "ri", "va", "tek", "or", "shem", "a", "lu"];

export function createWord() {
  const first = SYLLABLES[Math.floor(Math.random() * SYLLABLES.length)];
  const second = SYLLABLES[Math.floor(Math.random() * SYLLABLES.length)];
  return `${first}${second}`.toUpperCase();
}

export function mutateVocabulary(vocabulary = WORDS, probability = .12) {
  const next = { ...WORDS, ...vocabulary };
  const changed = [];
  for (const meaning of Object.keys(next)) {
    if (Math.random() < probability) {
      next[meaning] = createWord();
      changed.push(meaning);
    }
  }
  return { vocabulary: next, changed };
}

export function createSignal(cell, meaning = "explore") {
  const vocabulary = cell.vocabulary || WORDS;
  const word = vocabulary[meaning] || vocabulary.explore || WORDS.explore;
  return `${word} · ${createWord()}`;
}

export function makeCell(id, x, y, z, generation = 0, parent = null, dna = null) {
  const genes = dna ? { ...BASE_DNA, ...dna } : Object.fromEntries(TRAITS.map(key => [key, clamp(BASE_DNA[key] + rand(-.18, .18), 0, 1)]));
  const role = genes.diet < .18 ? "Producer" : genes.diet < .47 ? "Herbivore" : "Omnivore";
  const movementProfile = {
    aquatic: genes.diet < .18,
    amphibious: genes.diet >= .18 && (genes.diet < .42 || genes.tolerance > .82),
    terrestrial: genes.diet >= .18,
    canSwim: genes.diet < .18 || (genes.diet < .42 || genes.tolerance > .82),
    canWalk: genes.diet >= .18,
    canClimb: genes.climbing > .24,
    climbFactor: Math.min(1, genes.climbing * .72 + genes.defense * .18 + genes.speed * .1),
    crawl: genes.mobility < .28 || genes.bodySize < .18,
    maxSpeed: .36 + genes.speed * .86 + genes.mobility * .24,
    acceleration: .45 + genes.acceleration * 1.25,
    turnSpeed: .65 + genes.turning * 2.7,
    staminaMax: .3 + genes.stamina * .7,
    preferredHabitat: genes.diet < .18 ? "water" : genes.diet > .76 ? "forest" : "grassland"
  };
  const speciesId = "LIFESPLIT-ONE-SPECIES";
  return {
    id, speciesId, name: `CELL-${String(id).padStart(3, "0")}`, x, y, z,
    vx: rand(-.06, .06), vy: rand(-.06, .06), vz: rand(-.035, .035),
    age: 0, energy: rand(.68, .9), health: 1, hunger: .25, generation, parent, parents: parent ? [parent] : [],
    children: [], dna: genes, personality: ["curious", "cautious", "social", "bold"][Math.floor(Math.random() * 4)],
    role, visionRange: 2 + genes.vision * 4, speed: .65 + genes.speed * .8, movementProfile, movementMode: movementProfile.aquatic ? "swimming" : "walking",
    stamina: movementProfile.staminaMax, hydration: .72, facing: 0, velocity: 0, goalType: "explore", navigation: null,
    reproductiveState: "growing", survivalStatus: "alive", goal: "Explore habitat", foodBias: 0,
    decisionHistory: [], toxinBurden: 0,
    memory: [{ kind: "birth", text: "A new life began in the aquatic habitat.", at: 0 }],
    vocabulary: { ...WORDS }, signal: "SHAA · MIRA", action: "Explore", thought: "The world is waiting to be discovered.",
    mood: "curious", learned: 0, size: .48 + genes.bodySize * .32, splitAt: rand(8, 12) / (.75 + genes.reproduction * .5),
    phase: rand(0, Math.PI * 2), thinkTimer: rand(1, 3), socialTimer: rand(1, 4), birthProgress: 1, splitFlash: 0
  };
}

export function maintainImmortalVitals(cell, dt = 0) {
  const energy = Number.isFinite(cell.energy) ? cell.energy : .65;
  const health = Number.isFinite(cell.health) ? cell.health : 1;
  const hydration = Number.isFinite(cell.hydration) ? cell.hydration : .72;
  cell.energy = clamp(Math.max(.08, energy) + dt * (energy < .3 ? .035 : .003), .08, 1);
  cell.health = clamp(Math.max(.2, health) + dt * (health < .98 ? .08 : .002), .2, 1);
  cell.hydration = clamp(Math.max(.25, hydration) + dt * (hydration < .8 ? .035 : .001), .25, 1);
  cell.survivalStatus = "alive";
  delete cell.deathProgress;
  delete cell.deathCause;
  return cell;
}

export function remember(cell, kind, text) {
  cell.memory.push({ kind, text, at: Math.round(cell.age) });
  const limit = Math.max(8, Math.round(10 + cell.dna.memory * 50));
  if (cell.memory.length > limit) cell.memory.splice(0, cell.memory.length - limit);
}

export function inheritDNA(parent, mate = null, mutationProbability = .12) {
  const mutations = [];
  const dna = Object.fromEntries(TRAITS.map(key => {
    const inherited = mate ? (parent.dna[key] + mate.dna[key]) / 2 : parent.dna[key];
    const mutation = Math.random() < mutationProbability;
    const value = clamp(inherited + rand(mutation ? -.1 : -.012, mutation ? .1 : .012), 0, 1);
    if (mutation && value !== inherited) mutations.push(key);
    return [key, value];
  }));
  Object.defineProperty(dna, "mutationTraits", { value: mutations, enumerable: false });
  return dna;
}

export function decide(cell, nearbyFood, nearbyCell, nearbyPredator = false) {
  const scores = {
    Escape: nearbyPredator ? 2.6 + cell.dna.defense * .5 : 0,
    Eat: nearbyFood ? .45 + (1 - cell.energy) * 1.5 + (cell.foodBias || 0) : 0,
    Communicate: nearbyCell ? .25 + cell.dna.communication * .6 : 0,
    Rest: cell.energy < .22 ? .85 : 0,
    Reproduce: cell.age > cell.splitAt && cell.energy > .7 && cell.health > .5 ? .75 + cell.dna.reproduction * .25 : 0,
    Explore: .25 + cell.dna.intelligence * .3 + (cell.personality === "curious" ? .2 : 0)
  };
  return Object.entries(scores).sort((a, b) => b[1] - a[1])[0][0];
}

export { clamp, rand, WORDS };
