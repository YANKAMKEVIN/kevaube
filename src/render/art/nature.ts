import type { RGB } from '../palette';
import { rgb } from '../palette';
import { ctx2d, ellipse, h01, line, makeCanvas, poly, type G } from './draw';

export interface TreeSprite {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  ax: number;
  ay: number;
}

/**
 * Arbres peints : feuillus ronds et conifères, en 3 tailles. Les feuillus
 * se dénudent l'hiver ; les conifères gardent leurs aiguilles sous la neige.
 */
export function treeSprite(kind: 'leaf' | 'pine', size: 0 | 1 | 2, variant: number, S: number, canopy: RGB[], winter: boolean, snow: number): TreeSprite {
  const k = [0.45, 0.72, 1][size]!;
  const W = S * 1.6 * k + 4;
  const H = S * 2.3 * k + 4;
  const c = makeCanvas(W, H);
  const g = ctx2d(c);
  const ax = W / 2;
  const ay = H - S * 0.22 * k - 2;
  // Ombre.
  ellipse(g, ax + S * 0.22 * k, ay + S * 0.06 * k, S * 0.5 * k, S * 0.18 * k, 'rgba(25,30,40,0.28)');
  const base = canopy[variant % 3]!;
  if (kind === 'pine') {
    line(g, ax, ay, ax, ay - S * 0.4 * k, '#5a3b22', Math.max(1, S * 0.09 * k));
    const tiers = 3;
    for (let t = 0; t < tiers; t++) {
      const ty = ay - S * (0.25 + t * 0.48) * k;
      const tw = S * (0.62 - t * 0.15) * k;
      const th = S * 0.75 * k;
      const dark: RGB = [base[0] * 0.55, base[1] * 0.75, base[2] * 0.7];
      poly(g, [ax - tw, ty, ax, ty - th, ax + tw, ty], rgb(dark));
      poly(g, [ax - tw, ty, ax, ty - th, ax + tw * 0.15, ty - th * 0.1, ax + tw * 0.1, ty], rgb([dark[0] * 1.3, dark[1] * 1.25, dark[2] * 1.15]));
      if (winter || snow > 0.3) {
        poly(g, [ax - tw * 0.55, ty - th * 0.42, ax, ty - th, ax + tw * 0.55, ty - th * 0.42, ax, ty - th * 0.55], 'rgba(245,248,255,0.92)');
      }
    }
  } else {
    // Tronc et branches.
    line(g, ax, ay, ax, ay - S * 0.75 * k, '#5e4029', Math.max(1.2, S * 0.12 * k));
    line(g, ax, ay - S * 0.5 * k, ax - S * 0.25 * k, ay - S * 0.85 * k, '#5e4029', Math.max(1, S * 0.06 * k));
    line(g, ax, ay - S * 0.6 * k, ax + S * 0.28 * k, ay - S * 0.95 * k, '#5e4029', Math.max(1, S * 0.06 * k));
    if (winter) {
      for (let b = 0; b < 6; b++) {
        const a = -Math.PI / 2 + (h01(variant, b) - 0.5) * 2.2;
        const r = S * (0.35 + h01(variant, b, 1) * 0.3) * k;
        line(g, ax, ay - S * 0.8 * k, ax + Math.cos(a) * r, ay - S * 0.8 * k + Math.sin(a) * r, '#6b4d36', Math.max(1, S * 0.035 * k));
      }
      if (snow > 0.3) ellipse(g, ax, ay - S * 0.95 * k, S * 0.3 * k, S * 0.08 * k, 'rgba(245,248,255,0.8)');
    } else {
      const blobs = 7;
      const cy = ay - S * 1.05 * k;
      for (let b = 0; b < blobs; b++) {
        const a = (b / blobs) * Math.PI * 2 + variant;
        const r = S * 0.28 * k;
        const bx = ax + Math.cos(a) * r * 0.9;
        const by = cy + Math.sin(a) * r * 0.6;
        ellipse(g, bx, by, S * 0.3 * k, S * 0.27 * k, rgb([base[0] * 0.72, base[1] * 0.72, base[2] * 0.72]));
      }
      ellipse(g, ax, cy, S * 0.42 * k, S * 0.38 * k, rgb(base));
      // Lumière en haut à gauche, ombre en bas à droite.
      ellipse(g, ax - S * 0.12 * k, cy - S * 0.12 * k, S * 0.24 * k, S * 0.2 * k, rgb([Math.min(255, base[0] * 1.25), Math.min(255, base[1] * 1.22), Math.min(255, base[2] * 1.15)]));
      ellipse(g, ax + S * 0.16 * k, cy + S * 0.16 * k, S * 0.2 * k, S * 0.14 * k, rgb([base[0] * 0.6, base[1] * 0.62, base[2] * 0.62]));
      // Fleurs de printemps (variante rose de la palette).
      const accent = canopy[3];
      if (accent && variant % 4 === 0) {
        for (let f = 0; f < 6; f++) ellipse(g, ax + (h01(variant, f) - 0.5) * S * 0.6 * k, cy + (h01(variant, f, 2) - 0.5) * S * 0.5 * k, S * 0.05 * k, S * 0.05 * k, rgb(accent));
      }
    }
  }
  return { canvas: c, ax, ay };
}

