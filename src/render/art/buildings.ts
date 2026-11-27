import { BUILDINGS, type BuildingType } from '../../data/buildings';
import { ctx2d, ellipse, h01, line, makeCanvas, poly, rect, shade, type G } from './draw';

/** Fenêtre à éclairer la nuit (coordonnées en tuiles depuis le coin du bâtiment). */
export interface Light {
  x: number;
  y: number;
  r: number;
  kind: 'window' | 'fire' | 'forge' | 'beacon';
}

export interface Sprite {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  /** Décalage (px écran à l'échelle du sprite) du coin haut-gauche de l'emprise. */
  ox: number;
  oy: number;
  lights: Light[];
}

type Wall = 'planks' | 'logs' | 'stone' | 'plaster' | 'timber';
type Roof = 'thatch' | 'shingle' | 'slate' | 'moss' | 'tile' | 'canvas';

interface HouseSpec {
  wall: Wall;
  wallColor: string;
  roof: Roof;
  roofColor: string;
  chimney?: boolean;
  windows?: number;
  door?: 'single' | 'double' | 'wide' | 'none';
  /** Proportion de hauteur du mur visible (0..1 de la hauteur de l'emprise). */
  wallH?: number;
  lift?: number;
}

const SHADOW = 'rgba(30, 24, 40, 0.28)';

/** Cabane / maison générique en vue 3/4 : ombre, mur de façade, toit à deux pans. */
function house(g: G, x: number, y: number, W: number, H: number, S: number, sp: HouseSpec, seed: number, lights: Light[]): { wallTop: number } {
  const wallH = Math.min(S * 0.8, H * (sp.wallH ?? 0.42));
  const wallTop = y + H - wallH;
  const lift = S * (sp.lift ?? 0.45);
  // Ombre portée vers le bas-droite.
  poly(g, [x + W * 0.1, y + H, x + W + S * 0.35, y + H, x + W + S * 0.55, y + H - wallH * 0.2, x + W + S * 0.5, y - lift * 0.3, x + W, y], SHADOW);
  // Mur de façade.
  wall(g, x, wallTop, W, wallH, S, sp.wall, sp.wallColor, seed);
  // Soubassement.
  rect(g, x, y + H - S * 0.07, W, S * 0.07, 'rgba(40,30,25,0.35)');
  // Porte et fenêtres.
  const door = sp.door ?? 'single';
  const dw = door === 'wide' ? S * 0.75 : door === 'double' ? S * 0.5 : S * 0.3;
  const dh = Math.min(wallH * 0.82, S * 0.58);
  const dx = x + W / 2 - dw / 2;
  if (door !== 'none') {
    rect(g, dx - S * 0.03, y + H - dh - S * 0.03, dw + S * 0.06, dh + S * 0.03, shade(sp.wallColor, -0.45));
    rect(g, dx, y + H - dh, dw, dh, '#4a2f1d');
    for (let k = 1; k < 3; k++) line(g, dx + (dw * k) / 3, y + H - dh, dx + (dw * k) / 3, y + H, 'rgba(0,0,0,0.25)', Math.max(1, S * 0.02));
    if (door === 'double' || door === 'wide') line(g, dx + dw / 2, y + H - dh, dx + dw / 2, y + H, 'rgba(0,0,0,0.45)', Math.max(1, S * 0.03));
    ellipse(g, dx + dw * 0.78, y + H - dh * 0.45, S * 0.025, S * 0.025, '#d9b36a');
  }
  const nWin = sp.windows ?? 2;
  const winW = S * 0.24;
  const winH = Math.min(wallH * 0.42, S * 0.28);
  const winY = wallTop + wallH * 0.24;
  for (let k = 0; k < nWin; k++) {
    const side = k % 2 === 0 ? -1 : 1;
    const off = (Math.floor(k / 2) + 1) * (W / (nWin + 2)) + dw * 0.35;
    const wx = x + W / 2 + side * off - winW / 2;
    if (wx < x + S * 0.08 || wx + winW > x + W - S * 0.08) continue;
    rect(g, wx - S * 0.03, winY - S * 0.03, winW + S * 0.06, winH + S * 0.06, shade(sp.wallColor, -0.5));
    rect(g, wx, winY, winW, winH, '#2c3446');
    rect(g, wx, winY, winW, winH * 0.35, 'rgba(160,190,220,0.25)');
    line(g, wx + winW / 2, winY, wx + winW / 2, winY + winH, '#5a3a24', Math.max(1, S * 0.025));
    line(g, wx, winY + winH / 2, wx + winW, winY + winH / 2, '#5a3a24', Math.max(1, S * 0.025));
    lights.push({ x: (wx + winW / 2 - x) / S, y: (winY + winH / 2 - y) / S, r: 0.9, kind: 'window' });
  }
  // Toit.
  roof(g, x - S * 0.1, y - lift, W + S * 0.2, wallTop - (y - lift) + S * 0.12, S, sp.roof, sp.roofColor, seed);
  if (sp.chimney) {
    const cx = x + W * 0.72;
    const cy = y - lift + S * 0.05;
    rect(g, cx, cy - S * 0.35, S * 0.22, S * 0.5, '#7b6f69');
    rect(g, cx, cy - S * 0.35, S * 0.07, S * 0.5, '#958a83');
    rect(g, cx - S * 0.03, cy - S * 0.4, S * 0.28, S * 0.08, '#5d544f');
  }
  return { wallTop };
}

