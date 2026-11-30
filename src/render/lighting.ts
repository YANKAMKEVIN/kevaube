import { BUILDINGS } from '../data/buildings';
import { calendar } from '../core/calendar';
import type { Building } from '../core/state';
import type { World } from '../core/world';
import type { Light } from './art/buildings';
import type { Camera } from './camera';

type Ctx = CanvasRenderingContext2D;

/** Rayon (px) des pochoirs de lumière précalculés, agrandis au besoin au dessin. */
const SPRITE_R = 64;

/**
 * Pochoir radial précalculé : `stops` sur un disque de rayon `inner` × SPRITE_R, dans un carré
 * de côté 2 × SPRITE_R. Dessiné avec `globalAlpha`, il remplace un dégradé recréé à chaque image
 * (l'opacité d'un arrêt de dégradé multipliée par une constante donne le même dégradé).
 */
function radialSprite(inner: number, stops: [number, string][]): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = SPRITE_R * 2;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(SPRITE_R, SPRITE_R, 0, SPRITE_R, SPRITE_R, SPRITE_R * inner);
  for (const [at, col] of stops) gr.addColorStop(at, col);
  g.fillStyle = gr;
  g.fillRect(0, 0, c.width, c.height);
  return c;
}

/** Nuit bleutée, fenêtres dorées et feux qui percent l'obscurité. */
export class Lighting {
  private canvas: HTMLCanvasElement | null = null;
  private lg: Ctx | null = null;
  /** Trou de lumière (noir opaque au centre → transparent au bord), découpé dans la nuit. */
  private holeSprite: HTMLCanvasElement | null = null;
  /** Halo chaud additif (doré au centre → transparent à 70 % du rayon). */
  private glowSprite: HTMLCanvasElement | null = null;
  /** Halos de l'image en cours (x, y, rayon, force), dans des tableaux réutilisés. */
  private gx = new Float32Array(128);
  private gy = new Float32Array(128);
  private gr = new Float32Array(128);
  private ga = new Float32Array(128);
  private gn = 0;
  /** Échelle de la couche de nuit pour l'image en cours. */
  private scale = 0.5;
  private cam: Camera | null = null;

  /** Perce la nuit autour d'une lumière et retient son halo (rien si elle est hors de l'écran). */
  private hole(tx: number, ty: number, r: number, strength: number): void {
    const cam = this.cam!;
    const S = cam.scale;
    const px = cam.sx(tx);
    const py = cam.sy(ty);
    if (px < -r * S || py < -r * S || px > cam.viewW + r * S || py > cam.viewH + r * S) return;
    const lg = this.lg!;
    const rr = r * S * this.scale;
    lg.globalAlpha = strength;
    lg.drawImage(this.holeSprite!, px * this.scale - rr, py * this.scale - rr, rr * 2, rr * 2);
    if (this.gn === this.gx.length) this.growGlows();
    const i = this.gn++;
    this.gx[i] = px;
    this.gy[i] = py;
    this.gr[i] = r * S;
    this.ga[i] = strength;
  }

  private growGlows(): void {
    const grow = (a: Float32Array): Float32Array => {
      const b = new Float32Array(a.length * 2);
      b.set(a);
      return b;
    };
    this.gx = grow(this.gx);
    this.gy = grow(this.gy);
    this.gr = grow(this.gr);
    this.ga = grow(this.ga);
  }

