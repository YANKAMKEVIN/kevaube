import { ValueNoise } from '../core/noise';
import { TERRAIN } from '../core/state';
import type { SeasonPalette, RGB } from './palette';

export const CHUNK = 16;

interface ChunkData {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  /** Indice de tuile (après distorsion) pour chaque pixel. */
  tile: Uint16Array;
  /** Bord : 0 aucun, 1 rivage, 2 pied de falaise. */
  edge: Uint8Array;
  grain: Int8Array;
  shade: Int8Array;
  dirty: boolean;
}

function makeCanvas(w: number, h: number): HTMLCanvasElement | OffscreenCanvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/**
 * Sol peint, découpé en morceaux de 16×16 tuiles. La géométrie (contours
 * organiques, relief, grain) est calculée une seule fois ; la recoloration
 * saisonnière ne fait que des lectures de tables : rapide même sur mobile.
 */
export class TerrainLayer {
  readonly cols: number;
  readonly rows: number;
  private chunks: (ChunkData | null)[];
  private snapshot: Uint8Array;
  private noise: ValueNoise;

  constructor(
    private w: number,
    private h: number,
    private terrain: Uint8Array,
    private elevation: Float32Array,
    seed: number,
    readonly res: number,
  ) {
    this.cols = Math.ceil(w / CHUNK);
    this.rows = Math.ceil(h / CHUNK);
    this.chunks = new Array(this.cols * this.rows).fill(null);
    this.snapshot = new Uint8Array(terrain);
    this.noise = new ValueNoise(seed ^ 0x777);
  }

