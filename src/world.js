const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const smooth = (t) => t * t * (3 - 2 * t);

function hash2(seed, x, z) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263) + Math.imul(seed | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function valueNoise(seed, x, z, scale) {
  const gx = Math.floor(x / scale), gz = Math.floor(z / scale);
  const tx = smooth((x / scale) - gx), tz = smooth((z / scale) - gz);
  const a = hash2(seed, gx, gz), b = hash2(seed, gx + 1, gz);
  const c = hash2(seed, gx, gz + 1), d = hash2(seed, gx + 1, gz + 1);
  const top = a + (b - a) * tx, bottom = c + (d - c) * tx;
  return (top + (bottom - top) * tz) * 2 - 1;
}

function lakeDistance(seed, x, z, size) {
  const cx = size * (.16 + hash2(seed, 11, 3) * .12) - size / 2;
  const cz = size * (.08 + hash2(seed, 12, 8) * .12) - size / 2;
  return Math.hypot((x - cx) * .78, z - cz);
}

function riverDistance(seed, x, z, size) {
  const t = (z + size / 2) / size;
  const x0 = size * (.2 + hash2(seed, 19, 2) * .12) - size / 2;
  const x1 = size * (.64 + hash2(seed, 21, 4) * .16) - size / 2;
  const pathX = x0 + (x1 - x0) * t + Math.sin(t * Math.PI * 3 + seed * .07) * size * .045;
  return Math.hypot(x - pathX, 0) + Math.abs(z - (t * size - size / 2)) * .08;
}

export function sampleWorld(seed = 2026, x = 0, z = 0, size = 28, weather = "clear") {
  const edge = Math.hypot(x / (size * .54), z / (size * .47));
  const broad = valueNoise(seed, x, z, size * .42) * 1.6;
  const detail = valueNoise(seed + 71, x, z, size * .17) * .72;
  const fine = valueNoise(seed + 311, x, z, size * .055) * .2;
  const ridge = 1 - Math.abs(valueNoise(seed + 713, x, z, size * .23));
  let height = (1.08 - edge) * 3.2 + broad + detail + fine + Math.max(0, ridge - .58) * 2.5 - .58;
  const lakeD = lakeDistance(seed, x, z, size);
  const lakeMask = lakeD < size * .095 && height < 1.25;
  const riverD = riverDistance(seed, x, z, size);
  const riverMask = riverD < Math.max(.16, size * .012) && height < 3.5;
  if (lakeMask) height = Math.min(height, -.28 - (1 - lakeD / (size * .095)) * .5);
  if (riverMask) height = Math.min(height, -.12);

  const moisture = clamp(.52 + valueNoise(seed + 997, x, z, size * .31) * .42 - Math.max(0, height) * .045, 0, 1);
  const wetland = moisture > .76 && height > .12 && height < .85;
  const desert = moisture < .25 && height > .06;
  const ocean = height <= -.12;
  let biome;
  if (ocean && lakeMask) biome = "lake";
  else if (ocean && riverMask) biome = "river";
  else if (ocean) biome = "ocean";
  else if (height < .22) biome = "beach";
  else if (height > 3.1) biome = "alpine";
  else if (height > 2.15) biome = "mountain";
  else if (wetland) biome = "wetland";
  else if (desert) biome = "desert";
  else if (moisture > .66 && height < 1.7) biome = "tropical-forest";
  else if (moisture > .44) biome = "forest";
  else biome = "grassland";
  const tempBase = 25 - Math.abs(z) / size * 12 - Math.max(0, height) * 2.1;
  const temperature = tempBase + (weather === "heatwave" ? 7 : weather === "cold" ? -7 : weather === "rain" ? -2 : 0);
  const water = ocean ? clamp(.7 + Math.max(0, -.12 - height) * .32, .7, 1) : clamp(moisture * .62 + (wetland ? .28 : 0), 0, 1);
  const nutrient = clamp((moisture * .53) + (biome === "wetland" ? .34 : biome === "forest" || biome === "tropical-forest" ? .22 : biome === "desert" ? -.28 : 0), .04, 1);
  return { x, z, height: Number(height.toFixed(3)), biome, moisture: Number(moisture.toFixed(3)), temperature: Number(temperature.toFixed(1)), water: Number(water.toFixed(3)), nutrient: Number(nutrient.toFixed(3)), slope: Number(Math.abs(detail + fine).toFixed(3)), suitable: biome !== "ocean" && biome !== "lake" && biome !== "river" && height > .12 };
}

export function createSeededRandom(seed) {
  let state = (Number(seed) || 1) >>> 0;
  return () => {
    state += 0x6D2B79F5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const BIOME_COLORS = {
  ocean: 0x1c7892, lake: 0x328fa1, river: 0x55bbcc, beach: 0xd6bd82,
  grassland: 0x6e9b50, forest: 0x346f49, "tropical-forest": 0x23845c,
  wetland: 0x547e52, desert: 0xc89657, mountain: 0x777d76, alpine: 0xc6d0c5
};