  draw(g: Ctx, cam: Camera, w: World, daylight: number, time: number, lightsOf: (b: Building) => Light[], quality: string): void {
    const cal = calendar(w.s.tick);
    const h = cal.hour;
    // Teinte dorée de l'aube et du crépuscule.
    const dusk = h > 16.5 && h < 21 ? Math.sin(((h - 16.5) / 4.5) * Math.PI) : h > 5 && h < 8.5 ? Math.sin(((h - 5) / 3.5) * Math.PI) * 0.7 : 0;
    if (dusk > 0.01) {
      g.fillStyle = `rgba(255,140,60,${0.13 * dusk})`;
      g.fillRect(0, 0, cam.viewW, cam.viewH);
    }
    if (w.hasEvent('blizzard')) {
      g.fillStyle = 'rgba(225,235,250,0.18)';
      g.fillRect(0, 0, cam.viewW, cam.viewH);
    }
    const dark = (1 - daylight) * 0.74;
    if (dark < 0.02) return;
    const scale = quality === 'basse' ? 0.33 : 0.5;
    const W = Math.ceil(cam.viewW * scale);
    const H = Math.ceil(cam.viewH * scale);
    if (!this.canvas) {
      this.canvas = document.createElement('canvas');
      this.lg = this.canvas.getContext('2d');
      this.holeSprite = radialSprite(1, [
        [0, 'rgba(0,0,0,1)'],
        [1, 'rgba(0,0,0,0)'],
      ]);
      this.glowSprite = radialSprite(0.7, [
        [0, 'rgba(255,170,80,1)'],
        [1, 'rgba(255,120,40,0)'],
      ]);
    }
    const lc = this.canvas;
    const lg = this.lg!;
    if (lc.width !== W || lc.height !== H) {
      lc.width = W;
      lc.height = H;
    }
    lg.globalCompositeOperation = 'source-over';
    lg.globalAlpha = 1;
    lg.clearRect(0, 0, W, H);
    lg.fillStyle = `rgba(10,16,42,${dark})`;
    lg.fillRect(0, 0, W, H);
    lg.globalCompositeOperation = 'destination-out';
    const S = cam.scale;
    this.cam = cam;
    this.scale = scale;
    this.gn = 0;
    const flicker = 0.9 + Math.sin(time * 11) * 0.05 + Math.sin(time * 7.3) * 0.05;
    for (const b of w.s.buildings) {
      if (!b.built) continue;
      const d = BUILDINGS[b.type];
      if (b.type === 'camp') {
        if (w.s.stock.wood > 0) this.hole(b.x + 1, b.y + 1.2, 4.2 * flicker, 0.95);
        continue;
      }
      if (b.fire > 0) this.hole(b.x + d.w / 2, b.y + d.h / 2, 5, 1);
      const lit = (d.housing && b.residents.length > 0) || b.workers.length > 0 || b.type === 'shrine' || b.type === 'lighthouse' || b.type === 'tavern';
      if (!lit) continue;
      for (const l of lightsOf(b)) {
        const r = l.kind === 'beacon' ? 7 : l.kind === 'forge' ? 1.8 : l.kind === 'fire' ? 2.2 : 1.5;
        this.hole(b.x + l.x, b.y + l.y, r * (l.kind === 'fire' ? flicker : 1), l.kind === 'window' ? 0.75 : 0.95);
      }
    }
    lg.globalCompositeOperation = 'source-over';
    lg.globalAlpha = 1;
    g.drawImage(lc, 0, 0, cam.viewW, cam.viewH);
    // Halo chaud additif.
    g.save();
    g.globalCompositeOperation = 'lighter';
    const glow = this.glowSprite!;
    for (let i = 0; i < this.gn; i++) {
      const r = this.gr[i]!;
      g.globalAlpha = 0.32 * dark * this.ga[i]!;
      g.drawImage(glow, this.gx[i]! - r, this.gy[i]! - r, r * 2, r * 2);
    }
    g.globalAlpha = 1;
    // Faisceau du Grand Phare.
    const ph = w.s.buildings.find((b) => b.type === 'lighthouse' && b.stage >= 3);
    if (ph) {
      const p = cam.toScreen(ph.x + 1.5, ph.y - 2.6);
      const a = time * 0.6;
      const len = S * 30;
      g.fillStyle = `rgba(255,230,160,${0.18 * dark})`;
      g.beginPath();
      g.moveTo(p.x, p.y);
      g.lineTo(p.x + Math.cos(a - 0.12) * len, p.y + Math.sin(a - 0.12) * len * 0.6);
      g.lineTo(p.x + Math.cos(a + 0.12) * len, p.y + Math.sin(a + 0.12) * len * 0.6);
      g.closePath();
      g.fill();
    }
    g.restore();
    if (cal.season === 3 && w.hasEvent('aurora')) {
      const gr = g.createLinearGradient(0, 0, 0, cam.viewH * 0.5);
      gr.addColorStop(0, `rgba(80,255,180,${0.18 * dark})`);
      gr.addColorStop(1, 'rgba(80,255,180,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, cam.viewW, cam.viewH * 0.5);
    }
  }
}
