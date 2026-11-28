import { BUILDINGS } from '../data/buildings';
import { missingMaterials, siteWork } from '../core/placement';
import { TERRAIN, type Building } from '../core/state';
import type { World } from '../core/world';
import { ellipse, h01, line, rect } from './art/draw';
import type { Camera } from './camera';
import type { SeasonPalette } from './palette';

/* Couches au ras du sol, dessinées avant les objets triés par profondeur. */

export type G2 = CanvasRenderingContext2D;
export interface Vis {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const ROAD_NEIGHBORS: readonly (readonly [number, number])[] = [
  [1, 0],
  [0, 1],
  [1, 1],
  [-1, 1],
];

/** Teintes précalculées : aucune chaîne de couleur fabriquée par case et par image. */
const WATER_STEPS = 32;
const WATER_GLINT = Array.from({ length: WATER_STEPS + 1 }, (_, i) => `rgba(220,240,255,${(0.12 + (i / WATER_STEPS) * 0.22).toFixed(3)})`);
const GROW_STEPS = 64;
const GROW_COLOR = Array.from({ length: GROW_STEPS + 1 }, (_, i) => {
  const gr = i / GROW_STEPS;
  return `rgb(${Math.round(90 + gr * 60)},${Math.round(150 + gr * 20)},60)`;
});

/** Reflets (ou glace) sur l'eau visible. */
export function drawWater(g: G2, cam: Camera, w: World, time: number, vis: Vis): void {
  const S = cam.scale;
  const ice = w.s.snow > 0.6;
  g.lineWidth = Math.max(1, S * 0.04);
  for (let y = vis.y0; y <= vis.y1; y++) {
    for (let x = vis.x0; x <= vis.x1; x++) {
      if (w.s.terrain[w.idx(x, y)] !== TERRAIN.water) continue;
      const h = h01(x, y, 5);
      if (h > 0.35) continue;
      const px = cam.sx(x + h);
      const py = cam.sy(y + 0.5);
      if (ice) {
        rect(g, px, py, S * 0.5, Math.max(1, S * 0.03), 'rgba(255,255,255,0.35)');
        continue;
      }
      const ph = Math.sin(time * 1.6 + h * 40 + x * 0.6) * 0.5 + 0.5;
      g.strokeStyle = WATER_GLINT[Math.round(ph * WATER_STEPS)]!;
      g.beginPath();
      g.moveTo(px, py);
      g.quadraticCurveTo(px + S * 0.2, py - S * 0.06 * ph, px + S * 0.45, py);
      g.stroke();
    }
  }
}

/** Chemins : deux passes (bordure puis cœur), reliés aux voisins. */
export function drawRoads(g: G2, cam: Camera, w: World, vis: Vis): void {
  const S = cam.scale;
  const s = w.s;
  const snowy = s.snow > 0.5;
  for (let pass = 0; pass < 2; pass++) {
    g.strokeStyle = pass === 0 ? (snowy ? '#9a9088' : '#7a5c3c') : snowy ? '#c8c0b6' : '#b89468';
    g.lineWidth = S * (pass === 0 ? 0.62 : 0.46);
    g.lineCap = 'round';
    g.beginPath();
    for (let y = vis.y0; y <= vis.y1; y++) {
      for (let x = vis.x0; x <= vis.x1; x++) {
        if (!s.road[w.idx(x, y)]) continue;
        const ax = cam.sx(x + 0.5);
        const ay = cam.sy(y + 0.5);
        g.moveTo(ax, ay);
        g.lineTo(ax + 0.01, ay);
        for (const [dx, dy] of ROAD_NEIGHBORS) {
          if (!w.inB(x + dx, y + dy) || !s.road[w.idx(x + dx, y + dy)]) continue;
          if (dx !== 0 && dy !== 0 && (s.road[w.idx(x + dx, y)] || s.road[w.idx(x, y + dy)])) continue;
          g.moveTo(ax, ay);
          g.lineTo(cam.sx(x + dx + 0.5), cam.sy(y + dy + 0.5));
        }
      }
    }
    g.stroke();
  }
}

/** Champs cultivés, sillons et épis selon la pousse. */
export function drawFields(g: G2, cam: Camera, w: World, pal: SeasonPalette): void {
  const S = cam.scale;
  for (const b of w.s.buildings) {
    if (b.type !== 'field') continue;
    const d = BUILDINGS.field;
    const px = cam.sx(b.x);
    const py = cam.sy(b.y);
    if (px > cam.viewW || py > cam.viewH || px + d.w * S < 0 || py + d.h * S < 0) continue;
    g.fillStyle = b.built ? (pal.snow > 0.5 ? '#d8d6d8' : '#6e5134') : 'rgba(110,80,50,0.55)';
    g.fillRect(px + S * 0.04, py + S * 0.04, d.w * S - S * 0.08, d.h * S - S * 0.08);
    if (!b.built || !b.field) {
      drawSiteBar(g, S, b, px, py - S * 0.2, d.w * S);
      continue;
    }
    for (let k = 0; k < b.field.length; k++) {
      const cell = b.field[k]!;
      const cx = px + (k % d.w) * S;
      const cy = py + Math.floor(k / d.w) * S;
      for (let r = 0; r < 3; r++) line(g, cx + S * 0.1, cy + S * (0.22 + r * 0.28), cx + S * 0.9, cy + S * (0.22 + r * 0.28), 'rgba(50,32,18,0.45)', Math.max(1, S * 0.05));
      if (cell.s === 0) continue;
      const ripe = cell.s === 2;
      const gr = ripe ? 1 : Math.max(0.15, cell.g);
      const col = ripe ? '#e3c26a' : GROW_COLOR[Math.round(Math.min(1, gr) * GROW_STEPS)]!;
      for (let r = 0; r < 3; r++) {
        for (let q = 0; q < 4; q++) {
          const sx = cx + S * (0.16 + q * 0.22);
          const sy = cy + S * (0.22 + r * 0.28);
          line(g, sx, sy, sx + S * 0.02, sy - S * 0.26 * gr, col, Math.max(1, S * 0.05));
          if (ripe) ellipse(g, sx + S * 0.02, sy - S * 0.27, S * 0.04, S * 0.06, '#f0d27a');
        }
      }
    }
  }
}

/** Barre d'avancement d'un chantier (orange s'il manque des matériaux). */
export function drawSiteBar(g: G2, S: number, b: Building, x: number, y: number, wpx: number): void {
  const pr = Math.min(1, b.progress / siteWork(b));
  const missing = missingMaterials(b).length > 0;
  const bw = Math.min(wpx, S * 1.8);
  const bx = x + (wpx - bw) / 2;
  rect(g, bx, y, bw, Math.max(3, S * 0.1), 'rgba(20,16,12,0.7)');
  rect(g, bx + 1, y + 1, (bw - 2) * pr, Math.max(1, S * 0.1 - 2), missing ? '#d98a3a' : '#8fd36a');
}