function wall(g: G, x: number, y: number, W: number, H: number, S: number, kind: Wall, color: string, seed: number): void {
  const grd = g.createLinearGradient(x, y, x + W, y);
  grd.addColorStop(0, shade(color, 0.1));
  grd.addColorStop(1, shade(color, -0.18));
  g.fillStyle = grd;
  g.fillRect(x, y, W, H);
  const lw = Math.max(1, S * 0.025);
  if (kind === 'planks' || kind === 'logs') {
    const step = kind === 'logs' ? S * 0.16 : S * 0.12;
    for (let yy = y + step; yy < y + H; yy += step) line(g, x, yy, x + W, yy, 'rgba(40,24,12,0.35)', lw);
    if (kind === 'logs') {
      for (let yy = y + step / 2; yy < y + H; yy += step) {
        ellipse(g, x + S * 0.04, yy, S * 0.07, step * 0.45, shade(color, 0.25));
        ellipse(g, x + W - S * 0.04, yy, S * 0.07, step * 0.45, shade(color, 0.05));
      }
    }
  } else if (kind === 'stone') {
    const bh = S * 0.14;
    let row = 0;
    for (let yy = y; yy < y + H; yy += bh, row++) {
      let xx = x - (row % 2) * S * 0.12;
      while (xx < x + W) {
        const bw = S * (0.2 + h01(seed, row, xx | 0) * 0.14);
        const v = (h01(seed + 3, row, xx | 0) - 0.5) * 0.2;
        g.fillStyle = shade(color, v);
        g.fillRect(Math.max(x, xx) + lw / 2, yy + lw / 2, Math.min(bw, x + W - xx) - lw, Math.min(bh, y + H - yy) - lw);
        xx += bw;
      }
    }
  } else if (kind === 'timber') {
    g.fillStyle = shade(color, 0.05);
    g.fillRect(x, y, W, H);
    const beam = '#5b3b24';
    const bw = Math.max(1.5, S * 0.06);
    rect(g, x, y, W, bw, beam);
    rect(g, x, y + H - bw, W, bw, beam);
    for (let xx = x; xx <= x + W; xx += S * 0.55) rect(g, Math.min(xx, x + W - bw), y, bw, H, beam);
    for (let xx = x; xx + S * 0.55 <= x + W; xx += S * 0.55) line(g, xx, y + H, xx + S * 0.55, y, beam, bw * 0.8);
  } else {
    for (let k = 0; k < 6; k++) ellipse(g, x + h01(seed, k) * W, y + h01(seed, k, 1) * H, S * 0.1, S * 0.05, 'rgba(0,0,0,0.06)');
  }
}

function roof(g: G, x: number, y: number, W: number, H: number, S: number, kind: Roof, color: string, seed: number): void {
  const ridge = y + H * 0.38;
  const inset = S * 0.12;
  // Pan arrière (plus clair, reçoit la lumière) et pan avant.
  poly(g, [x + inset, y, x + W - inset, y, x + W, ridge, x, ridge], shade(color, 0.18));
  poly(g, [x, ridge, x + W, ridge, x + W, y + H, x, y + H], color);
  const grd = g.createLinearGradient(x, ridge, x, y + H);
  grd.addColorStop(0, 'rgba(255,255,255,0.08)');
  grd.addColorStop(1, 'rgba(0,0,0,0.22)');
  g.fillStyle = grd;
  g.fillRect(x, ridge, W, y + H - ridge);
  const lw = Math.max(1, S * 0.025);
  if (kind === 'thatch' || kind === 'moss') {
    for (let yy = ridge + S * 0.1; yy < y + H; yy += S * 0.11) {
      g.beginPath();
      for (let xx = x; xx <= x + W; xx += S * 0.12) {
        const dy = Math.sin(xx * 0.7 + yy) * S * 0.025;
        if (xx === x) g.moveTo(xx, yy + dy);
        else g.lineTo(xx, yy + dy);
      }
      g.strokeStyle = 'rgba(70,45,10,0.32)';
      g.lineWidth = lw;
      g.stroke();
    }
    for (let k = 0; k < W / (S * 0.06); k++) {
      const xx = x + k * S * 0.06;
      line(g, xx, y + H, xx + S * 0.02, y + H - S * (0.06 + h01(seed, k) * 0.06), shade(color, -0.3), lw);
    }
    if (kind === 'moss') for (let k = 0; k < 9; k++) ellipse(g, x + h01(seed, k) * W, ridge + h01(seed, k, 2) * (y + H - ridge), S * 0.12, S * 0.06, 'rgba(70,120,50,0.45)');
  } else {
    const rowH = kind === 'slate' ? S * 0.1 : S * 0.13;
    let row = 0;
    for (let yy = ridge; yy < y + H; yy += rowH, row++) {
      line(g, x, yy, x + W, yy, 'rgba(0,0,0,0.25)', lw);
      const tw = kind === 'tile' ? S * 0.16 : S * 0.2;
      for (let xx = x + (row % 2) * tw * 0.5; xx < x + W; xx += tw) line(g, xx, yy, xx, Math.min(y + H, yy + rowH), 'rgba(0,0,0,0.18)', lw);
    }
    for (let yy = y + S * 0.08; yy < ridge; yy += rowH) line(g, x + inset, yy, x + W - inset, yy, 'rgba(0,0,0,0.12)', lw);
  }
  if (SNOW) {
    poly(g, [x + inset, y, x + W - inset, y, x + W, ridge, x, ridge], 'rgba(240,244,252,0.92)');
    g.fillStyle = 'rgba(240,244,252,0.75)';
    g.fillRect(x, ridge, W, (y + H - ridge) * 0.55);
    for (let k = 0; k < W / (S * 0.18); k++) ellipse(g, x + k * S * 0.18 + S * 0.09, ridge + (y + H - ridge) * 0.55, S * 0.1, S * 0.05 + h01(seed, k) * S * 0.05, 'rgba(240,244,252,0.75)');
  }
  // Faîtage.
  line(g, x, ridge, x + W, ridge, shade(color, -0.4), Math.max(1.5, S * 0.05));
  line(g, x, y + H, x + W, y + H, shade(color, -0.5), Math.max(1, S * 0.04));
}