export function bushSprite(S: number, color: RGB, berries: number, herbs: boolean, winter: boolean): TreeSprite {
  const W = S * 0.9;
  const H = S * 0.8;
  const c = makeCanvas(W, H);
  const g = ctx2d(c);
  const ax = W / 2;
  const ay = H * 0.82;
  ellipse(g, ax + S * 0.06, ay + S * 0.03, S * 0.3, S * 0.1, 'rgba(25,30,40,0.25)');
  const col: RGB = winter ? [120, 110, 100] : herbs ? [86, 140, 74] : color;
  for (let b = 0; b < 4; b++) ellipse(g, ax + (b - 1.5) * S * 0.11, ay - S * 0.12 - (b % 2) * S * 0.06, S * 0.15, S * 0.14, rgb([col[0] * 0.8, col[1] * 0.8, col[2] * 0.8]));
  ellipse(g, ax, ay - S * 0.2, S * 0.2, S * 0.15, rgb(col));
  if (herbs && !winter) {
    for (let f = 0; f < 4; f++) ellipse(g, ax + (f - 1.5) * S * 0.1, ay - S * 0.3 - (f % 2) * S * 0.04, S * 0.035, S * 0.035, '#e8e0f8');
  } else if (!winter) {
    for (let f = 0; f < Math.min(8, berries); f++) ellipse(g, ax + (h01(f, 3) - 0.5) * S * 0.4, ay - S * 0.12 - h01(f, 7) * S * 0.2, S * 0.04, S * 0.04, '#b5284f');
  }
  return { canvas: c, ax, ay };
}

/** Rochers dressés au bord des falaises, pour donner du volume aux montagnes. */
export function boulderSprite(S: number, variant: number, ore: boolean, snow: boolean): TreeSprite {
  const W = S * 1.2;
  const H = S * 1.1;
  const c = makeCanvas(W, H);
  const g = ctx2d(c);
  const ax = W / 2;
  const ay = H * 0.85;
  ellipse(g, ax + S * 0.1, ay, S * 0.45, S * 0.13, 'rgba(20,20,30,0.3)');
  const v = h01(variant, 9);
  const pts = [ax - S * 0.42, ay, ax - S * (0.34 + v * 0.1), ay - S * 0.35, ax - S * 0.1, ay - S * (0.6 + v * 0.15), ax + S * 0.22, ay - S * 0.52, ax + S * 0.42, ay - S * 0.2, ax + S * 0.4, ay];
  poly(g, pts, ore ? '#6e6380' : '#8f8a86');
  poly(g, [ax - S * 0.34, ay - S * 0.35, ax - S * 0.1, ay - S * (0.6 + v * 0.15), ax + S * 0.22, ay - S * 0.52, ax, ay - S * 0.3], ore ? '#8a7f9c' : '#b4aea6');
  poly(g, [ax + S * 0.22, ay - S * 0.52, ax + S * 0.42, ay - S * 0.2, ax + S * 0.4, ay, ax + S * 0.05, ay], ore ? '#564c66' : '#6f6a66');
  if (ore) for (let k = 0; k < 4; k++) ellipse(g, ax + (h01(variant, k) - 0.5) * S * 0.5, ay - S * (0.1 + h01(variant, k, 1) * 0.35), S * 0.04, S * 0.03, '#d69a5c');
  if (snow) poly(g, [ax - S * 0.3, ay - S * 0.4, ax - S * 0.1, ay - S * (0.6 + v * 0.15), ax + S * 0.22, ay - S * 0.52, ax + S * 0.05, ay - S * 0.42], 'rgba(245,248,255,0.9)');
  return { canvas: c, ax, ay };
}

export function drawFire(g: G, x: number, y: number, S: number, t: number, big = 1): void {
  const fl = (k: number): number => Math.sin(t * 9 + k * 2.1) * 0.5 + Math.sin(t * 13.7 + k) * 0.5;
  const s = S * big;
  ellipse(g, x, y, s * 0.3, s * 0.1, 'rgba(255,150,60,0.25)');
  for (let k = 0; k < 3; k++) {
    const h = s * (0.35 + 0.1 * fl(k));
    const xo = (k - 1) * s * 0.09;
    poly(g, [x + xo - s * 0.08, y, x + xo + fl(k + 3) * s * 0.03, y - h, x + xo + s * 0.08, y], k === 1 ? '#ffcf5a' : '#f07a2a');
  }
  poly(g, [x - s * 0.04, y, x + fl(7) * s * 0.02, y - s * 0.18, x + s * 0.04, y], '#fff1b0');
}
