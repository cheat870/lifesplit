import test from "node:test";
import assert from "node:assert/strict";
import { createSeededRandom, sampleWorld } from "./world.js";

test("world sampling is reproducible for a seed and coordinate", () => {
  assert.deepEqual(sampleWorld(42, 3.25, -4.5, 28), sampleWorld(42, 3.25, -4.5, 28));
  assert.notDeepEqual(sampleWorld(42, 3.25, -4.5, 28), sampleWorld(43, 3.25, -4.5, 28));
});

test("world sample exposes bounded ecological values and terrain suitability", () => {
  const biomes = new Set();
  for (let x = -14; x <= 14; x += 1.3) for (let z = -14; z <= 14; z += 1.7) {
    const tile = sampleWorld(2026, x, z, 28);
    biomes.add(tile.biome);
    assert.ok(Number.isFinite(tile.height));
    assert.ok(tile.moisture >= 0 && tile.moisture <= 1);
    assert.ok(tile.water >= 0 && tile.water <= 1);
    assert.ok(tile.nutrient >= 0 && tile.nutrient <= 1);
    assert.equal(tile.suitable, !["ocean", "lake", "river"].includes(tile.biome) && tile.height > .12);
  }
  for (const biome of ["ocean", "lake", "river", "beach", "grassland", "forest", "mountain", "alpine", "desert"]) assert.ok(biomes.has(biome), `missing generated biome: ${biome}`);
  assert.ok(sampleWorld(2026, 0, 0, 28, "heatwave").temperature > sampleWorld(2026, 0, 0, 28, "cold").temperature);
});

test("seeded random generator repeats exactly", () => {
  const a = createSeededRandom(123), b = createSeededRandom(123);
  assert.deepEqual(Array.from({ length: 8 }, a), Array.from({ length: 8 }, b));
});