/* ------------------------------------------------------------------ */
/* Accessoires                                                          */
/* ------------------------------------------------------------------ */

function logPile(g: G, x: number, y: number, S: number, n = 3): void {
  for (let r = 0; r < n; r++) {
    for (let k = 0; k < n - r; k++) {
      const cx = x + k * S * 0.16 + r * S * 0.08;
      const cy = y - r * S * 0.13;
      ellipse(g, cx, cy, S * 0.09, S * 0.075, '#8a5a32');
      ellipse(g, cx, cy, S * 0.06, S * 0.05, '#d6a86c');
      ellipse(g, cx, cy, S * 0.02, S * 0.017, '#a87a44');
    }
  }
}

function stonePile(g: G, x: number, y: number, S: number): void {
  const cols = ['#9b9894', '#b7b2aa', '#85817d', '#a6a19a'];
  for (let k = 0; k < 6; k++) {
    const cx = x + (k % 3) * S * 0.15 + (k > 2 ? S * 0.07 : 0);
    const cy = y - (k > 2 ? S * 0.11 : 0);
    poly(g, [cx - S * 0.08, cy, cx - S * 0.05, cy - S * 0.09, cx + S * 0.06, cy - S * 0.08, cx + S * 0.08, cy], cols[k % 4]!, 'rgba(0,0,0,0.25)', 1);
  }
}

function barrel(g: G, x: number, y: number, S: number): void {
  ellipse(g, x + S * 0.04, y + S * 0.02, S * 0.13, S * 0.05, SHADOW);
  rect(g, x - S * 0.1, y - S * 0.24, S * 0.2, S * 0.24, '#8b5a33');
  line(g, x - S * 0.1, y - S * 0.17, x + S * 0.1, y - S * 0.17, '#4b4b4b', Math.max(1, S * 0.03));
  line(g, x - S * 0.1, y - S * 0.06, x + S * 0.1, y - S * 0.06, '#4b4b4b', Math.max(1, S * 0.03));
  ellipse(g, x, y - S * 0.24, S * 0.1, S * 0.04, '#a8774a');
}

function crate(g: G, x: number, y: number, S: number): void {
  rect(g, x, y - S * 0.22, S * 0.24, S * 0.22, '#b07f4b');
  rect(g, x, y - S * 0.22, S * 0.24, S * 0.05, '#c99962');
  line(g, x, y - S * 0.22, x + S * 0.24, y, 'rgba(60,35,15,0.5)', Math.max(1, S * 0.025));
}

function basket(g: G, x: number, y: number, S: number, fruit: string): void {
  ellipse(g, x, y, S * 0.13, S * 0.07, '#a2763f');
  for (let k = 0; k < 5; k++) ellipse(g, x - S * 0.07 + k * S * 0.035, y - S * 0.04 - (k % 2) * S * 0.02, S * 0.035, S * 0.035, fruit);
}

function sapling(g: G, x: number, y: number, S: number): void {
  ellipse(g, x, y, S * 0.08, S * 0.04, '#6b4a2b');
  line(g, x, y, x, y - S * 0.15, '#5b3b22', Math.max(1, S * 0.03));
  ellipse(g, x, y - S * 0.2, S * 0.09, S * 0.08, '#5f9a4c');
}

/* ------------------------------------------------------------------ */
/* Bâtiments                                                            */
/* ------------------------------------------------------------------ */

const PAD = 0.6;
const TOP = 1.6;

let SNOW = false;

export function buildingSprite(type: BuildingType, S: number, seed: number, stage = 3, snowy = false): Sprite {
  SNOW = snowy;
  const d = BUILDINGS[type];
  const W = d.w * S;
  const H = d.h * S;
  const top = (type === 'lighthouse' ? 4.6 : type === 'watchtower' ? 2.6 : TOP) * S;
  const canvas = makeCanvas(W + PAD * 2 * S, H + top + PAD * S);
  const g = ctx2d(canvas);
  const x = PAD * S;
  const y = top;
  const lights: Light[] = [];
  paint(g, type, x, y, W, H, S, seed, lights, stage);
  return { canvas, ox: x, oy: y, lights };
}