  /** Repère les tuiles modifiées (roche taillée…) et marque leurs morceaux. */
  syncTerrain(terrain: Uint8Array): void {
    this.terrain = terrain;
    for (let i = 0; i < terrain.length; i++) {
      if (terrain[i] === this.snapshot[i]) continue;
      this.snapshot[i] = terrain[i]!;
      const x = i % this.w;
      const y = (i / this.w) | 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const cx = Math.floor((x + dx) / CHUNK);
          const cy = Math.floor((y + dy) / CHUNK);
          if (cx < 0 || cy < 0 || cx >= this.cols || cy >= this.rows) continue;
          const ch = this.chunks[cy * this.cols + cx];
          if (ch) {
            ch.tile = new Uint16Array(0);
            ch.dirty = true;
          }
        }
      }
    }
  }

  invalidateColors(): void {
    for (const c of this.chunks) if (c) c.dirty = true;
  }

  private geometry(cx: number, cy: number, ch: ChunkData): void {
    const { res, w, h, terrain, elevation, noise } = this;
    const size = CHUNK * res;
    const n = size * size;
    const tile = new Uint16Array(n);
    const edge = new Uint8Array(n);
    const grain = new Int8Array(n);
    const shade = new Int8Array(n);
    const clampT = (v: number, max: number): number => (v < 0 ? 0 : v > max ? max : v);
    const tileAt = (fx: number, fy: number): number => {
      const wx = fx + (noise.sample(fx * 1.7, fy * 1.7) - 0.5) * 0.7;
      const wy = fy + (noise.sample(fx * 1.7 + 31, fy * 1.7 - 17) - 0.5) * 0.7;
      return clampT(Math.floor(wy), h - 1) * w + clampT(Math.floor(wx), w - 1);
    };
    const elevAt = (fx: number, fy: number): number => {
      const x = clampT(fx - 0.5, w - 1.001);
      const y = clampT(fy - 0.5, h - 1.001);
      const x0 = Math.floor(x);
      const y0 = Math.floor(y);
      const tx = x - x0;
      const ty = y - y0;
      const i = y0 * w + x0;
      const a = elevation[i]!;
      const b = elevation[Math.min(i + 1, w * h - 1)]!;
      const c = elevation[Math.min(i + w, w * h - 1)]!;
      const d = elevation[Math.min(i + w + 1, w * h - 1)]!;
      return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
    };
    const step = 1 / res;
    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        const fx = cx * CHUNK + (px + 0.5) * step;
        const fy = cy * CHUNK + (py + 0.5) * step;
        const k = py * size + px;
        const t = tileAt(fx, fy);
        tile[k] = t;
        const tt = terrain[t]!;
        const below = terrain[tileAt(fx + step * 1.5, fy + step * 2.5)]!;
        if (tt !== TERRAIN.water && below === TERRAIN.water) edge[k] = 1;
        else if (tt === TERRAIN.water && below !== TERRAIN.water) edge[k] = 3;
        else if ((tt === TERRAIN.rock || tt === TERRAIN.ore) && below !== TERRAIN.rock && below !== TERRAIN.ore) edge[k] = 2;
        // Relief : éclairage venant du haut-gauche.
        const e0 = elevAt(fx, fy);
        const gx = elevAt(fx + 0.5, fy) - elevAt(fx - 0.5, fy);
        const gy = elevAt(fx, fy + 0.5) - elevAt(fx, fy - 0.5);
        const rocky = tt === TERRAIN.rock || tt === TERRAIN.ore ? 3.2 : 1.2;
        shade[k] = Math.max(-100, Math.min(100, (-(gx + gy) * 260 * rocky + (e0 - 0.45) * 30) | 0));
        const g = noise.fbm(fx * 3.1, fy * 3.1, 3) - 0.5;
        const fine = noise.sample(fx * 13, fy * 13) - 0.5;
        grain[k] = Math.max(-127, Math.min(127, (g * 90 + fine * 40) | 0));
      }
    }
    ch.tile = tile;
    ch.edge = edge;
    ch.grain = grain;
    ch.shade = shade;
  }

  private paint(cx: number, cy: number, ch: ChunkData, pal: SeasonPalette): void {
    if (ch.tile.length === 0) this.geometry(cx, cy, ch);
    const { res, terrain, elevation } = this;
    const size = CHUNK * res;
    const ctx = ch.canvas.getContext('2d') as CanvasRenderingContext2D | null;
    if (!ctx) return;
    const img = ctx.createImageData(size, size);
    const d = img.data;
    const base: RGB[] = [];
    base[TERRAIN.grass] = pal.grass;
    base[TERRAIN.fertile] = pal.fertile;
    base[TERRAIN.rock] = pal.rock;
    base[TERRAIN.ore] = pal.ore;
    base[TERRAIN.water] = pal.waterDeep;
    base[TERRAIN.sand] = pal.sand;
    for (let k = 0; k < size * size; k++) {
      const t = ch.tile[k]!;
      const tt = terrain[t]!;
      const g = ch.grain[k]! / 127;
      const sh = ch.shade[k]! / 100;
      let r: number;
      let gg: number;
      let b: number;
      if (tt === TERRAIN.water) {
        const depth = Math.max(0, Math.min(1, (0.25 - elevation[t]!) * 7 + 0.3));
        const c0 = pal.waterShallow;
        const c1 = pal.waterDeep;
        r = c0[0] + (c1[0] - c0[0]) * depth + g * 8;
        gg = c0[1] + (c1[1] - c0[1]) * depth + g * 10;
        b = c0[2] + (c1[2] - c0[2]) * depth + g * 12;
      } else {
        let c = base[tt]!;
        if (tt === TERRAIN.grass && g < -0.1) c = pal.grassDark;
        const mul = 1 + sh * 0.35 + g * 0.12;
        r = c[0] * mul;
        gg = c[1] * mul;
        b = c[2] * mul;
        if (tt === TERRAIN.grass || tt === TERRAIN.fertile) {
          const v = g > 0.35 ? 14 : g < -0.4 ? -12 : 0;
          gg += v;
          r += v * 0.4;
        }
        if (tt === TERRAIN.fertile) {
          // Sillons discrets.
          const row = (k / size) | 0;
          if (row % 5 === 0) {
            r *= 0.9;
            gg *= 0.9;
            b *= 0.9;
          }
        }
        if (tt === TERRAIN.rock || tt === TERRAIN.ore) {
          if (sh > 0.25) {
            const l = pal.rockLight;
            const t2 = Math.min(1, (sh - 0.25) * 1.6);
            r += (l[0] - r) * t2;
            gg += (l[1] - gg) * t2;
            b += (l[2] - b) * t2;
          }
          if (Math.abs(g) < 0.04) {
            r *= 0.72;
            gg *= 0.72;
            b *= 0.72;
          }
          if (tt === TERRAIN.ore && g > 0.45) {
            r = 196;
            gg = 140;
            b = 96;
          }
        }
        if (pal.snow > 0 && tt !== TERRAIN.water) {
          const s = pal.snow * Math.min(1, 0.75 + g * 0.6 + sh * 0.3);
          r += (236 - r) * s * 0.5;
          gg += (242 - gg) * s * 0.5;
          b += (250 - b) * s * 0.5;
        }
      }
      const e = ch.edge[k]!;
      if (e === 1) {
        r = r * 0.6 + 245 * 0.4;
        gg = gg * 0.6 + 240 * 0.4;
        b = b * 0.6 + 225 * 0.4;
      } else if (e === 3) {
        r *= 0.82;
        gg *= 0.86;
        b *= 0.9;
      } else if (e === 2) {
        r *= 0.55;
        gg *= 0.55;
        b *= 0.6;
      }
      const o = k * 4;
      d[o] = r;
      d[o + 1] = gg;
      d[o + 2] = b;
      d[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    ch.dirty = false;
  }

  /** Renvoie le canevas d'un morceau, en le (re)peignant si nécessaire. */
  chunk(cx: number, cy: number, pal: SeasonPalette, budget: { left: number }): CanvasImageSource | null {
    const i = cy * this.cols + cx;
    let ch = this.chunks[i];
    if (!ch) {
      const size = CHUNK * this.res;
      ch = { canvas: makeCanvas(size, size), tile: new Uint16Array(0), edge: new Uint8Array(0), grain: new Int8Array(0), shade: new Int8Array(0), dirty: true };
      this.chunks[i] = ch;
      budget.left = Math.max(0, budget.left);
      this.paint(cx, cy, ch, pal);
      budget.left--;
      return ch.canvas;
    }
    if (ch.dirty && budget.left > 0) {
      budget.left--;
      this.paint(cx, cy, ch, pal);
    }
    return ch.canvas;
  }
}
