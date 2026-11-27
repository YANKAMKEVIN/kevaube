import { MAP_H, MAP_W } from './constants';
import { ValueNoise } from './noise';
import { Rng } from './rng';
import { BUSH, TERRAIN, type MapId } from './state';

export interface MapParams {
  label: string;
  desc: string;
  river: boolean;
  lake: boolean;
  rockLevel: number;
  forest: number;
  fertile: number;
  /** Décalage de température (°C). */
  cold: number;
  fish: number;
}

export const MAPS: Record<MapId, MapParams> = {
  val: {
    label: "Val d'Aube",
    desc: 'Une rivière paisible, des forêts denses et des terres grasses. Le lieu idéal pour un premier village.',
    river: true, lake: false, rockLevel: 0.73, forest: 0.5, fertile: 0.58, cold: 0, fish: 1,
  },
  lac: {
    label: 'Lac des Brumes',
    desc: 'Un grand lac poissonneux mais des hivers plus mordants et peu de terre cultivable.',
    river: false, lake: true, rockLevel: 0.72, forest: 0.47, fertile: 0.66, cold: -2, fish: 1.35,
  },
  plateaux: {
    label: 'Hauts Plateaux',
    desc: 'Roche et fer à profusion, mais un vent froid et une terre maigre. Pour colons aguerris.',
    river: true, lake: false, rockLevel: 0.64, forest: 0.56, fertile: 0.7, cold: -4, fish: 0.8,
  },
};

export interface GeneratedMap {
  terrain: Uint8Array;
  trees: Uint8Array;
  rock: Uint16Array;
  bushType: Uint8Array;
  bushAmt: Uint8Array;
  elevation: Float32Array;
  start: { x: number; y: number };
}

const W = MAP_W;
const H = MAP_H;

function idx(x: number, y: number): number {
  return y * W + x;
}

export function generateMap(seed: number, mapId: MapId): GeneratedMap {
  const p = MAPS[mapId];
  const rng = new Rng(seed ^ 0x51f15e);
  const nElev = new ValueNoise(seed);
  const nMoist = new ValueNoise(seed ^ 0xa5a5a5);
  const nDetail = new ValueNoise(seed ^ 0x3c3c3c);
  const n = W * H;
  const terrain = new Uint8Array(n);
  const trees = new Uint8Array(n);
  const rock = new Uint16Array(n);
  const bushType = new Uint8Array(n);
  const bushAmt = new Uint8Array(n);
  const elevation = new Float32Array(n);
  const moist = new Float32Array(n);

  const lakeX = W * (0.3 + rng.next() * 0.15);
  const lakeY = H * (0.35 + rng.next() * 0.2);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = idx(x, y);
      let e = nElev.fbm(x / 16, y / 16, 5);
      // Les bords montent en montagnes, le centre reste habitable.
      const dx = x / W - 0.5;
      const dy = y / H - 0.5;
      const d = Math.sqrt(dx * dx + dy * dy);
      e += Math.max(0, d - 0.33) * 1.1;
      e -= Math.max(0, 0.18 - d) * 0.8;
      if (p.lake) {
        const lx = (x - lakeX) / 13;
        const ly = (y - lakeY) / 10;
        e -= Math.exp(-(lx * lx + ly * ly)) * 0.55;
      }
      elevation[i] = e;
      moist[i] = nMoist.fbm(x / 11, y / 11, 4);
    }
  }

  for (let i = 0; i < n; i++) {
    const e = elevation[i]!;
    if (e < 0.24) terrain[i] = TERRAIN.water;
    else if (e > p.rockLevel) terrain[i] = TERRAIN.rock;
    else terrain[i] = TERRAIN.grass;
  }

  if (p.river) carveRiver(terrain, elevation, rng, nDetail);

  // Sable sur les rives, terre grasse près de l'eau humide.
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = idx(x, y);
      if (terrain[i] !== TERRAIN.grass) continue;
      const nearWater = distTo(terrain, x, y, TERRAIN.water, 1);
      if (nearWater && nDetail.sample(x * 0.4, y * 0.4) > 0.35) {
        terrain[i] = TERRAIN.sand;
        continue;
      }
      const wet = moist[i]! + (distTo(terrain, x, y, TERRAIN.water, 4) ? 0.12 : 0);
      if (wet > p.fertile && nDetail.fbm(x / 6, y / 6, 2) > 0.42) terrain[i] = TERRAIN.fertile;
    }
  }

  // Veines de fer dans la roche.
  let ore = 0;
  for (let i = 0; i < n; i++) {
    if (terrain[i] !== TERRAIN.rock) continue;
    const x = i % W;
    const y = (i / W) | 0;
    if (nDetail.fbm(x / 5 + 40, y / 5 - 30, 2) > 0.63) {
      terrain[i] = TERRAIN.ore;
      ore++;
    }
  }
  if (ore < 14) {
    for (let k = 0; k < 400 && ore < 14; k++) {
      const i = rng.int(0, n);
      if (terrain[i] === TERRAIN.rock) {
        terrain[i] = TERRAIN.ore;
        ore++;
      }
    }
  }

  for (let i = 0; i < n; i++) {
    if (terrain[i] === TERRAIN.rock) rock[i] = 40;
    else if (terrain[i] === TERRAIN.ore) rock[i] = 30;
  }

  // Forêts et buissons.
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = idx(x, y);
      const t = terrain[i];
      if (t !== TERRAIN.grass && t !== TERRAIN.fertile) continue;
      const f = nMoist.fbm(x / 7 + 100, y / 7 + 100, 3) + (moist[i]! - 0.5) * 0.4;
      if (f > p.forest) {
        if (rng.chance(0.82)) trees[i] = rng.chance(0.75) ? rng.int(70, 101) : rng.int(15, 70);
        else if (rng.chance(0.3)) setBush(bushType, bushAmt, i, BUSH.herbs, rng);
      } else if (f > p.forest - 0.06) {
        if (rng.chance(0.18)) setBush(bushType, bushAmt, i, BUSH.berries, rng);
        else if (rng.chance(0.25)) trees[i] = rng.int(40, 101);
      } else if (rng.chance(0.025)) {
        trees[i] = rng.int(50, 101);
      } else if (rng.chance(0.012)) {
        setBush(bushType, bushAmt, i, BUSH.berries, rng);
      }
    }
  }

  const start = findStart(terrain);
  clearAround(start.x, start.y, terrain, trees, rock, bushType, bushAmt);
  ensureBushesNear(start, terrain, trees, bushType, bushAmt, rng);
  return { terrain, trees, rock, bushType, bushAmt, elevation, start };
}

