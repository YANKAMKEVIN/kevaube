import { ellipse, h01, line, poly, rect, shade, type G } from './draw';
import type { Light } from './buildings';

/* Pièces détachées des bâtiments : maison générique, murs, toits, accessoires. */

let SNOW = false;
/** Les toits se couvrent de neige pour les sprites peints pendant l'hiver. */
export function setSnow(on: boolean): void {
  SNOW = on;
}

export type Wall = 'planks' | 'logs' | 'stone' | 'plaster' | 'timber';
export type Roof = 'thatch' | 'shingle' | 'slate' | 'moss' | 'tile' | 'canvas';

export interface HouseSpec {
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

export const SHADOW = 'rgba(30, 24, 40, 0.28)';

/** Cabane / maison générique en vue 3/4 : ombre, mur de façade, toit à deux pans. */
export function house(g: G, x: number, y: number, W: number, H: number, S: number, sp: HouseSpec, seed: number, lights: Light[]): { wallTop: number } {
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

export function wall(g: G, x: number, y: number, W: number, H: number, S: number, kind: Wall, color: string, seed: number): void {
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

export function roof(g: G, x: number, y: number, W: number, H: number, S: number, kind: Roof, color: string, seed: number): void {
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

export function logPile(g: G, x: number, y: number, S: number, n = 3): void {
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

export function stonePile(g: G, x: number, y: number, S: number): void {
  const cols = ['#9b9894', '#b7b2aa', '#85817d', '#a6a19a'];
  for (let k = 0; k < 6; k++) {
    const cx = x + (k % 3) * S * 0.15 + (k > 2 ? S * 0.07 : 0);
    const cy = y - (k > 2 ? S * 0.11 : 0);
    poly(g, [cx - S * 0.08, cy, cx - S * 0.05, cy - S * 0.09, cx + S * 0.06, cy - S * 0.08, cx + S * 0.08, cy], cols[k % 4]!, 'rgba(0,0,0,0.25)', 1);
  }
}

export function barrel(g: G, x: number, y: number, S: number): void {
  ellipse(g, x + S * 0.04, y + S * 0.02, S * 0.13, S * 0.05, SHADOW);
  rect(g, x - S * 0.1, y - S * 0.24, S * 0.2, S * 0.24, '#8b5a33');
  line(g, x - S * 0.1, y - S * 0.17, x + S * 0.1, y - S * 0.17, '#4b4b4b', Math.max(1, S * 0.03));
  line(g, x - S * 0.1, y - S * 0.06, x + S * 0.1, y - S * 0.06, '#4b4b4b', Math.max(1, S * 0.03));
  ellipse(g, x, y - S * 0.24, S * 0.1, S * 0.04, '#a8774a');
}

export function crate(g: G, x: number, y: number, S: number): void {
  rect(g, x, y - S * 0.22, S * 0.24, S * 0.22, '#b07f4b');
  rect(g, x, y - S * 0.22, S * 0.24, S * 0.05, '#c99962');
  line(g, x, y - S * 0.22, x + S * 0.24, y, 'rgba(60,35,15,0.5)', Math.max(1, S * 0.025));
}

export function basket(g: G, x: number, y: number, S: number, fruit: string): void {
  ellipse(g, x, y, S * 0.13, S * 0.07, '#a2763f');
  for (let k = 0; k < 5; k++) ellipse(g, x - S * 0.07 + k * S * 0.035, y - S * 0.04 - (k % 2) * S * 0.02, S * 0.035, S * 0.035, fruit);
}

export function sapling(g: G, x: number, y: number, S: number): void {
  ellipse(g, x, y, S * 0.08, S * 0.04, '#6b4a2b');
  line(g, x, y, x, y - S * 0.15, '#5b3b22', Math.max(1, S * 0.03));
  ellipse(g, x, y - S * 0.2, S * 0.09, S * 0.08, '#5f9a4c');
}

/* ------------------------------------------------------------------ */
/* Bâtiments                                                            */
/* ------------------------------------------------------------------ */
