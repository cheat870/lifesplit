import test from "node:test";
import assert from "node:assert/strict";
import { TRAITS, makeCell, inheritDNA, decide, remember, maintainImmortalVitals } from "./life.js";

test("new organisms have bounded identity, genetics, memory, and life-cycle data", () => {
  const organism = makeCell(7, 1, 2, 3, 2, 4);
  assert.equal(organism.name, "CELL-007");
  assert.equal(organism.parent, 4);
  assert.equal(organism.generation, 2);
  assert.equal(organism.survivalStatus, "alive");
  assert.ok(organism.visionRange > 2);
  for (const trait of TRAITS) assert.ok(organism.dna[trait] >= 0 && organism.dna[trait] <= 1);
});

test("simulation brain gives predator escape priority over food and exploration", () => {
  const organism = makeCell(1, 0, 0, 0, 0, null, { diet: .5 });
  organism.energy = .05;
  assert.equal(decide(organism, true, null, true), "Escape");
});

test("simulation brain chooses feeding when hungry and food is in vision", () => {
  const organism = makeCell(1, 0, 0, 0);
  organism.energy = .1;
  assert.equal(decide(organism, true, null), "Eat");
});

test("offspring DNA preserves all traits within valid bounds", () => {
  const parent = makeCell(1, 0, 0, 0);
  const mate = makeCell(2, 0, 0, 0);
  const offspring = inheritDNA(parent, mate, 1);
  assert.ok(Array.isArray(offspring.mutationTraits));
  for (const trait of TRAITS) assert.ok(offspring[trait] >= 0 && offspring[trait] <= 1);
});

test("memory retention is bounded by inherited memory capacity", () => {
  const organism = makeCell(1, 0, 0, 0, 0, null, { memory: 0 });
  for (let i = 0; i < 20; i++) remember(organism, "experience", `event ${i}`);
  assert.ok(organism.memory.length <= 10);
  assert.equal(organism.memory.at(-1).text, "event 19");
});

test("organisms with different DNA remain members of one species", () => {
  const aquatic = makeCell(1, 0, 0, 0, 0, null, { diet: .05, hue: .1 });
  const terrestrial = makeCell(2, 0, 0, 0, 0, null, { diet: .95, hue: .9 });
  assert.equal(aquatic.speciesId, terrestrial.speciesId);
  assert.equal(aquatic.speciesId, "LIFESPLIT-ONE-SPECIES");
});

test("immortal vital recovery keeps depleted, legacy dying organisms alive indefinitely", () => {
  const organism = makeCell(8, 0, 0, 0);
  organism.age = 100000;
  organism.health = 0;
  organism.energy = 0;
  organism.hydration = 0;
  organism.survivalStatus = "dying";
  organism.deathProgress = .7;
  for (let step = 0; step < 500; step++) maintainImmortalVitals(organism, .1);
  assert.equal(organism.survivalStatus, "alive");
  assert.ok(organism.health > 0);
  assert.ok(organism.energy > 0);
  assert.ok(organism.hydration > 0);
  assert.equal(organism.deathProgress, undefined);
  assert.equal(organism.deathCause, undefined);
  assert.equal(organism.age, 100000);
});