function paint(g: G, type: BuildingType, x: number, y: number, W: number, H: number, S: number, seed: number, L: Light[], stage: number): void {
  switch (type) {
    case 'hut':
      house(g, x + S * 0.12, y + S * 0.2, W - S * 0.24, H - S * 0.2, S, { wall: 'logs', wallColor: '#9a6a3f', roof: 'thatch', roofColor: '#c9a45a', windows: 2 }, seed, L);
      barrel(g, x + W - S * 0.15, y + H + S * 0.02, S);
      break;
    case 'stonehouse':
      house(g, x + S * 0.08, y + S * 0.15, W - S * 0.16, H - S * 0.15, S, { wall: 'stone', wallColor: '#a59d92', roof: 'slate', roofColor: '#4f5e73', chimney: true, windows: 2 }, seed, L);
      ellipse(g, x + S * 0.2, y + H, S * 0.14, S * 0.07, '#6a8f4e');
      ellipse(g, x + S * 0.28, y + H - S * 0.04, S * 0.06, S * 0.05, '#d8738a');
      break;
    case 'storehouse':
      house(g, x + S * 0.05, y + S * 0.15, W - S * 0.1, H - S * 0.15, S, { wall: 'planks', wallColor: '#8e4f34', roof: 'shingle', roofColor: '#6b4a35', door: 'wide', windows: 0 }, seed, L);
      crate(g, x + S * 0.12, y + H + S * 0.05, S);
      crate(g, x + S * 0.3, y + H + S * 0.08, S);
      barrel(g, x + W - S * 0.2, y + H + S * 0.06, S);
      break;
    case 'granary':
      for (let k = 0; k < 4; k++) rect(g, x + S * (0.25 + k * 0.45), y + H - S * 0.22, S * 0.08, S * 0.22, '#5b3b24');
      house(g, x + S * 0.12, y + S * 0.12, W - S * 0.24, H - S * 0.34, S, { wall: 'planks', wallColor: '#b88a55', roof: 'thatch', roofColor: '#d4b060', windows: 0, door: 'single' }, seed, L);
      basket(g, x + W - S * 0.1, y + H + S * 0.04, S, '#e3c26a');
      break;
    case 'woodcutter':
      house(g, x + S * 0.1, y + S * 0.2, W * 0.62, H - S * 0.2, S, { wall: 'logs', wallColor: '#8c5d36', roof: 'shingle', roofColor: '#7a5233', windows: 1 }, seed, L);
      logPile(g, x + W * 0.7, y + H - S * 0.05, S, 3);
      ellipse(g, x + W * 0.82, y + H * 0.42, S * 0.14, S * 0.08, '#9b6b3d');
      line(g, x + W * 0.82, y + H * 0.4, x + W * 0.92, y + H * 0.22, '#5a3a20', Math.max(1, S * 0.04));
      poly(g, [x + W * 0.9, y + H * 0.2, x + W * 0.97, y + H * 0.18, x + W * 0.95, y + H * 0.27], '#cfd4da');
      break;
    case 'forester':
      house(g, x + S * 0.1, y + S * 0.25, W * 0.66, H - S * 0.25, S, { wall: 'planks', wallColor: '#7f6a45', roof: 'moss', roofColor: '#6f7f45', windows: 1 }, seed, L);
      for (let k = 0; k < 3; k++) sapling(g, x + W * 0.78 + (k % 2) * S * 0.25, y + S * 0.6 + k * S * 0.45, S);
      break;
    case 'gatherer':
      house(g, x + S * 0.15, y + S * 0.25, W - S * 0.5, H - S * 0.25, S, { wall: 'logs', wallColor: '#93683f', roof: 'thatch', roofColor: '#b98e4a', windows: 1 }, seed, L);
      basket(g, x + W - S * 0.2, y + H - S * 0.4, S, '#b23a5b');
      basket(g, x + W - S * 0.25, y + H - S * 0.02, S, '#6aa35b');
      break;
    case 'hunter':
      house(g, x + S * 0.1, y + S * 0.25, W * 0.65, H - S * 0.25, S, { wall: 'logs', wallColor: '#7b5233', roof: 'shingle', roofColor: '#5e4a36', windows: 1 }, seed, L);
      // Séchoir à peaux.
      line(g, x + W * 0.74, y + H * 0.25, x + W * 0.74, y + H, '#5a3a20', Math.max(1, S * 0.05));
      line(g, x + W * 0.98, y + H * 0.25, x + W * 0.98, y + H, '#5a3a20', Math.max(1, S * 0.05));
      line(g, x + W * 0.72, y + H * 0.28, x + W, y + H * 0.28, '#5a3a20', Math.max(1, S * 0.04));
      poly(g, [x + W * 0.78, y + H * 0.3, x + W * 0.94, y + H * 0.3, x + W * 0.96, y + H * 0.7, x + W * 0.86, y + H * 0.78, x + W * 0.76, y + H * 0.68], '#a8784e');
      break;
    case 'fishery':
      rect(g, x, y + H * 0.5, W, H * 0.5, '#8b6a44');
      for (let yy = y + H * 0.5; yy < y + H; yy += S * 0.14) line(g, x, yy, x + W, yy, 'rgba(50,30,15,0.45)', Math.max(1, S * 0.02));
      for (let k = 0; k < 4; k++) rect(g, x + k * (W / 3) - S * 0.03, y + H - S * 0.05, S * 0.07, S * 0.18, '#4e3420');
      house(g, x + S * 0.2, y + S * 0.1, W * 0.55, H * 0.55, S, { wall: 'planks', wallColor: '#6f8f9b', roof: 'shingle', roofColor: '#4f6d7a', windows: 1, wallH: 0.5 }, seed, L);
      // Filet suspendu.
      g.strokeStyle = 'rgba(230,220,190,0.8)';
      g.lineWidth = Math.max(1, S * 0.02);
      for (let k = 0; k < 5; k++) line(g, x + W * 0.72 + k * S * 0.08, y + H * 0.15, x + W * 0.7 + k * S * 0.09, y + H * 0.48, 'rgba(230,220,190,0.7)');
      line(g, x + W * 0.68, y + H * 0.15, x + W * 0.98, y + H * 0.15, '#5a3a20', Math.max(1, S * 0.04));
      break;
    case 'quarry':
      stonePile(g, x + S * 0.15, y + H - S * 0.1, S);
      stonePile(g, x + W * 0.55, y + H * 0.55, S);
      // Grue de levage.
      line(g, x + W * 0.25, y + H * 0.7, x + W * 0.25, y - S * 0.6, '#6b4a2b', Math.max(1.5, S * 0.06));
      line(g, x + W * 0.25, y - S * 0.6, x + W * 0.85, y - S * 0.2, '#6b4a2b', Math.max(1.5, S * 0.05));
      line(g, x + W * 0.8, y - S * 0.22, x + W * 0.8, y + H * 0.25, '#2b2b2b', Math.max(1, S * 0.02));
      rect(g, x + W * 0.72, y + H * 0.25, S * 0.3, S * 0.22, '#a9a49c');
      break;
    case 'mine':
      poly(g, [x, y + H, x + S * 0.1, y + S * 0.1, x + W - S * 0.1, y - S * 0.1, x + W, y + H], '#6f6a66');
      poly(g, [x + W * 0.28, y + H, x + W * 0.3, y + H * 0.35, x + W * 0.7, y + H * 0.35, x + W * 0.72, y + H], '#1c1a1e');
      rect(g, x + W * 0.25, y + H * 0.3, W * 0.5, S * 0.12, '#6b4a2b');
      rect(g, x + W * 0.25, y + H * 0.3, S * 0.1, H * 0.7, '#6b4a2b');
      rect(g, x + W * 0.75 - S * 0.1, y + H * 0.3, S * 0.1, H * 0.7, '#6b4a2b');
      line(g, x + W * 0.4, y + H, x + W * 0.42, y + H * 0.55, '#555', Math.max(1, S * 0.03));
      line(g, x + W * 0.6, y + H, x + W * 0.58, y + H * 0.55, '#555', Math.max(1, S * 0.03));
      rect(g, x + W * 0.38, y + H * 0.72, S * 0.4, S * 0.18, '#5b4a3a');
      ellipse(g, x + W * 0.48, y + H * 0.72, S * 0.12, S * 0.05, '#7a6a8a');
      break;
    case 'chopper':
      // Appentis ouvert.
      poly(g, [x + W * 0.05, y + H, x + W + S * 0.1, y + H + S * 0.05, x + W + S * 0.2, y + S * 0.2, x + W * 0.2, y], SHADOW);
      for (const px of [0.08, 0.92]) rect(g, x + W * px - S * 0.04, y + H * 0.15, S * 0.08, H * 0.85, '#5b3b24');
      logPile(g, x + S * 0.25, y + H - S * 0.1, S, 4);
      roof(g, x - S * 0.05, y - S * 0.15, W + S * 0.1, H * 0.5, S, 'shingle', '#7a5233', seed);
      ellipse(g, x + W * 0.8, y + H + S * 0.05, S * 0.14, S * 0.08, '#9b6b3d');
      break;
    case 'bakery': {
      house(g, x + S * 0.1, y + S * 0.15, W - S * 0.2, H - S * 0.15, S, { wall: 'plaster', wallColor: '#e3d2b2', roof: 'tile', roofColor: '#b0573a', chimney: true, windows: 1 }, seed, L);
      ellipse(g, x + W * 0.85, y + H * 0.85, S * 0.28, S * 0.22, '#a1866b');
      ellipse(g, x + W * 0.85, y + H * 0.92, S * 0.12, S * 0.09, '#2a1a12');
      L.push({ x: (W * 0.85) / S, y: (H * 0.92) / S, r: 1.1, kind: 'forge' });
      break;
    }
    case 'smokehouse':
      house(g, x + S * 0.1, y + S * 0.15, W - S * 0.2, H - S * 0.15, S, { wall: 'planks', wallColor: '#5b4434', roof: 'shingle', roofColor: '#3f3330', chimney: true, windows: 0 }, seed, L);
      for (let k = 0; k < 3; k++) {
        const fx = x + S * 0.25 + k * S * 0.18;
        line(g, fx, y + H * 0.45, fx, y + H * 0.55, '#ccc', 1);
        poly(g, [fx - S * 0.05, y + H * 0.55, fx + S * 0.05, y + H * 0.55, fx, y + H * 0.8], '#8a5a3c');
      }
      break;
    case 'forge': {
      house(g, x + S * 0.1, y + S * 0.15, W * 0.7, H - S * 0.15, S, { wall: 'stone', wallColor: '#7f7871', roof: 'slate', roofColor: '#3b3f48', chimney: true, windows: 0, door: 'wide' }, seed, L);
      const ax = x + W * 0.86;
      const ay = y + H * 0.85;
      rect(g, ax - S * 0.06, ay - S * 0.16, S * 0.12, S * 0.16, '#4a3a2f');
      poly(g, [ax - S * 0.16, ay - S * 0.24, ax + S * 0.16, ay - S * 0.24, ax + S * 0.1, ay - S * 0.16, ax - S * 0.12, ay - S * 0.16], '#3a3d44');
      L.push({ x: (W * 0.45) / S, y: (H * 0.85) / S, r: 1.3, kind: 'forge' });
      break;
    }
    case 'tailor':
      house(g, x + S * 0.1, y + S * 0.2, W - S * 0.3, H - S * 0.2, S, { wall: 'timber', wallColor: '#e9dcc0', roof: 'thatch', roofColor: '#b89a5a', windows: 2 }, seed, L);
      line(g, x + W * 0.6, y + H + S * 0.02, x + W + S * 0.1, y + H - S * 0.25, '#5a3a20', Math.max(1, S * 0.02));
      for (const [k, c] of [[0, '#5f6fa8'], [1, '#b0573a'], [2, '#d9a85b']] as const) rect(g, x + W * 0.66 + k * S * 0.18, y + H - S * 0.05 - k * S * 0.11, S * 0.12, S * 0.2, c);
      break;
    case 'school':
      house(g, x + S * 0.05, y + S * 0.1, W - S * 0.1, H - S * 0.1, S, { wall: 'timber', wallColor: '#efe2c4', roof: 'slate', roofColor: '#3f5f8c', windows: 4, door: 'double' }, seed, L);
      // Clocheton.
      rect(g, x + W / 2 - S * 0.16, y - S * 0.95, S * 0.32, S * 0.4, '#efe2c4');
      poly(g, [x + W / 2 - S * 0.24, y - S * 0.95, x + W / 2 + S * 0.24, y - S * 0.95, x + W / 2, y - S * 1.45], '#3f5f8c');
      ellipse(g, x + W / 2, y - S * 0.75, S * 0.07, S * 0.08, '#c8a04a');
      break;
    case 'infirmary':
      house(g, x + S * 0.1, y + S * 0.15, W - S * 0.2, H - S * 0.15, S, { wall: 'plaster', wallColor: '#f1ece0', roof: 'tile', roofColor: '#6e8a5a', windows: 2 }, seed, L);
      // Enseigne : feuille de sauge.
      ellipse(g, x + W / 2, y + H - S * 0.85, S * 0.13, S * 0.13, '#f7f3e8');
      poly(g, [x + W / 2, y + H - S * 0.96, x + W / 2 + S * 0.08, y + H - S * 0.85, x + W / 2, y + H - S * 0.74, x + W / 2 - S * 0.08, y + H - S * 0.85], '#5d9a4a');
      break;
    case 'well':
      ellipse(g, x + W / 2 + S * 0.1, y + H * 0.8, S * 0.42, S * 0.18, SHADOW);
      ellipse(g, x + W / 2, y + H * 0.7, S * 0.38, S * 0.22, '#8f8a84');
      ellipse(g, x + W / 2, y + H * 0.62, S * 0.3, S * 0.15, '#1f3a52');
      line(g, x + W * 0.15, y + H * 0.7, x + W * 0.15, y - S * 0.15, '#5b3b24', Math.max(1, S * 0.06));
      line(g, x + W * 0.85, y + H * 0.7, x + W * 0.85, y - S * 0.15, '#5b3b24', Math.max(1, S * 0.06));
      poly(g, [x - S * 0.05, y - S * 0.05, x + W / 2, y - S * 0.45, x + W + S * 0.05, y - S * 0.05], '#7a5233');
      break;
    case 'tavern':
      house(g, x + S * 0.05, y + S * 0.15, W - S * 0.1, H - S * 0.15, S, { wall: 'timber', wallColor: '#e8d0a0', roof: 'thatch', roofColor: '#b98e4a', chimney: true, windows: 4, door: 'double' }, seed, L);
      line(g, x + W - S * 0.1, y + H - S * 0.75, x + W + S * 0.25, y + H - S * 0.75, '#3b2a1a', Math.max(1, S * 0.04));
      rect(g, x + W + S * 0.05, y + H - S * 0.72, S * 0.24, S * 0.22, '#7a4a2a');
      rect(g, x + W + S * 0.1, y + H - S * 0.67, S * 0.12, S * 0.12, '#e0b050');
      barrel(g, x + S * 0.12, y + H + S * 0.06, S);
      break;
    case 'shrine': {
      ellipse(g, x + W / 2 + S * 0.15, y + H * 0.75, W * 0.45, H * 0.3, SHADOW);
      ellipse(g, x + W / 2, y + H * 0.65, W * 0.44, H * 0.3, '#9da08f');
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        const sx = x + W / 2 + Math.cos(a) * W * 0.35;
        const sy = y + H * 0.6 + Math.sin(a) * H * 0.22;
        rect(g, sx - S * 0.08, sy - S * 0.55, S * 0.16, S * 0.55, '#b3ad9f');
        rect(g, sx - S * 0.08, sy - S * 0.55, S * 0.05, S * 0.55, '#cbc5b6');
      }
      rect(g, x + W / 2 - S * 0.15, y + H * 0.6 - S * 1.1, S * 0.3, S * 1.1, '#c9c2b0');
      poly(g, [x + W / 2 - S * 0.15, y + H * 0.6 - S * 1.1, x + W / 2, y + H * 0.6 - S * 1.3, x + W / 2 + S * 0.15, y + H * 0.6 - S * 1.1], '#d8d2c0');
      ellipse(g, x + W / 2, y + H * 0.6 - S * 0.7, S * 0.07, S * 0.07, '#f0a040');
      L.push({ x: 1, y: H / S * 0.6 - 0.5, r: 1.2, kind: 'fire' });
      break;
    }
    case 'watchtower': {
      ellipse(g, x + W / 2 + S * 0.4, y + H * 0.8, S * 0.6, S * 0.2, SHADOW);
      for (const px of [0.1, 0.9]) line(g, x + W * px, y + H, x + W * (px < 0.5 ? 0.25 : 0.75), y - S * 1.6, '#6b4a2b', Math.max(1.5, S * 0.07));
      line(g, x + W * 0.1, y + H * 0.2, x + W * 0.9, y - S * 0.6, '#5b3b24', Math.max(1, S * 0.04));
      line(g, x + W * 0.9, y + H * 0.2, x + W * 0.1, y - S * 0.6, '#5b3b24', Math.max(1, S * 0.04));
      rect(g, x - S * 0.15, y - S * 1.75, W + S * 0.3, S * 0.3, '#8b6a44');
      poly(g, [x - S * 0.25, y - S * 1.95, x + W / 2, y - S * 2.45, x + W + S * 0.25, y - S * 1.95], '#7a3f2a');
      L.push({ x: 0.5, y: -1.7, r: 1.4, kind: 'fire' });
      break;
    }
    case 'tradepost':
      house(g, x + S * 0.05, y + S * 0.15, W - S * 0.1, H - S * 0.15, S, { wall: 'planks', wallColor: '#a5703f', roof: 'tile', roofColor: '#9a4a2e', windows: 2, door: 'double' }, seed, L);
      // Auvent rayé.
      for (let k = 0; k < 6; k++) poly(g, [x + k * (W / 6), y + H - S * 0.62, x + (k + 1) * (W / 6), y + H - S * 0.62, x + (k + 1) * (W / 6), y + H - S * 0.42, x + k * (W / 6), y + H - S * 0.42], k % 2 ? '#f3e6c8' : '#2f6f7a');
      crate(g, x - S * 0.05, y + H + S * 0.12, S);
      barrel(g, x + W + S * 0.05, y + H + S * 0.1, S);
      break;
    case 'lighthouse':
      lighthouse(g, x, y, W, H, S, stage, L);
      break;
    case 'field':
    case 'camp':
      break;
  }
}