function setBush(type: Uint8Array, amt: Uint8Array, i: number, kind: number, rng: Rng): void {
  type[i] = kind;
  amt[i] = rng.int(3, 7);
}

function distTo(terrain: Uint8Array, x: number, y: number, kind: number, r: number): boolean {
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      const xx = x + dx;
      const yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      if (terrain[idx(xx, yy)] === kind) return true;
    }
  }
  return false;
}

function carveRiver(terrain: Uint8Array, elevation: Float32Array, rng: Rng, noise: ValueNoise): void {
  let x = W * (0.3 + rng.next() * 0.4);
  const fordRows = [Math.floor(H * 0.2), Math.floor(H * 0.5) + rng.int(-4, 5), Math.floor(H * 0.8)];
  for (let y = 0; y < H; y++) {
    x += (noise.sample(y / 9, 7.7) - 0.5) * 2.4;
    x = Math.max(6, Math.min(W - 7, x));
    const width = 1.3 + noise.sample(y / 13, 3.1) * 1.4;
    const isFord = fordRows.some((r) => Math.abs(r - y) <= 1);
    for (let xx = Math.floor(x - width); xx <= Math.ceil(x + width); xx++) {
      if (xx < 0 || xx >= W) continue;
      const i = idx(xx, y);
      terrain[i] = isFord ? TERRAIN.sand : TERRAIN.water;
      elevation[i] = Math.min(elevation[i]!, isFord ? 0.26 : 0.2);
    }
  }
}

function findStart(terrain: Uint8Array): { x: number; y: number } {
  const cx = W >> 1;
  const cy = H >> 1;
  for (let r = 0; r < W / 2; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = cx + dx;
        const y = cy + dy;
        if (areaIsLand(terrain, x, y, 4)) return { x, y };
      }
    }
  }
  return { x: cx, y: cy };
}

function areaIsLand(terrain: Uint8Array, x: number, y: number, r: number): boolean {
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      const xx = x + dx;
      const yy = y + dy;
      if (xx < 1 || yy < 1 || xx >= W - 1 || yy >= H - 1) return false;
      const t = terrain[idx(xx, yy)];
      if (t === TERRAIN.water || t === TERRAIN.rock || t === TERRAIN.ore) return false;
    }
  }
  return true;
}

function clearAround(
  sx: number,
  sy: number,
  terrain: Uint8Array,
  trees: Uint8Array,
  rock: Uint16Array,
  bushType: Uint8Array,
  bushAmt: Uint8Array,
): void {
  for (let dy = -5; dy <= 5; dy++) {
    for (let dx = -5; dx <= 5; dx++) {
      const x = sx + dx;
      const y = sy + dy;
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      if (dx * dx + dy * dy > 26) continue;
      const i = idx(x, y);
      trees[i] = 0;
      bushType[i] = 0;
      bushAmt[i] = 0;
      if (terrain[i] === TERRAIN.rock || terrain[i] === TERRAIN.ore) {
        terrain[i] = TERRAIN.grass;
        rock[i] = 0;
      }
    }
  }
}

/** Garantit quelques baies près du camp pour survivre aux premiers jours. */
function ensureBushesNear(
  start: { x: number; y: number },
  terrain: Uint8Array,
  trees: Uint8Array,
  bushType: Uint8Array,
  bushAmt: Uint8Array,
  rng: Rng,
): void {
  let count = 0;
  for (let dy = -12; dy <= 12; dy++) {
    for (let dx = -12; dx <= 12; dx++) {
      const x = start.x + dx;
      const y = start.y + dy;
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      if (bushType[idx(x, y)] === BUSH.berries) count++;
    }
  }
  for (let k = 0; k < 600 && count < 14; k++) {
    const x = start.x + rng.int(-11, 12);
    const y = start.y + rng.int(-11, 12);
    if (Math.abs(x - start.x) < 6 && Math.abs(y - start.y) < 6) continue;
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    const i = idx(x, y);
    const t = terrain[i];
    if ((t === TERRAIN.grass || t === TERRAIN.fertile) && trees[i] === 0 && bushType[i] === 0) {
      setBush(bushType, bushAmt, i, BUSH.berries, rng);
      count++;
    }
  }
}