function lighthouse(g: G, x: number, y: number, W: number, H: number, S: number, stage: number, L: Light[]): void {
  ellipse(g, x + W / 2 + S * 0.6, y + H * 0.85, W * 0.6, H * 0.25, SHADOW);
  // Socle octogonal.
  poly(g, [x + S * 0.2, y + H, x, y + H * 0.6, x + S * 0.2, y + H * 0.25, x + W - S * 0.2, y + H * 0.25, x + W, y + H * 0.6, x + W - S * 0.2, y + H], '#b5ad9c', '#7d7566', Math.max(1, S * 0.04));
  rect(g, x + W / 2 - S * 0.3, y + H - S * 0.6, S * 0.6, S * 0.6, '#4a2f1d');
  if (stage <= 0) {
    for (let k = 0; k < 4; k++) line(g, x + S * (0.4 + k * 0.7), y + H * 0.3, x + S * (0.4 + k * 0.7), y - S * 1.2, '#7a5a3a', Math.max(1, S * 0.05));
    return;
  }
  const levels = Math.min(3, stage);
  const towerW = W * 0.5;
  let top = y + H * 0.35;
  for (let k = 0; k < levels; k++) {
    const h = S * 1.15;
    const w = towerW * (1 - k * 0.12);
    const tx = x + W / 2 - w / 2;
    const grd = g.createLinearGradient(tx, 0, tx + w, 0);
    grd.addColorStop(0, '#efe7d6');
    grd.addColorStop(0.6, '#d6ccb7');
    grd.addColorStop(1, '#a79c86');
    g.fillStyle = grd;
    g.fillRect(tx, top - h, w, h);
    // Assises de pierre, décalées d'un rang à l'autre.
    for (let r = 1; r < 6; r++) {
      const yy = top - (h * r) / 6;
      line(g, tx, yy, tx + w, yy, 'rgba(110,98,80,0.35)', 1);
      for (let j = 0; j < 4; j++) {
        const xx = tx + (w * (j + (r % 2 ? 0.5 : 0.25))) / 4;
        line(g, xx, yy, xx, yy + h / 6, 'rgba(110,98,80,0.25)', 1);
      }
    }
    rect(g, tx, top - h * 0.55, w, h * 0.18, '#a3463a');
    rect(g, tx, top - h * 0.55, w * 0.25, h * 0.18, 'rgba(255,255,255,0.12)');
    // Petite fenêtre en meurtrière à chaque étage.
    rect(g, x + W / 2 - S * 0.07, top - h * 0.32, S * 0.14, S * 0.26, '#3a3f52');
    line(g, tx - S * 0.05, top, tx + w + S * 0.05, top, '#8d8270', Math.max(1, S * 0.06));
    top -= h;
  }
  if (stage >= 3) {
    const cx = x + W / 2;
    // Galerie à balustrade.
    rect(g, cx - S * 0.55, top - S * 0.1, S * 1.1, S * 0.12, '#6f6558');
    for (let k = 0; k <= 6; k++) line(g, cx - S * 0.5 + (k * S) / 6, top - S * 0.1, cx - S * 0.5 + (k * S) / 6, top - S * 0.32, '#4d463d', Math.max(1, S * 0.03));
    line(g, cx - S * 0.55, top - S * 0.32, cx + S * 0.55, top - S * 0.32, '#4d463d', Math.max(1, S * 0.04));
    // Lanterne vitrée et dôme de cuivre.
    rect(g, cx - S * 0.32, top - S * 0.72, S * 0.64, S * 0.62, '#2c3446');
    const glow = g.createRadialGradient(cx, top - S * 0.42, 0, cx, top - S * 0.42, S * 0.34);
    glow.addColorStop(0, '#fff4c2');
    glow.addColorStop(0.5, '#ffd27a');
    glow.addColorStop(1, 'rgba(255,170,60,0.2)');
    g.fillStyle = glow;
    g.fillRect(cx - S * 0.28, top - S * 0.68, S * 0.56, S * 0.54);
    for (const k of [-0.1, 0.1]) line(g, cx + k * S, top - S * 0.7, cx + k * S, top - S * 0.12, 'rgba(44,52,70,0.8)', Math.max(1, S * 0.03));
    poly(g, [cx - S * 0.42, top - S * 0.72, cx, top - S * 1.2, cx + S * 0.42, top - S * 0.72], '#4f8a7a');
    poly(g, [cx - S * 0.42, top - S * 0.72, cx, top - S * 1.2, cx - S * 0.1, top - S * 0.72], '#6fa894');
    line(g, cx, top - S * 1.2, cx, top - S * 1.42, '#3b3b3b', Math.max(1, S * 0.04));
    L.push({ x: 1.5, y: (top - S * 0.42 - y) / S, r: 3.5, kind: 'beacon' });
  } else {
    for (let k = 0; k < 2; k++) line(g, x + W / 2 + (k ? 0.4 : -0.4) * S, top + S * 0.3, x + W / 2 + (k ? 0.4 : -0.4) * S, top - S * 0.9, '#7a5a3a', Math.max(1, S * 0.05));
  }
}

/** Chantier : fondations, échafaudage et matériaux selon l'avancement. */
export function siteSprite(type: BuildingType, S: number, progress: number, delivered: number): Sprite {
  const d = BUILDINGS[type];
  const W = d.w * S;
  const H = d.h * S;
  const top = TOP * S;
  const canvas = makeCanvas(W + PAD * 2 * S, H + top + PAD * S);
  const g = ctx2d(canvas);
  const x = PAD * S;
  const y = top;
  if (type === 'field') {
    rect(g, x, y, W, H, 'rgba(110,80,50,0.5)');
    return { canvas, ox: x, oy: y, lights: [] };
  }
  rect(g, x + S * 0.05, y + S * 0.05, W - S * 0.1, H - S * 0.1, 'rgba(120,95,70,0.55)');
  g.setLineDash([S * 0.12, S * 0.08]);
  g.strokeStyle = 'rgba(250,235,200,0.85)';
  g.lineWidth = Math.max(1, S * 0.04);
  g.strokeRect(x + S * 0.05, y + S * 0.05, W - S * 0.1, H - S * 0.1);
  g.setLineDash([]);
  if (progress > 0.02) {
    // Murs qui montent avec l'avancement.
    const hh = (H * 0.45 + S * 0.6) * Math.min(1, progress);
    const grd = g.createLinearGradient(x, 0, x + W, 0);
    grd.addColorStop(0, '#c09a6a');
    grd.addColorStop(1, '#8e6a44');
    g.fillStyle = grd;
    g.fillRect(x + S * 0.15, y + H - hh, W - S * 0.3, hh);
    for (let yy = y + H - S * 0.14; yy > y + H - hh; yy -= S * 0.14) line(g, x + S * 0.15, yy, x + W - S * 0.15, yy, 'rgba(60,35,15,0.35)', 1);
  }
  // Échafaudage.
  const sc = '#6b4a2b';
  const lw = Math.max(1, S * 0.04);
  for (const px of [0.1, 0.5, 0.9]) line(g, x + W * px, y + H, x + W * px, y - S * 0.5, sc, lw);
  for (const py of [0.2, 0.6]) line(g, x + W * 0.08, y + H * py - S * 0.2, x + W * 0.92, y + H * py - S * 0.2, sc, lw);
  line(g, x + W * 0.1, y + H, x + W * 0.5, y - S * 0.3, sc, lw * 0.7);
  if (delivered > 0) logPile(g, x - S * 0.15, y + H + S * 0.1, S, delivered > 0.5 ? 3 : 2);
  if (delivered > 0.3) stonePile(g, x + W - S * 0.35, y + H + S * 0.15, S);
  return { canvas, ox: x, oy: y, lights: [] };
}
